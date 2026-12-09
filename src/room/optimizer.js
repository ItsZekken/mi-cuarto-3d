import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createArticulatedKidAvatar } from './playerBody.js';
import { H, CEILING_LEDS } from './constants.js';

// -----------------------------------------------------------------------------
// 1. SHARED GEOMETRY & MATERIAL VAULT + RECURSIVE FIDELITY & MERGE HELPERS
// -----------------------------------------------------------------------------
const SHARED_UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
SHARED_UNIT_PLANE.userData.shared = true;

export function getSharedUnitPlane() {
  return SHARED_UNIT_PLANE;
}

const _mergeDummy = new THREE.Object3D();

export function mergeStaticGeometries(parts) {
  const prepared = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || !p.geo) continue;
    const raw = p.geo;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    _mergeDummy.position.set(p.pos?.[0] || 0, p.pos?.[1] || 0, p.pos?.[2] || 0);
    _mergeDummy.rotation.set(p.rot?.[0] || 0, p.rot?.[1] || 0, p.rot?.[2] || 0, p.order || 'XYZ');
    _mergeDummy.scale.set(p.scale?.[0] ?? 1, p.scale?.[1] ?? 1, p.scale?.[2] ?? 1);
    _mergeDummy.updateMatrix();
    g.applyMatrix4(_mergeDummy.matrix);
    prepared.push(g);
    if (p.disposeSource !== false) raw.dispose();
  }
  const merged = mergeGeometries(prepared, false);
  for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
  if (merged) {
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
  }
  return merged;
}

function getMatKey(m, tag) {
  if (!m) return tag;
  const col = m.color ? m.color.getHexString() : 'none';
  const em = m.emissive ? m.emissive.getHexString() : '000000';
  const mapId = m.map ? m.map.id : 0;
  const emMapId = m.emissiveMap ? m.emissiveMap.id : 0;
  const alphaId = m.alphaMap ? m.alphaMap.id : 0;
  return `${tag}|${col}|${em}|${m.emissiveIntensity || 0}|${mapId}|${emMapId}|${alphaId}|${m.alphaTest || 0}|${m.side}|${m.transparent ? 1 : 0}|${m.opacity}|${m.depthWrite ? 1 : 0}`;
}

export function createMaterialVault() {
  const lofiByPhotoMat = new WeakMap();
  const mirrorByPhotoMat = new WeakMap();
  const lofiDedupCache = new Map();
  const linkedPairs = new Set(); // Track { src, lofi?, mirror? } for instant color/map/emissive sync

  function registerLink(srcMat, kind, dstMat) {
    let rec = srcMat.userData._vaultLink;
    if (!rec) {
      rec = { src: srcMat, lofi: null, mirror: null };
      srcMat.userData._vaultLink = rec;
      linkedPairs.add(rec);
    }
    rec[kind] = dstMat;
  }

  function getLofiMaterial(srcMat) {
    if (!srcMat || srcMat.isMeshBasicMaterial || srcMat.isShaderMaterial || srcMat.isLineBasicMaterial) {
      return srcMat;
    }
    if (lofiByPhotoMat.has(srcMat)) return lofiByPhotoMat.get(srcMat);

    const isDynamicSource = !!srcMat.userData?.dynamicMaterial;
    const cacheKey = getMatKey(srcMat, 'lofi');
    let lofiMat = !isDynamicSource ? lofiDedupCache.get(cacheKey) : null;

    if (!lofiMat) {
      lofiMat = new THREE.MeshLambertMaterial({
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color('#ffffff'),
        map: srcMat.map || null,
        alphaMap: srcMat.alphaMap || null,
        alphaTest: srcMat.alphaTest || 0,
        emissive: srcMat.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
        emissiveMap: srcMat.emissiveMap || null,
        emissiveIntensity: srcMat.emissiveIntensity || 0,
        side: srcMat.side,
        transparent: !!srcMat.transparent,
        opacity: srcMat.opacity !== undefined ? srcMat.opacity : 1.0,
        depthWrite: srcMat.depthWrite !== undefined ? srcMat.depthWrite : true,
        blending: srcMat.blending
      });
      lofiMat.userData = { ...(lofiMat.userData || {}), shared: true, isLofiProxy: true };
      if (!isDynamicSource) lofiDedupCache.set(cacheKey, lofiMat);
    }

    lofiByPhotoMat.set(srcMat, lofiMat);
    registerLink(srcMat, 'lofi', lofiMat);
    return lofiMat;
  }

  function getMirrorMaterial(srcMat, clipPlane) {
    if (!srcMat || srcMat.isShaderMaterial || srcMat.isLineBasicMaterial) return null;
    if (mirrorByPhotoMat.has(srcMat)) return mirrorByPhotoMat.get(srcMat);

    const keepAlpha = !!srcMat.transparent && srcMat.opacity !== undefined && srcMat.opacity < 0.9;
    const opts = {
      color: srcMat.color ? srcMat.color.clone() : new THREE.Color('#ffffff'),
      map: srcMat.map || null,
      emissive: srcMat.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveMap: srcMat.emissiveMap || null,
      emissiveIntensity: srcMat.emissiveIntensity !== undefined ? srcMat.emissiveIntensity : 0,
      side: srcMat.side,
      transparent: keepAlpha,
      opacity: keepAlpha ? srcMat.opacity : 1.0,
      depthTest: true,
      depthWrite: keepAlpha ? !!srcMat.depthWrite : true,
      stencilWrite: true,
      stencilWriteMask: 0x00,
      stencilFunc: THREE.EqualStencilFunc,
      stencilRef: 1,
      stencilFuncMask: 0xff,
      stencilFail: THREE.KeepStencilOp,
      stencilZFail: THREE.KeepStencilOp,
      stencilZPass: THREE.KeepStencilOp,
      clippingPlanes: clipPlane ? [clipPlane] : null
    };

    const mirrorMat = srcMat.isMeshBasicMaterial
      ? new THREE.MeshBasicMaterial(opts)
      : new THREE.MeshLambertMaterial(opts);

    mirrorMat.userData = { ...(mirrorMat.userData || {}), shared: true, isMirrorProxy: true };
    mirrorByPhotoMat.set(srcMat, mirrorMat);
    registerLink(srcMat, 'mirror', mirrorMat);
    return mirrorMat;
  }

  function syncLinkedMaterials() {
    linkedPairs.forEach((rec) => {
      const s = rec.src;
      const targets = [rec.lofi, rec.mirror];
      for (let i = 0; i < targets.length; i++) {
        const d = targets[i];
        if (!d) continue;
        if (s.color && d.color) d.color.copy(s.color);
        if (s.emissive && d.emissive) d.emissive.copy(s.emissive);
        if (s.emissiveIntensity !== undefined) d.emissiveIntensity = s.emissiveIntensity;
        if (d.map !== s.map) {
          d.map = s.map || null;
          d.needsUpdate = true;
        }
        if (rec.lofi === d) {
          d.opacity = s.opacity;
          d.depthWrite = s.depthWrite;
          if (d.transparent !== s.transparent) {
            d.transparent = s.transparent;
            d.needsUpdate = true;
          }
        }
      }
    });
  }

  return {
    getLofiMaterial,
    getMirrorMaterial,
    syncLinkedMaterials
  };
}

// Recursive scene-graph fidelity switcher (Realista PBR <-> Lo-Fi Lambert + baked contact decals)
export function applyFidelityRecursive(node, isPhoto, vault) {
  if (!node || node.userData?.noFidelitySwap || node.isLight || node.isLine || node.type === 'BoxHelper') {
    return;
  }

  if (node.isMesh) {
    if (node.userData.isContactShadow) {
      if (node.userData._origContactOp === undefined) {
        node.userData._origContactOp = node.material.opacity;
      }
      node.material.opacity = isPhoto
        ? node.userData._origContactOp
        : Math.min(0.56, node.userData._origContactOp * 1.32);
    } else if (!node.userData.keepOriginalMaterial) {
      if (node.userData._origCastShadow === undefined) {
        node.userData._origCastShadow = node.castShadow;
        node.userData._origReceiveShadow = node.receiveShadow;
      }
      if (!node.userData._photoMat && !node.material?.userData?.isLofiProxy) {
        node.userData._photoMat = node.material;
      }
      const photoMat = node.userData._photoMat || node.material;

      if (isPhoto) {
        if (node.material !== photoMat) node.material = photoMat;
        node.castShadow = node.userData._origCastShadow;
        node.receiveShadow = node.userData._origReceiveShadow;
      } else {
        const lofiMat = Array.isArray(photoMat)
          ? photoMat.map((m) => vault.getLofiMaterial(m))
          : vault.getLofiMaterial(photoMat);
        if (node.material !== lofiMat) node.material = lofiMat;
        node.castShadow = false;
        node.receiveShadow = false;
      }
    }
  }

  const children = node.children;
  for (let i = 0; i < children.length; i++) {
    applyFidelityRecursive(children[i], isPhoto, vault);
  }
}

// Recursive Layer tagging so floorReflector renders major silhouettes & skips micro-clutter
export function tagReflectorLayerRecursive(node, skipPredicate) {
  if (!node) return;
  if (skipPredicate && skipPredicate(node)) {
    node.layers.set(0);
    return;
  }
  if (node.isMesh || node.isLight) {
    node.layers.enable(1);
  }
  const children = node.children;
  for (let i = 0; i < children.length; i++) {
    tagReflectorLayerRecursive(children[i], skipPredicate);
  }
}

// Recursive post-order GPU resource disposal (respects shared geometries & cached textures)
export function disposeHierarchyRecursive(node) {
  if (!node) return;
  const children = node.children;
  for (let i = children.length - 1; i >= 0; i--) {
    disposeHierarchyRecursive(children[i]);
  }
  if (node.geometry && !node.geometry.userData?.shared) {
    node.geometry.dispose();
  }
  if (node.material) {
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    mats.forEach((m) => {
      if (!m || m.userData?.shared) return;
      if (m.map && !m.map.userData?.shared) m.map.dispose();
      if (m.normalMap && !m.normalMap.userData?.shared) m.normalMap.dispose();
      if (m.roughnessMap && !m.roughnessMap.userData?.shared) m.roughnessMap.dispose();
      m.dispose();
    });
  }
  if (node.userData?._photoMat && !node.userData._photoMat.userData?.shared) {
    const pm = node.userData._photoMat;
    if (pm.map && !pm.map.userData?.shared) pm.map.dispose();
    if (pm.normalMap && !pm.normalMap.userData?.shared) pm.normalMap.dispose();
    pm.dispose();
  }
}

// -----------------------------------------------------------------------------
// 2. INVARIANT-TOPOLOGY FIXED ACCENT LIGHT POOL (ZERO SHADER RECOMPILES!)
// -----------------------------------------------------------------------------
export function createAccentLightPool(scene, maxSlots = 8) {
  const slots = [];
  for (let i = 0; i < maxSlots; i++) {
    const p = new THREE.PointLight('#ffcf87', 0, 280, 1.15);
    p.visible = true; // ALWAYS visible so NUM_POINT_LIGHTS never changes!
    p.position.set(115, -500, 175);
    p.layers.enable(1);
    scene.add(p);
    slots.push(p);
  }
  const tmpVec = new THREE.Vector3();

  function sync(movableItems, extraLights = []) {
    const candidates = [];
    for (let i = 0; i < movableItems.length; i++) {
      const item = movableItems[i];
      if (!item || !item.group.visible || !item.lightConfig) continue;
      const cfg = item.lightConfig;
      if (item.lightEnabled === false || cfg.intensity <= 0) continue;
      tmpVec.copy(cfg.localPos || new THREE.Vector3(0, item.h * 0.6, 0));
      item.group.updateMatrixWorld(true);
      item.group.localToWorld(tmpVec);
      candidates.push({
        pos: tmpVec.clone(),
        color: item.finishColor || cfg.color || '#ffcf87',
        intensity: cfg.intensity * (item.audioBoost || 1),
        distance: cfg.distance || 260,
        decay: cfg.decay || 1.15
      });
    }
    if (Array.isArray(extraLights)) {
      for (let i = 0; i < extraLights.length; i++) {
        const ex = extraLights[i];
        if (!ex || !ex.enabled || !ex.intensity || ex.intensity <= 0) continue;
        candidates.push({
          pos: ex.pos,
          color: ex.color || '#ffd28a',
          intensity: ex.intensity,
          distance: ex.distance || 220,
          decay: ex.decay || 1.15
        });
      }
    }
    if (candidates.length > slots.length) {
      candidates.sort((a, b) => b.intensity - a.intensity);
    }

    let used = 0;
    for (let i = 0; i < candidates.length && used < slots.length; i++) {
      const c = candidates[i];
      const slot = slots[used++];
      slot.position.copy(c.pos);
      slot.color.set(c.color);
      slot.intensity = c.intensity;
      slot.distance = c.distance;
      slot.decay = c.decay;
    }
    for (let j = used; j < slots.length; j++) {
      slots[j].intensity = 0;
    }
  }

  return { slots, sync };
}

// -----------------------------------------------------------------------------
// 3. HARDWARE STENCIL PORTAL MIRROR SYSTEM (DUPLICATED PROXY ROOM INVISIBLE TO CAMERA)
// -----------------------------------------------------------------------------
export function createMirrorPortalSystem({
  camera,
  mirrorNormal,
  mirrorCenter,
  mirrorPlane,
  mirrorGlass,
  mirrorOpacityProxy,
  vault
}) {
  const mirrorScene = new THREE.Scene();

  // Reflection transformation across mirrorPlane
  const nx = mirrorNormal.x, ny = mirrorNormal.y, nz = mirrorNormal.z;
  const d = mirrorPlane.constant;
  const reflectMatrix = new THREE.Matrix4().set(
    1 - 2 * nx * nx, -2 * nx * ny,     -2 * nx * nz,     -2 * d * nx,
    -2 * nx * ny,     1 - 2 * ny * ny, -2 * ny * nz,     -2 * d * ny,
    -2 * nx * nz,    -2 * ny * nz,      1 - 2 * nz * nz, -2 * d * nz,
    0,                0,                0,                1
  );

  // Physically matched mirrored lighting rig (0 shadow maps, exact reflected world coords & Kelvin colors!)
  const mirrorHemi = new THREE.HemisphereLight('#fffaf2', '#b8b4ac', 0.48);
  const mirrorBounceDir = new THREE.DirectionalLight('#fffbf4', 0.20);
  const reflBounceFrom = new THREE.Vector3(115, 25, 175).applyMatrix4(reflectMatrix);
  const reflBounceTo = new THREE.Vector3(115, 220, 195).applyMatrix4(reflectMatrix);
  mirrorBounceDir.position.copy(reflBounceFrom);
  mirrorBounceDir.target.position.copy(reflBounceTo);
  mirrorScene.add(mirrorHemi, mirrorBounceDir, mirrorBounceDir.target);

  const mirrorCeilingLights = CEILING_LEDS.map((cfg) => {
    const p = new THREE.Vector3(cfg.x, H - 22, cfg.id === 'front' ? cfg.z - 14 : cfg.z).applyMatrix4(reflectMatrix);
    const pt = new THREE.PointLight('#fffaf2', 66, 360, 0.92);
    pt.position.copy(p);
    mirrorScene.add(pt);
    return { id: cfg.id, light: pt };
  });

  const mirrorFloorBounce = new THREE.PointLight('#fffaf2', 22, 230, 1.02);
  mirrorFloorBounce.position.copy(new THREE.Vector3(115, 118, 168).applyMatrix4(reflectMatrix));
  mirrorScene.add(mirrorFloorBounce);

  const mirrorClosetBounce = new THREE.PointLight('#fff8ee', 18, 145, 1.10);
  mirrorClosetBounce.position.copy(new THREE.Vector3(-6, 138, 268).applyMatrix4(reflectMatrix));
  mirrorScene.add(mirrorClosetBounce);

  // Clipping plane keeping only points strictly BEHIND the mirror surface
  const mirrorBehindPlane = mirrorPlane.clone().negate();
  mirrorBehindPlane.constant -= 0.4;

  const mirrorRoot = new THREE.Group();
  mirrorRoot.matrixAutoUpdate = false;
  mirrorRoot.matrix.copy(reflectMatrix);
  mirrorScene.add(mirrorRoot);

  const staticProxyGroup = new THREE.Group();
  mirrorRoot.add(staticProxyGroup);

  const movableProxyGroup = new THREE.Group();
  mirrorRoot.add(movableProxyGroup);

  // Stencil Portal Passes (Tiny isolated helper scenes)
  const maskScene = new THREE.Scene();
  const maskMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    depthTest: true,
    stencilWrite: true,
    stencilWriteMask: 0xff,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilRef: 1,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.ReplaceStencilOp
  });
  const maskMesh = new THREE.Mesh(mirrorGlass.geometry, maskMat);
  maskMesh.matrixAutoUpdate = false;
  maskMesh.frustumCulled = false;
  maskScene.add(maskMesh);

  // Depth Reset Mesh strictly over mirror quad using vertex clip-depth (0 gl_FragDepth -> preserves Early-Z!)
  const depthResetScene = new THREE.Scene();
  const depthResetMat = new THREE.ShaderMaterial({
    vertexShader: `
      void main() {
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        clipPos.z = clipPos.w * 0.99995;
        gl_Position = clipPos;
      }
    `,
    fragmentShader: `
      void main() {
        gl_FragColor = vec4(0.0);
      }
    `,
    colorWrite: false,
    depthTest: true,
    depthFunc: THREE.AlwaysDepth,
    depthWrite: true,
    stencilWrite: true,
    stencilWriteMask: 0x00,
    stencilFunc: THREE.EqualStencilFunc,
    stencilRef: 1,
    stencilFuncMask: 0xff,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp
  });
  const depthResetMesh = new THREE.Mesh(mirrorGlass.geometry, depthResetMat);
  depthResetMesh.matrixAutoUpdate = false;
  depthResetMesh.frustumCulled = false;
  depthResetScene.add(depthResetMesh);

  // Subtle realistic silvered-glass reflectance (~94%) & crisp neutral bevel rim (stencil == 1)
  const overlayScene = new THREE.Scene();
  const overlayMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 1.0 },
      uBrightness: { value: 0.85 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uBrightness;
      varying vec2 vUv;
      void main() {
        float edge = smoothstep(0.0, 0.018, vUv.x) * smoothstep(1.0, 0.982, vUv.x) *
                     smoothstep(0.0, 0.010, vUv.y) * smoothstep(1.0, 0.990, vUv.y);
        float rim = (1.0 - edge);
        // Ultra-subtle neutral-glass absorption (~6%) so reflected colors match the real room seamlessly
        vec3 glassAbsorb = vec3(0.02, 0.024, 0.024);
        vec3 rimTint = vec3(0.86, 0.86, 0.84) * clamp(uBrightness, 0.04, 1.0);
        vec3 col = mix(glassAbsorb, rimTint, rim * 0.72);
        float alpha = mix(0.055, 0.12 * clamp(uBrightness, 0.15, 1.0) + 0.04, rim);
        gl_FragColor = vec4(col, alpha * uOpacity);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    stencilWrite: true,
    stencilWriteMask: 0x00,
    stencilFunc: THREE.EqualStencilFunc,
    stencilRef: 1,
    stencilFuncMask: 0xff,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp
  });
  const overlayMesh = new THREE.Mesh(mirrorGlass.geometry, overlayMat);
  overlayMesh.matrixAutoUpdate = false;
  overlayMesh.frustumCulled = false;
  overlayScene.add(overlayMesh);

  // Recursive mirror proxy builder: shares BufferGeometry & transforms, skips micro-clutter
  function cloneSubtreeRecursive(src, targetParent, bindings, isStaticShell) {
    if (!src || src.userData?.skipMirror || src.isLight || src.isLine || src.type === 'BoxHelper') {
      return;
    }

    let proxyNode = null;
    if (src.isInstancedMesh) {
      const mMat = vault.getMirrorMaterial(src.userData?._photoMat || src.material, mirrorBehindPlane);
      if (mMat) {
        const inst = new THREE.InstancedMesh(src.geometry, mMat, src.count);
        inst.instanceMatrix = src.instanceMatrix;
        inst.instanceColor = src.instanceColor;
        inst.frustumCulled = false;
        proxyNode = inst;
      }
    } else if (src.isMesh) {
      const srcMat = src.userData?._photoMat || src.material;
      const mMat = Array.isArray(srcMat)
        ? srcMat.map((m) => vault.getMirrorMaterial(m, mirrorBehindPlane))
        : vault.getMirrorMaterial(srcMat, mirrorBehindPlane);
      if (mMat) {
        proxyNode = new THREE.Mesh(src.geometry, mMat);
      }
    } else if (src.isGroup || src.isObject3D) {
      proxyNode = new THREE.Group();
    }

    if (!proxyNode) return;

    proxyNode.position.copy(src.position);
    proxyNode.rotation.copy(src.rotation);
    proxyNode.scale.copy(src.scale);
    proxyNode.visible = isStaticShell ? (src.userData?.mirrorForceVisible ?? true) : src.visible;
    targetParent.add(proxyNode);

    if (bindings && !isStaticShell) {
      bindings.push({ src, dst: proxyNode });
    }

    const children = src.children;
    for (let i = 0; i < children.length; i++) {
      cloneSubtreeRecursive(children[i], proxyNode, bindings, isStaticShell);
    }
  }

  let movableBindings = [];
  let movablesDirty = true;

  function buildStaticShell(shellGroup) {
    staticProxyGroup.clear();
    cloneSubtreeRecursive(shellGroup, staticProxyGroup, null, true);
    mirrorRoot.updateMatrixWorld(true);
  }

  function markMovablesDirty() {
    movablesDirty = true;
  }

  function rebuildMovables(movableItems) {
    movableProxyGroup.clear();
    movableBindings = [];
    for (let i = 0; i < movableItems.length; i++) {
      const item = movableItems[i];
      if (!item || !item.group) continue;
      cloneSubtreeRecursive(item.group, movableProxyGroup, movableBindings, false);
    }
    mirrorRoot.updateMatrixWorld(true);
    movablesDirty = false;
  }

  function syncMovables(movableItems) {
    if (movablesDirty) {
      rebuildMovables(movableItems);
      return;
    }
    for (let i = 0; i < movableBindings.length; i++) {
      const b = movableBindings[i];
      b.dst.position.copy(b.src.position);
      b.dst.rotation.copy(b.src.rotation);
      b.dst.scale.copy(b.src.scale);
      b.dst.visible = b.src.visible;
    }
    mirrorRoot.updateMatrixWorld(true);
  }

  const _tmpMirrorCol = new THREE.Color();

  function syncLighting(state = {}) {
    const mood = state.mood || 'natural';
    const isNight = mood === 'noche';
    const inHousePlay = !!state.inHousePlay;
    const ledScale = Math.max(0, Math.min(1.5, Number(state.ledScale ?? 1.0)));
    const fixtures = Array.isArray(state.fixtures) ? state.fixtures : [];

    let totalEff = 0;
    let activeCount = 0;
    let rSum = 0, gSum = 0, bSum = 0;

    mirrorCeilingLights.forEach((entry, idx) => {
      const fix = fixtures[idx] || { enabled: ledScale > 0.02, intensity: 1.0, hex: '#fffaf2' };
      const eff = fix.enabled ? ledScale * (fix.intensity ?? 1.0) : 0;
      const on = fix.enabled && eff > 0.02;
      _tmpMirrorCol.set(fix.hex || '#fffaf2');
      entry.light.color.copy(_tmpMirrorCol);
      // Calibrated to match the real room's localized SpotLight + PointLight diffuse luminance
      entry.light.intensity = on ? (isNight ? 36 : (inHousePlay ? 72 : 66)) * eff : 0;
      if (on) {
        totalEff += eff;
        activeCount++;
        rSum += _tmpMirrorCol.r * eff;
        gSum += _tmpMirrorCol.g * eff;
        bSum += _tmpMirrorCol.b * eff;
      }
    });

    const anyOn = activeCount > 0;
    const avgEff = anyOn ? totalEff / mirrorCeilingLights.length : 0;

    // Blended active LED color so mirror ambient & bounce match real 2200K..6500K temperature exactly!
    if (anyOn && totalEff > 0.001) {
      _tmpMirrorCol.setRGB(rSum / totalEff, gSum / totalEff, bSum / totalEff);
    } else if (mood === 'rgb') {
      _tmpMirrorCol.set('#93c5fd');
    } else if (mood === 'calido') {
      _tmpMirrorCol.set('#fde68a');
    } else if (isNight) {
      _tmpMirrorCol.set('#475569');
    } else {
      _tmpMirrorCol.set('#fffaf2');
    }

    mirrorFloorBounce.color.copy(_tmpMirrorCol);
    mirrorFloorBounce.intensity = anyOn ? (isNight ? 12 : (inHousePlay ? 30 : 22)) * avgEff : 0;

    mirrorClosetBounce.color.copy(_tmpMirrorCol);
    mirrorClosetBounce.intensity = anyOn ? (isNight ? 10 : (inHousePlay ? 24 : 18)) * avgEff : 0;

    if (mood === 'rgb') {
      mirrorHemi.color.set('#a5b4fc');
      mirrorHemi.groundColor.set('#2e2568');
      mirrorBounceDir.color.set('#c4b5fd');
    } else if (isNight && !anyOn) {
      mirrorHemi.color.set('#3a4a66');
      mirrorHemi.groundColor.set('#0e121a');
      mirrorBounceDir.color.set('#475569');
    } else {
      // Warm-neutral matched hemisphere matching the active ceiling LED Kelvin instead of cold blue!
      mirrorHemi.color.copy(_tmpMirrorCol);
      mirrorHemi.groundColor.copy(_tmpMirrorCol).multiplyScalar(0.62);
      mirrorBounceDir.color.copy(_tmpMirrorCol);
    }

    const baseHemi = isNight ? 0.10 : (mood === 'calido' ? 0.28 : (mood === 'rgb' ? 0.22 : 0.32));
    const baseDir = isNight ? 0.04 : (mood === 'calido' ? 0.12 : (mood === 'rgb' ? 0.10 : 0.14));
    if (anyOn) {
      const scale = Math.min(1.25, 0.35 + 0.65 * avgEff);
      // In Play Mode, real room relies on localized lights (global hemi=0.024), so keep mirror hemi subtle too!
      mirrorHemi.intensity = (inHousePlay ? (isNight ? 0.04 : 0.10) : baseHemi) * scale;
      mirrorBounceDir.intensity = (inHousePlay ? 0.04 : baseDir) * scale;
    } else {
      // True closed-room darkness in mirror when bedroom LEDs are switched OFF in Play Mode!
      mirrorHemi.intensity = inHousePlay ? (isNight ? 0.008 : 0.022) : baseHemi * 0.22;
      mirrorBounceDir.intensity = inHousePlay ? 0.004 : baseDir * 0.20;
    }

    const visBright = anyOn ? Math.min(1.0, 0.35 + 0.65 * avgEff) : (inHousePlay ? 0.06 : 0.25);
    overlayMat.uniforms.uBrightness.value = visBright;
  }

  function setMood(mood, ledScale) {
    syncLighting({ mood, ledScale });
  }

  // Frustum + Mirror Facing Early-Out
  const _frustum = new THREE.Frustum();
  const _projScreenMat = new THREE.Matrix4();
  const _mirrorBox = new THREE.Box3();

  function isMirrorVisible(cam) {
    if (!mirrorGlass.visible || mirrorOpacityProxy.opacity < 0.75) return false;
    if (mirrorPlane.distanceToPoint(cam.position) <= 1.0) return false;
    cam.updateMatrixWorld();
    _projScreenMat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMat);
    mirrorGlass.updateWorldMatrix(true, false);
    if (!mirrorGlass.geometry.boundingBox) mirrorGlass.geometry.computeBoundingBox();
    _mirrorBox.copy(mirrorGlass.geometry.boundingBox).applyMatrix4(mirrorGlass.matrixWorld);
    return _frustum.intersectsBox(_mirrorBox);
  }

  function renderMainAndMirror(renderer, scene, renderTarget, movableItems, skipMirror = false) {
    vault.syncLinkedMaterials();
    const camCanSeeMirror = !skipMirror && isMirrorVisible(camera);

    const prevMirrorVis = mirrorGlass.visible;
    const prevAutoClear = renderer.autoClear;

    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = true;

    // Main Scene Pass (mirrorGlass omitted so column behind sits deeper and foreground occluders keep closer depth)
    mirrorGlass.visible = false;
    renderer.render(scene, camera);
    renderer.autoClear = false;

    if (camCanSeeMirror) {
      syncMovables(movableItems);
      maskMesh.matrix.copy(mirrorGlass.matrixWorld);
      maskMesh.matrixWorld.copy(mirrorGlass.matrixWorld);
      depthResetMesh.matrix.copy(mirrorGlass.matrixWorld);
      depthResetMesh.matrixWorld.copy(mirrorGlass.matrixWorld);
      overlayMesh.matrix.copy(mirrorGlass.matrixWorld);
      overlayMesh.matrixWorld.copy(mirrorGlass.matrixWorld);
      overlayMat.uniforms.uOpacity.value = mirrorOpacityProxy.opacity;

      // 1) Mark visible unoccluded mirror rectangle in Stencil = 1
      renderer.render(maskScene, camera);

      // 2) Clear Depth inside Stencil = 1 over mirror quad (vertex clip-depth preserves Early-Z!)
      renderer.render(depthResetScene, camera);

      // 3) Render mirrored lightweight proxy room clipped behind mirror (Hardware early stencil rejects ~95% pixels!)
      renderer.render(mirrorScene, camera);

      // 4) Draw crisp glass reflection sheen & edge bevel over Stencil = 1
      renderer.render(overlayScene, camera);
    }

    mirrorGlass.visible = prevMirrorVis;
    renderer.autoClear = prevAutoClear;
    return camCanSeeMirror;
  }

  // ---------------------------------------------------------------------------
  // RADIOHEAD "KID A MNESIA" STYLIZED MIRROR AVATAR (Full articulated body + glowing blinking eyes!)
  // ---------------------------------------------------------------------------
  const mirrorAvatar = createArticulatedKidAvatar({
    parent: mirrorRoot,
    mode: 'mirror',
    wrapMaterial: (m) => vault.getMirrorMaterial(m, mirrorBehindPlane)
  });

  return {
    mirrorScene,
    buildStaticShell,
    markMovablesDirty,
    setMood,
    syncLighting,
    isMirrorVisible,
    renderMainAndMirror,
    updatePlayerAvatar: mirrorAvatar.update,
    triggerAvatarQuirk: mirrorAvatar.triggerQuirk
  };
}
