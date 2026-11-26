import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { H, WALL_T, FULL_FLOOR_PTS, FRONT_WALL_YAW, CEILING_LEDS, DOOR_GEOM, LIGHT_SWITCH_GEOM, HALLWAY_GEOM } from './constants.js';
import {
  makePorcelainTilePBR,
  makePlasterWallPBR,
  makeTravertinePBR,
  makeWoodGrainPBR,
  makeDoorPBR,
  makeMabeFrontTexture,
  makeCeilingHaloTexture,
  makeCreativeWallPBR,
  makeAlternativeFloorPBR,
  makeClosetInteriorPBR,
  getFabricWeaveNormalMap
} from './textures.js';
import { tagReflectorLayerRecursive, mergeStaticGeometries } from './optimizer.js';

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
    doorColor: '#1b1d22',
    doorOpen: 0
  };

  // Floor materials (Physical for Photorealistic, Lambert compiled via optimizer for Lo-Fi)
  const matFloor = new THREE.MeshPhysicalMaterial({
    map: floorPBR.map,
    normalMap: floorPBR.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: floorPBR.roughnessMap,
    roughness: 0.85,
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
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: travertinePBR.roughnessMap,
    roughness: 0.85,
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
  // 4. MABE MINI-SPLIT AC + DUCTS + POWER OUTLETS (Right Wall, 25 cm clear of door)
  // ---------------------------------------------------------------------------
  const acAssembly = new THREE.Group();
  acAssembly.position.set(230.0, 210.0, 198.0);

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

  const highOutletMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.32 });
  const outletsMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(1.4, 8, 11), pos: [-0.7, 3.5, -54] },
      { geo: new THREE.BoxGeometry(1.4, 8.5, 11.5), pos: [-0.7, -167.0, 55] }
    ]),
    highOutletMat
  );
  const acCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.8, 3.5, -52.5),
    new THREE.Vector3(-2.2, -2.5, -47.0),
    new THREE.Vector3(-3.0, -9.2, -40.0)
  ]);
  const acPlugsCordMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(2.4, 3.2, 3.2), pos: [-1.6, 3.5, -52.5] },
      { geo: new THREE.BoxGeometry(2.5, 3.0, 3.0), pos: [-1.6, -167.0, 54] },
      { geo: new THREE.TubeGeometry(acCordCurve, 12, 0.55, 6, false) }
    ]),
    acSlotMat
  );

  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.0, 9.0, 40.0),
    new THREE.Vector3(-3.5, 13.5, 96.0),
    new THREE.Vector3(-3.0, 17.5, 152.0)
  ]);
  const pipeMesh = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 14, 2.5, 10, false), acBodyMat);

  outletsMesh.userData.skipReflectorLayer = true;
  outletsMesh.userData.skipMirror = true;
  acPlugsCordMesh.userData.skipReflectorLayer = true;
  acPlugsCordMesh.userData.skipMirror = true;
  acAssembly.add(outletsMesh, acPlugsCordMesh, pipeMesh);

  [acBodyMesh, acFrontPanel, acSlot, acFlap].forEach((m) => {
    m.userData.interactable = 'ac_mabe';
  });
  acDisplayMesh.userData.interactable = 'ac_temp';

  shellGroup.add(acAssembly);
  cutawaySegments[cutawaySegments.length - 1].meshes.push(
    acBodyMesh, acFrontPanel, acSlot, acFlap, outletsMesh, acPlugsCordMesh, pipeMesh
  );
  cutawaySegments[cutawaySegments.length - 1].mats.push(
    acBodyMat, acFrontMat, acSlotMat, acFlapMat, highOutletMat, acSlotMat, acBodyMat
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
  // 5B. EXTERIOR 1-METER PERPENDICULAR HALLWAY (Visible only in First-Person Mode)
  //     Runs left-to-right parallel to front_door wall, width = 100 cm
  // ---------------------------------------------------------------------------
  const hallwayGroup = new THREE.Group();
  hallwayGroup.name = 'exterior_hallway';
  hallwayGroup.position.set(HALLWAY_GEOM.origin.x, 0, HALLWAY_GEOM.origin.z);
  hallwayGroup.rotation.y = -doorYaw;
  hallwayGroup.visible = false;
  hallwayGroup.userData.skipMirror = true;
  hallwayGroup.userData.skipReflectorLayer = true;

  const hwLen = HALLWAY_GEOM.uMax - HALLWAY_GEOM.uMin; // 450 cm
  const hwMidX = (HALLWAY_GEOM.uMin + HALLWAY_GEOM.uMax) * 0.5;
  const hwNearZ = HALLWAY_GEOM.nearOut; // 11 cm
  const hwFarZ = HALLWAY_GEOM.farOut;   // 111 cm (exact 100 cm wide!)
  const hwMidZ = (hwNearZ + hwFarZ) * 0.5; // 61 cm
  const hwDoorCutL = HALLWAY_GEOM.doorOuterL - 0.4;
  const hwDoorCutR = HALLWAY_GEOM.doorOuterR + 0.4;
  const hwDoorMid = HALLWAY_GEOM.doorMidU;

  const hwWallMat = new THREE.MeshStandardMaterial({
    color: '#e8e5df',
    map: plasterClean.map,
    normalMap: plasterClean.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughness: 0.92,
    metalness: 0.0
  });
  const hwCeilMat = new THREE.MeshStandardMaterial({ color: '#edeae4', roughness: 0.94 });
  const hwFloorMat = new THREE.MeshPhysicalMaterial({
    color: '#e5e2dc',
    map: floorPBR.map,
    normalMap: floorPBR.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.72,
    clearcoat: 0.22,
    clearcoatRoughness: 0.35
  });
  const hwTrimMat = new THREE.MeshStandardMaterial({ color: '#d8d3c9', roughness: 0.42 });
  const hwDoorDarkMat = new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.46, metalness: 0.06 });

  // Continuous hallway floor + doorway throat floor continuation (z = 0..11 under door)
  const hwFloor = new THREE.Mesh(new THREE.PlaneGeometry(hwLen, HALLWAY_GEOM.widthCm + 2), hwFloorMat);
  hwFloor.rotation.x = -Math.PI / 2;
  hwFloor.position.set(hwMidX, 0.02, hwMidZ);
  hwFloor.receiveShadow = true;

  const throatFloor = new THREE.Mesh(new THREE.PlaneGeometry(82, WALL_T + 1.5), hwFloorMat);
  throatFloor.rotation.x = -Math.PI / 2;
  throatFloor.position.set(hwDoorMid, 0.03, WALL_T * 0.5);
  throatFloor.receiveShadow = true;

  // Sleek brushed-aluminum threshold strip right under the door leaf
  const thresholdStrip = new THREE.Mesh(
    new THREE.BoxGeometry(79.2, 0.35, 4.2),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.32, metalness: 0.78 })
  );
  thresholdStrip.position.set(hwDoorMid, 0.18, 2.2);

  // Hallway ceiling
  const hwCeiling = new THREE.Mesh(new THREE.PlaneGeometry(hwLen, HALLWAY_GEOM.widthCm + 2), hwCeilMat);
  hwCeiling.rotation.x = Math.PI / 2;
  hwCeiling.position.set(hwMidX, H, hwMidZ);

  // Opposite hallway wall (100 cm away from bedroom wall), end caps, and near-side corridor wall liners left/right of doorway
  const hwWallParts = [
    // Far opposite wall (z = 111)
    { geo: new THREE.BoxGeometry(hwLen + 8, H, 6), pos: [hwMidX, H / 2, hwFarZ + 3] },
    // Left corridor end wall
    { geo: new THREE.BoxGeometry(6, H, HALLWAY_GEOM.widthCm + 12), pos: [HALLWAY_GEOM.uMin - 3, H / 2, hwMidZ] },
    // Right corridor end wall
    { geo: new THREE.BoxGeometry(6, H, HALLWAY_GEOM.widthCm + 12), pos: [HALLWAY_GEOM.uMax + 3, H / 2, hwMidZ] },
    // Near wall left of doorway (seamless exterior corridor face at z = 11)
    { geo: new THREE.BoxGeometry(hwDoorCutL - HALLWAY_GEOM.uMin, H, 1.2), pos: [(HALLWAY_GEOM.uMin + hwDoorCutL) * 0.5, H / 2, hwNearZ - 0.3] },
    // Near wall right of doorway
    { geo: new THREE.BoxGeometry(HALLWAY_GEOM.uMax - hwDoorCutR, H, 1.2), pos: [(hwDoorCutR + HALLWAY_GEOM.uMax) * 0.5, H / 2, hwNearZ - 0.3] },
    // Door transom exterior face (y = 205..233)
    { geo: new THREE.BoxGeometry(hwDoorCutR - hwDoorCutL, H - 205, 1.2), pos: [hwDoorMid, 205 + (H - 205) * 0.5, hwNearZ - 0.3] }
  ];
  const hwWallsMesh = new THREE.Mesh(mergeStaticGeometries(hwWallParts), hwWallMat);
  hwWallsMesh.receiveShadow = true;

  // Corridor baseboards
  const hwBaseboards = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(hwLen, 8, 1.2), pos: [hwMidX, 4, hwFarZ - 0.6] },
      { geo: new THREE.BoxGeometry(hwDoorCutL - HALLWAY_GEOM.uMin, 8, 1.2), pos: [(HALLWAY_GEOM.uMin + hwDoorCutL) * 0.5, 4, hwNearZ + 0.6] },
      { geo: new THREE.BoxGeometry(HALLWAY_GEOM.uMax - hwDoorCutR, 8, 1.2), pos: [(hwDoorCutR + HALLWAY_GEOM.uMax) * 0.5, 4, hwNearZ + 0.6] }
    ]),
    hwTrimMat
  );

  // Subtle decorative details in the 1m corridor: neighbor closed door + interactive minimalist framed print
  const hwNeighborDoor = new THREE.Mesh(
    new THREE.BoxGeometry(80, 205, 2.2),
    hwDoorDarkMat
  );
  hwNeighborDoor.position.set(hwDoorMid - 165, 102.5, hwFarZ - 0.8);

  const hwArtCanvasTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 352;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#e7e1d5';
      ctx.fillRect(0, 0, 256, 352);
      // Warm cream passepartout margin
      ctx.fillStyle = '#11131a';
      ctx.fillRect(26, 30, 204, 240);
      // Subtle Kid A mountain peak etching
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
      // Tiny exhibition caption lines
      ctx.fillStyle = '#64748b';
      ctx.fillRect(26, 292, 92, 3);
      ctx.fillRect(26, 302, 54, 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  const hwArtPivot = new THREE.Group();
  hwArtPivot.position.set(hwDoorMid, 146, hwFarZ - 0.9);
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

  function setHallwayArtTilt(rad = 0) {
    hwArtPivot.rotation.z = rad;
  }

  // 3 recessed warm corridor ceiling downlights
  const hwLedMat = new THREE.MeshStandardMaterial({
    color: '#fff6e5',
    emissive: '#ffd9a0',
    emissiveIntensity: 2.2,
    roughness: 0.25
  });
  const hwFixtures = new THREE.Mesh(
    mergeStaticGeometries([hwDoorMid - 140, hwDoorMid, hwDoorMid + 130].map((lx) => ({
      geo: new THREE.CylinderGeometry(7.5, 7.5, 0.5, 24),
      pos: [lx, H - 0.3, hwMidZ]
    }))),
    hwLedMat
  );

  // Warm corridor fill PointLight (stays invariant in scene with intensity 0 when hallway hidden -> 0 shader recompiles!)
  const hallwayLight = new THREE.PointLight('#ffdcb0', 0, 320, 1.25);
  hallwayLight.position.set(hwDoorMid, H - 16, hwMidZ);
  hallwayGroup.add(
    hwFloor,
    throatFloor,
    thresholdStrip,
    hwCeiling,
    hwWallsMesh,
    hwBaseboards,
    hwNeighborDoor,
    hwArtPivot,
    hwFixtures,
    hallwayLight
  );
  scene.add(hallwayGroup);

  function setHallwayVisible(visible) {
    const show = !!visible;
    hallwayGroup.visible = show;
    hallwayLight.intensity = show ? 46 : 0;
  }

  // ---------------------------------------------------------------------------
  // 6. BUILT-IN TRAVERTINE CEMENT CLOSET (GPU Instanced Props + Renovatable Finishes + LEDs)
  // ---------------------------------------------------------------------------
  const closetBackMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: plasterClean.map,
    normalMap: plasterClean.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.92,
    metalness: 0.0,
    clearcoat: 0.0,
    clearcoatRoughness: 0.45,
    envMapIntensity: 0.34,
    transparent: false,
    opacity: 1.0
  });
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

  // Brass hanging rod
  const rodMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.22, metalness: 0.90 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 152, 14), rodMat);
  rod.rotation.x = Math.PI / 2;
  rod.position.set(-27, 193, 275);
  rod.userData.interactable = 'closet_led';
  closetProps.add(rod);

  // Detailed open-frame 3-tier white wire organizer rack with rolled socks/caps inside
  const wireMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.34, metalness: 0.45 });
  const wireParts = [
    // Two vertical rear mounting rails
    { geo: new THREE.CylinderGeometry(0.32, 0.32, 54, 8), pos: [-11.5, 145, 200] },
    { geo: new THREE.CylinderGeometry(0.32, 0.32, 54, 8), pos: [-11.5, 145, 222] }
  ];
  const wireContentsParts = [];
  [124, 144, 164].forEach((wy, idx) => {
    // Open wireframe basket rim + bottom grid ribs + vertical corner wires
    wireParts.push(
      { geo: new THREE.BoxGeometry(11.5, 0.55, 23.5), pos: [-6.5, wy - 2.2, 211] },
      { geo: new THREE.BoxGeometry(0.5, 0.5, 23.5), pos: [-0.9, wy + 2.1, 211] },
      { geo: new THREE.BoxGeometry(0.5, 0.5, 23.5), pos: [-12.0, wy + 2.1, 211] },
      { geo: new THREE.BoxGeometry(11.5, 0.5, 0.5), pos: [-6.5, wy + 2.1, 199.4] },
      { geo: new THREE.BoxGeometry(11.5, 0.5, 0.5), pos: [-6.5, wy + 2.1, 222.6] },
      { geo: new THREE.CylinderGeometry(0.24, 0.24, 4.4, 6), pos: [-0.9, wy, 199.4] },
      { geo: new THREE.CylinderGeometry(0.24, 0.24, 4.4, 6), pos: [-0.9, wy, 222.6] },
      { geo: new THREE.CylinderGeometry(0.24, 0.24, 4.4, 6), pos: [-0.9, wy, 207] },
      { geo: new THREE.CylinderGeometry(0.24, 0.24, 4.4, 6), pos: [-0.9, wy, 215] }
    );
    // Rolled socks / small folded items sitting inside each wire basket
    for (let k = 0; k < 3; k++) {
      wireContentsParts.push({
        geo: new THREE.CylinderGeometry(2.1, 2.1, 7.6, 10),
        pos: [-6.6, wy + 0.2, 203.5 + k * 7.2 + (idx % 2) * 0.4],
        rot: [0, 0.12 * (k - 1), Math.PI / 2]
      });
    }
  });
  const wireRackMesh = new THREE.Mesh(mergeStaticGeometries(wireParts), wireMat);
  wireRackMesh.userData.skipReflectorLayer = true;
  const wireContentsMesh = new THREE.Mesh(
    mergeStaticGeometries(wireContentsParts),
    new THREE.MeshPhysicalMaterial({ color: '#334155', normalMap: fabricNormal, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.9, sheen: 0.35 })
  );
  wireContentsMesh.userData.skipReflectorLayer = true;
  closetProps.add(wireRackMesh, wireContentsMesh);

  // Detailed Hanging Garments (13 varied hoodies, jackets/overshirts & tees on sculpted wood/wire hangers)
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
      // Draped hood pouch behind neck + kangaroo pocket bulge + ribbed bottom hem
      parts.push(
        { geo: new THREE.SphereGeometry(5.8, 12, 8), pos: [-2.8, -7.5, -2.4], scale: [1.1, 1.35, 0.65] },
        { geo: new THREE.BoxGeometry(16, 10.5, thick + 1.8), pos: [0, -len + 12.5, 0.4] },
        { geo: new THREE.BoxGeometry(29.5, 3.2, thick + 0.9), pos: [0, -len + 1.4, 0] }
      );
    } else if (kind === 'jacket') {
      // Structured fold-over shirt/jacket collar + center placket + twin chest pockets
      parts.push(
        { geo: new THREE.BoxGeometry(11.5, 4.2, thick + 1.8), pos: [0, -4.8, 0] },
        { geo: new THREE.BoxGeometry(2.2, len - 8, thick + 1.3), pos: [0, -len * 0.5 - 2, 0.3] },
        { geo: new THREE.BoxGeometry(6.8, 7.2, thick + 1.4), pos: [-7.5, -21, 0.3] },
        { geo: new THREE.BoxGeometry(6.8, 7.2, thick + 1.4), pos: [7.5, -21, 0.3] }
      );
    } else {
      // Soft crew-neck collar ring + subtle drape pleat ridge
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
    { kind: 'jacket', color: '#181a20' },
    { kind: 'tee',    color: '#ebe7df' },
    { kind: 'hoodie', color: '#7f1d1d' },
    { kind: 'tee',    color: '#1e293b' },
    { kind: 'jacket', color: '#3b4d63' },
    { kind: 'tee',    color: '#d6c7b2' },
    { kind: 'hoodie', color: '#1b1e25' },
    { kind: 'tee',    color: '#f1f5f9' },
    { kind: 'jacket', color: '#2f3e34' },
    { kind: 'tee',    color: '#475569' },
    { kind: 'hoodie', color: '#c8bdb0' },
    { kind: 'tee',    color: '#14161b' },
    { kind: 'jacket', color: '#5c4636' }
  ];

  const garmentPivots = [];
  wardrobeSpecs.forEach((spec, idx) => {
    const gz = 219 + idx * 9.8;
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

  // Unified cutaway segment for the entire built-in closet (walls, shelves, LEDs & all detailed contents)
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
        const goalOp = haloOwner
          ? (haloOwner.enabled && photoMode ? targetOpacity * 0.24 : 0.0)
          : (isClosetLed ? (surfaceState.closetLed.enabled ? targetOpacity : 0.0) : targetOpacity);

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
    matFloor.color.set('#ffffff');
    applyFloorQuality();
    matFloor.needsUpdate = true;
    floorReflDirty = true;
  }

  function applyClosetQuality() {
    const style = surfaceState.closetStyle;
    const isTrav = style === 'travertine';
    const isWood = style === 'wood';
    const isWhitewash = style === 'whitewash';
    const cc = photoMode ? (isTrav ? 0.28 : (isWood ? 0.14 : (isWhitewash ? 0.12 : 0.08))) : 0.0;
    const ns = photoMode ? (isTrav ? 0.45 : (isWood ? 0.34 : (isWhitewash ? 0.26 : 0.24))) : 0.0;

    matCeramic.clearcoat = cc;
    matCeramic.normalScale.set(ns, ns);
    closetDividerMat.clearcoat = cc;
    closetDividerMat.normalScale.set(ns, ns);
    closetBackMat.clearcoat = isTrav ? 0.0 : cc;
    const backNs = photoMode ? (isTrav ? 0.28 : ns) : 0.0;
    closetBackMat.normalScale.set(backNs, backNs);
  }

  function setClosetStyle(styleKey = 'travertine', color) {
    const valid = ['travertine', 'microcement', 'wood', 'whitewash'].includes(styleKey) ? styleKey : 'travertine';
    const nextColor = color || surfaceState.closetColor || (valid === 'wood' ? '#c49a6c' : (valid === 'whitewash' ? '#f4f3ef' : '#dfd1bc'));
    surfaceState.closetStyle = valid;
    surfaceState.closetColor = nextColor;

    if (valid === 'travertine') {
      const pbr = makeClosetInteriorPBR('travertine');
      [matCeramic, closetDividerMat].forEach((m) => {
        m.map = pbr.map;
        m.normalMap = pbr.normalMap;
        m.roughnessMap = pbr.roughnessMap;
        m.roughness = 0.85;
        m.clearcoatRoughness = 0.28;
        m.color.set('#ffffff');
        m.needsUpdate = true;
      });
      closetBackMat.map = plasterClean.map;
      closetBackMat.normalMap = plasterClean.normalMap;
      closetBackMat.roughnessMap = null;
      closetBackMat.roughness = 0.92;
      closetBackMat.color.set('#ffffff');
      closetBackMat.needsUpdate = true;
    } else if (valid === 'wood') {
      const slabPbr = makeClosetInteriorPBR('wood', nextColor);
      const wallPbr = makeWoodGrainPBR(nextColor, 0.14, 2, 2);
      matCeramic.map = slabPbr.map;
      matCeramic.normalMap = slabPbr.normalMap;
      matCeramic.roughnessMap = null;
      matCeramic.roughness = 0.62;
      matCeramic.clearcoatRoughness = 0.44;
      matCeramic.color.set('#ffffff');
      matCeramic.needsUpdate = true;

      [closetDividerMat, closetBackMat].forEach((m) => {
        m.map = wallPbr.map;
        m.normalMap = wallPbr.normalMap;
        m.roughnessMap = null;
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
    closetProps,
    closetSlabs[3]
  ];

  return {
    shellGroup,
    hallwayGroup,
    hallwayLight,
    lightSwitchGroup,
    doorPanel,
    doorPivot,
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
    get floorStyle() { return surfaceState.floorStyle; },
    updateSmartCutaway,
    setWallTint,
    setSurfaceFinish,
    setFloorStyle,
    setClosetStyle,
    setClosetLed,
    getClosetExtraLights,
    setDoorOpen,
    setDoorKnobTurn,
    setDoorColor,
    setLightSwitchVisual,
    setHallwayVisible,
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

