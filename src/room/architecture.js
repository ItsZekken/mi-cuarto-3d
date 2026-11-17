import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { H, WALL_T, FULL_FLOOR_PTS, CEILING_LEDS } from './constants.js';
import {
  makePorcelainTilePBR,
  makePlasterWallPBR,
  makeTravertinePBR,
  makeDoorPBR,
  makeMabeFrontTexture,
  makeCeilingHaloTexture
} from './textures.js';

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

  // Floor materials (Physical for Photorealistic, Standard-like smoothness in Lo-Fi)
  const matFloor = new THREE.MeshPhysicalMaterial({
    map: floorPBR.map,
    normalMap: floorPBR.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: floorPBR.roughnessMap,
    roughness: 0.85, // multiplied by roughnessMap (~0.19 on tile, ~0.90 on grout)
    metalness: 0.02,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    ior: 1.52,
    envMapIntensity: 0.48
  });

  const matBaseboard = new THREE.MeshPhysicalMaterial({
    color: '#ebe7de',
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.22,
    clearcoatRoughness: 0.32,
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
      transparent: true,
      opacity: 1.0
    });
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

  // Upward-facing floor geometry (+Y normals so FrontSide is cleanly visible & lit)
  const floorGeo = new THREE.ShapeGeometry(floorShapeUp);
  floorGeo.rotateX(-Math.PI / 2);
  const fPos = floorGeo.attributes.position;
  const fUv = floorGeo.attributes.uv;
  for (let i = 0; i < fPos.count; i++) {
    fUv.setXY(i, fPos.getX(i), fPos.getZ(i));
  }

  const floorMesh = new THREE.Mesh(floorGeo, matFloor);
  floorMesh.receiveShadow = true;
  shellGroup.add(floorMesh);

  // Subtle blurred Fresnel porcelain reflection overlay (XY plane rotated -PI/2 so Reflector normal = +Y)
  const floorReflGeo = new THREE.ShapeGeometry(floorShapeUp);
  const floorReflector = new Reflector(floorReflGeo, {
    clipBias: 0.003,
    textureWidth: 256,
    textureHeight: 256,
    multisample: 0,
    color: 0xffffff
  });
  floorReflector.rotation.x = -Math.PI / 2;
  floorReflector.position.y = 0.08;
  floorReflector.userData.cannotReceiveAO = true;
  floorReflector.material.transparent = true;
  floorReflector.material.depthWrite = false;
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
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vec2 projUv = vUv.xy / vUv.w;
      vec2 texel = vec2(3.2 / 256.0);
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
      float fresnel = pow(1.0 - max(V.y, 0.0), 3.0) * 0.12;
      gl_FragColor = vec4(min(sum, vec3(0.88)), fresnel);
    }
  `;
  floorReflector.material.needsUpdate = true;
  floorReflector.visible = false;

  const origFloorBeforeRender = floorReflector.onBeforeRender;
  floorReflector.onBeforeRender = function (rendererArg, scArg, camArg, geoArg, matArg, grpArg) {
    const saved = cutawaySegments.map((seg) => ({
      vis: seg.meshes.map((m) => m.visible),
      op: seg.mats.map((m) => m.opacity),
      dw: seg.mats.map((m) => m.depthWrite)
    }));
    cutawaySegments.forEach((seg) => {
      seg.meshes.forEach((m, idx) => {
        if (ledFixtures.some((lf) => lf.halo === m)) return;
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
    transparent: true,
    opacity: 1.0
  });
  ceilingMaterials.push(matCeiling);

  const ceilingShape = new THREE.Shape();
  ceilingShape.moveTo(-56.0, -3.0);
  ceilingShape.lineTo(233.0, -3.0);
  ceilingShape.lineTo(233.0, 333.2);
  ceilingShape.lineTo(-56.0, 358.2);
  ceilingShape.closePath();

  const ceilingGeo = new THREE.ShapeGeometry(ceilingShape);
  ceilingGeo.rotateX(Math.PI / 2);
  const cPos = ceilingGeo.attributes.position;
  const cUv = ceilingGeo.attributes.uv;
  for (let i = 0; i < cPos.count; i++) {
    cUv.setXY(i, cPos.getX(i), cPos.getZ(i));
  }

  const ceilingMesh = new THREE.Mesh(ceilingGeo, matCeiling);
  ceilingMesh.position.y = H + 0.05;
  ceilingMesh.receiveShadow = true;
  ceilingMesh.castShadow = false;
  shellGroup.add(ceilingMesh);

  const ceilingCutawayMeshes = [ceilingMesh];
  const ceilingCutawayMats = [matCeiling];
  const ledFixtures = [];

  CEILING_LEDS.forEach((cfg) => {
    // Slim white matte outer bezel ring flush against drywall
    const bezelMat = new THREE.MeshStandardMaterial({
      color: '#dce0e8',
      roughness: 0.42,
      metalness: 0.08,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1
    });
    const bezel = new THREE.Mesh(new THREE.RingGeometry(cfg.radius * 0.85, cfg.radius * 1.18, 44), bezelMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(cfg.x, H - 0.14, cfg.z);

    // Subtle recessed inner bevel collar
    const collarMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.48,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1
    });
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(cfg.radius * 0.85, cfg.radius * 0.85, 0.45, 44, 1, true),
      collarMat
    );
    collar.position.set(cfg.x, H - 0.22, cfg.z);

    // Bright HDR LED diffuser disc (triggers soft bloom above diffuse threshold)
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#fffbf0',
      emissiveIntensity: 3.2,
      roughness: 0.20,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1
    });
    const core = new THREE.Mesh(new THREE.CircleGeometry(cfg.radius * 0.85, 44), coreMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(cfg.x, H - 0.36, cfg.z);

    // Subtle grazing soft corona on ceiling directly around each LED
    const haloMat = new THREE.MeshBasicMaterial({
      map: ceilingHaloTex,
      color: '#fffaf0',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(88, 88), haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(cfg.x, H - 0.18, cfg.z);
    halo.userData.cannotReceiveAO = true;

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
    const mesh = new THREE.Mesh(geo, mat);

    const midX = (p1.x + p2.x) / 2 - inNx * (thick / 2);
    const midZ = (p1.z + p2.z) / 2 - inNz * (thick / 2);
    mesh.position.set(midX, y0 + segH / 2, midZ);
    mesh.rotation.y = -angle;
    mesh.castShadow = opts.castShadow !== false;
    mesh.receiveShadow = true;
    shellGroup.add(mesh);

    const groupMeshes = [mesh];
    const groupMats = [mat];

    if (y1 === H && opts.topCap !== false) {
      const capMat = matPocheCap.clone();
      capMat.transparent = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(len + (opts.extendLen || 0), 0.8, thick + 0.2), capMat);
      cap.position.set(midX, H + 0.4, midZ);
      cap.rotation.y = -angle;
      shellGroup.add(cap);
      groupMeshes.push(cap);
      groupMats.push(capMat);
    }

    if (opts.baseboard) {
      const bbMat = (opts.cutaway !== false || opts.attachToSegment) ? matBaseboard.clone() : matBaseboard;
      if (opts.cutaway !== false || opts.attachToSegment) bbMat.transparent = true;
      const bb = new THREE.Mesh(new THREE.BoxGeometry(len, 8, 1.3), bbMat);
      bb.position.set((p1.x + p2.x) / 2 + inNx * 0.65, 4, (p1.z + p2.z) / 2 + inNz * 0.65);
      bb.rotation.y = -angle;
      bb.receiveShadow = true;
      bb.castShadow = true;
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
    return { mesh, mat, angle, inNx, inNz, segment: createdSeg };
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
  const colBackMat = makeSegmentWallMat(false);
  const colBackMesh = new THREE.Mesh(colBackGeo, colBackMat);
  colBackMesh.castShadow = true;
  colBackMesh.receiveShadow = true;
  shellGroup.add(colBackMesh);

  const colBackCapGeo = new THREE.ExtrudeGeometry(colBackShape, { depth: 0.8, bevelEnabled: false });
  colBackCapGeo.rotateX(Math.PI / 2);
  colBackCapGeo.translate(0, H + 0.8, 0);
  const colBackCapMat = matPocheCap.clone();
  colBackCapMat.transparent = true;
  const colBackCapMesh = new THREE.Mesh(colBackCapGeo, colBackCapMat);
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
  buildWallSegment({ x: 83, z: 0 }, { x: 230, z: 0 }, { patched: true, baseboard: true, extendLen: WALL_T * 2 });

  // Left wall (x = 0, z = 30..197.5)
  buildWallSegment({ x: 0, z: 197.5 }, { x: 0, z: 30 }, { patched: false, baseboard: true });

  // Right wall (x = 230, z = 0..330.4)
  buildWallSegment({ x: 230, z: 0 }, { x: 230, z: 330.4 }, { patched: true, baseboard: true, extendLen: WALL_T * 2 });

  // ---------------------------------------------------------------------------
  // 4. MABE MINI-SPLIT AC + DUCTS + POWER OUTLETS (Right Wall)
  // ---------------------------------------------------------------------------
  const acAssembly = new THREE.Group();
  acAssembly.position.set(230.0, 202.0, 248.0);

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
    envMapIntensity: 0.82,
    transparent: true
  });
  const acBodyMesh = new THREE.Mesh(acBodyGeo, acBodyMat);
  acBodyMesh.castShadow = true;
  acBodyMesh.receiveShadow = true;
  acAssembly.add(acBodyMesh);

  const acFrontMat = new THREE.MeshPhysicalMaterial({
    map: mabeFrontTex,
    roughness: 0.18,
    clearcoat: 0.40,
    transparent: true
  });
  const acFrontPanel = new THREE.Mesh(new THREE.PlaneGeometry(acWidth - 1.5, 21.5), acFrontMat);
  acFrontPanel.rotation.y = -Math.PI / 2;
  acFrontPanel.position.set(-22.05, 1.0, 0);
  acAssembly.add(acFrontPanel);

  const acSlotMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65, transparent: true });
  const acSlot = new THREE.Mesh(new THREE.BoxGeometry(4.0, 3.0, acWidth - 4), acSlotMat);
  acSlot.position.set(-17.8, -12.2, 0);
  const acFlapMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.28, transparent: true });
  const acFlap = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.8, acWidth - 5), acFlapMat);
  acFlap.position.set(-19.0, -13.1, 0);
  acFlap.rotation.z = 0.35;
  acAssembly.add(acSlot, acFlap);

  const highOutletMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.32, transparent: true });
  const highOutlet = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8, 11), highOutletMat);
  highOutlet.position.set(-0.7, 3.5, -54);
  const blackPlug = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 3.2), acSlotMat);
  blackPlug.position.set(-1.6, 3.5, -52.5);
  acAssembly.add(highOutlet, blackPlug);

  const acCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.8, 3.5, -52.5),
    new THREE.Vector3(-2.2, -2.5, -47.0),
    new THREE.Vector3(-3.0, -9.2, -40.0)
  ]);
  const acCordMesh = new THREE.Mesh(new THREE.TubeGeometry(acCordCurve, 14, 0.55, 8, false), acSlotMat);
  acAssembly.add(acCordMesh);

  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.0, 9.0, 40.0),
    new THREE.Vector3(-3.5, 16.0, 60.0),
    new THREE.Vector3(-3.0, 24.5, 80.0)
  ]);
  const pipeMesh = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 16, 2.5, 12, false), acBodyMat);
  acAssembly.add(pipeMesh);

  const lowOutlet = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.5, 11.5), highOutletMat);
  lowOutlet.position.set(-0.7, -167.0, 30);
  const lowPlug = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.0, 3.0), acSlotMat);
  lowPlug.position.set(-1.6, -167.0, 29);
  acAssembly.add(lowOutlet, lowPlug);

  shellGroup.add(acAssembly);
  cutawaySegments[cutawaySegments.length - 1].meshes.push(
    acBodyMesh, acFrontPanel, acSlot, acFlap, highOutlet, blackPlug, acCordMesh, pipeMesh, lowOutlet, lowPlug
  );
  cutawaySegments[cutawaySegments.length - 1].mats.push(
    acBodyMat, acFrontMat, acSlotMat, acFlapMat, highOutletMat, acSlotMat, acSlotMat, acBodyMat, highOutletMat, acSlotMat
  );

  // ---------------------------------------------------------------------------
  // 5. CONTINUOUS DIAGONAL FRONT WALL + ENTRANCE COLUMN + REAL-TIME MIRROR + BLACK DOOR
  // ---------------------------------------------------------------------------
  const frontPianoSeg = buildWallSegment(
    { x: 93.0, z: 342.4 },
    { x: -53.0, z: 355.2 },
    { patched: false, baseboard: false, extendLen: WALL_T }
  );
  buildWallSegment(
    { x: 93.0, z: 342.4 },
    { x: 0.0, z: 350.5 },
    { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, attachToSegment: frontPianoSeg.segment }
  );

  // Small white wall outlet below TV (near column on front diagonal wall)
  const frontOutletMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, transparent: true });
  const frontOutlet = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 11.0, 1.2),
    frontOutletMat
  );
  frontOutlet.position.set(84, 112, 342.6);
  frontOutlet.rotation.y = -Math.atan2(342.4 - 350.5, 93.0 - 0.0);
  shellGroup.add(frontOutlet);
  frontPianoSeg.segment.meshes.push(frontOutlet);
  frontPianoSeg.segment.mats.push(frontOutletMat);

  // Entrance Column (47.5 cm wide, 45.5 cm piano side, 34 cm door side)
  const colFrontShape = new THREE.Shape();
  colFrontShape.moveTo(93.0, 342.4 + WALL_T);
  colFrontShape.lineTo(140.5, 338.2 + WALL_T);
  colFrontShape.lineTo(140.5, 304.2);
  colFrontShape.lineTo(93.0, 296.9);
  colFrontShape.closePath();

  const colFrontGeo = new THREE.ExtrudeGeometry(colFrontShape, { depth: H, bevelEnabled: false });
  colFrontGeo.rotateX(Math.PI / 2);
  colFrontGeo.translate(0, H, 0);
  const colFrontMat = makeSegmentWallMat(false);
  const colFrontMesh = new THREE.Mesh(colFrontGeo, colFrontMat);
  colFrontMesh.castShadow = true;
  colFrontMesh.receiveShadow = true;
  shellGroup.add(colFrontMesh);

  const colFrontCapGeo = new THREE.ExtrudeGeometry(colFrontShape, { depth: 0.8, bevelEnabled: false });
  colFrontCapGeo.rotateX(Math.PI / 2);
  colFrontCapGeo.translate(0, H + 0.8, 0);
  const colFrontCapMat = matPocheCap.clone();
  colFrontCapMat.transparent = true;
  const colFrontCapMesh = new THREE.Mesh(colFrontCapGeo, colFrontCapMat);
  shellGroup.add(colFrontCapMesh);

  const colFrontSeg = {
    meshes: [colFrontMesh, colFrontCapMesh],
    mats: [colFrontMat, colFrontCapMat],
    mid: new THREE.Vector3(116.7, H / 2, 319),
    normal: new THREE.Vector3(-0.12, 0, -0.99),
    isCeiling: false,
    isColumn: true
  };
  cutawaySegments.push(colFrontSeg);

  buildWallSegment({ x: 93.0, z: 296.9 }, { x: 93.0, z: 342.4 }, { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, attachToSegment: colFrontSeg });
  buildWallSegment({ x: 140.5, z: 304.2 }, { x: 93.0, z: 296.9 }, { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, attachToSegment: colFrontSeg });
  buildWallSegment({ x: 140.5, z: 338.2 }, { x: 140.5, z: 304.2 }, { y0: 0, y1: 0.1, thick: 0.1, baseboard: true, topCap: false, cutaway: false, attachToSegment: colFrontSeg });

  // Full-Length Real-Time Planar Mirror on Entrance Column
  const colFaceDx = 140.5 - 93.0;
  const colFaceDz = 304.2 - 296.9;
  const colFaceLen = Math.hypot(colFaceDx, colFaceDz);
  const colFaceYaw = Math.atan2(colFaceDz, colFaceDx);

  const mirrorNormal = new THREE.Vector3(colFaceDz / colFaceLen, 0, -colFaceDx / colFaceLen).normalize();
  const mirrorCenter = new THREE.Vector3((93.0 + 140.5) / 2, 114, (296.9 + 304.2) / 2)
    .addScaledVector(mirrorNormal, 2.35);

  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set((93.0 + 140.5) / 2, 114, (296.9 + 304.2) / 2);
  mirrorGroup.rotation.y = -colFaceYaw + Math.PI;

  const mirrorFrameMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.22,
    clearcoat: 0.35,
    transparent: true
  });
  const mTop = new THREE.Mesh(new THREE.BoxGeometry(39, 1.8, 2.3), mirrorFrameMat);
  mTop.position.set(0, 63.1, 1.15);
  const mBot = new THREE.Mesh(new THREE.BoxGeometry(39, 1.8, 2.3), mirrorFrameMat);
  mBot.position.set(0, -63.1, 1.15);
  const mLeft = new THREE.Mesh(new THREE.BoxGeometry(1.8, 128, 2.3), mirrorFrameMat);
  mLeft.position.set(-18.6, 0, 1.15);
  const mRight = new THREE.Mesh(new THREE.BoxGeometry(1.8, 128, 2.3), mirrorFrameMat);
  mRight.position.set(18.6, 0, 1.15);
  const mBack = new THREE.Mesh(new THREE.BoxGeometry(38.5, 127.5, 0.8), mirrorFrameMat);
  mBack.position.set(0, 0, 0.4);
  mirrorGroup.add(mTop, mBot, mLeft, mRight, mBack);

  const lanyardMat = new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.6, transparent: true });
  const lanyardStrap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 36, 0.4), lanyardMat);
  lanyardStrap.position.set(-19.5, 22, 2.4);
  const badgeCardMat = new THREE.MeshStandardMaterial({ color: '#eff6ff', roughness: 0.35, transparent: true });
  const badgeCard = new THREE.Mesh(new THREE.BoxGeometry(5.6, 8.5, 0.4), badgeCardMat);
  badgeCard.position.set(-19.5, 2.5, 2.5);
  const badgeHeader = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.2, 0.45), lanyardMat);
  badgeHeader.position.set(-19.5, 5.6, 2.52);
  mirrorGroup.add(lanyardStrap, badgeCard, badgeHeader);

  const mirrorRT = new THREE.WebGLRenderTarget(384, 512, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    colorSpace: THREE.SRGBColorSpace
  });
  const mirrorCam = new THREE.PerspectiveCamera(45, 1, 5, 4500);
  const mirrorPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(mirrorNormal, mirrorCenter);

  const mirrorShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      tReflection: { value: mirrorRT.texture },
      uOpacity: { value: 1.0 }
    },
    vertexShader: `
      varying vec4 vClipPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vClipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = vClipPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D tReflection;
      uniform float uOpacity;
      varying vec4 vClipPos;
      varying vec2 vUv;
      void main() {
        vec2 ndc = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;
        vec2 reflUv = vec2(1.0 - ndc.x, ndc.y);
        vec3 reflColor = texture2D(tReflection, clamp(reflUv, 0.002, 0.998)).rgb;
        float edge = smoothstep(0.0, 0.02, vUv.x) * smoothstep(1.0, 0.98, vUv.x) *
                     smoothstep(0.0, 0.012, vUv.y) * smoothstep(1.0, 0.988, vUv.y);
        vec3 glassTint = vec3(0.95, 0.97, 0.99);
        vec3 finalCol = mix(vec3(0.84, 0.88, 0.92), reflColor * glassTint, 0.93) + (1.0 - edge) * 0.06;
        gl_FragColor = vec4(finalCol, uOpacity);
      }
    `,
    transparent: true
  });

  const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(35.6, 124.6), mirrorShaderMat);
  mirrorGlass.position.z = 2.35;
  mirrorGlass.userData.cannotReceiveAO = true;
  mirrorGroup.add(mirrorGlass);
  shellGroup.add(mirrorGroup);

  const mirrorOpacityProxy = {
    get opacity() { return mirrorShaderMat.uniforms.uOpacity.value; },
    set opacity(v) { mirrorShaderMat.uniforms.uOpacity.value = v; },
    get depthWrite() { return mirrorShaderMat.depthWrite; },
    set depthWrite(v) { mirrorShaderMat.depthWrite = v; }
  };

  colFrontSeg.meshes.push(mTop, mBot, mLeft, mRight, mBack, lanyardStrap, badgeCard, badgeHeader, mirrorGlass);
  colFrontSeg.mats.push(
    mirrorFrameMat, mirrorFrameMat, mirrorFrameMat, mirrorFrameMat, mirrorFrameMat,
    lanyardMat, badgeCardMat, lanyardMat, mirrorOpacityProxy
  );

  // Door Span & Semi-Matte Black Door (80 x 205 cm)
  const doorSpanLen = Math.hypot(230.0 - 140.5, 330.4 - 338.2);
  const doorDirX = (230.0 - 140.5) / doorSpanLen;
  const doorDirZ = (330.4 - 338.2) / doorSpanLen;
  const ptDoorL = { x: 140.5 + doorDirX * 6, z: 338.2 + doorDirZ * 6 };
  const ptDoorR = { x: 140.5 + doorDirX * 86, z: 338.2 + doorDirZ * 86 };

  // Reversed point order (Right -> Left) so wall normals point INTO the room (-Z) and thickness lies outside
  const doorWallL = buildWallSegment(ptDoorL, { x: 140.5, z: 338.2 }, { baseboard: true, castShadow: false });
  buildWallSegment({ x: 230.0, z: 330.4 }, ptDoorR, { baseboard: true, extendLen: 0, castShadow: false });
  const transomSeg = buildWallSegment(ptDoorR, ptDoorL, { y0: 205, y1: H, baseboard: false, castShadow: false });
  transomSeg.mat.emissive = new THREE.Color('#eef0f2');
  transomSeg.mat.emissiveIntensity = 0.015;

  const doorMidX = (ptDoorL.x + ptDoorR.x) / 2;
  const doorMidZ = (ptDoorL.z + ptDoorR.z) / 2;
  const doorYaw = Math.atan2(doorDirZ, doorDirX);

  const doorMat = new THREE.MeshPhysicalMaterial({
    map: doorPBR.map,
    normalMap: doorPBR.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.38,
    metalness: 0.06,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.42,
    transparent: true
  });
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(80, 205, 4.5), doorMat);
  doorPanel.position.set(doorMidX - doorWallL.inNx * 2.0, 102.5, doorMidZ - doorWallL.inNz * 2.0);
  doorPanel.rotation.y = -doorYaw;
  doorPanel.castShadow = true;
  doorPanel.receiveShadow = true;

  // Slim dark door frame & horizontal reveal grooves
  const jambMat = new THREE.MeshStandardMaterial({ color: '#111317', roughness: 0.5, transparent: true });
  const jambL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 205, 5.8), jambMat);
  jambL.position.set(-39.2, 0, 0);
  const jambR = new THREE.Mesh(new THREE.BoxGeometry(2.2, 205, 5.8), jambMat);
  jambR.position.set(39.2, 0, 0);
  const jambT = new THREE.Mesh(new THREE.BoxGeometry(82, 2.2, 5.8), jambMat);
  jambT.position.set(0, 101.4, 0);
  doorPanel.add(jambL, jambR, jambT);

  const grooveMat = new THREE.MeshStandardMaterial({ color: '#0b0c0f', roughness: 0.65, transparent: true });
  const grooves = [-32, 34].map((gy) => {
    const groove = new THREE.Mesh(new THREE.BoxGeometry(77.5, 0.75, 4.7), grooveMat);
    groove.position.set(0, gy, 0);
    doorPanel.add(groove);
    return groove;
  });

  const brassMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.20, metalness: 0.90, transparent: true });
  const rosette = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.8, 20), brassMat);
  rosette.rotation.x = Math.PI / 2;
  rosette.position.set(-32, -4, -2.5);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(2.5, 20, 20), brassMat);
  knob.position.set(-32, -4, -4.6);
  doorPanel.add(rosette, knob);
  shellGroup.add(doorPanel);

  // White light switch plate between entrance column and black door
  const lightSwitchMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.28, transparent: true });
  const lightSwitch = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 10.5, 1.2),
    lightSwitchMat
  );
  lightSwitch.position.set(140.5 + doorDirX * 3, 122, 338.2 + doorDirZ * 3 - 0.6);
  lightSwitch.rotation.y = -doorYaw;
  shellGroup.add(lightSwitch);

  doorWallL.segment.meshes.push(lightSwitch);
  doorWallL.segment.mats.push(lightSwitchMat);

  transomSeg.segment.meshes.push(doorPanel, jambL, jambR, jambT, ...grooves, rosette, knob);
  transomSeg.segment.mats.push(doorMat, jambMat, jambMat, jambMat, grooveMat, grooveMat, brassMat, brassMat);

  // ---------------------------------------------------------------------------
  // 6. BUILT-IN TRAVERTINE CEMENT CLOSET (Detailed Real Props)
  // ---------------------------------------------------------------------------
  buildWallSegment(
    { x: -53.0, z: 355.2 },
    { x: -53.0, z: 197.5 },
    { mat: makeSegmentWallMat(false), baseboard: false, extendLen: WALL_T }
  );
  buildWallSegment(
    { x: -53.0, z: 197.5 },
    { x: 0.0,   z: 197.5 },
    { mat: matCeramic.clone(), thick: 8, baseboard: false, cutaway: false }
  );

  function makeClosetSlabMesh(depthX, thicknessY, yBottom) {
    const s = new THREE.Shape();
    const xFront = -53 + depthX;
    const zFrontAtBack = 355.2;
    const zFrontAtEdge = 355.2 - (depthX / 53.0) * (355.2 - 350.5);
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
    shellGroup.add(m);
    return m;
  }

  makeClosetSlabMesh(53, 12, 0);
  makeClosetSlabMesh(47, 7, 51);
  makeClosetSlabMesh(47, 7, 96);
  makeClosetSlabMesh(47, 7.5, 201);

  [12, 54.5, 99.5, 204.75].forEach((ry, idx) => {
    const edgeX = idx === 0 ? 0 : -6;
    const bullnose = new THREE.Mesh(
      new THREE.CylinderGeometry(idx === 0 ? 1.5 : 3.5, idx === 0 ? 1.5 : 3.5, 154, 16),
      matCeramic
    );
    bullnose.rotation.x = Math.PI / 2;
    bullnose.position.set(edgeX, ry, 275);
    bullnose.receiveShadow = true;
    bullnose.castShadow = true;
    shellGroup.add(bullnose);
  });

  const closetProps = new THREE.Group();
  shellGroup.add(closetProps);

  // Brass hanging rod
  const rodMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.22, metalness: 0.90 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 152, 16), rodMat);
  rod.rotation.x = Math.PI / 2;
  rod.position.set(-27, 193, 275);
  closetProps.add(rod);

  // White wire 3-tier organizer rack on right closet wall
  const wireMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.4 });
  [124, 144, 164].forEach((wy) => {
    const basketWire = new THREE.Mesh(new THREE.BoxGeometry(11, 5, 24), wireMat);
    basketWire.position.set(-6.5, wy, 211);
    closetProps.add(basketWire);
  });

  // Hanging shirts & jackets
  const shirtProfile = new THREE.Shape();
  shirtProfile.moveTo(-17, -28);
  shirtProfile.quadraticCurveTo(-19, 0, -16, 22);
  shirtProfile.quadraticCurveTo(-8, 28, 0, 28);
  shirtProfile.quadraticCurveTo(8, 28, 16, 22);
  shirtProfile.quadraticCurveTo(19, 0, 17, -28);
  shirtProfile.closePath();
  const shirtGeo = new THREE.ExtrudeGeometry(shirtProfile, {
    depth: 2.8,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.9,
    bevelThickness: 0.9
  });

  const hangerHookMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.6 });
  const shirtColors = ['#f8fafc', '#1e293b', '#d6c7b2', '#171923', '#991b1b', '#334155', '#e2e8f0', '#18181b', '#f1f5f9'];
  for (let i = 0; i < 14; i++) {
    const gz = 216 + i * 9.2;
    const scaleY = 0.88 + (i % 3) * 0.10;
    const garment = new THREE.Mesh(
      shirtGeo,
      new THREE.MeshPhysicalMaterial({ color: shirtColors[i % shirtColors.length], roughness: 0.85, sheen: 0.45 })
    );
    garment.scale.set(1, scaleY, 1);
    garment.position.set(-27, 158, gz);
    garment.castShadow = true;
    garment.receiveShadow = true;
    const hook = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.28, 8, 16, Math.PI * 1.3), hangerHookMat);
    hook.rotation.y = Math.PI / 2;
    hook.position.set(-27, 192.5, gz + 1.3);
    closetProps.add(garment, hook);
  }

  // Teal & lime storage baskets
  function makeRoundedBasket(w, h, d, color) {
    const bGroup = new THREE.Group();
    const bMat = new THREE.MeshStandardMaterial({ color, roughness: 0.52 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w - 2, h - 2, d - 2), bMat);
    body.position.y = (h - 2) / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w, 2.5, d), bMat);
    rim.position.y = h - 1.25;
    bGroup.add(body, rim);
    return bGroup;
  }
  const tealBasket = makeRoundedBasket(33, 23, 25, '#0d9488');
  tealBasket.position.set(-28, 58, 331);
  const limeBasket = makeRoundedBasket(33, 21, 25, '#65a30d');
  limeBasket.position.set(-28, 58, 216);
  closetProps.add(tealBasket, limeBasket);

  const foldShape = new THREE.Shape();
  foldShape.moveTo(-13, -11);
  foldShape.lineTo(13, -11);
  foldShape.lineTo(13, 11);
  foldShape.lineTo(-13, 11);
  foldShape.closePath();
  const foldGeo = new THREE.ExtrudeGeometry(foldShape, {
    depth: 3.4,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 1.2,
    bevelThickness: 1.2
  });
  foldGeo.rotateX(Math.PI / 2);

  ['#60a5fa', '#1e293b', '#f1f5f9', '#334155', '#cbd5e1'].forEach((col, i) => {
    const stack = new THREE.Mesh(
      foldGeo,
      new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.88, sheen: 0.4 })
    );
    stack.position.set(-27, 61.5 + (i % 3) * 4.8, 260 + Math.floor(i / 3) * 32);
    stack.rotation.y = (i % 2) * 0.06;
    stack.castShadow = true;
    stack.receiveShadow = true;
    closetProps.add(stack);
  });

  // Sculpted sneakers in bottom bay + 1 pair on floor right in front of closet
  function createSculptedSneaker(upperColor, soleColor) {
    const sg = new THREE.Group();
    const soleMat = new THREE.MeshStandardMaterial({ color: soleColor || '#f8fafc', roughness: 0.48 });
    const upMat = new THREE.MeshStandardMaterial({ color: upperColor, roughness: 0.62 });

    const sole = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.2, 23, 16), soleMat);
    sole.rotation.z = Math.PI / 2;
    sole.scale.set(0.28, 1, 0.92);
    sole.position.set(0, 1.4, 0);
    sole.castShadow = true;

    const vamp = new THREE.Mesh(new THREE.SphereGeometry(4.1, 16, 12), upMat);
    vamp.scale.set(2.5, 0.85, 0.88);
    vamp.position.set(-1.5, 3.6, 0);
    vamp.castShadow = true;

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.8, 5.5, 16), upMat);
    collar.position.set(-5.8, 5.5, 0);
    collar.castShadow = true;

    sg.add(sole, vamp, collar);
    return sg;
  }

  [
    ['#18181b', '#f8fafc'],
    ['#f8fafc', '#e2e8f0'],
    ['#1e293b', '#f8fafc'],
    ['#d6d3d1', '#fafaf9'],
    ['#0f172a', '#f8fafc'],
    ['#e7e5e4', '#ffffff']
  ].forEach(([uCol, sCol], idx) => {
    const sz = 212 + idx * 21.5;
    for (let side = 0; side < 2; side++) {
      const snk = createSculptedSneaker(uCol, sCol);
      snk.position.set(-25, 12.1, sz + side * 8.8);
      snk.rotation.y = (idx % 2 === 0 ? 0.04 : -0.05);
      closetProps.add(snk);
    }
  });

  // Top loft instrument/luggage bags
  const topCase = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 8.5, 118, 20),
    new THREE.MeshStandardMaterial({ color: '#14161b', roughness: 0.72 })
  );
  topCase.rotation.x = Math.PI / 2;
  topCase.scale.set(1.5, 0.65, 1);
  topCase.position.set(-28, 215.0, 276);
  topCase.castShadow = true;
  closetProps.add(topCase);

  // ---------------------------------------------------------------------------
  // 7. REAL-TIME PLANAR MIRROR & SMART WALL CUTAWAY
  // ---------------------------------------------------------------------------
  const mirrorReflectMat = new THREE.Matrix4();
  const mirrorLookTarget = new THREE.Vector3();
  const mirrorReflTarget = new THREE.Vector3();
  const mirrorReflPos = new THREE.Vector3();
  const mirrorUp = new THREE.Vector3();

  function renderMirrorReflection(renderer, selBoxHelper) {
    if (!mirrorGlass.visible || mirrorShaderMat.uniforms.uOpacity.value < 0.08) return;
    if (mirrorPlane.distanceToPoint(camera.position) <= 1.0) return;

    const nx = mirrorNormal.x, ny = mirrorNormal.y, nz = mirrorNormal.z;
    const d = mirrorPlane.constant;

    mirrorReflectMat.set(
      1 - 2 * nx * nx, -2 * nx * ny,     -2 * nx * nz,     -2 * d * nx,
      -2 * nx * ny,     1 - 2 * ny * ny, -2 * ny * nz,     -2 * d * ny,
      -2 * nx * nz,    -2 * ny * nz,      1 - 2 * nz * nz, -2 * d * nz,
      0,                0,                0,                1
    );

    mirrorReflPos.copy(camera.position).applyMatrix4(mirrorReflectMat);
    camera.getWorldDirection(mirrorLookTarget).add(camera.position);
    mirrorReflTarget.copy(mirrorLookTarget).applyMatrix4(mirrorReflectMat);
    mirrorUp.copy(camera.up).transformDirection(mirrorReflectMat);

    mirrorCam.fov = camera.fov;
    mirrorCam.aspect = camera.aspect;
    mirrorCam.near = camera.near;
    mirrorCam.far = camera.far;
    mirrorCam.updateProjectionMatrix();
    mirrorCam.position.copy(mirrorReflPos);
    mirrorCam.up.copy(mirrorUp);
    mirrorCam.lookAt(mirrorReflTarget);

    const prevColVis = colFrontMesh.visible;
    const prevHelperVis = selBoxHelper ? selBoxHelper.visible : false;
    const prevFloorReflVis = floorReflector.visible;
    mirrorGroup.visible = false;
    colFrontMesh.visible = false;
    floorReflector.visible = false;
    if (selBoxHelper) selBoxHelper.visible = false;

    const saved = cutawaySegments.map((seg) => ({
      vis: seg.meshes.map((m) => m.visible),
      op: seg.mats.map((m) => m.opacity),
      dw: seg.mats.map((m) => m.depthWrite)
    }));
    cutawaySegments.forEach((seg) => {
      if (!seg.isColumn) {
        seg.meshes.forEach((m, idx) => {
          if (ledFixtures.some((lf) => lf.halo === m)) return;
          m.visible = true;
          if (seg.mats[idx]) {
            seg.mats[idx].opacity = 1.0;
            seg.mats[idx].depthWrite = true;
          }
        });
      }
    });

    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(mirrorRT);
    renderer.clear();
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.autoUpdate = prevShadowAuto;

    cutawaySegments.forEach((seg, si) => {
      seg.meshes.forEach((m, mi) => { m.visible = saved[si].vis[mi]; });
      seg.mats.forEach((m, mi) => {
        m.opacity = saved[si].op[mi];
        if (saved[si].dw[mi] !== undefined) m.depthWrite = saved[si].dw[mi];
      });
    });
    mirrorGroup.visible = true;
    colFrontMesh.visible = prevColVis;
    floorReflector.visible = prevFloorReflVis;
    if (selBoxHelper) selBoxHelper.visible = prevHelperVis;
  }

  let cutawayMode = 'auto';
  let photoMode = true;
  const toCam = new THREE.Vector3();
  const camDir = new THREE.Vector3();

  function updateSmartCutaway(immediate = false) {
    const seenMats = new Set();
    let anyChanging = false;
    camera.getWorldDirection(camDir);
    const isPlanOverhead = cutawayMode === 'auto' && camDir.y < -0.82;
    floorReflector.visible = photoMode && !isPlanOverhead;

    for (let i = 0; i < cutawaySegments.length; i++) {
      const seg = cutawaySegments[i];
      let targetOpacity = 1.0;

      if (cutawayMode === 'abierto') {
        if (seg.isCeiling) {
          targetOpacity = 0.0;
        } else {
          toCam.subVectors(camera.position, seg.mid);
          if (toCam.dot(seg.normal) < 40) targetOpacity = 0.0;
        }
      } else if (cutawayMode === 'auto') {
        if (seg.isCeiling) {
          targetOpacity = (camera.position.y > H + 8 || isPlanOverhead) ? 0.0 : 1.0;
        } else if (!isPlanOverhead) {
          toCam.subVectors(camera.position, seg.mid);
          if (toCam.dot(seg.normal) < -6) targetOpacity = 0.0;
        }
      }

      for (let m = 0; m < seg.mats.length; m++) {
        const mat = seg.mats[m];
        const mesh = seg.meshes[m];
        const haloOwner = mesh ? ledFixtures.find((lf) => lf.halo === mesh) : null;
        const goalOp = haloOwner
          ? (haloOwner.enabled && photoMode ? targetOpacity * 0.24 : 0.0)
          : targetOpacity;

        if (!seenMats.has(mat)) {
          seenMats.add(mat);
          const prevOp = mat.opacity;
          const diff = Math.abs(goalOp - prevOp);
          if (immediate || diff < 0.015) {
            mat.opacity = goalOp;
          } else {
            mat.opacity = prevOp + (goalOp - prevOp) * 0.65;
            anyChanging = true;
          }
          if (!haloOwner && typeof mat.transparent === 'boolean' && !mat.isShaderMaterial) {
            const wantTrans = mat.opacity < 0.995;
            if (mat.transparent !== wantTrans) {
              mat.transparent = wantTrans;
              mat.needsUpdate = true;
            }
          }
          mat.depthWrite = haloOwner ? false : mat.opacity > 0.45;
        }

        if (mesh) {
          if (haloOwner) {
            mesh.visible = photoMode && haloOwner.enabled && mat.opacity > 0.02;
          } else {
            mesh.visible = mat.opacity > 0.03;
          }
        }
      }
    }
    return anyChanging;
  }

  function setWallTint(hex) {
    wallMaterials.forEach((m) => m.color.set(hex));
  }

  function setRenderQualityMode(isPhoto) {
    photoMode = isPhoto;
    camera.getWorldDirection(camDir);
    floorReflector.visible = isPhoto && !(cutawayMode === 'auto' && camDir.y < -0.82);
    matFloor.clearcoat = isPhoto ? 0.34 : 0.0;
    matFloor.clearcoatRoughness = 0.32;
    matFloor.normalScale.set(isPhoto ? 0.45 : 0.0, isPhoto ? 0.45 : 0.0);
    matCeramic.clearcoat = isPhoto ? 0.28 : 0.0;
    matCeramic.normalScale.set(isPhoto ? 0.45 : 0.0, isPhoto ? 0.45 : 0.0);
    doorMat.clearcoat = isPhoto ? 0.18 : 0.0;
    wallMaterials.forEach((m) => {
      m.normalScale.set(isPhoto ? 0.28 : 0.0, isPhoto ? 0.28 : 0.0);
    });
    ledFixtures.forEach((lf) => {
      lf.halo.visible = isPhoto && lf.enabled;
    });
  }

  function resizeMirror(w, h) {
    mirrorRT.setSize(
      Math.min(384, Math.max(256, Math.floor(w * 0.40))),
      Math.min(512, Math.max(320, Math.floor(h * 0.55)))
    );
  }

  return {
    shellGroup,
    floorReflector,
    ledFixtures,
    cutawaySegments,
    get cutawayMode() { return cutawayMode; },
    set cutawayMode(v) { cutawayMode = v; },
    renderMirrorReflection,
    updateSmartCutaway,
    setWallTint,
    setRenderQualityMode,
    resizeMirror
  };
}
