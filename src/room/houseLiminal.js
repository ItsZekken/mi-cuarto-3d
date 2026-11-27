import * as THREE from 'three';
import { H, WALL_T, DOOR_GEOM, HALLWAY_GEOM, ROCKER_SPAWN, HOUSE_LAYOUT } from './constants.js';
import {
  makeVenetianPlasterOrangePBR,
  makeKitchenTilePBR,
  makeKitchenCenefaTex,
  makeGoldenShagRugPBR,
  makeWovenCostenaFiberTex,
  makeSunflowersPaintingTex,
  makeTranslucentCurtainTex,
  getFabricWeaveNormalMap
} from './textures.js';
import { mergeStaticGeometries } from './optimizer.js';

// =============================================================================
// LIMINAL OVERCAST-AFTERNOON HOUSE EXTENSION (Visible ONLY in Play Mode "Habitar")
// Models the complete house around the existing bedroom (X: 0..230, Z: 0..351):
//   - Sala/Comedor (X: -775..-470) bathed in melancholic orange daylight from the
//     sole yellow-orange curtained window, with white aluminum front door, blue
//     2-piece L-sectional, golden shag rug, 2-ellipse glass coffee table, black
//     wood+glass dining set, classic coastal wooden rocking chair (mecedora costeña),
//     and antique filigree-framed sunflowers-on-blue painting.
//   - 30 cm matte Venetian-plaster orange divider wall with pass-through opening.
//   - Vertical-tiled (25x40 cm) + 7x30 cm decorative cenefa kitchen with opening
//     fridge, 4-burner stove, working sink, and microwave.
//   - Crackable Cuarto 2 (big bedroom next door).
//   - Walkable ceramic-tiled Bathroom (working sink, dripping/working shower,
//     flushable toilet, mirror) + Black-aluminum-door Patio (batea + 2 laundry
//     poles under overcast grey sky) + Yellow-curtained Cuarto 3 at corridor end.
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
  // 1. SHARED PROCEDURAL MATERIALS (All matte/authentic domestic finishes)
  // ---------------------------------------------------------------------------
  const fabricNormal = getFabricWeaveNormalMap();
  const venetianOrange = makeVenetianPlasterOrangePBR(2.2, 1.5);
  const kitchenTile = makeKitchenTilePBR(4.0, 2.8);
  const kitchenCenefaTex = makeKitchenCenefaTex(6.0);
  const goldenRugPBR = makeGoldenShagRugPBR();
  const wovenFiber = makeWovenCostenaFiberTex();
  const sunflowersTex = makeSunflowersPaintingTex();
  const curtainTex = makeTranslucentCurtainTex();

  const whiteWallMat = new THREE.MeshStandardMaterial({
    color: '#eae8e3',
    map: plasterClean.map,
    normalMap: plasterClean.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughness: 0.92,
    metalness: 0.0
  });
  const ceilMat = new THREE.MeshStandardMaterial({ color: '#eceae5', roughness: 0.94 });
  const baseboardMat = new THREE.MeshStandardMaterial({ color: '#dbd6cc', roughness: 0.45 });
  const floorTileMat = new THREE.MeshPhysicalMaterial({
    color: '#e8e5df',
    map: floorPBR.map,
    normalMap: floorPBR.normalMap,
    normalScale: new THREE.Vector2(0.36, 0.36),
    roughness: 0.68,
    clearcoat: 0.24,
    clearcoatRoughness: 0.32
  });
  const bathFloorMat = new THREE.MeshPhysicalMaterial({
    color: '#dfe5e8',
    map: floorPBR.map,
    normalMap: floorPBR.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.56,
    clearcoat: 0.32,
    clearcoatRoughness: 0.28
  });
  const patioFloorMat = new THREE.MeshStandardMaterial({
    color: '#b7b4ad',
    roughness: 0.88
  });

  // Matte Venetian plaster orange (lost gloss -> high roughness, subtle 2-tone trowel visual texture)
  const venetianOrangeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: venetianOrange.map,
    roughness: 0.82,
    metalness: 0.0
  });

  // Vertical kitchen ceramic tiles 25x40 cm
  const kitchenWallTileMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: kitchenTile.map,
    normalMap: kitchenTile.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.26,
    clearcoat: 0.38,
    clearcoatRoughness: 0.22
  });
  const cenefaMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: kitchenCenefaTex,
    roughness: 0.28,
    clearcoat: 0.35
  });

  const bathTileMat = new THREE.MeshPhysicalMaterial({
    color: '#edf2f5',
    map: kitchenTile.map,
    normalMap: kitchenTile.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.28,
    clearcoat: 0.36
  });

  const blueSofaMat = new THREE.MeshPhysicalMaterial({
    color: '#174b8c',
    normalMap: fabricNormal,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughness: 0.86,
    sheen: 0.45,
    sheenRoughness: 0.72
  });
  const blackWoodMat = new THREE.MeshStandardMaterial({
    color: '#17181c',
    roughness: 0.36,
    metalness: 0.04
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#cfd6df',
    roughness: 0.22,
    metalness: 0.88
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.14,
    metalness: 0.94
  });
  const whiteAlumMat = new THREE.MeshStandardMaterial({
    color: '#eef1f4',
    roughness: 0.34,
    metalness: 0.48
  });
  const blackAlumMat = new THREE.MeshStandardMaterial({
    color: '#181a1f',
    roughness: 0.38,
    metalness: 0.52
  });
  const frostedGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#cfd8e2',
    emissive: '#aeb9c7',
    emissiveIntensity: 0.26,
    roughness: 0.42,
    transparent: true,
    opacity: 0.72
  });
  const clearGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#dfecee',
    roughness: 0.06,
    metalness: 0.04,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.30,
    depthWrite: false
  });
  const blackOpaqueGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#090b0f',
    roughness: 0.07,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08
  });
  const porcelainMat = new THREE.MeshPhysicalMaterial({
    color: '#f4f6f8',
    roughness: 0.16,
    clearcoat: 0.65,
    clearcoatRoughness: 0.12
  });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#c8e6f5',
    roughness: 0.08,
    transparent: true,
    opacity: 0.56,
    depthWrite: false
  });

  // ---------------------------------------------------------------------------
  // 2. FLOORS, CEILINGS & WHITE STRUCTURAL ENVELOPE
  // ---------------------------------------------------------------------------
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
    { geo: new THREE.PlaneGeometry(160, 462), pos: [465, 0.01, 231], rot: [-Math.PI / 2, 0, 0] }
  ];
  const mainFloorMesh = new THREE.Mesh(mergeStaticGeometries(floorParts), floorTileMat);
  mainFloorMesh.receiveShadow = true;
  houseGroup.add(mainFloorMesh);

  // Bathroom + vestibule tiled floor (starts at X = 241 outside bedroom's 11 cm right wall)
  const bathFloorMesh = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.PlaneGeometry(144, 235), pos: [313, 0.03, 117.5], rot: [-Math.PI / 2, 0, 0] },
      { geo: new THREE.PlaneGeometry(75, 127), pos: [347.5, 0.03, 298.5], rot: [-Math.PI / 2, 0, 0] }
    ]),
    bathFloorMat
  );
  bathFloorMesh.receiveShadow = true;
  houseGroup.add(bathFloorMesh);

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
    color: '#f0b248',
    map: curtainTex,
    emissive: '#e8982c',
    emissiveIntensity: 0.72,
    roughness: 0.88,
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

  // 4C. Golden Long-Pile Shag Rug (Alfombra dorada de pelos largos)
  const shagRugMat = new THREE.MeshPhysicalMaterial({
    color: '#d8ae4e',
    map: goldenRugPBR.map,
    normalMap: goldenRugPBR.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.94,
    sheen: 0.55,
    sheenColor: new THREE.Color('#f0d486')
  });
  const shagRug = new THREE.Mesh(new THREE.BoxGeometry(224, 1.8, 176), shagRugMat);
  shagRug.position.set(-626, 0.9, 126);
  shagRug.receiveShadow = true;
  houseGroup.add(shagRug);

  // 4D. Blue 2-Piece L-Sectional Sofa (Muebles azules formando una L)
  const sofaParts = [
    // Piece 1 (along back wall Z = 0, facing +Z): X = -742..-522, Z = 8..86
    { geo: new THREE.BoxGeometry(218, 22, 76), pos: [-632, 16, 47] },       // base deck
    { geo: new THREE.BoxGeometry(70, 14, 62), pos: [-702, 34, 52] },        // cushion 1
    { geo: new THREE.BoxGeometry(70, 14, 62), pos: [-630, 34, 52] },        // cushion 2
    { geo: new THREE.BoxGeometry(70, 14, 62), pos: [-558, 34, 52] },        // cushion 3
    { geo: new THREE.BoxGeometry(218, 44, 18), pos: [-632, 48, 18] },       // rear backrest frame
    { geo: new THREE.BoxGeometry(68, 36, 15), pos: [-702, 56, 29], rot: [-0.14, 0, 0] },
    { geo: new THREE.BoxGeometry(68, 36, 15), pos: [-630, 56, 29], rot: [-0.14, 0, 0] },
    { geo: new THREE.BoxGeometry(68, 36, 15), pos: [-558, 56, 29], rot: [-0.14, 0, 0] },
    { geo: new THREE.BoxGeometry(16, 38, 76), pos: [-734, 38, 47] },        // left armrest

    // Piece 2 (along divider side X = -476, facing -X): X = -558..-478, Z = 86..190
    { geo: new THREE.BoxGeometry(78, 22, 104), pos: [-518, 16, 138] },      // base deck
    { geo: new THREE.BoxGeometry(62, 14, 50), pos: [-524, 34, 112] },       // cushion 4
    { geo: new THREE.BoxGeometry(62, 14, 50), pos: [-524, 34, 163] },       // cushion 5
    { geo: new THREE.BoxGeometry(18, 44, 104), pos: [-487, 48, 138] },      // side backrest frame
    { geo: new THREE.BoxGeometry(15, 36, 48), pos: [-498, 56, 112], rot: [0, 0, 0.14] },
    { geo: new THREE.BoxGeometry(15, 36, 48), pos: [-498, 56, 163], rot: [0, 0, 0.14] },
    { geo: new THREE.BoxGeometry(78, 38, 16), pos: [-518, 38, 184] }        // front armrest
  ];
  const sofaMesh = new THREE.Mesh(mergeStaticGeometries(sofaParts), blueSofaMat);
  sofaMesh.receiveShadow = true;
  houseGroup.add(sofaMesh);

  // Sofa dark feet
  const sofaFeetParts = [
    [-736, 3, 14], [-736, 3, 80], [-528, 3, 14], [-486, 3, 92], [-486, 3, 184], [-552, 3, 184]
  ].map((p) => ({ geo: new THREE.CylinderGeometry(2.4, 1.8, 6, 8), pos: p }));
  houseGroup.add(new THREE.Mesh(mergeStaticGeometries(sofaFeetParts), blackWoodMat));

  // 4E. Two-Ellipse Glass Coffee Table (Bottom: opaque black glass; Top: clear glass at offset angle; 2 silver steel legs piercing lower ellipse)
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
  coffeeTableGroup.position.set(-644, 1.8, 150);

  const lowerEllipse = new THREE.Mesh(makeEllipseSlabGeo(41, 24, 1.4), blackOpaqueGlassMat);
  lowerEllipse.position.y = 17.0;
  lowerEllipse.rotation.y = -0.18;

  const upperEllipse = new THREE.Mesh(makeEllipseSlabGeo(41, 24, 1.1), clearGlassMat);
  upperEllipse.position.y = 42.0;
  upperEllipse.rotation.y = 0.11;

  // Subtle green-tinted polished edge ring on the clear upper glass ellipse so its silhouette reads sharply!
  const upperRimPts = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    upperRimPts.push(new THREE.Vector3(Math.cos(a) * 41.2, 41.4, Math.sin(a) * 24.2));
  }
  const upperRim = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(upperRimPts),
    new THREE.LineBasicMaterial({ color: '#9cc2c4', transparent: true, opacity: 0.65 })
  );
  upperRim.rotation.y = 0.11;

  // Two brushed silver steel/aluminum cylindrical legs piercing straight through the black ellipse up to the clear top
  const tableLegs = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(2.5, 2.5, 41.0, 16), pos: [-17.5, 20.5, 3.0] },
      { geo: new THREE.CylinderGeometry(2.5, 2.5, 41.0, 16), pos: [17.5, 20.5, -3.0] },
      // Collars at lower black ellipse pass-through & support discs under top glass
      { geo: new THREE.CylinderGeometry(3.8, 3.8, 2.2, 16), pos: [-17.5, 16.3, 3.0] },
      { geo: new THREE.CylinderGeometry(3.8, 3.8, 2.2, 16), pos: [17.5, 16.3, -3.0] },
      { geo: new THREE.CylinderGeometry(4.4, 4.4, 1.0, 16), pos: [-17.5, 40.7, 3.0] },
      { geo: new THREE.CylinderGeometry(4.4, 4.4, 1.0, 16), pos: [17.5, 40.7, -3.0] },
      { geo: new THREE.CylinderGeometry(4.0, 4.5, 1.2, 16), pos: [-17.5, 0.6, 3.0] },
      { geo: new THREE.CylinderGeometry(4.0, 4.5, 1.2, 16), pos: [17.5, 0.6, -3.0] }
    ]),
    steelMat
  );
  coffeeTableGroup.add(lowerEllipse, upperEllipse, upperRim, tableLegs);
  tagInteract(coffeeTableGroup, 'house_coffee_table');
  houseGroup.add(coffeeTableGroup);

  // 4F. Sunflowers on Blue Painting in Antique Ornate Filigree Wooden Frame (on Z = 0 wall behind sectional!)
  const paintingPivot = new THREE.Group();
  paintingPivot.position.set(-632, 148, 2.2);
  const antiqueWoodMat = new THREE.MeshStandardMaterial({ color: '#3b2414', roughness: 0.56, metalness: 0.08 });
  const filigreeGoldMat = new THREE.MeshStandardMaterial({ color: '#9c7c3e', roughness: 0.42, metalness: 0.62 });

  const pw = 92;
  const ph = 70;
  const frameOuter = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(pw + 12, 6.2, 4.2), pos: [0, ph / 2 + 3.1, 0] },
      { geo: new THREE.BoxGeometry(pw + 12, 6.2, 4.2), pos: [0, -ph / 2 - 3.1, 0] },
      { geo: new THREE.BoxGeometry(6.2, ph + 12, 4.2), pos: [-pw / 2 - 3.1, 0, 0] },
      { geo: new THREE.BoxGeometry(6.2, ph + 12, 4.2), pos: [pw / 2 + 3.1, 0, 0] },
      // Stepped inner carved molding
      { geo: new THREE.BoxGeometry(pw + 4, 2.4, 5.2), pos: [0, ph / 2 + 1.0, 0.6] },
      { geo: new THREE.BoxGeometry(pw + 4, 2.4, 5.2), pos: [0, -ph / 2 - 1.0, 0.6] },
      { geo: new THREE.BoxGeometry(2.4, ph + 4, 5.2), pos: [-pw / 2 - 1.0, 0, 0.6] },
      { geo: new THREE.BoxGeometry(2.4, ph + 4, 5.2), pos: [pw / 2 + 1.0, 0, 0.6] }
    ]),
    antiqueWoodMat
  );
  // Sculpted antique filigree corner rosettes & mid-rail scrollwork ornaments
  const filigreeParts = [];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
    filigreeParts.push(
      { geo: new THREE.TorusGeometry(3.4, 0.9, 8, 16), pos: [sx * (pw / 2 + 3.6), sy * (ph / 2 + 3.6), 2.3] },
      { geo: new THREE.SphereGeometry(1.8, 10, 8), pos: [sx * (pw / 2 + 3.6), sy * (ph / 2 + 3.6), 2.6] },
      { geo: new THREE.BoxGeometry(10, 1.4, 1.2), pos: [sx * (pw / 2 - 4), sy * (ph / 2 + 3.4), 2.3] },
      { geo: new THREE.BoxGeometry(1.4, 10, 1.2), pos: [sx * (pw / 2 + 3.4), sy * (ph / 2 - 4), 2.3] }
    );
  });
  // Center rail filigree medallions + inner gold liner
  filigreeParts.push(
    { geo: new THREE.TorusGeometry(2.8, 0.75, 8, 14), pos: [0, ph / 2 + 3.6, 2.3], scale: [2.2, 0.85, 1] },
    { geo: new THREE.TorusGeometry(2.8, 0.75, 8, 14), pos: [0, -ph / 2 - 3.6, 2.3], scale: [2.2, 0.85, 1] },
    { geo: new THREE.TorusGeometry(2.8, 0.75, 8, 14), pos: [-pw / 2 - 3.6, 0, 2.3], scale: [0.85, 2.2, 1] },
    { geo: new THREE.TorusGeometry(2.8, 0.75, 8, 14), pos: [pw / 2 + 3.6, 0, 2.3], scale: [0.85, 2.2, 1] },
    { geo: new THREE.BoxGeometry(pw + 1.4, 0.9, 1.2), pos: [0, ph / 2 + 0.3, 1.8] },
    { geo: new THREE.BoxGeometry(pw + 1.4, 0.9, 1.2), pos: [0, -ph / 2 - 0.3, 1.8] },
    { geo: new THREE.BoxGeometry(0.9, ph + 1.4, 1.2), pos: [-pw / 2 - 0.3, 0, 1.8] },
    { geo: new THREE.BoxGeometry(0.9, ph + 1.4, 1.2), pos: [pw / 2 + 0.3, 0, 1.8] }
  );
  const frameFiligree = new THREE.Mesh(mergeStaticGeometries(filigreeParts), filigreeGoldMat);
  const paintingCanvas = new THREE.Mesh(
    new THREE.PlaneGeometry(pw, ph),
    new THREE.MeshStandardMaterial({ map: sunflowersTex, roughness: 0.78 })
  );
  paintingCanvas.position.z = 1.2;
  paintingPivot.add(frameOuter, frameFiligree, paintingCanvas);
  tagInteract(paintingPivot, 'house_sunflowers');
  houseGroup.add(paintingPivot);

  // 4G. Dining Table (Black wood top + glossy non-see-through glass plate resting on top) + 4 Black/Blue-Cushion Chairs
  const diningGroup = new THREE.Group();
  diningGroup.position.set(-526, 0, 266);

  const diningWoodParts = [
    // Solid black wood tabletop (102 x 70 cm, Y = 72..75.5)
    { geo: new THREE.BoxGeometry(102, 3.6, 70), pos: [0, 73.5, 0] },
    { geo: new THREE.BoxGeometry(92, 5.5, 60), pos: [0, 69.5, 0] },
    // 4 tapered black wood legs
    { geo: new THREE.BoxGeometry(5.5, 72, 5.5), pos: [-45, 36, -29] },
    { geo: new THREE.BoxGeometry(5.5, 72, 5.5), pos: [45, 36, -29] },
    { geo: new THREE.BoxGeometry(5.5, 72, 5.5), pos: [-45, 36, 29] },
    { geo: new THREE.BoxGeometry(5.5, 72, 5.5), pos: [45, 36, 29] }
  ];
  const diningCushionParts = [];

  // 4 dining chairs: black wood legs & slatted backrest + blue cushion matching sectional
  const chairSpecs = [
    { x: 0, z: -42, rotY: 0 },
    { x: 0, z: 42, rotY: Math.PI },
    { x: -58, z: 0, rotY: Math.PI / 2 },
    { x: 58, z: 0, rotY: -Math.PI / 2 }
  ];
  chairSpecs.forEach((cs) => {
    const cCos = Math.cos(cs.rotY);
    const cSin = Math.sin(cs.rotY);
    const toW = (lx, ly, lz) => [cs.x + lx * cCos + lz * cSin, ly, cs.z - lx * cSin + lz * cCos];
    const localWood = [
      // 4 legs
      { s: [3.2, 44, 3.2], p: [-17, 22, -16] },
      { s: [3.2, 44, 3.2], p: [17, 22, -16] },
      { s: [3.2, 92, 3.2], p: [-17, 46, -18] }, // rear uprights
      { s: [3.2, 92, 3.2], p: [17, 46, -18] },
      { s: [3.2, 44, 3.2], p: [-17, 22, 16] },
      { s: [3.2, 44, 3.2], p: [17, 22, 16] },
      // Seat rail & horizontal backrest slats
      { s: [37, 3.2, 36], p: [0, 43, 0] },
      { s: [35, 6.5, 2.2], p: [0, 88, -18] },
      { s: [35, 5.2, 2.0], p: [0, 74, -18] },
      { s: [35, 4.5, 2.0], p: [0, 61, -18] }
    ];
    localWood.forEach((part) => {
      diningWoodParts.push({
        geo: new THREE.BoxGeometry(part.s[0], part.s[1], part.s[2]),
        pos: toW(part.p[0], part.p[1], part.p[2]),
        rot: [0, cs.rotY, 0]
      });
    });
    diningCushionParts.push({
      geo: new THREE.BoxGeometry(36.5, 4.5, 35.5),
      pos: toW(0, 46.8, 0.5),
      rot: [0, cs.rotY, 0]
    });
  });

  diningGroup.add(new THREE.Mesh(mergeStaticGeometries(diningWoodParts), blackWoodMat));
  diningGroup.add(new THREE.Mesh(mergeStaticGeometries(diningCushionParts), blueSofaMat));

  // Glass plate resting directly on top of the solid black wood tabletop (glossy glass reflection, non-see-through!)
  const tableGlassOverlay = new THREE.Mesh(
    new THREE.BoxGeometry(103.6, 0.9, 71.6),
    new THREE.MeshPhysicalMaterial({
      color: '#a8c2be',
      roughness: 0.05,
      metalness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.22
    })
  );
  tableGlassOverlay.position.y = 75.85;
  diningGroup.add(tableGlassOverlay);
  houseGroup.add(diningGroup);

  // 4H. Classic Colombian Coastal Rocking Chair (Mecedora Costeña — Spawn Seat!)
  const rockerRoot = new THREE.Group();
  rockerRoot.position.set(ROCKER_SPAWN.seatPos.x, 0, ROCKER_SPAWN.seatPos.z);
  rockerRoot.rotation.y = ROCKER_SPAWN.chairRotY;

  const rockerPivot = new THREE.Group();
  rockerRoot.add(rockerPivot);

  const rockerWoodMat = new THREE.MeshStandardMaterial({
    color: '#9d7044',
    roughness: 0.56,
    metalness: 0.03
  });
  const rockerFiberMat = new THREE.MeshStandardMaterial({
    color: '#e6c57a',
    map: wovenFiber.map,
    alphaMap: wovenFiber.alphaMap,
    alphaTest: 0.36,
    roughness: 0.78,
    side: THREE.DoubleSide
  });

  const rockerWoodParts = [];
  [-24, 24].forEach((sx) => {
    // Curved bottom wooden rocker runner (contacts floor at Z = 0, Y = 1.6)
    const runnerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 11.5, -36),
      new THREE.Vector3(sx, 3.6, -18),
      new THREE.Vector3(sx, 1.6, 0),
      new THREE.Vector3(sx, 3.8, 19),
      new THREE.Vector3(sx, 13.0, 38)
    ]);
    rockerWoodParts.push({ geo: new THREE.TubeGeometry(runnerCurve, 22, 1.65, 8, false) });

    // Front leg & curved tall rear backrest upright
    rockerWoodParts.push(
      { geo: new THREE.CylinderGeometry(1.55, 1.7, 57, 10), pos: [sx, 33, -18], rot: [0.06, 0, 0] },
      { geo: new THREE.CylinderGeometry(1.65, 1.75, 42, 10), pos: [sx, 23, 18], rot: [-0.08, 0, 0] }
    );
    const backPostCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 40, 18),
      new THREE.Vector3(sx, 74, 25),
      new THREE.Vector3(sx, 109, 31)
    ]);
    rockerWoodParts.push({ geo: new THREE.TubeGeometry(backPostCurve, 14, 1.55, 8, false) });

    // Sculpted curved wooden armrest
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 60, -21),
      new THREE.Vector3(sx, 61.5, -4),
      new THREE.Vector3(sx, 58, 21)
    ]);
    rockerWoodParts.push({ geo: new THREE.TubeGeometry(armCurve, 12, 1.8, 8, false) });
  });
  // Horizontal stretchers, seat rails & arched top crest rail
  const crestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-24, 108, 31),
    new THREE.Vector3(0, 114.5, 32),
    new THREE.Vector3(24, 108, 31)
  ]);
  rockerWoodParts.push(
    { geo: new THREE.TubeGeometry(crestCurve, 14, 1.85, 8, false) },
    { geo: new THREE.CylinderGeometry(1.3, 1.3, 48, 8), pos: [0, 42, -18], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(1.3, 1.3, 48, 8), pos: [0, 40, 18], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(1.1, 1.1, 48, 8), pos: [0, 16, -16], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(1.1, 1.1, 48, 8), pos: [0, 16, 16], rot: [0, 0, Math.PI / 2] }
  );
  rockerPivot.add(new THREE.Mesh(mergeStaticGeometries(rockerWoodParts), rockerWoodMat));

  // Woven synthetic yellowish-tan seat & reclined backrest (with real tiny holes!)
  const rockerSeat = new THREE.Mesh(new THREE.PlaneGeometry(45, 38), rockerFiberMat);
  rockerSeat.rotation.x = -Math.PI / 2 + 0.05;
  rockerSeat.position.set(0, 41.5, 0);
  const rockerBack = new THREE.Mesh(new THREE.PlaneGeometry(45, 67), rockerFiberMat);
  rockerBack.rotation.x = -0.20;
  rockerBack.position.set(0, 74, 24.5);
  rockerPivot.add(rockerSeat, rockerBack);
  tagInteract(rockerRoot, 'house_rocker');
  houseGroup.add(rockerRoot);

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

  // Microwave (Microondas) on counter (X = -322, Z = 205)
  const microwaveGroup = new THREE.Group();
  microwaveGroup.position.set(-322, 104, 205);
  const mwBody = new THREE.Mesh(new THREE.BoxGeometry(34, 28, 46), new THREE.MeshStandardMaterial({ color: '#dde1e6', roughness: 0.34, metalness: 0.25 }));
  const mwWindowMat = new THREE.MeshStandardMaterial({ color: '#14171d', emissive: '#ffcf7a', emissiveIntensity: 0.0, roughness: 0.16 });
  const mwWindow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 18, 30), mwWindowMat);
  mwWindow.position.set(-16.8, 0, -4);
  microwaveGroup.add(mwBody, mwWindow);
  tagInteract(microwaveGroup, 'house_microwave');
  houseGroup.add(microwaveGroup);

  // Refrigerator (Nevera) near corridor mouth (X = -327, Z = 310, facing -X into kitchen)
  const fridgeGroup = new THREE.Group();
  fridgeGroup.position.set(-327, 0, 310);
  const fridgeMat = new THREE.MeshPhysicalMaterial({ color: '#e6eaee', roughness: 0.24, metalness: 0.18, clearcoat: 0.42 });
  const fridgeInnerMat = new THREE.MeshStandardMaterial({ color: '#d8eaf5', emissive: '#8cc9f0', emissiveIntensity: 0.0, roughness: 0.55 });

  // Hollow fridge cabinet so opening the door reveals sparse liminal items & cold glow!
  const fridgeCabinet = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(6, 174, 62), pos: [27, 87, 0] },      // rear wall
      { geo: new THREE.BoxGeometry(58, 174, 4), pos: [1, 87, -29] },     // side
      { geo: new THREE.BoxGeometry(58, 174, 4), pos: [1, 87, 29] },      // side
      { geo: new THREE.BoxGeometry(58, 5, 62), pos: [1, 2.5, 0] },       // bottom
      { geo: new THREE.BoxGeometry(58, 5, 62), pos: [1, 171.5, 0] },     // top
      { geo: new THREE.BoxGeometry(56, 4, 58), pos: [1, 126, 0] }        // freezer divider
    ]),
    fridgeMat
  );
  const fridgeBackGlow = new THREE.Mesh(new THREE.PlaneGeometry(54, 118), fridgeInnerMat);
  fridgeBackGlow.rotation.y = -Math.PI / 2;
  fridgeBackGlow.position.set(23.5, 64, 0);

  // Sparse liminal fridge contents (shelves, water pitcher, 2 bottles, lonely tupperware)
  const fridgeShelves = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(46, 1.2, 54), pos: [2, 42, 0] },
      { geo: new THREE.BoxGeometry(46, 1.2, 54), pos: [2, 82, 0] }
    ]),
    clearGlassMat
  );
  const fridgeItems = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(4.6, 5.2, 22, 12), pos: [4, 94, -12] }, // water pitcher
      { geo: new THREE.CylinderGeometry(3.2, 3.2, 20, 10), pos: [-2, 93, 14] }, // bottle
      { geo: new THREE.BoxGeometry(16, 7, 14), pos: [2, 46, 6] }                // lone tupperware
    ]),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35 })
  );

  // Hinged refrigerator main door (hinge on +Z corridor-side edge opening ~116° so kitchen aisle stays unobstructed!)
  const fridgeDoorPivot = new THREE.Group();
  fridgeDoorPivot.position.set(-28, 0, 30);
  const fridgeDoorLeaf = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(5, 118, 61), pos: [-2.5, 63, -30] },
      { geo: new THREE.BoxGeometry(5, 44, 61), pos: [-2.5, 149, -30] }
    ]),
    fridgeMat
  );
  const fridgeHandles = new THREE.Mesh(
    mergeStaticGeometries([
      { geo: new THREE.BoxGeometry(2.2, 28, 2.2), pos: [-6.0, 102, -55] },
      { geo: new THREE.BoxGeometry(2.2, 18, 2.2), pos: [-6.0, 142, -55] }
    ]),
    steelMat
  );
  fridgeDoorPivot.add(fridgeDoorLeaf, fridgeHandles);
  fridgeGroup.add(fridgeCabinet, fridgeBackGlow, fridgeShelves, fridgeItems, fridgeDoorPivot);
  tagInteract(fridgeGroup, 'house_fridge');
  houseGroup.add(fridgeGroup);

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
    color: '#ecb048',
    map: curtainTex,
    emissive: '#d69028',
    emissiveIntensity: 0.30,
    roughness: 0.90,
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
    new THREE.MeshStandardMaterial({ color: '#4b5059', roughness: 0.95 })
  );
  houseGroup.add(room3Silhouette);

  // ---------------------------------------------------------------------------
  // 10. WALL LIGHT SWITCHES (1.50 m Height — Sala, Cocina, Baño) — Start OFF!
  // ---------------------------------------------------------------------------
  const switchPlateMat = new THREE.MeshStandardMaterial({ color: '#f3f4f6', roughness: 0.3 });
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
  const bulbSalaMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', emissive: '#ffdfaa', emissiveIntensity: 0.0 });
  const bulbKitchenMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', emissive: '#e8f4ff', emissiveIntensity: 0.0 });
  const bulbBathMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', emissive: '#eef8ff', emissiveIntensity: 0.0 });
  const bulbSala = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.2, 20), bulbSalaMat);
  bulbSala.position.set(-600, H - 0.8, 225);
  const bulbKitchen = new THREE.Mesh(new THREE.BoxGeometry(10, 2.2, 95), bulbKitchenMat);
  bulbKitchen.position.set(-372, H - 1.2, 185);
  const bulbBath = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 1.2, 20), bulbBathMat);
  bulbBath.position.set(308, H - 0.8, 128);
  houseGroup.add(bulbSala, bulbKitchen, bulbBath);

  // ---------------------------------------------------------------------------
  // 11. INVARIANT HOUSE POINT LIGHTS (0 shader recompiles; intensity = 0 when hidden)
  // ---------------------------------------------------------------------------
  // 1) Melancholic afternoon orange wash pouring through the yellow-orange Sala curtain
  const salaOrangeLight = new THREE.PointLight('#e88a2e', 0, 740, 1.05);
  salaOrangeLight.position.set(-720, 168, 223);

  // 2) Sala / Corridor ceiling fill (warm depressive orange bounce when OFF, indoor glow when ON)
  const salaCeilingLight = new THREE.PointLight('#e5943c', 0, 620, 1.15);
  salaCeilingLight.position.set(-575, H - 18, 255);

  // 3) Kitchen light (dim overcast spill when OFF, cool fluorescent when ON; shifts blue when fridge opens)
  const kitchenLight = new THREE.PointLight('#dce6f0', 0, 480, 1.25);
  kitchenLight.position.set(-372, H - 20, 210);

  // 4) Pale overcast afternoon daylight spilling from the Patio skylight down the corridor
  const patioSkyLight = new THREE.PointLight('#cad4e0', 0, 540, 1.2);
  patioSkyLight.position.set(275, H - 16, 336);

  // 5) Bathroom ceiling light (dim overcast bounce when OFF, bright cool tile bulb when ON)
  const bathLight = new THREE.PointLight('#d2e2ee', 0, 340, 1.3);
  bathLight.position.set(313, H - 18, 132);

  houseGroup.add(salaOrangeLight, salaCeilingLight, kitchenLight, patioSkyLight, bathLight);

  // ---------------------------------------------------------------------------
  // 12. STATE & VISUAL SETTERS
  // ---------------------------------------------------------------------------
  let visible = false;
  const lightsOn = { sala: false, kitchen: false, bath: false };
  let salaCurtainOpen = 0; // 0 = closed (full depressive orange), 1 = slightly parted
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

    // Depressive orange sunlight through yellow-orange curtain bathing the Sala walls & floor
    salaOrangeLight.color.set(salaCurtainOpen > 0.3 ? '#efa854' : '#e88224');
    salaOrangeLight.intensity = 195 + salaCurtainOpen * 35;

    // Sala ceiling switch
    if (lightsOn.sala) {
      salaCeilingLight.color.set('#ffeacc');
      salaCeilingLight.intensity = 105;
      bulbSalaMat.emissiveIntensity = 2.6;
    } else {
      salaCeilingLight.color.set('#e5943c');
      salaCeilingLight.intensity = 64;
      bulbSalaMat.emissiveIntensity = 0.0;
    }

    // Kitchen switch + fridge cold glow
    if (lightsOn.kitchen) {
      kitchenLight.color.set('#eef6ff');
      kitchenLight.intensity = 96;
      bulbKitchenMat.emissiveIntensity = 2.4;
    } else if (fridgeOpen > 0.15) {
      kitchenLight.color.set('#a8daf8');
      kitchenLight.intensity = 28 + fridgeOpen * 42;
      bulbKitchenMat.emissiveIntensity = 0.0;
    } else {
      kitchenLight.color.set('#cfd6df');
      kitchenLight.intensity = 26;
      bulbKitchenMat.emissiveIntensity = 0.0;
    }
    fridgeInnerMat.emissiveIntensity = fridgeOpen * 1.9;

    // Overcast grey patio daylight
    patioSkyLight.intensity = 72 + patioDoorOpen * 20;

    // Bathroom switch
    if (lightsOn.bath) {
      bathLight.color.set('#eef7ff');
      bathLight.intensity = 92;
      bulbBathMat.emissiveIntensity = 2.5;
    } else {
      bathLight.color.set('#c4d0dc');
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
