import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
  return `${tag}|${col}|${em}|${m.emissiveIntensity || 0}|${mapId}|${emMapId}|${m.side}|${m.transparent ? 1 : 0}|${m.opacity}|${m.depthWrite ? 1 : 0}`;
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

  // Lightweight interior bounce lights for mirror reflection (0 shadow maps!)
  const mirrorHemi = new THREE.HemisphereLight('#eef2f8', '#5f6775', 0.62);
  const mirrorKey = new THREE.DirectionalLight('#fff8ee', 0.48);
  mirrorKey.position.set(155, 228, 210);
  mirrorKey.target.position.set(85, 40, 430);
  mirrorScene.add(mirrorHemi, mirrorKey, mirrorKey.target);

  // Reflection transformation across mirrorPlane
  const nx = mirrorNormal.x, ny = mirrorNormal.y, nz = mirrorNormal.z;
  const d = mirrorPlane.constant;
  const reflectMatrix = new THREE.Matrix4().set(
    1 - 2 * nx * nx, -2 * nx * ny,     -2 * nx * nz,     -2 * d * nx,
    -2 * nx * ny,     1 - 2 * ny * ny, -2 * ny * nz,     -2 * d * ny,
    -2 * nx * nz,    -2 * ny * nz,      1 - 2 * nz * nz, -2 * d * nz,
    0,                0,                0,                1
  );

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

  // Subtle mirror glass depth tint & delicate bevel edge overlay (stencil == 1)
  const overlayScene = new THREE.Scene();
  const overlayMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 1.0 },
      uBrightness: { value: 0.72 }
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
        float edge = smoothstep(0.0, 0.022, vUv.x) * smoothstep(1.0, 0.978, vUv.x) *
                     smoothstep(0.0, 0.012, vUv.y) * smoothstep(1.0, 0.988, vUv.y);
        float rim = (1.0 - edge);
        // Realistic silvered-glass absorption tint + subtle brightness-scaled bevel rim
        vec3 glassDark = vec3(0.03, 0.045, 0.06);
        vec3 rimTint = vec3(0.76, 0.82, 0.88) * clamp(uBrightness, 0.04, 1.0);
        vec3 col = mix(glassDark, rimTint, rim * 0.78);
        float alpha = mix(0.20, 0.14 * clamp(uBrightness, 0.15, 1.0) + 0.08, rim);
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

  function setMood(mood, ledScale) {
    const mul = mood === 'noche' ? 0.30 : (mood === 'calido' ? 0.88 : 1.0);
    const clampedLed = Math.max(0, Math.min(1.5, Number(ledScale) || 0));
    const dim = Math.max(0.045, 0.03 + clampedLed * 0.75) * mul;
    if (mood === 'rgb') {
      mirrorHemi.color.set('#93c5fd');
      mirrorHemi.groundColor.set('#282563');
      mirrorKey.color.set('#c4b5fd');
    } else if (mood === 'calido') {
      mirrorHemi.color.set('#fde68a');
      mirrorHemi.groundColor.set('#6e5740');
      mirrorKey.color.set('#ffdfaa');
    } else if (mood === 'noche') {
      mirrorHemi.color.set('#475569');
      mirrorHemi.groundColor.set('#141c2c');
      mirrorKey.color.set('#64748b');
    } else {
      mirrorHemi.color.set('#eef2f8');
      mirrorHemi.groundColor.set('#646d7a');
      mirrorKey.color.set('#fff8ee');
    }
    mirrorHemi.intensity = 0.78 * dim;
    mirrorKey.intensity = 0.62 * dim;
    overlayMat.uniforms.uBrightness.value = Math.min(1.0, dim * 1.15);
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

  function renderMainAndMirror(renderer, scene, renderTarget, movableItems) {
    vault.syncLinkedMaterials();
    const camCanSeeMirror = isMirrorVisible(camera);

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
  // RADIOHEAD "KID A MNESIA" STYLIZED MIRROR AVATAR (Visible ONLY in reflection)
  // ---------------------------------------------------------------------------
  function buildKidAmnesiaAvatar() {
    const root = new THREE.Group();
    root.visible = false;

    const toMirrorMat = (m) => vault.getMirrorMaterial(m, mirrorBehindPlane);

    // Linocut / Stanley Donwood style face texture (high-contrast ink + chalk + crimson)
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = 256;
    faceCanvas.height = 256;
    const fCtx = faceCanvas.getContext('2d');
    if (fCtx) {
      fCtx.fillStyle = '#0d0f15';
      fCtx.fillRect(0, 0, 256, 256);
      // Hand-cut chalk paper mask silhouette
      fCtx.fillStyle = '#ece8df';
      fCtx.beginPath();
      fCtx.moveTo(42, 46);
      fCtx.lineTo(212, 38);
      fCtx.lineTo(224, 152);
      fCtx.lineTo(192, 224);
      fCtx.lineTo(66, 220);
      fCtx.lineTo(30, 146);
      fCtx.closePath();
      fCtx.fill();
      // Subtle ink scratch lines across mask
      fCtx.strokeStyle = 'rgba(13,15,21,0.16)';
      fCtx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        fCtx.beginPath();
        fCtx.moveTo(32 + i * 14, 34);
        fCtx.lineTo(26 + i * 15, 226);
        fCtx.stroke();
      }
      // Iconic Modified-Bear / Kid A Mnesia asymmetric jagged grin
      fCtx.fillStyle = '#0b0d12';
      fCtx.beginPath();
      fCtx.moveTo(56, 150);
      fCtx.quadraticCurveTo(128, 174, 200, 144);
      fCtx.lineTo(192, 198);
      fCtx.quadraticCurveTo(128, 218, 64, 196);
      fCtx.closePath();
      fCtx.fill();
      // Stark triangular paper-cut teeth
      fCtx.fillStyle = '#ece8df';
      const teethX = [72, 92, 114, 136, 158, 180];
      teethX.forEach((tx, idx) => {
        fCtx.beginPath();
        fCtx.moveTo(tx - 8, 157 + (idx % 2) * 3);
        fCtx.lineTo(tx, 180 + (idx % 3) * 4);
        fCtx.lineTo(tx + 8, 157 + (idx % 2) * 3);
        fCtx.closePath();
        fCtx.fill();
      });
      // Slight crimson ink smudge under left eye
      fCtx.fillStyle = 'rgba(185, 28, 28, 0.72)';
      fCtx.fillRect(68, 126, 24, 5);
    }
    const faceTex = new THREE.CanvasTexture(faceCanvas);
    faceTex.colorSpace = THREE.SRGBColorSpace;

    // Etched charcoal cloak texture
    const cloakCanvas = document.createElement('canvas');
    cloakCanvas.width = 128;
    cloakCanvas.height = 256;
    const cCtx = cloakCanvas.getContext('2d');
    if (cCtx) {
      cCtx.fillStyle = '#101218';
      cCtx.fillRect(0, 0, 128, 256);
      cCtx.strokeStyle = 'rgba(236,232,223,0.18)';
      cCtx.lineWidth = 2;
      for (let i = 0; i < 16; i++) {
        cCtx.beginPath();
        cCtx.moveTo(0, i * 16 + 4);
        cCtx.lineTo(128, i * 16 + (i % 2 ? 12 : -2));
        cCtx.stroke();
      }
      // Subtle Kid A red peak stripe across chest
      cCtx.fillStyle = '#b91c1c';
      cCtx.beginPath();
      cCtx.moveTo(0, 86);
      cCtx.lineTo(38, 66);
      cCtx.lineTo(68, 84);
      cCtx.lineTo(98, 60);
      cCtx.lineTo(128, 82);
      cCtx.lineTo(128, 96);
      cCtx.lineTo(0, 96);
      cCtx.closePath();
      cCtx.fill();
    }
    const cloakTex = new THREE.CanvasTexture(cloakCanvas);
    cloakTex.colorSpace = THREE.SRGBColorSpace;

    const inkMat = toMirrorMat(new THREE.MeshStandardMaterial({ color: '#101218', roughness: 0.92 }));
    const cloakMat = toMirrorMat(new THREE.MeshStandardMaterial({ map: cloakTex, color: '#ffffff', roughness: 0.9 }));
    const chalkMat = toMirrorMat(new THREE.MeshStandardMaterial({ color: '#ece8df', roughness: 0.85 }));
    const redMat = toMirrorMat(new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.72 }));
    const eyeGlowMat = toMirrorMat(new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#f8fafc',
      emissiveIntensity: 1.65,
      roughness: 0.2
    }));
    const faceMat = toMirrorMat(new THREE.MeshStandardMaterial({ map: faceTex, color: '#ffffff', roughness: 0.88 }));

    const bodyPivot = new THREE.Group();
    bodyPivot.scale.set(0.90, 0.87, 0.90);
    root.add(bodyPivot);

    // Tapered angular paper-cut tunic / torso (slightly asymmetric surreal proportions)
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 17.5, 66, 6), cloakMat);
    torso.position.set(0, 108, 0);
    torso.scale.set(1.22, 1, 0.68);
    bodyPivot.add(torso);

    // Jagged sculptural collar & shoulder mantle
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 12.0, 9, 5), inkMat);
    collar.position.set(0, 140, 0);
    collar.scale.set(1.25, 1, 0.75);
    collar.rotation.y = 0.18;
    bodyPivot.add(collar);

    // Thin crimson scarf / neck accent
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(10, 4.5, 10), redMat);
    scarf.position.set(0, 146, 0);
    scarf.rotation.y = 0.35;
    bodyPivot.add(scarf);

    // Spindly crooked neck + articulated Kid A Mnesia head pivot
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 152, 0);
    bodyPivot.add(headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 12, 6), inkMat);
    neck.position.set(0, -2, 0);
    neck.rotation.z = 0.08;
    headPivot.add(neck);

    // Angular sculpted Modified-Bear / Minotaur head block (facing -Z!)
    const headBox = new THREE.Mesh(new THREE.BoxGeometry(19.5, 18.5, 15.5), [
      inkMat, inkMat, inkMat, inkMat, inkMat, faceMat // -Z is material index 5!
    ]);
    headBox.position.set(0, 12.5, -0.5);
    headBox.rotation.z = -0.04;
    headPivot.add(headBox);

    // Two sharp asymmetric pointy bear/spirit ear-horns
    const earL = new THREE.Mesh(new THREE.ConeGeometry(4.2, 13.5, 4), inkMat);
    earL.position.set(-7.6, 26.5, -0.8);
    earL.rotation.z = 0.24;
    earL.rotation.y = 0.3;
    const earR = new THREE.Mesh(new THREE.ConeGeometry(4.0, 15.0, 4), inkMat);
    earR.position.set(7.4, 27.2, -0.5);
    earR.rotation.z = -0.32;
    earR.rotation.y = -0.25;
    // Inner chalk ear slashes
    const earInnerL = new THREE.Mesh(new THREE.ConeGeometry(1.8, 7.5, 3), chalkMat);
    earInnerL.position.set(-7.3, 25.0, -3.2);
    earInnerL.rotation.z = 0.24;
    const earInnerR = new THREE.Mesh(new THREE.ConeGeometry(1.7, 8.2, 3), chalkMat);
    earInnerR.position.set(7.1, 25.5, -3.0);
    earInnerR.rotation.z = -0.32;
    headPivot.add(earL, earR, earInnerL, earInnerR);

    // Surreal uneven glowing eyes on -Z face (blinkable via scale.y!)
    const eyeL = new THREE.Mesh(new THREE.CircleGeometry(2.4, 8), eyeGlowMat);
    eyeL.position.set(-4.3, 14.5, -8.5);
    eyeL.rotation.y = Math.PI;
    const eyeR = new THREE.Mesh(new THREE.CircleGeometry(1.85, 8), eyeGlowMat);
    eyeR.position.set(4.5, 15.2, -8.5);
    eyeR.rotation.y = Math.PI;
    // Tiny dark ink pupils
    const pupilL = new THREE.Mesh(new THREE.CircleGeometry(0.75, 6), inkMat);
    pupilL.position.set(-4.2, 14.4, -8.65);
    pupilL.rotation.y = Math.PI;
    const pupilR = new THREE.Mesh(new THREE.CircleGeometry(0.62, 6), inkMat);
    pupilR.position.set(4.4, 15.1, -8.65);
    pupilR.rotation.y = Math.PI;
    headPivot.add(eyeL, eyeR, pupilL, pupilR);

    // Long spindly articulated arms
    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 16.5, 138, 0);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.5, 58, 6), inkMat);
      upper.position.set(side * 1.5, -28, 0);
      upper.rotation.z = side * 0.08;
      // Stylized chalk-white claw/mitten hand
      const hand = new THREE.Mesh(new THREE.OctahedronGeometry(3.4, 0), chalkMat);
      hand.position.set(side * 3.8, -58, -1.5);
      hand.scale.set(0.85, 1.35, 0.7);
      shoulder.add(upper, hand);
      bodyPivot.add(shoulder);
      return shoulder;
    };
    const armL = makeArm(-1);
    const armR = makeArm(1);

    // Spindly ink-stick legs
    const makeLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 6.8, 76, 0);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 1.6, 74, 6), inkMat);
      leg.position.set(0, -37, 0);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.6, 13.5), inkMat);
      foot.position.set(0, -74, -3.5);
      hip.add(leg, foot);
      bodyPivot.add(hip);
      return hip;
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);

    let stridePhase = 0;
    let quirkUntil = 0;
    let quirkSign = 1;

    function triggerQuirk() {
      quirkUntil = performance.now() * 0.001 + 1.65;
      quirkSign = -quirkSign;
    }

    function update({ visible = false, x = 0, y = 154, z = 0, yaw = 0, pitch = 0, posture = 'STANDING', speed = 0, timeSec = 0 } = {}) {
      root.visible = !!visible;
      if (!visible) return;

      const isSeated = posture === 'SEATED_CHAIR' || posture === 'USING_PC' || posture === 'PLAYING_PIANO';
      const isLying = posture === 'LYING_BED' || posture === 'SITTING_BED_EDGE';
      const isCrouch = posture === 'CROUCHING';

      // Position slightly offset backward from camera eye plane so face sits at natural body center
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const backShift = isLying ? 0 : 9.0;
      root.position.set(x - fwdX * backShift, 0, z - fwdZ * backShift);
      root.rotation.set(0, yaw, 0);

      // Subtle uncanny breathing + Kid A Mnesia head curiosity tilt (+ interactive mirror tap quirk!)
      const nowSec = performance.now() * 0.001;
      const quirkRem = Math.max(0, quirkUntil - nowSec);
      const quirkEnv = quirkRem > 0 ? Math.sin((quirkRem / 1.65) * Math.PI) : 0;

      const breathe = Math.sin(timeSec * 1.9) * 0.85;
      const weirdTilt = Math.sin(timeSec * 0.85) * 0.065 + quirkEnv * 0.30 * quirkSign;
      const blinkCycle = timeSec % 4.7;
      const quirkBlink = quirkRem > 1.25 && quirkRem < 1.38;
      const eyeScaleY = ((blinkCycle > 4.52 && blinkCycle < 4.66) || quirkBlink) ? 0.08 : 1.0;
      eyeL.scale.y = eyeScaleY;
      eyeR.scale.y = eyeScaleY;
      pupilL.scale.y = eyeScaleY;
      pupilR.scale.y = eyeScaleY;

      if (posture === 'LYING_BED') {
        bodyPivot.position.set(0, 62, 0);
        bodyPivot.rotation.set(Math.PI * 0.44, 0, 0);
        headPivot.rotation.set(-0.35 + pitch * 0.4, 0, weirdTilt);
        armL.rotation.set(-0.2, 0, -0.15);
        armR.rotation.set(-0.2, 0, 0.15);
        legL.rotation.set(0.08, 0, 0);
        legR.rotation.set(0.05, 0, 0);
      } else if (isSeated || posture === 'SITTING_BED_EDGE') {
        bodyPivot.position.set(0, Math.max(-44, y - 154) + breathe * 0.4, 0);
        bodyPivot.rotation.set(0.05, 0, 0);
        headPivot.rotation.set(THREE.MathUtils.clamp(pitch, -0.6, 0.6), 0, weirdTilt);
        const reach = (posture === 'USING_PC' || posture === 'PLAYING_PIANO') ? 0.72 : 0.35;
        const playWiggle = posture === 'PLAYING_PIANO' ? Math.sin(timeSec * 8.0) * 0.08 : 0;
        armL.rotation.set(reach + playWiggle, 0, -0.12);
        armR.rotation.set(reach - playWiggle, 0, 0.12);
        legL.rotation.set(1.25, 0, 0);
        legR.rotation.set(1.25, 0, 0);
      } else {
        const heightOffset = isCrouch ? (y - 154) : breathe;
        bodyPivot.position.set(0, heightOffset, 0);
        bodyPivot.rotation.set(isCrouch ? 0.24 : 0, 0, Math.sin(timeSec * 0.7) * 0.015);
        headPivot.rotation.set(THREE.MathUtils.clamp(pitch, -0.65, 0.65), 0, weirdTilt);

        if (speed > 4) {
          stridePhase += 0.15 * Math.min(2, speed / 75);
        } else {
          stridePhase *= 0.88;
        }
        const swing = Math.sin(stridePhase) * Math.min(0.42, speed * 0.0048);
        const pushing = posture === 'DRAGGING_CHAIR' ? 0.85 : 0;
        const waveArm = quirkEnv > 0.01 ? (1.45 * quirkEnv) : 0;
        const waveWiggle = quirkEnv > 0.01 ? Math.sin(timeSec * 12) * 0.16 * quirkEnv : 0;
        armL.rotation.set(pushing ? pushing : -swing * 0.8, 0, -0.05);
        armR.rotation.set(pushing ? pushing : (waveArm || swing * 0.8), 0, 0.05 + waveWiggle);
        legL.rotation.set(isCrouch ? 0.58 : swing, 0, 0);
        legR.rotation.set(isCrouch ? 0.58 : -swing, 0, 0);
      }
    }

    mirrorRoot.add(root);
    return { root, update, triggerQuirk };
  }

  const mirrorAvatar = buildKidAmnesiaAvatar();

  return {
    mirrorScene,
    buildStaticShell,
    markMovablesDirty,
    setMood,
    isMirrorVisible,
    renderMainAndMirror,
    updatePlayerAvatar: mirrorAvatar.update,
    triggerAvatarQuirk: mirrorAvatar.triggerQuirk
  };
}
