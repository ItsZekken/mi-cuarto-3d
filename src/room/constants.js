export const H = 233;
export const WALL_T = 11;
export const DESK_HEIGHT = 80;

export const FULL_FLOOR_PTS = [
  { x: 83.0,  z: 0.0 },
  { x: 230.0, z: 0.0 },
  { x: 230.0, z: 351.0 },
  { x: 127.0, z: 350.8 },
  { x: 127.0, z: 303.3 },
  { x: 93.0,  z: 305.2 },
  { x: 93.0,  z: 350.7 },
  { x: -53.0, z: 350.4 },
  { x: -53.0, z: 197.5 },
  { x: 0.0,   z: 197.5 },
  { x: 0.0,   z: 30.0 },
  { x: 83.0,  z: 30.0 }
];

export const WALKABLE_POLY = [
  { x: 83.0,  z: 0.0 },
  { x: 230.0, z: 0.0 },
  { x: 230.0, z: 351.0 },
  { x: 127.0, z: 350.8 },
  { x: 127.0, z: 303.3 },
  { x: 93.0,  z: 305.2 },
  { x: 93.0,  z: 350.7 },
  { x: 0.0,   z: 350.5 },
  { x: 0.0,   z: 30.0 },
  { x: 83.0,  z: 30.0 }
];

export const FRONT_WALL_YAW = Math.atan2(350.7 - 350.5, 93.0 - 0.0);

// 2 recessed circular ceiling LEDs aligned vertically on the 2D floor plan (door at bottom, back wall at top)
export const CEILING_LEDS = [
  { id: 'back',  label: 'Fondo',  x: 118.0, z: 105.0, radius: 10.0 },
  { id: 'front', label: 'Frente', x: 118.0, z: 242.0, radius: 10.0 }
];

// Built-in cement/travertine closet shelf top heights (cm) & bounding volume
export const CLOSET_SHELVES_Y = [12.0, 58.0, 103.0, 208.5];
export const CLOSET_BOUNDS = {
  minX: -53.0,
  maxX: 0.0,
  minZ: 197.5,
  maxZ: 350.5
};

// Entrance door exact geometry: 80 cm wide along 103 cm door wall (127,350.8)->(230,351.0), opens INWARD toward RIGHT WALL (X = 230)
const _doorOriginX = 127.0;
const _doorOriginZ = 350.8;
const _doorSpanLen = Math.hypot(230.0 - _doorOriginX, 351.0 - _doorOriginZ);
const _doorDirX = (230.0 - _doorOriginX) / _doorSpanLen;
const _doorDirZ = (351.0 - _doorOriginZ) / _doorSpanLen;
// Inward normal pointing into room (-Z)
const _doorInNx = _doorDirZ;
const _doorInNz = -_doorDirX;
// 17 cm between central-south column (u=0) and left door jamb (u=17) for light switch; 6 cm right trim to X=230
const _doorOuterL = 17.0;
const _doorOuterR = 97.0;
const _doorMidU = (_doorOuterL + _doorOuterR) * 0.5;
const _ptDoorL = { x: _doorOriginX + _doorDirX * _doorOuterL, z: _doorOriginZ + _doorDirZ * _doorOuterL };
const _ptDoorR = { x: _doorOriginX + _doorDirX * _doorOuterR, z: _doorOriginZ + _doorDirZ * _doorOuterR };

export const DOOR_GEOM = {
  width: 80.0,
  height: 205.0,
  ptLeft: _ptDoorL,
  ptRight: _ptDoorR,
  // Hinge is on the right side (nearest X = 230) so the leaf swings inward toward the right wall
  hinge: { x: _ptDoorR.x, z: _ptDoorR.z },
  latchClosed: { x: _ptDoorL.x, z: _ptDoorL.z },
  // Open 90 deg inward toward right wall (direction = inward normal)
  latchOpen: {
    x: _ptDoorR.x + _doorInNx * 80.0,
    z: _ptDoorR.z + _doorInNz * 80.0
  },
  dirX: _doorDirX,
  dirZ: _doorDirZ,
  inNx: _doorInNx,
  inNz: _doorInNz,
  outNx: -_doorInNx,
  outNz: -_doorInNz,
  yaw: Math.atan2(_doorDirZ, _doorDirX),
  // Angles in XZ plane (Math.atan2(dz, dx)) from hinge -> closed leaf to hinge -> open leaf
  closedAngle: Math.atan2(_ptDoorL.z - _ptDoorR.z, _ptDoorL.x - _ptDoorR.x),
  openAngle: Math.atan2(_doorInNz, _doorInNx)
};

// Single rocker wall light switch centered between central-south column (127, 350.8) and left door jamb at 1.50 m height
export const LIGHT_SWITCH_GEOM = {
  x: _doorOriginX + _doorDirX * 9.0 + _doorInNx * 0.45,
  y: 150.0,
  z: _doorOriginZ + _doorDirZ * 9.0 + _doorInNz * 0.45,
  rotY: -Math.atan2(_doorDirZ, _doorDirX)
};

// 1-meter wide exterior corridor running left-to-right perpendicular to doorway passage
const _outNx = -_doorInNx;
const _outNz = -_doorInNz;
function _doorFramePt(u, outDist) {
  return {
    x: _doorOriginX + _doorDirX * u + _outNx * outDist,
    z: _doorOriginZ + _doorDirZ * u + _outNz * outDist
  };
}

export const HALLWAY_GEOM = {
  origin: { x: _doorOriginX, z: _doorOriginZ },
  widthCm: 100.0,
  uMin: -200.0,
  uMax: 250.0,
  nearOut: WALL_T,
  farOut: WALL_T + 100.0,
  doorOuterL: _doorOuterL,
  doorOuterR: _doorOuterR,
  doorMidU: _doorMidU,
  doorULeft: _doorOuterL + 1.5,
  doorURight: _doorOuterR - 1.5,
  // Default spawn slightly down the 1m left-to-right hallway looking toward the black bedroom door
  spawnPos: _doorFramePt(_doorMidU - 58.0, WALL_T + 56.0),
  spawnLookAt: {
    x: (_ptDoorL.x + _ptDoorR.x) * 0.5,
    y: 124.0,
    z: (_ptDoorL.z + _ptDoorR.z) * 0.5
  },
  framePoint: _doorFramePt
};

export const HALLWAY_POLY = [
  _doorFramePt(HALLWAY_GEOM.uMin, HALLWAY_GEOM.nearOut),
  _doorFramePt(HALLWAY_GEOM.uMax, HALLWAY_GEOM.nearOut),
  _doorFramePt(HALLWAY_GEOM.uMax, HALLWAY_GEOM.farOut),
  _doorFramePt(HALLWAY_GEOM.uMin, HALLWAY_GEOM.farOut)
];

// Unified room + doorway throat + 1m hallway polygon used when entrance door is open
export const WALKABLE_WITH_HALLWAY_POLY = [
  { x: 83.0,  z: 0.0 },
  { x: 230.0, z: 0.0 },
  { x: 230.0, z: 351.0 },
  _doorFramePt(HALLWAY_GEOM.doorURight, 0.0),
  _doorFramePt(HALLWAY_GEOM.doorURight, HALLWAY_GEOM.nearOut),
  _doorFramePt(HALLWAY_GEOM.uMax, HALLWAY_GEOM.nearOut),
  _doorFramePt(HALLWAY_GEOM.uMax, HALLWAY_GEOM.farOut),
  _doorFramePt(HALLWAY_GEOM.uMin, HALLWAY_GEOM.farOut),
  _doorFramePt(HALLWAY_GEOM.uMin, HALLWAY_GEOM.nearOut),
  _doorFramePt(HALLWAY_GEOM.doorULeft, HALLWAY_GEOM.nearOut),
  _doorFramePt(HALLWAY_GEOM.doorULeft, 0.0),
  { x: 127.0, z: 350.8 },
  { x: 127.0, z: 303.3 },
  { x: 93.0,  z: 305.2 },
  { x: 93.0,  z: 350.7 },
  { x: 0.0,   z: 350.5 },
  { x: 0.0,   z: 30.0 },
  { x: 83.0,  z: 30.0 }
];

// Classic local offset of the ergonomic rolling chair relative to the L-desk
export const CHAIR_DEFAULT_OFFSET = { lx: 18.0, lz: -2.0, rotY: -0.24 };

// Mabe Mini-Split AC physical bounding box & front airflow clearance zone (Right Wall X = 230, centered Y = 198, Z = 226)
export const AC_FORBIDDEN_BOX = {
  minX: 205.0,
  maxX: 230.0,
  minY: 180.0,
  maxY: 216.0,
  minZ: 182.0,
  maxZ: 270.0
};

export const AC_AIRFLOW_BOX = {
  minX: 148.0,
  maxX: 230.0,
  minY: 166.0,
  maxY: 214.0,
  minZ: 184.0,
  maxZ: 268.0
};

export function computePolygonAreaM2(poly) {
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area2 += a.x * b.z - b.x * a.z;
  }
  return Math.abs(area2) * 0.5 / 10000;
}

export const WALKABLE_AREA_M2 = Number(computePolygonAreaM2(WALKABLE_POLY).toFixed(2));
export const FULL_FLOOR_AREA_M2 = Number(computePolygonAreaM2(FULL_FLOOR_PTS).toFixed(2));

// Exact paintable architectural surfaces metadata (net areas in m² subtracting openings/mirror)
export const WALL_SURFACES_META = {
  wall_back: {
    id: 'wall_back',
    label: 'Pared Cabecera (Fondo)',
    widthCm: 147.0,
    heightCm: H,
    grossAreaM2: 3.43,
    netAreaM2: 3.43,
    defaultColor: '#ffffff'
  },
  wall_right: {
    id: 'wall_right',
    label: 'Pared Derecha (Cama / AC)',
    widthCm: 351.0,
    heightCm: H,
    grossAreaM2: 8.18,
    netAreaM2: 7.94, // minus AC unit footprint (~0.24 m²)
    defaultColor: '#ffffff'
  },
  wall_left: {
    id: 'wall_left',
    label: 'Pared Izquierda (Escritorio)',
    widthCm: 167.5,
    heightCm: H,
    grossAreaM2: 3.90,
    netAreaM2: 3.90,
    defaultColor: '#ffffff'
  },
  col_back: {
    id: 'col_back',
    label: 'Columna Fondo-Izquierda',
    widthCm: 113.0,
    heightCm: H,
    grossAreaM2: 2.63,
    netAreaM2: 2.63,
    defaultColor: '#ffffff'
  },
  wall_front: {
    id: 'wall_front',
    label: 'Pared Frontal (Piano / TV)',
    widthCm: 93.0,
    heightCm: H,
    grossAreaM2: 2.17,
    netAreaM2: 2.17,
    defaultColor: '#ffffff'
  },
  col_mirror: {
    id: 'col_mirror',
    label: 'Columna Espejo',
    widthCm: 127.1, // 45.5 piano side + 34.05 mirror face + 47.5 door side
    heightCm: H,
    grossAreaM2: 2.96,
    netAreaM2: 2.52, // minus 34x128 cm full-width mirror (~0.44 m²)
    defaultColor: '#ffffff'
  },
  wall_door: {
    id: 'wall_door',
    label: 'Pared Puerta + Dintel',
    widthCm: 103.0,
    heightCm: H,
    grossAreaM2: 2.40,
    netAreaM2: 0.76, // minus 80x205 cm door opening (1.64 m²)
    defaultColor: '#ffffff'
  },
  ceiling: {
    id: 'ceiling',
    label: 'Techo (Cielo Raso)',
    widthCm: 230.0,
    heightCm: 351.0,
    grossAreaM2: FULL_FLOOR_AREA_M2,
    netAreaM2: Number((FULL_FLOOR_AREA_M2 - 0.06).toFixed(2)), // minus 2 recessed LEDs
    defaultColor: '#f2f4f7'
  }
};

// Wall segments with inward normals pointing into walkable space
export const WALL_SNAP_SEGMENTS = [
  { id: 'back_bed',     surfaceId: 'wall_back',  a: { x: 83.0,  z: 0.0 },   b: { x: 230.0, z: 0.0 },   nx: 0,       nz: 1 },
  { id: 'col_back_f',   surfaceId: 'col_back',   a: { x: 0.0,   z: 30.0 },  b: { x: 83.0,  z: 30.0 },  nx: 0,       nz: 1 },
  { id: 'col_back_r',   surfaceId: 'col_back',   a: { x: 83.0,  z: 0.0 },   b: { x: 83.0,  z: 30.0 },  nx: 1,       nz: 0 },
  { id: 'left_desk',    surfaceId: 'wall_left',  a: { x: 0.0,   z: 30.0 },  b: { x: 0.0,   z: 197.5 }, nx: 1,       nz: 0 },
  { id: 'closet_mouth', surfaceId: 'closet_interior', a: { x: 0.0, z: 197.5 }, b: { x: 0.0, z: 350.5 }, nx: 1,    nz: 0, isClosetMouth: true },
  { id: 'right_main',   surfaceId: 'wall_right', a: { x: 230.0, z: 0.0 },   b: { x: 230.0, z: 351.0 }, nx: -1,      nz: 0 },
  { id: 'front_piano',  surfaceId: 'wall_front', a: { x: 0.0,   z: 350.5 }, b: { x: 93.0,  z: 350.7 }, nx: 0.0022,  nz: -1.0 },
  { id: 'col_ent_l',    surfaceId: 'col_mirror', a: { x: 93.0,  z: 305.2 }, b: { x: 93.0,  z: 350.7 }, nx: -1,      nz: 0 },
  { id: 'col_ent_f',    surfaceId: 'col_mirror', a: { x: 93.0,  z: 305.2 }, b: { x: 127.0, z: 303.3 }, nx: -0.0558, nz: -0.9984 },
  { id: 'col_ent_r',    surfaceId: 'col_mirror', a: { x: 127.0, z: 303.3 }, b: { x: 127.0, z: 350.8 }, nx: 1,       nz: 0 },
  { id: 'front_door',   surfaceId: 'wall_door',  a: { x: 127.0, z: 350.8 }, b: { x: 230.0, z: 351.0 }, nx: 0.0019,  nz: -1.0 }
];

export function pointInPolygon(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, zi = poly[i].z;
    const xj = poly[j].x, zj = poly[j].z;
    const intersect = ((zi > pz) !== (zj > pz)) &&
      (px < ((xj - xi) * (pz - zi)) / ((zj - zi) || 1e-6) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function closestPointOnSegment(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const len2 = abx * abx + abz * abz;
  if (len2 < 1e-6) return { x: ax, z: az };
  let t = ((px - ax) * abx + (pz - az) * abz) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + t * abx, z: az + t * abz };
}

export function closestPointInPolygon(px, pz, poly) {
  if (pointInPolygon(px, pz, poly)) return { x: px, z: pz };
  let best = { x: poly[0].x, z: poly[0].z };
  let minD2 = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const c = closestPointOnSegment(px, pz, a.x, a.z, b.x, b.z);
    const d2 = (px - c.x) * (px - c.x) + (pz - c.z) * (pz - c.z);
    if (d2 < minD2) {
      minD2 = d2;
      best = c;
    }
  }
  return best;
}

export function clampToRoomPolygon(cx, cz, w, d, rotY, customLocalPts, poly = WALKABLE_POLY) {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const pts = customLocalPts || [
    { lx: -w / 2, lz: -d / 2 },
    { lx:  w / 2, lz: -d / 2 },
    { lx:  w / 2, lz:  d / 2 },
    { lx: -w / 2, lz:  d / 2 },
    { lx: 0,      lz: -d / 2 },
    { lx: 0,      lz:  d / 2 },
    { lx: -w / 2, lz: 0 },
    { lx:  w / 2, lz: 0 }
  ];

  let rx = cx;
  let rz = cz;
  for (let iter = 0; iter < 5; iter++) {
    let pushX = 0;
    let pushZ = 0;
    for (let i = 0; i < pts.length; i++) {
      const wx = rx + pts[i].lx * cos + pts[i].lz * sin;
      const wz = rz - pts[i].lx * sin + pts[i].lz * cos;
      if (!pointInPolygon(wx, wz, poly)) {
        const inside = closestPointInPolygon(wx, wz, poly);
        const dx = inside.x - wx;
        const dz = inside.z - wz;
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          const pad = 0.5;
          const candX = dx + (dx / len) * pad;
          const candZ = dz + (dz / len) * pad;
          if (Math.abs(candX) > Math.abs(pushX)) pushX = candX;
          if (Math.abs(candZ) > Math.abs(pushZ)) pushZ = candZ;
        }
      }
    }
    if (Math.abs(pushX) < 0.05 && Math.abs(pushZ) < 0.05) break;
    rx += pushX;
    rz += pushZ;
  }
  return { x: rx, z: rz };
}

export function findNearestWallSegment(x, z, opts = {}) {
  const allowClosetMouth = opts.allowClosetMouth !== false;
  const onlyClosetMouth = !!opts.onlyClosetMouth;
  let best = null;
  let bestD2 = Infinity;
  for (const seg of WALL_SNAP_SEGMENTS) {
    if (onlyClosetMouth && !seg.isClosetMouth) continue;
    if (!allowClosetMouth && seg.isClosetMouth) continue;
    const pt = closestPointOnSegment(x, z, seg.a.x, seg.a.z, seg.b.x, seg.b.z);
    const d2 = (x - pt.x) ** 2 + (z - pt.z) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = { seg, pt, dist: Math.sqrt(d2) };
    }
  }
  return best;
}

export function snapToNearestWall(x, z, w, d, opts = {}) {
  const best = findNearestWallSegment(x, z, opts);
  if (!best) return { x, z, rotY: 0, seg: null };
  const rotY = Math.atan2(best.seg.nx, best.seg.nz);
  const rawX = best.pt.x + best.seg.nx * (d / 2 + 0.4);
  const rawZ = best.pt.z + best.seg.nz * (d / 2 + 0.4);
  const clamped = clampToRoomPolygon(rawX, rawZ, w, d, rotY);
  return { x: clamped.x, z: clamped.z, rotY, seg: best.seg };
}

// Raycast a 2D axis-aligned ray from (ox, oz) in direction (dx, dz) against WALKABLE_POLY edges
export function raycastPolygon2D(ox, oz, dx, dz, poly = WALKABLE_POLY) {
  let minT = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sx = b.x - a.x;
    const sz = b.z - a.z;
    const denom = dx * sz - dz * sx;
    if (Math.abs(denom) < 1e-7) continue;
    const qpx = a.x - ox;
    const qpz = a.z - oz;
    const t = (qpx * sz - qpz * sx) / denom;
    const u = (qpx * dz - qpz * dx) / denom;
    if (t >= -0.01 && u >= -1e-4 && u <= 1 + 1e-4 && t < minT) {
      minT = Math.max(0, t);
    }
  }
  return Number.isFinite(minT) ? minT : 0;
}

// Accurate 2D clearance from an item's XZ AABB to the true WALKABLE_POLY boundary (handles irregular columns!)
export function computeBoxWallClearances(minX, maxX, minZ, maxZ, cx, cz) {
  const dLeft = raycastPolygon2D(minX, cz, -1, 0, WALKABLE_POLY);
  const dRight = raycastPolygon2D(maxX, cz, 1, 0, WALKABLE_POLY);
  const dBack = raycastPolygon2D(cx, minZ, 0, -1, WALKABLE_POLY);
  const dFront = raycastPolygon2D(cx, maxZ, 0, 1, WALKABLE_POLY);
  return {
    dLeft,
    dRight,
    dBack,
    dFront,
    leftPt: { x: minX - dLeft, z: cz },
    rightPt: { x: maxX + dRight, z: cz },
    backPt: { x: cx, z: minZ - dBack },
    frontPt: { x: cx, z: maxZ + dFront }
  };
}

// =============================================================================
// LIMINAL REST-OF-HOUSE LAYOUT (Visible exclusively in First-Person "Habitar")
// Coordinates share the exact bedroom world space (1 unit = 1 cm, Y = 0..233).
// =============================================================================
export const ROCKER_SPAWN = {
  // Seated in the classic coastal wooden rocking chair (mecedora costeña)
  // Facing -Z: white aluminum front door & ochre-curtained window on POV left,
  // blue chaise sectional + antique-bronze shag rug + 2-tier glass coffee table + modern 3-panel painting straight ahead,
  // espresso glass-top dining table + aged golden-ochre Venetian-plaster kitchen pass-through on POV right,
  // and antique portrait sunflowers painting on the wall directly behind you (parallel & opposite to the sofa!).
  seatPos: { x: -662.0, z: 332.0 },
  eyeY: 108.0,
  lookAt: { x: -630.0, y: 122.0, z: 18.0 },
  standPos: { x: -662.0, z: 266.0 },
  chairRotY: -0.08
};

export const HOUSE_LAYOUT = {
  corridorMinX: -775.0,
  corridorMaxX: 385.0,
  corridorMinZ: 361.8,
  corridorMaxZ: 462.0,
  sala: { minX: -775.0, maxX: -470.0, minZ: 0.0, maxZ: 462.0 },
  divider: { minX: -470.0, maxX: -440.0, minZ: 0.0, maxZ: 361.8 },
  kitchen: { minX: -440.0, maxX: -295.0, minZ: 0.0, maxZ: 361.8 },
  room2: { minX: -295.0, maxX: -53.0, minZ: 0.0, maxZ: 350.8 },
  // Pasillo hacia el baño (lavandería con paredes de baldosa, 2 canastas y lavadora)
  bathVestibule: { minX: 241.5, maxX: 385.0, minZ: 185.0, maxZ: 361.8 },
  // Baño justo al lado de la lavadora
  bathroom: { minX: 241.5, maxX: 385.0, minZ: 0.0, maxZ: 185.0 },
  // Patio al final del pasillo principal (puerta negra de aluminio en X = 385)
  patio: { minX: 385.0, maxX: 545.0, minZ: 361.8, maxZ: 462.0 },
  // Cuarto 3 (entrada con cortina desde el pasillo hacia el baño)
  room3: { minX: 385.0, maxX: 545.0, minZ: 0.0, maxZ: 361.8 },
  bathDoor: {
    xLeft: 314.0,
    xRight: 380.0,
    z: 185.0,
    width: 66.0,
    height: 205.0
  },
  patioDoor: {
    x: 385.0,
    zMin: 370.0,
    zMax: 454.0,
    width: 84.0,
    height: 205.0
  }
};

// Solid 2D OBB colliders inside the expanded house (cx, cz, hx, hz, rotY, tag?)
export const HOUSE_OBB_COLLIDERS = [
  // Blue velvet chaise L-sectional sofa (Photo 1 layout: left 2-seat + right forward chaise)
  { id: 'sofa_back', cx: -626, cz: 48, hx: 98, hz: 40, rotY: 0 },
  { id: 'sofa_chaise', cx: -568, cz: 108, hx: 42, hz: 60, rotY: 0 },
  // Left pet doghouse & right round stereo side table
  { id: 'pet_doghouse', cx: -751, cz: 58, hx: 23, hz: 32, rotY: 0 },
  { id: 'stereo_table', cx: -498, cz: 46, hx: 24, hz: 24, rotY: 0 },
  // 2-tier glass coffee table (4 silver legs + 2 overlapping black lower ellipses)
  { id: 'coffee_table', cx: -658, cz: 146, hx: 46, hz: 28, rotY: -0.05 },
  // Espresso wood + dark glass-top dining table + 4 high-back blue-cushion chairs
  { id: 'dining_set', cx: -524, cz: 274, hx: 56, hz: 54, rotY: 0 },
  // Mecedora costeña (skipped automatically while seated in it)
  { id: 'rocker_chair', cx: ROCKER_SPAWN.seatPos.x, cz: ROCKER_SPAWN.seatPos.z, hx: 27, hz: 35, rotY: ROCKER_SPAWN.chairRotY, isRocker: true },
  // 30 cm matte golden-ochre Venetian-plaster divider wall (Sala / Cocina)
  { id: 'orange_divider', cx: -455, cz: 181, hx: 15.5, hz: 181, rotY: 0 },
  // Kitchen L-return stove counter & main counter & Haceb black fridge
  { id: 'kitchen_stove_wing', cx: -396, cz: 29, hx: 44, hz: 29, rotY: 0 },
  { id: 'kitchen_counter', cx: -324, cz: 132, hx: 29, hz: 132, rotY: 0 },
  { id: 'kitchen_fridge', cx: -327, cz: 310, hx: 31, hz: 33, rotY: 0 },
  // 3 protruding corridor pilasters along Z = 462
  { id: 'pilaster_1', cx: -635, cz: 453, hx: 12, hz: 9.5, rotY: 0 },
  { id: 'pilaster_2', cx: -340, cz: 453, hx: 12, hz: 9.5, rotY: 0 },
  { id: 'pilaster_3', cx: -55,  cz: 453, hx: 12, hz: 9.5, rotY: 0 },
  // Laundry hallway (Pasillo hacia el baño): 2 large round woven dirty-laundry baskets + washing machine along X = 241.5
  { id: 'laundry_basket_1', cx: 266, cz: 337, hx: 23.5, hz: 23.5, rotY: 0 },
  { id: 'laundry_basket_2', cx: 266, cz: 284, hx: 23, hz: 23, rotY: 0 },
  { id: 'washing_machine', cx: 271, cz: 217, hx: 28, hz: 28, rotY: 0 },
  // Bathroom vanity & toilet along X = 241.6 (Z = 0..185)
  { id: 'bath_vanity', cx: 261, cz: 154, hx: 20, hz: 24, rotY: 0 },
  { id: 'bath_toilet', cx: 267, cz: 104, hx: 26, hz: 20, rotY: 0 },
  // Patio: dark-green trash tank beside door, light-gray water tank at far end, concrete batea
  { id: 'patio_trash', cx: 407, cz: 380, hx: 15.5, hz: 15.5, rotY: 0 },
  { id: 'patio_water_tank', cx: 516, cz: 434, hx: 24.5, hz: 24.5, rotY: 0 },
  { id: 'patio_batea', cx: 512, cz: 384, hx: 30, hz: 20, rotY: 0 }
];

// 3D Spatialized Audio Anchor Points (cm)
export const HOUSE_AUDIO_SOURCES = {
  fridge: { x: -327, y: 90, z: 310 },
  salaWindow: { x: -775, y: 150, z: 223 },
  bathDrip: { x: 266, y: 40, z: 34 },
  bathSink: { x: 261, y: 86, z: 154 },
  kitchenSink: { x: -325, y: 88, z: 128 },
  patioDoor: { x: 385, y: 140, z: 412 },
  room3Curtain: { x: 385, y: 135, z: 315 },
  rocker: { x: ROCKER_SPAWN.seatPos.x, y: 18, z: ROCKER_SPAWN.seatPos.z }
};

export function detectHouseZone(x, z) {
  if (z <= 354.5 && x >= -54 && x <= 231) return 'bedroom';
  if (x >= 238 && x <= 386 && z <= 362) return 'bathroom';
  if (x >= 385 && z >= 361) return 'patio';
  if (x <= -469) return 'sala';
  if (x >= -442 && x <= -294 && z <= 363) return 'kitchen';
  return 'corridor';
}
