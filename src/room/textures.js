import * as THREE from 'three';

const TEXTURE_CACHE = new Map();

function createRng(seed = 1337) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getCached(key, builder) {
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key);
  const val = builder();
  if (val && typeof val === 'object') {
    if (val.isTexture) val.userData = { ...(val.userData || {}), shared: true };
    if (val.map) val.map.userData = { ...(val.map.userData || {}), shared: true };
    if (val.normalMap) val.normalMap.userData = { ...(val.normalMap.userData || {}), shared: true };
    if (val.roughnessMap) val.roughnessMap.userData = { ...(val.roughnessMap.userData || {}), shared: true };
    if (val.bumpMap) val.bumpMap.userData = { ...(val.bumpMap.userData || {}), shared: true };
  }
  TEXTURE_CACHE.set(key, val);
  return val;
}

// Fast typed-array Sobel tangent-space NormalMap generator -> direct WebGL DataTexture (zero offscreen canvas / putImageData)
export function grayBufferToNormalTexture(gray, w, h, strength = 2.0, repeatX = 1, repeatY = 1) {
  const dst = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const ym = (y === 0 ? h - 1 : y - 1) * w;
    const y0 = y * w;
    const yp = (y === h - 1 ? 0 : y + 1) * w;

    for (let x = 0; x < w; x++) {
      const xm = x === 0 ? w - 1 : x - 1;
      const xp = x === w - 1 ? 0 : x + 1;

      const tl = gray[ym + xm];
      const t  = gray[ym + x];
      const tr = gray[ym + xp];
      const l  = gray[y0 + xm];
      const r  = gray[y0 + xp];
      const bl = gray[yp + xm];
      const b  = gray[yp + x];
      const br = gray[yp + xp];

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      const nx = -dX * strength;
      const ny = -dY * strength;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);

      const idx = (y0 + x) << 2;
      dst[idx]     = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 1] = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(dst, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = true;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function heightCanvasToNormalTexture(heightCanvas, strength = 2.0, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d', { willReadFrequently: true });
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const gray = new Float32Array(w * h);
  const inv255 = 1 / 255;
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = src[p] * inv255;
  }
  return grayBufferToNormalTexture(gray, w, h, strength, repeatX, repeatY);
}

function makeLinearDataTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

function makeColorTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

// 1. White Satin-Porcelain Floor Tiles (55 x 55 cm)
export function makePorcelainTilePBR() {
  return getCached('porcelain_pbr', () => {
    const size = 512;
    const rng = createRng(4021);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cHeight = document.createElement('canvas');
    cHeight.width = cHeight.height = size;
    const hCtx = cHeight.getContext('2d', { willReadFrequently: true });

    const cRough = document.createElement('canvas');
    cRough.width = cRough.height = size;
    const rCtx = cRough.getContext('2d');

    ctx.fillStyle = '#f2f3f0';
    ctx.fillRect(0, 0, size, size);

    hCtx.fillStyle = '#ececec';
    hCtx.fillRect(0, 0, size, size);

    // Satin glazed porcelain face roughness (~0.27 -> grayscale ~69)
    rCtx.fillStyle = '#454545';
    rCtx.fillRect(0, 0, size, size);

    // Subtle natural ceramic clouding
    for (let i = 0; i < 64; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 28 + rng() * 90;
      const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(218,220,214,0.18)');
      g.addColorStop(1, 'rgba(242,243,240,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const rg = rCtx.createRadialGradient(x, y, 2, x, y, rad);
      rg.addColorStop(0, i % 2 === 0 ? 'rgba(84,84,84,0.22)' : 'rgba(54,54,54,0.2)');
      rg.addColorStop(1, 'rgba(69,69,69,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // Delicate mineral stone veins
    ctx.strokeStyle = 'rgba(198,200,194,0.26)';
    ctx.lineWidth = 1.1;
    for (let v = 0; v < 7; v++) {
      ctx.beginPath();
      let vx = rng() * size;
      let vy = rng() * size;
      ctx.moveTo(vx, vy);
      for (let s = 0; s < 5; s++) {
        vx += (rng() - 0.35) * 85;
        vy += (rng() - 0.35) * 85;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }

    // Soft beveled edge & 2.5 mm grout line
    ctx.strokeStyle = '#aeb2ab';
    ctx.lineWidth = 3.8;
    ctx.strokeRect(1.9, 1.9, size - 3.8, size - 3.8);

    hCtx.strokeStyle = '#929292';
    hCtx.lineWidth = 6.2;
    hCtx.strokeRect(3.1, 3.1, size - 6.2, size - 6.2);
    hCtx.strokeStyle = '#323232';
    hCtx.lineWidth = 2.8;
    hCtx.strokeRect(1.4, 1.4, size - 2.8, size - 2.8);

    rCtx.strokeStyle = '#e4e4e4';
    rCtx.lineWidth = 4.0;
    rCtx.strokeRect(2.0, 2.0, size - 4.0, size - 4.0);

    const rep = 1 / 55;
    return {
      map: makeColorTexture(cDiff, rep, rep),
      normalMap: heightCanvasToNormalTexture(cHeight, 2.2, rep, rep),
      roughnessMap: makeLinearDataTexture(cRough, rep, rep),
      bumpMap: makeLinearDataTexture(cHeight, rep, rep)
    };
  });
}

// 2. Matte Skim-Coat White Plaster Wall (#eef0f2) — Fast 256 diff + pure TypedArray 128 normal stipple
let sharedPlasterNormal = null;
function getPlasterNormalMap() {
  if (sharedPlasterNormal) return sharedPlasterNormal;
  const hSize = 128;
  const rng = createRng(511);
  const gray = new Float32Array(hSize * hSize);
  const inv255 = 1 / 255;
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (124 + ((rng() * 9) | 0)) * inv255;
  }
  sharedPlasterNormal = grayBufferToNormalTexture(gray, hSize, hSize, 0.42, 4, 4);
  sharedPlasterNormal.userData = { shared: true };
  return sharedPlasterNormal;
}

export function makePlasterWallPBR(withSubtlePatches = false) {
  return getCached(`plaster_${withSubtlePatches ? '1' : '0'}`, () => {
    const size = 256;
    const rng = createRng(withSubtlePatches ? 901 : 501);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    ctx.fillStyle = '#f4f5f6';
    ctx.fillRect(0, 0, size, size);

    const count = withSubtlePatches ? 46 : 26;
    for (let i = 0; i < count; i++) {
      const x = rng() * size;
      const y = (withSubtlePatches ? 0.22 + rng() * 0.68 : rng()) * size;
      const rad = 16 + rng() * 52;
      const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
      const darker = rng() > 0.45;
      g.addColorStop(0, darker ? 'rgba(226,230,235,0.16)' : 'rgba(255,255,255,0.24)');
      g.addColorStop(1, 'rgba(244,245,246,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    const aoV = ctx.createLinearGradient(0, 0, 0, size);
    aoV.addColorStop(0, 'rgba(205,210,218,0.08)');
    aoV.addColorStop(0.08, 'rgba(244,245,246,0)');
    aoV.addColorStop(0.92, 'rgba(244,245,246,0)');
    aoV.addColorStop(1, 'rgba(200,205,214,0.09)');
    ctx.fillStyle = aoV;
    ctx.fillRect(0, 0, size, size);

    return {
      map: makeColorTexture(cDiff, 1, 1),
      normalMap: getPlasterNormalMap()
    };
  });
}

// 3. Travertine Ceramic Tile for Built-In Cement Closet
export function makeTravertinePBR() {
  return getCached('travertine_pbr', () => {
    const size = 256;
    const rng = createRng(7712);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cHeight = document.createElement('canvas');
    cHeight.width = cHeight.height = size;
    const hCtx = cHeight.getContext('2d', { willReadFrequently: true });

    const cRough = document.createElement('canvas');
    cRough.width = cRough.height = size;
    const rCtx = cRough.getContext('2d');

    ctx.fillStyle = '#dfd1bc';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#dcdcdc';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#474747';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 65; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 10 + rng() * 42;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(182,162,132,0.28)' : 'rgba(248,241,229,0.26)');
      g.addColorStop(1, 'rgba(223,209,188,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    ctx.strokeStyle = 'rgba(168,146,118,0.25)';
    ctx.lineWidth = 1.2;
    hCtx.strokeStyle = 'rgba(185,185,185,0.45)';
    hCtx.lineWidth = 1.1;
    for (let y = 8; y < size; y += 12) {
      ctx.beginPath();
      hCtx.beginPath();
      ctx.moveTo(0, y);
      hCtx.moveTo(0, y);
      for (let x = 16; x <= size; x += 16) {
        const yy = y + Math.sin(x * 0.08 + y) * 2.0;
        ctx.lineTo(x, yy);
        hCtx.lineTo(x, yy);
      }
      ctx.stroke();
      hCtx.stroke();
    }

    const drawTileJoints = (context, color, lw) => {
      context.strokeStyle = color;
      context.lineWidth = lw;
      context.strokeRect(1, 1, size / 2 - 2, size / 2 - 2);
      context.strokeRect(size / 2 + 1, 1, size / 2 - 2, size / 2 - 2);
      context.strokeRect(1, size / 2 + 1, size / 2 - 2, size / 2 - 2);
      context.strokeRect(size / 2 + 1, size / 2 + 1, size / 2 - 2, size / 2 - 2);
    };
    drawTileJoints(ctx, '#ad9c84', 1.8);
    drawTileJoints(hCtx, '#525252', 2.2);
    drawTileJoints(rCtx, '#d8d8d8', 2.4);

    return {
      map: makeColorTexture(cDiff, 2, 2),
      normalMap: heightCanvasToNormalTexture(cHeight, 1.8, 2, 2),
      roughnessMap: makeLinearDataTexture(cRough, 2, 2)
    };
  });
}

// 4. Wood / Melamine PBR (Memoized + Pure Float32Array height synthesis)
export function makeWoodGrainPBR(baseHex = '#b88b5a', contrast = 0.16, repeatX = 1, repeatY = 1) {
  return getCached(`wood_${baseHex}_${contrast}_${repeatX}_${repeatY}`, () => {
    const size = 256;
    const rng = createRng(8842);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const colHeight = new Float32Array(size);
    const inv255 = 1 / 255;

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    for (let x = 0; x < size; x += 2) {
      const shade = (rng() - 0.5) * contrast;
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(25,14,5,${-shade})`;
      ctx.fillRect(x, 0, 1 + rng() * 2, size);

      const hVal = Math.round(128 + (rng() - 0.5) * 26) * inv255;
      colHeight[x] = hVal;
      colHeight[x + 1] = hVal;
    }

    const gray = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      gray.set(colHeight, y * size);
    }

    for (let i = 0; i < 18; i++) {
      const gx = rng() * size;
      ctx.strokeStyle = `rgba(30,15,5,${contrast * 0.65})`;
      ctx.lineWidth = 1.0 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      for (let y = 24; y <= size; y += 24) {
        ctx.lineTo(gx + Math.sin(y * 0.04 + i) * 3.0, y);
      }
      ctx.stroke();
    }

    return {
      map: makeColorTexture(cDiff, repeatX, repeatY),
      normalMap: grayBufferToNormalTexture(gray, size, size, 0.9, repeatX, repeatY)
    };
  });
}

// 5. Door Brushed Semi-Matte Black Texture
export function makeDoorPBR() {
  return getCached('door_pbr', () => {
    const size = 256;
    const rng = createRng(1919);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    ctx.fillStyle = '#1b1d22';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 32; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 16 + rng() * 48;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(42,46,54,0.16)' : 'rgba(12,13,16,0.18)');
      g.addColorStop(1, 'rgba(27,29,34,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    const inv255 = 1 / 255;
    const colNoise = new Float32Array(size);
    for (let x = 0; x < size; x++) colNoise[x] = (124 + ((rng() * 10) | 0)) * inv255;
    const gray = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      gray.set(colNoise, y * size);
    }

    return {
      map: makeColorTexture(cDiff, 1, 1),
      normalMap: grayBufferToNormalTexture(gray, size, size, 0.55, 1, 2)
    };
  });
}

// 6. Bedsheet Designs + Cotton Weave Normal Map (Memoized + Pure TypedArray weave)
export function getFabricWeaveNormalMap() {
  return getCached('fabric_weave_normal', () => {
    const size = 128;
    const gray = new Float32Array(size * size);
    const hi = 154 / 255;
    const lo = 120 / 255;
    for (let y = 0; y < size; y++) {
      const alt = (y & 2) === 0 ? 0 : 1;
      const evenY = (y & 1) === 0;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const isDot = evenY && (((x + alt) & 1) === 0);
        gray[row + x] = isDot ? hi : lo;
      }
    }
    return grayBufferToNormalTexture(gray, size, size, 1.15, 18, 26);
  });
}

export function makeBedsheetMap(styleKey = 'floral', customHex = '#e8e4dc') {
  const key = styleKey === 'solid' ? `sheet_solid_${customHex}` : `sheet_${styleKey}`;
  return getCached(key, () => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rng = createRng(621);

    if (styleKey === 'floral') {
      ctx.fillStyle = '#f5f8ee';
      ctx.fillRect(0, 0, size, size);

      const palette = [
        { fill: '#b8dc24', accent: '#cbe64b', stroke: '#f7fae8' },
        { fill: '#b248a8', accent: '#c968bf', stroke: '#fdf2fc' },
        { fill: '#2259c4', accent: '#487ce0', stroke: '#edf4ff' },
        { fill: '#c2e135', accent: '#d8ef66', stroke: '#ffffff' }
      ];
      const grid = 5;
      const step = size / grid;
      for (let r = -1; r <= grid + 1; r++) {
        for (let c = -1; c <= grid + 1; c++) {
          const cx = c * step + ((r % 2) * step * 0.45);
          const cy = r * step + ((c % 2) * 12);
          const item = palette[Math.abs(r * 3 + c * 5) % palette.length];
          const radius = 42 + (Math.abs(r + c) % 3) * 7;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(r * 0.7 + c * 0.9);

          ctx.fillStyle = '#c5e23f';
          for (let l = 0; l < 5; l++) {
            ctx.save();
            ctx.rotate((l / 5) * Math.PI * 2 + 0.35);
            ctx.beginPath();
            ctx.ellipse(radius * 0.96, 0, radius * 0.42, radius * 0.22, 0.25, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          ctx.fillStyle = item.fill;
          for (let p = 0; p < 7; p++) {
            const ang = (p / 7) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * radius * 0.36, Math.sin(ang) * radius * 0.36, radius * 0.46, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = item.accent;
          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.40, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = item.stroke;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.30, 0, Math.PI * 2);
          ctx.stroke();
          for (let p = 0; p < 7; p++) {
            const ang = (p / 7) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(ang) * radius * 0.14, Math.sin(ang) * radius * 0.14);
            ctx.lineTo(Math.cos(ang) * radius * 0.62, Math.sin(ang) * radius * 0.62);
            ctx.stroke();
          }
          ctx.fillStyle = item.stroke;
          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.10, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let i = 0; i < 240; i++) {
        const x = rng() * size;
        const y = rng() * size;
        ctx.moveTo(x, y);
        ctx.lineTo(x + 11, y + 3);
      }
      ctx.stroke();
      return makeColorTexture(canvas, 2.0, 2.8);
    }

    const solidColors = {
      linen_white: '#f2f1ec',
      sage: '#8ca189',
      olive: '#5c6b57',
      charcoal: '#2d323c',
      sand: '#dfd4c3',
      terracotta: '#b96d54',
      ochre: '#c79a52',
      navy: '#253549',
      solid: customHex
    };

    if (styleKey === 'stripes') {
      ctx.fillStyle = '#f4f2ec';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(51, 65, 85, 0.22)';
      for (let x = 0; x < size; x += 16) {
        ctx.fillRect(x, 0, 2.5, size);
        ctx.fillRect(x + 4.5, 0, 1, size);
      }
    } else if (styleKey === 'gingham') {
      ctx.fillStyle = '#f4f2ed';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(101, 118, 99, 0.18)';
      for (let x = 0; x < size; x += 32) ctx.fillRect(x, 0, 16, size);
      for (let y = 0; y < size; y += 32) ctx.fillRect(0, y, size, 16);
    } else if (styleKey === 'minimal_check') {
      ctx.fillStyle = '#ede8de';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(120, 102, 82, 0.18)';
      for (let x = 0; x < size; x += 48) ctx.fillRect(x, 0, 3, size);
      for (let y = 0; y < size; y += 48) ctx.fillRect(0, y, size, 3);
    } else {
      ctx.fillStyle = solidColors[styleKey] || '#f2f1ec';
      ctx.fillRect(0, 0, size, size);
    }

    for (let i = 0; i < 220; i++) {
      const x = rng() * size;
      const y = rng() * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(x, y, 5 + rng() * 14, 1);
    }
    return makeColorTexture(canvas, 2.0, 2.8);
  });
}

// 7. Rug Textures (Bouclé Cream, Geo, Jute, Slate, Terracotta, Check, Olive) — Pure TypedArray DataTexture
let sharedRugNormal = null;
function getSharedRugNormal() {
  if (sharedRugNormal) return sharedRugNormal;
  const size = 256;
  const rng = createRng(3310);
  const gray = new Float32Array(size * size);
  const hi = 168 / 255;
  const lo = 92 / 255;
  for (let y = 0; y < size; y += 2) {
    const r0 = y * size;
    const r1 = (y + 1) * size;
    for (let x = 0; x < size; x += 2) {
      const hv = rng() > 0.5 ? hi : lo;
      gray[r0 + x] = hv;
      gray[r0 + x + 1] = hv;
      gray[r1 + x] = hv;
      gray[r1 + x + 1] = hv;
    }
  }
  sharedRugNormal = grayBufferToNormalTexture(gray, size, size, 1.85, 2, 2);
  sharedRugNormal.userData = { shared: true };
  return sharedRugNormal;
}

export function makeRugPBR(styleKey = 'cream') {
  return getCached(`rug_${styleKey}`, () => {
    const size = 256;
    const rng = createRng(3310);
    const baseMap = {
      cream:      [0xeb, 0xe6, 0xdc],
      geo:        [0xe7, 0xe3, 0xda],
      jute:       [0xc6, 0xad, 0x86],
      slate:      [0x47, 0x55, 0x69],
      terracotta: [0xb8, 0x6a, 0x4f],
      check:      [0xec, 0xe6, 0xdb],
      olive:      [0x6b, 0x7c, 0x64]
    };
    const [br, bg, bb] = baseMap[styleKey] || baseMap.cream;
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = br;
      data[i + 1] = bg;
      data[i + 2] = bb;
      data[i + 3] = 255;
    }

    if (styleKey === 'geo' || styleKey === 'terracotta' || styleKey === 'olive') {
      const mask = new Uint8Array(size * size);
      const fillRectStroke = (x0, y0, x1, y1, lw) => {
        const half = Math.floor(lw / 2);
        for (let t = -half; t <= half; t++) {
          const yt = y0 + t, yb = y1 + t;
          if (yt >= 0 && yt < size) for (let x = Math.max(0, x0 - half); x <= Math.min(size - 1, x1 + half); x++) mask[yt * size + x] = 1;
          if (yb >= 0 && yb < size) for (let x = Math.max(0, x0 - half); x <= Math.min(size - 1, x1 + half); x++) mask[yb * size + x] = 1;
          const xl = x0 + t, xr = x1 + t;
          if (xl >= 0 && xl < size) for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) mask[y * size + xl] = 1;
          if (xr >= 0 && xr < size) for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) mask[y * size + xr] = 1;
        }
      };
      if (styleKey === 'geo') {
        for (let i = 0; i < 4; i++) {
          const m = 24 + i * 26;
          fillRectStroke(m, m, size - m, size - m, 3);
        }
        const mid = size >> 1;
        for (let t = -1; t <= 1; t++) {
          for (let k = 0; k < size; k++) {
            mask[(mid + t) * size + k] = 1;
            mask[k * size + (mid + t)] = 1;
          }
        }
      } else {
        fillRectStroke(18, 18, size - 18, size - 18, 5);
        fillRectStroke(34, 34, size - 34, size - 34, 2);
      }
      const alpha = styleKey === 'geo' ? 0.34 : 0.28;
      const invA = 1 - alpha;
      const sr = styleKey === 'terracotta' ? 245 : (styleKey === 'olive' ? 236 : 55);
      const sg = styleKey === 'terracotta' ? 236 : (styleKey === 'olive' ? 232 : 65);
      const sb = styleKey === 'terracotta' ? 220 : (styleKey === 'olive' ? 218 : 81);
      for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue;
        const p = i << 2;
        data[p]     = (data[p] * invA + sr * alpha + 0.5) | 0;
        data[p + 1] = (data[p + 1] * invA + sg * alpha + 0.5) | 0;
        data[p + 2] = (data[p + 2] * invA + sb * alpha + 0.5) | 0;
      }
    } else if (styleKey === 'check') {
      const cell = size >> 2;
      for (let y = 0; y < size; y++) {
        const cy = (y / cell) | 0;
        const row = y * size;
        for (let x = 0; x < size; x++) {
          const cx = (x / cell) | 0;
          if (((cx + cy) & 1) === 1) {
            const p = (row + x) << 2;
            data[p] = 0x58;
            data[p + 1] = 0x4f;
            data[p + 2] = 0x46;
          }
        }
      }
    }

    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const delta = rng() > 0.5 ? 12 : -10;
        for (let dy = 0; dy < 2; dy++) {
          const row = (y + dy) * size;
          for (let dx = 0; dx < 2; dx++) {
            const idx = (row + x + dx) << 2;
            data[idx]     = Math.max(0, Math.min(255, data[idx] + delta));
            data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1] + delta));
            data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2] + delta));
          }
        }
      }
    }

    const mapTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.flipY = true;
    mapTex.wrapS = mapTex.wrapT = THREE.RepeatWrapping;
    mapTex.repeat.set(2, 2);
    mapTex.generateMipmaps = true;
    mapTex.minFilter = THREE.LinearMipmapLinearFilter;
    mapTex.magFilter = THREE.LinearFilter;
    mapTex.anisotropy = 4;
    mapTex.needsUpdate = true;

    return {
      map: mapTex,
      normalMap: getSharedRugNormal()
    };
  });
}

// 8. Framed Wall Art Styles (Memoized, portrait or wide panoramic triptych)
export function makeWallArtTexture(styleKey = 'bauhaus', wide = false) {
  return getCached(`art_${styleKey}_${wide ? 'w' : 'p'}`, () => {
    const w = wide ? 768 : 384;
    const h = wide ? 304 : 525;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#f7f4ed';
    ctx.fillRect(0, 0, w, h);

    const drawSingle = (ox, oy, pw, ph, variant) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.beginPath();
      ctx.rect(0, 0, pw, ph);
      ctx.clip();

      if (styleKey === 'bauhaus') {
        ctx.fillStyle = '#f5f1e6';
        ctx.fillRect(0, 0, pw, ph);
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(pw * (variant === 1 ? 0.48 : 0.5), ph * 0.36, Math.min(pw, ph) * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = variant === 2 ? '#2b4c7e' : '#c86d51';
        ctx.fillRect(pw * 0.18, ph * 0.54, pw * 0.64, ph * 0.24);
        ctx.fillStyle = '#d9a441';
        ctx.beginPath();
        ctx.arc(pw * (variant === 0 ? 0.65 : 0.36), ph * 0.62, Math.min(pw, ph) * 0.12, 0, Math.PI * 2);
        ctx.fill();
      } else if (styleKey === 'botanical') {
        ctx.fillStyle = '#eef1ec';
        ctx.fillRect(14, 14, pw - 28, ph - 28);
        ctx.strokeStyle = '#2d4436';
        ctx.lineWidth = Math.max(3, pw * 0.015);
        ctx.beginPath();
        ctx.moveTo(pw * 0.5, ph * 0.86);
        ctx.quadraticCurveTo(pw * (0.44 + variant * 0.04), ph * 0.5, pw * 0.54, ph * 0.18);
        ctx.stroke();
        ctx.fillStyle = variant === 1 ? '#4a6b54' : '#3b5d47';
        for (let i = 0; i < 6; i++) {
          const y = ph * (0.28 + i * 0.085);
          const dir = i % 2 === 0 ? 1 : -1;
          ctx.save();
          ctx.translate(pw * 0.5, y);
          ctx.rotate(dir * 0.55);
          ctx.beginPath();
          ctx.ellipse(dir * pw * 0.10, 0, pw * 0.11, ph * 0.035, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (styleKey === 'vinyl') {
        ctx.fillStyle = '#16181f';
        ctx.fillRect(0, 0, pw, ph);
        ctx.fillStyle = variant === 1 ? '#38bdf8' : (variant === 2 ? '#a855f7' : '#e11d48');
        ctx.fillRect(16, 16, pw - 32, ph * 0.40);
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(pw * 0.5, ph * 0.66, Math.min(pw, ph) * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1.4;
        const maxR = Math.min(pw, ph) * 0.23;
        for (let r = maxR * 0.35; r < maxR; r += 8) {
          ctx.beginPath();
          ctx.arc(pw * 0.5, ph * 0.66, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(pw * 0.5, ph * 0.66, maxR * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (styleKey === 'japanese') {
        ctx.fillStyle = '#f4efe4';
        ctx.fillRect(0, 0, pw, ph);
        ctx.fillStyle = '#b9583f';
        ctx.beginPath();
        ctx.arc(pw * (0.48 + variant * 0.06), ph * 0.36, Math.min(pw, ph) * 0.19, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#272a2e';
        ctx.beginPath();
        ctx.moveTo(0, ph);
        ctx.quadraticCurveTo(pw * 0.35, ph * (0.58 - variant * 0.04), pw * 0.72, ph * 0.72);
        ctx.quadraticCurveTo(pw * 0.88, ph * 0.78, pw, ph * 0.66);
        ctx.lineTo(pw, ph);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#474c52';
        ctx.fillRect(pw * 0.16, ph * 0.16, 4, ph * 0.24);
      } else if (styleKey === 'music') {
        ctx.fillStyle = '#12151e';
        ctx.fillRect(0, 0, pw, ph);
        const cols = ['#38bdf8', '#818cf8', '#f472b6', '#fbbf24'];
        const bars = 12;
        const bw = (pw - 44) / bars;
        for (let b = 0; b < bars; b++) {
          const bh = ph * (0.20 + Math.abs(Math.sin((b + variant * 3) * 0.7)) * 0.56);
          ctx.fillStyle = cols[(b + variant) % cols.length];
          ctx.fillRect(22 + b * bw + 2, (ph - bh) * 0.5, Math.max(3, bw - 5), bh);
        }
      } else if (styleKey === 'nordic_arch') {
        ctx.fillStyle = '#f1ece2';
        ctx.fillRect(0, 0, pw, ph);
        ctx.fillStyle = variant === 1 ? '#8ca189' : '#c87d5e';
        ctx.beginPath();
        ctx.arc(pw * 0.5, ph * 0.48, Math.min(pw, ph) * 0.26, Math.PI, 0);
        ctx.lineTo(pw * 0.5 + Math.min(pw, ph) * 0.26, ph * 0.82);
        ctx.lineTo(pw * 0.5 - Math.min(pw, ph) * 0.26, ph * 0.82);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#2a303a';
        ctx.beginPath();
        ctx.arc(pw * 0.62, ph * 0.28, Math.min(pw, ph) * 0.08, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 'horizon'
        ctx.fillStyle = '#dfd6c8';
        ctx.fillRect(16, 16, pw - 32, ph - 32);
        ctx.fillStyle = '#27272a';
        ctx.beginPath();
        ctx.arc(pw * 0.5, ph * 0.45, Math.min(pw, ph) * 0.22, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = variant === 1 ? '#6e7f6b' : '#8b5e3c';
        ctx.fillRect(pw * 0.22, ph * 0.48, pw * 0.56, ph * 0.28);
      }
      ctx.restore();
    };

    if (wide) {
      // Clean triptych matte layout (3 curated frames in 1 wide canvas)
      ctx.fillStyle = '#eae5dc';
      ctx.fillRect(0, 0, w, h);
      const pad = 18;
      const gap = 16;
      const panelW = (w - pad * 2 - gap * 2) / 3;
      const panelH = h - pad * 2;
      for (let i = 0; i < 3; i++) {
        const px = pad + i * (panelW + gap);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 4, pad - 4, panelW + 8, panelH + 8);
        drawSingle(px, pad, panelW, panelH, i);
      }
    } else {
      drawSingle(0, 0, w, h, 0);
    }

    return makeColorTexture(c, 1, 1);
  });
}

// 9. Realistic Monitor Screen Wallpaper
export function makeMonitorScreenTexture() {
  return getCached('monitor_screen', () => {
    const w = 384, h = 216;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.55, '#1e293b');
    g.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.beginPath();
    ctx.ellipse(w * 0.68, h * 0.42, 120, 66, -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(27, 21, w - 98, h - 58);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    for (let r = 0; r < 8; r++) {
      ctx.fillRect(43, 39 + r * 13.5, 68 + ((r * 35) % 120), 4.5);
    }
    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.fillRect(0, h - 16, w, 16);

    return makeColorTexture(c, 1, 1);
  });
}

// 10. Breathable Chair Mesh Texture
export function makeChairMeshTexture() {
  return getCached('chair_mesh', () => {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#181a20';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#090a0d';
    for (let y = 0; y < size; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 4); x < size; x += 8) {
        ctx.beginPath();
        ctx.arc(x, y, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return makeColorTexture(c, 8, 8);
  });
}

// 11. Ceiling Light Soft Halo Gradient Texture
export function makeCeilingHaloTexture() {
  return getCached('ceiling_halo', () => {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 9, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 253, 244, 0.62)');
    g.addColorStop(0.28, 'rgba(255, 250, 236, 0.24)');
    g.addColorStop(0.65, 'rgba(255, 248, 230, 0.06)');
    g.addColorStop(1, 'rgba(255, 248, 230, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

// 12. Soft Floor Contact Shadow Texture
export function makeSoftContactShadowTexture() {
  return getCached('contact_shadow', () => {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(12,18,32,0.44)');
    g.addColorStop(0.6, 'rgba(12,18,32,0.16)');
    g.addColorStop(1, 'rgba(12,18,32,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  });
}

// 13. Mabe AC Front Panel Texture
export function makeMabeFrontTexture() {
  return getCached('mabe_front', () => {
    const w = 384, h = 120;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.75, '#f4f6f9');
    g.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(12, h * 0.72);
    ctx.lineTo(w - 12, h * 0.72);
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 16px Inter, sans-serif';
    ctx.fillText('mabe', 26, h * 0.62);
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(w - 32, h * 0.60, 4.5, 0, Math.PI * 2);
    ctx.fill();
    return makeColorTexture(canvas, 1, 1);
  });
}

// 14. Piano Keys Texture
export function makePianoKeysTexture() {
  return getCached('piano_keys', () => {
    const w = 512, h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const whiteCount = 36;
    const kw = w / whiteCount;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= whiteCount; i++) {
      ctx.beginPath();
      ctx.moveTo(i * kw, 0);
      ctx.lineTo(i * kw, h);
      ctx.stroke();
    }
    const pattern = [1, 1, 0, 1, 1, 1, 0];
    ctx.fillStyle = '#111318';
    for (let i = 0; i < whiteCount - 1; i++) {
      if (pattern[i % 7]) {
        ctx.fillRect((i + 0.67) * kw, 0, kw * 0.65, h * 0.62);
      }
    }
    return makeColorTexture(canvas, 1, 1);
  });
}
