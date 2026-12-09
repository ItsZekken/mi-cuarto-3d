import * as THREE from 'three';
import { H, WALL_T, DOOR_GEOM, HALLWAY_GEOM, ROCKER_SPAWN, HOUSE_LAYOUT } from './constants.js';
import {
  makeVenetianPlasterOrangePBR,
  makeKitchenTilePBR,
  makeKitchenCenefaPBR,
  makeGoldenShagRugPBR,
  makeBlueVelvetSofaPBR,
  makeWovenCostenaFiberTex,
  makeSunflowersPaintingPBR,
  makeModernAbstractPaintingPBR,
  makeTranslucentCurtainTex,
  makeReindeerPillowPBR,
  makeContactShadowTex,
  getFabricWeaveNormalMap,
  makeStoneFachaletaTilePBR,
  makePatioBeigeTilePBR,
  makeWovenBasketLatticePBR,
  makeOvercastLiminalSkyTex
} from './textures.js';
import { mergeStaticGeometries } from './optimizer.js';

// =============================================================================
// LIMINAL OVERCAST-AFTERNOON HOUSE EXTENSION (Visible ONLY in Play Mode "Habitar")
// Photorealistically calibrated to the user's real reference photos:
//   - Sala/Comedor: off-white plaster walls, 60x60 glossy ivory porcelain tiles,
//     muted golden-ochre damask curtains, royal-cobalt channel-tufted chaise
//     sectional with mustard & reindeer pillows + plush puppy + pet doghouse +
//     boombox side table, antique-bronze golden shag rug, 4-leg twin-lobe black
//     & clear glass coffee table with gold ornaments, modern 3-panel abstract
//     painting behind the sofa, vertical portrait sunflowers painting on the
//     opposite parallel wall (Z = 462), espresso wood + glossy glass dining set,
//     and structurally exact coastal wooden rocking chair (mecedora costeña).
//   - 30 cm matte aged golden-ochre Venetian-plaster divider wall with pass-through.
//   - Kitchen: pale warm-grey 28x40 vertical tiles + terracotta/espresso square
//     cenefa, Haceb matte-black top-freezer fridge with chrome vertical handle
//     bars & water dispenser, 4-burner stove, sink, microwave, air fryers & blender.
// =============================================================================

export function buildLiminalHouse(scene, { plasterClean, floorPBR, doorPBR }) {
  const houseGroup = new THREE.Group();
  houseGroup.name = 'liminal_rest_of_house';
  houseGroup.visible = false;
  houseGroup.userData.skipMirror = true;
  houseGroup.userData.skipReflectorLayer = true;
  scene.add(houseGroup);

  const interactables = [];
  function tagInteract(obj, id, extra = null) {
    if (!obj) return;
    obj.traverse((c) => {
      if (c.isMesh) {
        c.userData.interactable = id;
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
        if (extra) Object.assign(c.userData, extra);
      }
    });
    interactables.push(obj);
  }

  // ---------------------------------------------------------------------------
  // 1. SHARED PHOTOREALISTIC PROCEDURAL MATERIALS (Desaturated real-world PBR)
  // ---------------------------------------------------------------------------
  const fabricNormal = getFabricWeaveNormalMap();
  const venetianOchre = makeVenetianPlasterOrangePBR(2.0, 1.5);
  const kitchenTile = makeKitchenTilePBR(1.0, 1.0);
  const stoneFachaleta = makeStoneFachaletaTilePBR(1.0, 1.0);
  const patioBeigeTile = makePatioBeigeTilePBR(1.0, 1.0);
  const kitchenCenefaPBR = makeKitchenCenefaPBR(6.0);
  const goldenRugPBR = makeGoldenShagRugPBR();
  const blueSofaPBR = makeBlueVelvetSofaPBR(2.4, 2.4);
  const wovenFiber = makeWovenCostenaFiberTex();
  const sunflowersPBR = makeSunflowersPaintingPBR();
  const modernAbstractPBR = makeModernAbstractPaintingPBR();
  const curtainTex = makeTranslucentCurtainTex();
  const reindeerPBR = makeReindeerPillowPBR();
  const contactShadowTex = makeContactShadowTex();

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false
  });
  function addContactShadow(cx, cz, w, d, opacity = 0.52, rotY = 0) {
    const mat = opacity === 0.52 ? contactShadowMat : contactShadowMat.clone();
    if (opacity !== 0.52) mat.opacity = opacity;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.set(-Math.PI / 2, rotY, 0, 'YXZ');
    m.position.set(cx, 0.08, cz);
    houseGroup.add(m);
    return m;
  }

  const whiteWallMat = new THREE.MeshStandardMaterial({
    color: '#e5e3de',
    map: plasterClean.map,
    normalMap: plasterClean.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.94,
    metalness: 0.0
  });
  const ceilMat = new THREE.MeshStandardMaterial({ color: '#e6e5e0', roughness: 0.96 });
  const baseboardMat = new THREE.MeshStandardMaterial({ color: '#d4d0c7', roughness: 0.42 });
  // Exact same large-format square porcelain floor tiles as the bedroom (world-space X,Z UVs = seamless grout continuity across the entire house!)
  const floorTileMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: floorPBR.map,
    normalMap: floorPBR.normalMap,
    normalScale: new THREE.Vector2(0.52, 0.52),
    roughnessMap: floorPBR.roughnessMap || null,
    aoMap: floorPBR.aoMap || null,
    aoMapIntensity: 0.55,
    roughness: floorPBR.roughnessMap ? 1.0 : 0.85,
    metalness: 0.02,
    clearcoat: 0.34,
    clearcoatRoughness: 0.32,
    envMapIntensity: 0.48
  });
  const bathFloorMat = floorTileMat;
  // Patio 30x30 cm square warm beige ceramic floor tiles (world-space X,Z UVs / 60 cm = 30x30 cm tiles!)
  const patioFloorMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: patioBeigeTile.map,
    normalMap: patioBeigeTile.normalMap,
    normalScale: new THREE.Vector2(0.40, 0.40),
    roughness: 0.62,
    metalness: 0.02,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42
  });

  // Burnished golden-ochre Venetian plaster (real spatula sheen variation via ORM roughnessMap + normalMap)
  const venetianOrangeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: venetianOchre.map,
    normalMap: venetianOchre.normalMap,
    normalScale: new THREE.Vector2(0.36, 0.36),
    roughnessMap: venetianOchre.roughnessMap || null,
    aoMap: venetianOchre.aoMap || null,
    aoMapIntensity: 0.42,
    roughness: venetianOchre.roughnessMap ? 1.0 : 0.86,
    metalness: 0.0
  });

  // Vertical ceramic tiles 28x40 cm (shared realistic format in Kitchen & Bathroom via world-space UVs)
  const kitchenWallTileMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: kitchenTile.map,
    normalMap: kitchenTile.normalMap,
    normalScale: new THREE.Vector2(0.50, 0.50),
    roughnessMap: kitchenTile.roughnessMap || null,
    aoMap: kitchenTile.aoMap || null,
    aoMapIntensity: 0.55,
    roughness: kitchenTile.roughnessMap ? 1.0 : 0.28,
    clearcoat: 0.42,
    clearcoatRoughness: 0.20
  });
  const cenefaMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: kitchenCenefaPBR.map,
    normalMap: kitchenCenefaPBR.normalMap,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: kitchenCenefaPBR.roughnessMap || null,
    aoMap: kitchenCenefaPBR.aoMap || null,
    aoMapIntensity: 0.50,
    roughness: kitchenCenefaPBR.roughnessMap ? 1.0 : 0.26,
    clearcoat: 0.42
  });

  const bathTileMat = new THREE.MeshPhysicalMaterial({
    color: '#e6eaec',
    map: kitchenTile.map,
    normalMap: kitchenTile.normalMap,
    normalScale: new THREE.Vector2(0.46, 0.46),
    roughnessMap: kitchenTile.roughnessMap || null,
    aoMap: kitchenTile.aoMap || null,
    aoMapIntensity: 0.50,
    roughness: kitchenTile.roughnessMap ? 1.0 : 0.28,
    clearcoat: 0.42
  });

  // Cerámica San Lorenzo stacked-stone fachaleta wall tile (Pasillo lavandería & Patio walls)
  const stoneFachaletaMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: stoneFachaleta.map,
    normalMap: stoneFachaleta.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.78,
    metalness: 0.02
  });

  // Deep royal-cobalt velvet microfiber sofa — Nano Banana 3 WebP PBR + Packed ORM
  const blueSofaMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: blueSofaPBR.map,
    normalMap: blueSofaPBR.normalMap || fabricNormal,
    normalScale: new THREE.Vector2(0.52, 0.52),
    roughnessMap: blueSofaPBR.roughnessMap || null,
    aoMap: blueSofaPBR.aoMap || null,
    aoMapIntensity: 0.50,
    roughness: blueSofaPBR.roughnessMap ? 1.0 : 0.88,
    sheen: 0.65,
    sheenColor: new THREE.Color('#3b6fa8'),
    sheenRoughness: 0.68
  });
  const petrolChairCushionMat = new THREE.MeshPhysicalMaterial({
    color: '#1a496f',
    normalMap: fabricNormal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.86,
    sheen: 0.55,
    sheenColor: new THREE.Color('#3c789e'),
    sheenRoughness: 0.70
  });
  const blackWoodMat = new THREE.MeshStandardMaterial({
    color: '#1e1a18',
    roughness: 0.38,
    metalness: 0.04
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#cfd5dc',
    roughness: 0.20,
    metalness: 0.88
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#dfe5ec',
    roughness: 0.12,
    metalness: 0.94
  });
  const antiqueGoldMat = new THREE.MeshStandardMaterial({
    color: '#b49244',
    roughness: 0.30,
    metalness: 0.78
  });
  const whiteAlumMat = new THREE.MeshStandardMaterial({
    color: '#e5e8eb',
    roughness: 0.36,
    metalness: 0.42
  });
  const blackAlumMat = new THREE.MeshStandardMaterial({
    color: '#1a1c20',
    roughness: 0.40,
    metalness: 0.48
  });
  const frostedGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#c9d2dc',
    emissive: '#a6b0bc',
    emissiveIntensity: 0.18,
    roughness: 0.44,
    transparent: true,
    opacity: 0.74
  });
  const clearGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#d4e4e2',
    roughness: 0.05,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.26,
    depthWrite: false
  });
  const blackOpaqueGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#0b0d10',
    roughness: 0.06,
    metalness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06
  });
  const porcelainMat = new THREE.MeshPhysicalMaterial({
    color: '#eceee9',
    roughness: 0.18,
    clearcoat: 0.60,
    clearcoatRoughness: 0.14
  });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#c4e0ee',
    roughness: 0.08,
    transparent: true,
    opacity: 0.54,
    depthWrite: false
  });

  // ---------------------------------------------------------------------------
  // 2. FLOORS, CEILINGS & WHITE STRUCTURAL ENVELOPE
  // ---------------------------------------------------------------------------
  function applyWorldXZFloorUVs(geo) {
    const posAttr = geo.attributes.position;
    const uvAttr = geo.attributes.uv;
    if (!posAttr || !uvAttr) return geo;
    for (let i = 0; i < posAttr.count; i++) {
      uvAttr.setXY(i, posAttr.getX(i), posAttr.getZ(i));
    }
    uvAttr.needsUpdate = true;
    return geo;
  }

  function applyWorldWallTileUVs(geo, uScale = 64, vScale = 84) {
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const uvAttr = geo.attributes.uv;
    if (!posAttr || !normAttr || !uvAttr) return geo;
    for (let i = 0; i < posAttr.count; i++) {
      const nx = Math.abs(normAttr.getX(i));
      const horiz = nx > 0.5 ? posAttr.getZ(i) : posAttr.getX(i);
      uvAttr.setXY(i, horiz / uScale, posAttr.getY(i) / vScale);
    }
    uvAttr.needsUpdate = true;
    return geo;
  }

  const floorParts = [
    // Main corridor (X = -775..385, Z = 361.8..462)
    { geo: new THREE.PlaneGeometry(1160, 100.4), pos: [-195, 0.02, 411.9], rot: [-Math.PI / 2, 0, 0] },
    // Sala/Comedor floor (X = -775..-470, Z = 0..361.8)
    { geo: new THREE.PlaneGeometry(305, 362), pos: [-622.5, 0.02, 180.9], rot: [-Math.PI / 2, 0, 0] },
    // Kitchen floor (X = -440..-295, Z = 0..361.8)
    { geo: new THREE.PlaneGeometry(145, 362), pos: [-367.5, 0.02, 180.9], rot: [-Math.PI / 2, 0, 0] },
    // Cuarto 1 floor (X = -295..-53, Z = 0..361.8)
    { geo: new THREE.PlaneGeometry(242, 362), pos: [-174, 0.02, 180.9], rot: [-Math.PI / 2, 0, 0] },
    // Bedroom doorway throat continuation (X = 143..225, Z = 350.8..362.5)
    { geo: new THREE.PlaneGeometry(82, 12.2), pos: [184, 0.03, 356.5], rot: [-Math.PI / 2, 0, 0] },
    // Pasillo hacia el baño (Lavandería) + Baño (X = 241.5..385, Z = 0..361.8)
    { geo: new THREE.PlaneGeometry(144, 362), pos: [313.5, 0.03, 180.9], rot: [-Math.PI / 2, 0, 0] },
    // Cuarto 3 dim floor (X = 385..545, Z = 0..361.8)
    { geo: new THREE.PlaneGeometry(160, 362), pos: [465, 0.01, 180.9], rot: [-Math.PI / 2, 0, 0] }
  ];
  const mainFloorMesh = new THREE.Mesh(applyWorldXZFloorUVs(mergeStaticGeometries(floorParts)), floorTileMat);
  mainFloorMesh.receiveShadow = true;
  houseGroup.add(mainFloorMesh);

  // Patio 30x30 cm square beige ceramic floor tiles (X = 385..545, Z = 361.8..462)
  const patioFloorGeo = mergeStaticGeometries([
    { geo: new THREE.PlaneGeometry(160, 100.4), pos: [465, 0.02, 411.9], rot: [-Math.PI / 2, 0, 0] }
  ]);
  {
    const pAttr = patioFloorGeo.attributes.position;
    const uAttr = patioFloorGeo.attributes.uv;
    for (let i = 0; i < pAttr.count; i++) {
      // 2x2 tile texture mapped at 60 cm = exact 30x30 cm square beige tiles!
      uAttr.setXY(i, pAttr.getX(i) / 60, pAttr.getZ(i) / 60);
    }
    uAttr.needsUpdate = true;
  }
  const patioFloor = new THREE.Mesh(patioFloorGeo, patioFloorMat);
  patioFloor.receiveShadow = true;
  houseGroup.add(patioFloor);

  // Brushed aluminum threshold strip under our bedroom door
  const bedThreshold = new THREE.Mesh(new THREE.BoxGeometry(79.4, 0.35, 4.2), steelMat);
  bedThreshold.position.set(
    (DOOR_GEOM.ptLeft.x + DOOR_GEOM.ptRight.x) * 0.5,
    0.18,
    (DOOR_GEOM.ptLeft.z + DOOR_GEOM.ptRight.z) * 0.5 + 2.2
  );
  houseGroup.add(bedThreshold);

  // Continuous ceiling covering the entire house EXCEPT the open-sky Patio (X = 391..545, Z = 361.8..462)!
  const ceilParts = [
    // Corridor + Sala + Kitchen + Cuarto 1 ceiling
    { geo: new THREE.PlaneGeometry(722, 462), pos: [-414, H, 231], rot: [Math.PI / 2, 0, 0] },
    // Corridor band in front of our bedroom & laundry hallway (overlaps wall center X = 389 to seal light!)
    { geo: new THREE.PlaneGeometry(443, 114), pos: [168.5, H, 407.5], rot: [Math.PI / 2, 0, 0] },
    // Pasillo hacia el baño (Lavandería) + Baño ceiling (X: 241.5..390, Z: 0..362)
    { geo: new THREE.PlaneGeometry(149, 364), pos: [315.5, H, 181], rot: [Math.PI / 2, 0, 0] },
    // Cuarto 3 ceiling (X: 388..546, Z: 0..360)
    { geo: new THREE.PlaneGeometry(158, 360), pos: [467, H, 180], rot: [Math.PI / 2, 0, 0] }
  ];
  const ceilMesh = new THREE.Mesh(mergeStaticGeometries(ceilParts), ceilMat);
  ceilMesh.userData.isOccluder = true;
  houseGroup.add(ceilMesh);

  // ---------------------------------------------------------------------------
  // 2B. OPEN OVERCAST LATE-AFTERNOON SKY DOME + 3-STORY PATIO BUILDING FACADE
  //     Top wall (X = 385 in plan) and Right wall (Z = 361.8 in plan) rise 3 stories (~7.6 m),
  //     while Left (Z = 462) and Far-end (X = 545) remain 1-story walls open to the sky!
  // ---------------------------------------------------------------------------
  const overcastSkyTex = makeOvercastLiminalSkyTex();
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(2100, 24, 14),
    new THREE.MeshBasicMaterial({
      map: overcastSkyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false
    })
  );
  skyDome.position.set(465, 220, 412);
  skyDome.userData.isSkyDome = true;
  houseGroup.add(skyDome);

  // Overcast backdrop plane right outside Sala window so Sala curtain sees bright overcast glow
  const salaSkyBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 260),
    new THREE.MeshBasicMaterial({ color: '#d4dce4', side: THREE.DoubleSide, fog: false })
  );
  salaSkyBackdrop.rotation.y = Math.PI / 2;
  salaSkyBackdrop.position.set(-808, 128, 250);
  salaSkyBackdrop.userData.isSkyDome = true;
  houseGroup.add(salaSkyBackdrop);

  // Weathered exterior concrete/stucco for 2nd & 3rd stories rising on Top (X = 385) and Right (Z = 361.8) of Patio
  const exteriorStuccoMat = new THREE.MeshStandardMaterial({
    color: '#d8d5ce',
    map: plasterClean.map,
    normalMap: plasterClean.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.92,
    metalness: 0.0
  });
  const exteriorTrimMat = new THREE.MeshStandardMaterial({ color: '#b9b5ac', roughness: 0.86 });
  const pvcPipeMat = new THREE.MeshStandardMaterial({ color: '#9ea3a8', roughness: 0.56 });

  const UPPER_H = 530; // +2 upper stories (Floor 2 + Floor 3) rising from Y = 233 to Y = 763 cm (~3 pisos!)
  const upperBaseY = H + UPPER_H * 0.5; // 498 cm
  const upperBuildingWalls = new THREE.Mesh(
    mergeStaticGeometries([
      // TOP WALL OF PATIO IN PLAN (X = 389, Z = 354..470) rising 3 stories!
      { geo: new THREE.BoxGeometry(10, UPPER_H, 118), pos: [388, upperBaseY, 412] },
      // RIGHT WALL OF PATIO IN PLAN (Z = 358, X = 393..554) rising 3 stories!
      { geo: new THREE.BoxGeometry(162, UPPER_H, 10), pos: [474, upperBaseY, 357] },
      // Subtle exterior returns so no paper-thin edges show from steep upward angles
      { geo: new THREE.BoxGeometry(140, UPPER_H, 8), pos: [318, upperBaseY, 467] },
      { geo: new THREE.BoxGeometry(8, UPPER_H, 120), pos: [550, upperBaseY, 297] }
    ]),
    exteriorStuccoMat
  );
  upperBuildingWalls.userData.isOccluder = true;
  houseGroup.add(upperBuildingWalls);

  // Concrete floor-slab drip ledges (Floor 2, Floor 3, roof parapet) + 1-story coping caps on open-sky walls (Z=462 & X=545)
  const exteriorLedges = new THREE.Mesh(
    mergeStaticGeometries([
      // Floor 2 slab drip lip (Y = 486) on Top (X=393) & Right (Z=362)
      { geo: new THREE.BoxGeometry(6, 7, 108), pos: [394, 486, 412] },
      { geo: new THREE.BoxGeometry(158, 7, 6), pos: [471, 486, 363] },
      // Floor 3 slab drip lip (Y = 740) & roof parapet cap (Y = 765)
      { geo: new THREE.BoxGeometry(6, 7, 108), pos: [394, 740, 412] },
      { geo: new THREE.BoxGeometry(158, 7, 6), pos: [471, 740, 363] },
      { geo: new THREE.BoxGeometry(14, 6, 118), pos: [389, 765, 412] },
      { geo: new THREE.BoxGeometry(164, 6, 14), pos: [473, 765, 357] },
      // 1-story parapet coping caps atop the LEFT (Z = 462) and FAR-END (X = 545) Patio walls — open sky above!
      { geo: new THREE.BoxGeometry(162, 7, 13), pos: [471, H + 3.5, 466.5] },
      { geo: new THREE.BoxGeometry(13, 7, 112), pos: [549.5, H + 3.5, 412] }
    ]),
    exteriorTrimMat
  );
  houseGroup.add(exteriorLedges);

  // Upper-floor neighbor frosted windows & vertical rainwater PVC downspout in the 3-story Patio corner
  const upperNeighborFrames = new THREE.Mesh(
    mergeStaticGeometries([
      // 2nd & 3rd floor high windows on Right 3-story wall (Z = 362.5) echoing our ground-floor 60x30 window
      { geo: new THREE.BoxGeometry(64, 34, 3.2), pos: [492, 422, 362.5] },
      { geo: new THREE.BoxGeometry(64, 34, 3.2), pos: [492, 672, 362.5] },
      // 2nd & 3rd floor frosted stairwell/laundry windows on Top 3-story wall (X = 393.5)
      { geo: new THREE.BoxGeometry(3.2, 74, 52), pos: [393.5, 385, 416] },
      { geo: new THREE.BoxGeometry(3.2, 74, 52), pos: [393.5, 635, 416] }
    ]),
    blackAlumMat
  );
  const upperNeighborGlass = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(58, 28, 1.2), pos: [492, 422, 363.2] },
      { geo: new THREE.BoxGeometry(58, 28, 1.2), pos: [492, 672, 363.2] },
      { geo: new THREE.BoxGeometry(1.2, 68, 46), pos: [394.2, 385, 416] },
      { geo: new THREE.BoxGeometry(1.2, 68, 46), pos: [394.2, 635, 416] }
    ]),
    new THREE.MeshStandardMaterial({ color: '#58626e', roughness: 0.25, metalness: 0.35 })
  );
  // Vertical 3-story gray PVC rainwater pipe tucked in inner Patio corner (X = 395, Z = 364.5)
  const patioDownspout = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 748, 10), pos: [395.2, 374, 364.5] },
      { geo: new THREE.TorusGeometry(3.1, 0.7, 6, 12), pos: [395.2, 240, 364.5], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(3.1, 0.7, 6, 12), pos: [395.2, 480, 364.5], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(3.1, 0.7, 6, 12), pos: [395.2, 700, 364.5], rot: [Math.PI / 2, 0, 0] }
    ]),
    pvcPipeMat
  );
  houseGroup.add(upperNeighborFrames, upperNeighborGlass, patioDownspout);

  // White structural masonry walls across the house
  const doorOuterL = HALLWAY_GEOM.origin.x + HALLWAY_GEOM.doorOuterL; // ~144
  const doorOuterR = HALLWAY_GEOM.origin.x + HALLWAY_GEOM.doorOuterR; // ~224
  const wallParts = [
    // Far outer corridor & patio wall (Z = 462, X = -775..545)
    { geo: new THREE.BoxGeometry(1332, H, 10), pos: [-115, H / 2, 467] },
    // 3 protruding corridor pilasters/columns along Z = 462 (exact match to floor plan!)
    { geo: new THREE.BoxGeometry(22, H, 18), pos: [-635, H / 2, 453] },
    { geo: new THREE.BoxGeometry(22, H, 18), pos: [-340, H / 2, 453] },
    { geo: new THREE.BoxGeometry(22, H, 18), pos: [-55,  H / 2, 453] },

    // Back continuous house outer wall (Z = 0) for Sala, Cuarto 1, Baño, and Cuarto 3
    { geo: new THREE.BoxGeometry(336, H, 10), pos: [-608, H / 2, -5] },
    { geo: new THREE.BoxGeometry(246, H, 10), pos: [-174, H / 2, -5] },
    { geo: new THREE.BoxGeometry(148, H, 10), pos: [313, H / 2, -5] },
    { geo: new THREE.BoxGeometry(166, H, 10), pos: [465, H / 2, -5] },
    // Far right outer wall of Cuarto 3 & Patio (X = 545, Z = 0..462)
    { geo: new THREE.BoxGeometry(10, H, 472), pos: [550, H / 2, 231] },

    // SALA FAR-LEFT OUTER WALL (X = -775) with cutouts for:
    //   - Sole Window (Z = 148..298, Y = 92..210)
    //   - White Aluminum Front Door (Z = 338..428, Y = 0..205)
    { geo: new THREE.BoxGeometry(10, H, 152), pos: [-780, H / 2, 72] },           // Z = -4..148
    { geo: new THREE.BoxGeometry(10, 92, 150), pos: [-780, 46, 223] },           // below window
    { geo: new THREE.BoxGeometry(10, H - 210, 150), pos: [-780, 210 + (H - 210) / 2, 223] }, // above window
    { geo: new THREE.BoxGeometry(10, H, 40), pos: [-780, H / 2, 318] },          // pier between window & front door
    { geo: new THREE.BoxGeometry(10, H - 205, 90), pos: [-780, 205 + (H - 205) / 2, 383] }, // transom above front door
    { geo: new THREE.BoxGeometry(10, H, 40), pos: [-780, H / 2, 448] },          // Z = 428..468

    // CUARTO 1 corridor wall (Z = 351..361.8, X = -295..-53) with doorway cutout at X = -140..-60 (Y = 0..205)
    { geo: new THREE.BoxGeometry(155, H, 11), pos: [-217.5, H / 2, 356.3] },
    { geo: new THREE.BoxGeometry(80, H - 205, 11), pos: [-100, 205 + (H - 205) / 2, 356.3] },
    { geo: new THREE.BoxGeometry(7, H, 11), pos: [-56.5, H / 2, 356.3] },
    // Wall dividing Kitchen & Cuarto 1 (X = -295, Z = 0..351) — kitchen face gets tile liner
    { geo: new THREE.BoxGeometry(10, H, 356), pos: [-290, H / 2, 178] },
    // Wall dividing Cuarto 1 & our closet/room (X = -53, Z = 0..197.5)
    { geo: new THREE.BoxGeometry(8, H, 200), pos: [-57, H / 2, 99] },

    // Corridor exterior plaster liner along our bedroom (Z = 361.8) with doorway cutout
    { geo: new THREE.BoxGeometry(doorOuterL - (-53) - 0.5, H, 1.2), pos: [(-53 + doorOuterL - 0.5) * 0.5, H / 2, 361.6] },
    { geo: new THREE.BoxGeometry(230 - doorOuterR - 0.5, H, 1.2), pos: [(doorOuterR + 0.5 + 230) * 0.5, H / 2, 361.6] },
    { geo: new THREE.BoxGeometry(doorOuterR - doorOuterL + 1.0, H - 205, 1.2), pos: [(doorOuterL + doorOuterR) * 0.5, 205 + (H - 205) * 0.5, 361.6] },
    // Bedroom right-wall corridor corner end-cap (X = 230..241.5, Z = 351..361.8) — leaves Pasillo hacia el baño open!
    { geo: new THREE.BoxGeometry(11.5, H, 11), pos: [235.75, H / 2, 356.3] },

    // PARTITION WALL BETWEEN PASILLO HACIA EL BAÑO (Lavandería) & BAÑO (Z = 185, X = 241.5..385)
    // Solid behind washing machine (X = 241.5..314), bathroom door cutout at X = 314..380 (Y = 0..205)
    { geo: new THREE.BoxGeometry(72.5, H, 8), pos: [277.75, H / 2, 185] },
    { geo: new THREE.BoxGeometry(5, H, 8), pos: [382.5, H / 2, 185] },
    { geo: new THREE.BoxGeometry(66, H - 205, 8), pos: [347, 205 + (H - 205) * 0.5, 185] },

    // WALL SEPARATING BAÑO & PASILLO FROM CUARTO 3 (X = 385..393, Z = 0..362)
    // Solid Z = 0..276, OPEN 78 cm curtain doorway to Cuarto 3 at Z = 276..354 (Y = 0..208)
    { geo: new THREE.BoxGeometry(8, H, 276), pos: [389, H / 2, 138] },
    { geo: new THREE.BoxGeometry(8, H - 208, 78), pos: [389, 208 + (H - 208) * 0.5, 315] },
    { geo: new THREE.BoxGeometry(8, H, 8), pos: [389, H / 2, 358] },

    // WALL AT END OF MAIN CORRIDOR SEPARATING CORRIDOR & PATIO (X = 385..393, Z = 362..462)
    // Doorway cutout for Black Aluminum Patio Door at Z = 370..454 (Y = 0..205)
    { geo: new THREE.BoxGeometry(8, H, 8), pos: [389, H / 2, 366] },
    { geo: new THREE.BoxGeometry(8, H, 8), pos: [389, H / 2, 458] },
    { geo: new THREE.BoxGeometry(8, H - 205, 84), pos: [389, 205 + (H - 205) * 0.5, 412] },

    // WALL SEPARATING CUARTO 3 & PATIO (Z = 354..362, X = 393..545)
    // High 60 x 30 cm landscape window cutout at X = 462..522, Y = 175..205 (~1.9 m height, over batea edge!)
    { geo: new THREE.BoxGeometry(69, H, 8), pos: [427.5, H / 2, 358] },
    { geo: new THREE.BoxGeometry(23, H, 8), pos: [533.5, H / 2, 358] },
    { geo: new THREE.BoxGeometry(60, 175, 8), pos: [492, 87.5, 358] },
    { geo: new THREE.BoxGeometry(60, H - 205, 8), pos: [492, 205 + (H - 205) * 0.5, 358] }
  ];
  const whiteWallsMesh = new THREE.Mesh(mergeStaticGeometries(wallParts), whiteWallMat);
  whiteWallsMesh.receiveShadow = true;
  whiteWallsMesh.userData.isOccluder = true;
  houseGroup.add(whiteWallsMesh);

  // Corridor & Sala baseboards
  const bbParts = [
    { geo: new THREE.BoxGeometry(1160, 8, 1.2), pos: [-195, 4, 461.4] },
    { geo: new THREE.BoxGeometry(305, 8, 1.2), pos: [-622.5, 4, 0.6] },
    { geo: new THREE.BoxGeometry(1.2, 8, 338), pos: [-774.4, 4, 169] },
    { geo: new THREE.BoxGeometry(doorOuterL - (-53) - 1, 8, 1.2), pos: [(-53 + doorOuterL) * 0.5, 4, 362.4] },
    { geo: new THREE.BoxGeometry(155, 8, 1.2), pos: [-217.5, 4, 362.4] }
  ];
  houseGroup.add(new THREE.Mesh(mergeStaticGeometries(bbParts), baseboardMat));

  // ---------------------------------------------------------------------------
  // 3. 30 CM MATTE VENETIAN-PLASTER ORANGE DIVIDER WALL (Sala <-> Cocina)
  //    X = -470..-440 (exact 30 cm thick), Z = 0..356
  //    Side full columns + central 1.20 m counter + 30 cm top lintel (Y=203..233)
  // ---------------------------------------------------------------------------
  const dividerParts = [
    // Back full-height column (Z = 0..42, Y = 0..233)
    { geo: new THREE.BoxGeometry(30, H, 42), pos: [-455, H / 2, 21] },
    // Front/corridor full-height column (Z = 310..358, Y = 0..233)
    { geo: new THREE.BoxGeometry(30, H, 48), pos: [-455, H / 2, 334] },
    // Central counter base (Z = 42..310, Y = 0..118)
    { geo: new THREE.BoxGeometry(30, 118, 268), pos: [-455, 59, 176] },
    // Top lintel header (~30 cm tall: Y = 203..233)
    { geo: new THREE.BoxGeometry(30, 30, 268), pos: [-455, 218, 176] }
  ];
  const dividerMesh = new THREE.Mesh(mergeStaticGeometries(dividerParts), venetianOrangeMat);
  dividerMesh.receiveShadow = true;
  dividerMesh.userData.isOccluder = true;
  houseGroup.add(dividerMesh);

  // Smooth pale stone/marble pass-through counter slab top at Y = 120 cm
  const dividerCap = new THREE.Mesh(
    new THREE.BoxGeometry(33.5, 2.8, 268),
    new THREE.MeshStandardMaterial({ color: '#e6dfd4', roughness: 0.34 })
  );
  dividerCap.position.set(-455, 119.4, 176);
  houseGroup.add(dividerCap);

  // ---------------------------------------------------------------------------
  // 4. SALA / COMEDOR — LIMINAL LATE-AFTERNOON ORANGE LIVING ROOM
  // ---------------------------------------------------------------------------
  // 4A. White Aluminum Front Door (X = -775, Z = 338..428, 100% opaque solid aluminum, locked rattle)
  const frontDoorGroup = new THREE.Group();
  frontDoorGroup.position.set(-775, 0, 383);
  const frontDoorFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(5.5, 205, 4.5), pos: [0, 102.5, -43] },
      { geo: new THREE.BoxGeometry(5.5, 205, 4.5), pos: [0, 102.5, 43] },
      { geo: new THREE.BoxGeometry(5.5, 4.5, 90), pos: [0, 203, 0] },
      // Solid opaque white aluminum door leaf stiles, rails & recessed aluminum infill panels
      { geo: new THREE.BoxGeometry(4.2, 202, 5.5), pos: [0.6, 101, -39] },
      { geo: new THREE.BoxGeometry(4.2, 202, 5.5), pos: [0.6, 101, 39] },
      { geo: new THREE.BoxGeometry(3.2, 198, 74), pos: [0.6, 101, 0] },      // full 100% opaque white aluminum core
      { geo: new THREE.BoxGeometry(4.2, 7.0, 74), pos: [0.6, 4.5, 0] },      // bottom rail
      { geo: new THREE.BoxGeometry(4.2, 5.5, 74), pos: [0.6, 68, 0] },       // horizontal aluminum panel rail
      { geo: new THREE.BoxGeometry(4.2, 5.5, 74), pos: [0.6, 134, 0] },      // horizontal aluminum panel rail
      { geo: new THREE.BoxGeometry(4.2, 7.0, 74), pos: [0.6, 198.5, 0] }     // top rail
    ]),
    whiteAlumMat
  );
  // Subtle horizontal anodized panel grooves for crisp solid aluminum texture
  const frontDoorGrooves = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(3.6, 0.8, 72), pos: [0.6, 36, 0] },
      { geo: new THREE.BoxGeometry(3.6, 0.8, 72), pos: [0.6, 101, 0] },
      { geo: new THREE.BoxGeometry(3.6, 0.8, 72), pos: [0.6, 166, 0] }
    ]),
    new THREE.MeshStandardMaterial({ color: '#c4c9cf', roughness: 0.45, metalness: 0.35 })
  );
  const frontDoorHandlePivot = new THREE.Group();
  frontDoorHandlePivot.position.set(2.8, 98, -32);
  const frontDoorHandle = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(1.2, 16, 4.2), pos: [0, 0, 0] },
      { geo: new THREE.BoxGeometry(2.6, 2.0, 11.5), pos: [2.2, 1.5, 4.2] }
    ]),
    steelMat
  );
  frontDoorHandlePivot.add(frontDoorHandle);
  frontDoorGroup.add(frontDoorFrame, frontDoorGrooves, frontDoorHandlePivot);
  tagInteract(frontDoorGroup, 'house_front_door');
  houseGroup.add(frontDoorGroup);

  // 4B. Sole Window (X = -775, Z = 148..298, Y = 92..210) + Yellow-Orange Curtain
  const salaWindowFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(7, 4.5, 154), pos: [-775, 92, 223] },
      { geo: new THREE.BoxGeometry(7, 4.5, 154), pos: [-775, 210, 223] },
      { geo: new THREE.BoxGeometry(7, 120, 4.5), pos: [-775, 151, 148] },
      { geo: new THREE.BoxGeometry(7, 120, 4.5), pos: [-775, 151, 298] },
      { geo: new THREE.BoxGeometry(5, 116, 3.2), pos: [-775, 151, 223] },
      { geo: new THREE.BoxGeometry(11, 2.6, 156), pos: [-771, 90.5, 223] }
    ]),
    whiteAlumMat
  );
  const salaWindowGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(148, 116),
    new THREE.MeshBasicMaterial({ color: '#dde3ea', transparent: true, opacity: 0.42, side: THREE.DoubleSide })
  );
  salaWindowGlass.rotation.y = Math.PI / 2;
  salaWindowGlass.position.set(-776, 151, 223);
  houseGroup.add(salaWindowFrame, salaWindowGlass);

  // Curtain rod & glowing translucent yellow-orange curtains tinting the entire living room
  const curtainRod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 182, 10), blackAlumMat);
  curtainRod.rotation.x = Math.PI / 2;
  curtainRod.position.set(-762.5, 216, 223);
  houseGroup.add(curtainRod);

  function makePleatedCurtainGeo(widthZ, heightY) {
    const geo = new THREE.PlaneGeometry(widthZ, heightY, 20, 6);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const v = pos.getY(i);
      const depth = Math.sin((u / widthZ) * Math.PI * 10) * 3.0;
      const drape = ((heightY * 0.5 - v) / heightY) * 1.2;
      pos.setZ(i, depth + drape);
    }
    geo.computeVertexNormals();
    return geo;
  }

  const salaCurtainMat = new THREE.MeshStandardMaterial({
    color: '#d4bd86',
    map: curtainTex,
    emissive: '#b88e42',
    emissiveIntensity: 0.24,
    roughness: 0.92,
    side: THREE.DoubleSide
  });
  const salaCurtainGroup = new THREE.Group();
  const salaCurtainL = new THREE.Mesh(makePleatedCurtainGeo(86, 178), salaCurtainMat);
  salaCurtainL.rotation.y = Math.PI / 2;
  salaCurtainL.position.set(-761.5, 126, 180);
  const salaCurtainR = new THREE.Mesh(makePleatedCurtainGeo(86, 178), salaCurtainMat);
  salaCurtainR.rotation.y = Math.PI / 2;
  salaCurtainR.position.set(-761.5, 126, 266);
  salaCurtainGroup.add(salaCurtainL, salaCurtainR);
  tagInteract(salaCurtainGroup, 'house_curtain_sala');
  houseGroup.add(salaCurtainGroup);

  // 4C. Antique Olive-Bronze Golden Long-Pile Shag Rug — Nano Banana 3 WebP PBR + Deep Cavity ORM
  const shagRugMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: goldenRugPBR.map,
    normalMap: goldenRugPBR.normalMap,
    normalScale: new THREE.Vector2(1.65, 1.65),
    roughnessMap: goldenRugPBR.roughnessMap || null,
    aoMap: goldenRugPBR.aoMap || null,
    aoMapIntensity: 0.82,
    roughness: goldenRugPBR.roughnessMap ? 1.0 : 0.96,
    sheen: 0.42,
    sheenColor: new THREE.Color('#c8ae6c')
  });
  const shagRug = new THREE.Mesh(new THREE.BoxGeometry(218, 2.2, 168), shagRugMat);
  shagRug.position.set(-624, 1.1, 134);
  shagRug.receiveShadow = true;
  houseGroup.add(shagRug);
  addContactShadow(-624, 134, 228, 178, 0.28);

  // 4D. Blue Velvet Chaise L-Sectional Sofa (Matched to Photo 1: vertical channel-tufted back, left 2-seat + right chaise!)
  const sofaParts = [
    // Left 2-seat bench (X = -720..-606, Z = 12..90)
    { geo: new THREE.BoxGeometry(114, 20, 74), pos: [-663, 18, 51] },       // base frame
    { geo: new THREE.BoxGeometry(110, 13, 64), pos: [-663, 34.5, 56] },     // plush seat cushion
    { geo: new THREE.BoxGeometry(16, 44, 76), pos: [-716, 36, 51], rot: [0, 0, 0.06] }, // slightly flared left arm

    // Right forward-extending chaise longue (X = -606..-530, Z = 12..166)
    { geo: new THREE.BoxGeometry(74, 20, 152), pos: [-568, 18, 90] },       // chaise base deck
    { geo: new THREE.BoxGeometry(72, 13, 146), pos: [-568, 34.5, 92] },     // plush chaise cushion
    { geo: new THREE.BoxGeometry(16, 44, 78), pos: [-526, 36, 52], rot: [0, 0, -0.06] }, // right armrest

    // Vertical channel-tufted backrest cushions (5 vertical ribs on main sofa + 3 on chaise, exact Photo 1 detail!)
    { geo: new THREE.BoxGeometry(188, 42, 14), pos: [-624, 52, 19] }        // solid rear back shell
  ];
  // 8 individual sculpted vertical channel ribs across backrest (creating real soft vertical creases!)
  for (let i = 0; i < 8; i++) {
    const rx = -700 + i * 21.6 + (i >= 5 ? 2.5 : 0);
    sofaParts.push({
      geo: new THREE.BoxGeometry(19.4, 42, 11.5),
      pos: [rx, 56, 28],
      rot: [-0.09, 0, 0]
    });
  }
  const sofaMesh = new THREE.Mesh(mergeStaticGeometries(sofaParts), blueSofaMat);
  sofaMesh.castShadow = true;
  sofaMesh.receiveShadow = true;
  houseGroup.add(sofaMesh);
  addContactShadow(-626, 56, 206, 94, 0.56);
  addContactShadow(-568, 108, 90, 156, 0.54);

  // Tapered angled dark espresso sofa feet
  const sofaFeetParts = [
    [-718, 4, 18], [-718, 4, 84], [-610, 4, 84],
    [-532, 4, 18], [-534, 4, 160], [-600, 4, 160]
  ].map((p) => ({ geo: new THREE.CylinderGeometry(2.6, 1.7, 9, 8), pos: p }));
  houseGroup.add(new THREE.Mesh(mergeStaticGeometries(sofaFeetParts), blackWoodMat));

  // Photo 1 Sofa Accessories: 2 Mustard-Gold Velvet Pillows + 1 White/Red Reindeer Pillow + Cream Plush Puppy in Pink Vest!
  const mustardPillowMat = new THREE.MeshPhysicalMaterial({
    color: '#9e7216',
    normalMap: fabricNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.86,
    sheen: 0.55,
    sheenColor: new THREE.Color('#c89c36')
  });
  const reindeerPillowMat = new THREE.MeshStandardMaterial({
    map: reindeerPBR.map,
    normalMap: reindeerPBR.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.86
  });
  const pillowGeo = new THREE.BoxGeometry(34, 32, 10);
  const pMustard1 = new THREE.Mesh(pillowGeo, mustardPillowMat);
  pMustard1.position.set(-694, 54, 40);
  pMustard1.rotation.set(-0.22, 0.36, 0.14);
  const pMustard2 = new THREE.Mesh(pillowGeo, mustardPillowMat);
  pMustard2.position.set(-672, 53, 44);
  pMustard2.rotation.set(-0.20, 0.22, 0.08);
  const pReindeer = new THREE.Mesh(new THREE.BoxGeometry(33, 31, 10), reindeerPillowMat);
  pReindeer.position.set(-645, 53, 46);
  pReindeer.rotation.set(-0.18, -0.06, 0.12);
  houseGroup.add(pMustard1, pMustard2, pReindeer);

  // Cute cream plush puppy with brown floppy ears & pink vest sitting on the chaise (Photo 1!)
  const puppyGroup = new THREE.Group();
  puppyGroup.position.set(-560, 41, 46);
  puppyGroup.rotation.y = -0.14;
  const plushCreamMat = new THREE.MeshStandardMaterial({ color: '#ddd5c7', roughness: 0.95 });
  const plushBrownMat = new THREE.MeshStandardMaterial({ color: '#4c2f1d', roughness: 0.92 });
  const plushPinkMat = new THREE.MeshStandardMaterial({ color: '#be4f7e', roughness: 0.88 });
  puppyGroup.add(
    new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.SphereGeometry(9.2, 12, 10), pos: [0, 21, 1] },            // head
        { geo: new THREE.SphereGeometry(4.4, 10, 8), pos: [0, 18.5, 9.2], scale: [1.15, 0.82, 0.9] }, // muzzle
        { geo: new THREE.SphereGeometry(5.2, 10, 8), pos: [-8.2, 4.5, 7.5], scale: [0.9, 0.75, 1.35] }, // paw L
        { geo: new THREE.SphereGeometry(5.2, 10, 8), pos: [8.2, 4.5, 7.5], scale: [0.9, 0.75, 1.35] },  // paw R
        { geo: new THREE.SphereGeometry(3.8, 10, 8), pos: [-9.2, 12, 3.2] },        // arm L
        { geo: new THREE.SphereGeometry(3.8, 10, 8), pos: [9.2, 12, 3.2] }          // arm R
      ]),
      plushCreamMat
    ),
    new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.SphereGeometry(4.6, 10, 8), pos: [-9.2, 20.5, 0.5], scale: [0.55, 1.45, 0.85], rot: [0, 0, 0.28] },
        { geo: new THREE.SphereGeometry(4.6, 10, 8), pos: [9.2, 20.5, 0.5], scale: [0.55, 1.45, 0.85], rot: [0, 0, -0.28] },
        { geo: new THREE.SphereGeometry(2.1, 8, 8), pos: [0, 19.6, 13.0], scale: [1.2, 0.8, 0.8] } // nose
      ]),
      plushBrownMat
    ),
    new THREE.Mesh(new THREE.CylinderGeometry(7.8, 9.6, 14, 12), plushPinkMat).translateY(9.2)
  );
  houseGroup.add(puppyGroup);

  // White/grey plastic pet doghouse tucked left of the blue sofa (Photo 1!)
  const doghouseGroup = new THREE.Group();
  doghouseGroup.position.set(-751, 0, 58);
  const dogPlasticMat = new THREE.MeshStandardMaterial({ color: '#c4c7cb', roughness: 0.62 });
  const dogRoofMat = new THREE.MeshStandardMaterial({ color: '#a8acb2', roughness: 0.58 });
  doghouseGroup.add(
    new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(42, 40, 52), pos: [0, 20, -2] },
        { geo: new THREE.BoxGeometry(10, 36, 4), pos: [-16, 18, 25] },
        { geo: new THREE.BoxGeometry(10, 36, 4), pos: [16, 18, 25] },
        { geo: new THREE.BoxGeometry(42, 10, 4), pos: [0, 35, 25] }
      ]),
      dogPlasticMat
    ),
    new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(27, 2.8, 58), pos: [-11.5, 45, 0], rot: [0, 0, 0.44] },
        { geo: new THREE.BoxGeometry(27, 2.8, 58), pos: [11.5, 45, 0], rot: [0, 0, -0.44] }
      ]),
      dogRoofMat
    ),
    // Soft pink pet cushion inside opening
    new THREE.Mesh(
      new THREE.BoxGeometry(26, 4.5, 36),
      new THREE.MeshStandardMaterial({ color: '#b44878', roughness: 0.94 })
    ).translateY(3.2).translateZ(8)
  );
  houseGroup.add(doghouseGroup);
  addContactShadow(-751, 58, 50, 64, 0.48);

  // Small dark espresso round side table + black stereo boombox right of the chaise (Photo 1 & 2!)
  const stereoGroup = new THREE.Group();
  stereoGroup.position.set(-498, 0, 46);
  stereoGroup.add(
    new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(23, 23, 2.6, 20), pos: [0, 47, 0] },
        { geo: new THREE.CylinderGeometry(1.8, 1.2, 46, 8), pos: [-13, 23, -10] },
        { geo: new THREE.CylinderGeometry(1.8, 1.2, 46, 8), pos: [13, 23, -10] },
        { geo: new THREE.CylinderGeometry(1.8, 1.2, 46, 8), pos: [-13, 23, 10] },
        { geo: new THREE.CylinderGeometry(1.8, 1.2, 46, 8), pos: [13, 23, 10] }
      ]),
      blackWoodMat
    ),
    // Black stereo boombox
    new THREE.Mesh(
      new THREE.BoxGeometry(32, 20, 18),
      new THREE.MeshStandardMaterial({ color: '#181a1e', roughness: 0.48, metalness: 0.2 })
    ).translateY(58.5),
    new THREE.Mesh(
      new THREE.TorusGeometry(6.2, 0.45, 8, 20),
      new THREE.MeshStandardMaterial({ color: '#8f2424', roughness: 0.4 })
    ).translateY(57).translateZ(9.2)
  );
  houseGroup.add(stereoGroup);
  addContactShadow(-498, 46, 52, 52, 0.44);

  // 4E. Two-Tier Glass Coffee Table (Matched directly to Photos 1, 2, 4:
  //     Large clear glass top oval + 4 brushed steel cylindrical legs + 2 overlapping offset opaque black glass lower ellipses + Photo 1 gold ornaments!)
  function makeEllipseSlabGeo(rx, rz, thickness) {
    const s = new THREE.Shape();
    s.absellipse(0, 0, rx, rz, 0, Math.PI * 2, false, 0);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.25,
      bevelSize: 0.25,
      bevelSegments: 2,
      curveSegments: 36
    });
    geo.rotateX(Math.PI / 2);
    return geo;
  }

  const coffeeTableGroup = new THREE.Group();
  coffeeTableGroup.position.set(-658, 2.2, 146);

  // Two overlapping offset opaque black glass ellipses forming the signature double-lobe lower tier!
  const lowerEllipseL = new THREE.Mesh(makeEllipseSlabGeo(28, 18.5, 1.2), blackOpaqueGlassMat);
  lowerEllipseL.position.set(-14, 17.0, 4.5);
  lowerEllipseL.rotation.y = 0.08;
  const lowerEllipseR = new THREE.Mesh(makeEllipseSlabGeo(28, 18.5, 1.2), blackOpaqueGlassMat);
  lowerEllipseR.position.set(14, 15.6, -4.5);
  lowerEllipseR.rotation.y = -0.08;

  const upperEllipse = new THREE.Mesh(makeEllipseSlabGeo(44, 26, 1.1), clearGlassMat);
  upperEllipse.position.y = 41.5;

  // Subtle green tempered-glass edge rim on upper clear glass ellipse
  const upperRimPts = [];
  for (let i = 0; i <= 52; i++) {
    const a = (i / 52) * Math.PI * 2;
    upperRimPts.push(new THREE.Vector3(Math.cos(a) * 44.2, 40.9, Math.sin(a) * 26.2));
  }
  const upperRim = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(upperRimPts),
    new THREE.LineBasicMaterial({ color: '#8ab0ae', transparent: true, opacity: 0.58 })
  );

  // 4 brushed silver chrome cylindrical legs piercing the 2 overlapping black glass shelves up to stainless steel pucks
  const legCoords = [
    [-33, 5], [-4, 14], [4, -14], [33, -5]
  ];
  const legParts = [];
  legCoords.forEach(([lx, lz]) => {
    legParts.push(
      { geo: new THREE.CylinderGeometry(2.1, 2.1, 40.8, 16), pos: [lx, 20.4, lz] },
      { geo: new THREE.CylinderGeometry(3.2, 3.2, 1.8, 16), pos: [lx, 16.3, lz] },
      { geo: new THREE.CylinderGeometry(3.4, 3.4, 0.9, 16), pos: [lx, 41.3, lz] }
    );
  });
  const tableLegs = new THREE.Mesh(mergeStaticGeometries(legParts), chromeMat);

  // Photo 1 Coffee Table Ornaments: Golden Yoga Figurine (left), Speckled Pink Vase + Peach-Gold Florals (center), Golden Elephant (right), White Bunny & Trinket Box (lower shelf)
  const goldOrnaments = new THREE.Mesh(
    mergeStaticGeometries([
      // Golden meditating yoga figurine (left)
      { geo: new THREE.CylinderGeometry(5.5, 6.2, 3.0, 12), pos: [-22, 43.0, 1] },
      { geo: new THREE.CylinderGeometry(2.0, 3.2, 9.5, 10), pos: [-22, 49.0, 1] },
      { geo: new THREE.SphereGeometry(2.2, 10, 8), pos: [-22, 55.6, 1] },
      // Golden ornate elephant figurine (right)
      { geo: new THREE.SphereGeometry(5.4, 12, 10), pos: [16, 48.0, 2], scale: [1.3, 0.95, 0.78] },
      { geo: new THREE.SphereGeometry(3.6, 10, 8), pos: [10.5, 51.0, 2] },
      { geo: new THREE.CylinderGeometry(1.1, 0.8, 7.5, 8), pos: [6.8, 54.0, 2], rot: [0, 0, 0.55] }, // raised trunk
      { geo: new THREE.CylinderGeometry(1.2, 1.1, 6.5, 8), pos: [12, 44.5, 0.2] },
      { geo: new THREE.CylinderGeometry(1.2, 1.1, 6.5, 8), pos: [19.5, 44.5, 0.2] },
      { geo: new THREE.CylinderGeometry(1.2, 1.1, 6.5, 8), pos: [12, 44.5, 3.8] },
      { geo: new THREE.CylinderGeometry(1.2, 1.1, 6.5, 8), pos: [19.5, 44.5, 3.8] }
    ]),
    antiqueGoldMat
  );
  const vaseMat = new THREE.MeshStandardMaterial({ color: '#c49da0', roughness: 0.44 });
  const blossomMat = new THREE.MeshStandardMaterial({ color: '#dec08e', roughness: 0.82 });
  const centerVase = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(3.2, 4.4, 15, 14), pos: [-3, 49.2, -1] },
      { geo: new THREE.SphereGeometry(5.4, 12, 10), pos: [-3, 46.5, -1], scale: [1, 1.15, 1] }
    ]),
    vaseMat
  );
  const floralTwigs = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.DodecahedronGeometry(4.5, 0), pos: [-6, 63, -2] },
      { geo: new THREE.DodecahedronGeometry(4.2, 0), pos: [1, 65, -1] },
      { geo: new THREE.DodecahedronGeometry(3.8, 0), pos: [-2, 68, 2] },
      { geo: new THREE.DodecahedronGeometry(3.4, 0), pos: [-9, 66, 1] },
      { geo: new THREE.DodecahedronGeometry(3.2, 0), pos: [5, 62, 1] }
    ]),
    blossomMat
  );
  // Lower black glass shelf ornaments: tiny white porcelain bunny + small blue-gold trinket box
  const whiteBunny = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.SphereGeometry(3.2, 10, 8), pos: [-21, 20.5, 8], scale: [0.9, 1.25, 1.1] },
      { geo: new THREE.SphereGeometry(2.3, 10, 8), pos: [-21, 25.0, 9.5] },
      { geo: new THREE.CylinderGeometry(0.6, 0.7, 3.8, 6), pos: [-22.1, 28.0, 9.2], rot: [0, 0, 0.15] },
      { geo: new THREE.CylinderGeometry(0.6, 0.7, 3.8, 6), pos: [-19.9, 28.0, 9.2], rot: [0, 0, -0.15] }
    ]),
    porcelainMat
  );
  const trinketBox = new THREE.Mesh(
    new THREE.CylinderGeometry(3.6, 3.6, 4.2, 12),
    new THREE.MeshStandardMaterial({ color: '#4c7596', roughness: 0.36, metalness: 0.25 })
  );
  trinketBox.position.set(12, 18.6, 2);

  coffeeTableGroup.add(lowerEllipseL, lowerEllipseR, upperEllipse, upperRim, tableLegs, goldOrnaments, centerVase, floralTwigs, whiteBunny, trinketBox);
  tagInteract(coffeeTableGroup, 'house_coffee_table');
  houseGroup.add(coffeeTableGroup);
  addContactShadow(-658, 146, 98, 62, 0.42);

  // 4F-1. MODERN 3-PANEL ABSTRACT CURVED PAINTING (Matched to Photo 1 — Mounted on Z = 0 wall behind the blue sofa!)
  const modernPaintingGroup = new THREE.Group();
  modernPaintingGroup.position.set(-624, 152, 2.2);
  const espressoFrameMat = new THREE.MeshStandardMaterial({ color: '#241b16', roughness: 0.52, metalness: 0.04 });
  const mw = 116;
  const mh = 80;
  const modernFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(mw + 16, 7.5, 4.0), pos: [0, mh / 2 + 3.75, 0] },
      { geo: new THREE.BoxGeometry(mw + 16, 7.5, 4.0), pos: [0, -mh / 2 - 3.75, 0] },
      { geo: new THREE.BoxGeometry(7.5, mh + 16, 4.0), pos: [-mw / 2 - 3.75, 0, 0] },
      { geo: new THREE.BoxGeometry(7.5, mh + 16, 4.0), pos: [mw / 2 + 3.75, 0, 0] },
      // Two vertical espresso inner mullion bars creating the signature 3-panel triptych frame from Photo 1!
      { geo: new THREE.BoxGeometry(2.6, mh + 1, 2.8), pos: [-mw / 6, 0, 1.1] },
      { geo: new THREE.BoxGeometry(2.6, mh + 1, 2.8), pos: [mw / 6, 0, 1.1] }
    ]),
    espressoFrameMat
  );
  const modernCanvas = new THREE.Mesh(
    new THREE.PlaneGeometry(mw, mh),
    new THREE.MeshStandardMaterial({
      map: modernAbstractPBR.map,
      normalMap: modernAbstractPBR.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: modernAbstractPBR.roughnessMap || null,
      aoMap: modernAbstractPBR.aoMap || null,
      aoMapIntensity: 0.45,
      roughness: modernAbstractPBR.roughnessMap ? 1.0 : 0.78
    })
  );
  modernCanvas.position.z = 1.0;
  modernPaintingGroup.add(modernFrame, modernCanvas);
  houseGroup.add(modernPaintingGroup);

  // 4F-2. VERTICAL PORTRAIT SUNFLOWERS ON BLUE PAINTING (Matched to Photo 2 — Mounted on the OPPOSITE PARALLEL WALL Z = 460.2 facing -Z, cleanly centered right of Pilaster 1!)
  const paintingPivot = new THREE.Group();
  paintingPivot.position.set(-562, 148, 460.2);
  paintingPivot.rotation.y = Math.PI; // Faces -Z directly across the Sala toward the blue sofa!
  const antiqueWoodMat = new THREE.MeshStandardMaterial({ color: '#422a17', roughness: 0.54, metalness: 0.08 });
  const filigreeGoldMat = new THREE.MeshStandardMaterial({ color: '#8f7238', roughness: 0.44, metalness: 0.58 });

  const pw = 66;
  const ph = 90;
  const frameOuter = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(pw + 12, 6.2, 4.0), pos: [0, ph / 2 + 3.1, 0] },
      { geo: new THREE.BoxGeometry(pw + 12, 6.2, 4.0), pos: [0, -ph / 2 - 3.1, 0] },
      { geo: new THREE.BoxGeometry(6.2, ph + 12, 4.0), pos: [-pw / 2 - 3.1, 0, 0] },
      { geo: new THREE.BoxGeometry(6.2, ph + 12, 4.0), pos: [pw / 2 + 3.1, 0, 0] },
      { geo: new THREE.BoxGeometry(pw + 4, 2.4, 5.0), pos: [0, ph / 2 + 1.0, 0.5] },
      { geo: new THREE.BoxGeometry(pw + 4, 2.4, 5.0), pos: [0, -ph / 2 - 1.0, 0.5] },
      { geo: new THREE.BoxGeometry(2.4, ph + 4, 5.0), pos: [-pw / 2 - 1.0, 0, 0.5] },
      { geo: new THREE.BoxGeometry(2.4, ph + 4, 5.0), pos: [pw / 2 + 1.0, 0, 0.5] }
    ]),
    antiqueWoodMat
  );
  const filigreeParts = [];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
    filigreeParts.push(
      { geo: new THREE.TorusGeometry(3.0, 0.8, 8, 14), pos: [sx * (pw / 2 + 3.4), sy * (ph / 2 + 3.4), 2.1] },
      { geo: new THREE.SphereGeometry(1.5, 10, 8), pos: [sx * (pw / 2 + 3.4), sy * (ph / 2 + 3.4), 2.4] }
    );
  });
  filigreeParts.push(
    { geo: new THREE.BoxGeometry(pw + 1.4, 0.9, 1.2), pos: [0, ph / 2 + 0.3, 1.7] },
    { geo: new THREE.BoxGeometry(pw + 1.4, 0.9, 1.2), pos: [0, -ph / 2 - 0.3, 1.7] },
    { geo: new THREE.BoxGeometry(0.9, ph + 1.4, 1.2), pos: [-pw / 2 - 0.3, 0, 1.7] },
    { geo: new THREE.BoxGeometry(0.9, ph + 1.4, 1.2), pos: [pw / 2 + 0.3, 0, 1.7] }
  );
  const frameFiligree = new THREE.Mesh(mergeStaticGeometries(filigreeParts), filigreeGoldMat);
  const paintingCanvas = new THREE.Mesh(
    new THREE.PlaneGeometry(pw, ph),
    new THREE.MeshStandardMaterial({
      map: sunflowersPBR.map,
      normalMap: sunflowersPBR.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: sunflowersPBR.roughnessMap || null,
      aoMap: sunflowersPBR.aoMap || null,
      aoMapIntensity: 0.45,
      roughness: sunflowersPBR.roughnessMap ? 1.0 : 0.78
    })
  );
  paintingCanvas.position.z = 1.1;
  paintingPivot.add(frameOuter, frameFiligree, paintingCanvas);
  tagInteract(paintingPivot, 'house_sunflowers');
  houseGroup.add(paintingPivot);

  // 4G. Dining Table (Matched to Photo 3 & 4: Espresso wood square-ish table + dark glossy glass plate + 4 high-back solid-panel dark wood chairs with petrol-blue cushions!)
  const diningGroup = new THREE.Group();
  diningGroup.position.set(-524, 0, 274);

  const diningWoodParts = [
    // Solid espresso wood tabletop (104 x 94 cm, Y = 72..75.6)
    { geo: new THREE.BoxGeometry(104, 3.6, 94), pos: [0, 73.8, 0] },
    { geo: new THREE.BoxGeometry(92, 6.0, 82), pos: [0, 69.2, 0] },
    // 4 clean square espresso wood legs
    { geo: new THREE.BoxGeometry(6.2, 72, 6.2), pos: [-46, 36, -41] },
    { geo: new THREE.BoxGeometry(6.2, 72, 6.2), pos: [46, 36, -41] },
    { geo: new THREE.BoxGeometry(6.2, 72, 6.2), pos: [-46, 36, 41] },
    { geo: new THREE.BoxGeometry(6.2, 72, 6.2), pos: [46, 36, 41] }
  ];
  const diningCushionParts = [];

  // 4 high-back solid-panel espresso chairs (Photo 4 design: tall solid panel backrest with clean outer rails!)
  const chairSpecs = [
    { x: 0, z: -50, rotY: 0 },
    { x: 0, z: 50, rotY: Math.PI },
    { x: -56, z: 0, rotY: Math.PI / 2 },
    { x: 56, z: 0, rotY: -Math.PI / 2 }
  ];
  chairSpecs.forEach((cs) => {
    const cCos = Math.cos(cs.rotY);
    const cSin = Math.sin(cs.rotY);
    const toW = (lx, ly, lz) => [cs.x + lx * cCos + lz * cSin, ly, cs.z - lx * cSin + lz * cCos];
    const localWood = [
      { s: [3.6, 44, 3.6], p: [-18, 22, -17] },
      { s: [3.6, 44, 3.6], p: [18, 22, -17] },
      { s: [3.8, 96, 3.6], p: [-18, 48, -19] }, // tall outer back stiles
      { s: [3.8, 96, 3.6], p: [18, 48, -19] },
      { s: [3.6, 44, 3.6], p: [-18, 22, 17] },
      { s: [3.6, 44, 3.6], p: [18, 22, 17] },
      { s: [39, 3.4, 38], p: [0, 43, 0] },
      // Solid paneled backrest (Photo 4 signature!)
      { s: [34, 48, 2.0], p: [0, 71, -19] },
      { s: [38, 4.5, 3.4], p: [0, 95, -19] }
    ];
    localWood.forEach((part) => {
      diningWoodParts.push({
        geo: new THREE.BoxGeometry(part.s[0], part.s[1], part.s[2]),
        pos: toW(part.p[0], part.p[1], part.p[2]),
        rot: [0, cs.rotY, 0]
      });
    });
    diningCushionParts.push({
      geo: new THREE.BoxGeometry(38.5, 5.2, 37.5),
      pos: toW(0, 47.0, 0.5),
      rot: [0, cs.rotY, 0]
    });
  });

  const diningWoodMesh = new THREE.Mesh(mergeStaticGeometries(diningWoodParts), blackWoodMat);
  diningWoodMesh.castShadow = true;
  diningWoodMesh.receiveShadow = true;
  diningGroup.add(diningWoodMesh);
  diningGroup.add(new THREE.Mesh(mergeStaticGeometries(diningCushionParts), petrolChairCushionMat));

  // Glossy dark tempered glass plate resting directly atop the solid black wood tabletop (non-see-through reflection!)
  const tableGlassOverlay = new THREE.Mesh(
    new THREE.BoxGeometry(105.6, 0.85, 95.6),
    new THREE.MeshPhysicalMaterial({
      color: '#1b2022',
      roughness: 0.04,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.38
    })
  );
  tableGlassOverlay.position.y = 76.0;
  diningGroup.add(tableGlassOverlay);
  houseGroup.add(diningGroup);
  addContactShadow(-532, 274, 138, 128, 0.48);

  // 4H. COMPLETELY REBUILT, STRUCTURALLY COHERENT COLOMBIAN COASTAL ROCKING CHAIR (Mecedora Costeña!)
  //     Every joint connects mathematically flush, with a continuous parametric curved woven fiber sling!
  const rockerRoot = new THREE.Group();
  rockerRoot.position.set(ROCKER_SPAWN.seatPos.x, 0, ROCKER_SPAWN.seatPos.z);
  rockerRoot.rotation.y = ROCKER_SPAWN.chairRotY;

  const rockerPivot = new THREE.Group();
  rockerRoot.add(rockerPivot);

  const rockerWoodMat = new THREE.MeshStandardMaterial({
    color: '#7c5836',
    roughness: 0.52,
    metalness: 0.02
  });
  const rockerFiberMat = new THREE.MeshStandardMaterial({
    color: '#d4ba7e',
    map: wovenFiber.map,
    alphaMap: wovenFiber.alphaMap,
    alphaTest: 0.34,
    roughness: 0.80,
    side: THREE.DoubleSide
  });

  // Exact parametric spline for the continuous seat -> lumbar -> reclined backrest profile (in local YZ plane)
  // Front waterfall edge at Z = -20, Y = 40 -> rear seat fold at Z = +16, Y = 38 -> arched top crest at Z = +28, Y = 104
  const slingProfilePts = [
    new THREE.Vector3(0, 39.2, -20.0),
    new THREE.Vector3(0, 40.6, -12.0),
    new THREE.Vector3(0, 39.8, 0.0),
    new THREE.Vector3(0, 38.6, 13.5),
    new THREE.Vector3(0, 41.2, 17.5),
    new THREE.Vector3(0, 52.0, 19.8),
    new THREE.Vector3(0, 68.0, 22.4),
    new THREE.Vector3(0, 86.0, 25.4),
    new THREE.Vector3(0, 104.0, 28.4)
  ];
  const slingCurve = new THREE.CatmullRomCurve3(slingProfilePts);

  // Build exact curved woven fiber sling geometry directly from slingCurve (ZERO floating planes, ZERO protruding edges!)
  function buildParametricWovenSling(halfWidth = 21.8, segU = 12, segV = 34) {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const pt = slingCurve.getPoint(v);
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const x = (u - 0.5) * 2 * halfWidth;
        // Subtle ergonomic hammock dip (0.8 cm) in center of seat/back for realism!
        const dip = Math.sin(u * Math.PI) * 0.7;
        positions.push(x, pt.y - dip * (v < 0.45 ? 1.0 : 0.35), pt.z + dip * (v >= 0.45 ? 0.8 : 0.0));
        uvs.push(u, v * 2.2);
      }
    }
    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  const rockerWoodParts = [];
  const SIDE_X = 23.2;

  [-SIDE_X, SIDE_X].forEach((sx) => {
    // 1. Curved laminated wooden rocker runner touching floor cleanly at Y = 1.6, Z = 0
    const runnerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 11.2, -37),
      new THREE.Vector3(sx, 3.6, -19),
      new THREE.Vector3(sx, 1.6, 0),
      new THREE.Vector3(sx, 3.6, 17),
      new THREE.Vector3(sx, 12.2, 37)
    ]);
    rockerWoodParts.push({ geo: new THREE.TubeGeometry(runnerCurve, 26, 1.65, 8, false) });

    // 2. Clean turned vertical front leg from runner (Y=3.6, Z=-19) straight up to armrest bottom (Y=58.5, Z=-19)
    rockerWoodParts.push({
      geo: new THREE.CylinderGeometry(1.55, 1.75, 55.2, 10),
      pos: [sx, 31.2, -19]
    });

    // 3. Rear leg + continuous steam-bent curved side stile rising from runner (Y=3.6, Z=17) through seat fold up to top crest (Y=104, Z=28.4)
    const rearStileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 3.6, 17.0),
      new THREE.Vector3(sx, 22.0, 17.0),
      new THREE.Vector3(sx, 38.6, 17.4),
      new THREE.Vector3(sx, 58.0, 20.6),
      new THREE.Vector3(sx, 82.0, 24.6),
      new THREE.Vector3(sx, 104.2, 28.4)
    ]);
    rockerWoodParts.push({ geo: new THREE.TubeGeometry(rearStileCurve, 22, 1.65, 8, false) });

    // 4. Side seat rail rigidly joining front leg (Z=-19, Y=40) to rear stile (Z=17.4, Y=38.6) along exact sling edge
    const sideSeatCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 39.2, -20.0),
      new THREE.Vector3(sx, 40.6, -12.0),
      new THREE.Vector3(sx, 39.8, 0.0),
      new THREE.Vector3(sx, 38.6, 17.4)
    ]);
    rockerWoodParts.push({ geo: new THREE.TubeGeometry(sideSeatCurve, 12, 1.55, 8, false) });

    // 5. Flat sculpted wooden paddle armrest resting cleanly atop front post (Y=59.2, Z=-21) & pinned cleanly into rear stile (Y=58.0, Z=20.6)
    rockerWoodParts.push({
      geo: new THREE.BoxGeometry(5.2, 2.2, 43.0),
      pos: [sx, 59.0, 0.2],
      rot: [0.03, 0, 0]
    });
    // Rounded front armrest scroll tip
    rockerWoodParts.push({
      geo: new THREE.CylinderGeometry(2.6, 2.6, 2.2, 12),
      pos: [sx, 59.6, -21.2]
    });
  });

  // Cross rails, arched top crest rail & lower stretchers locking left & right frames rigidly together
  const crestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-SIDE_X, 104.2, 28.4),
    new THREE.Vector3(0, 109.5, 29.2),
    new THREE.Vector3(SIDE_X, 104.2, 28.4)
  ]);
  rockerWoodParts.push(
    { geo: new THREE.TubeGeometry(crestCurve, 16, 1.9, 8, false) },
    // Front seat waterfall rail
    { geo: new THREE.CylinderGeometry(1.5, 1.5, SIDE_X * 2, 10), pos: [0, 39.2, -20.0], rot: [0, 0, Math.PI / 2] },
    // Rear seat fold rail
    { geo: new THREE.CylinderGeometry(1.4, 1.4, SIDE_X * 2, 10), pos: [0, 38.6, 17.4], rot: [0, 0, Math.PI / 2] },
    // Lower front & rear structural stretchers
    { geo: new THREE.CylinderGeometry(1.15, 1.15, SIDE_X * 2, 8), pos: [0, 17.5, -19.0], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(1.15, 1.15, SIDE_X * 2, 8), pos: [0, 17.5, 17.0], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(1.05, 1.05, SIDE_X * 2, 8), pos: [0, 8.5, 0.0], rot: [0, 0, Math.PI / 2] }
  );

  const rockerFrameMesh = new THREE.Mesh(mergeStaticGeometries(rockerWoodParts), rockerWoodMat);
  rockerFrameMesh.castShadow = true;
  rockerFrameMesh.receiveShadow = true;
  const rockerSlingMesh = new THREE.Mesh(buildParametricWovenSling(22.4, 14, 34), rockerFiberMat);
  rockerSlingMesh.castShadow = true;
  rockerSlingMesh.receiveShadow = true;
  rockerPivot.add(rockerFrameMesh, rockerSlingMesh);
  tagInteract(rockerRoot, 'house_rocker');
  houseGroup.add(rockerRoot);
  addContactShadow(ROCKER_SPAWN.seatPos.x, ROCKER_SPAWN.seatPos.z, 62, 84, 0.40, ROCKER_SPAWN.chairRotY);

  // ---------------------------------------------------------------------------
  // 5. COCINA (X = -440..-295, Z = 0..351) — 28x40 VERTICAL TILES + 7x30 CENEFA
  // ---------------------------------------------------------------------------
  // Kitchen vertical ceramic tile liners on Back wall (Z=0) & Right wall (X=-295) — uniform 28x40 cm world UVs!
  const kWallTiles = new THREE.Mesh(
    applyWorldWallTileUVs(
      mergeStaticGeometries([
        { geo: new THREE.PlaneGeometry(145, H), pos: [-367.5, H / 2, 0.5] },
        { geo: new THREE.PlaneGeometry(351, H), pos: [-295.4, H / 2, 175.5], rot: [0, -Math.PI / 2, 0] }
      ]),
      56,
      80
    ),
    kitchenWallTileMat
  );
  kWallTiles.userData.isOccluder = true;
  houseGroup.add(kWallTiles);

  // Continuous horizontal decorative cenefa (7 cm tall x 30 cm wide tile motifs) at Y = 134 cm
  const cenefaBack = new THREE.Mesh(new THREE.PlaneGeometry(145, 7.2), cenefaMat);
  cenefaBack.position.set(-367.5, 134, 0.8);
  const cenefaRight = new THREE.Mesh(new THREE.PlaneGeometry(351, 7.2), cenefaMat);
  cenefaRight.rotation.y = -Math.PI / 2;
  cenefaRight.position.set(-295.8, 134, 175.5);
  houseGroup.add(cenefaBack, cenefaRight);

  // L-shaped kitchen counter, upper wall cabinets & granite/stone top
  const cabMat = new THREE.MeshStandardMaterial({ color: '#e6e1d8', roughness: 0.55 });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: '#c9c4bb', roughness: 0.34, metalness: 0.05 });
  const kitchenStatic = new THREE.Mesh(
    mergeStaticGeometries([
      // Main base cabinet along X = -295 (Z = 0..264)
      { geo: new THREE.BoxGeometry(56, 86, 264), pos: [-323, 43, 132] },
      // Stove return along Z = 0 (X = -440..-351, Z = 0..56)
      { geo: new THREE.BoxGeometry(89, 86, 56), pos: [-395.5, 43, 28] },
      // Upper wall cabinets above counter (Y = 166..226)
      { geo: new THREE.BoxGeometry(32, 58, 195), pos: [-311, 196, 158] },
      { geo: new THREE.BoxGeometry(88, 52, 32), pos: [-396, 199, 16] }
    ]),
    cabMat
  );
  const kitchenTops = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(58, 3.2, 266), pos: [-324, 87.6, 133] },
      { geo: new THREE.BoxGeometry(90, 3.2, 58), pos: [-395, 87.6, 29] }
    ]),
    counterTopMat
  );
  houseGroup.add(kitchenStatic, kitchenTops);

  // 4-Burner Stove (Estufa de 4 puestos) on back-right return (X = -396, Z = 29, Y = 89.2)
  const stoveGroup = new THREE.Group();
  stoveGroup.position.set(-396, 89.4, 29);
  const stoveBase = new THREE.Mesh(new THREE.BoxGeometry(58, 1.8, 48), steelMat);
  const burnerMat = new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.65, metalness: 0.4 });
  const burnerOffsets = [[-14, -11], [14, -11], [-14, 11], [14, 11]];
  const burnerParts = [];
  burnerOffsets.forEach(([bx, bz]) => {
    burnerParts.push(
      { geo: new THREE.CylinderGeometry(5.6, 6.2, 1.4, 14), pos: [bx, 1.4, bz] },
      { geo: new THREE.BoxGeometry(18, 0.9, 1.1), pos: [bx, 2.3, bz] },
      { geo: new THREE.BoxGeometry(1.1, 0.9, 18), pos: [bx, 2.3, bz] }
    );
  });
  const stoveGrates = new THREE.Mesh(mergeStaticGeometries(burnerParts), burnerMat);
  const stoveFlameMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.0 });
  const stoveFlames = new THREE.Mesh(
    mergeStaticGeometries(burnerOffsets.map(([bx, bz]) => ({
      geo: new THREE.TorusGeometry(4.8, 0.55, 6, 16),
      pos: [bx, 1.9, bz],
      rot: [Math.PI / 2, 0, 0]
    }))),
    stoveFlameMat
  );
  stoveFlames.visible = false;
  stoveGroup.add(stoveBase, stoveGrates, stoveFlames);
  tagInteract(stoveGroup, 'house_stove');
  houseGroup.add(stoveGroup);

  // Kitchen Sink + Faucet + Animated Water Stream (X = -325, Z = 128)
  const kSinkGroup = new THREE.Group();
  kSinkGroup.position.set(-325, 89.3, 128);
  const kBasin = new THREE.Mesh(new THREE.BoxGeometry(38, 1.2, 48), steelMat);
  const kBasinDark = new THREE.Mesh(new THREE.BoxGeometry(32, 0.4, 42), new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.3, metalness: 0.7 }));
  kBasinDark.position.y = 0.5;
  const kFaucet = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(1.5, 1.8, 18, 10), pos: [21, 9, 0] },
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 14, 10), pos: [14, 17, 0], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(1.0, 0.9, 4, 10), pos: [7, 15.5, 0] }
    ]),
    chromeMat
  );
  const kWaterStream = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 14.5, 8), waterMat);
  kWaterStream.position.set(7, 7.6, 0);
  kWaterStream.visible = false;
  kSinkGroup.add(kBasin, kBasinDark, kFaucet, kWaterStream);
  tagInteract(kSinkGroup, 'house_kitchen_sink');
  houseGroup.add(kSinkGroup);

  // Kitchen Counter Appliances (Matched to Photos 3 & 4: white air fryer on pass-through, black air fryer, blender, microwave)
  const microwaveGroup = new THREE.Group();
  microwaveGroup.position.set(-322, 104, 205);
  const mwBody = new THREE.Mesh(new THREE.BoxGeometry(34, 28, 46), new THREE.MeshStandardMaterial({ color: '#c8ccd0', roughness: 0.36, metalness: 0.28 }));
  const mwWindowMat = new THREE.MeshStandardMaterial({ color: '#14171d', emissive: '#e8b96a', emissiveIntensity: 0.0, roughness: 0.14 });
  const mwWindow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 18, 30), mwWindowMat);
  mwWindow.position.set(-16.8, 0, -4);
  microwaveGroup.add(mwBody, mwWindow);
  tagInteract(microwaveGroup, 'house_microwave');
  houseGroup.add(microwaveGroup);

  // Blender on main counter + white & black air fryers resting on the pass-through bar (Photos 3 & 4!)
  const applianceBlackMat = new THREE.MeshStandardMaterial({ color: '#1f2126', roughness: 0.36, metalness: 0.16 });
  const applianceWhiteMat = new THREE.MeshStandardMaterial({ color: '#dcdad5', roughness: 0.32, metalness: 0.08 });
  const counterProps = new THREE.Group();
  counterProps.add(
    // White rounded air fryer on north end of pass-through counter (Photo 4)
    new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 26, 16), applianceWhiteMat).translateX(-455).translateY(133.5).translateZ(88),
    new THREE.Mesh(new THREE.BoxGeometry(12, 14, 16), applianceBlackMat).translateX(-447).translateY(131).translateZ(88),
    // Black matte air fryer on south end of pass-through counter (Photo 4)
    new THREE.Mesh(new THREE.CylinderGeometry(12, 13, 25, 16), applianceBlackMat).translateX(-455).translateY(133).translateZ(264),
    // Blender base & glass pitcher near kitchen sink (Photos 3 & 4)
    new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.2, 12, 14), applianceBlackMat).translateX(-318).translateY(95.2).translateZ(168),
    new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5.2, 20, 14), clearGlassMat).translateX(-318).translateY(111).translateZ(168),
    new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.0, 2.2, 14), applianceBlackMat).translateX(-318).translateY(121.5).translateZ(168)
  );
  houseGroup.add(counterProps);

  // STOCK-PHOTO HACEB MATTE-BLACK TOP-FREEZER REFRIGERATOR (Matched directly to reference photo 5!)
  // Dark brushed charcoal-black steel, contoured left-side recessed pocket handle with bright chrome bars,
  // centered recessed matte-black water dispenser & tiny oval metallic brand badge on top-right!
  const fridgeGroup = new THREE.Group();
  fridgeGroup.position.set(-327, 0, 310);
  const fridgeBlackSteelMat = new THREE.MeshPhysicalMaterial({
    color: '#25272b',
    roughness: 0.34,
    metalness: 0.62,
    clearcoat: 0.38,
    clearcoatRoughness: 0.28
  });
  const fridgeRecessMat = new THREE.MeshStandardMaterial({
    color: '#141619',
    roughness: 0.50,
    metalness: 0.35
  });
  const fridgeInnerMat = new THREE.MeshStandardMaterial({
    color: '#d4e6f2',
    emissive: '#82bfe6',
    emissiveIntensity: 0.0,
    roughness: 0.52
  });

  // Hollow dark charcoal cabinet + adjustable leveling feet
  const fridgeCabinet = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(6, 174, 62), pos: [27, 89, 0] },      // rear wall
      { geo: new THREE.BoxGeometry(58, 174, 4), pos: [1, 89, -29] },     // north side
      { geo: new THREE.BoxGeometry(58, 174, 4), pos: [1, 89, 29] },      // south side
      { geo: new THREE.BoxGeometry(58, 5, 62), pos: [1, 4.5, 0] },       // bottom
      { geo: new THREE.BoxGeometry(58, 5, 62), pos: [1, 173.5, 0] },     // top
      { geo: new THREE.BoxGeometry(56, 4, 58), pos: [1, 124, 0] }        // freezer divider
    ]),
    fridgeBlackSteelMat
  );
  fridgeCabinet.castShadow = true;
  fridgeCabinet.receiveShadow = true;
  const fridgeFeet = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(2.0, 2.4, 2.6, 10), pos: [-22, 1.3, -24] },
      { geo: new THREE.CylinderGeometry(2.0, 2.4, 2.6, 10), pos: [-22, 1.3, 24] },
      { geo: new THREE.CylinderGeometry(2.0, 2.4, 2.6, 10), pos: [22, 1.3, -24] },
      { geo: new THREE.CylinderGeometry(2.0, 2.4, 2.6, 10), pos: [22, 1.3, 24] }
    ]),
    fridgeRecessMat
  );
  const fridgeBackGlow = new THREE.Mesh(new THREE.PlaneGeometry(54, 114), fridgeInnerMat);
  fridgeBackGlow.rotation.y = -Math.PI / 2;
  fridgeBackGlow.position.set(23.5, 64, 0);

  // Sparse liminal fridge contents (glass shelves, water pitcher, bottle, lonely tupperware)
  const fridgeShelves = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(46, 1.2, 54), pos: [2, 42, 0] },
      { geo: new THREE.BoxGeometry(46, 1.2, 54), pos: [2, 82, 0] }
    ]),
    clearGlassMat
  );
  const fridgeItems = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(4.6, 5.2, 22, 12), pos: [4, 94, -12] },
      { geo: new THREE.CylinderGeometry(3.2, 3.2, 20, 10), pos: [-2, 93, 14] },
      { geo: new THREE.BoxGeometry(16, 7, 14), pos: [2, 46, 6] }
    ]),
    new THREE.MeshStandardMaterial({ color: '#c4cdd6', roughness: 0.36 })
  );

  // Hinged Haceb black-steel twin doors (hinged on +Z corridor-side edge opening ~116° cleanly out of the narrow aisle!)
  const fridgeDoorPivot = new THREE.Group();
  fridgeDoorPivot.position.set(-28, 0, 30);
  const fridgeDoorLeaf = new THREE.Mesh(
    mergeStaticGeometries([
      // Main lower refrigerator door (66% height) with contoured left-side vertical bevel
      { geo: new THREE.BoxGeometry(5.2, 117, 61.5), pos: [-2.6, 62.5, -30] },
      // Top freezer door (34% height) with clean horizontal shadow gap between doors
      { geo: new THREE.BoxGeometry(5.2, 51, 61.5), pos: [-2.6, 148.5, -30] },
      // Sculpted vertical handle pocket ridge on left-side edge (facing -X -> north -Z is left side of door!)
      { geo: new THREE.BoxGeometry(1.8, 117, 11.5), pos: [-5.6, 62.5, -54.5] },
      { geo: new THREE.BoxGeometry(1.8, 51, 11.5), pos: [-5.6, 148.5, -54.5] }
    ]),
    fridgeBlackSteelMat
  );
  // Signature bright brushed chrome vertical pocket-handle trim strips + oval top-right Haceb badge (Photo 5!)
  const fridgeChromeAccents = new THREE.Mesh(
    mergeStaticGeometries([
      // Lower long vertical chrome handle strip
      { geo: new THREE.BoxGeometry(1.6, 56, 3.4), pos: [-6.4, 88, -48.2] },
      // Upper freezer chrome handle strip
      { geo: new THREE.BoxGeometry(1.6, 30, 3.4), pos: [-6.4, 142, -48.2] },
      // Tiny metallic oval diamond brand badge on top-right corner of freezer door
      { geo: new THREE.BoxGeometry(0.6, 2.2, 7.6), pos: [-5.4, 166.5, -9.5] },
      // Water dispenser paddle chrome highlight
      { geo: new THREE.BoxGeometry(0.8, 5.5, 4.4), pos: [-5.5, 102, -26] }
    ]),
    chromeMat
  );
  // Centered recessed matte-black water dispenser housing + drip tray on main door (Photo 5!)
  const fridgeDispenser = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(1.4, 24, 13.5), pos: [-5.1, 98, -26] },
      { geo: new THREE.BoxGeometry(2.8, 2.2, 12.0), pos: [-5.9, 87.2, -26] }, // drip tray lip
      { geo: new THREE.BoxGeometry(2.0, 2.6, 6.0), pos: [-5.6, 107.2, -26] }  // top spigot cap
    ]),
    fridgeRecessMat
  );

  fridgeDoorPivot.add(fridgeDoorLeaf, fridgeChromeAccents, fridgeDispenser);
  fridgeGroup.add(fridgeCabinet, fridgeFeet, fridgeBackGlow, fridgeShelves, fridgeItems, fridgeDoorPivot);
  tagInteract(fridgeGroup, 'house_fridge');
  houseGroup.add(fridgeGroup);
  addContactShadow(-327, 310, 72, 74, 0.55);

  // ---------------------------------------------------------------------------
  // 6. CUARTO 1 (Adjacent Big Bedroom, X = -295..-53) — Matte Black Door (matching Cuarto 2 default!)
  // ---------------------------------------------------------------------------
  const room1JambMat = new THREE.MeshStandardMaterial({ color: '#111317', roughness: 0.5 });
  const room1Jambs = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(2.4, 205, 11.4), pos: [-139.2, 102.5, 356.3] },
      { geo: new THREE.BoxGeometry(2.4, 205, 11.4), pos: [-60.8, 102.5, 356.3] },
      { geo: new THREE.BoxGeometry(82, 2.4, 11.4), pos: [-100, 204.2, 356.3] }
    ]),
    room1JambMat
  );
  houseGroup.add(room1Jambs);

  const room2DoorPivot = new THREE.Group();
  room2DoorPivot.position.set(-60, 0, 353);
  const room2DoorMat = new THREE.MeshPhysicalMaterial({
    color: doorPBR ? '#ffffff' : '#181a1f',
    map: doorPBR?.map || null,
    normalMap: doorPBR?.normalMap || null,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.38,
    metalness: 0.06,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.42
  });
  const room2DoorLeaf = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(79, 204, 4.4), pos: [-39.5, 102, 0] }
    ]),
    room2DoorMat
  );
  const room2GrooveMat = new THREE.MeshStandardMaterial({ color: '#0b0c0f', roughness: 0.65 });
  const room2Grooves = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(77.5, 0.75, 4.65), pos: [-39.5, 70, 0] },
      { geo: new THREE.BoxGeometry(77.5, 0.75, 4.65), pos: [-39.5, 136, 0] }
    ]),
    room2GrooveMat
  );
  const room2BrassMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.20, metalness: 0.90 });
  const room2Knob = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(3.2, 3.2, 0.8, 16), pos: [-72, 98, 2.5], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 2.2, 12), pos: [-72, 98, 3.4], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.SphereGeometry(2.4, 14, 12), pos: [-72, 98, 4.8] },
      { geo: new THREE.CylinderGeometry(3.2, 3.2, 0.8, 16), pos: [-72, 98, -2.5], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.SphereGeometry(2.4, 14, 12), pos: [-72, 98, -4.6] }
    ]),
    room2BrassMat
  );
  room2DoorPivot.add(room2DoorLeaf, room2Grooves, room2Knob);
  tagInteract(room2DoorPivot, 'house_room2_door');
  houseGroup.add(room2DoorPivot);

  // Dim silent silhouette inside Cuarto 1 (visible when door is cracked ~18°)
  const dimBedMat = new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.92 });
  const room2Interior = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(142, 48, 190), pos: [-168, 24, 102] }, // double bed
      { geo: new THREE.BoxGeometry(46, 52, 40), pos: [-266, 26, 24] },   // nightstand L
      { geo: new THREE.BoxGeometry(46, 52, 40), pos: [-78, 26, 24] },    // nightstand R
      { geo: new THREE.BoxGeometry(44, 122, 82), pos: [-270, 61, 248] }  // dresser
    ]),
    dimBedMat
  );
  houseGroup.add(room2Interior);

  // Shared helper for hanging garments on metal/plastic hangers (used in Pasillo lavandería & Patio)
  const hangerWireMat = new THREE.MeshStandardMaterial({ color: '#c8cfd6', roughness: 0.32, metalness: 0.72 });
  function makeHangingGarment(colorHex, { width = 34, length = 54, thick = 4.2, isPants = false } = {}) {
    const g = new THREE.Group();
    const hParts = [
      { geo: new THREE.CylinderGeometry(0.28, 0.28, 4.5, 6), pos: [0, -2.2, 0] },
      { geo: new THREE.CylinderGeometry(0.28, 0.28, width * 0.44, 6), pos: [-width * 0.20, -6.2, 0], rot: [0, 0, 1.15] },
      { geo: new THREE.CylinderGeometry(0.28, 0.28, width * 0.44, 6), pos: [width * 0.20, -6.2, 0], rot: [0, 0, -1.15] }
    ];
    if (isPants) {
      hParts.push({ geo: new THREE.CylinderGeometry(0.32, 0.32, width * 0.80, 6), pos: [0, -9.2, 0], rot: [0, 0, Math.PI / 2] });
    }
    const hanger = new THREE.Mesh(mergeStaticGeometries(hParts), hangerWireMat);
    const clothMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.26, 0.26),
      roughness: 0.90
    });
    const clothParts = isPants
      ? [
          { geo: new THREE.BoxGeometry(width * 0.72, length, thick), pos: [0, -9.5 - length * 0.5, 0] },
          { geo: new THREE.BoxGeometry(width * 0.70, 2.2, thick + 0.8), pos: [0, -9.5, 0] }
        ]
      : [
          // Main torso + slight shoulder slopes + hanging sleeves
          { geo: new THREE.BoxGeometry(width * 0.68, length, thick), pos: [0, -8.5 - length * 0.5, 0] },
          { geo: new THREE.BoxGeometry(width * 0.86, 8.5, thick * 0.94), pos: [0, -12.5, 0] },
          { geo: new THREE.BoxGeometry(width * 0.22, length * 0.38, thick * 0.88), pos: [-width * 0.43, -12.5 - length * 0.16, 0], rot: [0, 0, -0.18] },
          { geo: new THREE.BoxGeometry(width * 0.22, length * 0.38, thick * 0.88), pos: [width * 0.43, -12.5 - length * 0.16, 0], rot: [0, 0, 0.18] }
        ];
    const cloth = new THREE.Mesh(mergeStaticGeometries(clothParts), clothMat);
    g.add(hanger, cloth);
    return g;
  }

  // ---------------------------------------------------------------------------
  // 7. PASILLO HACIA EL BAÑO (LAVANDERÍA, X = 241.5..385, Z = 185..361.8)
  //    San Lorenzo stacked-stone fachaleta wall tiles (~48x30 cm), overhead clothes rod,
  //    2 large tank-sized hollow woven dirty-laundry baskets, and washing machine!
  // ---------------------------------------------------------------------------
  const laundryTileParts = [
    // Wall shared with our bedroom (X = 241.7, Z = 189..361.8)
    { geo: new THREE.PlaneGeometry(173, H), pos: [241.7, H / 2, 275.4], rot: [0, Math.PI / 2, 0] },
    // Bathroom partition laundry face (Z = 189.2): behind washer, above bath door, narrow right pier
    { geo: new THREE.PlaneGeometry(72.5, H), pos: [277.75, H / 2, 189.2] },
    { geo: new THREE.PlaneGeometry(66, H - 205), pos: [347, 205 + (H - 205) * 0.5, 189.2] },
    { geo: new THREE.PlaneGeometry(5, H), pos: [382.5, H / 2, 189.2] },
    // Wall shared with Cuarto 3 (X = 384.8): solid Z = 189..276, above curtain Z = 276..354, pier Z = 354..361.8
    { geo: new THREE.PlaneGeometry(87, H), pos: [384.8, H / 2, 232.5], rot: [0, -Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(78, H - 208), pos: [384.8, 208 + (H - 208) * 0.5, 315], rot: [0, -Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(8, H), pos: [384.8, H / 2, 357.9], rot: [0, -Math.PI / 2, 0] }
  ];
  const laundryTilesMesh = new THREE.Mesh(applyWorldWallTileUVs(mergeStaticGeometries(laundryTileParts), 48, 30), stoneFachaletaMat);
  laundryTilesMesh.userData.isOccluder = true;
  houseGroup.add(laundryTilesMesh);

  // 7A. Two Large Tank-Sized Hollow Woven Dirty-Laundry Baskets (Canastas tejidas huecas tipo mecedora)
  function addLaundryBasket(cx, cz, rBottom, rTop, height, bodyColor, clothColors) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const latticePBR = makeWovenBasketLatticePBR(bodyColor, 11, 5);
    const wovenShellMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: latticePBR.map,
      alphaMap: latticePBR.alphaMap,
      normalMap: latticePBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      alphaTest: 0.45,
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide
    });
    const rimMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.64, metalness: 0.05 });

    // Hollow open-weave tapered cylinder wall (openEnded = true so you see clothes right through the woven lattice!)
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBottom, height, 28, 1, true),
      wovenShellMat
    );
    shell.position.y = height * 0.5;
    shell.castShadow = true;
    shell.receiveShadow = true;

    // Molded solid base ring, reinforced top collar rim, curved side carry handles & subtle vertical ribs
    const frameParts = [
      { geo: new THREE.CylinderGeometry(rBottom, rBottom, 2.6, 24), pos: [0, 1.3, 0] },
      { geo: new THREE.TorusGeometry(rTop, 1.65, 10, 28), pos: [0, height, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(rBottom + 0.3, 1.0, 8, 24), pos: [0, 2.4, 0], rot: [Math.PI / 2, 0, 0] },
      // Two lightweight arched carry handles on opposite sides of the top rim
      { geo: new THREE.TorusGeometry(5.2, 1.0, 8, 14, Math.PI), pos: [0, height + 0.5, rTop - 0.6], rot: [0, 0, 0] },
      { geo: new THREE.TorusGeometry(5.2, 1.0, 8, 14, Math.PI), pos: [0, height + 0.5, -(rTop - 0.6)], rot: [0, 0, 0] }
    ];
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const midR = (rBottom + rTop) * 0.5;
      const tilt = Math.atan2(rTop - rBottom, height);
      frameParts.push({
        geo: new THREE.CylinderGeometry(0.65, 0.65, height, 6),
        pos: [Math.cos(ang) * midR, height * 0.5, Math.sin(ang) * midR],
        rot: [Math.sin(ang) * tilt, 0, -Math.cos(ang) * tilt]
      });
    }
    const frameMesh = new THREE.Mesh(mergeStaticGeometries(frameParts), rimMat);
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    g.add(shell, frameMesh);

    // Visible tumbled clothes stacked INSIDE the hollow woven hamper (from lower interior up to the rim!)
    const clothLayers = [
      // Lower & mid interior clothes clearly visible through the hollow diamond weave openings
      [0, 18, 0, rBottom * 0.84, 0.72, 0.1],
      [-4.2, 34, 3.8, rBottom * 0.78, 0.76, -0.3],
      [4.6, 42, -3.5, rBottom * 0.80, 0.74, 0.25],
      [-2.5, 55, -2.8, rTop * 0.76, 0.70, -0.2],
      // Upper tumbled garments resting near & slightly peeking over the rim
      [-6.5, height - 4.0, -4.5, 10.5, 0.64, 0.3],
      [6.2, height - 2.8, 4.2, 10.2, 0.68, -0.35],
      [-1.8, height - 1.5, 6.2, 9.4, 0.60, 0.45],
      [4.5, height - 4.2, -6.4, 9.0, 0.62, -0.2]
    ];
    clothLayers.forEach(([ox, oy, oz, rad, sy, rz], idx) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(rad, 12, 10),
        new THREE.MeshStandardMaterial({
          color: clothColors[idx % clothColors.length],
          normalMap: fabricNormal,
          normalScale: new THREE.Vector2(0.28, 0.28),
          roughness: 0.92
        })
      );
      m.scale.set(1.08, sy, 0.96);
      m.position.set(ox, oy, oz);
      m.rotation.set(0.18, idx * 0.85, rz);
      g.add(m);
    });
    houseGroup.add(g);
    addContactShadow(cx, cz, rTop * 2.35, rTop * 2.35, 0.44);
    return g;
  }

  // Large tank-sized hollow woven hampers (~47 cm wide x 70 cm tall, warm rattan/cream & cool stone-taupe)
  const laundryBaskets = [
    addLaundryBasket(266, 337, 19.5, 23.5, 70, '#cfc4b2', ['#3b4d63', '#d8dce2', '#272b33', '#7a5248', '#9ea6b0', '#3d4c3e']),
    addLaundryBasket(266, 284, 19.0, 23.0, 68, '#b9afa0', ['#272a30', '#5b6d82', '#d4cfc4', '#4d5d4e', '#7d4949', '#c8cdd4'])
  ];
  laundryBaskets.forEach((b, idx) => tagInteract(b, 'house_laundry_basket', { basketIdx: idx }));

  // 7B. Top-Loading Washing Machine (Lavadora) at (271, 0, 217) right next to the bathroom wall!
  const washerGroup = new THREE.Group();
  washerGroup.position.set(271, 0, 217);
  const washerWhiteMat = new THREE.MeshPhysicalMaterial({
    color: '#e7e9ec',
    roughness: 0.28,
    metalness: 0.08,
    clearcoat: 0.35,
    clearcoatRoughness: 0.24
  });
  const washerTrimMat = new THREE.MeshStandardMaterial({ color: '#b8bfc7', roughness: 0.32, metalness: 0.45 });
  const washerDarkMat = new THREE.MeshStandardMaterial({ color: '#1b1e24', roughness: 0.42, metalness: 0.22 });
  const washerGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#181e27',
    roughness: 0.08,
    metalness: 0.14,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08
  });

  const washerBody = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(54, 86, 54), pos: [0, 46, 0] },              // main enameled cabinet
      { geo: new THREE.BoxGeometry(12, 13, 54), pos: [-21, 95.5, 0] },          // rear raised control console
      { geo: new THREE.BoxGeometry(4.5, 13, 54), pos: [-14.2, 95.0, 0], rot: [0, 0, -0.28] } // angled console face
    ]),
    washerWhiteMat
  );
  washerBody.castShadow = true;
  washerBody.receiveShadow = true;
  const washerDarkParts = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(52, 3.2, 52), pos: [0, 1.6, 0] },            // dark base plinth
      { geo: new THREE.BoxGeometry(1.2, 5.2, 48), pos: [-12.0, 95.2, 0], rot: [0, 0, -0.28] }, // dark console strip
      // Rear inlet & drain hoses tucked against wall X = 242
      { geo: new THREE.CylinderGeometry(1.3, 1.3, 56, 8), pos: [-28.2, 42, -16] },
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 68, 8), pos: [-28.2, 50, 14] }
    ]),
    washerDarkMat
  );
  const washerTrim = new THREE.Mesh(
    mergeStaticGeometries([
      // Silver top lid frame bezel + front lift lip
      { geo: new THREE.BoxGeometry(40, 1.8, 48), pos: [5.5, 89.8, 0] },
      { geo: new THREE.BoxGeometry(3.2, 1.4, 16), pos: [25.0, 90.4, 0] },
      // Console chrome program dial & buttons
      { geo: new THREE.CylinderGeometry(2.6, 2.8, 1.8, 14), pos: [-11.3, 95.5, -11], rot: [0, 0, Math.PI / 2 - 0.28] },
      { geo: new THREE.BoxGeometry(1.0, 1.6, 3.2), pos: [-11.4, 95.4, 12], rot: [0, 0, -0.28] },
      { geo: new THREE.BoxGeometry(1.0, 1.6, 3.2), pos: [-11.4, 95.4, 17], rot: [0, 0, -0.28] }
    ]),
    washerTrimMat
  );
  const washerLidGlass = new THREE.Mesh(new THREE.BoxGeometry(34, 0.8, 41), washerGlassMat);
  washerLidGlass.position.set(5.5, 90.8, 0);
  const washerLedMat = new THREE.MeshStandardMaterial({ color: '#111827', emissive: '#38bdf8', emissiveIntensity: 0.22, roughness: 0.2 });
  const washerLed = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.4, 7.5), washerLedMat);
  washerLed.position.set(-11.4, 95.6, 2);
  washerLed.rotation.z = -0.28;
  washerGroup.add(washerBody, washerDarkParts, washerTrim, washerLidGlass, washerLed);
  tagInteract(washerGroup, 'house_washer');
  houseGroup.add(washerGroup);
  addContactShadow(271, 217, 64, 64, 0.52);

  // 7C. Overhead Clothes Rod with Hanging Clothes (Tubo con ropa colgada) along X = 264, Z = 190..358
  const laundryRodMesh = new THREE.Mesh(
    mergeStaticGeometries([
      // Main horizontal stainless tube along Z
      { geo: new THREE.CylinderGeometry(1.3, 1.3, 168, 10), pos: [264, 204, 274], rot: [Math.PI / 2, 0, 0] },
      // Wall bracket arms anchored into X = 241.7
      { geo: new THREE.CylinderGeometry(0.85, 0.85, 22.5, 8), pos: [253, 204, 355], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(0.85, 0.85, 22.5, 8), pos: [253, 204, 274], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(0.85, 0.85, 22.5, 8), pos: [253, 204, 194], rot: [0, 0, Math.PI / 2] },
      // Wall flanges
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 1.2, 10), pos: [242.2, 204, 355], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 1.2, 10), pos: [242.2, 204, 274], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 1.2, 10), pos: [242.2, 204, 194], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 1.2, 10), pos: [264, 204, 189.6], rot: [Math.PI / 2, 0, 0] }
    ]),
    steelMat
  );
  houseGroup.add(laundryRodMesh);

  const laundryHangingPivots = [];
  const laundryHangingSpecs = [
    { z: 342, color: '#3b4d63', width: 31, length: 46 },
    { z: 328, color: '#c8cdd4', width: 29, length: 44 },
    { z: 296, color: '#272b33', width: 32, length: 48 },
    { z: 266, color: '#586959', width: 30, length: 45 },
    { z: 254, color: '#8e96a0', width: 28, length: 42, isPants: true },
    { z: 222, color: '#323c4a', width: 31, length: 46 },
    { z: 207, color: '#d4cfc4', width: 29, length: 44 }
  ];
  laundryHangingSpecs.forEach((s, idx) => {
    const garment = makeHangingGarment(s.color, s);
    garment.position.set(264, 203.5, s.z);
    garment.rotation.y = 0.04; // faces along ±Z so hangers sit crosswise on the Z-axis tube!
    tagInteract(garment, 'house_laundry_clothes', { garmentIdx: idx });
    houseGroup.add(garment);
    laundryHangingPivots.push(garment);
  });

  // ---------------------------------------------------------------------------
  // 8. BAÑO (100% Walkable, X = 241.5..385, Z = 0..185)
  //    28x40 cm ceramic tiles (matching Kitchen) + black-framed sliding acrylic shower door!
  // ---------------------------------------------------------------------------
  const bathTileParts = [
    { geo: new THREE.PlaneGeometry(144, H), pos: [313, H / 2, 0.6] },
    { geo: new THREE.PlaneGeometry(182, H), pos: [241.7, H / 2, 91], rot: [0, Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(182, H), pos: [384.8, H / 2, 91], rot: [0, -Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(72.5, H), pos: [277.75, H / 2, 180.8], rot: [0, Math.PI, 0] },
    { geo: new THREE.PlaneGeometry(66, H - 205), pos: [347, 205 + (H - 205) * 0.5, 180.8], rot: [0, Math.PI, 0] },
    { geo: new THREE.PlaneGeometry(5, H), pos: [382.5, H / 2, 180.8], rot: [0, Math.PI, 0] }
  ];
  const bathTilesMesh = new THREE.Mesh(applyWorldWallTileUVs(mergeStaticGeometries(bathTileParts), 56, 80), bathTileMat);
  bathTilesMesh.userData.isOccluder = true;
  houseGroup.add(bathTilesMesh);

  // Bathroom Full-Swing Door — 100% OPAQUE MATTE BLACK ALUMINUM (no windows!) at Z = 185, X = 314..380
  const bathDoorJamb = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(3.0, 205, 8.6), pos: [315.5, 102.5, 185] },
      { geo: new THREE.BoxGeometry(3.0, 205, 8.6), pos: [378.5, 102.5, 185] },
      { geo: new THREE.BoxGeometry(66.0, 3.0, 8.6), pos: [347.0, 203.8, 185] }
    ]),
    blackAlumMat
  );
  houseGroup.add(bathDoorJamb);

  const bathDoorPivot = new THREE.Group();
  bathDoorPivot.position.set(378, 0, 183);
  const bathDoorMatInner = new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.44, metalness: 0.56 });
  const bathDoorLeaf = new THREE.Mesh(
    mergeStaticGeometries([
      // Solid opaque black aluminum outer stiles & horizontal rails
      { geo: new THREE.BoxGeometry(6.0, 203, 4.0), pos: [-3.0, 101.5, 0] },
      { geo: new THREE.BoxGeometry(6.0, 203, 4.0), pos: [-60.0, 101.5, 0] },
      { geo: new THREE.BoxGeometry(53.0, 6.5, 4.0), pos: [-31.5, 199.8, 0] },
      { geo: new THREE.BoxGeometry(53.0, 5.5, 4.0), pos: [-31.5, 101.5, 0] },
      { geo: new THREE.BoxGeometry(53.0, 8.0, 4.0), pos: [-31.5, 4.0, 0] }
    ]),
    blackAlumMat
  );
  // 100% solid opaque black aluminum recessed upper & lower infill panels (ZERO glass!)
  const bathDoorPanels = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(51.5, 92.5, 2.8), pos: [-31.5, 150.5, 0] },
      { geo: new THREE.BoxGeometry(51.5, 91.5, 2.8), pos: [-31.5, 53.2, 0] }
    ]),
    bathDoorMatInner
  );
  const bathDoorKnobs = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(3.2, 11.5, 1.0), pos: [-57, 98, 2.4] },
      { geo: new THREE.BoxGeometry(9.2, 1.8, 1.5), pos: [-53, 98, 5.0] },
      { geo: new THREE.BoxGeometry(3.2, 11.5, 1.0), pos: [-57, 98, -2.4] },
      { geo: new THREE.BoxGeometry(9.2, 1.8, 1.5), pos: [-53, 98, -5.0] }
    ]),
    chromeMat
  );
  bathDoorPivot.add(bathDoorLeaf, bathDoorPanels, bathDoorKnobs);
  tagInteract(bathDoorPivot, 'house_bath_door');
  houseGroup.add(bathDoorPivot);

  // Subtle under-door light crack & floor spill on bathroom floor (Z < 181) when black door is closed & dark!
  const bathLeakCanvas = document.createElement('canvas');
  bathLeakCanvas.width = 64;
  bathLeakCanvas.height = 64;
  const blCtx = bathLeakCanvas.getContext('2d');
  const blGrad = blCtx.createLinearGradient(0, 64, 0, 0);
  blGrad.addColorStop(0.0, 'rgba(255, 244, 214, 0.88)');
  blGrad.addColorStop(0.20, 'rgba(255, 234, 186, 0.34)');
  blGrad.addColorStop(0.58, 'rgba(255, 224, 165, 0.07)');
  blGrad.addColorStop(1.0, 'rgba(255, 224, 165, 0.0)');
  blCtx.fillStyle = blGrad;
  blCtx.fillRect(0, 0, 64, 64);
  blCtx.globalCompositeOperation = 'destination-in';
  const blHGrad = blCtx.createLinearGradient(0, 0, 64, 0);
  blHGrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  blHGrad.addColorStop(0.10, 'rgba(255,255,255,1.0)');
  blHGrad.addColorStop(0.90, 'rgba(255,255,255,1.0)');
  blHGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  blCtx.fillStyle = blHGrad;
  blCtx.fillRect(0, 0, 64, 64);
  const bathLeakTex = new THREE.CanvasTexture(bathLeakCanvas);
  bathLeakTex.colorSpace = THREE.SRGBColorSpace;

  const bathUnderCrackMat = new THREE.MeshBasicMaterial({
    color: '#d8c29a',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const bathUnderCrack = new THREE.Mesh(new THREE.PlaneGeometry(61, 1.0), bathUnderCrackMat);
  bathUnderCrack.position.set(347, 0.55, 180.6);
  bathUnderCrack.rotation.y = Math.PI;
  bathUnderCrack.userData.isContactShadow = true;
  bathUnderCrack.userData.noFidelitySwap = true;

  const bathUnderSpillMat = new THREE.MeshBasicMaterial({
    color: '#d8c29a',
    map: bathLeakTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const bathUnderSpill = new THREE.Mesh(new THREE.PlaneGeometry(65, 32), bathUnderSpillMat);
  bathUnderSpill.rotation.x = -Math.PI / 2;
  bathUnderSpill.position.set(347, 0.42, 164.5);
  bathUnderSpill.userData.isContactShadow = true;
  bathUnderSpill.userData.noFidelitySwap = true;
  houseGroup.add(bathUnderCrack, bathUnderSpill);

  // Bathroom Pedestal Sink + Faucet + Stream + Mirror (flush against tiled wall X = 241.7, Z = 154)
  const bathSinkGroup = new THREE.Group();
  bathSinkGroup.position.set(261, 0, 154);
  const bathSinkPorcelain = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(8.5, 11, 74, 14), pos: [-4, 37, 0] },
      { geo: new THREE.BoxGeometry(36, 12, 46), pos: [0, 80, 0] }
    ]),
    porcelainMat
  );
  const bathSinkFaucet = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(1.4, 1.6, 12, 10), pos: [-14, 91, 0] },
      { geo: new THREE.CylinderGeometry(1.0, 1.0, 10, 10), pos: [-9, 95, 0], rot: [0, 0, Math.PI / 2] }
    ]),
    chromeMat
  );
  const bathSinkStream = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 10.5, 8), waterMat);
  bathSinkStream.position.set(-4.5, 89.5, 0);
  bathSinkStream.visible = false;
  bathSinkGroup.add(bathSinkPorcelain, bathSinkFaucet, bathSinkStream);
  tagInteract(bathSinkGroup, 'house_bath_sink');
  houseGroup.add(bathSinkGroup);

  const bathMirrorGroup = new THREE.Group();
  bathMirrorGroup.position.set(243, 144, 154);
  const bathMirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 66, 48), whiteAlumMat);
  const bathMirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 62),
    new THREE.MeshPhysicalMaterial({ color: '#45505e', roughness: 0.08, metalness: 0.85, clearcoat: 1.0 })
  );
  bathMirrorGlass.rotation.y = Math.PI / 2;
  bathMirrorGlass.position.x = 1.25;
  bathMirrorGroup.add(bathMirrorFrame, bathMirrorGlass);
  tagInteract(bathMirrorGroup, 'house_bath_mirror');
  houseGroup.add(bathMirrorGroup);

  // Bathroom Toilet (Inodoro, X = 267, Z = 104, tank flush against tiled wall X = 241.7)
  const toiletGroup = new THREE.Group();
  toiletGroup.position.set(267, 0, 104);
  const toiletMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(18, 44, 36), pos: [-16, 62, 0] },
      { geo: new THREE.CylinderGeometry(12.5, 10, 38, 16), pos: [4, 19, 0] },
      { geo: new THREE.CylinderGeometry(16.5, 14.5, 6, 18), pos: [5, 40, 0], scale: [1.18, 1, 0.90] },
      { geo: new THREE.CylinderGeometry(16.7, 16.7, 2.2, 18), pos: [5, 44, 0], scale: [1.18, 1, 0.90] }
    ]),
    porcelainMat
  );
  const flushBtn = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 1.4, 12), chromeMat);
  flushBtn.position.set(-16, 84.6, 0);
  toiletGroup.add(toiletMesh, flushBtn);
  tagInteract(toiletGroup, 'house_bath_toilet');
  houseGroup.add(toiletGroup);

  // Shower Zone (Z = 0..68) with curb, black-framed sliding acrylic enclosure, showerhead, drain, drip & spray!
  const showerCurb = new THREE.Mesh(new THREE.BoxGeometry(144, 6, 7), porcelainMat);
  showerCurb.position.set(313, 3, 68);
  houseGroup.add(showerCurb);

  // Sliding Colorless Semi-Translucent Acrylic Shower Enclosure (black aluminum outer track + fixed left + sliding right leaf!)
  const showerAcrylicMat = new THREE.MeshPhysicalMaterial({
    color: '#eef2f5',
    normalMap: plasterClean.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.72,
    clearcoatRoughness: 0.24,
    transparent: true,
    opacity: 0.40,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  // Outer matte-black aluminum perimeter frame & dual sliding tracks on top of shower curb (Z = 68, Y = 6..196)
  const showerFrameTrack = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(143, 3.2, 5.2), pos: [313.2, 7.6, 68] },      // bottom track rail
      { geo: new THREE.BoxGeometry(143, 3.6, 5.2), pos: [313.2, 194.8, 68] },    // top header track
      { geo: new THREE.BoxGeometry(3.0, 190, 4.8), pos: [243.2, 101.2, 68] },    // left wall jamb
      { geo: new THREE.BoxGeometry(3.0, 190, 4.8), pos: [383.3, 101.2, 68] }     // right wall jamb
    ]),
    blackAlumMat
  );
  // Fixed left acrylic panel (X = 244..315, Y = 9..193, back track Z = 66.8)
  const showerFixedFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(72, 2.2, 1.8), pos: [279.5, 10.2, 66.8] },
      { geo: new THREE.BoxGeometry(72, 2.2, 1.8), pos: [279.5, 192.0, 66.8] },
      { geo: new THREE.BoxGeometry(2.2, 184, 1.8), pos: [244.6, 101.1, 66.8] },
      { geo: new THREE.BoxGeometry(2.2, 184, 1.8), pos: [314.4, 101.1, 66.8] }
    ]),
    blackAlumMat
  );
  const showerFixedAcrylic = new THREE.Mesh(new THREE.BoxGeometry(68.2, 180, 0.7), showerAcrylicMat);
  showerFixedAcrylic.position.set(279.5, 101.1, 66.8);

  // Sliding right acrylic door leaf (X = 311..382, Y = 9..193, front track Z = 69.2, slides toward -X!)
  const showerDoorSlide = new THREE.Group();
  showerDoorSlide.position.set(0, 0, 0);
  const showerSlideFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(72, 2.2, 1.8), pos: [346.5, 10.2, 69.2] },
      { geo: new THREE.BoxGeometry(72, 2.2, 1.8), pos: [346.5, 192.0, 69.2] },
      { geo: new THREE.BoxGeometry(2.2, 184, 1.8), pos: [311.6, 101.1, 69.2] },
      { geo: new THREE.BoxGeometry(2.2, 184, 1.8), pos: [381.4, 101.1, 69.2] },
      // Sleek matte-black vertical pull handles on both sides of the sliding leaf
      { geo: new THREE.BoxGeometry(1.4, 22, 3.6), pos: [318, 104, 71.2] },
      { geo: new THREE.BoxGeometry(1.4, 22, 3.6), pos: [318, 104, 67.2] }
    ]),
    blackAlumMat
  );
  const showerSlideAcrylic = new THREE.Mesh(new THREE.BoxGeometry(68.2, 180, 0.7), showerAcrylicMat);
  showerSlideAcrylic.position.set(346.5, 101.1, 69.2);
  showerDoorSlide.add(showerSlideFrame, showerSlideAcrylic);
  tagInteract(showerDoorSlide, 'house_shower_door');
  houseGroup.add(showerFrameTrack, showerFixedFrame, showerFixedAcrylic, showerDoorSlide);

  const showerDrain = new THREE.Mesh(new THREE.BoxGeometry(11, 0.35, 11), chromeMat);
  showerDrain.position.set(313, 0.2, 34);
  houseGroup.add(showerDrain);

  const showerGroup = new THREE.Group();
  showerGroup.position.set(243, 0, 34);
  const showerHeadMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 24, 10), pos: [12, 206, 0], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(5.5, 2.0, 4.5, 16), pos: [22, 202, 0], rot: [0, 0, -0.35] },
      { geo: new THREE.CylinderGeometry(3.2, 3.6, 4.5, 12), pos: [2.5, 112, 0], rot: [0, 0, Math.PI / 2] }
    ]),
    chromeMat
  );
  const dripDroplet = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), waterMat);
  dripDroplet.position.set(23, 198, 0);
  dripDroplet.visible = false;

  const showerSpray = new THREE.Mesh(
    new THREE.CylinderGeometry(4.5, 18, 196, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: '#d0ebf7', transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
  );
  showerSpray.position.set(26, 100, 0);
  showerSpray.visible = false;
  showerGroup.add(showerHeadMesh, dripDroplet, showerSpray);
  tagInteract(showerGroup, 'house_bath_shower');
  houseGroup.add(showerGroup);

  // ---------------------------------------------------------------------------
  // 9. CUARTO 3 (X = 385..545, Z = 0..361.8) — CURTAIN ONLY (No Door!)
  //    Entered off the Pasillo hacia el baño at X = 385, Z = 276..354
  // ---------------------------------------------------------------------------
  const r3Rod = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 82, 10), blackAlumMat);
  r3Rod.rotation.x = Math.PI / 2;
  r3Rod.position.set(385.6, 206, 315);
  houseGroup.add(r3Rod);

  const r3CurtainMat = new THREE.MeshStandardMaterial({
    color: '#c8b27c',
    map: curtainTex,
    emissive: '#8c6f38',
    emissiveIntensity: 0.08,
    roughness: 0.94,
    side: THREE.DoubleSide
  });
  const room3CurtainPivot = new THREE.Group();
  room3CurtainPivot.position.set(386.0, 206, 315);
  const room3CurtainMesh = new THREE.Mesh(makePleatedCurtainGeo(78, 198), r3CurtainMat);
  room3CurtainMesh.rotation.y = -Math.PI / 2;
  room3CurtainMesh.position.set(0, -99, 0);
  room3CurtainPivot.add(room3CurtainMesh);
  tagInteract(room3CurtainPivot, 'house_room3_curtain');
  houseGroup.add(room3CurtainPivot);

  // Cuarto 3 interior matching the floor plan (bed along X = 393, closet clothes rod along X = 532, corner dresser)
  const room3BedMat = new THREE.MeshStandardMaterial({ color: '#4c535d', roughness: 0.94 });
  const room3PillowMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.92 });
  const room3WoodMat = new THREE.MeshStandardMaterial({ color: '#3b322b', roughness: 0.86 });
  const room3InteriorBed = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(84, 38, 166), pos: [436, 19, 178] } // bed against X = 393
    ]),
    room3BedMat
  );
  const room3Pillows = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(28, 10, 24), pos: [418, 42, 114] },
      { geo: new THREE.BoxGeometry(28, 10, 24), pos: [454, 42, 114] }
    ]),
    room3PillowMat
  );
  const room3Furniture = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(44, 72, 66), pos: [520, 36, 318] },   // corner desk/dresser near patio wall
      { geo: new THREE.BoxGeometry(46, 190, 4), pos: [522, 95, 260] }    // closet vertical side partition
    ]),
    room3WoodMat
  );
  const room3ClosetRod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 248, 8), steelMat);
  room3ClosetRod.rotation.x = Math.PI / 2;
  room3ClosetRod.position.set(526, 176, 134);
  houseGroup.add(room3InteriorBed, room3Pillows, room3Furniture, room3ClosetRod);
  [215, 188, 162, 134, 108, 76, 46].forEach((cz, idx) => {
    const g = makeHangingGarment(['#39414c', '#58606b', '#2b3038', '#685f56'][idx % 4], { width: 32, length: 56 });
    g.position.set(526, 175.5, cz);
    houseGroup.add(g);
  });

  // ---------------------------------------------------------------------------
  // 10. PATIO (X = 385..545, Z = 361.8..462) — AT CORRIDOR END!
  //     100% opaque black aluminum door, San Lorenzo stone fachaleta walls,
  //     30x30 cm beige square floor tiles, dark-green trash tank, light-gray
  //     water tank, 2 parallel clothes tubes, concrete batea, wall-hung mops
  //     & brooms, and high 60x30 cm window (Y = 1.9 m) into Cuarto 3!
  // ---------------------------------------------------------------------------
  // San Lorenzo stacked-stone fachaleta ceramic tiles on ALL 4 interior walls of the Patio
  const patioStoneWallParts = [
    // Back patio wall (X = 544.5, facing -X)
    { geo: new THREE.PlaneGeometry(100, H), pos: [544.5, H / 2, 412], rot: [0, -Math.PI / 2, 0] },
    // Outer corridor-side patio wall (Z = 461.4, facing -Z)
    { geo: new THREE.PlaneGeometry(152, H), pos: [469, H / 2, 461.4], rot: [0, Math.PI, 0] },
    // Right patio wall shared with Cuarto 3 (Z = 362.4, facing +Z) with cutout for 60x30 cm high window (X = 462..522, Y = 175..205)
    { geo: new THREE.PlaneGeometry(69, H), pos: [427.5, H / 2, 362.4] },
    { geo: new THREE.PlaneGeometry(23, H), pos: [533.5, H / 2, 362.4] },
    { geo: new THREE.PlaneGeometry(60, 175), pos: [492, 87.5, 362.4] },
    { geo: new THREE.PlaneGeometry(60, H - 205), pos: [492, 205 + (H - 205) * 0.5, 362.4] },
    // Patio-side face of corridor end wall (X = 393.3, facing +X) around door cutout (Z = 370..454, Y = 0..205)
    { geo: new THREE.PlaneGeometry(8, H), pos: [393.3, H / 2, 366], rot: [0, Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(8, H), pos: [393.3, H / 2, 458], rot: [0, Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(84, H - 205), pos: [393.3, 205 + (H - 205) * 0.5, 412], rot: [0, Math.PI / 2, 0] }
  ];
  const patioStoneWallsMesh = new THREE.Mesh(
    applyWorldWallTileUVs(mergeStaticGeometries(patioStoneWallParts), 48, 30),
    stoneFachaletaMat
  );
  patioStoneWallsMesh.receiveShadow = true;
  patioStoneWallsMesh.userData.isOccluder = true;
  houseGroup.add(patioStoneWallsMesh);

  // Fixed black aluminum outer jamb frame at X = 385..393, Z = 370..454
  const patioDoorJambs = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(8.4, 205, 3.2), pos: [389, 102.5, 371.0] },
      { geo: new THREE.BoxGeometry(8.4, 205, 3.2), pos: [389, 102.5, 453.0] },
      { geo: new THREE.BoxGeometry(8.4, 3.2, 84), pos: [389, 203.8, 412] }
    ]),
    blackAlumMat
  );
  houseGroup.add(patioDoorJambs);

  // Full-swing 100% OPAQUE Black Aluminum Patio Door (hinged at Z = 453, swings into -X corridor along outer wall Z = 462!)
  const patioDoorPivot = new THREE.Group();
  patioDoorPivot.position.set(385.0, 0, 452.5);
  const patioDoorFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(4.2, 203, 5.2), pos: [0, 101.5, -2.6] },    // hinge stile
      { geo: new THREE.BoxGeometry(4.2, 203, 5.2), pos: [0, 101.5, -78.4] },   // latch stile
      { geo: new THREE.BoxGeometry(3.2, 198, 76), pos: [0, 101.5, -40.5] },    // full 100% opaque black aluminum core
      { geo: new THREE.BoxGeometry(4.2, 7.0, 81), pos: [0, 4.5, -40.5] },      // bottom rail
      { geo: new THREE.BoxGeometry(4.2, 5.5, 81), pos: [0, 72, -40.5] },       // lower horizontal aluminum rail
      { geo: new THREE.BoxGeometry(4.2, 5.5, 81), pos: [0, 138, -40.5] },      // upper horizontal aluminum rail
      { geo: new THREE.BoxGeometry(4.2, 6.0, 81), pos: [0, 200, -40.5] }       // top rail
    ]),
    blackAlumMat
  );
  // Subtle horizontal matte-charcoal aluminum slat grooves on both faces (zero glass!)
  const patioDoorGrooves = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(3.6, 0.85, 72), pos: [0, 38, -40.5] },
      { geo: new THREE.BoxGeometry(3.6, 0.85, 72), pos: [0, 105, -40.5] },
      { geo: new THREE.BoxGeometry(3.6, 0.85, 72), pos: [0, 169, -40.5] }
    ]),
    new THREE.MeshStandardMaterial({ color: '#0d0f13', roughness: 0.55, metalness: 0.42 })
  );
  const patioHandles = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(1.2, 15, 3.6), pos: [-2.5, 98, -73] },
      { geo: new THREE.BoxGeometry(2.8, 2.0, 10.5), pos: [-4.0, 99, -69] },
      { geo: new THREE.BoxGeometry(1.2, 15, 3.6), pos: [2.5, 98, -73] },
      { geo: new THREE.BoxGeometry(2.8, 2.0, 10.5), pos: [4.0, 99, -69] }
    ]),
    steelMat
  );
  patioDoorPivot.add(patioDoorFrame, patioDoorGrooves, patioHandles);
  tagInteract(patioDoorPivot, 'house_patio_door');
  houseGroup.add(patioDoorPivot);

  // Patio square floor drain (center-ish of concrete floor, matching floor plan)
  const patioDrain = new THREE.Mesh(new THREE.BoxGeometry(11, 0.3, 11), new THREE.MeshStandardMaterial({ color: '#5c6168', roughness: 0.55, metalness: 0.6 }));
  patioDrain.position.set(472, 0.15, 412);
  houseGroup.add(patioDrain);

  // 10A. Dark-Green Trash Tank (Tanque verde oscuro para la basura) beside patio door at (410, 0, 379)
  const darkGreenTrashMat = new THREE.MeshStandardMaterial({ color: '#1b432b', roughness: 0.56, metalness: 0.05 });
  const trashBinGroup = new THREE.Group();
  trashBinGroup.position.set(410, 0, 379);
  const trashBody = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(15.2, 13.0, 64, 22), pos: [0, 32, 0] },
      { geo: new THREE.TorusGeometry(15.2, 1.3, 8, 24), pos: [0, 63.5, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(14.3, 0.65, 6, 22), pos: [0, 42, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(13.6, 0.65, 6, 22), pos: [0, 22, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.BoxGeometry(3.5, 3.0, 9.0), pos: [15.5, 58, 0] },
      { geo: new THREE.BoxGeometry(3.5, 3.0, 9.0), pos: [-15.5, 58, 0] }
    ]),
    darkGreenTrashMat
  );
  trashBody.castShadow = true;
  trashBody.receiveShadow = true;
  const trashLidPivot = new THREE.Group();
  trashLidPivot.position.set(0, 64.5, -14.5);
  const trashLidMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(14.6, 16.0, 3.8, 22), pos: [0, 1.7, 14.5] },
      { geo: new THREE.BoxGeometry(10.5, 2.6, 2.8), pos: [0, 4.7, 14.5] }
    ]),
    darkGreenTrashMat
  );
  trashLidPivot.add(trashLidMesh);
  // Subtle black trash bag rim tucked under the lid
  const trashBagRim = new THREE.Mesh(
    new THREE.TorusGeometry(15.4, 0.85, 6, 22),
    new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.48 })
  );
  trashBagRim.rotation.x = Math.PI / 2;
  trashBagRim.position.y = 64.4;
  trashBinGroup.add(trashBody, trashBagRim, trashLidPivot);
  tagInteract(trashBinGroup, 'house_trash_bin');
  houseGroup.add(trashBinGroup);
  addContactShadow(410, 379, 36, 36, 0.48);

  // 10B. Light-Gray Water Tank (Tanque gris claro para el agua) at far end of patio (518, 0, 435)
  const waterTankMat = new THREE.MeshStandardMaterial({ color: '#c4cbd1', roughness: 0.50, metalness: 0.06 });
  const waterTankLidMat = new THREE.MeshStandardMaterial({ color: '#9aa2aa', roughness: 0.55, metalness: 0.08 });
  const waterTankGroup = new THREE.Group();
  waterTankGroup.position.set(518, 0, 435);
  const waterTankMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(23.5, 23.5, 82, 26), pos: [0, 41, 0] },
      // Horizontal reinforcement ribs
      { geo: new THREE.TorusGeometry(23.7, 1.1, 8, 26), pos: [0, 24, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(23.7, 1.1, 8, 26), pos: [0, 48, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(23.7, 1.1, 8, 26), pos: [0, 72, 0], rot: [Math.PI / 2, 0, 0] },
      // Slightly sloped upper shoulder
      { geo: new THREE.CylinderGeometry(18.5, 23.5, 10, 26), pos: [0, 87, 0] }
    ]),
    waterTankMat
  );
  waterTankMesh.castShadow = true;
  waterTankMesh.receiveShadow = true;
  const waterTankLid = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(14.5, 15.2, 4.2, 22), pos: [0, 93.8, 0] },
      { geo: new THREE.BoxGeometry(16, 2.0, 2.6), pos: [0, 96.4, 0] }
    ]),
    waterTankLidMat
  );
  const waterTankValve = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(1.4, 1.4, 7, 10), pos: [-25, 10, -4], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.BoxGeometry(2.2, 4.2, 2.0), pos: [-27.5, 12.2, -4] }
    ]),
    steelMat
  );
  waterTankGroup.add(waterTankMesh, waterTankLid, waterTankValve);
  tagInteract(waterTankGroup, 'house_water_tank');
  houseGroup.add(waterTankGroup);
  addContactShadow(518, 435, 56, 56, 0.52);

  // 10C. Concrete Batea para lavar (Washbasin) at bottom-right corner (X = 485..543, Z = 363..403)
  const bateaMat = new THREE.MeshStandardMaterial({ color: '#c4bfb6', roughness: 0.80 });
  const bateaWetMat = new THREE.MeshStandardMaterial({ color: '#9a968e', roughness: 0.45 });
  const bateaMesh = new THREE.Mesh(
    mergeStaticGeometries([
      // Sturdy concrete side support legs
      { geo: new THREE.BoxGeometry(6, 70, 38), pos: [488, 35, 383] },
      { geo: new THREE.BoxGeometry(6, 70, 38), pos: [540, 35, 383] },
      // Hollow basin bottom floor & 4 outer perimeter walls (Y = 70..92)
      { geo: new THREE.BoxGeometry(58, 5, 40), pos: [514, 72.5, 383] },
      { geo: new THREE.BoxGeometry(58, 22, 4.5), pos: [514, 81, 365.2] },   // back wall against Cuarto 3 (Z = 362)
      { geo: new THREE.BoxGeometry(58, 22, 4.5), pos: [514, 81, 400.8] },   // front rim facing patio
      { geo: new THREE.BoxGeometry(4.5, 22, 32), pos: [487.2, 81, 383] },   // left rim (-X)
      { geo: new THREE.BoxGeometry(4.5, 22, 32), pos: [540.8, 81, 383] },   // right rim (+X against back wall)
      // Slanted ribbed washboard (restregadero) on the -X side of the batea
      { geo: new THREE.BoxGeometry(22, 3.8, 31), pos: [499, 84.5, 383], rot: [0, 0, -0.26] },
      { geo: new THREE.BoxGeometry(1.4, 1.4, 28), pos: [493, 87.2, 383] },
      { geo: new THREE.BoxGeometry(1.4, 1.4, 28), pos: [497, 86.1, 383] },
      { geo: new THREE.BoxGeometry(1.4, 1.4, 28), pos: [501, 85.0, 383] },
      { geo: new THREE.BoxGeometry(1.4, 1.4, 28), pos: [505, 83.9, 383] }
    ]),
    bateaMat
  );
  bateaMesh.castShadow = true;
  bateaMesh.receiveShadow = true;
  const bateaTroughFloor = new THREE.Mesh(new THREE.BoxGeometry(28, 0.8, 31), bateaWetMat);
  bateaTroughFloor.position.set(524, 75.3, 383);
  // Blue bar of laundry soap (Jabón Azul) on the batea corner ledge + chrome wall faucet on X = 544
  const blueSoap = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 3.2, 5.2),
    new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.42 })
  );
  blueSoap.position.set(538, 93.6, 366.5);
  blueSoap.rotation.y = 0.14;
  const bateaFaucetGroup = new THREE.Group();
  const bateaFaucet = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(2.2, 2.2, 1.4, 10), pos: [544.2, 104, 383], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(1.0, 1.0, 12, 10), pos: [538.5, 104, 383], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(0.9, 0.8, 4.5, 10), pos: [533, 102, 383] },
      { geo: new THREE.BoxGeometry(1.2, 4.5, 5.2), pos: [539.5, 107.2, 383] }
    ]),
    chromeMat
  );
  const bateaWaterStream = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.95, 25, 8), waterMat);
  bateaWaterStream.position.set(533, 88, 383);
  bateaWaterStream.visible = false;
  const bateaFaucetHit = new THREE.Mesh(
    new THREE.BoxGeometry(18, 20, 18),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  bateaFaucetHit.position.set(536, 103, 383);
  bateaFaucetGroup.add(bateaFaucet, bateaWaterStream, bateaFaucetHit);
  tagInteract(bateaFaucetGroup, 'house_batea_faucet');
  houseGroup.add(bateaMesh, bateaTroughFloor, blueSoap, bateaFaucetGroup);
  addContactShadow(514, 383, 64, 44, 0.48);

  // 10D. Mops & Brooms (Traperos y escobas) hung on the right patio wall (Z = 362.5, X = 434..472)
  const broomRackGroup = new THREE.Group();
  const rackRail = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(46, 4.2, 2.2), pos: [453, 120, 363.2] },
      { geo: new THREE.BoxGeometry(3.4, 3.4, 3.2), pos: [436, 120, 364.8] },
      { geo: new THREE.BoxGeometry(3.4, 3.4, 3.2), pos: [448, 120, 364.8] },
      { geo: new THREE.BoxGeometry(3.4, 3.4, 3.2), pos: [460, 120, 364.8] },
      { geo: new THREE.BoxGeometry(3.4, 3.4, 3.2), pos: [471, 120, 364.8] }
    ]),
    blackAlumMat
  );
  const broomSwayPivot = new THREE.Group();
  broomSwayPivot.position.set(453, 120, 365.5);
  // Broom 1 (Escoba roja con cabo de madera) at X = 436 -> local -17
  const woodHandleMat = new THREE.MeshStandardMaterial({ color: '#b78d5e', roughness: 0.72 });
  const broom1Handle = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 114, 8), woodHandleMat);
  broom1Handle.position.set(-17, -43, 0);
  const broom1Cap = new THREE.Mesh(
    new THREE.BoxGeometry(22, 6.5, 4.2),
    new THREE.MeshStandardMaterial({ color: '#992b2b', roughness: 0.50 })
  );
  broom1Cap.position.set(-17, -100.5, 0);
  const broom1Bristles = new THREE.Mesh(
    new THREE.BoxGeometry(24, 12.5, 4.0),
    new THREE.MeshStandardMaterial({ color: '#272a30', roughness: 0.94 })
  );
  broom1Bristles.position.set(-17, -109.5, 0);

  // Mop (Trapero con cabo azul y mechas de algodón) at X = 448 -> local -5
  const mopHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.05, 114, 8),
    new THREE.MeshStandardMaterial({ color: '#2b5d8c', roughness: 0.45 })
  );
  mopHandle.position.set(-5, -41, 0);
  const mopCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 3.6, 5.5, 10),
    new THREE.MeshStandardMaterial({ color: '#dde1e6', roughness: 0.5 })
  );
  mopCollar.position.set(-5, -98, 0);
  const mopStrandsMat = new THREE.MeshStandardMaterial({ color: '#d5d2c8', roughness: 0.96 });
  const mopHead = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(3.2, 6.8, 17, 10), pos: [-5, -107.5, 0] },
      { geo: new THREE.CylinderGeometry(1.4, 2.2, 16, 6), pos: [-8.5, -108.0, 1.0], rot: [0, 0, -0.14] },
      { geo: new THREE.CylinderGeometry(1.4, 2.2, 16, 6), pos: [-1.5, -108.0, 1.0], rot: [0, 0, 0.14] }
    ]),
    mopStrandsMat
  );

  // Broom 2 (Escoba gris/petróleo) at X = 460 -> local +7
  const broom2Handle = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.0, 112, 8),
    new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.48 })
  );
  broom2Handle.position.set(7, -43, 0);
  const broom2Cap = new THREE.Mesh(
    new THREE.BoxGeometry(20, 6.0, 4.0),
    new THREE.MeshStandardMaterial({ color: '#2b6b73', roughness: 0.48 })
  );
  broom2Cap.position.set(7, -99.5, 0);
  const broom2Bristles = new THREE.Mesh(
    new THREE.BoxGeometry(22, 12.0, 3.8),
    new THREE.MeshStandardMaterial({ color: '#8f969e', roughness: 0.94 })
  );
  broom2Bristles.position.set(7, -108.2, 0);

  // Dustpan (Recogedor) clipped at X = 471 -> local +18
  const dustpanMat = new THREE.MeshStandardMaterial({ color: '#5b6470', roughness: 0.56 });
  const dustpanMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(0.85, 0.85, 76, 8), pos: [18, -34, 0] },
      { geo: new THREE.BoxGeometry(22, 18, 5.0), pos: [18, -80, 0.7] }
    ]),
    dustpanMat
  );

  broomSwayPivot.add(
    broom1Handle, broom1Cap, broom1Bristles,
    mopHandle, mopCollar, mopHead,
    broom2Handle, broom2Cap, broom2Bristles,
    dustpanMesh
  );
  broomRackGroup.add(rackRail, broomSwayPivot);
  tagInteract(broomRackGroup, 'house_brooms');
  houseGroup.add(broomRackGroup);

  // 10E. Two Parallel Overhead Laundry Tubes (2 tubos paralelos para la ropa) running X = 393..545 at Y = 214
  const patioTubesMesh = new THREE.Mesh(
    mergeStaticGeometries([
      // Tube 1 (left side of patio in floor plan, closer to Z = 462)
      { geo: new THREE.CylinderGeometry(1.3, 1.3, 152, 10), pos: [469, 214, 438], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 1.2, 10), pos: [393.6, 214, 438], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 1.2, 10), pos: [544.4, 214, 438], rot: [0, 0, Math.PI / 2] },
      // Tube 2 (right side of patio in floor plan, closer to Z = 362)
      { geo: new THREE.CylinderGeometry(1.3, 1.3, 152, 10), pos: [469, 214, 386], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 1.2, 10), pos: [393.6, 214, 386], rot: [0, 0, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 1.2, 10), pos: [544.4, 214, 386], rot: [0, 0, Math.PI / 2] }
    ]),
    steelMat
  );
  houseGroup.add(patioTubesMesh);

  // Hanging clothes along BOTH parallel tubes (leaving the high 60x30 cm window at X = 462..522 unobstructed!)
  const patioLaundryPivots = [];
  const patioGarmentsSpec = [
    // Tube 1 (Z = 438)
    { x: 412, z: 438, color: '#d7dce2', width: 30, length: 42 },
    { x: 438, z: 438, color: '#2d3a4b', width: 32, length: 44 },
    { x: 466, z: 438, color: '#586978', width: 28, length: 40, isPants: true },
    { x: 492, z: 438, color: '#8f969e', width: 30, length: 42 },
    // Tube 2 (Z = 386) — clustered on the door half so the high Cuarto 3 window over the batea stays clearly visible!
    { x: 414, z: 386, color: '#39434f', width: 28, length: 42 },
    { x: 434, z: 386, color: '#cfd4da', width: 30, length: 44 },
    { x: 452, z: 386, color: '#4d6054', width: 28, length: 40 }
  ];
  patioGarmentsSpec.forEach((s, idx) => {
    const piv = new THREE.Group();
    piv.position.set(s.x, 213.5, s.z);
    const garment = makeHangingGarment(s.color, s);
    // Tube runs along X -> garment hangs crosswise (plane along Z, normal along X)
    garment.rotation.y = Math.PI / 2;
    piv.add(garment);
    piv.userData.phaseOffset = idx * 0.7;
    tagInteract(piv, 'house_patio_clothes', { garmentIdx: idx });
    houseGroup.add(piv);
    patioLaundryPivots.push(piv);
  });

  // 10F. High 60x30 cm Window between Cuarto 3 & Patio (Y = 1.9 m, centered over edge of batea at X = 492)
  const patioWindowFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(62, 2.8, 9.0), pos: [492, 175.4, 358] },  // bottom sill
      { geo: new THREE.BoxGeometry(62, 2.8, 9.0), pos: [492, 204.6, 358] },  // top head
      { geo: new THREE.BoxGeometry(2.8, 30, 9.0), pos: [462.4, 190, 358] },  // left jamb
      { geo: new THREE.BoxGeometry(2.8, 30, 9.0), pos: [521.6, 190, 358] },  // right jamb
      { geo: new THREE.BoxGeometry(2.0, 28, 3.5), pos: [492, 190, 358] }     // center sliding mullion
    ]),
    blackAlumMat
  );
  const patioWindowGlass = new THREE.Mesh(
    new THREE.BoxGeometry(57, 26, 0.8),
    new THREE.MeshPhysicalMaterial({ color: '#cfd9e3', roughness: 0.22, transparent: true, opacity: 0.44 })
  );
  patioWindowGlass.position.set(492, 190, 358);
  houseGroup.add(patioWindowFrame, patioWindowGlass);

  // ---------------------------------------------------------------------------
  // 11. WALL LIGHT SWITCHES (1.50 m Height — Sala, Cocina, Baño) — Start OFF!
  // ---------------------------------------------------------------------------
  const switchPlateMat = new THREE.MeshStandardMaterial({ color: '#ecebe6', roughness: 0.34 });
  function makeWallSwitch(x, z, rotY, interactId) {
    const g = new THREE.Group();
    g.position.set(x, 150, z);
    g.rotation.y = rotY;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(4.8, 11.2, 0.8), switchPlateMat);
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.4, 1.0), switchPlateMat);
    rocker.position.set(0, 0, 0.55);
    rocker.rotation.x = -0.22; // OFF tilt
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(12, 18, 5),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.z = 1.6;
    g.add(plate, rocker, hit);
    tagInteract(g, interactId);
    houseGroup.add(g);
    return { group: g, rocker };
  }

  const swSala = makeWallSwitch(-470.5, 336, -Math.PI / 2, 'house_switch_sala');
  const swKitchen = makeWallSwitch(-439.5, 336, Math.PI / 2, 'house_switch_kitchen');
  // Independent laundry-hallway switch right at the corner entrance off the main corridor
  const swLaundry = makeWallSwitch(384.2, 355.5, -Math.PI / 2, 'house_switch_laundry');
  // Bathroom switch mounted right beside the bathroom door frame on the laundry-hallway face (Z = 189.5)
  const swBath = makeWallSwitch(306.5, 189.5, 0, 'house_switch_bath');

  // Ceiling bulb fixtures (start unlit for dim overcast afternoon)
  const bulbSalaMat = new THREE.MeshStandardMaterial({ color: '#dfe2e6', emissive: '#ffebd0', emissiveIntensity: 0.0 });
  const bulbKitchenMat = new THREE.MeshStandardMaterial({ color: '#dfe2e6', emissive: '#ebf2fa', emissiveIntensity: 0.0 });
  const bulbLaundryMat = new THREE.MeshStandardMaterial({ color: '#dfe2e6', emissive: '#f5efe6', emissiveIntensity: 0.0 });
  const bulbBathMat = new THREE.MeshStandardMaterial({ color: '#dfe2e6', emissive: '#edf5fc', emissiveIntensity: 0.0 });
  const bulbSala = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.2, 20), bulbSalaMat);
  bulbSala.position.set(-600, H - 0.8, 225);
  const bulbKitchen = new THREE.Mesh(new THREE.BoxGeometry(10, 2.2, 95), bulbKitchenMat);
  bulbKitchen.position.set(-372, H - 1.2, 185);
  const bulbLaundry = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 1.2, 20), bulbLaundryMat);
  bulbLaundry.position.set(313, H - 0.8, 278);
  const bulbBath = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 1.2, 20), bulbBathMat);
  bulbBath.position.set(313, H - 0.8, 96);
  houseGroup.add(bulbSala, bulbKitchen, bulbLaundry, bulbBath);

  // ---------------------------------------------------------------------------
  // 12. ZONED HOUSE POINT LIGHTS (ZERO shader recompiles — lights stay visible=true,
  //     only .intensity & .color change! True darkness + warm yellowish Sala curtain!)
  // ---------------------------------------------------------------------------
  // 1) Warm yellowish afternoon daylight filtered through the ochre damask Sala curtain
  const salaOrangeLight = new THREE.PointLight('#e8b55a', 0, 620, 1.0);
  salaOrangeLight.position.set(-718, 168, 223);

  // 2) Sala ceiling switch bulb (OFF = 0 so yellowish curtain daylight dominates naturally!)
  const salaCeilingLight = new THREE.PointLight('#f8efe0', 0, 500, 1.0);
  salaCeilingLight.position.set(-565, H - 18, 285);

  // 3) Kitchen light (OFF = faint Sala amber spill; Fridge open = cold cyan; ON = crisp utility bulb)
  const kitchenLight = new THREE.PointLight('#d6dde6', 0, 330, 1.0);
  kitchenLight.position.set(-372, H - 20, 210);

  // 4) Laundry hallway (Pasillo hacia el baño) localized light
  const laundryLight = new THREE.PointLight('#f6f2ea', 0, 295, 1.0);
  laundryLight.position.set(313, H - 18, 278);

  // 5) Open-sky Patio overcast daylight (spills into laundry/corridor ONLY when Patio door opens!)
  const patioSkyLight = new THREE.PointLight('#dce6f2', 0, 310, 0.95);
  patioSkyLight.position.set(465, H + 34, 412);

  // 6) Bathroom ceiling light (STRICTLY 0 when OFF & closed -> near-pitch-black bathroom!)
  const bathLight = new THREE.PointLight('#edf4fa', 0, 230, 1.05);
  bathLight.position.set(313, H - 18, 96);

  houseGroup.add(salaOrangeLight, salaCeilingLight, kitchenLight, laundryLight, patioSkyLight, bathLight);

  // ---------------------------------------------------------------------------
  // 13. STATE, INTENSITY-ONLY ZONE LIGHTING (0 SHADER RECOMPILES!) & VISUAL SETTERS
  // ---------------------------------------------------------------------------
  let visible = false;
  let nightMode = false;
  const lightsOn = { sala: false, kitchen: false, laundry: false, bath: false };
  let salaCurtainOpen = 0; // 0 = closed (warm yellowish-amber cast), 1 = slightly parted
  let fridgeOpen = 0;
  let bathDoorOpen = 0;
  let room2DoorOpen = 0;
  let patioDoorOpen = 0;

  function syncLights() {
    if (!visible) {
      salaOrangeLight.intensity = 0;
      salaCeilingLight.intensity = 0;
      kitchenLight.intensity = 0;
      laundryLight.intensity = 0;
      patioSkyLight.intensity = 0;
      bathLight.intensity = 0;
      bathUnderCrack.visible = false;
      bathUnderSpill.visible = false;
      return;
    }

    const dayMul = nightMode ? 0.08 : 1.0;

    // Sky dome & Sala window backdrop day/night tint
    skyDome.material.color.set(nightMode ? '#141c28' : '#ffffff');
    salaSkyBackdrop.material.color.set(nightMode ? '#0e1420' : '#ebd498');

    // 1) Sala window warm yellowish daylight filtered through the orange/ochre damask curtain
    salaOrangeLight.color.set(
      nightMode ? '#3a4a66' : (salaCurtainOpen > 0.3 ? '#f2cf84' : '#e6ae52')
    );
    salaOrangeLight.intensity = (132 + salaCurtainOpen * 38) * dayMul;

    // 2) Sala ceiling switch (OFF = 0 so daytime Sala stays authentically yellowish from curtain, night stays dark!)
    if (lightsOn.sala) {
      salaCeilingLight.color.set('#f8efe0');
      salaCeilingLight.intensity = 112;
      bulbSalaMat.emissiveIntensity = 2.4;
    } else {
      salaCeilingLight.intensity = 0;
      bulbSalaMat.emissiveIntensity = 0.0;
    }

    // 3) Kitchen switch + Haceb fridge cold glow
    if (lightsOn.kitchen) {
      kitchenLight.color.set('#edf3fa');
      kitchenLight.intensity = 96;
      bulbKitchenMat.emissiveIntensity = 2.2;
    } else if (fridgeOpen > 0.12) {
      kitchenLight.color.set('#96cef0');
      kitchenLight.intensity = 8 * dayMul + fridgeOpen * 48;
      bulbKitchenMat.emissiveIntensity = 0.0;
    } else {
      kitchenLight.color.set('#c99c52');
      kitchenLight.intensity = 11 * dayMul + (lightsOn.sala ? 10 : 0);
      bulbKitchenMat.emissiveIntensity = 0.0;
    }
    fridgeInnerMat.emissiveIntensity = fridgeOpen * 1.8;

    // 4) Laundry hallway (Pasillo hacia el baño) switch — dark when OFF & Patio closed!
    if (lightsOn.laundry) {
      laundryLight.color.set('#f6f2ea');
      laundryLight.intensity = 102;
      bulbLaundryMat.emissiveIntensity = 2.4;
    } else {
      const patioSpill = patioDoorOpen * (nightMode ? 4 : 44);
      const bathSpill = lightsOn.bath ? bathDoorOpen * 26 : 0;
      laundryLight.color.set(patioSpill > bathSpill && patioSpill > 8 ? '#cfd8e4' : '#c6a468');
      laundryLight.intensity = 5 * dayMul + patioSpill + bathSpill;
      bulbLaundryMat.emissiveIntensity = 0.0;
    }

    // 5) Open-sky Patio daylight (spills into corridor/laundry ONLY when patio door opens)
    patioSkyLight.color.set(nightMode ? '#4a6080' : '#dce6f2');
    patioSkyLight.intensity = nightMode ? (16 + patioDoorOpen * 4) : (164 + patioDoorOpen * 24);
    patioSkyLight.distance = patioDoorOpen > 0.2 ? 500 : 300;

    // 6) Bathroom switch — STRICTLY 0 when OFF & closed -> near-pitch-black bathroom!
    if (lightsOn.bath) {
      bathLight.color.set('#edf4fa');
      bathLight.intensity = 106;
      bulbBathMat.emissiveIntensity = 2.4;
    } else {
      const outsideStrength = lightsOn.laundry ? 34 : (patioDoorOpen > 0.2 ? (nightMode ? 2 : 18) : (4 * dayMul));
      bathLight.color.set(lightsOn.laundry ? '#f2ece0' : '#c6cbd4');
      bathLight.intensity = bathDoorOpen * outsideStrength;
      bulbBathMat.emissiveIntensity = 0.0;
    }

    // Bathroom under-door light crack (subtle sliver seeping under closed black door when outside has light)
    const outsideLaundryBright = lightsOn.laundry ? 0.95 : Math.min(0.75, patioDoorOpen * (nightMode ? 0.05 : 0.65) + (nightMode ? 0.0 : 0.22));
    const bathLeak = (!lightsOn.bath && bathDoorOpen < 0.14) ? (1 - bathDoorOpen / 0.14) * outsideLaundryBright : 0;
    const showBathLeak = bathLeak > 0.02;
    bathUnderCrack.visible = showBathLeak;
    bathUnderSpill.visible = showBathLeak;
    if (showBathLeak) {
      const col = lightsOn.laundry ? '#f5ead4' : (patioDoorOpen > 0.2 ? '#d2dce8' : '#d6b06a');
      bathUnderCrackMat.color.set(col);
      bathUnderSpillMat.color.set(col);
      bathUnderCrackMat.opacity = bathLeak * 0.72;
      bathUnderSpillMat.opacity = bathLeak * 0.42;
    }
  }

  // Intensity-only hook (NEVER toggles .visible on lights -> ZERO WebGL shader recompilations!)
  function updateZoneLighting() {
    // Intentionally keeps all house PointLights permanently visible=true with localized cutoff distances
    // so crossing room boundaries NEVER triggers Three.js shader recompilation stalls!
  }

  function setNightMode(isNight) {
    const next = !!isNight;
    if (nightMode === next) return;
    nightMode = next;
    syncLights();
  }

  // Returns current hallway light intensity & hex outside our bedroom (for corridor bounce + under-door crack!)
  function getHallwaySpill() {
    const dayMul = nightMode ? 0.05 : 1.0;
    const salaBoost = lightsOn.sala ? 16 : 0;
    const laundryBoost = lightsOn.laundry ? 14 : 0;
    const patioBoost = patioDoorOpen * (nightMode ? 1 : 18);
    const bounceIntensity = (13 + salaCurtainOpen * 5) * dayMul + salaBoost + laundryBoost * 0.6 + patioBoost * 0.7;
    const hex = (patioBoost > 10 && !lightsOn.sala)
      ? '#cbd5e2'
      : (lightsOn.sala || lightsOn.laundry ? '#ebd9b4' : (nightMode ? '#4a5a74' : '#d8a956'));
    const leakStrength = THREE.MathUtils.clamp(bounceIntensity / 30, nightMode ? 0.0 : 0.16, 0.92);
    return { bounceIntensity, leakStrength, hex, nightMode };
  }

  function setVisible(show) {
    visible = !!show;
    houseGroup.visible = visible;
    syncLights();
  }

  function setRoomLight(which, on) {
    if (!(which in lightsOn)) return;
    lightsOn[which] = !!on;
    if (which === 'sala') swSala.rocker.rotation.x = on ? 0.22 : -0.22;
    if (which === 'kitchen') swKitchen.rocker.rotation.x = on ? 0.22 : -0.22;
    if (which === 'laundry') swLaundry.rocker.rotation.x = on ? 0.22 : -0.22;
    if (which === 'bath') swBath.rocker.rotation.x = on ? 0.22 : -0.22;
    syncLights();
  }

  function setRockerAngle(rad = 0) {
    rockerPivot.rotation.x = THREE.MathUtils.clamp(rad, -0.26, 0.26);
  }

  function setSalaCurtain(openT = 0, sway = 0) {
    salaCurtainOpen = THREE.MathUtils.clamp(openT, 0, 1);
    const scaleX = 1 - salaCurtainOpen * 0.42;
    salaCurtainL.scale.x = scaleX;
    salaCurtainR.scale.x = scaleX;
    salaCurtainL.position.z = 180 - salaCurtainOpen * 22;
    salaCurtainR.position.z = 266 + salaCurtainOpen * 22;
    salaCurtainL.rotation.z = sway * 0.035;
    salaCurtainR.rotation.z = -sway * 0.035;
    syncLights();
  }

  function setRoom3Curtain(sway = 0, brush = 0) {
    room3CurtainPivot.rotation.z = brush * 0.28 + sway * 0.04;
    room3CurtainPivot.rotation.y = brush * 0.14;
  }

  function setPatioLaundrySway(sway = 0, brushAmp = 0, brushPhase = 0) {
    for (let i = 0; i < patioLaundryPivots.length; i++) {
      const piv = patioLaundryPivots[i];
      const off = piv.userData.phaseOffset || 0;
      piv.rotation.z = Math.sin(sway * 1.4 + off) * 0.055 + Math.sin(brushPhase + i * 0.5) * brushAmp;
    }
  }

  function setLaundryClothesSway(amp = 0, phase = 0, focusIdx = 3) {
    for (let i = 0; i < laundryHangingPivots.length; i++) {
      const g = laundryHangingPivots[i];
      const dist = Math.abs(i - focusIdx);
      const att = Math.max(0.18, 1 - dist * 0.24);
      g.rotation.x = Math.sin(phase - dist * 0.45) * amp * att;
    }
  }

  function setWasherRunning(on = false, timeSec = 0) {
    if (!on) {
      washerGroup.position.set(271, 0, 217);
      washerLedMat.emissiveIntensity = 0.22;
      return;
    }
    const vib = Math.sin(timeSec * 38) * 0.22;
    washerGroup.position.set(271 + vib * 0.6, 0, 217 + Math.cos(timeSec * 42) * 0.22);
    washerLedMat.emissiveIntensity = 1.45 + Math.sin(timeSec * 6.5) * 0.85;
  }

  function setBasketNudge(idx = 0, t = 0) {
    const b = laundryBaskets[idx];
    if (!b) return;
    const tilt = Math.sin(t * Math.PI * 3) * 0.055 * (1 - t);
    b.rotation.z = tilt;
  }

  function setTrashLidOpen(t = 0) {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    trashLidPivot.rotation.x = -clamped * 1.15;
  }

  function setBateaFaucetOn(on = false, pulse = 0) {
    bateaWaterStream.visible = !!on;
    if (on) bateaWaterStream.scale.set(1 + pulse * 0.14, 1, 1 + pulse * 0.14);
  }

  function setBroomsSway(amp = 0, phase = 0) {
    broomSwayPivot.rotation.z = Math.sin(phase) * amp;
  }

  function setFrontDoorRattle(t = 0) {
    frontDoorHandlePivot.rotation.x = Math.sin(t * Math.PI * 3) * 0.28 * (1 - t);
    frontDoorGroup.position.x = -775 + Math.sin(t * Math.PI * 5) * 0.45 * (1 - t);
  }

  function setSunflowersTilt(rad = 0) {
    paintingPivot.rotation.z = rad;
  }

  function setFridgeOpen(t = 0) {
    fridgeOpen = THREE.MathUtils.clamp(t, 0, 1);
    // Positive rotation (~116°) around south (+Z) hinge swings door into corridor mouth leaving kitchen aisle clear!
    fridgeDoorPivot.rotation.y = fridgeOpen * 2.02;
    syncLights();
  }

  function setStoveOn(on = false, flicker = 0) {
    stoveFlames.visible = !!on;
    stoveFlameMat.opacity = on ? (0.68 + flicker * 0.2) : 0.0;
  }

  function setKitchenSinkOn(on = false, pulse = 0) {
    kWaterStream.visible = !!on;
    if (on) kWaterStream.scale.set(1 + pulse * 0.12, 1, 1 + pulse * 0.12);
  }

  function setMicrowaveGlow(t = 0) {
    mwWindowMat.emissiveIntensity = THREE.MathUtils.clamp(t, 0, 1) * 1.25;
  }

  function setRoom2DoorOpen(t = 0) {
    room2DoorOpen = THREE.MathUtils.clamp(t, 0, 1);
    // Cracks ajar only ~18 deg max for liminal mystery!
    room2DoorPivot.rotation.y = -room2DoorOpen * 0.32;
  }

  function setBathDoorOpen(t = 0) {
    bathDoorOpen = THREE.MathUtils.clamp(t, 0, 1);
    // Negative rotation swings bathroom door cleanly INWARD (-Z) toward Cuarto 3 wall (matches floor plan!)
    bathDoorPivot.rotation.y = -bathDoorOpen * 1.48;
    syncLights();
  }

  function setBathSinkOn(on = false, pulse = 0) {
    bathSinkStream.visible = !!on;
    if (on) bathSinkStream.scale.set(1 + pulse * 0.12, 1, 1 + pulse * 0.12);
  }

  function setShowerOn(on = false, pulse = 0) {
    showerSpray.visible = !!on;
    if (on) showerSpray.material.opacity = 0.20 + pulse * 0.07;
  }

  function setShowerDoorOpen(t = 0) {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    showerDoorSlide.position.x = -clamped * 62;
  }

  function setDripDropProgress(p = -1) {
    if (p < 0 || p > 1) {
      dripDroplet.visible = false;
      return;
    }
    dripDroplet.visible = true;
    // Accelerating gravity drop from showerhead (Y=198) to shower floor (Y=4)
    dripDroplet.position.y = 198 - p * p * 194;
  }

  function setPatioDoorOpen(t = 0, rattle = 0) {
    patioDoorOpen = THREE.MathUtils.clamp(t, 0, 1);
    // Swings ~85° into -X corridor flat along Z = 462 outer wall (exact floor-plan swing arc!)
    patioDoorPivot.rotation.y = patioDoorOpen * 1.48 + rattle * 0.025;
    syncLights();
  }

  return {
    group: houseGroup,
    interactables,
    setVisible,
    isVisible: () => visible,
    getLightsState: () => ({ ...lightsOn }),
    setRoomLight,
    updateZoneLighting,
    setNightMode,
    getHallwaySpill,
    setRockerAngle,
    setSalaCurtain,
    setRoom3Curtain,
    setPatioLaundrySway,
    setLaundryClothesSway,
    setWasherRunning,
    setBasketNudge,
    setTrashLidOpen,
    setBateaFaucetOn,
    setBroomsSway,
    setFrontDoorRattle,
    setSunflowersTilt,
    setFridgeOpen,
    get fridgeOpen() { return fridgeOpen; },
    setStoveOn,
    setKitchenSinkOn,
    setMicrowaveGlow,
    setRoom2DoorOpen,
    get room2DoorOpen() { return room2DoorOpen; },
    setBathDoorOpen,
    get bathDoorOpen() { return bathDoorOpen; },
    setBathSinkOn,
    setShowerOn,
    setShowerDoorOpen,
    setDripDropProgress,
    setPatioDoorOpen,
    get patioDoorOpen() { return patioDoorOpen; },
    get salaCurtainOpen() { return salaCurtainOpen; }
  };
}
