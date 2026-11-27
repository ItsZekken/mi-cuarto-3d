import * as THREE from 'three';
import { H, WALL_T, DOOR_GEOM, HALLWAY_GEOM, ROCKER_SPAWN, HOUSE_LAYOUT } from './constants.js';
import {
  makeVenetianPlasterOrangePBR,
  makeKitchenTilePBR,
  makeKitchenCenefaTex,
  makeGoldenShagRugPBR,
  makeWovenCostenaFiberTex,
  makeSunflowersPaintingTex,
  makeModernAbstractPaintingTex,
  makeTranslucentCurtainTex,
  makeReindeerPillowTex,
  makeContactShadowTex,
  getFabricWeaveNormalMap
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
//   - Kitchen: pale warm-grey 25x40 vertical tiles + terracotta/espresso square
//     cenefa, Haceb matte-black top-freezer fridge with chrome vertical handle
//     bars & water dispenser, 4-burner stove, sink, microwave, air fryers & blender.
// =============================================================================

export function buildLiminalHouse(scene, { plasterClean, floorPBR }) {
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
  const kitchenTile = makeKitchenTilePBR(4.0, 2.8);
  const kitchenCenefaTex = makeKitchenCenefaTex(6.0);
  const goldenRugPBR = makeGoldenShagRugPBR();
  const wovenFiber = makeWovenCostenaFiberTex();
  const sunflowersTex = makeSunflowersPaintingTex();
  const modernAbstractTex = makeModernAbstractPaintingTex();
  const curtainTex = makeTranslucentCurtainTex();
  const reindeerTex = makeReindeerPillowTex();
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
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: floorPBR.roughnessMap || null,
    roughness: 0.85,
    metalness: 0.02,
    clearcoat: 0.34,
    clearcoatRoughness: 0.32,
    envMapIntensity: 0.48
  });
  const bathFloorMat = floorTileMat;
  const patioFloorMat = new THREE.MeshStandardMaterial({
    color: '#a8a59e',
    roughness: 0.90
  });

  // Matte aged golden-ochre Venetian plaster (lost gloss -> high roughness, subtle 2-tone trowel visual texture)
  const venetianOrangeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: venetianOchre.map,
    normalMap: venetianOchre.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.86,
    metalness: 0.0
  });

  // Vertical kitchen ceramic tiles 25x40 cm
  const kitchenWallTileMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: kitchenTile.map,
    normalMap: kitchenTile.normalMap,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughness: 0.28,
    clearcoat: 0.42,
    clearcoatRoughness: 0.20
  });
  const cenefaMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: kitchenCenefaTex,
    roughness: 0.26,
    clearcoat: 0.42
  });

  const bathTileMat = new THREE.MeshPhysicalMaterial({
    color: '#e2e7ea',
    map: kitchenTile.map,
    normalMap: kitchenTile.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.28,
    clearcoat: 0.40
  });

  // Deep royal-cobalt velvet microfiber sofa (desaturated photographic tone from photos 1, 2, 4)
  const blueSofaMat = new THREE.MeshPhysicalMaterial({
    color: '#194173',
    normalMap: fabricNormal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.88,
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

  const floorParts = [
    // Main corridor (X = -775..385, Z = 361.8..462)
    { geo: new THREE.PlaneGeometry(1160, 100.4), pos: [-195, 0.02, 411.9], rot: [-Math.PI / 2, 0, 0] },
    // Sala/Comedor floor (X = -775..-470, Z = 0..361.8)
    { geo: new THREE.PlaneGeometry(305, 362), pos: [-622.5, 0.02, 180.9], rot: [-Math.PI / 2, 0, 0] },
    // Kitchen floor (X = -440..-295, Z = 0..361.8)
    { geo: new THREE.PlaneGeometry(145, 362), pos: [-367.5, 0.02, 180.9], rot: [-Math.PI / 2, 0, 0] },
    // Cuarto 2 floor (X = -295..-53, Z = 0..361.8)
    { geo: new THREE.PlaneGeometry(242, 362), pos: [-174, 0.02, 180.9], rot: [-Math.PI / 2, 0, 0] },
    // Bedroom doorway throat continuation (X = 143..225, Z = 350.8..362.5)
    { geo: new THREE.PlaneGeometry(82, 12.2), pos: [184, 0.03, 356.5], rot: [-Math.PI / 2, 0, 0] },
    // Cuarto 3 dim floor (X = 385..545, Z = 0..462)
    { geo: new THREE.PlaneGeometry(160, 462), pos: [465, 0.01, 231], rot: [-Math.PI / 2, 0, 0] },
    // Bathroom + vestibule floor (same large-format square porcelain tiles throughout the entire house!)
    { geo: new THREE.PlaneGeometry(144, 235), pos: [313, 0.03, 117.5], rot: [-Math.PI / 2, 0, 0] },
    { geo: new THREE.PlaneGeometry(75, 127), pos: [347.5, 0.03, 298.5], rot: [-Math.PI / 2, 0, 0] }
  ];
  const mainFloorMesh = new THREE.Mesh(applyWorldXZFloorUVs(mergeStaticGeometries(floorParts)), floorTileMat);
  mainFloorMesh.receiveShadow = true;
  houseGroup.add(mainFloorMesh);

  // Patio concrete floor (X = 241..310, Z = 235..351)
  const patioFloor = new THREE.Mesh(new THREE.PlaneGeometry(69, 116), patioFloorMat);
  patioFloor.rotation.x = -Math.PI / 2;
  patioFloor.position.set(275.5, 0.02, 293);
  houseGroup.add(patioFloor);

  // Brushed aluminum threshold strip under our bedroom door
  const bedThreshold = new THREE.Mesh(new THREE.BoxGeometry(79.4, 0.35, 4.2), steelMat);
  bedThreshold.position.set(
    (DOOR_GEOM.ptLeft.x + DOOR_GEOM.ptRight.x) * 0.5,
    0.18,
    (DOOR_GEOM.ptLeft.z + DOOR_GEOM.ptRight.z) * 0.5 + 2.2
  );
  houseGroup.add(bedThreshold);

  // Continuous ceiling covering the entire house (with open sky cutout over the Patio X:241..310, Z:235..351!)
  const ceilParts = [
    // Corridor + Sala + Kitchen + Cuarto 2 ceiling
    { geo: new THREE.PlaneGeometry(722, 462), pos: [-414, H, 231], rot: [Math.PI / 2, 0, 0] },
    // Corridor band in front of our bedroom, patio & vestibule (X: -53..385, Z: 351..462)
    { geo: new THREE.PlaneGeometry(438, 112), pos: [166, H, 406.5], rot: [Math.PI / 2, 0, 0] },
    // Bathroom + vestibule ceiling (excluding patio)
    { geo: new THREE.PlaneGeometry(144, 235), pos: [313, H, 117.5], rot: [Math.PI / 2, 0, 0] },
    { geo: new THREE.PlaneGeometry(75, 116), pos: [347.5, H, 293], rot: [Math.PI / 2, 0, 0] },
    // Cuarto 3 ceiling
    { geo: new THREE.PlaneGeometry(160, 462), pos: [465, H, 231], rot: [Math.PI / 2, 0, 0] }
  ];
  houseGroup.add(new THREE.Mesh(mergeStaticGeometries(ceilParts), ceilMat));

  // Pale overcast timeless afternoon sky dome/planes behind Sala window & above Patio
  const overcastSkyMat = new THREE.MeshBasicMaterial({ color: '#cfd6de', side: THREE.DoubleSide });
  const skyParts = [
    // Overcast sky panel behind Sala sole window & white aluminum door
    { geo: new THREE.PlaneGeometry(360, 260), pos: [-808, 128, 250], rot: [0, Math.PI / 2, 0] },
    // Overcast bright-grey sky canopy above Patio (X = 241..310, Z = 235..351)
    { geo: new THREE.PlaneGeometry(76, 122), pos: [275.5, H + 42, 293], rot: [Math.PI / 2, 0, 0] },
    // Pale grey upper patio lightwell shafts
    { geo: new THREE.BoxGeometry(74, 42, 4), pos: [275.5, H + 21, 234] },
    { geo: new THREE.BoxGeometry(74, 42, 4), pos: [275.5, H + 21, 352] },
    { geo: new THREE.BoxGeometry(4, 42, 120), pos: [240, H + 21, 293] },
    { geo: new THREE.BoxGeometry(4, 42, 120), pos: [311, H + 21, 293] }
  ];
  houseGroup.add(new THREE.Mesh(mergeStaticGeometries(skyParts), overcastSkyMat));

  // White structural masonry walls across the house
  const doorOuterL = HALLWAY_GEOM.origin.x + HALLWAY_GEOM.doorOuterL; // ~144
  const doorOuterR = HALLWAY_GEOM.origin.x + HALLWAY_GEOM.doorOuterR; // ~224
  const wallParts = [
    // Far outer corridor wall (Z = 462, X = -775..545)
    { geo: new THREE.BoxGeometry(1332, H, 10), pos: [-115, H / 2, 467] },
    // 3 protruding corridor pilasters/columns along Z = 462 (exact match to floor plan!)
    { geo: new THREE.BoxGeometry(22, H, 18), pos: [-635, H / 2, 453] },
    { geo: new THREE.BoxGeometry(22, H, 18), pos: [-340, H / 2, 453] },
    { geo: new THREE.BoxGeometry(22, H, 18), pos: [-55,  H / 2, 453] },

    // Back continuous house outer wall (Z = 0) for Sala, Cuarto 2, and Cuarto 3 (Kitchen & Bath get tiled overlays)
    { geo: new THREE.BoxGeometry(336, H, 10), pos: [-608, H / 2, -5] },
    { geo: new THREE.BoxGeometry(246, H, 10), pos: [-174, H / 2, -5] },
    { geo: new THREE.BoxGeometry(166, H, 10), pos: [465, H / 2, -5] },
    // Far right outer wall of Cuarto 3 (X = 545)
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

    // CUARTO 2 corridor wall (Z = 351..361.8, X = -295..-53) with doorway cutout at X = -140..-60 (Y = 0..205)
    { geo: new THREE.BoxGeometry(155, H, 11), pos: [-217.5, H / 2, 356.3] },
    { geo: new THREE.BoxGeometry(80, H - 205, 11), pos: [-100, 205 + (H - 205) / 2, 356.3] },
    { geo: new THREE.BoxGeometry(7, H, 11), pos: [-56.5, H / 2, 356.3] },
    // Wall dividing Kitchen & Cuarto 2 (X = -295, Z = 0..351) — kitchen face gets tile liner
    { geo: new THREE.BoxGeometry(10, H, 356), pos: [-290, H / 2, 178] },
    // Wall dividing Cuarto 2 & our closet/room (X = -53, Z = 0..197.5)
    { geo: new THREE.BoxGeometry(8, H, 200), pos: [-57, H / 2, 99] },

    // Corridor exterior plaster liner along our bedroom (Z = 361.8) with doorway cutout
    { geo: new THREE.BoxGeometry(doorOuterL - (-53) - 0.5, H, 1.2), pos: [(-53 + doorOuterL - 0.5) * 0.5, H / 2, 361.6] },
    { geo: new THREE.BoxGeometry(230 - doorOuterR - 0.5, H, 1.2), pos: [(doorOuterR + 0.5 + 230) * 0.5, H / 2, 361.6] },
    { geo: new THREE.BoxGeometry(doorOuterR - doorOuterL + 1.0, H - 205, 1.2), pos: [(doorOuterL + doorOuterR) * 0.5, 205 + (H - 205) * 0.5, 361.6] },

    // PATIO walls & corridor wall around Black Aluminum Patio Door (X = 241..304, Y = 0..205 at Z = 351..361.8)
    { geo: new THREE.BoxGeometry(11, H, 11), pos: [235.5, H / 2, 356.3] },
    { geo: new THREE.BoxGeometry(8, H, 11), pos: [308, H / 2, 356.3] },
    { geo: new THREE.BoxGeometry(64, H - 205, 11), pos: [272, 205 + (H - 205) * 0.5, 356.3] },
    // Wall separating Patio (X: 241..310) from Bathroom vestibule (X: 310..385) along X = 310, Z = 235..361.8
    { geo: new THREE.BoxGeometry(8, H, 128), pos: [306, H / 2, 298] },
    // Wall between Patio & Bathroom (Z = 235, X = 241..310)
    { geo: new THREE.BoxGeometry(72, H, 8), pos: [275.5, H / 2, 235] },
    // Bathroom door wall transom & narrow jambs (Z = 235, X = 310..385; door cutout X = 314..380, Y = 0..205)
    { geo: new THREE.BoxGeometry(5, H, 8), pos: [312, H / 2, 235] },
    { geo: new THREE.BoxGeometry(6, H, 8), pos: [383, H / 2, 235] },
    { geo: new THREE.BoxGeometry(66, H - 205, 8), pos: [347, 205 + (H - 205) * 0.5, 235] },

    // Wall separating Bathroom/Vestibule from Cuarto 3 (X = 385, Z = 0..362)
    { geo: new THREE.BoxGeometry(10, H, 366), pos: [390, H / 2, 181] },
    // Wall at right end of corridor (X = 385, Z = 362..462) with OPEN 80 cm doorway for Cuarto 3 yellow curtain (Z = 372..452, Y = 0..208)
    { geo: new THREE.BoxGeometry(10, H, 12), pos: [390, H / 2, 366] },
    { geo: new THREE.BoxGeometry(10, H, 12), pos: [390, H / 2, 458] },
    { geo: new THREE.BoxGeometry(10, H - 208, 80), pos: [390, 208 + (H - 208) * 0.5, 412] }
  ];
  const whiteWallsMesh = new THREE.Mesh(mergeStaticGeometries(wallParts), whiteWallMat);
  whiteWallsMesh.receiveShadow = true;
  houseGroup.add(whiteWallsMesh);

  // Corridor & Sala baseboards
  const bbParts = [
    { geo: new THREE.BoxGeometry(1160, 8, 1.2), pos: [-195, 4, 461.4] },
    { geo: new THREE.BoxGeometry(305, 8, 1.2), pos: [-622.5, 4, 0.6] },
    { geo: new THREE.BoxGeometry(1.2, 8, 338), pos: [-774.4, 4, 169] },
    { geo: new THREE.BoxGeometry(doorOuterL - (-53) - 1, 8, 1.2), pos: [(-53 + doorOuterL) * 0.5, 4, 362.4] },
    { geo: new THREE.BoxGeometry(155, 8, 1.2), pos: [-217.5, 4, 362.4] },
    { geo: new THREE.BoxGeometry(1.2, 8, 126), pos: [310.6, 4, 298] },
    { geo: new THREE.BoxGeometry(1.2, 8, 126), pos: [384.4, 4, 298] }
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
  // 4A. White Aluminum Front Door (X = -775, Z = 338..428, locked rattle)
  const frontDoorGroup = new THREE.Group();
  frontDoorGroup.position.set(-775, 0, 383);
  const frontDoorFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(5.5, 205, 4.5), pos: [0, 102.5, -43] },
      { geo: new THREE.BoxGeometry(5.5, 205, 4.5), pos: [0, 102.5, 43] },
      { geo: new THREE.BoxGeometry(5.5, 4.5, 90), pos: [0, 203, 0] },
      // Door leaf aluminum stiles & horizontal mullions
      { geo: new THREE.BoxGeometry(4.0, 202, 5.5), pos: [0.6, 101, -39] },
      { geo: new THREE.BoxGeometry(4.0, 202, 5.5), pos: [0.6, 101, 39] },
      { geo: new THREE.BoxGeometry(4.0, 82, 74), pos: [0.6, 41, 0] },       // solid white aluminum lower panel
      { geo: new THREE.BoxGeometry(4.0, 6.0, 74), pos: [0.6, 122, 0] },
      { geo: new THREE.BoxGeometry(4.0, 6.0, 74), pos: [0.6, 162, 0] },
      { geo: new THREE.BoxGeometry(4.0, 7.0, 74), pos: [0.6, 198, 0] }
    ]),
    whiteAlumMat
  );
  const frontDoorGlass = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(1.0, 34, 72), pos: [0.6, 102, 0] },
      { geo: new THREE.BoxGeometry(1.0, 34, 72), pos: [0.6, 142, 0] },
      { geo: new THREE.BoxGeometry(1.0, 30, 72), pos: [0.6, 180, 0] }
    ]),
    frostedGlassMat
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
  frontDoorGroup.add(frontDoorFrame, frontDoorGlass, frontDoorHandlePivot);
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

  // 4C. Antique Olive-Bronze Golden Long-Pile Shag Rug (Matched to photos 1 & 2)
  const shagRugMat = new THREE.MeshPhysicalMaterial({
    color: '#b09658',
    map: goldenRugPBR.map,
    normalMap: goldenRugPBR.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 0.96,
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
    map: reindeerTex,
    roughness: 0.88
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
    new THREE.MeshStandardMaterial({ map: modernAbstractTex, roughness: 0.78 })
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
    new THREE.MeshStandardMaterial({ map: sunflowersTex, roughness: 0.78 })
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
  // 5. COCINA (X = -440..-295, Z = 0..351) — 25x40 VERTICAL TILES + 7x30 CENEFA
  // ---------------------------------------------------------------------------
  // Kitchen vertical ceramic tile liners on Back wall (Z=0) & Right wall (X=-295)
  const kWallBack = new THREE.Mesh(new THREE.PlaneGeometry(145, H), kitchenWallTileMat);
  kWallBack.position.set(-367.5, H / 2, 0.5);
  const kWallRight = new THREE.Mesh(new THREE.PlaneGeometry(351, H), kitchenWallTileMat);
  kWallRight.rotation.y = -Math.PI / 2;
  kWallRight.position.set(-295.4, H / 2, 175.5);
  houseGroup.add(kWallBack, kWallRight);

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
  // 6. CUARTO 2 (Adjacent Big Bedroom, X = -295..-53) — Door Cracks ~18° Only
  // ---------------------------------------------------------------------------
  const room2DoorPivot = new THREE.Group();
  room2DoorPivot.position.set(-60, 0, 353);
  const room2DoorMat = new THREE.MeshStandardMaterial({ color: '#d8d3c9', roughness: 0.56 });
  const room2DoorLeaf = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(79, 204, 4.2), pos: [-39.5, 102, 0] }
    ]),
    room2DoorMat
  );
  const room2Knob = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 10), chromeMat);
  room2Knob.position.set(-72, 98, 3.6);
  room2DoorPivot.add(room2DoorLeaf, room2Knob);
  tagInteract(room2DoorPivot, 'house_room2_door');
  houseGroup.add(room2DoorPivot);

  // Dim silent silhouette inside Cuarto 2 (visible when door is cracked ~18°)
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

  // ---------------------------------------------------------------------------
  // 7. BAÑO (100% Walkable, X = 241.5..385, Z = 0..235) + PATIO + CUARTO 3
  // ---------------------------------------------------------------------------
  // Tiled Bathroom Walls (X = 241.6 sits cleanly proud of bedroom's X = 230..241 right wall!)
  const bathTileParts = [
    { geo: new THREE.PlaneGeometry(144, H), pos: [313, H / 2, 0.6] },
    { geo: new THREE.PlaneGeometry(235, H), pos: [241.6, H / 2, 117.5], rot: [0, Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(235, H), pos: [384.4, H / 2, 117.5], rot: [0, -Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(70, H),  pos: [276, H / 2, 230.6], rot: [0, Math.PI, 0] }
  ];
  houseGroup.add(new THREE.Mesh(mergeStaticGeometries(bathTileParts), bathTileMat));

  // Bathroom Full-Swing Door (Z = 235, X = 314..380, hinged right at X = 380, swings inward toward -Z)
  const bathDoorPivot = new THREE.Group();
  bathDoorPivot.position.set(380, 0, 233);
  const bathDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(65, 204, 4.0), whiteAlumMat);
  bathDoorLeaf.position.set(-32.5, 102, 0);
  const bathDoorKnobs = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.SphereGeometry(2.3, 12, 10), pos: [-57, 98, 3.6] },
      { geo: new THREE.SphereGeometry(2.3, 12, 10), pos: [-57, 98, -3.6] }
    ]),
    chromeMat
  );
  bathDoorPivot.add(bathDoorLeaf, bathDoorKnobs);
  tagInteract(bathDoorPivot, 'house_bath_door');
  houseGroup.add(bathDoorPivot);

  // Bathroom Pedestal Sink + Faucet + Stream + Bathroom Mirror (flush against tiled wall X = 241.6)
  const bathSinkGroup = new THREE.Group();
  bathSinkGroup.position.set(261, 0, 178);
  const bathSinkPorcelain = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(8.5, 11, 74, 14), pos: [-4, 37, 0] },
      { geo: new THREE.BoxGeometry(36, 12, 50), pos: [0, 80, 0] }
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

  // Bathroom Mirror above sink (mounted flush on tiled wall X = 241.6)
  const bathMirrorGroup = new THREE.Group();
  bathMirrorGroup.position.set(243, 144, 178);
  const bathMirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 68, 52), whiteAlumMat);
  const bathMirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(48, 64),
    new THREE.MeshPhysicalMaterial({ color: '#45505e', roughness: 0.08, metalness: 0.85, clearcoat: 1.0 })
  );
  bathMirrorGlass.rotation.y = Math.PI / 2;
  bathMirrorGlass.position.x = 1.25;
  bathMirrorGroup.add(bathMirrorFrame, bathMirrorGlass);
  tagInteract(bathMirrorGroup, 'house_bath_mirror');
  houseGroup.add(bathMirrorGroup);

  // Bathroom Toilet (Inodoro, X = 267, Z = 114, tank flush against tiled wall X = 241.6)
  const toiletGroup = new THREE.Group();
  toiletGroup.position.set(267, 0, 114);
  const toiletMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(18, 44, 38), pos: [-16, 62, 0] },    // cistern tank
      { geo: new THREE.CylinderGeometry(13, 10, 38, 16), pos: [4, 19, 0] },
      { geo: new THREE.CylinderGeometry(17, 15, 6, 18), pos: [5, 40, 0], scale: [1.18, 1, 0.92] },
      { geo: new THREE.CylinderGeometry(17.2, 17.2, 2.2, 18), pos: [5, 44, 0], scale: [1.18, 1, 0.92] }
    ]),
    porcelainMat
  );
  const flushBtn = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 1.4, 12), chromeMat);
  flushBtn.position.set(-16, 84.6, 0);
  toiletGroup.add(toiletMesh, flushBtn);
  tagInteract(toiletGroup, 'house_bath_toilet');
  houseGroup.add(toiletGroup);

  // Shower Zone (Z = 0..76) with curb, chrome showerhead, periodic falling 3D drip droplet & full spray!
  const showerCurb = new THREE.Mesh(new THREE.BoxGeometry(144, 6, 7), porcelainMat);
  showerCurb.position.set(313, 3, 76);
  houseGroup.add(showerCurb);

  const showerGroup = new THREE.Group();
  showerGroup.position.set(313, 0, 6);
  const showerHeadMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 24, 10), pos: [0, 206, 12], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(5.5, 2.0, 4.5, 16), pos: [0, 202, 22], rot: [0.35, 0, 0] },
      // Chrome valve handle at Y = 112
      { geo: new THREE.CylinderGeometry(3.2, 3.6, 4.5, 12), pos: [0, 112, 2.5], rot: [Math.PI / 2, 0, 0] }
    ]),
    chromeMat
  );
  // Falling single water droplet (animated periodically for eerie stillness!)
  const dripDroplet = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), waterMat);
  dripDroplet.position.set(0, 198, 23);
  dripDroplet.visible = false;

  // Full shower water spray cone (when shower valve is turned on)
  const showerSpray = new THREE.Mesh(
    new THREE.CylinderGeometry(4.5, 18, 196, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: '#d0ebf7', transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
  );
  showerSpray.position.set(0, 100, 26);
  showerSpray.visible = false;
  showerGroup.add(showerHeadMesh, dripDroplet, showerSpray);
  tagInteract(showerGroup, 'house_bath_shower');
  houseGroup.add(showerGroup);

  // ---------------------------------------------------------------------------
  // 8. PATIO CHIQUITO (Black Aluminum Door + Batea + 2 Vertical Laundry Poles)
  // ---------------------------------------------------------------------------
  const patioDoorPivot = new THREE.Group();
  patioDoorPivot.position.set(304, 0, 355);
  const patioDoorFrame = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(5.0, 204, 4.2), pos: [-2.5, 102, 0] },
      { geo: new THREE.BoxGeometry(5.0, 204, 4.2), pos: [-61.5, 102, 0] },
      { geo: new THREE.BoxGeometry(64, 76, 4.2), pos: [-32, 38, 0] },     // lower black aluminum panel
      { geo: new THREE.BoxGeometry(64, 5.5, 4.2), pos: [-32, 138, 0] },
      { geo: new THREE.BoxGeometry(64, 6.0, 4.2), pos: [-32, 201, 0] }
    ]),
    blackAlumMat
  );
  const patioDoorGlass = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(54, 56, 1.0), pos: [-32, 106, 0] },
      { geo: new THREE.BoxGeometry(54, 56, 1.0), pos: [-32, 169, 0] }
    ]),
    new THREE.MeshPhysicalMaterial({ color: '#d4dde6', roughness: 0.16, transparent: true, opacity: 0.42 })
  );
  const patioHandle = new THREE.Mesh(new THREE.BoxGeometry(9, 2.2, 3.2), steelMat);
  patioHandle.position.set(-55, 98, 3.2);
  patioDoorPivot.add(patioDoorFrame, patioDoorGlass, patioHandle);
  tagInteract(patioDoorPivot, 'house_patio_door');
  houseGroup.add(patioDoorPivot);

  // Patio contents visible through the black aluminum door: Batea (concrete lavadero) + 2 vertical laundry poles!
  const bateaMat = new THREE.MeshStandardMaterial({ color: '#c4bfb6', roughness: 0.78 });
  const bateaMesh = new THREE.Mesh(
    mergeStaticGeometries([
      // Concrete legs & ribbed washboard basin against X = 241.5
      { geo: new THREE.BoxGeometry(42, 72, 6), pos: [264, 36, 250] },
      { geo: new THREE.BoxGeometry(42, 72, 6), pos: [264, 36, 316] },
      { geo: new THREE.BoxGeometry(46, 22, 74), pos: [264, 82, 283] },
      { geo: new THREE.BoxGeometry(34, 4, 28), pos: [262, 94, 268], rot: [0, 0, -0.22] } // slanted washboard
    ]),
    bateaMat
  );
  // 2 Vertical Metal Poles for hanging clothes (exact match to user description!)
  const patioPoles = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(2.1, 2.1, 215, 10), pos: [294, 107.5, 258] },
      { geo: new THREE.CylinderGeometry(2.1, 2.1, 215, 10), pos: [294, 107.5, 330] },
      // Clotheslines strung between the two poles
      { geo: new THREE.CylinderGeometry(0.25, 0.25, 72, 6), pos: [294, 174, 294], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(0.25, 0.25, 72, 6), pos: [294, 162, 294], rot: [Math.PI / 2, 0, 0] }
    ]),
    steelMat
  );
  // One faded pale cloth hanging liminally on the patio line (sways gently in the afternoon draft!)
  const patioLaundryPivot = new THREE.Group();
  patioLaundryPivot.position.set(294, 174, 294);
  const patioCloth = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 44, 34),
    new THREE.MeshStandardMaterial({ color: '#d7dce2', roughness: 0.92 })
  );
  patioCloth.position.set(0, -22, 0);
  patioLaundryPivot.add(patioCloth);
  houseGroup.add(bateaMesh, patioPoles, patioLaundryPivot);

  // ---------------------------------------------------------------------------
  // 9. CUARTO 3 (Far Right Corridor End, X = 385) — NO DOOR, YELLOW CURTAIN ONLY!
  // ---------------------------------------------------------------------------
  const r3Rod = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 84, 10), blackAlumMat);
  r3Rod.rotation.x = Math.PI / 2;
  r3Rod.position.set(385, 206, 412);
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
  room3CurtainPivot.position.set(385.5, 206, 412);
  const room3CurtainMesh = new THREE.Mesh(makePleatedCurtainGeo(80, 198), r3CurtainMat);
  room3CurtainMesh.rotation.y = -Math.PI / 2;
  room3CurtainMesh.position.set(0, -99, 0);
  room3CurtainPivot.add(room3CurtainMesh);
  tagInteract(room3CurtainPivot, 'house_room3_curtain');
  houseGroup.add(room3CurtainPivot);

  // Dim dusty silhouette inside Cuarto 3 (bare bed frame & low table hinted past the yellow curtain)
  const room3Silhouette = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(118, 42, 185), pos: [478, 21, 185] },
      { geo: new THREE.BoxGeometry(44, 72, 130), pos: [520, 36, 365] }
    ]),
    new THREE.MeshStandardMaterial({ color: '#454950', roughness: 0.96 })
  );
  houseGroup.add(room3Silhouette);

  // ---------------------------------------------------------------------------
  // 10. WALL LIGHT SWITCHES (1.50 m Height — Sala, Cocina, Baño) — Start OFF!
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
  const swBath = makeWallSwitch(311.5, 254, Math.PI / 2, 'house_switch_bath');

  // Ceiling bulb fixtures (start unlit for dim overcast afternoon)
  const bulbSalaMat = new THREE.MeshStandardMaterial({ color: '#dfe2e6', emissive: '#ffebd0', emissiveIntensity: 0.0 });
  const bulbKitchenMat = new THREE.MeshStandardMaterial({ color: '#dfe2e6', emissive: '#ebf2fa', emissiveIntensity: 0.0 });
  const bulbBathMat = new THREE.MeshStandardMaterial({ color: '#dfe2e6', emissive: '#edf5fc', emissiveIntensity: 0.0 });
  const bulbSala = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.2, 20), bulbSalaMat);
  bulbSala.position.set(-600, H - 0.8, 225);
  const bulbKitchen = new THREE.Mesh(new THREE.BoxGeometry(10, 2.2, 95), bulbKitchenMat);
  bulbKitchen.position.set(-372, H - 1.2, 185);
  const bulbBath = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 1.2, 20), bulbBathMat);
  bulbBath.position.set(308, H - 0.8, 128);
  houseGroup.add(bulbSala, bulbKitchen, bulbBath);

  // ---------------------------------------------------------------------------
  // 11. INVARIANT HOUSE POINT LIGHTS (Photorealistic desaturated overcast daylight)
  // ---------------------------------------------------------------------------
  // 1) Soft melancholic overcast-afternoon amber light filtered through the ochre damask Sala curtain
  const salaOrangeLight = new THREE.PointLight('#d8b27c', 0, 720, 1.15);
  salaOrangeLight.position.set(-718, 168, 223);

  // 2) Sala / Corridor ceiling fill (soft muted warm-neutral daylight bounce when OFF, crisp indoor warm-white when ON)
  const salaCeilingLight = new THREE.PointLight('#d6bc96', 0, 620, 1.2);
  salaCeilingLight.position.set(-578, H - 18, 255);

  // 3) Kitchen light (cool-neutral overcast spill when OFF, clean kitchen fluorescent when ON; shifts cool when fridge opens)
  const kitchenLight = new THREE.PointLight('#d6dde6', 0, 480, 1.25);
  kitchenLight.position.set(-372, H - 20, 210);

  // 4) Pale overcast afternoon daylight spilling from the Patio skylight down the corridor
  const patioSkyLight = new THREE.PointLight('#cbd2dc', 0, 560, 1.2);
  patioSkyLight.position.set(275, H - 16, 336);

  // 5) Bathroom ceiling light (dim overcast bounce when OFF, bright cool tile bulb when ON)
  const bathLight = new THREE.PointLight('#cfdbe5', 0, 340, 1.3);
  bathLight.position.set(313, H - 18, 132);

  houseGroup.add(salaOrangeLight, salaCeilingLight, kitchenLight, patioSkyLight, bathLight);

  // ---------------------------------------------------------------------------
  // 12. STATE & VISUAL SETTERS
  // ---------------------------------------------------------------------------
  let visible = false;
  const lightsOn = { sala: false, kitchen: false, bath: false };
  let salaCurtainOpen = 0; // 0 = closed (soft melancholic ochre cast), 1 = slightly parted
  let fridgeOpen = 0;
  let bathDoorOpen = 0;
  let room2DoorOpen = 0;
  let patioDoorOpen = 0;

  function syncLights() {
    if (!visible) {
      salaOrangeLight.intensity = 0;
      salaCeilingLight.intensity = 0;
      kitchenLight.intensity = 0;
      patioSkyLight.intensity = 0;
      bathLight.intensity = 0;
      return;
    }

    // Subtle photographic overcast-amber afternoon daylight filtered through the ochre curtain
    salaOrangeLight.color.set(salaCurtainOpen > 0.3 ? '#e4cfa8' : '#d8b47c');
    salaOrangeLight.intensity = 152 + salaCurtainOpen * 28;

    // Sala ceiling switch
    if (lightsOn.sala) {
      salaCeilingLight.color.set('#f7efe2');
      salaCeilingLight.intensity = 104;
      bulbSalaMat.emissiveIntensity = 2.4;
    } else {
      salaCeilingLight.color.set('#d8c2a0');
      salaCeilingLight.intensity = 58;
      bulbSalaMat.emissiveIntensity = 0.0;
    }

    // Kitchen switch + fridge cold glow
    if (lightsOn.kitchen) {
      kitchenLight.color.set('#edf3fa');
      kitchenLight.intensity = 88;
      bulbKitchenMat.emissiveIntensity = 2.2;
    } else if (fridgeOpen > 0.15) {
      kitchenLight.color.set('#a8d2ee');
      kitchenLight.intensity = 24 + fridgeOpen * 38;
      bulbKitchenMat.emissiveIntensity = 0.0;
    } else {
      kitchenLight.color.set('#cbd2dc');
      kitchenLight.intensity = 24;
      bulbKitchenMat.emissiveIntensity = 0.0;
    }
    fridgeInnerMat.emissiveIntensity = fridgeOpen * 1.8;

    // Overcast grey patio daylight
    patioSkyLight.intensity = 68 + patioDoorOpen * 18;

    // Bathroom switch
    if (lightsOn.bath) {
      bathLight.color.set('#edf4fa');
      bathLight.intensity = 84;
      bulbBathMat.emissiveIntensity = 2.3;
    } else {
      bathLight.color.set('#c4ced8');
      bathLight.intensity = 20 + bathDoorOpen * 12;
      bulbBathMat.emissiveIntensity = 0.0;
    }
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

  function setPatioLaundrySway(sway = 0) {
    patioLaundryPivot.rotation.z = sway * 0.08;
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
    bathDoorPivot.rotation.y = bathDoorOpen * 1.48;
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
    patioDoorPivot.rotation.y = patioDoorOpen * 0.22 + rattle * 0.03;
    syncLights();
  }

  return {
    group: houseGroup,
    interactables,
    setVisible,
    isVisible: () => visible,
    getLightsState: () => ({ ...lightsOn }),
    setRoomLight,
    setRockerAngle,
    setSalaCurtain,
    setRoom3Curtain,
    setPatioLaundrySway,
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
    setDripDropProgress,
    setPatioDoorOpen,
    get patioDoorOpen() { return patioDoorOpen; },
    get salaCurtainOpen() { return salaCurtainOpen; }
  };
}
