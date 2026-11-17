export const H = 233;
export const WALL_T = 11;
export const DESK_HEIGHT = 80;

export const FULL_FLOOR_PTS = [
  { x: 83.0,  z: 0.0 },
  { x: 230.0, z: 0.0 },
  { x: 230.0, z: 330.4 },
  { x: 140.5, z: 338.2 },
  { x: 140.5, z: 304.2 },
  { x: 93.0,  z: 296.9 },
  { x: 93.0,  z: 342.4 },
  { x: -53.0, z: 355.2 },
  { x: -53.0, z: 197.5 },
  { x: 0.0,   z: 197.5 },
  { x: 0.0,   z: 30.0 },
  { x: 83.0,  z: 30.0 }
];

export const WALKABLE_POLY = [
  { x: 83.0,  z: 0.0 },
  { x: 230.0, z: 0.0 },
  { x: 230.0, z: 330.4 },
  { x: 140.5, z: 338.2 },
  { x: 140.5, z: 304.2 },
  { x: 93.0,  z: 296.9 },
  { x: 93.0,  z: 342.4 },
  { x: 0.0,   z: 350.5 },
  { x: 0.0,   z: 30.0 },
  { x: 83.0,  z: 30.0 }
];

export const FRONT_WALL_YAW = Math.atan2(342.4 - 350.5, 93.0 - 0.0);

// 2 recessed circular ceiling LEDs aligned vertically on the 2D floor plan (door at bottom, back wall at top)
export const CEILING_LEDS = [
  { id: 'back',  label: 'Fondo',  x: 118.0, z: 105.0, radius: 10.0 },
  { id: 'front', label: 'Frente', x: 118.0, z: 242.0, radius: 10.0 }
];

// Wall segments with inward normals pointing into walkable space
export const WALL_SNAP_SEGMENTS = [
  { id: 'back_bed',    a: { x: 83.0,  z: 0.0 },   b: { x: 230.0, z: 0.0 },   nx: 0,  nz: 1 },
  { id: 'col_back_f',  a: { x: 0.0,   z: 30.0 },  b: { x: 83.0,  z: 30.0 },  nx: 0,  nz: 1 },
  { id: 'col_back_r',  a: { x: 83.0,  z: 0.0 },   b: { x: 83.0,  z: 30.0 },  nx: 1,  nz: 0 },
  { id: 'left_desk',   a: { x: 0.0,   z: 30.0 },  b: { x: 0.0,   z: 197.5 }, nx: 1,  nz: 0 },
  { id: 'right_main',  a: { x: 230.0, z: 0.0 },   b: { x: 230.0, z: 330.4 }, nx: -1, nz: 0 },
  { id: 'front_piano', a: { x: 0.0,   z: 350.5 }, b: { x: 93.0,  z: 342.4 }, nx: -0.0867, nz: -0.9962 },
  { id: 'col_ent_l',   a: { x: 93.0,  z: 296.9 }, b: { x: 93.0,  z: 342.4 }, nx: -1, nz: 0 },
  { id: 'col_ent_f',   a: { x: 93.0,  z: 296.9 }, b: { x: 140.5, z: 304.2 }, nx: 0.1519, nz: -0.9884 },
  { id: 'col_ent_r',   a: { x: 140.5, z: 304.2 }, b: { x: 140.5, z: 338.2 }, nx: 1,  nz: 0 }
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

export function clampToRoomPolygon(cx, cz, w, d, rotY, customLocalPts) {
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
      if (!pointInPolygon(wx, wz, WALKABLE_POLY)) {
        const inside = closestPointInPolygon(wx, wz, WALKABLE_POLY);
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

export function snapToNearestWall(x, z, w, d) {
  let best = null;
  let bestD2 = Infinity;
  for (const seg of WALL_SNAP_SEGMENTS) {
    const pt = closestPointOnSegment(x, z, seg.a.x, seg.a.z, seg.b.x, seg.b.z);
    const d2 = (x - pt.x) ** 2 + (z - pt.z) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = { seg, pt };
    }
  }
  if (!best) return { x, z, rotY: 0 };
  const rotY = Math.atan2(best.seg.nx, best.seg.nz);
  const rawX = best.pt.x + best.seg.nx * (d / 2 + 0.4);
  const rawZ = best.pt.z + best.seg.nz * (d / 2 + 0.4);
  const clamped = clampToRoomPolygon(rawX, rawZ, w, d, rotY);
  return { x: clamped.x, z: clamped.z, rotY };
}
