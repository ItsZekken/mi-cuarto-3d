import * as THREE from 'three';
import { H, CEILING_LEDS } from './constants.js';

// =============================================================================
// QUALITY PRESETS & FLOOR RADIOSITY PALETTE
// =============================================================================
export const STUDIO_QUALITY_PRESETS = {
  fast: {
    id: 'fast',
    label: 'Rápido (16 muestras)',
    samples: 16,
    targetWidth: 1600,
    maxDpr: 2.0,
    aoSamples: 16,
    denoiseSamples: 8,
    denoiseIterations: 2
  },
  studio: {
    id: 'studio',
    label: 'Estudio ArchViz (32 muestras)',
    samples: 32,
    targetWidth: 2100,
    maxDpr: 2.4,
    aoSamples: 24,
    denoiseSamples: 10,
    denoiseIterations: 3
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra Fotográfico (48 muestras)',
    samples: 48,
    targetWidth: 2560,
    maxDpr: 2.75,
    aoSamples: 24,
    denoiseSamples: 10,
    denoiseIterations: 3
  }
};

export const STUDIO_GRADE_DEFAULTS = {
  look: 'natural',
  exposure: 0.04,
  contrast: 1.06,
  warmth: 0.04,
  vignette: 0.16,
  sharpness: 0.35,
  grain: 0.015
};

const FLOOR_RADIOSITY_COLORS = {
  porcelain: '#e8eaee',
  spc_oak: '#cfa577',
  spc_walnut: '#8b6243',
  herringbone: '#c49a6c',
  microcement: '#d6cfc5'
};

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

// =============================================================================
// LOW-DISCREPANCY SAMPLING (HALTON 2,3 + VOGEL DISC)
// =============================================================================
function halton(index, base) {
  let f = 1;
  let r = 0;
  let i = index;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

function vogelDisc(sampleIndex, totalSamples, radius, angleOffset = 0) {
  const r = radius * Math.sqrt((sampleIndex + 0.5) / Math.max(1, totalSamples));
  const theta = sampleIndex * GOLDEN_ANGLE + angleOffset;
  return {
    x: r * Math.cos(theta),
    y: r * Math.sin(theta)
  };
}

function yieldToBrowser() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// =============================================================================
// DYNAMIC INDIRECT GLOBAL ILLUMINATION (GI) BOUNCE LIGHT RIG + VOLUMETRIC CONES
// =============================================================================
function resolveWallRadiosityColor(wallCfg, fallback = '#ffffff') {
  const base = new THREE.Color(wallCfg?.color || fallback);
  if (wallCfg && wallCfg.accentColor && wallCfg.style && wallCfg.style !== 'solid') {
    const accent = new THREE.Color(wallCfg.accentColor);
    base.lerp(accent, 0.32);
  }
  return base;
}

function createVolumetricConeMaterial(colorHex, opacity) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        // vUv.y == 1 at ceiling apex, 0 at floor base
        float vertFade = pow(clamp(vUv.y, 0.0, 1.0), 1.65)
          * smoothstep(0.0, 0.24, vUv.y)
          * smoothstep(1.0, 0.86, vUv.y);
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
        float softEdge = pow(clamp(ndotv, 0.0, 1.0), 2.15);
        float alpha = uOpacity * vertFade * softEdge;
        if (alpha <= 0.0005) discard;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
}

function createDynamicGIRig(scene, arch, ceilingLightsRig, mood) {
  const giGroup = new THREE.Group();
  giGroup.name = '__studio_gi_rig__';
  giGroup.userData.noFidelitySwap = true;
  giGroup.userData.skipMirror = true;
  giGroup.userData.skipReflectorLayer = true;

  const surfaceState = arch && typeof arch.getSurfaceState === 'function'
    ? arch.getSurfaceState()
    : null;
  const walls = surfaceState?.walls || {};
  const floorStyle = surfaceState?.floorStyle || 'porcelain';

  const floorCol = new THREE.Color(FLOOR_RADIOSITY_COLORS[floorStyle] || FLOOR_RADIOSITY_COLORS.porcelain);
  const backCol = resolveWallRadiosityColor(walls.wall_back, '#ffffff');
  const leftCol = resolveWallRadiosityColor(walls.wall_left, '#ffffff');
  const rightCol = resolveWallRadiosityColor(walls.wall_right, '#ffffff');
  const frontCol = resolveWallRadiosityColor(walls.wall_front, '#ffffff');
  const ceilCol = resolveWallRadiosityColor(walls.ceiling, '#f2f4f7');

  // Measure active ceiling illumination so GI scales naturally with dimmers / moods
  let activeSpotEnergy = 0;
  let activeSpotCount = 0;
  const avgLightColor = new THREE.Color('#fffaf2');
  const accumLightCol = new THREE.Color(0, 0, 0);

  if (Array.isArray(ceilingLightsRig)) {
    for (let i = 0; i < ceilingLightsRig.length; i++) {
      const rig = ceilingLightsRig[i];
      if (!rig || !rig.spot) continue;
      if (rig.enabled && rig.spot.intensity > 0.5) {
        activeSpotCount++;
        activeSpotEnergy += rig.spot.intensity / 112;
        accumLightCol.add(rig.spot.color);
      }
    }
  }
  if (activeSpotCount > 0) {
    avgLightColor.copy(accumLightCol).multiplyScalar(1 / activeSpotCount);
  }
  const lightDrive = activeSpotCount > 0
    ? THREE.MathUtils.clamp(activeSpotEnergy / Math.max(1, ceilingLightsRig?.length || 2), 0.18, 1.35)
    : 0.22;

  const moodScale = mood === 'noche'
    ? 0.42
    : (mood === 'rgb' ? 0.82 : (mood === 'calido' ? 0.96 : 1.0));
  const bounceScale = lightDrive * moodScale;

  // Tint bounce colors subtly by the active ceiling lamp Kelvin
  const floorBounceTint = floorCol.clone().multiply(avgLightColor).lerp(floorCol, 0.45);
  const ceilingFillTint = ceilCol.clone().lerp(floorBounceTint, 0.35);

  const disposableGeos = [];
  const disposableMats = [];

  // 1) 4 Floor Radiosity Bounce Lights (upward warm/neutral indirect fill under desk/bed/shelves)
  const floorPts = [
    [64, 28, 102],
    [168, 28, 102],
    [64, 28, 238],
    [168, 28, 238]
  ];
  for (let i = 0; i < floorPts.length; i++) {
    const [x, y, z] = floorPts[i];
    const p = new THREE.PointLight(floorBounceTint, 5.8 * bounceScale, 250, 1.45);
    p.position.set(x, y, z);
    p.castShadow = false;
    p.userData.noFidelitySwap = true;
    giGroup.add(p);
  }

  // 2) 4 Wall Color-Bleed Bounce Lights (35 cm off each painted wall for genuine color bleeding)
  const wallBounces = [
    { pos: [155, 118, 35], color: backCol.clone().lerp(avgLightColor, 0.2), intensity: 4.4 },
    { pos: [35, 118, 115], color: leftCol.clone().lerp(avgLightColor, 0.2), intensity: 4.4 },
    { pos: [195, 118, 165], color: rightCol.clone().lerp(avgLightColor, 0.2), intensity: 4.6 },
    { pos: [52, 118, 305], color: frontCol.clone().lerp(avgLightColor, 0.2), intensity: 3.8 }
  ];
  for (let i = 0; i < wallBounces.length; i++) {
    const wb = wallBounces[i];
    const p = new THREE.PointLight(wb.color, wb.intensity * bounceScale, 220, 1.55);
    p.position.set(wb.pos[0], wb.pos[1], wb.pos[2]);
    p.castShadow = false;
    p.userData.noFidelitySwap = true;
    giGroup.add(p);
  }

  // 3) 2 Ceiling Soft Fill Bounce Lights (eliminates harsh dark ceiling corners)
  const ceilPts = [
    [115, 212, 108],
    [115, 212, 238]
  ];
  for (let i = 0; i < ceilPts.length; i++) {
    const [x, y, z] = ceilPts[i];
    const p = new THREE.PointLight(ceilingFillTint, 4.0 * bounceScale, 290, 1.35);
    p.position.set(x, y, z);
    p.castShadow = false;
    p.userData.noFidelitySwap = true;
    giGroup.add(p);
  }

  // 4) Subtle Volumetric Light Cones beneath each enabled ceiling LED
  const baseConeOpacity = mood === 'noche'
    ? 0.068
    : (mood === 'rgb' ? 0.062 : (mood === 'calido' ? 0.052 : 0.028));

  if (Array.isArray(ceilingLightsRig) && ceilingLightsRig.length > 0) {
    const coneHeight = 196;
    const coneRadius = 92;
    const coneGeo = new THREE.ConeGeometry(coneRadius, coneHeight, 36, 1, true);
    disposableGeos.push(coneGeo);

    for (let i = 0; i < ceilingLightsRig.length; i++) {
      const rig = ceilingLightsRig[i];
      const ledCfg = CEILING_LEDS[i];
      if (!rig || !rig.spot || !rig.enabled || rig.spot.intensity <= 0.5) continue;

      const ledX = ledCfg ? ledCfg.x : rig.spot.position.x;
      const ledZ = ledCfg ? ledCfg.z : rig.spot.position.z;
      const intensityMul = THREE.MathUtils.clamp(rig.spot.intensity / 112, 0.25, 1.35);
      const coneMat = createVolumetricConeMaterial(
        `#${rig.spot.color.getHexString()}`,
        baseConeOpacity * intensityMul
      );
      disposableMats.push(coneMat);

      const coneMesh = new THREE.Mesh(coneGeo, coneMat);
      coneMesh.position.set(ledX, H - 3 - coneHeight * 0.5, ledZ);
      coneMesh.renderOrder = 12;
      coneMesh.frustumCulled = false;
      coneMesh.userData.noFidelitySwap = true;
      coneMesh.userData.skipMirror = true;
      coneMesh.userData.skipReflectorLayer = true;
      coneMesh.userData.cannotReceiveAO = true;
      giGroup.add(coneMesh);
    }
  }

  scene.add(giGroup);

  return {
    group: giGroup,
    dispose() {
      scene.remove(giGroup);
      for (let i = 0; i < disposableGeos.length; i++) disposableGeos[i].dispose();
      for (let i = 0; i < disposableMats.length; i++) disposableMats[i].dispose();
    }
  };
}

// =============================================================================
// 256x256 HIGH-RESOLUTION INDOOR IBL PROBE CAPTURE
// =============================================================================
function captureHighResRoomIBL(renderer, scene, arch, pmremGen, useHalfFloat) {
  if (!pmremGen) return null;

  const prevFloorRefl = arch?.floorReflector ? arch.floorReflector.visible : false;
  if (arch?.floorReflector) arch.floorReflector.visible = false;

  const cutSegs = Array.isArray(arch?.cutawaySegments) ? arch.cutawaySegments : [];
  const ledFixtures = Array.isArray(arch?.ledFixtures) ? arch.ledFixtures : [];

  // Temporarily close all cutaway walls so 360-deg reflections show the complete room
  const savedCut = cutSegs.map((seg) => ({
    vis: seg.meshes.map((m) => m.visible),
    op: seg.mats.map((m) => m?.opacity),
    dw: seg.mats.map((m) => m?.depthWrite),
    tr: seg.mats.map((m) => m?.transparent)
  }));

  for (let si = 0; si < cutSegs.length; si++) {
    const seg = cutSegs[si];
    for (let mi = 0; mi < seg.meshes.length; mi++) {
      const m = seg.meshes[mi];
      if (ledFixtures.some((lf) => lf.halo === m)) continue;
      m.visible = true;
      const mat = seg.mats[mi];
      if (mat && !mat.isShaderMaterial) {
        if (mat.opacity !== undefined) mat.opacity = 1.0;
        if (mat.depthWrite !== undefined) mat.depthWrite = true;
        if (mat.transparent) mat.transparent = false;
      }
    }
  }

  let hiCubeRT = null;
  let hiEnvRT = null;
  const prevTarget = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;

  try {
    hiCubeRT = new THREE.WebGLCubeRenderTarget(256, {
      type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      colorSpace: useHalfFloat ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace
    });
    const hiCubeCam = new THREE.CubeCamera(4, 1400, hiCubeRT);
    hiCubeCam.position.set(115, 118, 175);

    renderer.toneMapping = THREE.NoToneMapping;
    hiCubeCam.update(renderer, scene);
    renderer.toneMapping = prevTone;
    renderer.setRenderTarget(prevTarget);

    hiEnvRT = pmremGen.fromCubemap(hiCubeRT.texture);
  } catch (_err) {
    renderer.toneMapping = prevTone;
    renderer.setRenderTarget(prevTarget);
    if (hiEnvRT) {
      hiEnvRT.dispose();
      hiEnvRT = null;
    }
  } finally {
    if (hiCubeRT) hiCubeRT.dispose();

    // Restore cutaway walls & floor reflector
    for (let si = 0; si < cutSegs.length; si++) {
      const seg = cutSegs[si];
      const sv = savedCut[si];
      for (let mi = 0; mi < seg.meshes.length; mi++) {
        seg.meshes[mi].visible = sv.vis[mi];
      }
      for (let mi = 0; mi < seg.mats.length; mi++) {
        const mat = seg.mats[mi];
        if (!mat) continue;
        if (sv.op[mi] !== undefined) mat.opacity = sv.op[mi];
        if (sv.dw[mi] !== undefined) mat.depthWrite = sv.dw[mi];
        if (sv.tr[mi] !== undefined && !mat.isShaderMaterial) mat.transparent = sv.tr[mi];
      }
    }
    if (arch?.floorReflector) arch.floorReflector.visible = prevFloorRefl;
  }

  return hiEnvRT;
}

// =============================================================================
// GPU PING-PONG PROGRESSIVE ACCUMULATOR (WORKS ON HARDWARE GPU & SWIFTSHADER)
// =============================================================================
function createProgressiveAccumulator(renderer, width, height) {
  const canHalfFloat = !!(
    renderer.capabilities.isWebGL2 &&
    (renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float'))
  );

  const rtOpts = {
    type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false
  };

  let accRead = new THREE.WebGLRenderTarget(width, height, rtOpts);
  let accWrite = new THREE.WebGLRenderTarget(width, height, rtOpts);

  const fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fsGeo = new THREE.PlaneGeometry(2, 2);

  // Accumulation blend shader: linear-space averaging when HalfFloat is active, sRGB fallback for 8-bit
  const accMat = new THREE.ShaderMaterial({
    uniforms: {
      tPrev: { value: null },
      tSample: { value: null },
      uWeight: { value: 1.0 },
      uLinearize: { value: canHalfFloat ? 1.0 : 0.0 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tPrev;
      uniform sampler2D tSample;
      uniform float uWeight;
      uniform float uLinearize;
      varying vec2 vUv;

      vec3 srgbToLin(vec3 c) {
        return pow(max(c, vec3(0.0)), vec3(2.2));
      }

      void main() {
        vec3 s = texture2D(tSample, vUv).rgb;
        if (uLinearize > 0.5) {
          s = srgbToLin(s);
        }
        if (uWeight >= 0.999) {
          gl_FragColor = vec4(s, 1.0);
        } else {
          vec3 prev = texture2D(tPrev, vUv).rgb;
          gl_FragColor = vec4(mix(prev, s, uWeight), 1.0);
        }
      }
    `,
    depthTest: false,
    depthWrite: false
  });
  const accScene = new THREE.Scene();
  accScene.add(new THREE.Mesh(fsGeo, accMat));

  // Blit-to-screen shader (converts linear back to sRGB when HalfFloat linear accumulation was used)
  const blitMat = new THREE.ShaderMaterial({
    uniforms: {
      tAccum: { value: null },
      uEncodeSrgb: { value: canHalfFloat ? 1.0 : 0.0 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tAccum;
      uniform float uEncodeSrgb;
      varying vec2 vUv;

      vec3 linToSrgb(vec3 c) {
        return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
      }

      void main() {
        vec3 col = texture2D(tAccum, vUv).rgb;
        if (uEncodeSrgb > 0.5) {
          col = linToSrgb(col);
        }
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false
  });
  const blitScene = new THREE.Scene();
  blitScene.add(new THREE.Mesh(fsGeo, blitMat));

  function accumulate(sampleTexture, sampleIndex) {
    accMat.uniforms.tPrev.value = accRead.texture;
    accMat.uniforms.tSample.value = sampleTexture;
    accMat.uniforms.uWeight.value = 1.0 / (sampleIndex + 1);

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(accWrite);
    renderer.render(accScene, fsCamera);
    renderer.autoClear = prevAutoClear;

    // Swap ping-pong buffers
    const tmp = accRead;
    accRead = accWrite;
    accWrite = tmp;
  }

  function blitToScreen() {
    blitMat.uniforms.tAccum.value = accRead.texture;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setRenderTarget(null);
    renderer.render(blitScene, fsCamera);
    renderer.autoClear = prevAutoClear;
  }

  function dispose() {
    accRead.dispose();
    accWrite.dispose();
    fsGeo.dispose();
    accMat.dispose();
    blitMat.dispose();
  }

  return {
    canHalfFloat,
    accumulate,
    blitToScreen,
    dispose
  };
}

// =============================================================================
// INSTANT POST-RENDER ARCHITECTURAL PHOTOGRAPHY GRADING (0 ms RE-RENDER)
// =============================================================================
function clamp255(v) {
  return v < 0 ? 0 : (v > 255 ? 255 : v);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function applyStudioGrade(rawCanvas, outCanvas, opts = {}) {
  if (!rawCanvas || !outCanvas) return outCanvas;
  const w = rawCanvas.width;
  const h = rawCanvas.height;
  if (w <= 0 || h <= 0) return outCanvas;

  if (outCanvas.width !== w || outCanvas.height !== h) {
    outCanvas.width = w;
    outCanvas.height = h;
  }

  const look = opts.look || STUDIO_GRADE_DEFAULTS.look;
  const exposure = Number.isFinite(opts.exposure) ? opts.exposure : STUDIO_GRADE_DEFAULTS.exposure;
  const contrast = Number.isFinite(opts.contrast) ? opts.contrast : STUDIO_GRADE_DEFAULTS.contrast;
  const warmth = Number.isFinite(opts.warmth) ? opts.warmth : STUDIO_GRADE_DEFAULTS.warmth;
  const vignette = Number.isFinite(opts.vignette) ? opts.vignette : STUDIO_GRADE_DEFAULTS.vignette;
  const sharpness = Number.isFinite(opts.sharpness) ? opts.sharpness : STUDIO_GRADE_DEFAULTS.sharpness;
  const grain = Number.isFinite(opts.grain) ? opts.grain : STUDIO_GRADE_DEFAULTS.grain;

  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  outCtx.drawImage(rawCanvas, 0, 0, w, h);

  const imgData = outCtx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // 1) Crisp Architectural Unsharp-Mask Clarity (edge-clamped so bright LEDs never ring)
  let src = data;
  if (sharpness > 0.005) {
    src = new Uint8ClampedArray(data);
    const amount = Math.min(1.0, Math.max(0, sharpness)) * 0.65;
    const rowStride = w * 4;
    for (let y = 1; y < h - 1; y++) {
      let rowIdx = y * rowStride + 4;
      for (let x = 1; x < w - 1; x++, rowIdx += 4) {
        for (let c = 0; c < 3; c++) {
          const i = rowIdx + c;
          const center = src[i];
          const avg = (
            src[i - 4] +
            src[i + 4] +
            src[i - rowStride] +
            src[i + rowStride]
          ) * 0.25;
          let diff = (center - avg) * amount;
          // Soft-clamp halo to avoid ringing on high-contrast speculars
          if (diff > 28) diff = 28;
          else if (diff < -28) diff = -28;
          data[i] = clamp255(center + diff);
        }
      }
    }
  }

  // 2) Per-pixel Photographic Grading (Exposure, Contrast, Warmth, Look Profile, Vignette, Grain)
  const expGain = Math.pow(2, exposure);
  const warmR = 1.0 + warmth * 0.28;
  const warmG = 1.0 + warmth * 0.06;
  const warmB = 1.0 - warmth * 0.30;

  const invHalfW = 2.0 / Math.max(1, w);
  const invHalfH = 2.0 / Math.max(1, h);
  const doVignette = vignette > 0.002;
  const doGrain = grain > 0.0005;
  const grainAmp = grain * 255.0;

  // Fast deterministic xorshift32 PRNG for organic non-banding film grain
  let seed = 0x9e3779b9;

  for (let y = 0; y < h; y++) {
    const ny = y * invHalfH - 1.0;
    const ny2 = ny * ny;
    let idx = y * w * 4;

    for (let x = 0; x < w; x++, idx += 4) {
      let r = data[idx] / 255;
      let g = data[idx + 1] / 255;
      let b = data[idx + 2] / 255;

      // Exposure & White-Balance Warmth
      r *= expGain * warmR;
      g *= expGain * warmG;
      b *= expGain * warmB;

      // Look-specific tonal shaping & color harmony
      if (look === 'editorial') {
        // Architectural Digest: warm golden highlights, rich shadows, subtle saturation lift
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const hi = smoothstep(0.45, 0.98, luma);
        const sh = 1.0 - smoothstep(0.0, 0.45, luma);
        r = r * (1.0 + hi * 0.055) - sh * 0.012;
        g = g * (1.0 + hi * 0.025) - sh * 0.010;
        b = b * (1.0 - hi * 0.035) - sh * 0.004;
        // Subtle saturation boost (1.08x)
        const l2 = 0.299 * r + 0.587 * g + 0.114 * b;
        r = l2 + (r - l2) * 1.08;
        g = l2 + (g - l2) * 1.08;
        b = l2 + (b - l2) * 1.08;
      } else if (look === 'cinema') {
        // Cinematic split-tone: cool slate/teal shadows + warm tungsten highlights
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const hi = smoothstep(0.42, 0.95, luma);
        const sh = 1.0 - smoothstep(0.04, 0.52, luma);
        r = r + hi * 0.055 - sh * 0.024;
        g = g + hi * 0.016 + sh * 0.004;
        b = b - hi * 0.045 + sh * 0.038;
        // Slightly richer cinema contrast
        r = (r - 0.5) * 1.05 + 0.5;
        g = (g - 0.5) * 1.05 + 0.5;
        b = (b - 0.5) * 1.05 + 0.5;
      } else if (look === 'bw') {
        // Editorial High-Contrast B&W with subtle warm silver-selenium paper tone
        let gray = 0.34 * r + 0.54 * g + 0.12 * b;
        // Filmic S-curve for architectural monochrome
        gray = gray < 0.5
          ? 0.5 * Math.pow(Math.max(0, gray * 2), 1.18)
          : 1.0 - 0.5 * Math.pow(Math.max(0, (1 - gray) * 2), 1.18);
        r = gray * 1.02;
        g = gray * 1.00;
        b = gray * 0.96;
      } else {
        // 'natural': crisp neutral ArchViz with gentle highlight shoulder
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma > 0.82) {
          const compress = 0.82 + (luma - 0.82) / (1.0 + (luma - 0.82) * 0.8);
          const scale = compress / Math.max(1e-4, luma);
          r *= scale;
          g *= scale;
          b *= scale;
        }
      }

      // Contrast around perceptual mid-gray
      r = (r - 0.5) * contrast + 0.5;
      g = (g - 0.5) * contrast + 0.5;
      b = (b - 0.5) * contrast + 0.5;

      // Subtle wide-angle optical vignette
      if (doVignette) {
        const nx = x * invHalfW - 1.0;
        const dist = Math.sqrt(nx * nx + ny2);
        const vig = 1.0 - vignette * smoothstep(0.35, 1.28, dist);
        r *= vig;
        g *= vig;
        b *= vig;
      }

      // Ultra-fine organic film grain (prevents 8-bit gradient banding on walls/ceiling)
      let gNoise = 0;
      if (doGrain) {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        // Triangular-ish zero-mean noise in [-1, 1]
        const n1 = ((seed & 0xffff) / 32768) - 1.0;
        const n2 = (((seed >>> 16) & 0xffff) / 32768) - 1.0;
        gNoise = (n1 + n2) * 0.5 * grainAmp;
      }

      data[idx] = clamp255(r * 255 + gNoise);
      data[idx + 1] = clamp255(g * 255 + gNoise);
      data[idx + 2] = clamp255(b * 255 + gNoise);
    }
  }

  outCtx.putImageData(imgData, 0, 0);
  return outCanvas;
}

// =============================================================================
// TRUE OFFLINE PROGRESSIVE ARCHVIZ RENDER ENGINE
// =============================================================================
export function createStudioRenderer(ctx) {
  const {
    renderer,
    scene,
    camera,
    composer,
    n8aoPass,
    bloomPass,
    outputPass,
    arch,
    mirrorPortal,
    ceilingLightsRig = [],
    movableItems = [],
    pmremGen,
    getRenderQuality,
    getCurrentMood,
    applyRenderMode,
    syncViewport,
    getCameraTarget,
    setOverlayVisibility,
    onProgress: defaultOnProgress
  } = ctx;

  let rendering = false;
  let cancelRequested = false;

  // Reusable preview canvas to stream lightweight live convergence frames
  const previewCanvas = document.createElement('canvas');

  function makePreviewDataUrl(sourceCanvas, maxDim = 960) {
    const sw = sourceCanvas.width;
    const sh = sourceCanvas.height;
    if (sw <= 0 || sh <= 0) return '';
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const pw = Math.max(1, Math.round(sw * scale));
    const ph = Math.max(1, Math.round(sh * scale));
    if (previewCanvas.width !== pw || previewCanvas.height !== ph) {
      previewCanvas.width = pw;
      previewCanvas.height = ph;
    }
    const pctx = previewCanvas.getContext('2d');
    pctx.drawImage(sourceCanvas, 0, 0, pw, ph);
    return previewCanvas.toDataURL('image/jpeg', 0.86);
  }

  function cancel() {
    if (rendering) {
      cancelRequested = true;
    }
  }

  function isRendering() {
    return rendering;
  }

  async function renderStill({
    quality = 'studio',
    dof = 'sharp',
    onProgress,
    onPreviewFrame
  } = {}) {
    if (rendering) {
      return { cancelled: true, busy: true, rawCanvas: null };
    }

    rendering = true;
    cancelRequested = false;
    const tStart = performance.now();
    const reportProgress = typeof onProgress === 'function'
      ? onProgress
      : (typeof defaultOnProgress === 'function' ? defaultOnProgress : null);

    const preset = STUDIO_QUALITY_PRESETS[quality] || STUDIO_QUALITY_PRESETS.studio;
    const totalSamples = preset.samples;
    const mood = typeof getCurrentMood === 'function' ? getCurrentMood() : 'natural';

    // Snapshot interactive state for guaranteed restoration in finally
    const prevQuality = typeof getRenderQuality === 'function' ? getRenderQuality() : 'photo';
    const prevDpr = renderer.getPixelRatio();
    const prevRendererSize = new THREE.Vector2();
    renderer.getSize(prevRendererSize);
    const prevEnv = scene.environment;
    const prevEnvIntensity = scene.environmentIntensity;
    const prevCamPos = camera.position.clone();
    const prevCamQuat = camera.quaternion.clone();
    const prevCamUp = camera.up.clone();
    const prevComposerRenderToScreen = composer ? composer.renderToScreen : true;
    const resolvedOutputPass = outputPass || (composer?.passes?.length ? composer.passes[composer.passes.length - 1] : null);
    const prevOutputPassRTS = resolvedOutputPass ? resolvedOutputPass.renderToScreen : true;
    const prevBloomStrength = bloomPass ? bloomPass.strength : null;

    const prevAoCfg = n8aoPass ? {
      halfRes: n8aoPass.configuration.halfRes,
      aoSamples: n8aoPass.configuration.aoSamples,
      denoiseSamples: n8aoPass.configuration.denoiseSamples,
      denoiseIterations: n8aoPass.configuration.denoiseIterations,
      intensity: n8aoPass.configuration.intensity,
      aoRadius: n8aoPass.configuration.aoRadius,
      accumulate: n8aoPass.configuration.accumulate
    } : null;

    const prevLightsState = ceilingLightsRig.map((r) => ({
      pos: r.spot.position.clone(),
      mapW: r.spot.shadow.mapSize.width,
      mapH: r.spot.shadow.mapSize.height,
      bias: r.spot.shadow.bias,
      normalBias: r.spot.shadow.normalBias,
      radius: r.spot.shadow.radius
    }));

    const savedAniso = new Map();
    let giRig = null;
    let hiEnvRT = null;
    let accumulator = null;
    let fallbackSampleRT = null;

    try {
      if (reportProgress) {
        reportProgress({
          phase: 'prepare',
          sample: 0,
          totalSamples,
          progress: 0.03,
          message: 'Preparando iluminación global (GI), reflejos 256px y sombras 2K...'
        });
      }

      // Hide UI/3D helpers (selection box, clearances, cotas, laser, xray, notes)
      if (typeof setOverlayVisibility === 'function') {
        setOverlayVisibility(false);
      }

      // Ensure Photorealistic PBR mode is active during offline render
      if (prevQuality !== 'photo' && typeof applyRenderMode === 'function') {
        applyRenderMode('photo');
      }

      await yieldToBrowser();
      if (cancelRequested) {
        return { cancelled: true, rawCanvas: null, width: 0, height: 0, samples: 0, elapsedMs: performance.now() - tStart, previewDataUrl: '' };
      }

      // Compute studio target resolution keeping exact viewport aspect ratio
      const cssW = Math.max(1, Math.round(prevRendererSize.x || renderer.domElement.clientWidth || window.innerWidth || 800));
      const cssH = Math.max(1, Math.round(prevRendererSize.y || renderer.domElement.clientHeight || window.innerHeight || 600));
      const targetDpr = THREE.MathUtils.clamp(preset.targetWidth / Math.max(640, cssW), 1.25, preset.maxDpr);

      renderer.setPixelRatio(targetDpr);
      renderer.setSize(cssW, cssH, false);
      if (composer) {
        composer.setPixelRatio(targetDpr);
        composer.setSize(cssW, cssH);
      }

      const bufW = Math.max(1, renderer.domElement.width);
      const bufH = Math.max(1, renderer.domElement.height);

      // Upgrade ceiling SpotLights to 2048x2048 crisp architectural shadows
      for (let i = 0; i < ceilingLightsRig.length; i++) {
        const spot = ceilingLightsRig[i].spot;
        if (spot.shadow.map) {
          spot.shadow.map.dispose();
          spot.shadow.map = null;
        }
        spot.shadow.mapSize.set(2048, 2048);
        spot.shadow.bias = -0.0003;
        spot.shadow.normalBias = 0.25;
        spot.shadow.radius = 2.5;
      }

      // Boost texture anisotropy across all scene meshes for razor-sharp angled floors/walls
      const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 4);
      scene.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let mi = 0; mi < mats.length; mi++) {
          const m = mats[mi];
          if (!m) continue;
          const texKeys = ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap', 'emissiveMap'];
          for (let ki = 0; ki < texKeys.length; ki++) {
            const tex = m[texKeys[ki]];
            if (tex && tex.isTexture && !savedAniso.has(tex)) {
              savedAniso.set(tex, tex.anisotropy);
              tex.anisotropy = maxAniso;
              tex.needsUpdate = true;
            }
          }
        }
      });

      // Spawn temporary Dynamic Indirect GI Bounce Light Rig + Volumetric Cones
      giRig = createDynamicGIRig(scene, arch, ceilingLightsRig, mood);

      // Update cutaway before capturing high-res IBL & shadows
      if (arch && typeof arch.updateSmartCutaway === 'function') {
        arch.updateSmartCutaway(true);
      }

      // Capture dedicated 256x256 indoor HDR IBL probe (4x sharper reflections!)
      accumulator = createProgressiveAccumulator(renderer, bufW, bufH);
      hiEnvRT = captureHighResRoomIBL(renderer, scene, arch, pmremGen, accumulator.canHalfFloat);
      if (hiEnvRT) {
        scene.environment = hiEnvRT.texture;
      }
      scene.environmentIntensity = prevEnvIntensity * 1.22;

      // Boost N8AO to full-resolution ultra quality (disable internal temporal EMA since we accumulate N jittered frames!)
      if (n8aoPass) {
        n8aoPass.configuration.halfRes = false;
        n8aoPass.configuration.aoSamples = preset.aoSamples;
        n8aoPass.configuration.denoiseSamples = preset.denoiseSamples;
        n8aoPass.configuration.denoiseIterations = preset.denoiseIterations;
        n8aoPass.configuration.intensity = 2.05;
        n8aoPass.configuration.aoRadius = 28;
        n8aoPass.configuration.accumulate = false;
        n8aoPass.firstFrame();
      }

      // Slight bloom refinement so studio highlights stay architectural & crisp
      if (bloomPass && prevBloomStrength !== null) {
        bloomPass.strength = prevBloomStrength * 0.92;
      }

      // Configure composer to render final OutputPass into composer.readBuffer.texture
      if (composer) {
        composer.renderToScreen = false;
      } else {
        fallbackSampleRT = new THREE.WebGLRenderTarget(bufW, bufH, {
          type: THREE.UnsignedByteType,
          format: THREE.RGBAFormat,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: true,
          stencilBuffer: true
        });
      }

      // Precompute Thin-Lens DoF optical basis (aligned strictly to current camera forward so 0 frame shift!)
      const useBokeh = dof === 'bokeh';
      const origForward = new THREE.Vector3(0, 0, -1).applyQuaternion(prevCamQuat).normalize();
      const origRight = new THREE.Vector3(1, 0, 0).applyQuaternion(prevCamQuat).normalize();
      const origUp = new THREE.Vector3(0, 1, 0).applyQuaternion(prevCamQuat).normalize();
      const rawTarget = typeof getCameraTarget === 'function' ? getCameraTarget() : null;
      const focusDist = rawTarget
        ? THREE.MathUtils.clamp(prevCamPos.distanceTo(rawTarget), 75, 320)
        : 165;
      const focusPoint = prevCamPos.clone().addScaledVector(origForward, focusDist);
      const apertureRadiusCm = 1.8;
      const areaLightRadiusCm = 10.5;

      // =======================================================================
      // PROGRESSIVE N-SAMPLE ACCUMULATION LOOP
      // =======================================================================
      for (let k = 0; k < totalSamples; k++) {
        if (cancelRequested) {
          return {
            cancelled: true,
            rawCanvas: null,
            width: 0,
            height: 0,
            samples: k,
            elapsedMs: performance.now() - tStart,
            previewDataUrl: ''
          };
        }

        // 1) Halton(2, 3) sub-pixel SSAA camera jitter (±0.5 px)
        const jx = halton(k + 1, 2) - 0.5;
        const jy = halton(k + 1, 3) - 0.5;
        camera.setViewOffset(bufW, bufH, jx, jy, bufW, bufH);

        // 2) Thin-lens aperture jitter for real optical f/2.2 bokeh DoF
        if (useBokeh) {
          // Decorrelated Vogel index so aperture samples don't alias with area-light samples
          const dofIdx = (k * 7 + 3) % totalSamples;
          const disc = vogelDisc(dofIdx, totalSamples, apertureRadiusCm, 0.45);
          camera.position.copy(prevCamPos)
            .addScaledVector(origRight, disc.x)
            .addScaledVector(origUp, disc.y);
          camera.up.copy(origUp);
          camera.lookAt(focusPoint);
          camera.updateMatrixWorld(true);
        }

        // 3) Vogel-disc physical area-light jitter (radius = 10.5 cm) -> contact-hardening soft shadows!
        for (let li = 0; li < ceilingLightsRig.length; li++) {
          const rig = ceilingLightsRig[li];
          const orig = prevLightsState[li].pos;
          if (rig.enabled && rig.spot.intensity > 0.5) {
            const dLight = vogelDisc(k, totalSamples, areaLightRadiusCm, li * 1.17);
            rig.spot.position.set(orig.x + dLight.x, orig.y, orig.z + dLight.y);
          } else {
            rig.spot.position.copy(orig);
          }
        }
        renderer.shadowMap.needsUpdate = true;

        // 4) Render main scene + stencil portal mirror + post-processing (N8AO + Bloom + SMAA + OutputPass)
        if (composer) {
          const beautyTarget = n8aoPass ? n8aoPass.beautyRenderTarget : null;
          mirrorPortal.renderMainAndMirror(renderer, scene, beautyTarget, movableItems);
          composer.render();
          accumulator.accumulate(composer.readBuffer.texture, k);
        } else {
          mirrorPortal.renderMainAndMirror(renderer, scene, fallbackSampleRT, movableItems);
          accumulator.accumulate(fallbackSampleRT.texture, k);
        }

        // 5) Progressive live preview & browser responsiveness yield every 4 samples (and final)
        const isLast = k === totalSamples - 1;
        if (isLast || (k + 1) % 4 === 0) {
          accumulator.blitToScreen();

          const frac = (k + 1) / totalSamples;
          if (reportProgress) {
            reportProgress({
              phase: isLast ? 'finalize' : 'accumulate',
              sample: k + 1,
              totalSamples,
              progress: 0.08 + frac * 0.90,
              message: isLast
                ? `Finalizando fotografía (${bufW}×${bufH} px)...`
                : `Renderizando muestra ${k + 1} / ${totalSamples}...`
            });
          }

          if (typeof onPreviewFrame === 'function' && !isLast) {
            const previewUrl = makePreviewDataUrl(renderer.domElement, 880);
            onPreviewFrame({
              previewDataUrl: previewUrl,
              sample: k + 1,
              totalSamples,
              progress: 0.08 + frac * 0.90
            });
          }

          if (!isLast) {
            await yieldToBrowser();
          }
        }
      }

      // Final full-resolution capture into standalone rawCanvas BEFORE restoring viewport!
      accumulator.blitToScreen();
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = bufW;
      rawCanvas.height = bufH;
      const rawCtx = rawCanvas.getContext('2d');
      rawCtx.drawImage(renderer.domElement, 0, 0, bufW, bufH);

      const previewDataUrl = makePreviewDataUrl(rawCanvas, 1280);
      const elapsedMs = Math.round(performance.now() - tStart);

      if (reportProgress) {
        reportProgress({
          phase: 'done',
          sample: totalSamples,
          totalSamples,
          progress: 1.0,
          message: `Render completado (${bufW}×${bufH} px · ${totalSamples} muestras · ${(elapsedMs / 1000).toFixed(1)}s)`
        });
      }

      return {
        cancelled: false,
        rawCanvas,
        width: bufW,
        height: bufH,
        samples: totalSamples,
        elapsedMs,
        previewDataUrl
      };
    } finally {
      // ALWAYS restore interactive camera, composer, lights, IBL, N8AO, textures & overlays
      camera.clearViewOffset();
      camera.position.copy(prevCamPos);
      camera.quaternion.copy(prevCamQuat);
      camera.up.copy(prevCamUp);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);

      if (composer) {
        composer.renderToScreen = prevComposerRenderToScreen;
      }
      if (resolvedOutputPass) {
        resolvedOutputPass.renderToScreen = prevOutputPassRTS;
      }
      if (bloomPass && prevBloomStrength !== null) {
        bloomPass.strength = prevBloomStrength;
      }

      if (accumulator) {
        accumulator.dispose();
        accumulator = null;
      }
      if (fallbackSampleRT) {
        fallbackSampleRT.dispose();
        fallbackSampleRT = null;
      }
      if (giRig) {
        giRig.dispose();
        giRig = null;
      }

      // Restore environment IBL
      scene.environment = prevEnv;
      scene.environmentIntensity = prevEnvIntensity;
      if (hiEnvRT) {
        hiEnvRT.dispose();
        hiEnvRT = null;
      }

      // Restore texture anisotropy
      savedAniso.forEach((aniso, tex) => {
        tex.anisotropy = aniso;
        tex.needsUpdate = true;
      });

      // Restore ceiling SpotLights positions & shadow maps
      for (let i = 0; i < ceilingLightsRig.length; i++) {
        const spot = ceilingLightsRig[i].spot;
        const prev = prevLightsState[i];
        spot.position.copy(prev.pos);
        if (spot.shadow.map) {
          spot.shadow.map.dispose();
          spot.shadow.map = null;
        }
        spot.shadow.mapSize.set(prev.mapW, prev.mapH);
        spot.shadow.bias = prev.bias;
        spot.shadow.normalBias = prev.normalBias;
        spot.shadow.radius = prev.radius;
      }

      // Restore N8AO interactive config
      if (n8aoPass && prevAoCfg) {
        n8aoPass.configuration.halfRes = prevAoCfg.halfRes;
        n8aoPass.configuration.aoSamples = prevAoCfg.aoSamples;
        n8aoPass.configuration.denoiseSamples = prevAoCfg.denoiseSamples;
        n8aoPass.configuration.denoiseIterations = prevAoCfg.denoiseIterations;
        n8aoPass.configuration.intensity = prevAoCfg.intensity;
        n8aoPass.configuration.aoRadius = prevAoCfg.aoRadius;
        n8aoPass.configuration.accumulate = prevAoCfg.accumulate;
        n8aoPass.firstFrame();
      }

      // Restore renderer & composer resolution
      renderer.setRenderTarget(null);
      renderer.setPixelRatio(prevDpr);
      renderer.setSize(prevRendererSize.x, prevRendererSize.y, false);
      if (composer) {
        composer.setPixelRatio(prevDpr);
        composer.setSize(prevRendererSize.x, prevRendererSize.y);
      }

      const curQuality = typeof getRenderQuality === 'function' ? getRenderQuality() : prevQuality;
      if (prevQuality !== curQuality && typeof applyRenderMode === 'function') {
        applyRenderMode(prevQuality);
      } else if (typeof syncViewport === 'function') {
        syncViewport();
      }

      if (typeof setOverlayVisibility === 'function') {
        setOverlayVisibility(true);
      }

      renderer.shadowMap.needsUpdate = true;
      rendering = false;
      cancelRequested = false;
    }
  }

  function dispose() {
    cancel();
    previewCanvas.width = 1;
    previewCanvas.height = 1;
  }

  return {
    renderStill,
    cancel,
    isRendering,
    dispose
  };
}
