import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { H, WALL_T, FULL_FLOOR_PTS, FRONT_WALL_YAW, CEILING_LEDS, DOOR_GEOM, LIGHT_SWITCH_GEOM, HALLWAY_GEOM } from './constants.js';
import {
  makePorcelainTilePBR,
  makePlasterWallPBR,
  makeTravertinePBR,
  makeClosetOakPBR,
  makeWoodGrainPBR,
  makeDoorPBR,
  makeMabeFrontTexture,
  makeCeilingHaloTexture,
  makeCreativeWallPBR,
  makeAlternativeFloorPBR,
  makeClosetInteriorPBR,
  getFabricWeaveNormalMap,
  makeSupremeTagTexture,
  makeInvictaLidTexture
} from './textures.js';
import { tagReflectorLayerRecursive, mergeStaticGeometries } from './optimizer.js';
import { buildLiminalHouse } from './houseLiminal.js';

function normalizeColumnWallUVs(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const spanX = Math.max(1, bb.max.x - bb.min.x);
  const spanZ = Math.max(1, bb.max.z - bb.min.z);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  if (!pos || !norm || !uv) return;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    if (ny > 0.7) {
      uv.setXY(i, (x - bb.min.x) / spanX, (z - bb.min.z) / spanZ);
    } else {
      const u = nx > nz
        ? (z - bb.min.z) / spanZ
        : (x - bb.min.x) / spanX;
      const v = THREE.MathUtils.clamp(y / H, 0, 1);
      uv.setXY(i, u, v);
    }
  }
  uv.needsUpdate = true;
}

export function buildRoomArchitecture(scene, camera) {
  const floorPBR = makePorcelainTilePBR();
  const plasterClean = makePlasterWallPBR(false);
  const plasterPatched = makePlasterWallPBR(true);
  const travertinePBR = makeTravertinePBR();
  const closetOakPBR = makeClosetOakPBR(1, 1);
  const doorPBR = makeDoorPBR();
  const mabeFrontTex = makeMabeFrontTexture();
  const ceilingHaloTex = makeCeilingHaloTexture();

  const shellGroup = new THREE.Group();
  shellGroup.name = 'immutable_room_shell';
  scene.add(shellGroup);

  const cutawaySegments = [];
  const wallMaterials = [];
  const ceilingMaterials = [];

  // Per-surface registry & paintable meshes list for Paint Mode raycasting
  const surfaceRegistry = {};
  const paintableMeshes = [];

  function registerSurface(surfaceId, mesh, mat, opts = {}) {
    if (!surfaceId || !mesh) return;
    mesh.userData.surfaceId = surfaceId;
    if (!paintableMeshes.includes(mesh)) {
      paintableMeshes.push(mesh);
    }
    if (!surfaceRegistry[surfaceId]) {
      surfaceRegistry[surfaceId] = {
        meshes: [],
        mats: [],
        subtlePatches: !!opts.subtlePatches,
        isCeiling: !!opts.isCeiling
      };
    }
    const entry = surfaceRegistry[surfaceId];
    if (!entry.meshes.includes(mesh)) entry.meshes.push(mesh);
    if (mat && !entry.mats.includes(mat)) entry.mats.push(mat);
    if (opts.subtlePatches) entry.subtlePatches = true;
    if (opts.isCeiling) entry.isCeiling = true;
  }

  const surfaceState = {
    walls: {
      wall_back:  { style: 'solid', color: '#ffffff', accentColor: '#c87d5e', splitHeightPct: 0.48, archWidthPct: 0.56, archHeightPct: 0.78 },
      wall_right: { style: 'solid', color: '#ffffff', accentColor: '#c87d5e', splitHeightPct: 0.48, archWidthPct: 0.56, archHeightPct: 0.78 },
      wall_left:  { style: 'solid', color: '#ffffff', accentColor: '#c87d5e', splitHeightPct: 0.48, archWidthPct: 0.56, archHeightPct: 0.78 },
      col_back:   { style: 'solid', color: '#ffffff', accentColor: '#c87d5e', splitHeightPct: 0.48, archWidthPct: 0.56, archHeightPct: 0.78 },
      wall_front: { style: 'solid', color: '#ffffff', accentColor: '#c87d5e', splitHeightPct: 0.48, archWidthPct: 0.56, archHeightPct: 0.78 },
      col_mirror: { style: 'solid', color: '#ffffff', accentColor: '#c87d5e', splitHeightPct: 0.48, archWidthPct: 0.56, archHeightPct: 0.78 },
      wall_door:  { style: 'solid', color: '#ffffff', accentColor: '#c87d5e', splitHeightPct: 0.48, archWidthPct: 0.56, archHeightPct: 0.78 },
      ceiling:    { style: 'solid', color: '#f2f4f7', accentColor: '#e5e0d8', splitHeightPct: 0.5,  archWidthPct: 0.56, archHeightPct: 0.78 }
    },
    floorStyle: 'porcelain',
    closetStyle: 'travertine',
    closetColor: '#dfd1bc',
    closetLed: { enabled: false, color: '#ffd28a' },
    closetDoors: { left: 0, right: 0, top: 0, visible: true },
    doorColor: '#1b1d22',
    doorOpen: 0
  };

  // Floor materials (Physical for Photorealistic, Lambert compiled via optimizer for Lo-Fi)
  const matFloor = new THREE.MeshPhysicalMaterial({
    map: floorPBR.map,
    normalMap: floorPBR.normalMap,
    normalScale: new THREE.Vector2(0.52, 0.52),
    roughnessMap: floorPBR.roughnessMap,
    aoMap: floorPBR.aoMap || null,
    aoMapIntensity: 0.55,
    roughness: 1.0,
    metalness: 0.02,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    ior: 1.52,
    envMapIntensity: 0.48
  });
  matFloor.userData.dynamicMaterial = true;

  const matBaseboard = new THREE.MeshStandardMaterial({
    color: '#ebe7de',
    roughness: 0.34,
    metalness: 0.02,
    envMapIntensity: 0.40
  });

  const matCeramic = new THREE.MeshPhysicalMaterial({
    map: travertinePBR.map,
    normalMap: travertinePBR.normalMap,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: travertinePBR.roughnessMap,
    aoMap: travertinePBR.aoMap || null,
    aoMapIntensity: 0.65,
    roughness: 1.0,
    metalness: 0.03,
    clearcoat: 0.28,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.45
  });
  matCeramic.userData.dynamicMaterial = true;

  const matPocheCap = new THREE.MeshStandardMaterial({
    color: '#20242e',
    roughness: 0.88
  });

  function makeSegmentWallMat(subtlePatches) {
    const m = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: subtlePatches ? plasterPatched.map : plasterClean.map,
      normalMap: subtlePatches ? plasterPatched.normalMap : plasterClean.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.34,
      transparent: false,
      opacity: 1.0
    });
    m.userData.dynamicMaterial = true;
    wallMaterials.push(m);
    return m;
  }

  // ---------------------------------------------------------------------------
  // 1. UNIFIED NON-ORTHOGONAL FLOOR SLAB + BLURRED FRESNEL PORCELAIN REFLECTOR
  // ---------------------------------------------------------------------------
  const floorShapeDown = new THREE.Shape();
  const floorShapeUp = new THREE.Shape();
  FULL_FLOOR_PTS.forEach((pt, idx) => {
    if (idx === 0) {
      floorShapeDown.moveTo(pt.x, pt.z);
      floorShapeUp.moveTo(pt.x, -pt.z);
    } else {
      floorShapeDown.lineTo(pt.x, pt.z);
      floorShapeUp.lineTo(pt.x, -pt.z);
    }
  });
  floorShapeDown.closePath();
  floorShapeUp.closePath();

  const floorGeo = new THREE.ShapeGeometry(floorShapeUp);
  floorGeo.rotateX(-Math.PI / 2);
  const fPos = floorGeo.attributes.position;
  const fUv = floorGeo.attributes.uv;
  for (let i = 0; i < fPos.count; i++) {
    fUv.setXY(i, fPos.getX(i), fPos.getZ(i));
  }

  const floorMesh = new THREE.Mesh(floorGeo, matFloor);
  floorMesh.receiveShadow = true;
  floorMesh.userData.skipReflectorLayer = true;
  registerSurface('floor', floorMesh, matFloor);
  shellGroup.add(floorMesh);

  // Subtle blurred Fresnel porcelain reflection overlay (192x192 + selective layer 1 + frame throttle)
  const floorReflGeo = new THREE.ShapeGeometry(floorShapeUp);
  const floorReflector = new Reflector(floorReflGeo, {
    clipBias: 0.003,
    textureWidth: 192,
    textureHeight: 192,
    multisample: 0,
    color: 0xffffff
  });
  floorReflector.rotation.x = -Math.PI / 2;
  floorReflector.position.y = 0.08;
  floorReflector.userData.cannotReceiveAO = true;
  floorReflector.userData.noFidelitySwap = true;
  floorReflector.userData.skipMirror = true;
  floorReflector.userData.skipReflectorLayer = true;
  floorReflector.material.transparent = true;
  floorReflector.material.depthWrite = false;
  floorReflector.material.uniforms.uReflectStrength = { value: 1.0 };
  floorReflector.material.vertexShader = `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;
  floorReflector.material.fragmentShader = `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uReflectStrength;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vec2 projUv = vUv.xy / vUv.w;
      vec2 texel = vec2(2.6 / 192.0);
      vec3 sum = vec3(0.0);
      sum += texture2D(tDiffuse, projUv + vec2(-2.0, -2.0) * texel).rgb * 0.08;
      sum += texture2D(tDiffuse, projUv + vec2( 0.0, -2.0) * texel).rgb * 0.12;
      sum += texture2D(tDiffuse, projUv + vec2( 2.0, -2.0) * texel).rgb * 0.08;
      sum += texture2D(tDiffuse, projUv + vec2(-2.0,  0.0) * texel).rgb * 0.12;
      sum += texture2D(tDiffuse, projUv).rgb * 0.20;
      sum += texture2D(tDiffuse, projUv + vec2( 2.0,  0.0) * texel).rgb * 0.12;
      sum += texture2D(tDiffuse, projUv + vec2(-2.0,  2.0) * texel).rgb * 0.08;
      sum += texture2D(tDiffuse, projUv + vec2( 0.0,  2.0) * texel).rgb * 0.12;
      sum += texture2D(tDiffuse, projUv + vec2( 2.0,  2.0) * texel).rgb * 0.08;
      vec3 V = normalize(cameraPosition - vWorldPos);
      float fresnel = pow(1.0 - max(V.y, 0.0), 3.0) * 0.12 * uReflectStrength;
      gl_FragColor = vec4(min(sum, vec3(0.88)), fresnel);
    }
  `;
  floorReflector.material.needsUpdate = true;
  floorReflector.visible = false;

  let floorReflDirty = true;
  let floorReflTick = 0;
  let lastReflCamSum = -1;
  const origFloorBeforeRender = floorReflector.onBeforeRender;
  floorReflector.onBeforeRender = function (rendererArg, scArg, camArg, geoArg, matArg, grpArg) {
    const camSum = camArg.position.x + camArg.position.y * 2 + camArg.position.z * 3 +
      camArg.rotation.x * 10 + camArg.rotation.y * 20;
    const moving = Math.abs(camSum - lastReflCamSum) > 0.015;
    floorReflTick++;
    if (!floorReflDirty && moving && (floorReflTick & 1) === 1) {
      return; // Amortize floor reflection capture across alternate moving frames
    }
    floorReflDirty = false;
    lastReflCamSum = camSum;

    const reflCam = this.getReflectionCamera(camArg);
    reflCam.layers.set(1);

    const saved = cutawaySegments.map((seg) => ({
      vis: seg.meshes.map((m) => m.visible),
      op: seg.mats.map((m) => m.opacity),
      dw: seg.mats.map((m) => m.depthWrite)
    }));
    cutawaySegments.forEach((seg) => {
      seg.meshes.forEach((m, idx) => {
        if (ledFixtures.some((lf) => lf.halo === m) || m === closetLedMesh) return;
        m.visible = true;
        if (seg.mats[idx]) {
          seg.mats[idx].opacity = 1.0;
          seg.mats[idx].depthWrite = true;
        }
      });
    });
    origFloorBeforeRender.call(this, rendererArg, scArg, camArg, geoArg, matArg, grpArg);
    cutawaySegments.forEach((seg, si) => {
      seg.meshes.forEach((m, mi) => {
        m.visible = saved[si].vis[mi];
        if (seg.mats[mi]) {
          seg.mats[mi].opacity = saved[si].op[mi];
          seg.mats[mi].depthWrite = saved[si].dw[mi];
        }
      });
    });
  };
  shellGroup.add(floorReflector);

  // Dark plinth base slab underneath room
  const baseSlabGeo = new THREE.ExtrudeGeometry(floorShapeDown, { depth: 8, bevelEnabled: false });
  baseSlabGeo.rotateX(Math.PI / 2);
  const baseSlab = new THREE.Mesh(
    baseSlabGeo,
    new THREE.MeshStandardMaterial({ color: '#171a23', roughness: 0.92 })
  );
  baseSlab.position.y = -0.25;
  baseSlab.userData.skipReflectorLayer = true;
  shellGroup.add(baseSlab);

  // ---------------------------------------------------------------------------
  // 2. CEILING SLAB + 2 VERTICALLY-ALIGNED RECESSED CIRCULAR LEDs
  // ---------------------------------------------------------------------------
  const matCeiling = new THREE.MeshStandardMaterial({
    color: '#f2f4f7',
    map: plasterClean.map,
    normalMap: plasterClean.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.92,
    envMapIntensity: 0.34,
    side: THREE.DoubleSide,
    transparent: false,
    opacity: 1.0
  });
  matCeiling.userData.dynamicMaterial = true;
  ceilingMaterials.push(matCeiling);

  const ceilingShape = new THREE.Shape();
  ceilingShape.moveTo(-56.0, -3.0);
  ceilingShape.lineTo(233.0, -3.0);
  ceilingShape.lineTo(233.0, 356.0);
  ceilingShape.lineTo(-56.0, 355.4);
  ceilingShape.closePath();

  const ceilingGeo = new THREE.ShapeGeometry(ceilingShape);
  ceilingGeo.rotateX(Math.PI / 2);
  const cPos = ceilingGeo.attributes.position;
  const cUv = ceilingGeo.attributes.uv;
  for (let i = 0; i < cPos.count; i++) {
    cUv.setXY(i, (cPos.getX(i) + 56.0) / 289.0, (cPos.getZ(i) + 3.0) / 359.0);
  }
  cUv.needsUpdate = true;

  const ceilingMesh = new THREE.Mesh(ceilingGeo, matCeiling);
  ceilingMesh.position.y = H + 0.05;
  ceilingMesh.receiveShadow = true;
  ceilingMesh.castShadow = false;
  registerSurface('ceiling', ceilingMesh, matCeiling, { isCeiling: true });
  shellGroup.add(ceilingMesh);

  const ceilingCutawayMeshes = [ceilingMesh];
  const ceilingCutawayMats = [matCeiling];
  const ledFixtures = [];

  const haloGeo = new THREE.PlaneGeometry(88, 88);
  CEILING_LEDS.forEach((cfg) => {
    const bezelMat = new THREE.MeshStandardMaterial({
      color: '#dce0e8',
      roughness: 0.42,
      metalness: 0.08,
      side: THREE.DoubleSide,
      transparent: false,
      opacity: 1
    });
    const bezel = new THREE.Mesh(new THREE.RingGeometry(cfg.radius * 0.85, cfg.radius * 1.18, 36), bezelMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(cfg.x, H - 0.14, cfg.z);

    const collarMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.48,
      side: THREE.DoubleSide,
      transparent: false,
      opacity: 1
    });
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(cfg.radius * 0.85, cfg.radius * 0.85, 0.45, 36, 1, true),
      collarMat
    );
    collar.position.set(cfg.x, H - 0.22, cfg.z);

    const coreMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#fffbf0',
      emissiveIntensity: 3.2,
      roughness: 0.20,
      side: THREE.DoubleSide,
      transparent: false,
      opacity: 1
    });
    coreMat.userData.dynamicMaterial = true;
    const core = new THREE.Mesh(new THREE.CircleGeometry(cfg.radius * 0.85, 36), coreMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(cfg.x, H - 0.36, cfg.z);

    const haloMat = new THREE.MeshBasicMaterial({
      map: ceilingHaloTex,
      color: '#fffaf0',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(cfg.x, H - 0.18, cfg.z);
    halo.userData.cannotReceiveAO = true;
    halo.userData.noFidelitySwap = true;
    halo.userData.skipMirror = true;
    halo.userData.skipReflectorLayer = true;

    shellGroup.add(bezel, collar, core, halo);
    ceilingCutawayMeshes.push(bezel, collar, core, halo);
    ceilingCutawayMats.push(bezelMat, collarMat, coreMat, haloMat);

    ledFixtures.push({
      id: cfg.id,
      label: cfg.label,
      x: cfg.x,
      z: cfg.z,
      coreMat,
      haloMat,
      halo,
      enabled: true
    });
  });

  cutawaySegments.push({
    meshes: ceilingCutawayMeshes,
    mats: ceilingCutawayMats,
    mid: new THREE.Vector3(115, H, 175),
    normal: new THREE.Vector3(0, -1, 0),
    isCeiling: true
  });

  // ---------------------------------------------------------------------------
  // 3. WALL BUILDER & PERIMETER WALLS
  // ---------------------------------------------------------------------------
  function buildWallSegment(p1, p2, opts = {}) {
    const y0 = opts.y0 !== undefined ? opts.y0 : 0;
    const y1 = opts.y1 !== undefined ? opts.y1 : H;
    const thick = opts.thick !== undefined ? opts.thick : WALL_T;
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);

    const inNx = -dz / len;
    const inNz = dx / len;

    const mat = opts.mat || makeSegmentWallMat(!!opts.patched);
    const segH = y1 - y0;
    const geo = new THREE.BoxGeometry(len + (opts.extendLen || 0), segH, thick);
    // Align partial-height wall segments (e.g. door transom) to full room vertical UV [0..1]
    if (opts.surfaceId && (y0 > 0.5 || y1 < H - 0.5)) {
      const uvAttr = geo.attributes.uv;
      for (let i = 0; i < uvAttr.count; i++) {
        const v = uvAttr.getY(i);
        uvAttr.setY(i, THREE.MathUtils.clamp((y0 + v * segH) / H, 0, 1));
      }
      uvAttr.needsUpdate = true;
    }
    const mesh = new THREE.Mesh(geo, mat);

    const midX = (p1.x + p2.x) / 2 - inNx * (thick / 2);
    const midZ = (p1.z + p2.z) / 2 - inNz * (thick / 2);
    mesh.position.set(midX, y0 + segH / 2, midZ);
    mesh.rotation.y = -angle;
    mesh.castShadow = opts.castShadow !== false;
    mesh.receiveShadow = true;
    if (opts.skipMirror) mesh.userData.skipMirror = true;
    if (opts.surfaceId) {
      registerSurface(opts.surfaceId, mesh, mat, { subtlePatches: !!opts.patched });
    }
    shellGroup.add(mesh);

    const groupMeshes = [mesh];
    const groupMats = [mat];

    if (y1 === H && opts.topCap !== false) {
      const capMat = matPocheCap.clone();
      const cap = new THREE.Mesh(new THREE.BoxGeometry(len + (opts.extendLen || 0), 0.8, thick + 0.2), capMat);
      cap.position.set(midX, H + 0.4, midZ);
      cap.rotation.y = -angle;
      cap.userData.skipReflectorLayer = true;
      if (opts.skipMirror) cap.userData.skipMirror = true;
      shellGroup.add(cap);
      groupMeshes.push(cap);
      groupMats.push(capMat);
    }

    if (opts.baseboard) {
      const bbMat = (opts.cutaway !== false || opts.attachToSegment) ? matBaseboard.clone() : matBaseboard;
      const bb = new THREE.Mesh(new THREE.BoxGeometry(len, 8, 1.3), bbMat);
      bb.position.set((p1.x + p2.x) / 2 + inNx * 0.65, 4, (p1.z + p2.z) / 2 + inNz * 0.65);
      bb.rotation.y = -angle;
      bb.receiveShadow = true;
      bb.castShadow = true;
      bb.userData.skipReflectorLayer = true;
      if (opts.skipMirror) bb.userData.skipMirror = true;
      shellGroup.add(bb);
      if (opts.attachToSegment) {
        opts.attachToSegment.meshes.push(bb);
        opts.attachToSegment.mats.push(bbMat);
      } else if (opts.cutaway !== false) {
        groupMeshes.push(bb);
        groupMats.push(bbMat);
      }
    }

    let createdSeg = null;
    if (opts.cutaway !== false) {
      createdSeg = {
        meshes: groupMeshes,
        mats: groupMats,
        mid: new THREE.Vector3((p1.x + p2.x) / 2, H / 2, (p1.z + p2.z) / 2),
        normal: new THREE.Vector3(inNx, 0, inNz),
        isCeiling: false
      };
      cutawaySegments.push(createdSeg);
    }
    return { mesh, mat, angle, inNx, inNz, segment: createdSeg, meshes: groupMeshes, mats: groupMats };
  }

  // Back-Left Structural Column (83 x 30 cm)
  const colBackShape = new THREE.Shape();
  colBackShape.moveTo(-WALL_T, -WALL_T);
  colBackShape.lineTo(83, -WALL_T);
  colBackShape.lineTo(83, 30);
  colBackShape.lineTo(-WALL_T, 30);
  colBackShape.closePath();

  const colBackGeo = new THREE.ExtrudeGeometry(colBackShape, { depth: H, bevelEnabled: false });
  colBackGeo.rotateX(Math.PI / 2);
  colBackGeo.translate(0, H, 0);
  normalizeColumnWallUVs(colBackGeo);
  const colBackMat = makeSegmentWallMat(false);
  const colBackMesh = new THREE.Mesh(colBackGeo, colBackMat);
  colBackMesh.castShadow = true;
  colBackMesh.receiveShadow = true;
  registerSurface('col_back', colBackMesh, colBackMat);
  shellGroup.add(colBackMesh);

  const colBackCapGeo = new THREE.ExtrudeGeometry(colBackShape, { depth: 0.8, bevelEnabled: false });
  colBackCapGeo.rotateX(Math.PI / 2);
  colBackCapGeo.translate(0, H + 0.8, 0);
  const colBackCapMat = matPocheCap.clone();
  const colBackCapMesh = new THREE.Mesh(colBackCapGeo, colBackCapMat);
  colBackCapMesh.userData.skipReflectorLayer = true;
  shellGroup.add(colBackCapMesh);

  const colBackSeg = {
    meshes: [colBackMesh, colBackCapMesh],
    mats: [colBackMat, colBackCapMat],
    mid: new THREE.Vector3(41.5, H / 2, 15),
    normal: new THREE.Vector3(0.45, 0, 0.89),
    isCeiling: false
  };
  cutawaySegments.push(colBackSeg);

  buildWallSegment({ x: 0, z: 30 }, { x: 83, z: 30 }, { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, attachToSegment: colBackSeg });
  buildWallSegment({ x: 83, z: 30 }, { x: 83, z: 0 }, { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, attachToSegment: colBackSeg });

  // Back wall (x = 83..230, z = 0)
  buildWallSegment({ x: 83, z: 0 }, { x: 230, z: 0 }, { surfaceId: 'wall_back', patched: true, baseboard: true, extendLen: WALL_T * 2 });

  // Left wall (x = 0, z = 30..196.4; stops 1.1 cm before Z=197.5 for 1.0 cm travertine tile divider edge without z-fighting)
  buildWallSegment({ x: 0, z: 196.4 }, { x: 0, z: 30 }, { surfaceId: 'wall_left', patched: false, baseboard: true });

  // Right wall (x = 230, z = 0..351.0)
  buildWallSegment({ x: 230, z: 0 }, { x: 230, z: 351.0 }, { surfaceId: 'wall_right', patched: true, baseboard: true, extendLen: WALL_T * 2 });

  // ---------------------------------------------------------------------------
  // 4. MABE MINI-SPLIT AC + CURVED INSULATED DUCT + POWER OUTLETS (Calibrated to image_3.png!)
  // ---------------------------------------------------------------------------
  const acAssembly = new THREE.Group();
  acAssembly.position.set(230.0, 198.0, 226.0);

  const acWidth = 80;
  const acProfile = new THREE.Shape();
  acProfile.moveTo(0, -13.5);
  acProfile.lineTo(-16.5, -13.5);
  acProfile.quadraticCurveTo(-20.8, -12.5, -21.0, -5.0);
  acProfile.quadraticCurveTo(-21.3, 8.5, -16.8, 13.0);
  acProfile.quadraticCurveTo(-13.5, 14.0, 0, 13.8);
  acProfile.closePath();

  const acBodyGeo = new THREE.ExtrudeGeometry(acProfile, {
    depth: acWidth,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 1.0,
    bevelThickness: 1.0
  });
  acBodyGeo.translate(0, 0, -acWidth / 2);

  const acBodyMat = new THREE.MeshPhysicalMaterial({
    color: '#f8fafc',
    roughness: 0.18,
    metalness: 0.04,
    clearcoat: 0.45,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.82
  });
  const acBodyMesh = new THREE.Mesh(acBodyGeo, acBodyMat);
  acBodyMesh.castShadow = true;
  acBodyMesh.receiveShadow = true;
  acAssembly.add(acBodyMesh);

  const acFrontMat = new THREE.MeshPhysicalMaterial({
    map: mabeFrontTex,
    roughness: 0.18,
    clearcoat: 0.40
  });
  const acFrontPanel = new THREE.Mesh(new THREE.PlaneGeometry(acWidth - 1.5, 21.5), acFrontMat);
  acFrontPanel.rotation.y = -Math.PI / 2;
  acFrontPanel.position.set(-22.05, 1.0, 0);
  acAssembly.add(acFrontPanel);

  const acSlotMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 });
  const acSlot = new THREE.Mesh(new THREE.BoxGeometry(4.0, 3.0, acWidth - 4), acSlotMat);
  acSlot.position.set(-17.8, -12.2, 0);
  acSlot.userData.skipReflectorLayer = true;
  const acFlapMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.28 });
  const acFlap = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.8, acWidth - 5), acFlapMat);
  acFlap.position.set(-19.0, -13.1, 0);
  acFlap.rotation.z = 0.08;
  acFlap.userData.skipReflectorLayer = true;

  // Subtle recessed pure-white LED temperature readout on right side of AC front panel
  const acLedCanvas = document.createElement('canvas');
  acLedCanvas.width = 128;
  acLedCanvas.height = 64;
  const acLedCtx = acLedCanvas.getContext('2d');
  const acLedTex = new THREE.CanvasTexture(acLedCanvas);
  acLedTex.colorSpace = THREE.SRGBColorSpace;
  function drawAcLed(on, temp = 21) {
    if (!acLedCtx) return;
    acLedCtx.clearRect(0, 0, 128, 64);
    if (on) {
      acLedCtx.fillStyle = 'rgba(255, 255, 255, 0.90)';
      acLedCtx.font = 'bold 40px monospace';
      acLedCtx.textAlign = 'center';
      acLedCtx.textBaseline = 'middle';
      acLedCtx.shadowColor = 'rgba(255, 255, 255, 0.45)';
      acLedCtx.shadowBlur = 6;
      acLedCtx.fillText(`${temp}°`, 64, 34);
    }
    acLedTex.needsUpdate = true;
  }
  drawAcLed(false, 21);
  const acDisplayMat = new THREE.MeshBasicMaterial({
    map: acLedTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  });
  acDisplayMat.userData.dynamicMaterial = true;
  acDisplayMat.userData.noFidelitySwap = true;
  const acDisplayMesh = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 5.2), acDisplayMat);
  acDisplayMesh.rotation.y = -Math.PI / 2;
  acDisplayMesh.position.set(-22.18, 2.2, 22);
  acDisplayMesh.userData.skipReflectorLayer = true;
  acDisplayMesh.userData.skipMirror = true;
  acDisplayMesh.userData.cannotReceiveAO = true;

  acAssembly.add(acSlot, acFlap, acDisplayMesh);

  let acPowered = false;
  function setAcVisual({ on = false, temp = 21, flapAngle = 0.08 } = {}) {
    acPowered = !!on;
    drawAcLed(acPowered, temp);
    acDisplayMat.opacity = acPowered ? 0.84 : 0.0;
    acDisplayMesh.visible = acPowered;
    acFlap.rotation.z = acPowered ? flapAngle : 0.08;
  }

  // High AC outlet (just left of upper-left AC corner) + Lower centered horizontal duplex wall outlet (Y = 38 cm, Z = 226)
  const highOutletMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.34 });
  const outletsMesh = new THREE.Mesh(
    mergeStaticGeometries([
      // High AC outlet left of AC
      { geo: new THREE.BoxGeometry(1.3, 7.6, 10.8), pos: [-0.65, 6.2, -49.0] },
      // Lower horizontal duplex outlet beneath the AC (Y = 38 cm, Z = 218)
      { geo: new THREE.BoxGeometry(1.3, 7.2, 11.4), pos: [-0.65, -160.0, -8.0] }
    ]),
    highOutletMat
  );
  const duplexInsetMat = new THREE.MeshStandardMaterial({ color: '#d6ccb8', roughness: 0.55 });
  const duplexSocketsMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(0.4, 3.2, 3.0), pos: [-1.35, -160.0, -10.4] },
      { geo: new THREE.BoxGeometry(0.4, 3.2, 3.0), pos: [-1.35, -160.0, -5.6] }
    ]),
    duplexInsetMat
  );

  // Curved black power cord from high-left outlet entering lower-left of AC (matches image_3.png)
  const acCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.8, 6.2, -48.5),
    new THREE.Vector3(-2.4, -0.5, -45.5),
    new THREE.Vector3(-3.0, -8.5, -40.2)
  ]);
  const acPlugsCordMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(1.6, 1.7, 2.6, 12), pos: [-1.8, 6.2, -48.5], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.TubeGeometry(acCordCurve, 12, 0.50, 6, false) },
      // Dark mounting clamps/straps along ceiling pipe run (matches image_3.png!)
      { geo: new THREE.TorusGeometry(2.75, 0.45, 6, 14), pos: [-3.4, 29.5, 70.0], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.TorusGeometry(2.75, 0.45, 6, 14), pos: [-3.2, 29.8, 96.0], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.TorusGeometry(2.75, 0.45, 6, 14), pos: [-4.2, -8.5, 42.2], rot: [0, 0.4, Math.PI / 2] }
    ]),
    acSlotMat
  );

  // Taped white-gray insulated refrigerant/drain bundle exiting lower-right of AC, sweeping UP 90° to ceiling, running along ceiling to door corner (image_3.png!)
  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.0, -9.2, 40.5),
    new THREE.Vector3(-4.2, -4.5, 46.0),
    new THREE.Vector3(-3.8, 12.5, 48.0),
    new THREE.Vector3(-3.6, 25.5, 53.5),
    new THREE.Vector3(-3.4, 29.4, 66.0),
    new THREE.Vector3(-3.2, 29.8, 94.0),
    new THREE.Vector3(-3.0, 29.6, 118.0)
  ]);
  const pipeWrapMat = new THREE.MeshStandardMaterial({ color: '#d8dde3', roughness: 0.72, metalness: 0.04 });
  const pipeMesh = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 28, 2.45, 10, false), pipeWrapMat);
  pipeMesh.castShadow = true;

  outletsMesh.userData.skipReflectorLayer = true;
  outletsMesh.userData.skipMirror = true;
  duplexSocketsMesh.userData.skipReflectorLayer = true;
  duplexSocketsMesh.userData.skipMirror = true;
  acPlugsCordMesh.userData.skipReflectorLayer = true;
  acPlugsCordMesh.userData.skipMirror = true;
  acAssembly.add(outletsMesh, duplexSocketsMesh, acPlugsCordMesh, pipeMesh);

  [acBodyMesh, acFrontPanel, acSlot, acFlap].forEach((m) => {
    m.userData.interactable = 'ac_mabe';
  });
  acDisplayMesh.userData.interactable = 'ac_temp';

  shellGroup.add(acAssembly);
  cutawaySegments[cutawaySegments.length - 1].meshes.push(
    acBodyMesh, acFrontPanel, acSlot, acFlap, outletsMesh, duplexSocketsMesh, acPlugsCordMesh, pipeMesh
  );
  cutawaySegments[cutawaySegments.length - 1].mats.push(
    acBodyMat, acFrontMat, acSlotMat, acFlapMat, highOutletMat, duplexInsetMat, acSlotMat, pipeWrapMat
  );

  // ---------------------------------------------------------------------------
  // 5. CONTINUOUS FRONT WALL + CENTRAL-SOUTH COLUMN (34 cm) + FULL-WIDTH MIRROR + DOOR
  // ---------------------------------------------------------------------------
  const frontPianoSeg = buildWallSegment(
    { x: 93.0, z: 350.7 },
    { x: -53.0, z: 350.4 },
    { surfaceId: 'wall_front', patched: false, baseboard: false, extendLen: WALL_T, skipMirror: true }
  );
  buildWallSegment(
    { x: 93.0, z: 350.7 },
    { x: 0.0, z: 350.5 },
    { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, skipMirror: true, attachToSegment: frontPianoSeg.segment }
  );

  const frontOutletMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
  const frontOutlet = new THREE.Mesh(new THREE.BoxGeometry(7.2, 11.0, 1.2), frontOutletMat);
  frontOutlet.position.set(84, 112, 350.0);
  frontOutlet.rotation.y = -FRONT_WALL_YAW;
  frontOutlet.userData.skipReflectorLayer = true;
  frontOutlet.userData.skipMirror = true;
  shellGroup.add(frontOutlet);
  frontPianoSeg.segment.meshes.push(frontOutlet);
  frontPianoSeg.segment.mats.push(frontOutletMat);

  // Central-South Column (34 cm wide, 45.5 cm piano side, 47.5 cm door side -> 2 cm tilt)
  const colFrontShape = new THREE.Shape();
  colFrontShape.moveTo(93.0, 350.7 + WALL_T);
  colFrontShape.lineTo(127.0, 350.8 + WALL_T);
  colFrontShape.lineTo(127.0, 303.3);
  colFrontShape.lineTo(93.0, 305.2);
  colFrontShape.closePath();

  const colFrontGeo = new THREE.ExtrudeGeometry(colFrontShape, { depth: H, bevelEnabled: false });
  colFrontGeo.rotateX(Math.PI / 2);
  colFrontGeo.translate(0, H, 0);
  normalizeColumnWallUVs(colFrontGeo);
  const colFrontMat = makeSegmentWallMat(false);
  const colFrontMesh = new THREE.Mesh(colFrontGeo, colFrontMat);
  colFrontMesh.castShadow = true;
  colFrontMesh.receiveShadow = true;
  colFrontMesh.userData.skipMirror = true;
  registerSurface('col_mirror', colFrontMesh, colFrontMat);
  shellGroup.add(colFrontMesh);

  const colFrontCapGeo = new THREE.ExtrudeGeometry(colFrontShape, { depth: 0.8, bevelEnabled: false });
  colFrontCapGeo.rotateX(Math.PI / 2);
  colFrontCapGeo.translate(0, H + 0.8, 0);
  const colFrontCapMat = matPocheCap.clone();
  const colFrontCapMesh = new THREE.Mesh(colFrontCapGeo, colFrontCapMat);
  colFrontCapMesh.userData.skipReflectorLayer = true;
  colFrontCapMesh.userData.skipMirror = true;
  shellGroup.add(colFrontCapMesh);

  const colFrontSeg = {
    meshes: [colFrontMesh, colFrontCapMesh],
    mats: [colFrontMat, colFrontCapMat],
    mid: new THREE.Vector3(110.0, H / 2, 327.0),
    normal: new THREE.Vector3(-0.056, 0, -0.998),
    isCeiling: false,
    isColumn: true
  };
  cutawaySegments.push(colFrontSeg);

  buildWallSegment({ x: 93.0, z: 305.2 }, { x: 93.0, z: 350.7 }, { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, skipMirror: true, attachToSegment: colFrontSeg });
  buildWallSegment({ x: 127.0, z: 303.3 }, { x: 93.0, z: 305.2 }, { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, skipMirror: true, attachToSegment: colFrontSeg });
  buildWallSegment({ x: 127.0, z: 350.8 }, { x: 127.0, z: 303.3 }, { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, skipMirror: true, attachToSegment: colFrontSeg });

  // Full-Length Mirror (34 cm incl. frames -> spans 100% of column width with zero exposed column borders)
  const colFaceDx = 127.0 - 93.0;
  const colFaceDz = 303.3 - 305.2;
  const colFaceLen = Math.hypot(colFaceDx, colFaceDz);
  const colFaceYaw = Math.atan2(colFaceDz, colFaceDx);

  const mirrorOuterW = colFaceLen + 0.14;
  const mirrorRail = 1.6;
  const mirrorGlassW = mirrorOuterW - mirrorRail * 2 + 0.1;

  const mirrorNormal = new THREE.Vector3(colFaceDz / colFaceLen, 0, -colFaceDx / colFaceLen).normalize();
  const mirrorCenter = new THREE.Vector3((93.0 + 127.0) / 2, 114, (305.2 + 303.3) / 2)
    .addScaledVector(mirrorNormal, 2.35);
  const mirrorPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(mirrorNormal, mirrorCenter);

  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set((93.0 + 127.0) / 2, 114, (305.2 + 303.3) / 2);
  mirrorGroup.rotation.y = -colFaceYaw + Math.PI;
  mirrorGroup.userData.skipMirror = true;

  const mirrorFrameMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.22,
    clearcoat: 0.35
  });
  const sideRailX = (mirrorOuterW - mirrorRail) * 0.5;
  const mirrorFrameMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(mirrorOuterW, mirrorRail, 2.3), pos: [0, 64.0 - mirrorRail * 0.5, 1.15] },
      { geo: new THREE.BoxGeometry(mirrorOuterW, mirrorRail, 2.3), pos: [0, -64.0 + mirrorRail * 0.5, 1.15] },
      { geo: new THREE.BoxGeometry(mirrorRail, 128, 2.3),          pos: [-sideRailX, 0, 1.15] },
      { geo: new THREE.BoxGeometry(mirrorRail, 128, 2.3),          pos: [sideRailX, 0, 1.15] },
      { geo: new THREE.BoxGeometry(mirrorOuterW - 0.08, 127.6, 0.8), pos: [0, 0, 0.4] }
    ]),
    mirrorFrameMat
  );
  mirrorGroup.add(mirrorFrameMesh);

  const lanyardPivot = new THREE.Group();
  lanyardPivot.position.set(-(mirrorOuterW * 0.5) - 0.35, 40.0, 2.45);
  const lanyardMat = new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.6 });
  const lanyardMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(1.3, 36, 0.35), pos: [0, -18, 0] },
      { geo: new THREE.BoxGeometry(5.6, 2.0, 0.45), pos: [0, -34.4, 0.08] }
    ]),
    lanyardMat
  );
  const badgeCardMat = new THREE.MeshStandardMaterial({ color: '#eff6ff', roughness: 0.35 });
  const badgeCard = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(5.6, 8.5, 0.4), pos: [0, -37.5, 0.05] }
    ]),
    badgeCardMat
  );
  const badgeAccentMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.5 });
  const badgeAccent = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.4, 0.46), badgeAccentMat);
  badgeAccent.position.set(0, -34.8, 0.08);
  [lanyardMesh, badgeCard, badgeAccent].forEach((m) => {
    m.userData.skipReflectorLayer = true;
    m.userData.interactable = 'mirror_lanyard';
  });
  lanyardPivot.add(lanyardMesh, badgeCard, badgeAccent);
  mirrorGroup.add(lanyardPivot);

  function setLanyardSwing(rad = 0) {
    lanyardPivot.rotation.z = rad;
  }

  const mirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(mirrorGlassW, 124.8),
    new THREE.MeshBasicMaterial({ color: '#1b2029' })
  );
  mirrorGlass.position.z = 2.35;
  mirrorGlass.userData.cannotReceiveAO = true;
  mirrorGlass.userData.noFidelitySwap = true;
  mirrorGlass.userData.skipMirror = true;
  mirrorGlass.userData.skipReflectorLayer = true;
  mirrorGlass.userData.interactable = 'mirror_self';
  mirrorGroup.add(mirrorGlass);
  shellGroup.add(mirrorGroup);

  let mirrorPortalOpacity = 1.0;
  const mirrorOpacityProxy = {
    get opacity() { return mirrorPortalOpacity; },
    set opacity(v) { mirrorPortalOpacity = v; },
    get depthWrite() { return true; },
    set depthWrite(_v) {}
  };

  colFrontSeg.meshes.push(mirrorFrameMesh, lanyardMesh, badgeCard, badgeAccent, mirrorGlass);
  colFrontSeg.mats.push(mirrorFrameMat, lanyardMat, badgeCardMat, badgeAccentMat, mirrorOpacityProxy);

  // Door Span & Semi-Matte Black Door (80 x 205 cm) with Interactive Right-Hinge Pivot
  const doorDirX = DOOR_GEOM.dirX;
  const doorDirZ = DOOR_GEOM.dirZ;
  const ptDoorL = DOOR_GEOM.ptLeft;
  const ptDoorR = DOOR_GEOM.ptRight;

  const doorWallL = buildWallSegment(ptDoorL, { x: 127.0, z: 350.8 }, { surfaceId: 'wall_door', baseboard: true, castShadow: false, skipMirror: true });
  buildWallSegment({ x: 230.0, z: 351.0 }, ptDoorR, { surfaceId: 'wall_door', baseboard: true, extendLen: 0, castShadow: false, skipMirror: true });
  const transomSeg = buildWallSegment(ptDoorR, ptDoorL, { surfaceId: 'wall_door', y0: 205, y1: H, baseboard: false, castShadow: false, skipMirror: true });
  transomSeg.mat.emissive = new THREE.Color('#eef0f2');
  transomSeg.mat.emissiveIntensity = 0.015;

  const doorMidX = (ptDoorL.x + ptDoorR.x) / 2;
  const doorMidZ = (ptDoorL.z + ptDoorR.z) / 2;
  const doorYaw = DOOR_GEOM.yaw;

  const doorMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: doorPBR.map,
    normalMap: doorPBR.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.38,
    metalness: 0.06,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.42
  });
  doorMat.userData.dynamicMaterial = true;

  // Fixed frame aligned with diagonal wall (+X toward right hinge X=230, -Z inward into room)
  const doorFrameGroup = new THREE.Group();
  doorFrameGroup.position.set(doorMidX - DOOR_GEOM.inNx * 2.0, 102.5, doorMidZ - DOOR_GEOM.inNz * 2.0);
  doorFrameGroup.rotation.y = -doorYaw;
  doorFrameGroup.userData.skipMirror = true;

  const jambMat = new THREE.MeshStandardMaterial({ color: '#111317', roughness: 0.5 });
  const jambsMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(2.2, 205, 5.8), pos: [-39.2, 0, 0] },
      { geo: new THREE.BoxGeometry(2.2, 205, 5.8), pos: [39.2, 0, 0] },
      { geo: new THREE.BoxGeometry(82, 2.2, 5.8),  pos: [0, 101.4, 0] }
    ]),
    jambMat
  );
  jambsMesh.userData.skipMirror = true;
  doorFrameGroup.add(jambsMesh);

  // Right-hinge pivot on inward corner so negative rotation.y swings latch cleanly inward (-Z) toward X=230
  const doorPivot = new THREE.Group();
  doorPivot.position.set(39.0, 0, -2.25);
  doorFrameGroup.add(doorPivot);

  const doorLeafGroup = new THREE.Group();
  doorLeafGroup.position.set(-39.0, 0, 2.25);
  doorPivot.add(doorLeafGroup);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(DOOR_GEOM.width, DOOR_GEOM.height, 4.5), doorMat);
  doorPanel.castShadow = true;
  doorPanel.receiveShadow = true;
  doorPanel.userData.skipMirror = true;
  doorPanel.userData.interactable = 'room_door';
  registerSurface('door_panel', doorPanel, doorMat);

  const grooveMat = new THREE.MeshStandardMaterial({ color: '#0b0c0f', roughness: 0.65 });
  const groovesMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(77.5, 0.75, 4.7), pos: [0, -32, 0] },
      { geo: new THREE.BoxGeometry(77.5, 0.75, 4.7), pos: [0, 34, 0] }
    ]),
    grooveMat
  );
  groovesMesh.userData.skipReflectorLayer = true;
  groovesMesh.userData.skipMirror = true;
  groovesMesh.userData.interactable = 'room_door';
  doorPanel.add(groovesMesh);

  const brassMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.20, metalness: 0.90 });
  const doorKnobPivot = new THREE.Group();
  doorKnobPivot.position.set(-32, -4, 0);
  // Both interior (-Z) and exterior (+Z) brass rosettes + doorknobs so door feels real from hallway & inside
  const brassHardware = new THREE.Mesh(
    mergeStaticGeometries([
      // Interior rosette, stem & knob
      { geo: new THREE.CylinderGeometry(3.3, 3.3, 0.8, 16), pos: [0, 0, -2.5], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 2.2, 12), pos: [0, 0, -3.4], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.SphereGeometry(2.5, 16, 14), pos: [0, 0, -4.8] },
      // Exterior (hallway) rosette, stem & knob
      { geo: new THREE.CylinderGeometry(3.3, 3.3, 0.8, 16), pos: [0, 0, 2.5], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 2.2, 12), pos: [0, 0, 3.4], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.SphereGeometry(2.5, 16, 14), pos: [0, 0, 4.8] }
    ]),
    brassMat
  );
  brassHardware.userData.skipMirror = true;
  brassHardware.userData.interactable = 'room_door';
  doorKnobPivot.add(brassHardware);
  doorPanel.add(doorKnobPivot);
  doorLeafGroup.add(doorPanel);

  // Subtle realistic under-door light crack & floor spill (visible inside bedroom when door is closed & dark!)
  const leakCanvas = document.createElement('canvas');
  leakCanvas.width = 64;
  leakCanvas.height = 64;
  const lctx = leakCanvas.getContext('2d');
  const lgrad = lctx.createLinearGradient(0, 64, 0, 0);
  lgrad.addColorStop(0.0, 'rgba(255, 244, 214, 0.90)');
  lgrad.addColorStop(0.18, 'rgba(255, 234, 186, 0.36)');
  lgrad.addColorStop(0.55, 'rgba(255, 224, 165, 0.07)');
  lgrad.addColorStop(1.0, 'rgba(255, 224, 165, 0.0)');
  lctx.fillStyle = lgrad;
  lctx.fillRect(0, 0, 64, 64);
  // Soft horizontal edge feathering so floor spill has zero hard rectangular edges
  lctx.globalCompositeOperation = 'destination-in';
  const hgrad = lctx.createLinearGradient(0, 0, 64, 0);
  hgrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  hgrad.addColorStop(0.10, 'rgba(255,255,255,1.0)');
  hgrad.addColorStop(0.90, 'rgba(255,255,255,1.0)');
  hgrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  lctx.fillStyle = hgrad;
  lctx.fillRect(0, 0, 64, 64);
  const leakTex = new THREE.CanvasTexture(leakCanvas);
  leakTex.colorSpace = THREE.SRGBColorSpace;

  const underDoorCrackMat = new THREE.MeshBasicMaterial({
    color: '#e6c078',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const underDoorCrack = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_GEOM.width - 1.5, 1.05), underDoorCrackMat);
  underDoorCrack.position.set(0, -101.9, -2.42);
  underDoorCrack.rotation.y = Math.PI;
  underDoorCrack.userData.isContactShadow = true;
  underDoorCrack.userData.skipMirror = true;
  underDoorCrack.userData.noFidelitySwap = true;

  const underDoorSpillMat = new THREE.MeshBasicMaterial({
    color: '#e6c078',
    map: leakTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const underDoorSpill = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_GEOM.width + 6, 36), underDoorSpillMat);
  underDoorSpill.rotation.x = -Math.PI / 2;
  underDoorSpill.position.set(0, -102.12, -20.2);
  underDoorSpill.userData.isContactShadow = true;
  underDoorSpill.userData.skipMirror = true;
  underDoorSpill.userData.noFidelitySwap = true;
  doorFrameGroup.add(underDoorCrack, underDoorSpill);

  function setBedroomUnderDoorLeak(strength = 0, hexColor = '#e6c078') {
    const s = THREE.MathUtils.clamp(Number(strength) || 0, 0, 1);
    const vis = s > 0.005;
    underDoorCrack.visible = vis;
    underDoorSpill.visible = vis;
    if (vis) {
      underDoorCrackMat.color.set(hexColor);
      underDoorSpillMat.color.set(hexColor);
      underDoorCrackMat.opacity = s * 0.72;
      underDoorSpillMat.opacity = s * 0.42;
    }
  }
  setBedroomUnderDoorLeak(0);

  shellGroup.add(doorFrameGroup);

  function setDoorKnobTurn(t = 0) {
    doorKnobPivot.rotation.z = THREE.MathUtils.clamp(Number(t) || 0, 0, 1) * 0.55;
  }

  // Single-Rocker Ceiling Light Switch at exact Y = 150 cm (1.5 m) between door frame & entrance column
  const lightSwitchGroup = new THREE.Group();
  lightSwitchGroup.position.set(LIGHT_SWITCH_GEOM.x, LIGHT_SWITCH_GEOM.y, LIGHT_SWITCH_GEOM.z);
  lightSwitchGroup.rotation.y = LIGHT_SWITCH_GEOM.rotY;

  const lightSwitchMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.26, metalness: 0.04 });
  const lightSwitchRecessMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55 });
  const switchPlate = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(4.8, 11.2, 0.75), pos: [0, 0, -0.35] },
      { geo: new THREE.BoxGeometry(2.6, 5.1, 0.16), pos: [0, 0, -0.74] }
    ]),
    lightSwitchMat
  );
  switchPlate.castShadow = true;
  switchPlate.userData.skipReflectorLayer = true;
  switchPlate.userData.skipMirror = true;
  switchPlate.userData.interactable = 'light_switch';

  const switchWell = new THREE.Mesh(new THREE.BoxGeometry(2.3, 4.8, 0.12), lightSwitchRecessMat);
  switchWell.position.set(0, 0, -0.78);
  switchWell.userData.skipReflectorLayer = true;
  switchWell.userData.skipMirror = true;
  switchWell.userData.interactable = 'light_switch';

  const switchRockerPivot = new THREE.Group();
  switchRockerPivot.position.set(0, 0, -0.72);
  const switchRocker = new THREE.Mesh(new THREE.BoxGeometry(2.05, 4.4, 0.95), lightSwitchMat);
  switchRocker.position.set(0, 0, -0.25);
  switchRocker.userData.skipReflectorLayer = true;
  switchRocker.userData.skipMirror = true;
  switchRocker.userData.interactable = 'light_switch';

  // Subtle warm-amber night locator micro-slit (glows softly only when ceiling lights are OFF)
  const switchLocatorMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.0,
    roughness: 0.3
  });
  switchLocatorMat.userData.dynamicMaterial = true;
  const switchLocator = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.08), switchLocatorMat);
  switchLocator.position.set(0, 1.35, -0.74);
  switchLocator.userData.skipReflectorLayer = true;
  switchLocator.userData.skipMirror = true;
  switchLocator.userData.interactable = 'light_switch';
  switchRockerPivot.add(switchRocker, switchLocator);
  switchRockerPivot.rotation.x = 0.20; // Default ON tilt

  // Invisible generous raycast hitbox around the slim switch for crisp aiming
  const switchHitboxMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  switchHitboxMat.userData.noFidelitySwap = true;
  const switchHitbox = new THREE.Mesh(new THREE.BoxGeometry(11.0, 18.0, 5.0), switchHitboxMat);
  switchHitbox.position.set(0, 0, -1.6);
  switchHitbox.userData.skipReflectorLayer = true;
  switchHitbox.userData.skipMirror = true;
  switchHitbox.userData.cannotReceiveAO = true;
  switchHitbox.userData.interactable = 'light_switch';

  lightSwitchGroup.add(switchPlate, switchWell, switchRockerPivot, switchHitbox);
  shellGroup.add(lightSwitchGroup);

  function setLightSwitchVisual(isOn) {
    const on = !!isOn;
    switchRockerPivot.rotation.x = on ? 0.20 : -0.20;
    switchLocatorMat.emissiveIntensity = on ? 0.0 : 1.45;
  }

  doorWallL.segment.meshes.push(switchPlate, switchWell, switchRocker, switchLocator);
  doorWallL.segment.mats.push(lightSwitchMat, lightSwitchRecessMat, lightSwitchMat, switchLocatorMat);

  transomSeg.segment.meshes.push(doorPanel, jambsMesh, groovesMesh, brassHardware);
  transomSeg.segment.mats.push(doorMat, jambMat, grooveMat, brassMat);

  // ---------------------------------------------------------------------------
  // 5B. LIMINAL OVERCAST-AFTERNOON REST OF HOUSE (Visible only in Play Mode "Habitar")
  // ---------------------------------------------------------------------------
  const liminalHouse = buildLiminalHouse(scene, { plasterClean, floorPBR, doorPBR });
  const hallwayGroup = liminalHouse.group;

  // Keep the subtle Kid A mountain print mounted on the opposite corridor wall right outside bedroom door
  const hwDoorDarkMat = new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.46, metalness: 0.06 });
  const hwArtCanvasTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 352;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#e7e1d5';
      ctx.fillRect(0, 0, 256, 352);
      ctx.fillStyle = '#11131a';
      ctx.fillRect(26, 30, 204, 240);
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.moveTo(26, 206);
      ctx.lineTo(84, 134);
      ctx.lineTo(126, 174);
      ctx.lineTo(176, 114);
      ctx.lineTo(230, 188);
      ctx.lineTo(230, 270);
      ctx.lineTo(26, 270);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ece8df';
      ctx.beginPath();
      ctx.moveTo(26, 224);
      ctx.lineTo(74, 166);
      ctx.lineTo(114, 198);
      ctx.lineTo(168, 146);
      ctx.lineTo(230, 212);
      ctx.lineTo(230, 270);
      ctx.lineTo(26, 270);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#12151d';
      ctx.fillRect(26, 232, 204, 38);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(26, 292, 92, 3);
      ctx.fillRect(26, 302, 54, 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  const hwArtPivot = new THREE.Group();
  hwArtPivot.position.set(184, 146, 461.0);
  const hwArtFrame = new THREE.Mesh(new THREE.BoxGeometry(46, 62, 1.8), hwDoorDarkMat);
  const hwArtCanvas = new THREE.Mesh(
    new THREE.PlaneGeometry(41, 57),
    new THREE.MeshStandardMaterial({ map: hwArtCanvasTex, roughness: 0.82 })
  );
  hwArtCanvas.rotation.y = Math.PI;
  hwArtCanvas.position.set(0, 0, -1.0);
  hwArtFrame.userData.interactable = 'hallway_art';
  hwArtCanvas.userData.interactable = 'hallway_art';
  hwArtPivot.add(hwArtFrame, hwArtCanvas);
  hallwayGroup.add(hwArtPivot);

  function setHallwayArtTilt(rad = 0) {
    hwArtPivot.rotation.z = rad;
  }

  // Warm yellowish Sala-curtain corridor bounce PointLight (intensity 0 when hidden -> 0 shader recompiles!)
  const hallwayLight = new THREE.PointLight('#d4a65a', 0, 460, 1.0);
  hallwayLight.position.set(-140, H - 45, 412);
  hallwayGroup.add(hallwayLight);

  function setHallwayBounce(intensity = 0, hexColor = '#d4a65a') {
    hallwayLight.intensity = Math.max(0, Number(intensity) || 0);
    hallwayLight.color.set(hexColor);
  }

  function setHallwayVisible(visible) {
    const show = !!visible;
    liminalHouse.setVisible(show);
    if (!show) hallwayLight.intensity = 0;
  }

  // ---------------------------------------------------------------------------
  // 6. BUILT-IN TRAVERTINE CEMENT CLOSET (GPU Instanced Props + Renovatable Finishes + LEDs)
  // ---------------------------------------------------------------------------
  const closetBackMat = matCeramic.clone();
  closetBackMat.userData.dynamicMaterial = true;

  const closetDividerMat = matCeramic.clone();
  closetDividerMat.userData.dynamicMaterial = true;

  const closetBackRes = buildWallSegment(
    { x: -53.0, z: 350.4 },
    { x: -53.0, z: 197.5 },
    { surfaceId: 'closet_interior', mat: closetBackMat, baseboard: false, extendLen: WALL_T, cutaway: false }
  );
  // 1.0 cm travertine cladding face at Z=196.5..197.5 protruding 0.2 cm proud of wall_left (X=0) -> realistic 1 cm tile edge, zero z-fighting
  const closetDividerFaceRes = buildWallSegment(
    { x: -53.0, z: 197.5 },
    { x: 0.2,   z: 197.5 },
    { surfaceId: 'closet_interior', mat: closetDividerMat, thick: 1.0, baseboard: false, topCap: false, cutaway: false }
  );
  // Structural exterior backing behind travertine (X=-53..-11.2, Z=189.5..196.4), cleanly clear of wall_left (X=-11..0)
  const closetDividerBackRes = buildWallSegment(
    { x: -53.0, z: 196.4 },
    { x: -11.2, z: 196.4 },
    { surfaceId: 'closet_interior', mat: closetDividerMat, thick: 6.9, baseboard: false, cutaway: false }
  );

  function makeClosetSlabMesh(depthX, thicknessY, yBottom) {
    const s = new THREE.Shape();
    const xFront = -53 + depthX;
    const zFrontAtBack = 350.4;
    const zFrontAtEdge = 350.4 + (depthX / 53.0) * (350.5 - 350.4);
    s.moveTo(-53, 197.5);
    s.lineTo(xFront, 197.5);
    s.lineTo(xFront, zFrontAtEdge);
    s.lineTo(-53, zFrontAtBack);
    s.closePath();

    const geo = new THREE.ExtrudeGeometry(s, { depth: thicknessY, bevelEnabled: false });
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, matCeramic);
    m.position.y = yBottom + thicknessY;
    m.castShadow = true;
    m.receiveShadow = true;
    registerSurface('closet_interior', m, matCeramic);
    shellGroup.add(m);
    return m;
  }

  const closetSlabs = [
    makeClosetSlabMesh(53, 12, 0),
    makeClosetSlabMesh(47, 7, 51),
    makeClosetSlabMesh(47, 7, 96),
    makeClosetSlabMesh(47, 7.5, 201)
  ];

  const bullnosesMesh = new THREE.Mesh(
    mergeStaticGeometries([12, 54.5, 99.5, 204.75].map((ry, idx) => ({
      geo: new THREE.CylinderGeometry(idx === 0 ? 1.5 : 3.5, idx === 0 ? 1.5 : 3.5, 154, 14),
      pos: [idx === 0 ? 0 : -6, ry, 275],
      rot: [Math.PI / 2, 0, 0]
    }))),
    closetDividerMat
  );
  bullnosesMesh.receiveShadow = true;
  bullnosesMesh.castShadow = true;
  registerSurface('closet_interior', bullnosesMesh, closetDividerMat);
  shellGroup.add(bullnosesMesh);

  // 3 Slim Emissive LED Strips tucked underneath the 3 upper closet cement slabs (y = 50.6, 95.6, 200.6)
  const closetLedMat = new THREE.MeshStandardMaterial({
    color: '#fffaf0',
    emissive: new THREE.Color('#ffd28a'),
    emissiveIntensity: 0.0,
    roughness: 0.25,
    metalness: 0.05
  });
  closetLedMat.userData.dynamicMaterial = true;

  const closetLedMesh = new THREE.Mesh(
    mergeStaticGeometries([50.6, 95.6, 200.6].map((ly) => ({
      geo: new THREE.BoxGeometry(1.4, 0.7, 144),
      pos: [-12, ly, 274]
    }))),
    closetLedMat
  );
  closetLedMesh.visible = false;
  closetLedMesh.userData.cannotReceiveAO = true;
  closetLedMesh.userData.skipMirror = true;
  closetLedMesh.userData.skipReflectorLayer = true;
  shellGroup.add(closetLedMesh);

  // Reusable descriptors for invariant-topology accentLightPool (0 extra Three.js lights)
  const closetExtraLights = [
    { enabled: false, pos: new THREE.Vector3(-22, 188, 274), color: '#ffd28a', intensity: 26, distance: 165, decay: 1.3 },
    { enabled: false, pos: new THREE.Vector3(-22, 82, 274),  color: '#ffd28a', intensity: 22, distance: 145, decay: 1.3 }
  ];

  const closetProps = new THREE.Group();
  shellGroup.add(closetProps);

  const fabricNormal = getFabricWeaveNormalMap();

  // Brass hanging rod + stepped brass wall-mount flanges (matches gold flange at top of image_4.png!)
  const rodMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.22, metalness: 0.90 });
  const rod = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(1.18, 1.18, 152, 16), pos: [-27, 193, 274], rot: [Math.PI / 2, 0, 0] },
      // Front & rear ornate stepped brass end-flanges against travertine divider & front wall
      { geo: new THREE.CylinderGeometry(2.8, 3.2, 1.4, 18), pos: [-27, 193, 198.2], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(2.0, 2.5, 2.2, 16), pos: [-27, 193, 199.4], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(2.8, 3.2, 1.4, 18), pos: [-27, 193, 349.6], rot: [Math.PI / 2, 0, 0] }
    ]),
    rodMat
  );
  rod.userData.interactable = 'closet_led';
  closetProps.add(rod);

  // ---------------------------------------------------------------------------
  // 6A. DETAILED & ORGANIZED 3-TIER WHITE WIRE CLOSET RACK ("LA CANASTICA") + SHELF BELOW (matches image_4.png!)
  // Mounted flat against the Z = 197.5 travertine divider wall (X = -36..-6, Z = 197.8..209.6)
  // ---------------------------------------------------------------------------
  const wireMat = new THREE.MeshStandardMaterial({ color: '#f4f6f9', roughness: 0.30, metalness: 0.38 });
  const rackMinX = -36.0;
  const rackMaxX = -6.0;
  const rackMidX = (rackMinX + rackMaxX) * 0.5; // -21.0
  const rackW = rackMaxX - rackMinX;            // 30.0 cm
  const rackZBack = 198.0;
  const rackDepth = 11.4;
  const rackZFront = rackZBack + rackDepth;     // 209.4
  const rackZMid = (rackZBack + rackZFront) * 0.5;
  const tierBaseYs = [120.0, 143.0, 166.0];     // Bottom, Middle, Top baskets (17 cm clear above Y=103 shelf!)
  const basketWallH = 6.8;

  const wireParts = [
    // Two vertical side-frame back mounting rails running full height (Y = 118..178)
    { geo: new THREE.CylinderGeometry(0.32, 0.32, 60.0, 8), pos: [rackMinX, 148.0, rackZBack] },
    { geo: new THREE.CylinderGeometry(0.32, 0.32, 60.0, 8), pos: [rackMaxX, 148.0, rackZBack] },
    // Two inner vertical support wires on back face
    { geo: new THREE.CylinderGeometry(0.24, 0.24, 56.0, 6), pos: [rackMidX - 7.5, 148.0, rackZBack] },
    { geo: new THREE.CylinderGeometry(0.24, 0.24, 56.0, 6), pos: [rackMidX + 7.5, 148.0, rackZBack] },
    // Top & bottom wall-mount eyelets
    { geo: new THREE.TorusGeometry(0.95, 0.24, 6, 12), pos: [rackMinX, 178.4, rackZBack] },
    { geo: new THREE.TorusGeometry(0.95, 0.24, 6, 12), pos: [rackMaxX, 178.4, rackZBack] },
    { geo: new THREE.TorusGeometry(0.95, 0.24, 6, 12), pos: [rackMinX, 118.2, rackZBack] },
    { geo: new THREE.TorusGeometry(0.95, 0.24, 6, 12), pos: [rackMaxX, 118.2, rackZBack] },
    // Side vertical rail bars at front corners of bottom-to-top frame
    { geo: new THREE.CylinderGeometry(0.26, 0.26, 53.0, 8), pos: [rackMaxX, 146.5, rackZBack + 2.8] },
    { geo: new THREE.CylinderGeometry(0.26, 0.26, 53.0, 8), pos: [rackMinX, 146.5, rackZBack + 2.8] }
  ];

  tierBaseYs.forEach((by) => {
    const ty = by + basketWallH;
    // Top & bottom perimeter horizontal wire hoops
    [by, ty].forEach((hy) => {
      wireParts.push(
        { geo: new THREE.CylinderGeometry(0.26, 0.26, rackW, 8), pos: [rackMidX, hy, rackZFront], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.26, 0.26, rackW, 8), pos: [rackMidX, hy, rackZBack], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.26, 0.26, rackDepth, 8), pos: [rackMinX, hy, rackZMid], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(0.26, 0.26, rackDepth, 8), pos: [rackMaxX, hy, rackZMid], rot: [Math.PI / 2, 0, 0] }
      );
    });
    // Vertical front wire pickets (9 evenly spaced bars along X -> authentic wire basket look!)
    for (let px = 0; px <= 8; px++) {
      const vx = rackMinX + (px / 8) * rackW;
      wireParts.push(
        { geo: new THREE.CylinderGeometry(0.18, 0.18, basketWallH, 6), pos: [vx, by + basketWallH * 0.5, rackZFront] },
        // Bottom cross-wire slats running back-to-front
        { geo: new THREE.CylinderGeometry(0.17, 0.17, rackDepth, 6), pos: [vx, by, rackZMid], rot: [Math.PI / 2, 0, 0] }
      );
    }
    // Side vertical pickets & bottom longitudinal wire slats
    [rackZBack + 3.8, rackZBack + 7.6].forEach((sz) => {
      wireParts.push(
        { geo: new THREE.CylinderGeometry(0.18, 0.18, basketWallH, 6), pos: [rackMinX, by + basketWallH * 0.5, sz] },
        { geo: new THREE.CylinderGeometry(0.18, 0.18, basketWallH, 6), pos: [rackMaxX, by + basketWallH * 0.5, sz] },
        { geo: new THREE.CylinderGeometry(0.17, 0.17, rackW, 6), pos: [rackMidX, by, sz], rot: [0, 0, Math.PI / 2] }
      );
    });
  });

  const wireRackMesh = new THREE.Mesh(mergeStaticGeometries(wireParts), wireMat);
  wireRackMesh.castShadow = true;
  wireRackMesh.receiveShadow = true;
  wireRackMesh.userData.skipReflectorLayer = true;
  closetProps.add(wireRackMesh);

  // Helper for creating tidy glossy/matte plastic personal care bottles & containers in the 3 wire baskets
  const rackItemsGroup = new THREE.Group();
  const addRackMesh = (geo, mat, pos, rot = [0, 0, 0], scale = [1, 1, 1]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.scale.set(...scale);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.skipReflectorLayer = true;
    m.userData.skipMirror = true;
    rackItemsGroup.add(m);
    return m;
  };

  const matWhitePlastic = new THREE.MeshPhysicalMaterial({ color: '#f3f5f8', roughness: 0.28, clearcoat: 0.35 });
  const matDarkPlastic  = new THREE.MeshStandardMaterial({ color: '#181a20', roughness: 0.44, metalness: 0.16 });
  const matSilverMetal  = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.22, metalness: 0.88 });
  const matBrassMini    = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.28, metalness: 0.86 });
  const matClearJar     = new THREE.MeshPhysicalMaterial({ color: '#e2e8f0', roughness: 0.12, transparent: true, opacity: 0.52, clearcoat: 0.8 });

  // --- TIER 3 (TOP BASKET, Y = 166.0): Hair & Skin Care Bottles Neatly Lined Up ---
  const t3Y = 166.2;
  // 1. Yellow contoured shampoo bottle on left
  addRackMesh(
    new THREE.CylinderGeometry(2.5, 2.2, 13.5, 14),
    new THREE.MeshPhysicalMaterial({ color: '#facc15', roughness: 0.32, clearcoat: 0.3 }),
    [-32.5, t3Y + 6.75, 202.8], [0, 0, 0], [1.15, 1, 0.72]
  );
  addRackMesh(new THREE.CylinderGeometry(1.1, 1.2, 1.8, 12), matWhitePlastic, [-32.5, t3Y + 14.3, 202.8]);

  // 2. Small teal-green bottle neatly in front-left
  addRackMesh(
    new THREE.CylinderGeometry(1.65, 1.65, 9.2, 14),
    new THREE.MeshPhysicalMaterial({ color: '#0d9488', roughness: 0.30, clearcoat: 0.35 }),
    [-30.2, t3Y + 4.6, 206.4], [0, 0, 0], [1.05, 1, 0.75]
  );
  addRackMesh(
    new THREE.CylinderGeometry(0.75, 0.85, 1.3, 10),
    new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.4 }),
    [-30.2, t3Y + 9.8, 206.4]
  );

  // 3. Tall white pump-dispenser cleanser/lotion bottle (center-left)
  addRackMesh(new THREE.BoxGeometry(5.2, 12.2, 4.4), matWhitePlastic, [-24.8, t3Y + 6.1, 204.8]);
  addRackMesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(0.95, 1.05, 1.8, 12), pos: [0, 0.9, 0] },
      { geo: new THREE.CylinderGeometry(0.42, 0.42, 2.4, 10), pos: [0, 2.8, 0] },
      { geo: new THREE.BoxGeometry(3.2, 0.85, 0.95), pos: [-0.9, 4.0, 0] }
    ]),
    matWhitePlastic,
    [-24.8, t3Y + 12.2, 204.8]
  );
  // Subtle minimalist gray label on white pump bottle
  addRackMesh(
    new THREE.BoxGeometry(4.2, 5.4, 0.15),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.7 }),
    [-24.8, t3Y + 6.8, 207.06]
  );

  // 4. Translucent cologne/oil bottles with purple & yellow caps neatly in back-center
  addRackMesh(new THREE.CylinderGeometry(1.5, 1.5, 12.8, 12), matClearJar, [-19.4, t3Y + 6.4, 201.4]);
  addRackMesh(
    new THREE.CylinderGeometry(1.15, 1.15, 2.4, 12),
    new THREE.MeshStandardMaterial({ color: '#581c87', roughness: 0.35 }),
    [-19.4, t3Y + 14.0, 201.4]
  );
  addRackMesh(new THREE.CylinderGeometry(1.55, 1.55, 13.8, 12), matClearJar, [-15.8, t3Y + 6.9, 201.6]);
  addRackMesh(
    new THREE.CylinderGeometry(1.25, 1.25, 2.5, 12),
    new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.35 }),
    [-15.8, t3Y + 15.0, 201.6]
  );

  // 5. Tall burgundy/maroon squeeze hair-cream tube ("Dolphin Rose") upright on right
  addRackMesh(
    new THREE.CylinderGeometry(2.6, 1.6, 16.5, 14),
    new THREE.MeshPhysicalMaterial({ color: '#6b1d2f', roughness: 0.34, clearcoat: 0.35 }),
    [-10.4, t3Y + 8.3, 202.4], [0, 0, 0], [1.22, 1, 0.52]
  );

  // 6. Neatly folded matte-black cloth sleep mask / pouch tucked cleanly in front-right
  addRackMesh(
    new THREE.SphereGeometry(3.2, 14, 10),
    new THREE.MeshPhysicalMaterial({ color: '#14161c', normalMap: fabricNormal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.88, sheen: 0.4 }),
    [-14.2, t3Y + 3.6, 206.4], [0, 0.12, 0], [1.45, 0.95, 0.82]
  );

  // --- TIER 2 (MIDDLE BASKET, Y = 143.0): Grooming & Hygiene Neatly Arranged ---
  const t2Y = 143.2;
  // 1. Clean white tissue roll on the left
  addRackMesh(
    new THREE.CylinderGeometry(3.5, 3.5, 8.8, 18),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.92 }),
    [-31.2, t2Y + 4.4, 204.2]
  );
  // 2. Slim white spray bottle
  addRackMesh(new THREE.CylinderGeometry(1.4, 1.4, 10.6, 14), matWhitePlastic, [-25.5, t2Y + 5.3, 204.4]);
  addRackMesh(new THREE.BoxGeometry(1.4, 2.2, 2.4), matWhitePlastic, [-25.5, t2Y + 11.6, 204.4]);

  // 3. Tall navy-blue Gillette shaving foam can (iconic from image_4.png!)
  addRackMesh(
    new THREE.CylinderGeometry(2.45, 2.45, 14.5, 18),
    new THREE.MeshPhysicalMaterial({ color: '#1a3a72', roughness: 0.26, metalness: 0.38, clearcoat: 0.4 }),
    [-20.6, t2Y + 7.25, 204.2]
  );
  addRackMesh(new THREE.CylinderGeometry(2.50, 2.50, 2.8, 18), new THREE.MeshStandardMaterial({ color: '#dbeafe', roughness: 0.4 }), [-20.6, t2Y + 9.2, 204.2]);
  addRackMesh(new THREE.CylinderGeometry(2.15, 2.42, 1.6, 16), matSilverMetal, [-20.6, t2Y + 15.1, 204.2]);
  addRackMesh(new THREE.CylinderGeometry(1.9, 2.0, 2.6, 14), matDarkPlastic, [-20.6, t2Y + 17.0, 204.2]);

  // 4. Pastel-pink openwork organizer cup holding neatly arranged blue razor pack & white mist bottle
  const pinkCupMat = new THREE.MeshPhysicalMaterial({ color: '#f49ab4', roughness: 0.44, clearcoat: 0.22 });
  addRackMesh(new THREE.CylinderGeometry(4.2, 3.5, 10.6, 18), pinkCupMat, [-12.0, t2Y + 5.3, 204.4]);
  // Blue razor card neatly upright inside pink cup
  addRackMesh(
    new THREE.BoxGeometry(5.2, 7.6, 1.2),
    new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.38 }),
    [-13.0, t2Y + 12.2, 203.8], [0.06, 0.15, 0.08]
  );
  // Slim white mist bottle neatly upright beside it in pink cup
  addRackMesh(new THREE.CylinderGeometry(1.05, 1.05, 5.2, 12), matWhitePlastic, [-10.0, t2Y + 11.4, 205.2]);

  // --- TIER 1 (BOTTOM BASKET, Y = 120.0): Daily Essentials Organized ---
  const t1Y = 120.2;
  // 1. Tall olive-gold translucent cologne/oil bottle
  addRackMesh(
    new THREE.CylinderGeometry(1.85, 1.85, 15.2, 14),
    new THREE.MeshPhysicalMaterial({ color: '#9c883c', roughness: 0.20, clearcoat: 0.65, transparent: true, opacity: 0.85 }),
    [-31.6, t1Y + 7.6, 203.2]
  );
  addRackMesh(new THREE.CylinderGeometry(1.1, 1.1, 1.8, 12), matBrassMini, [-31.6, t1Y + 16.0, 203.2]);

  // 2. Tall matte-white deodorant/skincare cylinder
  addRackMesh(new THREE.CylinderGeometry(1.8, 1.8, 13.8, 14), matWhitePlastic, [-26.8, t1Y + 6.9, 204.6]);

  // 3. Cobalt-blue gel / roll-on bottle
  addRackMesh(
    new THREE.CylinderGeometry(1.5, 1.5, 11.2, 14),
    new THREE.MeshPhysicalMaterial({ color: '#1e40af', roughness: 0.30, clearcoat: 0.4 }),
    [-22.6, t1Y + 5.6, 205.0]
  );

  // 4. Clear cylindrical jar of cotton swabs (Q-tips) neatly filled
  addRackMesh(new THREE.CylinderGeometry(2.2, 2.2, 7.8, 16), matClearJar, [-17.8, t1Y + 3.9, 205.0]);
  addRackMesh(
    new THREE.CylinderGeometry(1.85, 1.85, 6.2, 14),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.92 }),
    [-17.8, t1Y + 4.1, 205.0]
  );

  // 5. Matte-black cylindrical comb/brush organizer cup on right holding black comb & grooming tools
  addRackMesh(new THREE.CylinderGeometry(3.4, 3.1, 9.6, 16), matDarkPlastic, [-11.2, t1Y + 4.8, 204.2]);
  // Black hair comb sticking neatly out the top of the black cup
  addRackMesh(new THREE.BoxGeometry(0.45, 9.5, 3.2), matDarkPlastic, [-10.0, t1Y + 12.0, 202.8], [0, 0.2, -0.14]);
  // Slim grooming pen/brush sticking neatly out
  addRackMesh(new THREE.CylinderGeometry(0.45, 0.45, 6.5, 10), matWhitePlastic, [-12.2, t1Y + 10.6, 204.6], [0.1, 0, 0.18]);

  // --- HANGING DETAILS ON THE RACK & ADJACENT WALL (matches image_4.png!) ---
  // Tiny brass padlock clipped to upper-right rail
  addRackMesh(new THREE.BoxGeometry(1.6, 2.2, 0.8), matBrassMini, [rackMaxX + 0.3, 161.5, rackZBack + 2.8]);
  // Silver carabiner clip + delicate coiled black spiral ring hooked neatly on bottom-right basket corner
  addRackMesh(new THREE.TorusGeometry(2.0, 0.28, 8, 16), matSilverMetal, [rackMaxX - 1.2, 121.0, rackZFront + 0.5], [0, 0, 0], [0.68, 1.15, 1]);
  const spiralPts = [];
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const coil = Math.sin(t * 24) * 0.42;
    const coilZ = Math.cos(t * 24) * 0.42;
    spiralPts.push(new THREE.Vector3(
      rackMaxX + 0.6 + coilZ,
      120.5 + (3.2 + coil) * Math.sin(t),
      rackZBack + 7.2 + (3.2 + coil) * Math.cos(t)
    ));
  }
  addRackMesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiralPts, true), 96, 0.14, 5, true),
    matDarkPlastic,
    [0, 0, 0]
  );

  // Small white wall hook + glossy red "Sup" Supreme keychain hanging on travertine wall left of top basket!
  const supTex = makeSupremeTagTexture();
  addRackMesh(new THREE.BoxGeometry(2.4, 3.2, 0.8), matWhitePlastic, [-43.5, 171.2, 198.0]);
  addRackMesh(new THREE.TorusGeometry(0.95, 0.14, 6, 14), matSilverMetal, [-43.5, 169.0, 198.5]);
  addRackMesh(
    new THREE.CylinderGeometry(2.3, 2.3, 0.45, 20),
    new THREE.MeshPhysicalMaterial({ map: supTex, roughness: 0.25, clearcoat: 0.6 }),
    [-43.5, 166.2, 198.6],
    [Math.PI / 2, 0, 0]
  );

  // --- 6B. ORGANIZED SHELF ITEMS RIGHT BELOW THE WIRE RACK (Y = 103.0, matches organized image_4.png!) ---
  const shelfY = 103.0;
  // 1. Sleek matte-black VSG peripheral box with emerald-green accent stripe squared neatly on shelf
  addRackMesh(new THREE.BoxGeometry(18.5, 4.8, 22.0), matDarkPlastic, [-36.5, shelfY + 2.4, 211.0]);
  addRackMesh(
    new THREE.BoxGeometry(18.7, 0.55, 22.2),
    new THREE.MeshStandardMaterial({ color: '#10b981', roughness: 0.45 }),
    [-36.5, shelfY + 4.35, 211.0]
  );

  // 2. Rugged tactical matte-black Invicta watch hard-case stacked squarely on top of the VSG box!
  const invictaTex = makeInvictaLidTexture();
  addRackMesh(new THREE.BoxGeometry(13.8, 8.8, 12.2), matDarkPlastic, [-36.8, shelfY + 9.2, 210.5]);
  // Gold "INVICTA" lid face
  addRackMesh(
    new THREE.PlaneGeometry(12.2, 10.6),
    new THREE.MeshStandardMaterial({ map: invictaTex, roughness: 0.45 }),
    [-36.8, shelfY + 13.65, 210.5],
    [-Math.PI / 2, 0, Math.PI / 2]
  );
  // Tactical gray front latch buckle on Invicta case (+X face)
  addRackMesh(
    new THREE.BoxGeometry(1.4, 4.6, 3.6),
    new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.48 }),
    [-29.6, shelfY + 8.8, 210.5]
  );

  // 3. Matte-black rectangular hard case aligned cleanly beside/behind VSG box
  addRackMesh(new THREE.BoxGeometry(11.0, 5.2, 16.5), matDarkPlastic, [-20.5, shelfY + 2.6, 207.8]);

  // 4. Flat squared-off notebook/folder neatly aligned in front + sleek black smartphone resting straight on top
  addRackMesh(
    new THREE.BoxGeometry(19.5, 0.9, 24.5),
    new THREE.MeshStandardMaterial({ color: '#272c3a', roughness: 0.75 }),
    [-21.5, shelfY + 0.45, 224.0]
  );
  addRackMesh(
    new THREE.BoxGeometry(15.2, 0.75, 7.6),
    new THREE.MeshPhysicalMaterial({ color: '#0c0e14', roughness: 0.08, clearcoat: 1.0, metalness: 0.25 }),
    [-19.0, shelfY + 1.32, 222.5],
    [0, 0.04, 0]
  );

  // 5. Red key-fob with silver keys + small black lens puck placed neatly beside the phone
  addRackMesh(
    new THREE.BoxGeometry(1.4, 0.45, 6.2),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.65 }),
    [-27.5, shelfY + 1.15, 226.5],
    [0, -0.35, 0]
  );
  addRackMesh(new THREE.CylinderGeometry(2.6, 2.7, 1.3, 18), matDarkPlastic, [-12.2, shelfY + 0.65, 215.5]);

  // 6. Sleek foldable matte-black phone stand standing neatly on the front-left corner of shelf
  addRackMesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(6.8, 0.65, 9.2), pos: [0, 0.32, 0] },
      { geo: new THREE.BoxGeometry(5.6, 7.8, 0.65), pos: [-1.4, 4.1, 0], rot: [0, 0, -0.32] },
      { geo: new THREE.BoxGeometry(5.6, 2.0, 0.65), pos: [1.5, 1.8, 0], rot: [0, 0, 0.42] }
    ]),
    matDarkPlastic,
    [-14.5, shelfY, 232.0],
    [0, 0.35, 0]
  );

  closetProps.add(rackItemsGroup);

  // Detailed Hanging Garments (10 varied hoodies, jackets/overshirts & tees on sculpted wood/wire hangers, clear of wire rack!)
  const woodHangerMat = new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.48, metalness: 0.04 });
  const hangerMetalMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.24, metalness: 0.88 });

  // Shared hanger shoulder geometry (hook + sloped wood arms)
  const hangerHookGeo = mergeStaticGeometries([
    { geo: new THREE.TorusGeometry(1.75, 0.24, 6, 12, Math.PI * 1.45), pos: [0, 0.4, 0], rot: [0, Math.PI / 2, -0.35] },
    { geo: new THREE.CylinderGeometry(0.22, 0.22, 3.2, 6), pos: [0, -2.5, 0] }
  ]);
  const hangerArmsGeo = mergeStaticGeometries([
    { geo: new THREE.BoxGeometry(17.5, 1.25, 1.0), pos: [-8.2, -6.5, 0], rot: [0, 0, 0.30] },
    { geo: new THREE.BoxGeometry(17.5, 1.25, 1.0), pos: [8.2, -6.5, 0], rot: [0, 0, -0.30] }
  ]);

  function makeGarmentGeometry(kind = 'tee') {
    const parts = [];
    const len = kind === 'jacket' ? 58 : (kind === 'hoodie' ? 54 : 50);
    const thick = kind === 'jacket' ? 4.2 : (kind === 'hoodie' ? 4.6 : 2.9);

    // Sculpted draped torso profile with sloped shoulders and natural hem
    const s = new THREE.Shape();
    s.moveTo(-14.5, -len);
    s.quadraticCurveTo(-16.5, -len * 0.48, -17.2, -10.0);
    s.quadraticCurveTo(-15.5, -6.2, -7.2, -4.4);
    s.quadraticCurveTo(0, -5.8, 7.2, -4.4);
    s.quadraticCurveTo(15.5, -6.2, 17.2, -10.0);
    s.quadraticCurveTo(16.5, -len * 0.48, 14.5, -len);
    s.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(s, {
      depth: thick,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.85,
      bevelThickness: 0.85
    });
    bodyGeo.translate(0, 0, -thick * 0.5);
    parts.push({ geo: bodyGeo, disposeSource: true });

    // Draped sleeves on both shoulders (-X back-side and +X front-side facing room!)
    const sleeveLen = kind === 'tee' ? 16 : 40;
    const sleeveR = kind === 'hoodie' ? 3.0 : (kind === 'jacket' ? 2.8 : 2.3);
    [-1, 1].forEach((side) => {
      parts.push({
        geo: new THREE.CylinderGeometry(sleeveR * 0.95, sleeveR * 0.78, sleeveLen, 10),
        pos: [side * 16.8, -10.5 - sleeveLen * 0.44, side * 0.3],
        rot: [0, 0, side * 0.09],
        scale: [0.95, 1, 0.78]
      });
    });

    // Neck collar / hood / lapel accents
    if (kind === 'hoodie') {
      parts.push(
        { geo: new THREE.SphereGeometry(5.8, 12, 8), pos: [-2.8, -7.5, -2.4], scale: [1.1, 1.35, 0.65] },
        { geo: new THREE.BoxGeometry(16, 10.5, thick + 1.8), pos: [0, -len + 12.5, 0.4] },
        { geo: new THREE.BoxGeometry(29.5, 3.2, thick + 0.9), pos: [0, -len + 1.4, 0] }
      );
    } else if (kind === 'jacket') {
      parts.push(
        { geo: new THREE.BoxGeometry(11.5, 4.2, thick + 1.8), pos: [0, -4.8, 0] },
        { geo: new THREE.BoxGeometry(2.2, len - 8, thick + 1.3), pos: [0, -len * 0.5 - 2, 0.3] },
        { geo: new THREE.BoxGeometry(6.8, 7.2, thick + 1.4), pos: [-7.5, -21, 0.3] },
        { geo: new THREE.BoxGeometry(6.8, 7.2, thick + 1.4), pos: [7.5, -21, 0.3] }
      );
    } else {
      parts.push(
        { geo: new THREE.TorusGeometry(4.4, 0.85, 6, 14), pos: [0, -4.6, 0], rot: [Math.PI / 2, 0, 0], scale: [1.15, 0.55, 1] },
        { geo: new THREE.CylinderGeometry(1.1, 1.3, len - 12, 6), pos: [4.2, -len * 0.52, thick * 0.48] }
      );
    }
    return mergeStaticGeometries(parts);
  }

  const garmentGeos = {
    hoodie: makeGarmentGeometry('hoodie'),
    jacket: makeGarmentGeometry('jacket'),
    tee: makeGarmentGeometry('tee')
  };

  const wardrobeSpecs = [
    { kind: 'hoodie', color: '#f1f5f9' },
    { kind: 'jacket', color: '#181a20' },
    { kind: 'hoodie', color: '#7f1d1d' },
    { kind: 'tee',    color: '#1e293b' },
    { kind: 'jacket', color: '#3b4d63' },
    { kind: 'tee',    color: '#d6c7b2' },
    { kind: 'hoodie', color: '#1b1e25' },
    { kind: 'jacket', color: '#2f3e34' },
    { kind: 'tee',    color: '#475569' },
    { kind: 'jacket', color: '#5c4636' }
  ];

  const garmentPivots = [];
  wardrobeSpecs.forEach((spec, idx) => {
    const gz = 250 + idx * 9.5;
    const pivot = new THREE.Group();
    pivot.position.set(-27, 193, gz);

    const hookMesh = new THREE.Mesh(hangerHookGeo, hangerMetalMat);
    hookMesh.userData.skipMirror = true;
    hookMesh.userData.skipReflectorLayer = true;
    const armsMesh = new THREE.Mesh(hangerArmsGeo, woodHangerMat);
    armsMesh.userData.skipMirror = true;
    armsMesh.userData.skipReflectorLayer = true;

    const clothMat = new THREE.MeshPhysicalMaterial({
      color: spec.color,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.88,
      sheen: 0.52,
      sheenRoughness: 0.78
    });
    const clothMesh = new THREE.Mesh(garmentGeos[spec.kind], clothMat);
    clothMesh.castShadow = true;
    clothMesh.receiveShadow = true;
    clothMesh.userData.interactable = 'closet_shirts';
    clothMesh.userData.garmentIdx = idx;

    // Slight natural hang angle variation
    pivot.rotation.y = ((idx % 3) - 1) * 0.035;
    pivot.add(hookMesh, armsMesh, clothMesh);
    closetProps.add(pivot);
    garmentPivots.push({ pivot, baseRotY: pivot.rotation.y, idx });
  });

  function setShirtSway(amplitude = 0, phase = 0, focusIdx = 6) {
    for (let i = 0; i < garmentPivots.length; i++) {
      const g = garmentPivots[i];
      const distFactor = Math.exp(-Math.abs(i - focusIdx) * 0.22);
      const sway = Math.sin(phase - Math.abs(i - focusIdx) * 0.45) * amplitude * (0.35 + 0.65 * distFactor);
      g.pivot.rotation.z = sway;
      g.pivot.rotation.x = sway * 0.22;
    }
  }

  // Detailed Hollow Woven Linen Storage Boxes with Hinged Opening Lids, Label Frames & Contents
  const brassLabelMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.28, metalness: 0.84 });
  const labelCardMat = new THREE.MeshStandardMaterial({ color: '#f5f0e6', roughness: 0.85 });
  const boxInnerMat = new THREE.MeshStandardMaterial({ color: '#1b1f27', roughness: 0.92 });
  const grommetMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.72 });

  function makeDetailedStorageBox({ w, h, d, color, interactId, contentCols }) {
    const group = new THREE.Group();
    const boxMat = new THREE.MeshPhysicalMaterial({
      color,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.84,
      sheen: 0.35
    });
    const wallT = 1.3;
    const bodyH = h - 2.4;

    // Hollow 5-wall open box body
    const bodyMesh = new THREE.Mesh(
      mergeStaticGeometries([
        // Bottom slab
        { geo: new THREE.BoxGeometry(w, wallT, d), pos: [0, wallT * 0.5, 0] },
        // Front (+X) & Back (-X) walls
        { geo: new THREE.BoxGeometry(wallT, bodyH, d), pos: [w * 0.5 - wallT * 0.5, bodyH * 0.5, 0] },
        { geo: new THREE.BoxGeometry(wallT, bodyH, d), pos: [-w * 0.5 + wallT * 0.5, bodyH * 0.5, 0] },
        // Left (-Z) & Right (+Z) walls
        { geo: new THREE.BoxGeometry(w - wallT * 2, bodyH, wallT), pos: [0, bodyH * 0.5, -d * 0.5 + wallT * 0.5] },
        { geo: new THREE.BoxGeometry(w - wallT * 2, bodyH, wallT), pos: [0, bodyH * 0.5, d * 0.5 - wallT * 0.5] }
      ]),
      boxMat
    );
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;

    // Dark interior bottom pad
    const innerPad = new THREE.Mesh(new THREE.BoxGeometry(w - wallT * 2.2, 0.5, d - wallT * 2.2), boxInnerMat);
    innerPad.position.set(0, wallT + 0.2, 0);
    innerPad.userData.skipMirror = true;
    innerPad.userData.skipReflectorLayer = true;

    // Visible folded/rolled items tucked neatly inside box (revealed when lid opens!)
    const insideGroup = new THREE.Group();
    contentCols.forEach((cHex, ci) => {
      const roll = new THREE.Mesh(
        new THREE.CylinderGeometry(3.8, 3.8, w - 7, 12),
        new THREE.MeshPhysicalMaterial({ color: cHex, normalMap: fabricNormal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.9, sheen: 0.4 })
      );
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 6.2 + (ci === 2 ? 5.6 : 0), -5.2 + (ci % 2) * 10.4);
      roll.userData.skipMirror = true;
      roll.userData.skipReflectorLayer = true;
      insideGroup.add(roll);
    });

    // Front brass label holder + paper card + metallic finger-pull grommet on +X face
    const labelFrame = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(0.45, 0.45, 7.6), pos: [w * 0.5 + 0.2, bodyH * 0.68 + 2.0, 0] },
        { geo: new THREE.BoxGeometry(0.45, 0.45, 7.6), pos: [w * 0.5 + 0.2, bodyH * 0.68 - 2.0, 0] },
        { geo: new THREE.BoxGeometry(0.45, 4.4, 0.45), pos: [w * 0.5 + 0.2, bodyH * 0.68, -3.6] },
        { geo: new THREE.BoxGeometry(0.45, 4.4, 0.45), pos: [w * 0.5 + 0.2, bodyH * 0.68, 3.6] }
      ]),
      brassLabelMat
    );
    const labelCard = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.6, 6.8), labelCardMat);
    labelCard.position.set(w * 0.5 + 0.12, bodyH * 0.68, 0);
    const pullRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.35, 8, 18), grommetMat);
    pullRing.rotation.y = Math.PI / 2;
    pullRing.position.set(w * 0.5 + 0.22, bodyH * 0.34, 0);
    [labelFrame, labelCard, pullRing].forEach((m) => {
      m.userData.skipMirror = true;
      m.userData.skipReflectorLayer = true;
    });

    // Separate hinged overhanging beveled lid pivoted at rear top edge (-w/2)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(-w * 0.5 - 0.5, bodyH, 0);
    const lidMat = boxMat.clone();
    lidMat.color.offsetHSL(0, 0, 0.04);
    const lidMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(w + 1.4, 1.3, d + 1.4), pos: [(w + 1.0) * 0.5, 2.0, 0] },
        // Overhanging rim skirt around 4 sides
        { geo: new THREE.BoxGeometry(0.85, 2.6, d + 1.4), pos: [w + 1.0, 0.9, 0] },
        { geo: new THREE.BoxGeometry(0.85, 2.6, d + 1.4), pos: [0.0, 0.9, 0] },
        { geo: new THREE.BoxGeometry(w + 1.4, 2.6, 0.85), pos: [(w + 1.0) * 0.5, 0.9, -(d + 1.0) * 0.5] },
        { geo: new THREE.BoxGeometry(w + 1.4, 2.6, 0.85), pos: [(w + 1.0) * 0.5, 0.9, (d + 1.0) * 0.5] }
      ]),
      lidMat
    );
    lidMesh.castShadow = true;
    lidMesh.receiveShadow = true;
    lidPivot.add(lidMesh);

    group.add(bodyMesh, innerPad, insideGroup, labelFrame, labelCard, pullRing, lidPivot);
    group.traverse((c) => { if (c.isMesh) c.userData.interactable = interactId; });
    return { group, lidPivot };
  }

  const tealBox = makeDetailedStorageBox({
    w: 33, h: 22, d: 25, color: '#0f766e', interactId: 'closet_basket_teal',
    contentCols: ['#e5dfd3', '#1e293b', '#94a3b8']
  });
  tealBox.group.position.set(-28, 58, 331);

  const limeBox = makeDetailedStorageBox({
    w: 33, h: 20, d: 25, color: '#4d7c0f', interactId: 'closet_basket_lime',
    contentCols: ['#d6c7b2', '#334155', '#f1f5f9']
  });
  limeBox.group.position.set(-28, 58, 216);

  // Sleek kraft/matte shoebox on upper-middle shelf (Y = 103.0) with opening lid!
  const kraftBox = makeDetailedStorageBox({
    w: 30, h: 13.5, d: 21, color: '#b08d67', interactId: 'closet_basket_kraft',
    contentCols: ['#18181b', '#e2e8f0']
  });
  kraftBox.group.position.set(-28, 103.0, 326);
  closetProps.add(tealBox.group, limeBox.group, kraftBox.group);

  function setBasketPull(which, t = 0) {
    const clamped = THREE.MathUtils.clamp(Number(t) || 0, 0, 1);
    const targetX = -28 + clamped * 22;
    const lidAngle = Math.max(0, (clamped - 0.15) / 0.85) * 0.88;
    if (which === 'teal') {
      tealBox.group.position.x = targetX;
      tealBox.lidPivot.rotation.z = lidAngle;
    } else if (which === 'lime') {
      limeBox.group.position.x = targetX;
      limeBox.lidPivot.rotation.z = lidAngle;
    } else if (which === 'kraft') {
      kraftBox.group.position.x = targetX;
      kraftBox.lidPivot.rotation.z = lidAngle;
    }
  }

  // Detailed Folded Clothing Stacks (sculpted rounded-fold spines, collars & layered denim/sweaters!)
  function makeFoldedGarmentGeo(w, thick, d) {
    // Rounded folded front edge (+X) and layered back cuff (-X) with smooth non-intersecting profile
    const geo = new THREE.BoxGeometry(w, thick, d, 12, 4, 10);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      let y = p.getY(i);
      let z = p.getZ(i);
      const nx = x / (w * 0.5);
      const nz = z / (d * 0.5);
      const edge = Math.max(Math.abs(nx), Math.abs(nz));
      const crownScale = 1.0 - Math.pow(Math.max(0, (edge - 0.62) / 0.38), 2.0) * 0.42;
      const wave = Math.sin(x * 0.22 + z * 0.16) * 0.14;
      y = y * crownScale + (y > 0.01 ? wave + (1 - nx * nx) * 0.22 : 0);
      p.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  const foldedStacksGroup = new THREE.Group();
  const foldGeoTee = makeFoldedGarmentGeo(25, 3.6, 21);
  const foldGeoThick = makeFoldedGarmentGeo(26, 4.8, 22);
  const foldSpecs = [
    // Lower-middle shelf (Y = 58.0) — Stack A: tees/sweaters
    { x: -27, y: 59.8,  z: 256, rot: 0.04,  color: '#1e293b', geo: foldGeoThick },
    { x: -27, y: 64.2,  z: 256, rot: -0.05, color: '#64748b', geo: foldGeoTee },
    { x: -27, y: 67.6,  z: 256, rot: 0.03,  color: '#f1f5f9', geo: foldGeoTee },
    { x: -27, y: 71.0,  z: 256, rot: -0.07, color: '#334155', geo: foldGeoTee },
    // Lower-middle shelf (Y = 58.0) — Stack B: folded denim & chinos
    { x: -27, y: 60.2,  z: 292, rot: -0.03, color: '#263850', geo: foldGeoThick },
    { x: -27, y: 64.8,  z: 292, rot: 0.06,  color: '#1c1f26', geo: foldGeoThick },
    { x: -27, y: 69.3,  z: 292, rot: -0.04, color: '#c9bca6', geo: foldGeoThick },
    // Upper-middle shelf (Y = 103.0) — Cozy knit sweaters stack
    { x: -27, y: 105.2, z: 278, rot: 0.05,  color: '#d6c7b2', geo: foldGeoThick },
    { x: -27, y: 109.8, z: 278, rot: -0.04, color: '#5c6b57', geo: foldGeoThick },
    { x: -27, y: 114.2, z: 278, rot: 0.02,  color: '#7f1d1d', geo: foldGeoTee }
  ];
  foldSpecs.forEach((fs) => {
    const fm = new THREE.Mesh(
      fs.geo,
      new THREE.MeshPhysicalMaterial({
        color: fs.color,
        normalMap: fabricNormal,
        normalScale: new THREE.Vector2(0.48, 0.48),
        roughness: 0.90,
        sheen: 0.45
      })
    );
    fm.position.set(fs.x, fs.y, fs.z);
    fm.rotation.y = fs.rot;
    fm.castShadow = true;
    fm.receiveShadow = true;
    fm.userData.interactable = 'closet_folded';
    foldedStacksGroup.add(fm);
  });
  closetProps.add(foldedStacksGroup);

  function setFoldedPat(t = 0) {
    const squash = 1 - Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI) * 0.07;
    foldedStacksGroup.scale.set(1, squash, 1);
    foldedStacksGroup.position.y = (1 - squash) * 58;
  }

  // Sculpted Realistic 3D Sneakers in Bottom Bay (Y = 12.0) — Individual interactive pairs!
  const shoeInteriorMat = new THREE.MeshStandardMaterial({ color: '#14161b', roughness: 0.95 });
  const sneakerSpecs = [
    { upper: '#18181b', sole: '#f8fafc', accent: '#f8fafc', lace: '#f8fafc', high: false }, // Panda black/white
    { upper: '#f8fafc', sole: '#e5e7eb', accent: '#cbd5e1', lace: '#ffffff', high: false }, // Triple-white runner
    { upper: '#1e293b', sole: '#b68a5a', accent: '#f1f5f9', lace: '#f8fafc', high: false }, // Navy suede gum-sole
    { upper: '#d6cdc0', sole: '#faf8f5', accent: '#78716c', lace: '#f5f5f4', high: false }, // Oatmeal trainers
    { upper: '#22252d', sole: '#f1f5f9', accent: '#b91c1c', lace: '#e2e8f0', high: true  }, // Charcoal/Red high-top
    { upper: '#f5f5f4', sole: '#e7e5e4', accent: '#2f5233', lace: '#ffffff', high: false }  // White/Green court
  ];

  // Build contoured outsole shape in XZ (length along +X pointing into room: heel=-11, toe=+13)
  const soleShape = new THREE.Shape();
  soleShape.moveTo(-11.0, -3.2);
  soleShape.quadraticCurveTo(-12.2, 0, -11.0, 3.2);
  soleShape.quadraticCurveTo(-4.0, 3.8, 2.5, 4.3);
  soleShape.quadraticCurveTo(10.8, 4.5, 13.0, 0.8);
  soleShape.quadraticCurveTo(13.4, -0.8, 12.6, -2.5);
  soleShape.quadraticCurveTo(9.5, -4.3, 2.2, -4.1);
  soleShape.quadraticCurveTo(-4.0, -3.5, -11.0, -3.2);
  soleShape.closePath();

  const soleGeoBase = new THREE.ExtrudeGeometry(soleShape, {
    depth: 2.2,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.35,
    bevelThickness: 0.35
  });
  soleGeoBase.rotateX(Math.PI / 2);

  function buildSingleSneaker(spec, mirrorSide = 1) {
    const shoe = new THREE.Group();
    const soleMat = new THREE.MeshStandardMaterial({ color: spec.sole, roughness: 0.52 });
    const upperMat = new THREE.MeshPhysicalMaterial({
      color: spec.upper,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.68,
      sheen: 0.28
    });
    const accentMat = new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.48 });
    const laceMat = new THREE.MeshStandardMaterial({ color: spec.lace, roughness: 0.78 });

    // 1. Midsole + rubber outsole
    const sole = new THREE.Mesh(soleGeoBase, soleMat);
    sole.position.y = 2.5;
    sole.castShadow = true;
    sole.receiveShadow = true;

    // 2. Sculpted upper: toe box + vamp + quarter + cushioned collar (higher for high-tops!)
    const cuffH = spec.high ? 8.2 : 5.2;
    const upperParts = [
      // Rounded front toe box
      { geo: new THREE.SphereGeometry(4.1, 14, 10), pos: [6.8, 3.6, 0], scale: [1.55, 0.68, 0.96] },
      // Midfoot vamp body
      { geo: new THREE.BoxGeometry(11.5, 4.4, 7.6), pos: [-1.2, 4.4, 0] },
      // Curved heel counter + ankle collar
      { geo: new THREE.CylinderGeometry(3.75, 4.0, cuffH, 14), pos: [-6.6, 2.4 + cuffH * 0.5, 0], scale: [1.15, 1, 0.96] },
      // Padded tongue angled up from instep
      { geo: new THREE.BoxGeometry(4.8, 1.3, 4.6), pos: [1.5, 6.9 + (spec.high ? 1.5 : 0), 0], rot: [0, 0, -0.58] }
    ];
    const upperMesh = new THREE.Mesh(mergeStaticGeometries(upperParts), upperMat);
    upperMesh.castShadow = true;
    upperMesh.receiveShadow = true;

    // 3. Dark recessed foot opening inside ankle collar (makes shoe genuinely hollow!)
    const cavity = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.4, 2.2, 12), shoeInteriorMat);
    cavity.position.set(-6.4, 1.9 + cuffH, 0);
    cavity.scale.set(1.22, 1, 0.92);

    // 4. Side stripe accent + heel counter tab
    const accentParts = [
      { geo: new THREE.BoxGeometry(8.5, 1.35, 0.45), pos: [0.2, 4.3, 3.85], rot: [0, 0, -0.14] },
      { geo: new THREE.BoxGeometry(8.5, 1.35, 0.45), pos: [0.2, 4.3, -3.85], rot: [0, 0, -0.14] },
      { geo: new THREE.BoxGeometry(1.1, 2.0, 3.2), pos: [-10.7, 2.4 + cuffH * 0.72, 0] }
    ];
    const accentMesh = new THREE.Mesh(mergeStaticGeometries(accentParts), accentMat);

    // 5. Criss-cross shoelace bars across instep
    const laceParts = [];
    for (let li = 0; li < 4; li++) {
      const lx = 4.6 - li * 1.65;
      const ly = 5.45 + li * 0.58;
      laceParts.push({
        geo: new THREE.CylinderGeometry(0.24, 0.24, 4.1, 6),
        pos: [lx, ly, 0],
        rot: [Math.PI / 2, 0, 0.12 * (li % 2 === 0 ? 1 : -1)]
      });
    }
    const lacesMesh = new THREE.Mesh(mergeStaticGeometries(laceParts), laceMat);

    [sole, upperMesh, cavity, accentMesh, lacesMesh].forEach((m) => {
      m.userData.skipReflectorLayer = true;
      m.userData.skipMirror = true;
    });
    shoe.add(sole, upperMesh, cavity, accentMesh, lacesMesh);
    shoe.scale.z = mirrorSide; // Mirror left vs right foot naturally!
    return shoe;
  }

  const sneakerPairGroups = [];
  sneakerSpecs.forEach((spec, idx) => {
    const pairGroup = new THREE.Group();
    const baseZ = 212 + idx * 21.5;
    const baseYaw = idx % 2 === 0 ? 0.05 : -0.06;
    pairGroup.position.set(-25, 12.0, baseZ + 4.4);
    pairGroup.rotation.y = baseYaw;

    const shoeL = buildSingleSneaker(spec, 1);
    shoeL.position.set(0, 0, -4.5);
    const shoeR = buildSingleSneaker(spec, -1);
    shoeR.position.set(idx % 2 === 0 ? 1.2 : -0.8, 0, 4.5);
    shoeR.rotation.y = idx % 2 === 0 ? -0.06 : 0.05;

    pairGroup.add(shoeL, shoeR);
    pairGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.interactable = 'closet_shoes';
        c.userData.shoePairIdx = idx;
      }
    });
    closetProps.add(pairGroup);
    sneakerPairGroups.push({ group: pairGroup, baseX: -25, baseYaw });
  });

  function setShoeNudge(idx, t = 0) {
    const rec = sneakerPairGroups[idx];
    if (!rec) return;
    const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
    rec.group.position.x = rec.baseX + env * 7.5;
    rec.group.position.y = 12.0 + Math.abs(Math.sin(t * Math.PI * 2)) * 1.4 * env;
    rec.group.rotation.y = rec.baseYaw + env * 0.14;
  }

  // Top loft detailed travel duffel bag + stacked kraft box (Y = 208.5)
  const duffelMat = new THREE.MeshPhysicalMaterial({
    color: '#171920',
    normalMap: fabricNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.78,
    sheen: 0.3
  });
  const duffelStrapMat = new THREE.MeshStandardMaterial({ color: '#0b0c10', roughness: 0.62 });
  const topDuffel = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(8.8, 8.8, 76, 16), pos: [-28, 216.2, 248], rot: [Math.PI / 2, 0, 0], scale: [1.4, 1, 0.72] },
      { geo: new THREE.BoxGeometry(18, 8.5, 34), pos: [-16.2, 214.5, 248] }
    ]),
    duffelMat
  );
  topDuffel.castShadow = true;
  const topDuffelStraps = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.TorusGeometry(9.1, 0.85, 6, 20), pos: [-28, 216.2, 232], scale: [1.38, 0.72, 1] },
      { geo: new THREE.TorusGeometry(9.1, 0.85, 6, 20), pos: [-28, 216.2, 264], scale: [1.38, 0.72, 1] }
    ]),
    duffelStrapMat
  );
  topDuffelStraps.userData.skipReflectorLayer = true;
  const topKraftMat = new THREE.MeshStandardMaterial({ color: '#c4a47c', roughness: 0.86 });
  const topLoftBox = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(30, 17, 42), pos: [-28, 217.0, 316] },
      { geo: new THREE.BoxGeometry(31.4, 2.8, 43.4), pos: [-28, 224.8, 316] }
    ]),
    topKraftMat
  );
  topLoftBox.castShadow = true;
  topLoftBox.receiveShadow = true;
  closetProps.add(topDuffel, topDuffelStraps, topLoftBox);

  // ---------------------------------------------------------------------------
  // 6C. BUILT-IN NATURAL OAK SLIDING CLOSET DOORS & TOP MALETERO FLAP
  // Matches real closet carpentry: floor-to-ceiling light natural oak melamine
  // outer frame, top upward-hinged maletero panel with brushed stainless bar pull,
  // horizontal-grain upper fascia, dark anodized aluminum tracks, and dual
  // overlapping sliding leaves (North/Right front track, South/Left rear track)
  // with vertical black recessed oval finger-pull handles.
  // ---------------------------------------------------------------------------
  const closetDoorsGroup = new THREE.Group();
  closetDoorsGroup.name = 'built_in_closet_doors';
  shellGroup.add(closetDoorsGroup);

  const closetOakMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: closetOakPBR.map,
    normalMap: closetOakPBR.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: closetOakPBR.roughnessMap,
    aoMap: closetOakPBR.aoMap || null,
    aoMapIntensity: closetOakPBR.aoMap ? 0.48 : 0.0,
    roughness: closetOakPBR.aoMap ? 1.0 : 0.56,
    metalness: 0.02,
    clearcoat: 0.08,
    clearcoatRoughness: 0.58,
    envMapIntensity: 0.40
  });
  closetOakMat.userData.dynamicMaterial = true;

  const closetTrackDarkMat = new THREE.MeshStandardMaterial({
    color: '#1b1d21',
    roughness: 0.34,
    metalness: 0.72
  });
  closetTrackDarkMat.userData.dynamicMaterial = true;

  const closetShadowRevealMat = new THREE.MeshStandardMaterial({
    color: '#111216',
    roughness: 0.88,
    metalness: 0.08
  });
  closetShadowRevealMat.userData.dynamicMaterial = true;

  const closetHandleBezelMat = new THREE.MeshPhysicalMaterial({
    color: '#14161a',
    roughness: 0.24,
    metalness: 0.42,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24
  });
  closetHandleBezelMat.userData.dynamicMaterial = true;

  const closetHandleRimMat = new THREE.MeshStandardMaterial({
    color: '#8e96a3',
    roughness: 0.26,
    metalness: 0.86
  });
  closetHandleRimMat.userData.dynamicMaterial = true;

  const closetHandlePocketMat = new THREE.MeshStandardMaterial({
    color: '#08090c',
    roughness: 0.94,
    metalness: 0.05
  });
  closetHandlePocketMat.userData.dynamicMaterial = true;

  const closetMaleteroBarMat = new THREE.MeshStandardMaterial({
    color: '#d8dde4',
    roughness: 0.22,
    metalness: 0.92
  });
  closetMaleteroBarMat.userData.dynamicMaterial = true;

  // BoxGeometry helper with true-cm UV scaling so vertical/horizontal wood grain matches 1:1 across all panels
  function makeOakBoxGeo(dx, dy, dz, { horizontalGrain = false, uvOffX = 0, uvOffY = 0 } = {}) {
    const geo = new THREE.BoxGeometry(dx, dy, dz);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const tileU = 54.0; // cm per tile across grain
    const tileV = 84.0; // cm per tile along grain
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const ax = Math.abs(norm.getX(i));
      const ay = Math.abs(norm.getY(i));
      let u;
      let v;
      if (ax > 0.5) {
        // Front (+X) & back (-X) faces: Z is horizontal, Y is vertical
        if (horizontalGrain) {
          u = (py + dy * 0.5) / tileU + uvOffX;
          v = (pz + dz * 0.5) / tileV + uvOffY;
        } else {
          u = (pz + dz * 0.5) / tileU + uvOffX;
          v = (py + dy * 0.5) / tileV + uvOffY;
        }
      } else if (ay > 0.5) {
        // Top & bottom edges
        u = (px + dx * 0.5) / tileU + uvOffX;
        v = (pz + dz * 0.5) / tileV + uvOffY;
      } else {
        // Vertical side edges (North/South jamb returns)
        u = (px + dx * 0.5) / tileU + uvOffX;
        v = (py + dy * 0.5) / tileV + uvOffY;
      }
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
    return geo;
  }

  // Stadium / vertical pill shape for the recessed oval sliding door handles
  function makePillShape(width, height) {
    const r = width * 0.5;
    const straightHalf = Math.max(0.01, height * 0.5 - r);
    const s = new THREE.Shape();
    s.absarc(0, straightHalf, r, 0, Math.PI, false);
    s.absarc(0, -straightHalf, r, Math.PI, Math.PI * 2, false);
    s.closePath();
    return s;
  }

  // Build reusable vertical recessed oval handle oriented for +X facing sliding doors
  function buildRecessedOvalHandle(localX, localY, localZ, interactId) {
    const hGroup = new THREE.Group();
    hGroup.position.set(localX, localY, localZ);

    const outerBezelGeo = new THREE.ExtrudeGeometry(makePillShape(3.8, 12.6), {
      depth: 0.14,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.10,
      bevelThickness: 0.05
    });
    outerBezelGeo.rotateY(Math.PI / 2);
    const outerBezel = new THREE.Mesh(outerBezelGeo, closetHandleBezelMat);

    // Subtle metallic inner ring outline around finger-pull opening
    const rimShape = makePillShape(2.75, 11.1);
    const rimHole = makePillShape(2.15, 10.4);
    rimShape.holes.push(rimHole);
    const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
      depth: 0.06,
      bevelEnabled: false
    });
    rimGeo.rotateY(Math.PI / 2);
    const innerRim = new THREE.Mesh(rimGeo, closetHandleRimMat);
    innerRim.position.x = 0.17;

    // Deep dark recessed finger-pull well
    const pocketGeo = new THREE.ExtrudeGeometry(makePillShape(2.2, 10.45), {
      depth: 0.06,
      bevelEnabled: false
    });
    pocketGeo.rotateY(Math.PI / 2);
    const pocket = new THREE.Mesh(pocketGeo, closetHandlePocketMat);
    pocket.position.x = 0.15;

    [outerBezel, innerRim, pocket].forEach((m) => {
      m.userData.skipReflectorLayer = true;
      m.userData.interactable = interactId;
    });
    hGroup.add(outerBezel, innerRim, pocket);
    return hGroup;
  }

  // Exact structural dimensions (cm) — clears interior slabs (-2.5), plinth bullnose (+1.5), desk (Z<=190.5) & piano (X>=5.5)
  const CD_FRAME_X_BACK = -2.4;
  const CD_FRAME_X_FRONT = 4.85;
  const CD_FRAME_D = CD_FRAME_X_FRONT - CD_FRAME_X_BACK; // 7.25 cm
  const CD_FRAME_X_MID = (CD_FRAME_X_BACK + CD_FRAME_X_FRONT) * 0.5;

  const CD_Z_NORTH_OUTER = 195.8; // Right edge in photo (desk side, covers travertine divider edge cleanly)
  const CD_Z_NORTH_MALETERO = 199.4;
  const CD_Z_NORTH_INNER = 202.0; // Clear opening start (North)
  const CD_Z_SOUTH_INNER = 345.5; // Clear opening end (South)
  const CD_Z_SOUTH_MALETERO = 348.5;
  const CD_Z_SOUTH_OUTER = 350.5; // Left edge in photo (flush against piano/TV wall)

  const CD_Y_FLOOR_TRACK_H = 0.75;
  const CD_Y_TRACK_BOT = 186.6;
  const CD_Y_FASCIA_BOT = 188.2;
  const CD_Y_FASCIA_TOP = 199.8;
  const CD_Y_MALETERO_BOT = 200.5;
  const CD_Y_MALETERO_TOP = 232.3;

  const CD_INNER_SPAN = CD_Z_SOUTH_INNER - CD_Z_NORTH_INNER; // 143.5 cm
  const CD_INNER_MID_Z = (CD_Z_NORTH_INNER + CD_Z_SOUTH_INNER) * 0.5; // 273.75 cm

  // 1. Fixed Oak Outer Frame Jambs & Horizontal-Grain Upper Fascia (Cenefa)
  const frameWoodParts = [
    // North (Right) outer full-height vertical casing (rises beside maletero all the way to ceiling!)
    {
      geo: makeOakBoxGeo(CD_FRAME_D, H, CD_Z_NORTH_MALETERO - CD_Z_NORTH_OUTER, { uvOffX: 0.12 }),
      pos: [CD_FRAME_X_MID, H * 0.5, (CD_Z_NORTH_OUTER + CD_Z_NORTH_MALETERO) * 0.5],
      disposeSource: true
    },
    // North (Right) lower inner jamb below maletero
    {
      geo: makeOakBoxGeo(CD_FRAME_D, CD_Y_FASCIA_TOP, CD_Z_NORTH_INNER - CD_Z_NORTH_MALETERO, { uvOffX: 0.24 }),
      pos: [CD_FRAME_X_MID, CD_Y_FASCIA_TOP * 0.5, (CD_Z_NORTH_MALETERO + CD_Z_NORTH_INNER) * 0.5],
      disposeSource: true
    },
    // South (Left) outer full-height vertical casing (flush against piano/TV wall)
    {
      geo: makeOakBoxGeo(CD_FRAME_D, H, CD_Z_SOUTH_OUTER - CD_Z_SOUTH_MALETERO, { uvOffX: 0.56 }),
      pos: [CD_FRAME_X_MID, H * 0.5, (CD_Z_SOUTH_MALETERO + CD_Z_SOUTH_OUTER) * 0.5],
      disposeSource: true
    },
    // South (Left) lower inner jamb below maletero
    {
      geo: makeOakBoxGeo(CD_FRAME_D, CD_Y_FASCIA_TOP, CD_Z_SOUTH_MALETERO - CD_Z_SOUTH_INNER, { uvOffX: 0.68 }),
      pos: [CD_FRAME_X_MID, CD_Y_FASCIA_TOP * 0.5, (CD_Z_SOUTH_INNER + CD_Z_SOUTH_MALETERO) * 0.5],
      disposeSource: true
    },
    // Narrow top ceiling seal strip above maletero door
    {
      geo: makeOakBoxGeo(CD_FRAME_D, H - CD_Y_MALETERO_TOP, CD_Z_SOUTH_MALETERO - CD_Z_NORTH_MALETERO, { horizontalGrain: true, uvOffX: 0.3 }),
      pos: [CD_FRAME_X_MID, (CD_Y_MALETERO_TOP + H) * 0.5, (CD_Z_NORTH_MALETERO + CD_Z_SOUTH_MALETERO) * 0.5],
      disposeSource: true
    },
    // Horizontal-grain rail cover fascia (cenefa) right below maletero & above sliding doors
    {
      geo: makeOakBoxGeo(2.05, CD_Y_FASCIA_TOP - CD_Y_FASCIA_BOT, CD_INNER_SPAN, { horizontalGrain: true, uvOffX: 0.15, uvOffY: 0.22 }),
      pos: [CD_FRAME_X_FRONT - 1.025, (CD_Y_FASCIA_BOT + CD_Y_FASCIA_TOP) * 0.5, CD_INNER_MID_Z],
      disposeSource: true
    },
    // Structural wood header behind upper track housing so looking up inside closet looks finished
    {
      geo: makeOakBoxGeo(5.2, 2.2, CD_INNER_SPAN, { horizontalGrain: true, uvOffX: 0.4 }),
      pos: [CD_FRAME_X_BACK + 2.6, CD_Y_FASCIA_TOP - 1.1, CD_INNER_MID_Z],
      disposeSource: true
    }
  ];
  const closetFrameMesh = new THREE.Mesh(mergeStaticGeometries(frameWoodParts), closetOakMat);
  closetFrameMesh.castShadow = true;
  closetFrameMesh.receiveShadow = true;
  closetDoorsGroup.add(closetFrameMesh);

  // Dark anodized aluminum upper & lower dual-channel sliding tracks + maletero shadow reveal
  const closetTracksMesh = new THREE.Mesh(
    mergeStaticGeometries([
      // Upper front dark aluminum track rail visible right beneath the horizontal fascia
      { geo: new THREE.BoxGeometry(3.35, 1.65, CD_INNER_SPAN), pos: [3.08, (CD_Y_TRACK_BOT + CD_Y_FASCIA_BOT) * 0.5, CD_INNER_MID_Z] },
      // Center track guide fin dividing front & rear sliding channels
      { geo: new THREE.BoxGeometry(0.22, 2.2, CD_INNER_SPAN), pos: [3.08, CD_Y_TRACK_BOT - 0.1, CD_INNER_MID_Z] },
      // Bottom slim floor guide rail + dual runner ribs
      { geo: new THREE.BoxGeometry(3.3, CD_Y_FLOOR_TRACK_H, CD_INNER_SPAN), pos: [3.05, CD_Y_FLOOR_TRACK_H * 0.5, CD_INNER_MID_Z] },
      { geo: new THREE.BoxGeometry(0.28, 0.35, CD_INNER_SPAN), pos: [2.25, CD_Y_FLOOR_TRACK_H + 0.15, CD_INNER_MID_Z] },
      { geo: new THREE.BoxGeometry(0.28, 0.35, CD_INNER_SPAN), pos: [3.90, CD_Y_FLOOR_TRACK_H + 0.15, CD_INNER_MID_Z] }
    ]),
    closetTrackDarkMat
  );
  closetTracksMesh.castShadow = true;
  closetTracksMesh.receiveShadow = true;
  closetDoorsGroup.add(closetTracksMesh);

  const closetShadowRevealMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.72, CD_Z_SOUTH_MALETERO - CD_Z_NORTH_MALETERO),
    closetShadowRevealMat
  );
  closetShadowRevealMesh.position.set(3.2, (CD_Y_FASCIA_TOP + CD_Y_MALETERO_BOT) * 0.5, (CD_Z_NORTH_MALETERO + CD_Z_SOUTH_MALETERO) * 0.5);
  closetShadowRevealMesh.userData.skipReflectorLayer = true;
  closetDoorsGroup.add(closetShadowRevealMesh);

  // 2. Top Hinged Maletero Flap Door (lifts upward via top hinges + centered brushed stainless bar handle!)
  const maleteroW = (CD_Z_SOUTH_MALETERO - CD_Z_NORTH_MALETERO) - 0.4; // 148.7 cm (crisp 2mm side reveals)
  const maleteroH = CD_Y_MALETERO_TOP - CD_Y_MALETERO_BOT; // 31.8 cm
  const maleteroT = 1.8;
  const maleteroMidZ = (CD_Z_NORTH_MALETERO + CD_Z_SOUTH_MALETERO) * 0.5;

  const closetTopPivot = new THREE.Group();
  closetTopPivot.position.set(CD_FRAME_X_FRONT, CD_Y_MALETERO_TOP, maleteroMidZ);
  closetDoorsGroup.add(closetTopPivot);

  const maleteroPanel = new THREE.Mesh(
    makeOakBoxGeo(maleteroT, maleteroH, maleteroW, { uvOffX: 0.34, uvOffY: 0.12 }),
    closetOakMat
  );
  maleteroPanel.position.set(-maleteroT * 0.5, -maleteroH * 0.5, 0);
  maleteroPanel.castShadow = true;
  maleteroPanel.receiveShadow = true;
  maleteroPanel.userData.interactable = 'closet_door_top';

  // Centered horizontal brushed-stainless tubular bar handle near bottom edge of maletero door
  const maleteroHandleY = -maleteroH + 3.6;
  const maleteroHandle = new THREE.Mesh(
    mergeStaticGeometries([
      // Horizontal stainless grip bar
      { geo: new THREE.BoxGeometry(1.05, 0.95, 16.8), pos: [2.55, maleteroHandleY, 0] },
      // Two sleek standoffs & escutcheon pads
      { geo: new THREE.CylinderGeometry(0.42, 0.46, 2.2, 12), pos: [1.1, maleteroHandleY, -6.2], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(0.42, 0.46, 2.2, 12), pos: [1.1, maleteroHandleY, 6.2], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(0.68, 0.68, 0.25, 12), pos: [0.12, maleteroHandleY, -6.2], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(0.68, 0.68, 0.25, 12), pos: [0.12, maleteroHandleY, 6.2], rot: [0, 0, Math.PI / 2] }
    ]),
    closetMaleteroBarMat
  );
  maleteroHandle.castShadow = true;
  maleteroHandle.userData.skipReflectorLayer = true;
  maleteroHandle.userData.interactable = 'closet_door_top';
  closetTopPivot.add(maleteroPanel, maleteroHandle);

  // 3. Dual Overlapping Sliding Doors (Right/North on FRONT track, Left/South on REAR track)
  const CD_LEAF_OVERLAP = 3.6;
  const CD_LEAF_W = CD_INNER_SPAN * 0.5 + CD_LEAF_OVERLAP * 0.5; // 73.55 cm each
  const CD_LEAF_H = (CD_Y_TRACK_BOT + 0.85) - CD_Y_FLOOR_TRACK_H; // 186.7 cm (tucked cleanly into top track)
  const CD_LEAF_T = 1.4;
  const CD_LEAF_Y = CD_Y_FLOOR_TRACK_H + CD_LEAF_H * 0.5;
  const CD_SLIDE_TRAVEL = CD_INNER_SPAN - CD_LEAF_W - 0.5; // 69.45 cm smooth travel

  // RIGHT sliding door (North / desk side — FRONT track, closer to room)
  const CD_RIGHT_CLOSED_Z = CD_Z_NORTH_INNER + CD_LEAF_W * 0.5; // 238.775
  const closetRightDoorGroup = new THREE.Group();
  closetRightDoorGroup.position.set(3.90, 0, CD_RIGHT_CLOSED_Z);
  closetDoorsGroup.add(closetRightDoorGroup);

  const closetRightLeafMesh = new THREE.Mesh(
    makeOakBoxGeo(CD_LEAF_T, CD_LEAF_H, CD_LEAF_W, { uvOffX: 0.08, uvOffY: 0.05 }),
    closetOakMat
  );
  closetRightLeafMesh.position.set(0, CD_LEAF_Y, 0);
  closetRightLeafMesh.castShadow = true;
  closetRightLeafMesh.receiveShadow = true;
  closetRightLeafMesh.userData.interactable = 'closet_door_right';

  // Vertical recessed black oval finger-pull near North/Right outer edge (~92 cm height)
  const closetRightHandle = buildRecessedOvalHandle(
    CD_LEAF_T * 0.5,
    92.0,
    -CD_LEAF_W * 0.5 + 6.8,
    'closet_door_right'
  );
  closetRightDoorGroup.add(closetRightLeafMesh, closetRightHandle);

  // LEFT sliding door (South / piano side — REAR track, recessed 1.65 cm behind right door!)
  const CD_LEFT_CLOSED_Z = CD_Z_SOUTH_INNER - CD_LEAF_W * 0.5; // 308.725
  const closetLeftDoorGroup = new THREE.Group();
  closetLeftDoorGroup.position.set(2.25, 0, CD_LEFT_CLOSED_Z);
  closetDoorsGroup.add(closetLeftDoorGroup);

  const closetLeftLeafMesh = new THREE.Mesh(
    makeOakBoxGeo(CD_LEAF_T, CD_LEAF_H, CD_LEAF_W, { uvOffX: 0.52, uvOffY: 0.31 }),
    closetOakMat
  );
  closetLeftLeafMesh.position.set(0, CD_LEAF_Y, 0);
  closetLeftLeafMesh.castShadow = true;
  closetLeftLeafMesh.receiveShadow = true;
  closetLeftLeafMesh.userData.interactable = 'closet_door_left';

  // Vertical recessed black oval finger-pull near South/Left outer edge (just above red keyboard!)
  const closetLeftHandle = buildRecessedOvalHandle(
    CD_LEAF_T * 0.5,
    92.0,
    CD_LEAF_W * 0.5 - 6.8,
    'closet_door_left'
  );
  closetLeftDoorGroup.add(closetLeftLeafMesh, closetLeftHandle);

  // Mark every mesh under closetDoorsGroup so cutaway respects surfaceState.closetDoors.visible
  closetDoorsGroup.traverse((n) => {
    if (n.isMesh) n.userData.isBuiltInClosetDoor = true;
  });

  // Unified cutaway segment for the entire built-in closet (walls, shelves, LEDs, doors & all detailed contents)
  const closetSegMeshes = [
    ...closetBackRes.meshes,
    ...closetDividerFaceRes.meshes,
    ...closetDividerBackRes.meshes,
    ...closetSlabs,
    bullnosesMesh,
    closetLedMesh
  ];
  const closetSegMats = [
    ...closetBackRes.mats,
    ...closetDividerFaceRes.mats,
    ...closetDividerBackRes.mats,
    ...closetSlabs.map(() => matCeramic),
    closetDividerMat,
    closetLedMat
  ];
  closetProps.traverse((n) => {
    if (n.isMesh) {
      closetSegMeshes.push(n);
      closetSegMats.push(Array.isArray(n.material) ? n.material[0] : n.material);
    }
  });
  closetDoorsGroup.traverse((n) => {
    if (n.isMesh) {
      closetSegMeshes.push(n);
      closetSegMats.push(Array.isArray(n.material) ? n.material[0] : n.material);
    }
  });
  closetSegMats.forEach((m) => {
    if (m && m.userData) m.userData.dynamicMaterial = true;
  });

  const closetSeg = {
    meshes: closetSegMeshes,
    mats: closetSegMats,
    mid: new THREE.Vector3(-26.5, H / 2, 275),
    normal: new THREE.Vector3(1, 0, 0),
    isCeiling: false,
    isCloset: true
  };
  cutawaySegments.push(closetSeg);

  // Tag major structural surfaces onto Layer 1 for fast floorReflector silhouette pass
  tagReflectorLayerRecursive(shellGroup, (node) => !!node.userData?.skipReflectorLayer);

  // ---------------------------------------------------------------------------
  // 7. SMART WALL CUTAWAY & QUALITY STATE
  // ---------------------------------------------------------------------------
  let cutawayMode = 'auto';
  let photoMode = true;
  let isClosetHidden = false;
  const toCam = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const seenMats = new Set();

  function updateSmartCutaway(immediate = false) {
    seenMats.clear();
    let anyChanging = false;
    camera.getWorldDirection(camDir);
    const isPlanOverhead = cutawayMode === 'auto' && camDir.y < -0.82;
    floorReflector.visible = photoMode && !isPlanOverhead;

    const snap = immediate || !photoMode;

    for (let i = 0; i < cutawaySegments.length; i++) {
      const seg = cutawaySegments[i];
      let targetOpacity = 1.0;

      if (cutawayMode === 'abierto') {
        if (seg.isCeiling) {
          targetOpacity = 0.0;
        } else if (seg.isCloset) {
          if (camera.position.x < 40) targetOpacity = 0.0;
        } else {
          toCam.subVectors(camera.position, seg.mid);
          if (toCam.dot(seg.normal) < 40) targetOpacity = 0.0;
        }
      } else if (cutawayMode === 'auto') {
        if (seg.isCeiling) {
          targetOpacity = (camera.position.y > H + 8 || isPlanOverhead) ? 0.0 : 1.0;
        } else if (!isPlanOverhead) {
          if (seg.isCloset) {
            if (camera.position.x < 12 && (camera.position.x < 0 || camDir.x > 0.15)) {
              targetOpacity = 0.0;
            }
          } else {
            toCam.subVectors(camera.position, seg.mid);
            if (toCam.dot(seg.normal) < -6) targetOpacity = 0.0;
          }
        }
      }

      if (seg.isCloset) {
        isClosetHidden = targetOpacity < 0.5;
      }

      for (let m = 0; m < seg.mats.length; m++) {
        const mat = seg.mats[m];
        const mesh = seg.meshes[m];
        const haloOwner = mesh ? ledFixtures.find((lf) => lf.halo === mesh) : null;
        const isClosetLed = mesh === closetLedMesh;
        const isBuiltInDoor = !!(mesh && mesh.userData && mesh.userData.isBuiltInClosetDoor);
        const goalOp = haloOwner
          ? (haloOwner.enabled && photoMode ? targetOpacity * 0.24 : 0.0)
          : (isClosetLed
            ? (surfaceState.closetLed.enabled ? targetOpacity : 0.0)
            : (isBuiltInDoor
              ? (surfaceState.closetDoors.visible ? targetOpacity : 0.0)
              : targetOpacity));

        if (!seenMats.has(mat)) {
          seenMats.add(mat);
          const prevOp = mat.opacity;
          const diff = Math.abs(goalOp - prevOp);
          if (snap || diff < 0.015) {
            mat.opacity = goalOp;
          } else {
            mat.opacity = prevOp + (goalOp - prevOp) * 0.65;
            anyChanging = true;
          }
          if (!haloOwner && typeof mat.transparent === 'boolean' && !mat.isShaderMaterial) {
            const wantTrans = photoMode && mat.opacity < 0.995;
            if (mat.transparent !== wantTrans) {
              mat.transparent = wantTrans;
              mat.needsUpdate = true;
            }
          }
          mat.depthWrite = haloOwner ? false : (snap ? true : mat.opacity > 0.45);
        }

        if (mesh) {
          if (haloOwner) {
            mesh.visible = photoMode && haloOwner.enabled && mat.opacity > 0.02;
          } else if (isClosetLed) {
            mesh.visible = surfaceState.closetLed.enabled && (snap ? goalOp > 0.5 : mat.opacity > 0.03);
          } else if (isBuiltInDoor) {
            mesh.visible = surfaceState.closetDoors.visible && (snap ? goalOp > 0.5 : mat.opacity > 0.03);
          } else {
            mesh.visible = snap ? goalOp > 0.5 : mat.opacity > 0.03;
          }
        }
      }
    }
    return anyChanging;
  }

  // ---------------------------------------------------------------------------
  // 8. FASE 1 SURFACE CUSTOMIZATION, DOOR PIVOT & CLOSET STUDIO API
  // ---------------------------------------------------------------------------
  const FLOOR_PRESET_SPECS = {
    porcelain:   { clearcoat: 0.34, clearcoatRoughness: 0.32, roughness: 0.85, normalScale: 0.45, envMapIntensity: 0.48, reflectStrength: 1.0 },
    spc_oak:     { clearcoat: 0.12, clearcoatRoughness: 0.54, roughness: 0.88, normalScale: 0.38, envMapIntensity: 0.32, reflectStrength: 0.35 },
    spc_walnut:  { clearcoat: 0.18, clearcoatRoughness: 0.44, roughness: 0.82, normalScale: 0.40, envMapIntensity: 0.38, reflectStrength: 0.45 },
    herringbone: { clearcoat: 0.16, clearcoatRoughness: 0.48, roughness: 0.84, normalScale: 0.44, envMapIntensity: 0.36, reflectStrength: 0.40 },
    microcement: { clearcoat: 0.08, clearcoatRoughness: 0.62, roughness: 0.90, normalScale: 0.26, envMapIntensity: 0.28, reflectStrength: 0.22 }
  };

  function applyWallSurfaceMaterial(surfaceId) {
    const entry = surfaceRegistry[surfaceId];
    const cfg = surfaceState.walls[surfaceId];
    if (!entry || !cfg) return;

    const style = cfg.style || 'solid';
    if (style === 'solid') {
      const basePlaster = entry.subtlePatches ? plasterPatched : plasterClean;
      const nScale = photoMode ? (entry.isCeiling ? 0.18 : 0.28) : 0.0;
      entry.mats.forEach((m) => {
        m.map = basePlaster.map;
        m.normalMap = basePlaster.normalMap;
        m.normalScale.set(nScale, nScale);
        m.color.set(cfg.color || (entry.isCeiling ? '#f2f4f7' : '#ffffff'));
        m.needsUpdate = true;
      });
    } else {
      const pbr = makeCreativeWallPBR({
        style,
        color: cfg.color,
        accentColor: cfg.accentColor,
        splitHeightPct: cfg.splitHeightPct,
        archWidthPct: cfg.archWidthPct,
        archHeightPct: cfg.archHeightPct,
        subtlePatches: entry.subtlePatches
      });
      const baseN = style === 'limewash' ? 0.34 : (entry.isCeiling ? 0.18 : 0.28);
      const nScale = photoMode ? baseN : 0.0;
      entry.mats.forEach((m) => {
        m.map = pbr.map;
        m.normalMap = pbr.normalMap;
        m.normalScale.set(nScale, nScale);
        m.color.set('#ffffff');
        m.needsUpdate = true;
      });
    }
    floorReflDirty = true;
  }

  function setSurfaceFinish(surfaceId, patch = {}) {
    if (surfaceId === 'floor') {
      if (patch.style || patch.floorStyle) {
        setFloorStyle(patch.style || patch.floorStyle);
      }
      return;
    }
    if (surfaceId === 'closet_interior') {
      setClosetStyle(patch.style || surfaceState.closetStyle, patch.color || surfaceState.closetColor);
      return;
    }
    if (surfaceId === 'door_panel') {
      if (patch.color) setDoorColor(patch.color);
      return;
    }
    if (!surfaceState.walls[surfaceId]) return;
    Object.assign(surfaceState.walls[surfaceId], patch);
    applyWallSurfaceMaterial(surfaceId);
  }

  function setWallTint(hex) {
    Object.keys(surfaceState.walls).forEach((id) => {
      if (id === 'ceiling') return;
      surfaceState.walls[id].style = 'solid';
      surfaceState.walls[id].color = hex;
      applyWallSurfaceMaterial(id);
    });
    floorReflDirty = true;
  }

  function applyFloorQuality() {
    const spec = FLOOR_PRESET_SPECS[surfaceState.floorStyle] || FLOOR_PRESET_SPECS.porcelain;
    matFloor.clearcoat = photoMode ? spec.clearcoat : 0.0;
    matFloor.clearcoatRoughness = spec.clearcoatRoughness;
    matFloor.roughness = spec.roughness;
    matFloor.envMapIntensity = spec.envMapIntensity;
    const ns = photoMode ? spec.normalScale : 0.0;
    matFloor.normalScale.set(ns, ns);
    if (floorReflector.material?.uniforms?.uReflectStrength) {
      floorReflector.material.uniforms.uReflectStrength.value = spec.reflectStrength;
    }
  }

  function setFloorStyle(styleKey = 'porcelain') {
    const validKey = FLOOR_PRESET_SPECS[styleKey] ? styleKey : 'porcelain';
    surfaceState.floorStyle = validKey;
    const pbr = makeAlternativeFloorPBR(validKey);
    matFloor.map = pbr.map;
    matFloor.normalMap = pbr.normalMap;
    matFloor.roughnessMap = pbr.roughnessMap || null;
    matFloor.aoMap = pbr.aoMap || null;
    matFloor.aoMapIntensity = pbr.aoMap ? 0.55 : 0.0;
    matFloor.color.set('#ffffff');
    applyFloorQuality();
    if (pbr.aoMap) matFloor.roughness = 1.0;
    matFloor.needsUpdate = true;
    floorReflDirty = true;
  }

  function applyClosetQuality() {
    const style = surfaceState.closetStyle;
    const isTrav = style === 'travertine';
    const isWood = style === 'wood';
    const isWhitewash = style === 'whitewash';
    const cc = photoMode ? (isTrav ? 0.28 : (isWood ? 0.14 : (isWhitewash ? 0.12 : 0.08))) : 0.0;
    const ns = photoMode ? (isTrav ? 0.62 : (isWood ? 0.34 : (isWhitewash ? 0.26 : 0.24))) : 0.0;

    matCeramic.clearcoat = cc;
    matCeramic.normalScale.set(ns, ns);
    closetDividerMat.clearcoat = cc;
    closetDividerMat.normalScale.set(ns, ns);
    closetBackMat.clearcoat = cc;
    closetBackMat.normalScale.set(ns, ns);
  }

  function setClosetStyle(styleKey = 'travertine', color) {
    const valid = ['travertine', 'microcement', 'wood', 'whitewash'].includes(styleKey) ? styleKey : 'travertine';
    const nextColor = color || surfaceState.closetColor || (valid === 'wood' ? '#c49a6c' : (valid === 'whitewash' ? '#f4f3ef' : '#dfd1bc'));
    surfaceState.closetStyle = valid;
    surfaceState.closetColor = nextColor;

    if (valid === 'travertine') {
      const pbr = makeClosetInteriorPBR('travertine');
      [matCeramic, closetDividerMat, closetBackMat].forEach((m) => {
        m.map = pbr.map;
        m.normalMap = pbr.normalMap;
        m.roughnessMap = pbr.roughnessMap;
        m.aoMap = pbr.aoMap || null;
        m.aoMapIntensity = pbr.aoMap ? 0.65 : 0.0;
        m.roughness = pbr.aoMap ? 1.0 : 0.85;
        m.clearcoatRoughness = 0.28;
        m.color.set('#ffffff');
        m.needsUpdate = true;
      });
    } else if (valid === 'wood') {
      const slabPbr = makeClosetInteriorPBR('wood', nextColor);
      const wallPbr = makeWoodGrainPBR(nextColor, 0.14, 2, 2);
      matCeramic.map = slabPbr.map;
      matCeramic.normalMap = slabPbr.normalMap;
      matCeramic.roughnessMap = null;
      matCeramic.aoMap = null;
      matCeramic.roughness = 0.62;
      matCeramic.clearcoatRoughness = 0.44;
      matCeramic.color.set('#ffffff');
      matCeramic.needsUpdate = true;

      [closetDividerMat, closetBackMat].forEach((m) => {
        m.map = wallPbr.map;
        m.normalMap = wallPbr.normalMap;
        m.roughnessMap = null;
        m.aoMap = null;
        m.roughness = 0.62;
        m.clearcoatRoughness = 0.44;
        m.color.set('#ffffff');
        m.needsUpdate = true;
      });
    } else {
      const pbr = makeClosetInteriorPBR(valid, nextColor);
      const rough = valid === 'whitewash' ? 0.72 : 0.88;
      const ccRough = valid === 'whitewash' ? 0.42 : 0.58;
      [matCeramic, closetDividerMat, closetBackMat].forEach((m) => {
        m.map = pbr.map;
        m.normalMap = pbr.normalMap;
        m.roughnessMap = pbr.roughnessMap || null;
        m.aoMap = pbr.aoMap || null;
        m.roughness = rough;
        m.clearcoatRoughness = ccRough;
        m.color.set('#ffffff');
        m.needsUpdate = true;
      });
    }

    applyClosetQuality();
    floorReflDirty = true;
  }

  function setClosetLed(enabled, color) {
    surfaceState.closetLed.enabled = !!enabled;
    if (color) surfaceState.closetLed.color = color;
    const isOn = surfaceState.closetLed.enabled;
    const hex = surfaceState.closetLed.color;

    closetLedMesh.visible = isOn && !isClosetHidden;
    closetLedMat.emissive.set(hex);
    closetLedMat.emissiveIntensity = isOn ? 2.8 : 0.0;
    closetLedMat.color.set(isOn ? '#fffaf0' : '#3a3f4a');

    for (let i = 0; i < closetExtraLights.length; i++) {
      closetExtraLights[i].enabled = isOn;
      closetExtraLights[i].color = hex;
    }
    floorReflDirty = true;
  }

  function getClosetExtraLights() {
    return closetExtraLights;
  }

  function setClosetDoorLeft(t = 0) {
    const clamped = THREE.MathUtils.clamp(Number(t) || 0, 0, 1);
    surfaceState.closetDoors.left = clamped;
    // Left (South / piano-side, rear track) slides North (-Z) to reveal South half of closet
    closetLeftDoorGroup.position.z = CD_LEFT_CLOSED_Z - clamped * CD_SLIDE_TRAVEL;
    floorReflDirty = true;
  }

  function setClosetDoorRight(t = 0) {
    const clamped = THREE.MathUtils.clamp(Number(t) || 0, 0, 1);
    surfaceState.closetDoors.right = clamped;
    // Right (North / desk-side, front track) slides South (+Z) to reveal North half of closet
    closetRightDoorGroup.position.z = CD_RIGHT_CLOSED_Z + clamped * CD_SLIDE_TRAVEL;
    floorReflDirty = true;
  }

  function setClosetDoorTop(t = 0) {
    const clamped = THREE.MathUtils.clamp(Number(t) || 0, 0, 1);
    surfaceState.closetDoors.top = clamped;
    // Top hinged maletero flap lifts cleanly upward & outward (+X, +Y) around +Z axis
    closetTopPivot.rotation.z = clamped * 1.24;
    floorReflDirty = true;
  }

  function setClosetDoorsOpen(val = 0) {
    if (val && typeof val === 'object') {
      if (val.left !== undefined) setClosetDoorLeft(val.left);
      if (val.right !== undefined) setClosetDoorRight(val.right);
      if (val.top !== undefined) setClosetDoorTop(val.top);
    } else {
      const clamped = THREE.MathUtils.clamp(Number(val) || 0, 0, 1);
      setClosetDoorRight(clamped);
      if (clamped <= 0.01) {
        setClosetDoorLeft(0);
        setClosetDoorTop(0);
      }
    }
  }

  function setBuiltInClosetDoorsVisible(visible = true) {
    const next = !!visible;
    if (surfaceState.closetDoors.visible === next) return;
    surfaceState.closetDoors.visible = next;
    closetDoorsGroup.visible = next;
    closetDoorsGroup.traverse((n) => {
      if (n.isMesh) n.visible = next && !isClosetHidden;
    });
    floorReflDirty = true;
  }

  function setDoorOpen(t = 0) {
    const clamped = THREE.MathUtils.clamp(Number(t) || 0, 0, 1);
    surfaceState.doorOpen = clamped;
    const maxOpenRad = (88 * Math.PI) / 180;
    doorPivot.rotation.y = -clamped * maxOpenRad;
    floorReflDirty = true;
  }

  function setDoorColor(hex = '#1b1d22') {
    const nextHex = hex || '#1b1d22';
    surfaceState.doorColor = nextHex;
    if (nextHex.toLowerCase() === '#1b1d22') {
      doorMat.map = doorPBR.map;
      doorMat.color.set('#ffffff');
    } else {
      doorMat.map = null;
      doorMat.color.set(nextHex);
    }
    doorMat.normalMap = doorPBR.normalMap;
    doorMat.needsUpdate = true;
    floorReflDirty = true;
  }

  function getSurfaceState() {
    const wallsCopy = {};
    Object.keys(surfaceState.walls).forEach((id) => {
      wallsCopy[id] = { ...surfaceState.walls[id] };
    });
    return {
      walls: wallsCopy,
      floorStyle: surfaceState.floorStyle,
      closetStyle: surfaceState.closetStyle,
      closetColor: surfaceState.closetColor,
      closetLed: { ...surfaceState.closetLed },
      closetDoors: { ...surfaceState.closetDoors },
      doorColor: surfaceState.doorColor,
      doorOpen: surfaceState.doorOpen
    };
  }

  function restoreSurfaceState(state) {
    if (!state || typeof state !== 'object') return;
    if (state.walls && typeof state.walls === 'object') {
      Object.keys(surfaceState.walls).forEach((id) => {
        if (state.walls[id]) {
          setSurfaceFinish(id, state.walls[id]);
        }
      });
    }
    if (state.floorStyle) {
      setFloorStyle(state.floorStyle);
    }
    if (state.closetStyle || state.closetColor) {
      setClosetStyle(state.closetStyle || surfaceState.closetStyle, state.closetColor || surfaceState.closetColor);
    }
    if (state.closetLed && typeof state.closetLed === 'object') {
      setClosetLed(!!state.closetLed.enabled, state.closetLed.color || surfaceState.closetLed.color);
    }
    if (state.closetDoors && typeof state.closetDoors === 'object') {
      if (state.closetDoors.visible !== undefined) setBuiltInClosetDoorsVisible(!!state.closetDoors.visible);
      setClosetDoorsOpen({
        left: state.closetDoors.left ?? 0,
        right: state.closetDoors.right ?? 0,
        top: state.closetDoors.top ?? 0
      });
    }
    if (state.doorColor) {
      setDoorColor(state.doorColor);
    }
    if (typeof state.doorOpen === 'number') {
      setDoorOpen(state.doorOpen);
    }
  }

  function setRenderQualityMode(isPhoto) {
    photoMode = isPhoto;
    camera.getWorldDirection(camDir);
    floorReflector.visible = isPhoto && !(cutawayMode === 'auto' && camDir.y < -0.82);
    floorReflDirty = true;
    applyFloorQuality();
    applyClosetQuality();
    closetOakMat.clearcoat = isPhoto ? 0.08 : 0.0;
    closetOakMat.normalScale.set(isPhoto ? 0.45 : 0.0, isPhoto ? 0.45 : 0.0);
    closetHandleBezelMat.clearcoat = isPhoto ? 0.42 : 0.0;
    doorMat.clearcoat = isPhoto ? 0.18 : 0.0;
    doorMat.normalScale.set(isPhoto ? 0.35 : 0.0, isPhoto ? 0.35 : 0.0);
    Object.keys(surfaceState.walls).forEach((id) => {
      const entry = surfaceRegistry[id];
      const cfg = surfaceState.walls[id];
      if (!entry || !cfg) return;
      const baseN = cfg.style === 'limewash' ? 0.34 : (entry.isCeiling ? 0.18 : 0.28);
      const ns = isPhoto ? baseN : 0.0;
      entry.mats.forEach((m) => m.normalScale.set(ns, ns));
    });
    ledFixtures.forEach((lf) => {
      lf.halo.visible = isPhoto && lf.enabled;
    });
  }

  function markFloorReflectorDirty() {
    floorReflDirty = true;
  }

  // Tag closet upper divider shelf edge for convenient closet LED toggle when walking up to closet
  closetSlabs[3].userData.interactable = 'closet_led';

  const archInteractables = [
    switchPlate,
    switchWell,
    switchRocker,
    switchLocator,
    switchHitbox,
    doorPanel,
    groovesMesh,
    brassHardware,
    acBodyMesh,
    acFrontPanel,
    acSlot,
    acFlap,
    acDisplayMesh,
    mirrorGlass,
    lanyardPivot,
    hwArtPivot,
    closetLeftDoorGroup,
    closetRightDoorGroup,
    closetTopPivot,
    closetProps,
    closetSlabs[3],
    ...liminalHouse.interactables
  ];

  return {
    shellGroup,
    hallwayGroup,
    house: liminalHouse,
    hallwayLight,
    lightSwitchGroup,
    doorPanel,
    doorPivot,
    closetDoorsGroup,
    acAssembly,
    archInteractables,
    floorReflector,
    mirrorGroup,
    mirrorGlass,
    mirrorNormal,
    mirrorCenter,
    mirrorPlane,
    mirrorOpacityProxy,
    ledFixtures,
    cutawaySegments,
    paintableMeshes,
    get cutawayMode() { return cutawayMode; },
    set cutawayMode(v) { cutawayMode = v; },
    get isClosetHidden() { return isClosetHidden; },
    get doorOpen() { return surfaceState.doorOpen; },
    get closetDoors() { return surfaceState.closetDoors; },
    get floorStyle() { return surfaceState.floorStyle; },
    updateSmartCutaway,
    setWallTint,
    setSurfaceFinish,
    setFloorStyle,
    setClosetStyle,
    setClosetLed,
    getClosetExtraLights,
    setClosetDoorLeft,
    setClosetDoorRight,
    setClosetDoorTop,
    setClosetDoorsOpen,
    setBuiltInClosetDoorsVisible,
    setDoorOpen,
    setDoorKnobTurn,
    setDoorColor,
    setLightSwitchVisual,
    setHallwayVisible,
    setHallwayBounce,
    setBedroomUnderDoorLeak,
    setAcVisual,
    setShirtSway,
    setBasketPull,
    setFoldedPat,
    setShoeNudge,
    setLanyardSwing,
    setHallwayArtTilt,
    getSurfaceState,
    restoreSurfaceState,
    setRenderQualityMode,
    markFloorReflectorDirty
  };
}

