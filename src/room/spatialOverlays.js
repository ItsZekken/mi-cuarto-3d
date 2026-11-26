import * as THREE from 'three';
import {
  H,
  WALKABLE_POLY,
  DOOR_GEOM,
  AC_FORBIDDEN_BOX,
  AC_AIRFLOW_BOX,
  WALKABLE_AREA_M2,
  WALL_SNAP_SEGMENTS,
  pointInPolygon
} from './constants.js';

const NO_RAYCAST = () => {};

function tagOverlayObject(obj, order = 20) {
  obj.traverse((node) => {
    node.userData.noFidelitySwap = true;
    node.userData.skipMirror = true;
    node.userData.skipReflectorLayer = true;
    node.userData.cannotReceiveAO = true;
    node.userData.isSpatialOverlay = true;
    node.castShadow = false;
    node.receiveShadow = false;
    node.layers.set(0);
    node.renderOrder = order;
    if (node.isMesh || node.isLine || node.isLineSegments || node.isSprite) {
      node.raycast = NO_RAYCAST;
    }
  });
  return obj;
}

function disposeGroupChildren(group) {
  for (let i = group.children.length - 1; i >= 0; i--) {
    const child = group.children[i];
    group.remove(child);
    child.traverse((node) => {
      if (node.geometry && !node.geometry.userData?.shared) {
        node.geometry.dispose();
      }
      if (node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (let m = 0; m < mats.length; m++) {
          const mat = mats[m];
          if (!mat || mat.userData?.shared) continue;
          if (mat.map && !mat.map.userData?.shared) mat.map.dispose();
          mat.dispose();
        }
      }
    });
  }
}

function makeFloorZone(minX, maxX, minZ, maxZ, y, hexColor, fillOpacity, borderOpacity) {
  const g = new THREE.Group();
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const fillGeo = new THREE.PlaneGeometry(w, d);
  fillGeo.rotateX(-Math.PI / 2);
  const fillMat = new THREE.MeshBasicMaterial({
    color: hexColor,
    transparent: true,
    opacity: fillOpacity,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const fillMesh = new THREE.Mesh(fillGeo, fillMat);
  fillMesh.position.set(cx, y, cz);
  g.add(fillMesh);

  const borderPts = [
    new THREE.Vector3(minX, y + 0.15, minZ),
    new THREE.Vector3(maxX, y + 0.15, minZ),
    new THREE.Vector3(maxX, y + 0.15, maxZ),
    new THREE.Vector3(minX, y + 0.15, maxZ),
    new THREE.Vector3(minX, y + 0.15, minZ)
  ];
  const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
  const borderMat = new THREE.LineDashedMaterial({
    color: hexColor,
    transparent: true,
    opacity: borderOpacity,
    dashSize: 5,
    gapSize: 3,
    depthWrite: false
  });
  const borderLine = new THREE.Line(borderGeo, borderMat);
  borderLine.computeLineDistances();
  g.add(borderLine);

  return tagOverlayObject(g, 20);
}

function makeWireframeVolume(bounds, hexColor, lineOpacity, fillOpacity) {
  const g = new THREE.Group();
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const d = bounds.maxZ - bounds.minZ;
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cy = (bounds.minY + bounds.maxY) * 0.5;
  const cz = (bounds.minZ + bounds.maxZ) * 0.5;

  const boxGeo = new THREE.BoxGeometry(w, h, d);
  const edgesGeo = new THREE.EdgesGeometry(boxGeo);
  const lineMat = new THREE.LineBasicMaterial({
    color: hexColor,
    transparent: true,
    opacity: lineOpacity,
    depthWrite: false
  });
  const wire = new THREE.LineSegments(edgesGeo, lineMat);
  wire.position.set(cx, cy, cz);
  g.add(wire);

  const fillMat = new THREE.MeshBasicMaterial({
    color: hexColor,
    transparent: true,
    opacity: fillOpacity,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const fill = new THREE.Mesh(boxGeo, fillMat);
  fill.position.set(cx, cy, cz);
  g.add(fill);

  tagOverlayObject(g, 21);
  return { group: g, lineMat, fillMat };
}

function makeAcousticBadgeMesh(text, accentHex, treated) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const r = 16;
    ctx.fillStyle = treated ? 'rgba(6, 78, 59, 0.86)' : 'rgba(15, 23, 42, 0.84)';
    ctx.strokeStyle = treated ? '#10b981' : accentHex;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(4, 6, canvas.width - 8, canvas.height - 12, r);
    } else {
      ctx.rect(4, 6, canvas.width - 8, canvas.height - 12);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = treated ? '#a7f3d0' : '#f8fafc';
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const geo = new THREE.PlaneGeometry(34, 8.5);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  return tagOverlayObject(mesh, 23);
}

export function createSpatialOverlays(scene, { labelsLayer } = {}) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'spatial-overlays-root';
  tagOverlayObject(rootGroup, 20);
  scene.add(rootGroup);

  let xrayEnabled = false;
  let acousticsEnabled = false;
  let showCollisionWarnings = false;

  // ===========================================================================
  // 1. PRECOMPUTE DOOR SWING VECTORS (ZERO ANGLE-WRAPPING VECTOR SLERP)
  // ===========================================================================
  const hinge = { x: DOOR_GEOM.hinge.x, z: DOOR_GEOM.hinge.z };
  const doorR = DOOR_GEOM.width;

  const rawClosedX = DOOR_GEOM.latchClosed.x - hinge.x;
  const rawClosedZ = DOOR_GEOM.latchClosed.z - hinge.z;
  const closedLen = Math.hypot(rawClosedX, rawClosedZ) || 1;
  const uClosed = { x: rawClosedX / closedLen, z: rawClosedZ / closedLen };

  const rawOpenX = DOOR_GEOM.latchOpen.x - hinge.x;
  const rawOpenZ = DOOR_GEOM.latchOpen.z - hinge.z;
  const openLen = Math.hypot(rawOpenX, rawOpenZ) || 1;
  let uOpen = { x: rawOpenX / openLen, z: rawOpenZ / openLen };

  // Guarantee the 90 deg sweep midpoint lies inside WALKABLE_POLY
  const midTestX = hinge.x + (uClosed.x + uOpen.x) * 0.7071 * (doorR * 0.5);
  const midTestZ = hinge.z + (uClosed.z + uOpen.z) * 0.7071 * (doorR * 0.5);
  if (!pointInPolygon(midTestX, midTestZ, WALKABLE_POLY)) {
    uOpen = { x: -uOpen.x, z: -uOpen.z };
  }

  function sampleDoorArc(t, radius = doorR) {
    const c = Math.cos(t);
    const s = Math.sin(t);
    return {
      x: hinge.x + (c * uClosed.x + s * uOpen.x) * radius,
      z: hinge.z + (c * uClosed.z + s * uOpen.z) * radius
    };
  }

  function pointInDoorSector(px, pz, radius = doorR - 0.5) {
    const dx = px - hinge.x;
    const dz = pz - hinge.z;
    if (dx * dx + dz * dz > radius * radius) return false;
    const dotC = dx * uClosed.x + dz * uClosed.z;
    const dotO = dx * uOpen.x + dz * uOpen.z;
    return dotC >= -0.01 && dotO >= -0.01;
  }

  function aabbIntersectsDoorSector(minX, maxX, minZ, maxZ) {
    const r = doorR - 0.5;
    // Quick radial AABB rejection from hinge
    const cx = Math.max(minX, Math.min(hinge.x, maxX));
    const cz = Math.max(minZ, Math.min(hinge.z, maxZ));
    if ((cx - hinge.x) ** 2 + (cz - hinge.z) ** 2 > r * r) return false;
    if (pointInDoorSector(cx, cz, r)) return true;

    // 4x4 grid sample across the AABB (includes all 4 corners)
    for (let ix = 0; ix < 4; ix++) {
      const fx = ix / 3;
      const px = minX + (maxX - minX) * fx;
      for (let iz = 0; iz < 4; iz++) {
        const fz = iz / 3;
        const pz = minZ + (maxZ - minZ) * fz;
        if (pointInDoorSector(px, pz, r)) return true;
      }
    }

    // Arc & radial boundary containment in AABB (handles long edge crossing sector)
    for (let i = 0; i <= 16; i++) {
      const t = (i / 16) * (Math.PI * 0.5);
      const pt = sampleDoorArc(t, r);
      if (pt.x >= minX && pt.x <= maxX && pt.z >= minZ && pt.z <= maxZ) return true;
    }
    for (let i = 1; i <= 8; i++) {
      const d = (i / 8) * r;
      const p1x = hinge.x + uClosed.x * d;
      const p1z = hinge.z + uClosed.z * d;
      if (p1x >= minX && p1x <= maxX && p1z >= minZ && p1z <= maxZ) return true;
      const p2x = hinge.x + uOpen.x * d;
      const p2z = hinge.z + uOpen.z * d;
      if (p2x >= minX && p2x <= maxX && p2z >= minZ && p2z <= maxZ) return true;
    }
    return false;
  }

  // ===========================================================================
  // 2. LAYER A: X-RAY ERGONOMICS, DOOR SWING ARC & MABE AC CLEARANCE
  // ===========================================================================
  const xrayGroup = new THREE.Group();
  xrayGroup.name = 'xray-ergonomics';
  xrayGroup.visible = false;
  tagOverlayObject(xrayGroup, 20);
  rootGroup.add(xrayGroup);

  // Door Swing 90 deg circular sector mesh at y = 1.2
  const arcSegs = 36;
  const sectorPositions = new Float32Array(arcSegs * 3 * 3);
  const arcBorderPts = [];
  for (let i = 0; i < arcSegs; i++) {
    const t0 = (i / arcSegs) * (Math.PI * 0.5);
    const t1 = ((i + 1) / arcSegs) * (Math.PI * 0.5);
    const p0 = sampleDoorArc(t0);
    const p1 = sampleDoorArc(t1);
    const base = i * 9;
    sectorPositions[base] = hinge.x;
    sectorPositions[base + 1] = 1.2;
    sectorPositions[base + 2] = hinge.z;
    sectorPositions[base + 3] = p0.x;
    sectorPositions[base + 4] = 1.2;
    sectorPositions[base + 5] = p0.z;
    sectorPositions[base + 6] = p1.x;
    sectorPositions[base + 7] = 1.2;
    sectorPositions[base + 8] = p1.z;
    arcBorderPts.push(new THREE.Vector3(p0.x, 1.38, p0.z));
    if (i === arcSegs - 1) {
      arcBorderPts.push(new THREE.Vector3(p1.x, 1.38, p1.z));
    }
  }

  const doorSectorGeo = new THREE.BufferGeometry();
  doorSectorGeo.setAttribute('position', new THREE.BufferAttribute(sectorPositions, 3));
  doorSectorGeo.computeVertexNormals();
  const doorSectorMat = new THREE.MeshBasicMaterial({
    color: '#10b981',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const doorSectorMesh = new THREE.Mesh(doorSectorGeo, doorSectorMat);

  const doorArcGeo = new THREE.BufferGeometry().setFromPoints(arcBorderPts);
  const doorArcMat = new THREE.LineDashedMaterial({
    color: '#10b981',
    transparent: true,
    opacity: 0.92,
    dashSize: 5.5,
    gapSize: 3.2,
    depthWrite: false
  });
  const doorArcLine = new THREE.Line(doorArcGeo, doorArcMat);
  doorArcLine.computeLineDistances();

  const pClosedEnd = sampleDoorArc(0);
  const pOpenEnd = sampleDoorArc(Math.PI * 0.5);
  const doorRadialsGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(pClosedEnd.x, 1.38, pClosedEnd.z),
    new THREE.Vector3(hinge.x, 1.38, hinge.z),
    new THREE.Vector3(pOpenEnd.x, 1.38, pOpenEnd.z)
  ]);
  const doorRadialsMat = new THREE.LineBasicMaterial({
    color: '#10b981',
    transparent: true,
    opacity: 0.78,
    depthWrite: false
  });
  const doorRadialsLine = new THREE.Line(doorRadialsGeo, doorRadialsMat);

  const doorOverlayGroup = new THREE.Group();
  doorOverlayGroup.add(doorSectorMesh, doorArcLine, doorRadialsLine);
  tagOverlayObject(doorOverlayGroup, 20);
  xrayGroup.add(doorOverlayGroup);

  // Ergonomic Clearance Zones at y = 0.8
  const closetZone = makeFloorZone(0, 60, 197.5, 345, 0.8, '#38bdf8', 0.12, 0.48);
  const chairZone = makeFloorZone(52, 118, 76, 162, 0.8, '#818cf8', 0.10, 0.44);
  xrayGroup.add(closetZone, chairZone);

  // Mabe AC Physical & Airflow Warning Wireframe Boxes (independent visibility for live collision alerts)
  const acForbiddenViz = makeWireframeVolume(AC_FORBIDDEN_BOX, '#f97316', 0.75, 0.08);
  const acAirflowViz = makeWireframeVolume(AC_AIRFLOW_BOX, '#fbbf24', 0.36, 0.04);
  acForbiddenViz.group.visible = false;
  acAirflowViz.group.visible = false;
  rootGroup.add(acForbiddenViz.group, acAirflowViz.group);

  // Collision Wireframe Highlighters (shared unit cube EdgesGeometry -> zero allocation churn!)
  const collisionGroup = new THREE.Group();
  collisionGroup.name = 'collision-wireframes';
  tagOverlayObject(collisionGroup, 22);
  rootGroup.add(collisionGroup);

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const sharedUnitEdges = new THREE.EdgesGeometry(unitBoxGeo);
  sharedUnitEdges.userData.shared = true;
  unitBoxGeo.dispose();

  const matColRed = new THREE.LineBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0.92,
    depthWrite: false
  });
  matColRed.userData.shared = true;

  const matColAmber = new THREE.LineBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.85,
    depthWrite: false
  });
  matColAmber.userData.shared = true;

  // ===========================================================================
  // 3. PRECOMPUTE 5 cm WALKABLE FLOOR GRID FOR < 0.3 ms METRICS
  // ===========================================================================
  const GRID_STEP = 5;
  const GRID_MIN_X = 0;
  const GRID_MAX_X = 230;
  const GRID_MIN_Z = 0;
  const GRID_MAX_Z = 355;
  const GRID_NX = Math.ceil((GRID_MAX_X - GRID_MIN_X) / GRID_STEP);
  const GRID_NZ = Math.ceil((GRID_MAX_Z - GRID_MIN_Z) / GRID_STEP);

  const walkCells = []; // { x, z, ix, iz }
  const walkMask = new Uint8Array(GRID_NX * GRID_NZ);
  for (let iz = 0; iz < GRID_NZ; iz++) {
    const cz = GRID_MIN_Z + (iz + 0.5) * GRID_STEP;
    for (let ix = 0; ix < GRID_NX; ix++) {
      const cx = GRID_MIN_X + (ix + 0.5) * GRID_STEP;
      if (pointInPolygon(cx, cz, WALKABLE_POLY)) {
        walkMask[iz * GRID_NX + ix] = 1;
        walkCells.push({ x: cx, z: cz, ix, iz });
      }
    }
  }
  const occGrid = new Uint8Array(GRID_NX * GRID_NZ);

  // Reusable Box3 helpers
  const _tmpBox = new THREE.Box3();
  const _subBox = new THREE.Box3();
  const _tmpSize = new THREE.Vector3();
  const _tmpCenter = new THREE.Vector3();

  function computeItemBox(item) {
    const box = new THREE.Box3();
    item.group.updateMatrixWorld(true);
    item.group.traverse((child) => {
      if (
        !child.visible ||
        !child.isMesh ||
        !child.geometry ||
        child.userData?.isContactShadow ||
        child.userData?.isSpatialOverlay
      ) {
        return;
      }
      _subBox.setFromObject(child);
      if (!_subBox.isEmpty()) {
        box.union(_subBox);
      }
    });
    if (box.isEmpty()) {
      const px = item.group.position.x;
      const py = item.group.position.y;
      const pz = item.group.position.z;
      const hw = (item.w || 20) * 0.5;
      const hd = (item.d || 20) * 0.5;
      const hh = item.h || 20;
      box.min.set(px - hw, py, pz - hd);
      box.max.set(px + hw, py + hh, pz + hd);
    }
    return box;
  }

  function boxesIntersect3D(box, bounds, margin = 1.0) {
    const ox = Math.min(box.max.x, bounds.maxX) - Math.max(box.min.x, bounds.minX);
    if (ox <= margin) return false;
    const oy = Math.min(box.max.y, bounds.maxY) - Math.max(box.min.y, bounds.minY);
    if (oy <= margin) return false;
    const oz = Math.min(box.max.z, bounds.maxZ) - Math.max(box.min.z, bounds.minZ);
    return oz > margin;
  }

  let lastMetrics = {
    freeAreaM2: WALKABLE_AREA_M2,
    totalAreaM2: WALKABLE_AREA_M2,
    occupancyPct: 0,
    minCorridorCm: 140,
    doorBlocked: false,
    doorBlockers: [],
    acBlocked: false,
    acBlockers: [],
    acAirflowWarnings: [],
    collisions: [],
    score: 100
  };

  function syncOverlayVisibility() {
    xrayGroup.visible = xrayEnabled;
    const hasAcBlock = lastMetrics.acBlocked;
    const hasAcAirflow = lastMetrics.acAirflowWarnings.length > 0;
    acForbiddenViz.group.visible = xrayEnabled || (showCollisionWarnings && hasAcBlock);
    acAirflowViz.group.visible = xrayEnabled || (showCollisionWarnings && hasAcAirflow);
    collisionGroup.visible = showCollisionWarnings || xrayEnabled;
    acousticsGroup.visible = acousticsEnabled;
  }

  function analyzeRoom(movableItems = []) {
    const entries = [];
    for (let i = 0; i < movableItems.length; i++) {
      const item = movableItems[i];
      if (!item || !item.group || !item.group.visible) continue;
      const box = computeItemBox(item);
      entries.push({ item, box });
    }

    const doorBlockers = [];
    const acBlockers = [];
    const acAirflowWarnings = [];
    const collisions = [];
    const redHighlightBoxes = new Map();
    const amberHighlightBoxes = new Map();

    // 1. Door Swing & Mabe AC checks
    for (let i = 0; i < entries.length; i++) {
      const { item, box } = entries[i];
      const height = box.max.y - box.min.y;

      // Door swing check (non-rug floor/mid obstacles under 205 cm door height)
      if (!item.isRug && height > 5 && box.min.y < DOOR_GEOM.height) {
        if (aabbIntersectsDoorSector(box.min.x, box.max.x, box.min.z, box.max.z)) {
          doorBlockers.push({ id: item.id, name: item.name });
          redHighlightBoxes.set(item.id, box);
        }
      }

      // Mabe AC strict forbidden box & front airflow zone
      if (boxesIntersect3D(box, AC_FORBIDDEN_BOX, 1.0)) {
        acBlockers.push({ id: item.id, name: item.name, severity: 'block' });
        redHighlightBoxes.set(item.id, box);
      } else if (boxesIntersect3D(box, AC_AIRFLOW_BOX, 2.0)) {
        acAirflowWarnings.push({ id: item.id, name: item.name, severity: 'airflow' });
        if (!redHighlightBoxes.has(item.id)) {
          amberHighlightBoxes.set(item.id, box);
        }
      }
    }

    // 2. Pairwise Furniture-to-Furniture 3D Overlap
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      if (a.item.isRug) continue;
      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        if (b.item.isRug) continue;

        // Rolling chair naturally tucks into the concave L-desk cutout and under the piano keybed
        const chairWithDeskOrPiano =
          (a.item.isChair && (b.item.id === 'desk' || b.item.id === 'piano')) ||
          (b.item.isChair && (a.item.id === 'desk' || a.item.id === 'piano'));
        if (chairWithDeskOrPiano) continue;

        const ox = Math.min(a.box.max.x, b.box.max.x) - Math.max(a.box.min.x, b.box.min.x);
        if (ox <= 2.0) continue;
        const oz = Math.min(a.box.max.z, b.box.max.z) - Math.max(a.box.min.z, b.box.min.z);
        if (oz <= 2.0) continue;
        const oy = Math.min(a.box.max.y, b.box.max.y) - Math.max(a.box.min.y, b.box.min.y);
        if (oy <= 2.0) continue;

        // Ignore clean vertical stacking where one rests on top of another (< 3 cm vertical penetration)
        const aOnB = a.box.min.y >= b.box.max.y - 3.0;
        const bOnA = b.box.min.y >= a.box.max.y - 3.0;
        if (aOnB || bOnA) continue;

        collisions.push({
          aId: a.item.id,
          aName: a.item.name,
          bId: b.item.id,
          bName: b.item.name,
          overlapCm: {
            x: Math.round(ox * 10) / 10,
            y: Math.round(oy * 10) / 10,
            z: Math.round(oz * 10) / 10
          }
        });
        redHighlightBoxes.set(a.item.id, a.box);
        redHighlightBoxes.set(b.item.id, b.box);
      }
    }

    // 3. Walkable Area & Narrowest Corridor Estimation (5 cm union grid)
    occGrid.fill(0);
    const floorBoxes = [];
    for (let i = 0; i < entries.length; i++) {
      const { item, box } = entries[i];
      if (item.isRug) continue;
      const height = box.max.y - box.min.y;
      if (height <= 5) continue;
      // High wall-mounted items (TV, floating shelves, art above 60 cm) do not block floor footsteps
      if (item.wallMount && box.min.y >= 60) continue;
      if (box.min.y >= 110) continue;
      floorBoxes.push(box);
    }

    let occupiedCount = 0;
    for (let c = 0; c < walkCells.length; c++) {
      const cell = walkCells[c];
      let hit = false;
      for (let b = 0; b < floorBoxes.length; b++) {
        const fb = floorBoxes[b];
        if (cell.x >= fb.min.x && cell.x <= fb.max.x && cell.z >= fb.min.z && cell.z <= fb.max.z) {
          hit = true;
          break;
        }
      }
      if (hit) {
        occGrid[cell.iz * GRID_NX + cell.ix] = 1;
        occupiedCount++;
      }
    }

    const totalAreaM2 = WALKABLE_AREA_M2;
    const occRatio = walkCells.length > 0 ? occupiedCount / walkCells.length : 0;
    const occupancyPct = Math.round(occRatio * 100);
    const freeAreaM2 = Number(Math.max(0, totalAreaM2 * (1 - occRatio)).toFixed(2));

    // Estimate narrowest passable corridor across the main room circulation spine (z: 75..295 cm)
    let minCorridorCm = 230;
    let sampledRows = 0;
    const izStart = Math.max(0, Math.floor((75 - GRID_MIN_Z) / GRID_STEP));
    const izEnd = Math.min(GRID_NZ - 1, Math.ceil((295 - GRID_MIN_Z) / GRID_STEP));
    for (let iz = izStart; iz <= izEnd; iz++) {
      let bestRun = 0;
      let curRun = 0;
      let rowHasWalkable = false;
      for (let ix = 0; ix < GRID_NX; ix++) {
        const idx = iz * GRID_NX + ix;
        if (walkMask[idx] && !occGrid[idx]) {
          rowHasWalkable = true;
          curRun++;
          if (curRun > bestRun) bestRun = curRun;
        } else {
          curRun = 0;
        }
      }
      if (rowHasWalkable) {
        sampledRows++;
        const runCm = bestRun * GRID_STEP;
        if (runCm < minCorridorCm) minCorridorCm = runCm;
      }
    }
    if (sampledRows === 0) minCorridorCm = 0;

    // 4. Habitability Score (0 - 100)
    const doorBlocked = doorBlockers.length > 0;
    const acBlocked = acBlockers.length > 0;
    let rawScore = 100;
    if (doorBlocked) rawScore -= 25;
    if (acBlocked) rawScore -= 20;
    if (acAirflowWarnings.length > 0) rawScore -= 8;
    rawScore -= Math.min(36, collisions.length * 12);
    if (occupancyPct > 55) rawScore -= Math.min(25, (occupancyPct - 55) * 1.1);
    if (floorBoxes.length > 0 && minCorridorCm < 55) {
      rawScore -= Math.min(16, (55 - minCorridorCm) * 0.4);
    }
    const score = Math.round(Math.max(0, Math.min(100, rawScore)));

    // 5. Update Visual States (Door arc color, AC wireframe color, Collision wireframes)
    const doorColor = doorBlocked ? '#ef4444' : '#10b981';
    doorSectorMat.color.set(doorColor);
    doorSectorMat.opacity = doorBlocked ? 0.30 : 0.20;
    doorArcMat.color.set(doorColor);
    doorRadialsMat.color.set(doorColor);

    acForbiddenViz.lineMat.color.set(acBlocked ? '#ef4444' : '#f97316');
    acForbiddenViz.lineMat.opacity = acBlocked ? 0.96 : 0.72;
    acForbiddenViz.fillMat.color.set(acBlocked ? '#ef4444' : '#f97316');
    acForbiddenViz.fillMat.opacity = acBlocked ? 0.22 : 0.08;

    const hasAirflow = acAirflowWarnings.length > 0;
    acAirflowViz.lineMat.color.set(hasAirflow ? '#f59e0b' : '#fbbf24');
    acAirflowViz.lineMat.opacity = hasAirflow ? 0.78 : 0.34;
    acAirflowViz.fillMat.opacity = hasAirflow ? 0.11 : 0.035;

    // Rebuild lightweight collision highlight wireframes (shared geometry/materials)
    disposeGroupChildren(collisionGroup);
    const addBoxHighlight = (box, mat) => {
      box.getSize(_tmpSize);
      box.getCenter(_tmpCenter);
      const wire = new THREE.LineSegments(sharedUnitEdges, mat);
      wire.position.copy(_tmpCenter);
      wire.scale.set(
        Math.max(2, _tmpSize.x + 1.5),
        Math.max(2, _tmpSize.y + 1.5),
        Math.max(2, _tmpSize.z + 1.5)
      );
      tagOverlayObject(wire, 22);
      collisionGroup.add(wire);
    };
    redHighlightBoxes.forEach((box) => addBoxHighlight(box, matColRed));
    amberHighlightBoxes.forEach((box) => addBoxHighlight(box, matColAmber));

    lastMetrics = {
      freeAreaM2,
      totalAreaM2,
      occupancyPct,
      minCorridorCm,
      doorBlocked,
      doorBlockers,
      acBlocked,
      acBlockers,
      acAirflowWarnings,
      collisions,
      score
    };

    syncOverlayVisibility();
    return lastMetrics;
  }

  // ===========================================================================
  // 4. LAYER B: MUSICIAN ACOUSTICS MODE (FIRST-REFLECTION RAYS & TARGETS)
  // ===========================================================================
  const acousticsGroup = new THREE.Group();
  acousticsGroup.name = 'musician-acoustics';
  acousticsGroup.visible = false;
  tagOverlayObject(acousticsGroup, 21);
  rootGroup.add(acousticsGroup);

  // Target acoustic walls from WALL_SNAP_SEGMENTS
  const ACOUSTIC_WALL_IDS = new Set([
    'left_desk',
    'right_main',
    'back_bed',
    'front_piano',
    'col_back_f'
  ]);
  const ACOUSTIC_WALLS = WALL_SNAP_SEGMENTS.filter((seg) => ACOUSTIC_WALL_IDS.has(seg.id));

  const WALL_SHORT_LABELS = {
    left_desk: 'Pared Izq',
    right_main: 'Pared Der',
    back_bed: 'Pared Cabecera',
    front_piano: 'Pared Piano',
    col_back_f: 'Columna Izq'
  };

  // Optional HTML tags in labelsLayer (stay hidden unless updateLabels is invoked)
  const domAcousticTags = [];

  function clearDomAcousticTags() {
    for (let i = 0; i < domAcousticTags.length; i++) {
      const entry = domAcousticTags[i];
      if (entry.el && entry.el.parentNode) {
        entry.el.parentNode.removeChild(entry.el);
      }
    }
    domAcousticTags.length = 0;
  }

  function computeFirstReflection(sourcePos, listenerPos, wallSeg) {
    const ax = wallSeg.a.x;
    const az = wallSeg.a.z;
    const bx = wallSeg.b.x;
    const bz = wallSeg.b.z;
    const nx = wallSeg.nx;
    const nz = wallSeg.nz;

    const dS = (sourcePos.x - ax) * nx + (sourcePos.z - az) * nz;
    const dL = (listenerPos.x - ax) * nx + (listenerPos.z - az) * nz;
    if (dS <= 2.5 || dL <= 2.5) return null;

    // Mirror image S' across the vertical wall plane
    const imgX = sourcePos.x - 2 * dS * nx;
    const imgY = sourcePos.y;
    const imgZ = sourcePos.z - 2 * dS * nz;

    const t = dS / (dS + dL);
    const rx = imgX + t * (listenerPos.x - imgX);
    const ry = imgY + t * (listenerPos.y - imgY);
    const rz = imgZ + t * (listenerPos.z - imgZ);

    if (ry < 25 || ry > H - 18) return null;

    // Verify reflection point lies on the physical wall segment [a, b]
    const abx = bx - ax;
    const abz = bz - az;
    const abLen2 = abx * abx + abz * abz;
    if (abLen2 < 1e-4) return null;
    const u = ((rx - ax) * abx + (rz - az) * abz) / abLen2;
    if (u < 0.03 || u > 0.97) return null;

    // Verify both ray legs pass inside the room (prevents shooting through recessed columns)
    const mid1X = (sourcePos.x + rx) * 0.5;
    const mid1Z = (sourcePos.z + rz) * 0.5;
    const mid2X = (listenerPos.x + rx) * 0.5;
    const mid2Z = (listenerPos.z + rz) * 0.5;
    if (!pointInPolygon(mid1X, mid1Z, WALKABLE_POLY) || !pointInPolygon(mid2X, mid2Z, WALKABLE_POLY)) {
      return null;
    }

    return {
      point: new THREE.Vector3(rx, ry, rz),
      normal: new THREE.Vector3(nx, 0, nz),
      wallId: wallSeg.id,
      wallLabel: WALL_SHORT_LABELS[wallSeg.id] || wallSeg.id
    };
  }

  let lastAcoustics = {
    reflections: [],
    treatedCount: 0,
    totalCount: 0
  };

  function addSourceDot(pos, hexColor, radius = 3.2) {
    const geo = new THREE.SphereGeometry(radius, 14, 12);
    const mat = new THREE.MeshBasicMaterial({
      color: hexColor,
      transparent: true,
      opacity: 0.92,
      depthWrite: false
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos);
    tagOverlayObject(m, 22);
    acousticsGroup.add(m);
  }

  function addListenerMarker(pos) {
    const g = new THREE.Group();
    g.position.copy(pos);
    const ringGeo = new THREE.RingGeometry(4.5, 6.2, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const dotGeo = new THREE.SphereGeometry(2.2, 12, 10);
    const dotMat = new THREE.MeshBasicMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });
    g.add(new THREE.Mesh(ringGeo, ringMat), new THREE.Mesh(dotGeo, dotMat));
    tagOverlayObject(g, 22);
    acousticsGroup.add(g);
  }

  function addWallTargetRings(hit, accentHex, treated) {
    const color = treated ? '#10b981' : accentHex;
    const targetGroup = new THREE.Group();
    const offset = 1.65;
    targetGroup.position.set(
      hit.point.x + hit.normal.x * offset,
      hit.point.y,
      hit.point.z + hit.normal.z * offset
    );
    targetGroup.lookAt(
      targetGroup.position.x + hit.normal.x * 10,
      targetGroup.position.y,
      targetGroup.position.z + hit.normal.z * 10
    );

    const outerGeo = new THREE.RingGeometry(9.2, 11.4, 32);
    const outerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: treated ? 0.85 : 0.72,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const innerGeo = new THREE.RingGeometry(4.2, 5.8, 28);
    const innerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: treated ? 0.95 : 0.88,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const centerGeo = new THREE.CircleGeometry(2.0, 20);
    const centerMat = new THREE.MeshBasicMaterial({
      color: treated ? '#a7f3d0' : '#ffffff',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    targetGroup.add(
      new THREE.Mesh(outerGeo, outerMat),
      new THREE.Mesh(innerGeo, innerMat),
      new THREE.Mesh(centerGeo, centerMat)
    );

    const isZWall = Math.abs(hit.normal.z) >= Math.abs(hit.normal.x);
    const badgeText = treated
      ? 'Tratado ✓'
      : isZWall
        ? `X:${Math.round(hit.point.x)} Y:${Math.round(hit.point.y)}`
        : `Z:${Math.round(hit.point.z)} Y:${Math.round(hit.point.y)}`;
    const badge = makeAcousticBadgeMesh(badgeText, accentHex, treated);
    badge.position.set(0, 16.5, 0.25);
    targetGroup.add(badge);

    tagOverlayObject(targetGroup, 22);
    acousticsGroup.add(targetGroup);
  }

  function updateAcoustics(movableItems = []) {
    disposeGroupChildren(acousticsGroup);
    clearDomAcousticTags();

    const deskItem = movableItems.find((m) => m && m.id === 'desk' && m.group?.visible);
    const pianoItem = movableItems.find((m) => m && m.id === 'piano' && m.group?.visible);

    // Acoustic absorbers already in the room (acoustic panels or felt-backed WPC slats)
    const treatmentBoxes = [];
    for (let i = 0; i < movableItems.length; i++) {
      const m = movableItems[i];
      if (!m || !m.group || !m.group.visible) continue;
      const cType = m.catalogType || '';
      const isTreatment =
        cType === 'panel' ||
        cType === 'wpc' ||
        /ac[uú]stic|panel|wpc/i.test(m.name || '');
      if (isTreatment) {
        const b = computeItemBox(m);
        b.expandByScalar(12.0); // 12 cm acoustic zone capture radius
        treatmentBoxes.push({ item: m, box: b });
      }
    }

    // Dynamic source & listener positions
    let spkL = new THREE.Vector3(16, 88, 86);
    let spkR = new THREE.Vector3(16, 88, 144);
    let deskListener = new THREE.Vector3(74, 115, 118);

    if (deskItem) {
      deskItem.group.updateMatrixWorld(true);
      spkL = new THREE.Vector3(-28, 87.5, -24).applyMatrix4(deskItem.group.matrixWorld);
      spkR = new THREE.Vector3(-28, 87.5, 34).applyMatrix4(deskItem.group.matrixWorld);
      deskListener = new THREE.Vector3(30.5, 115, 7.5).applyMatrix4(deskItem.group.matrixWorld);
    }

    const centerListener = new THREE.Vector3(125, 130, 175);

    const sources = [
      {
        id: 'desk_spk_l',
        label: 'Monitor Izq',
        pos: spkL,
        listener: deskListener,
        color: '#38bdf8',
        wallFilter: new Set(['left_desk', 'right_main', 'col_back_f'])
      },
      {
        id: 'desk_spk_r',
        label: 'Monitor Der',
        pos: spkR,
        listener: deskListener,
        color: '#38bdf8',
        wallFilter: new Set(['left_desk', 'right_main'])
      }
    ];

    addSourceDot(spkL, '#38bdf8', 3.0);
    addSourceDot(spkR, '#38bdf8', 3.0);
    addListenerMarker(deskListener);

    if (pianoItem) {
      pianoItem.group.updateMatrixWorld(true);
      const pianoPos = new THREE.Vector3(0, 82, 0).applyMatrix4(pianoItem.group.matrixWorld);
      sources.push({
        id: 'piano',
        label: 'Piano 61t',
        pos: pianoPos,
        listener: centerListener,
        color: '#c084fc',
        wallFilter: new Set(['front_piano', 'right_main', 'back_bed', 'left_desk'])
      });
      addSourceDot(pianoPos, '#c084fc', 3.6);
      addListenerMarker(centerListener);
    }

    const reflections = [];
    let treatedCount = 0;

    for (let s = 0; s < sources.length; s++) {
      const src = sources[s];
      for (let w = 0; w < ACOUSTIC_WALLS.length; w++) {
        const wall = ACOUSTIC_WALLS[w];
        if (!src.wallFilter.has(wall.id)) continue;
        const hit = computeFirstReflection(src.pos, src.listener, wall);
        if (!hit) continue;

        // Avoid stacking two nearly identical reflection rings (< 14 cm apart on same wall)
        const tooClose = reflections.some(
          (r) => r.wallId === hit.wallId && r.point.distanceTo(hit.point) < 14
        );
        if (tooClose) continue;

        const treated = treatmentBoxes.some((tb) => tb.box.containsPoint(hit.point));
        if (treated) treatedCount++;

        // Ray polyline: Source -> Wall Reflection -> Listener
        const rayGeo = new THREE.BufferGeometry().setFromPoints([
          src.pos,
          hit.point,
          src.listener
        ]);
        const rayMat = new THREE.LineBasicMaterial({
          color: treated ? '#10b981' : src.color,
          transparent: true,
          opacity: treated ? 0.36 : 0.62,
          depthWrite: false
        });
        const rayLine = new THREE.Line(rayGeo, rayMat);
        tagOverlayObject(rayLine, 21);
        acousticsGroup.add(rayLine);

        addWallTargetRings(hit, src.color, treated);

        const rec = {
          sourceId: src.id,
          sourceLabel: src.label,
          wallId: hit.wallId,
          wallLabel: hit.wallLabel,
          point: hit.point.clone(),
          coordsCm: {
            x: Math.round(hit.point.x),
            y: Math.round(hit.point.y),
            z: Math.round(hit.point.z)
          },
          treated,
          statusText: treated ? 'Tratado ✓' : 'Sin tratar'
        };
        reflections.push(rec);

        if (labelsLayer) {
          const el = document.createElement('div');
          el.className = 'dim-tag hidden';
          el.textContent = treated
            ? `${hit.wallLabel} · Tratado ✓`
            : `${src.label} → ${hit.wallLabel} (${rec.coordsCm.x},${rec.coordsCm.y},${rec.coordsCm.z})`;
          labelsLayer.appendChild(el);
          domAcousticTags.push({
            pos: hit.point.clone().addScaledVector(hit.normal, 2.5),
            el
          });
        }
      }
    }

    lastAcoustics = {
      reflections,
      treatedCount,
      totalCount: reflections.length
    };
    syncOverlayVisibility();
    return lastAcoustics;
  }

  const _projVec = new THREE.Vector3();
  function updateLabels(camera, width, height) {
    if (!labelsLayer || domAcousticTags.length === 0) return;
    if (!acousticsEnabled || !camera) {
      for (let i = 0; i < domAcousticTags.length; i++) {
        domAcousticTags[i].el.classList.add('hidden');
      }
      return;
    }
    for (let i = 0; i < domAcousticTags.length; i++) {
      const { pos, el } = domAcousticTags[i];
      _projVec.copy(pos).project(camera);
      if (_projVec.z > 1) {
        el.classList.add('hidden');
        continue;
      }
      el.classList.remove('hidden');
      el.style.left = `${(_projVec.x * 0.5 + 0.5) * width}px`;
      el.style.top = `${(-_projVec.y * 0.5 + 0.5) * height}px`;
      el.style.opacity = '1';
    }
  }

  function setXRayEnabled(bool) {
    xrayEnabled = !!bool;
    syncOverlayVisibility();
    return xrayEnabled;
  }

  function setAcousticsEnabled(bool) {
    acousticsEnabled = !!bool;
    syncOverlayVisibility();
    if (!acousticsEnabled) {
      for (let i = 0; i < domAcousticTags.length; i++) {
        domAcousticTags[i].el.classList.add('hidden');
      }
    }
    return acousticsEnabled;
  }

  function setCollisionWarningsEnabled(bool) {
    showCollisionWarnings = !!bool;
    syncOverlayVisibility();
    return showCollisionWarnings;
  }

  function isXRayEnabled() {
    return xrayEnabled;
  }

  function isAcousticsEnabled() {
    return acousticsEnabled;
  }

  function getLastMetrics() {
    return lastMetrics;
  }

  function getLastAcoustics() {
    return lastAcoustics;
  }

  function dispose() {
    clearDomAcousticTags();
    disposeGroupChildren(collisionGroup);
    disposeGroupChildren(acousticsGroup);
    disposeGroupChildren(xrayGroup);
    disposeGroupChildren(rootGroup);
    sharedUnitEdges.dispose();
    matColRed.dispose();
    matColAmber.dispose();
    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
    }
  }

  return {
    setXRayEnabled,
    setAcousticsEnabled,
    setCollisionWarningsEnabled,
    isXRayEnabled,
    isAcousticsEnabled,
    analyzeRoom,
    updateAcoustics,
    updateLabels,
    getLastMetrics,
    getLastAcoustics,
    dispose
  };
}
