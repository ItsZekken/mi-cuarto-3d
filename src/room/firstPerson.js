import * as THREE from 'three';
import {
  WALKABLE_POLY,
  HALLWAY_GEOM,
  DOOR_GEOM,
  ROCKER_SPAWN,
  HOUSE_LAYOUT,
  HOUSE_OBB_COLLIDERS,
  detectHouseZone,
  pointInPolygon,
  closestPointOnSegment,
  closestPointInPolygon
} from './constants.js';

// =============================================================================
// PLAYABLE FIRST-PERSON ENGINE (Pointer Lock + WASD + Rolling Chair + Bed POV + Liminal House)
// Pure physical proximity gameplay with zero UI bloat.
// =============================================================================

const PLAYER_RADIUS_CM = 15.0;
const CHAIR_RADIUS_CM = 25.0;
const EYE_STAND_CM = 154.0;
const EYE_CROUCH_CM = 92.0;
const EYE_SEAT_CM = 114.0;

const PITCH_MIN = -1.28;
const PITCH_MAX = 1.32;

const WALK_SPEED_CM_S = 96.0;
const RUN_SPEED_CM_S = 148.0;
const CROUCH_SPEED_CM_S = 50.0;
const DRAG_CHAIR_SPEED_CM_S = 70.0;
const CHAIR_SCOOT_SPEED_CM_S = 76.0;

const MOUSE_SENS_LOCK = 0.00195;
const DRAG_SENS_X = 0.0040;
const DRAG_SENS_Y = 0.0036;
const TOUCH_LOOK_SENS = 0.0048;

// Computer keyboard -> semitone offset from base C octave (1.5+ octaves)
const PIANO_KEY_MAP = {
  KeyA: 0,  KeyW: 1,  KeyS: 2,  KeyE: 3,  KeyD: 4,
  KeyF: 5,  KeyT: 6,  KeyG: 7,  KeyY: 8,  KeyH: 9,
  KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14,
  KeyP: 15, Semicolon: 16, Quote: 17
};

function wrapAngleDelta(delta) {
  let d = delta % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function computeYawPitch(fromPos, lookAtPos) {
  const dx = lookAtPos[0] - fromPos[0];
  const dy = lookAtPos[1] - fromPos[1];
  const dz = lookAtPos[2] - fromPos[2];
  const horiz = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, Math.atan2(dy, Math.max(1e-4, horiz))));
  return { yaw, pitch };
}

function buildPolyEdges(poly) {
  return poly.map((a, idx) => {
    const b = poly[(idx + 1) % poly.length];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len = Math.hypot(ex, ez) || 1;
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    let nx = -ez / len;
    let nz = ex / len;
    if (!pointInPolygon(mx + nx * 1.5, mz + nz * 1.5, poly)) {
      nx = -nx;
      nz = -nz;
    }
    return { a, b, nx, nz };
  });
}

function buildUnifiedHousePoly({ bedroomOpen = false, bathOpen = false, patioOpen = false } = {}) {
  const pts = [
    { x: HOUSE_LAYOUT.sala.minX, z: 0.0 },
    { x: HOUSE_LAYOUT.sala.maxX, z: 0.0 },
    { x: HOUSE_LAYOUT.sala.maxX, z: HOUSE_LAYOUT.corridorMinZ },
    { x: HOUSE_LAYOUT.kitchen.minX, z: HOUSE_LAYOUT.corridorMinZ },
    { x: HOUSE_LAYOUT.kitchen.minX, z: 0.0 },
    { x: HOUSE_LAYOUT.kitchen.maxX, z: 0.0 },
    { x: HOUSE_LAYOUT.kitchen.maxX, z: HOUSE_LAYOUT.corridorMinZ }
  ];

  if (bedroomOpen) {
    const dl = HALLWAY_GEOM.framePoint(HALLWAY_GEOM.doorULeft, 0.0);
    const dlOut = HALLWAY_GEOM.framePoint(HALLWAY_GEOM.doorULeft, HALLWAY_GEOM.nearOut);
    const dr = HALLWAY_GEOM.framePoint(HALLWAY_GEOM.doorURight, 0.0);
    const drOut = HALLWAY_GEOM.framePoint(HALLWAY_GEOM.doorURight, HALLWAY_GEOM.nearOut);
    pts.push(
      dlOut,
      dl,
      { x: 127.0, z: 350.8 },
      { x: 127.0, z: 303.3 },
      { x: 93.0,  z: 305.2 },
      { x: 93.0,  z: 350.7 },
      { x: 0.0,   z: 350.5 },
      { x: 0.0,   z: 30.0 },
      { x: 83.0,  z: 30.0 },
      { x: 83.0,  z: 0.0 },
      { x: 230.0, z: 0.0 },
      { x: 230.0, z: 351.0 },
      dr,
      drOut
    );
  }

  // Open entrance from corridor into Pasillo hacia el baño (Lavandería)
  pts.push(
    { x: HOUSE_LAYOUT.bathVestibule.minX, z: HOUSE_LAYOUT.corridorMinZ },
    { x: HOUSE_LAYOUT.bathVestibule.minX, z: HOUSE_LAYOUT.bathDoor.z }
  );

  if (bathOpen) {
    pts.push(
      { x: HOUSE_LAYOUT.bathDoor.xLeft, z: HOUSE_LAYOUT.bathDoor.z },
      { x: HOUSE_LAYOUT.bathDoor.xLeft, z: HOUSE_LAYOUT.bathDoor.z - 5.0 },
      { x: HOUSE_LAYOUT.bathroom.minX, z: HOUSE_LAYOUT.bathDoor.z - 5.0 },
      { x: HOUSE_LAYOUT.bathroom.minX, z: 0.0 },
      { x: HOUSE_LAYOUT.bathroom.maxX, z: 0.0 }
    );
  } else {
    pts.push({ x: HOUSE_LAYOUT.bathVestibule.maxX, z: HOUSE_LAYOUT.bathDoor.z });
  }

  // Corridor end (X = 385): Black aluminum patio door opening into Patio (X = 385..545, Z = 361.8..462)
  if (patioOpen) {
    pts.push(
      { x: HOUSE_LAYOUT.corridorMaxX, z: HOUSE_LAYOUT.patioDoor.zMin - 2.0 },
      { x: HOUSE_LAYOUT.corridorMaxX + 6.0, z: HOUSE_LAYOUT.patioDoor.zMin - 2.0 },
      { x: HOUSE_LAYOUT.corridorMaxX + 6.0, z: HOUSE_LAYOUT.patio.minZ },
      { x: HOUSE_LAYOUT.patio.maxX, z: HOUSE_LAYOUT.patio.minZ },
      { x: HOUSE_LAYOUT.patio.maxX, z: HOUSE_LAYOUT.patio.maxZ }
    );
  } else {
    pts.push({ x: HOUSE_LAYOUT.corridorMaxX, z: HOUSE_LAYOUT.corridorMaxZ });
  }

  pts.push({ x: HOUSE_LAYOUT.corridorMinX, z: HOUSE_LAYOUT.corridorMaxZ });
  return pts;
}

const BATHROOM_CLOSED_POLY = [
  { x: HOUSE_LAYOUT.bathroom.minX, z: 0.0 },
  { x: HOUSE_LAYOUT.bathroom.maxX, z: 0.0 },
  { x: HOUSE_LAYOUT.bathroom.maxX, z: HOUSE_LAYOUT.bathroom.maxZ },
  { x: HOUSE_LAYOUT.bathroom.minX, z: HOUSE_LAYOUT.bathroom.maxZ }
];

const PATIO_CLOSED_POLY = [
  { x: HOUSE_LAYOUT.patio.minX, z: HOUSE_LAYOUT.patio.minZ },
  { x: HOUSE_LAYOUT.patio.maxX, z: HOUSE_LAYOUT.patio.minZ },
  { x: HOUSE_LAYOUT.patio.maxX, z: HOUSE_LAYOUT.patio.maxZ },
  { x: HOUSE_LAYOUT.patio.minX, z: HOUSE_LAYOUT.patio.maxZ }
];

const POLY_ROOM = { poly: WALKABLE_POLY, edges: buildPolyEdges(WALKABLE_POLY) };
const POLY_BATH = { poly: BATHROOM_CLOSED_POLY, edges: buildPolyEdges(BATHROOM_CLOSED_POLY) };
const POLY_PATIO = { poly: PATIO_CLOSED_POLY, edges: buildPolyEdges(PATIO_CLOSED_POLY) };
const POLY_HOUSE_CACHE = {};
for (let b = 0; b <= 1; b++) {
  for (let ba = 0; ba <= 1; ba++) {
    for (let pa = 0; pa <= 1; pa++) {
      const p = buildUnifiedHousePoly({ bedroomOpen: !!b, bathOpen: !!ba, patioOpen: !!pa });
      POLY_HOUSE_CACHE[`${b}${ba}${pa}`] = { poly: p, edges: buildPolyEdges(p) };
    }
  }
}

function clampPointToPoly(x, z, poly, edges, pad) {
  let rx = x;
  let rz = z;

  if (!pointInPolygon(rx, rz, poly)) {
    const inside = closestPointInPolygon(rx, rz, poly);
    rx = inside.x;
    rz = inside.z;
  }

  for (let iter = 0; iter < 5; iter++) {
    let pushed = false;
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      const c = closestPointOnSegment(rx, rz, edge.a.x, edge.a.z, edge.b.x, edge.b.z);
      const dx = rx - c.x;
      const dz = rz - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist < pad) {
        const push = pad - dist;
        if (dist > 1e-4) {
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          rx += edge.nx * push;
          rz += edge.nz * push;
        }
        pushed = true;
      }
    }
    if (!pushed) break;
  }

  if (!pointInPolygon(rx, rz, poly)) {
    const fb = closestPointInPolygon(rx, rz, poly);
    rx = fb.x;
    rz = fb.z;
  }
  return { x: rx, z: rz };
}

// Push circle (px, pz, radius) cleanly out of a rotated 2D OBB centered at (cx, cz) with half-extents (hx, hz) and rotY
function pushCircleOutOfOBB(px, pz, radius, cx, cz, hx, hz, rotY) {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  // World -> local (inverse of Three.js Y rotation: x' = x*cos - z*sin, z' = x*sin + z*cos)
  const dx = px - cx;
  const dz = pz - cz;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const clampedX = Math.max(-hx, Math.min(hx, lx));
  const clampedZ = Math.max(-hz, Math.min(hz, lz));
  const ox = lx - clampedX;
  const oz = lz - clampedZ;
  const dist2 = ox * ox + oz * oz;

  if (dist2 >= radius * radius) return { x: px, z: pz, hit: false };

  let pushLx = 0;
  let pushLz = 0;
  if (dist2 > 1e-6) {
    const dist = Math.sqrt(dist2);
    const pen = radius - dist;
    pushLx = (ox / dist) * pen;
    pushLz = (oz / dist) * pen;
  } else {
    // Center is inside OBB: push out along shortest axis
    const penX = hx - Math.abs(lx);
    const penZ = hz - Math.abs(lz);
    if (penX < penZ) {
      pushLx = (lx >= 0 ? 1 : -1) * (penX + radius);
    } else {
      pushLz = (lz >= 0 ? 1 : -1) * (penZ + radius);
    }
  }

  // Local -> World
  const wx = pushLx * cos + pushLz * sin;
  const wz = -pushLx * sin + pushLz * cos;
  return { x: px + wx, z: pz + wz, hit: true };
}

function pushCircleOutOfSegment(px, pz, radius, ax, az, bx, bz) {
  const c = closestPointOnSegment(px, pz, ax, az, bx, bz);
  const dx = px - c.x;
  const dz = pz - c.z;
  const dist = Math.hypot(dx, dz);
  if (dist >= radius) return { x: px, z: pz, hit: false };
  const pen = radius - dist;
  if (dist > 1e-4) {
    return { x: px + (dx / dist) * pen, z: pz + (dz / dist) * pen, hit: true };
  }
  const ex = bx - ax;
  const ez = bz - az;
  const elen = Math.hypot(ex, ez) || 1;
  return { x: px + (-ez / elen) * pen, z: pz + (ex / elen) * pen, hit: true };
}

export function createFirstPersonController({
  camera,
  domElement,
  arch,
  movableItems = [],
  interactables,
  audio,
  onUpdate,
  onPromptChange,
  onPostureChange,
  onPointerLockChange,
  onChairMoved,
  onExit
} = {}) {
  let active = false;
  let pointerLocked = false;
  let posture = 'STANDING'; // STANDING | CROUCHING | DRAGGING_CHAIR | SEATED_CHAIR | PLAYING_PIANO | LYING_BED
  let pianoReturnPosture = 'STANDING';
  let bedFlat = false;

  const pos = new THREE.Vector3(HALLWAY_GEOM.spawnPos.x, EYE_STAND_CM, HALLWAY_GEOM.spawnPos.z);
  let yaw = 0;
  let pitch = 0;
  let roll = 0;
  let eyeHeight = EYE_STAND_CM;
  let velX = 0;
  let velZ = 0;
  let headBobPhase = 0;
  let lastFootstepCycle = 0;
  let elapsedTime = 0;

  // Bed anchor & piano glance limits
  let bedAnchor = null;
  let pianoBaseYaw = 0;

  // Rolling chair physics state
  let activeChair = null;
  let chairVelX = 0;
  let chairVelZ = 0;
  let chairCompression = 0;
  let chairCompressionGoal = 0;

  // Choreographed multi-step camera/pose transition
  let sequence = null; // { steps: [...], stepIdx, t, fromPos, fromEye, fromYaw, fromPitch, fromRoll, onComplete }

  // Input state
  const keys = new Set();
  const pianoHeldCodes = new Map(); // KeyboardEvent.code -> midi
  let shiftHeld = false;
  let crouchToggled = false;
  let stickX = 0;
  let stickZ = 0;

  let dragPointerId = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let downPointerX = 0;
  let downPointerY = 0;
  let downTimeMs = 0;
  let dirtyCamera = false;

  // Currently aimed interactable
  let currentTarget = null;
  let lastPromptSig = '';
  let inspectAccum = 0;

  const _lookTarget = new THREE.Vector3();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

  let rockerPhase = 0;
  let currentRockAng = 0;
  let baseFov = camera ? (camera.fov || 58) : 58;
  let fovKick = 0;

  function getItemById(id) {
    return movableItems.find((m) => m && m.id === id) || null;
  }

  function isPointInBedroomInterior(x, z) {
    return z <= 354.0 && x >= -54.0 && x <= 231.0;
  }

  function isPointInBathroomInterior(x, z) {
    return x >= HOUSE_LAYOUT.bathroom.minX - 2.0 && x <= HOUSE_LAYOUT.bathroom.maxX + 1.0 && z <= HOUSE_LAYOUT.bathroom.maxZ - 1.5;
  }

  function isPointInPatioInterior(x, z) {
    return x >= HOUSE_LAYOUT.patio.minX + 1.5 && x <= HOUSE_LAYOUT.patio.maxX + 2.0
      && z >= HOUSE_LAYOUT.patio.minZ - 1.0 && z <= HOUSE_LAYOUT.patio.maxZ + 2.0;
  }

  function getActiveWalkPoly({ chairOnlyRoom = false } = {}) {
    if (chairOnlyRoom) return POLY_ROOM;
    const bedOpen = (arch ? (arch.doorOpen || 0) : 0) >= 0.35;
    const bathOpen = (arch?.house ? (arch.house.bathDoorOpen || 0) : 0) >= 0.35;
    const patioOpen = (arch?.house ? (arch.house.patioDoorOpen || 0) : 0) >= 0.35;

    if (!bedOpen && isPointInBedroomInterior(pos.x, pos.z)) {
      return POLY_ROOM;
    }
    if (!bathOpen && isPointInBathroomInterior(pos.x, pos.z)) {
      return POLY_BATH;
    }
    if (!patioOpen && isPointInPatioInterior(pos.x, pos.z)) {
      return POLY_PATIO;
    }
    return POLY_HOUSE_CACHE[`${bedOpen ? 1 : 0}${bathOpen ? 1 : 0}${patioOpen ? 1 : 0}`];
  }

  function resolveCollisions(nx, nz, radius, { ignoreChair = false, chairOnlyRoom = false, ignoreRocker = false } = {}) {
    let rx = nx;
    let rz = nz;

    const bedDoorOpen = arch ? (arch.doorOpen || 0) : 0;
    const bathDoorOpen = arch?.house ? (arch.house.bathDoorOpen || 0) : 0;
    const activePoly = getActiveWalkPoly({ chairOnlyRoom });

    const c0 = clampPointToPoly(rx, rz, activePoly.poly, activePoly.edges, radius);
    rx = c0.x;
    rz = c0.z;

    // Physical open bedroom door leaf slab push-out
    if (bedDoorOpen >= 0.35 && !chairOnlyRoom) {
      const swingRad = bedDoorOpen * (88 * Math.PI) / 180;
      const leafAngle = DOOR_GEOM.closedAngle + swingRad;
      const tipX = DOOR_GEOM.hinge.x + Math.cos(leafAngle) * (DOOR_GEOM.width - 2);
      const tipZ = DOOR_GEOM.hinge.z + Math.sin(leafAngle) * (DOOR_GEOM.width - 2);
      const dRes = pushCircleOutOfSegment(rx, rz, radius + 2.5, DOOR_GEOM.hinge.x, DOOR_GEOM.hinge.z, tipX, tipZ);
      rx = dRes.x;
      rz = dRes.z;
    }

    // Solid furniture collisions (bedroom movables + rest-of-house static OBBs)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < movableItems.length; i++) {
        const item = movableItems[i];
        if (!item || !item.group || !item.group.visible) continue;
        if (item.isRug || item.isClosetDoor || item.isCurtain) continue;
        if (item.wallMount && item.group.position.y >= 65) continue;
        if (item.group.position.y >= 115) continue;
        if (ignoreChair && item.isChair) continue;

        const gx = item.group.position.x;
        const gz = item.group.position.z;
        const rotY = item.group.rotation.y || 0;

        if (item.id === 'desk') {
          const cos = Math.cos(rotY);
          const sin = Math.sin(rotY);
          const w1x = gx + (0) * cos + (-60) * sin;
          const w1z = gz - (0) * sin + (-60) * cos;
          const r1 = pushCircleOutOfOBB(rx, rz, radius, w1x, w1z, 41, 20, rotY);
          rx = r1.x;
          rz = r1.z;
          const w2x = gx + (-13.5) * cos + (20) * sin;
          const w2z = gz - (-13.5) * sin + (20) * cos;
          const r2 = pushCircleOutOfOBB(rx, rz, radius, w2x, w2z, 27.5, 60, rotY);
          rx = r2.x;
          rz = r2.z;
          continue;
        }

        if (item.isChair) {
          const dx = rx - gx;
          const dz = rz - gz;
          const minD = radius + 22;
          const d = Math.hypot(dx, dz);
          if (d < minD && d > 1e-4) {
            rx = gx + (dx / d) * minD;
            rz = gz + (dz / d) * minD;
          }
          continue;
        }

        const hx = (item.w || 40) * 0.5;
        const hz = (item.d || 40) * 0.5;
        const res = pushCircleOutOfOBB(rx, rz, radius, gx, gz, hx, hz, rotY);
        rx = res.x;
        rz = res.z;
      }

      // House furniture & pilaster OBB colliders
      if (!chairOnlyRoom && arch?.house?.isVisible()) {
        for (let i = 0; i < HOUSE_OBB_COLLIDERS.length; i++) {
          const ob = HOUSE_OBB_COLLIDERS[i];
          if (ob.isRocker && (ignoreRocker || posture === 'SEATED_ROCKER')) continue;
          const res = pushCircleOutOfOBB(rx, rz, radius, ob.cx, ob.cz, ob.hx, ob.hz, ob.rotY || 0);
          rx = res.x;
          rz = res.z;
        }
      }

      // Re-clamp to walkable boundary after furniture push-out
      const c1 = clampPointToPoly(rx, rz, activePoly.poly, activePoly.edges, radius);
      rx = c1.x;
      rz = c1.z;
    }

    void bathDoorOpen;
    return { x: rx, z: rz };
  }

  function detectFloorSurface(x, z) {
    // Golden long-pile shag rug in Sala (X: -738..-514, Z: 38..214)
    if (arch?.house?.isVisible() && x >= -738 && x <= -514 && z >= 38 && z <= 214) {
      return 'rug';
    }
    for (let i = 0; i < movableItems.length; i++) {
      const item = movableItems[i];
      if (!item || !item.isRug || !item.group || !item.group.visible) continue;
      const dx = x - item.group.position.x;
      const dz = z - item.group.position.z;
      const rot = item.group.rotation.y || 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= (item.w || 100) * 0.5 && Math.abs(lz) <= (item.d || 100) * 0.5) {
        return 'rug';
      }
    }
    return arch?.floorStyle || 'porcelain';
  }

  function applyCameraPose(bobOffsetY = 0, bobOffsetSide = 0, extraPitch = 0, extraDz = 0) {
    if (!camera) return;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    camera.position.set(
      pos.x + rightX * bobOffsetSide,
      eyeHeight + bobOffsetY,
      pos.z + rightZ * bobOffsetSide + extraDz
    );
    _euler.set(Math.max(PITCH_MIN, Math.min(PITCH_MAX, pitch + extraPitch)), yaw, roll, 'YXZ');
    camera.quaternion.setFromEuler(_euler);
    camera.updateMatrixWorld(true);
  }

  function setPosture(next) {
    if (posture === next) return;
    posture = next;
    onPostureChange?.(posture, getState());
  }

  function startSequence(steps, onComplete) {
    if (!steps || steps.length === 0) return;
    sequence = {
      steps,
      stepIdx: 0,
      t: 0,
      fromPos: new THREE.Vector3(pos.x, eyeHeight, pos.z),
      fromYaw: yaw,
      fromPitch: pitch,
      fromRoll: roll,
      onComplete
    };
  }

  function emitPrompt(force = false) {
    let text = '';
    let secondary = '';
    let hasTarget = false;

    if (posture === 'PLAYING_PIANO') {
      text = currentTarget?.kind === 'piano_key_direct' ? currentTarget.label : '';
      hasTarget = !!currentTarget;
    } else if (posture === 'DRAGGING_CHAIR') {
      text = 'soltar silla';
      hasTarget = true;
    } else if (currentTarget) {
      text = currentTarget.label || '';
      hasTarget = true;
      if (currentTarget.hasSecondaryMove) secondary = 'mover';
    } else if (posture === 'SEATED_CHAIR') {
      text = '';
      secondary = 'levantarse';
    } else if (posture === 'LYING_BED') {
      text = '';
      secondary = 'levantarse';
    }

    const sig = `${text}|${secondary}|${hasTarget}|${posture}`;
    if (force || sig !== lastPromptSig) {
      lastPromptSig = sig;
      onPromptChange?.({
        text,
        mobileText: currentTarget?.mobileLabel || text,
        secondary,
        hasTarget,
        posture,
        target: currentTarget
      });
    }
  }

  // ---------------------------------------------------------------------------
  // POSTURE TRANSITIONS (Sit Chair, Roll/Drag Chair, Play Piano, Lie in Bed)
  // ---------------------------------------------------------------------------
  function sitOnChair(chair) {
    if (!chair) return;
    activeChair = chair;
    chairVelX = 0;
    chairVelZ = 0;
    chairCompressionGoal = 1.8;
    audio?.playChairSit(true);

    // Compute natural forward look direction of the chair (chair local -X = forward!)
    const rot = chair.group.rotation.y || 0;
    const chairFwdX = -Math.cos(rot);
    const chairFwdZ = Math.sin(rot);
    const targetYaw = Math.atan2(-chairFwdX, -chairFwdZ);
    chair.setSwivel?.(0);

    // Check if chair is right at desk -> face monitor gently
    const desk = getItemById('desk');
    let lookPitch = -0.06;
    if (desk) {
      const anchor = desk.getDeskSitAnchor();
      if (Math.hypot(chair.group.position.x - anchor.chairPos.x, chair.group.position.z - anchor.chairPos.z) < 62) {
        lookPitch = -0.08;
      }
    }

    setPosture('SEATED_CHAIR');
    startSequence([
      {
        dur: 0.36,
        x: chair.group.position.x,
        z: chair.group.position.z,
        eyeY: EYE_SEAT_CM,
        yaw: targetYaw,
        pitch: lookPitch,
        roll: 0
      }
    ]);
  }

  function standUpFromChair() {
    if (!activeChair) {
      setPosture('STANDING');
      return;
    }
    const chair = activeChair;
    audio?.playChairSit(false);
    audio?.updateChairRollSound(0);
    chairCompressionGoal = 0;
    chairVelX = 0;
    chairVelZ = 0;

    // Pick a clear walkable spot beside or slightly behind/left/right of chair
    const cx = chair.group.position.x;
    const cz = chair.group.position.z;
    const candidates = [
      { x: cx + Math.sin(yaw) * 44, z: cz + Math.cos(yaw) * 44 }, // step backward
      { x: cx + Math.cos(yaw) * 46, z: cz - Math.sin(yaw) * 46 }, // step right
      { x: cx - Math.cos(yaw) * 46, z: cz + Math.sin(yaw) * 46 }, // step left
      { x: cx - Math.sin(yaw) * 46, z: cz - Math.cos(yaw) * 46 }  // step forward
    ];
    let bestSpot = resolveCollisions(candidates[0].x, candidates[0].z, PLAYER_RADIUS_CM, { ignoreChair: false });
    let bestDist = Math.hypot(bestSpot.x - cx, bestSpot.z - cz);
    for (let i = 1; i < candidates.length; i++) {
      const res = resolveCollisions(candidates[i].x, candidates[i].z, PLAYER_RADIUS_CM, { ignoreChair: false });
      const d = Math.hypot(res.x - cx, res.z - cz);
      if (d > bestDist) {
        bestDist = d;
        bestSpot = res;
      }
    }

    setPosture('STANDING');
    startSequence([
      {
        dur: 0.34,
        x: bestSpot.x,
        z: bestSpot.z,
        eyeY: EYE_STAND_CM,
        yaw,
        pitch: 0,
        roll: 0
      }
    ], () => {
      activeChair = null;
    });
  }

  function startDraggingChair(chair) {
    if (!chair) return;
    activeChair = chair;
    chair.setSwivel?.(0);
    setPosture('DRAGGING_CHAIR');
    audio?.playChairSit(false);
    emitPrompt(true);
  }

  function stopDraggingChair() {
    audio?.updateChairRollSound(0);
    activeChair = null;
    setPosture('STANDING');
    emitPrompt(true);
  }

  function enterPianoMode(piano) {
    if (!piano) return;
    const anchor = piano.getPianoPlayAnchor();
    const chair = getItemById('chair');
    const wasSeated = posture === 'SEATED_CHAIR' && activeChair;

    // If seated in chair (rolled it near piano!) OR chair is already parked right by piano -> sit & play!
    const chairDistToPiano = chair
      ? Math.hypot(chair.group.position.x - anchor.chairPos.x, chair.group.position.z - anchor.chairPos.z)
      : Infinity;

    const useChair = wasSeated || (chair && chairDistToPiano < 95);
    pianoReturnPosture = useChair ? 'SEATED_CHAIR' : 'STANDING';

    let camX = anchor.standPos.x;
    let camZ = anchor.standPos.z;
    let camY = 136;

    if (useChair && chair) {
      activeChair = chair;
      const safeChair = resolveCollisions(anchor.chairPos.x, anchor.chairPos.z, CHAIR_RADIUS_CM, { ignoreChair: true, chairOnlyRoom: true });
      chair.group.position.set(safeChair.x, 0, safeChair.z);
      chair.group.rotation.y = anchor.chairRotY;
      chair.setSwivel?.(0);
      chairCompressionGoal = 1.8;
      onChairMoved?.(chair);
      camX = safeChair.x;
      camZ = safeChair.z;
      camY = EYE_SEAT_CM + 2;
      audio?.playChairSit(true);
    } else {
      const safeStand = resolveCollisions(anchor.standPos.x, anchor.standPos.z, PLAYER_RADIUS_CM);
      camX = safeStand.x;
      camZ = safeStand.z;
    }

    const lookAngles = computeYawPitch([camX, camY, camZ], [anchor.keysCenter.x, anchor.keysCenter.y, anchor.keysCenter.z]);
    pianoBaseYaw = lookAngles.yaw;
    crouchToggled = false;

    setPosture('PLAYING_PIANO');
    startSequence([
      {
        dur: 0.38,
        x: camX,
        z: camZ,
        eyeY: camY,
        yaw: lookAngles.yaw,
        pitch: Math.max(-0.88, Math.min(-0.34, lookAngles.pitch)),
        roll: 0
      }
    ]);
    emitPrompt(true);
  }

  function exitPianoMode() {
    if (posture !== 'PLAYING_PIANO') return;
    interactables?.releaseAllPianoKeys();
    pianoHeldCodes.clear();
    if (pianoReturnPosture === 'SEATED_CHAIR' && activeChair) {
      setPosture('SEATED_CHAIR');
      startSequence([
        {
          dur: 0.28,
          x: activeChair.group.position.x,
          z: activeChair.group.position.z,
          eyeY: EYE_SEAT_CM,
          yaw,
          pitch: -0.05,
          roll: 0
        }
      ]);
    } else {
      setPosture('STANDING');
      startSequence([
        {
          dur: 0.28,
          x: pos.x,
          z: pos.z,
          eyeY: EYE_STAND_CM,
          yaw,
          pitch: 0,
          roll: 0
        }
      ]);
    }
    emitPrompt(true);
  }

  function lieOnBed(bed) {
    if (!bed) return;
    bedAnchor = bed.getBedAnchors();
    bedFlat = false;
    audio?.playBedRustle();
    bed.setDuvetTuck?.(1);

    // Look smoothly toward TV if present, else toward foot of bed
    const tv = getItemById('tv');
    const lookPt = tv
      ? [tv.group.position.x, tv.group.position.y + 18, tv.group.position.z]
      : [bedAnchor.footPos.x, 128, bedAnchor.footPos.z];
    const finalAngles = computeYawPitch([bedAnchor.pillowPos.x, bedAnchor.proppedEyeY, bedAnchor.pillowPos.z], lookPt);

    setPosture('LYING_BED');
    // 2-beat realistic POV choreography: sit on edge -> swing legs up & recline onto pillow
    startSequence([
      {
        dur: 0.38,
        x: bedAnchor.edgeSitPos.x,
        z: bedAnchor.edgeSitPos.z,
        eyeY: bedAnchor.sitEyeY,
        yaw: bedAnchor.edgeYaw,
        pitch: -0.10,
        roll: 0.04
      },
      {
        dur: 0.56,
        x: bedAnchor.pillowPos.x,
        z: bedAnchor.pillowPos.z,
        eyeY: bedAnchor.proppedEyeY,
        yaw: finalAngles.yaw,
        pitch: finalAngles.pitch,
        roll: 0.0
      }
    ]);
    emitPrompt(true);
  }

  function toggleBedFlat() {
    if (posture !== 'LYING_BED' || !bedAnchor) return;
    bedFlat = !bedFlat;
    audio?.playBedRustle();
    startSequence([
      {
        dur: 0.42,
        x: bedAnchor.pillowPos.x,
        z: bedAnchor.pillowPos.z,
        eyeY: bedFlat ? bedAnchor.flatEyeY : bedAnchor.proppedEyeY,
        yaw,
        pitch: bedFlat ? Math.max(0.32, pitch) : Math.min(0.25, pitch),
        roll: 0
      }
    ]);
  }

  function getUpFromBed() {
    if (posture !== 'LYING_BED') return;
    const bed = getItemById('bed');
    const a = bedAnchor || bed?.getBedAnchors();
    bed?.setDuvetTuck?.(0);
    audio?.playBedRustle();

    if (!a) {
      setPosture('STANDING');
      eyeHeight = EYE_STAND_CM;
      return;
    }
    const safeStand = resolveCollisions(a.standPos.x, a.standPos.z, PLAYER_RADIUS_CM);
    setPosture('STANDING');
    startSequence([
      {
        dur: 0.34,
        x: a.edgeSitPos.x,
        z: a.edgeSitPos.z,
        eyeY: a.sitEyeY,
        yaw: a.edgeYaw,
        pitch: -0.12,
        roll: -0.04
      },
      {
        dur: 0.36,
        x: safeStand.x,
        z: safeStand.z,
        eyeY: EYE_STAND_CM,
        yaw: a.edgeYaw,
        pitch: 0,
        roll: 0
      }
    ], () => {
      bedAnchor = null;
    });
    emitPrompt(true);
  }

  function sitInRocker() {
    audio?.playChairSit(true);
    rockerPhase = 0;
    const look = computeYawPitch(
      [ROCKER_SPAWN.seatPos.x, ROCKER_SPAWN.eyeY, ROCKER_SPAWN.seatPos.z],
      [ROCKER_SPAWN.lookAt.x, ROCKER_SPAWN.lookAt.y, ROCKER_SPAWN.lookAt.z]
    );
    setPosture('SEATED_ROCKER');
    startSequence([
      {
        dur: 0.44,
        x: ROCKER_SPAWN.seatPos.x,
        z: ROCKER_SPAWN.seatPos.z,
        eyeY: ROCKER_SPAWN.eyeY,
        yaw: look.yaw,
        pitch: look.pitch,
        roll: 0
      }
    ]);
    emitPrompt(true);
  }

  function standUpFromRocker() {
    if (posture !== 'SEATED_ROCKER') return;
    audio?.playChairSit(false);
    // Leave the classic wooden rocking chair gently rocking behind you!
    interactables?.kickRocker?.(0.088, rockerPhase);
    const safeStand = resolveCollisions(ROCKER_SPAWN.standPos.x, ROCKER_SPAWN.standPos.z, PLAYER_RADIUS_CM, { ignoreRocker: true });
    setPosture('STANDING');
    startSequence([
      {
        dur: 0.42,
        x: safeStand.x,
        z: safeStand.z,
        eyeY: EYE_STAND_CM,
        yaw,
        pitch: Math.max(-0.22, Math.min(0.22, pitch)),
        roll: 0
      }
    ]);
    emitPrompt(true);
  }

  function handleActionResult(res) {
    if (!res || !res.postureCommand) return;
    if (res.postureCommand === 'SIT_CHAIR') sitOnChair(res.item);
    else if (res.postureCommand === 'DRAG_CHAIR') startDraggingChair(res.item);
    else if (res.postureCommand === 'DROP_CHAIR') stopDraggingChair();
    else if (res.postureCommand === 'ENTER_PIANO') enterPianoMode(res.item);
    else if (res.postureCommand === 'LIE_BED') lieOnBed(res.item);
    else if (res.postureCommand === 'SIT_ROCKER') sitInRocker();
  }

  function triggerPrimaryInteract(customTarget = null, { secondary = false } = {}) {
    if (!active) return false;
    audio?.unlock();

    if (posture === 'SEATED_ROCKER') {
      standUpFromRocker();
      return true;
    }

    if (posture === 'DRAGGING_CHAIR') {
      stopDraggingChair();
      return true;
    }

    const target = customTarget || interactables?.inspectCenter(getState()) || currentTarget;

    if (target) {
      const res = interactables?.trigger(target, { secondary });
      handleActionResult(res);
      return true;
    }

    // No target aimed: context-natural stand-up shortcuts
    if (posture === 'SEATED_CHAIR') {
      standUpFromChair();
      return true;
    }
    if (posture === 'LYING_BED') {
      getUpFromBed();
      return true;
    }
    return false;
  }

  function interactAtScreenPoint(clientX, clientY) {
    if (!active || !domElement) return false;
    audio?.unlock();
    const hit = interactables?.inspectScreenPoint(clientX, clientY, domElement, getState());
    if (hit) {
      const res = interactables?.trigger(hit, { secondary: false });
      handleActionResult(res);
      return true;
    }
    return triggerPrimaryInteract(null, { secondary: false });
  }

  // ---------------------------------------------------------------------------
  // DESKTOP POINTER LOCK + KEYBOARD EVENTS
  // ---------------------------------------------------------------------------
  function isEditableElement(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function requestPointerLockSafe() {
    if (!domElement || !active) return;
    if (document.pointerLockElement === domElement) return;
    try {
      const p = domElement.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }

  function onPointerLockChangeNative() {
    pointerLocked = document.pointerLockElement === domElement;
    if (!pointerLocked) {
      keys.clear();
      shiftHeld = false;
      if (posture === 'CROUCHING' && !crouchToggled) setPosture('STANDING');
    }
    onPointerLockChange?.(pointerLocked, active, posture);
  }

  function onMouseMove(e) {
    if (!active || !pointerLocked) return;
    const mx = Math.max(-90, Math.min(90, e.movementX || 0));
    const my = Math.max(-90, Math.min(90, e.movementY || 0));
    if (mx === 0 && my === 0) return;
    applyLookAngles(-mx * MOUSE_SENS_LOCK, -my * MOUSE_SENS_LOCK);
  }

  function applyLookAngles(dYaw, dPitch) {
    if (sequence) return;
    yaw += dYaw;
    pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, pitch + dPitch));

    // Clamp head rotation gently when lying on bed so you don't twist 360° through the headboard
    if (posture === 'LYING_BED' && bedAnchor) {
      const rel = wrapAngleDelta(yaw - bedAnchor.baseYaw);
      const clampedRel = Math.max(-2.1, Math.min(2.1, rel));
      yaw = bedAnchor.baseYaw + clampedRel;
      pitch = Math.max(-0.42, Math.min(1.38, pitch));
    } else if (posture === 'PLAYING_PIANO') {
      const rel = wrapAngleDelta(yaw - pianoBaseYaw);
      yaw = pianoBaseYaw + Math.max(-0.55, Math.min(0.55, rel));
      pitch = Math.max(-1.02, Math.min(-0.18, pitch));
    }
    dirtyCamera = true;
  }

  function onKeyDown(e) {
    if (!active) return;
    if (isEditableElement(document.activeElement)) return;

    const code = e.code || '';
    const key = (e.key || '').toLowerCase();

    // Dedicated exit from Play Mode (Tab) — never conflicts with browser's Esc pointer-lock unlock
    if (code === 'Tab') {
      e.preventDefault();
      if (posture === 'PLAYING_PIANO') {
        exitPianoMode();
      } else {
        exit();
      }
      return;
    }

    if (code === 'Escape' || code === 'Backspace') {
      if (posture === 'PLAYING_PIANO') {
        e.preventDefault();
        exitPianoMode();
      }
      return;
    }

    // --- PIANO PLAYING KEYBOARD INPUT ---
    if (posture === 'PLAYING_PIANO') {
      if (code === 'Space') {
        e.preventDefault();
        interactables?.setPianoSustain(true);
        return;
      }
      if (code === 'KeyZ') {
        e.preventDefault();
        interactables?.setPianoOctave((interactables.getPianoOctave() || 4) - 1);
        return;
      }
      if (code === 'KeyX') {
        e.preventDefault();
        interactables?.setPianoOctave((interactables.getPianoOctave() || 4) + 1);
        return;
      }
      if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
        e.preventDefault();
        interactables?.setPianoVoice(Number(code.slice(5)) - 1);
        return;
      }
      if (code in PIANO_KEY_MAP && !e.repeat) {
        e.preventDefault();
        audio?.unlock();
        const oct = interactables?.getPianoOctave() || 4;
        const midi = (oct + 1) * 12 + PIANO_KEY_MAP[code];
        pianoHeldCodes.set(code, midi);
        interactables?.playPianoNote(midi, true, 0.88);
        return;
      }
      return;
    }

    // Shift: hold to brisk-walk / jog while standing (or toggle flat recline in bed!)
    if (code === 'ShiftLeft' || code === 'ShiftRight' || key === 'shift') {
      e.preventDefault();
      shiftHeld = true;
      if (posture === 'LYING_BED' && !e.repeat) {
        toggleBedFlat();
      }
      return;
    }

    // Movement keys
    if (
      code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight'
    ) {
      e.preventDefault();
      if (posture === 'SEATED_ROCKER' && !sequence) {
        standUpFromRocker();
        return;
      }
      if (posture === 'LYING_BED' && (code === 'KeyW' || e.key === 'ArrowUp') && !sequence) {
        getUpFromBed();
        return;
      }
      keys.add(code || key);
      return;
    }

    // C / Ctrl: toggle crouch or bed flat-recline
    if ((code === 'KeyC' || code === 'ControlLeft') && !e.repeat) {
      e.preventDefault();
      if (posture === 'STANDING') {
        crouchToggled = true;
        setPosture('CROUCHING');
      } else if (posture === 'CROUCHING') {
        crouchToggled = false;
        setPosture('STANDING');
      } else if (posture === 'LYING_BED') {
        toggleBedFlat();
      }
      return;
    }

    // Space: stand up from rocker, chair, bed or crouch
    if (code === 'Space' && !e.repeat) {
      e.preventDefault();
      if (posture === 'SEATED_ROCKER') standUpFromRocker();
      else if (posture === 'SEATED_CHAIR') standUpFromChair();
      else if (posture === 'LYING_BED') getUpFromBed();
      else if (posture === 'CROUCHING') {
        crouchToggled = false;
        setPosture('STANDING');
      }
      return;
    }

    // E: Primary interact
    if (code === 'KeyE' && !e.repeat) {
      e.preventDefault();
      triggerPrimaryInteract(null, { secondary: false });
      return;
    }

    // G: Grab / Roll / Release Chair
    if (code === 'KeyG' && !e.repeat) {
      e.preventDefault();
      if (posture === 'DRAGGING_CHAIR') {
        stopDraggingChair();
      } else if (currentTarget?.kind === 'chair' || currentTarget?.kind === 'house_rocker') {
        triggerPrimaryInteract(currentTarget, { secondary: true });
      }
      return;
    }

    // Typing sound Easter egg when seated right at the PC desk!
    if (posture === 'SEATED_CHAIR' && !e.repeat && code.startsWith('Key')) {
      const desk = getItemById('desk');
      if (desk && activeChair) {
        const anchor = desk.getDeskSitAnchor();
        if (Math.hypot(activeChair.group.position.x - anchor.chairPos.x, activeChair.group.position.z - anchor.chairPos.z) < 72) {
          audio?.playKeyClick();
        }
      }
    }
  }

  function onKeyUp(e) {
    const code = e.code || '';
    const key = (e.key || '').toLowerCase();
    if (code === 'ShiftLeft' || code === 'ShiftRight' || key === 'shift' || !e.shiftKey) {
      shiftHeld = !!e.shiftKey;
    }
    keys.delete(code);
    keys.delete(key);

    if (posture === 'PLAYING_PIANO') {
      if (code === 'Space') {
        interactables?.setPianoSustain(false);
      }
      if (pianoHeldCodes.has(code)) {
        const midi = pianoHeldCodes.get(code);
        pianoHeldCodes.delete(code);
        interactables?.playPianoNote(midi, false);
      }
    }
  }

  function onWindowBlur() {
    keys.clear();
    shiftHeld = false;
    stickX = 0;
    stickZ = 0;
    dragPointerId = null;
    if (posture === 'PLAYING_PIANO') {
      interactables?.releaseAllPianoKeys();
      pianoHeldCodes.clear();
    }
    audio?.updateChairRollSound(0);
  }

  function onPointerDown(e) {
    if (!active) return;
    e.stopImmediatePropagation();
    audio?.unlock();

    // Right click: secondary action (exit piano without losing pointer lock, move chair, or push rocker)
    if (e.button === 2) {
      e.preventDefault();
      if (posture === 'PLAYING_PIANO') {
        exitPianoMode();
      } else if (posture === 'DRAGGING_CHAIR') {
        stopDraggingChair();
      } else if (currentTarget?.kind === 'chair' || currentTarget?.kind === 'house_rocker') {
        triggerPrimaryInteract(currentTarget, { secondary: true });
      }
      return;
    }

    if (e.button !== 0) return;

    // In Piano Mode on desktop: left-click exits piano smoothly WITHOUT losing pointer lock!
    if (posture === 'PLAYING_PIANO') {
      if (e.pointerType !== 'touch') {
        exitPianoMode();
      }
      return;
    }

    // If Pointer Lock is active -> click interacts (or stands up from rocking chair immediately!)
    if (pointerLocked) {
      triggerPrimaryInteract(null, { secondary: false });
      return;
    }

    // Not pointer-locked yet: track for either drag-look fallback or click-to-lock/stand
    if (dragPointerId !== null) return;
    dragPointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    downPointerX = e.clientX;
    downPointerY = e.clientY;
    downTimeMs = performance.now();
    try { domElement.setPointerCapture(e.pointerId); } catch (_) {}
  }

  function onPointerMove(e) {
    if (!active) return;
    e.stopImmediatePropagation();
    if (pointerLocked) return;
    if (e.pointerId !== dragPointerId) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    if (dx === 0 && dy === 0) return;
    applyLookAngles(-dx * DRAG_SENS_X, -dy * DRAG_SENS_Y);
  }

  function onPointerUp(e) {
    if (!active) return;
    e.stopImmediatePropagation();
    if (e.pointerId === dragPointerId) {
      const elapsed = performance.now() - downTimeMs;
      const moved = Math.hypot(e.clientX - downPointerX, e.clientY - downPointerY);
      dragPointerId = null;
      try { domElement.releasePointerCapture(e.pointerId); } catch (_) {}

      if (elapsed < 240 && moved < 8) {
        if (posture === 'SEATED_ROCKER') {
          standUpFromRocker();
        }
        if (e.pointerType !== 'touch') {
          requestPointerLockSafe();
        }
      }
    }
  }

  function onContextMenu(e) {
    if (!active) return;
    e.preventDefault();
  }

  function onWheel(e) {
    if (!active) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('pointerlockchange', onPointerLockChangeNative);
  document.addEventListener('mousemove', onMouseMove);
  if (domElement) {
    domElement.addEventListener('pointerdown', onPointerDown, { capture: true });
    domElement.addEventListener('pointermove', onPointerMove, { capture: true });
    domElement.addEventListener('pointerup', onPointerUp, { capture: true });
    domElement.addEventListener('pointercancel', onPointerUp, { capture: true });
    domElement.addEventListener('contextmenu', onContextMenu, { capture: true });
    domElement.addEventListener('wheel', onWheel, { capture: true, passive: false });
  }

  // ---------------------------------------------------------------------------
  // LIFECYCLE (enter / exit / update)
  // ---------------------------------------------------------------------------
  function enter({ spawnInRocker = true, spawnOutside = true, requestLock = false } = {}) {
    active = true;
    keys.clear();
    pianoHeldCodes.clear();
    shiftHeld = false;
    crouchToggled = false;
    stickX = 0;
    stickZ = 0;
    velX = 0;
    velZ = 0;
    chairVelX = 0;
    chairVelZ = 0;
    dragPointerId = null;
    sequence = null;
    activeChair = null;
    bedAnchor = null;
    roll = 0;
    rockerPhase = 0;
    baseFov = camera ? (camera.fov || 58) : 58;
    fovKick = 0;
    posture = 'STANDING';
    eyeHeight = EYE_STAND_CM;

    if (spawnInRocker && spawnOutside) {
      // Spawn seated in the classic coastal rocking chair (mecedora costeña) in the orange-tinted Sala!
      posture = 'SEATED_ROCKER';
      eyeHeight = ROCKER_SPAWN.eyeY;
      pos.set(ROCKER_SPAWN.seatPos.x, eyeHeight, ROCKER_SPAWN.seatPos.z);
      const look = computeYawPitch(
        [pos.x, eyeHeight, pos.z],
        [ROCKER_SPAWN.lookAt.x, ROCKER_SPAWN.lookAt.y, ROCKER_SPAWN.lookAt.z]
      );
      yaw = look.yaw;
      pitch = look.pitch;
    } else if (spawnOutside) {
      pos.set(HALLWAY_GEOM.spawnPos.x, EYE_STAND_CM, HALLWAY_GEOM.spawnPos.z);
      const look = computeYawPitch(
        [pos.x, EYE_STAND_CM, pos.z],
        [HALLWAY_GEOM.spawnLookAt.x, HALLWAY_GEOM.spawnLookAt.y, HALLWAY_GEOM.spawnLookAt.z]
      );
      yaw = look.yaw;
      pitch = look.pitch;
    } else {
      const safe = resolveCollisions(175, 290, PLAYER_RADIUS_CM);
      pos.set(safe.x, EYE_STAND_CM, safe.z);
      const look = computeYawPitch([pos.x, EYE_STAND_CM, pos.z], [95, 118, 120]);
      yaw = look.yaw;
      pitch = look.pitch;
    }

    applyCameraPose(0, 0);
    currentTarget = interactables?.inspectCenter(getState()) || null;
    emitPrompt(true);
    onPostureChange?.(posture, getState());
    onPointerLockChange?.(pointerLocked, active, posture);
    if (requestLock) requestPointerLockSafe();
    return true;
  }

  function exit() {
    if (!active) return false;
    if (posture === 'PLAYING_PIANO') interactables?.releaseAllPianoKeys();
    if (posture === 'LYING_BED') {
      const bed = getItemById('bed');
      bed?.setDuvetTuck?.(0);
    }
    if (activeChair) {
      activeChair.setSeatCompression?.(0);
      activeChair.setSwivel?.(0);
    }
    if (camera && Math.abs(fovKick) > 0.01) {
      camera.fov = baseFov;
      camera.updateProjectionMatrix();
    }
    fovKick = 0;
    active = false;
    sequence = null;
    keys.clear();
    pianoHeldCodes.clear();
    shiftHeld = false;
    crouchToggled = false;
    stickX = 0;
    stickZ = 0;
    velX = 0;
    velZ = 0;
    dragPointerId = null;
    activeChair = null;
    bedAnchor = null;
    currentTarget = null;
    audio?.silenceLoops();

    if (document.pointerLockElement === domElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    pointerLocked = false;
    onPointerLockChange?.(false, false, 'STANDING');
    onExit?.();
    return true;
  }

  function setVirtualStick(vx = 0, vz = 0) {
    const cx = Math.max(-1, Math.min(1, Number(vx) || 0));
    const cz = Math.max(-1, Math.min(1, Number(vz) || 0));
    stickX = Math.abs(cx) < 0.04 ? 0 : cx;
    stickZ = Math.abs(cz) < 0.04 ? 0 : cz;
  }

  function applyTouchLook(dx, dy) {
    if (!active || posture === 'PLAYING_PIANO') return;
    applyLookAngles(-dx * TOUCH_LOOK_SENS, -dy * TOUCH_LOOK_SENS);
  }

  function getState() {
    return {
      active,
      pointerLocked,
      posture,
      zone: detectHouseZone(pos.x, pos.z),
      pos: pos.clone(),
      yaw,
      pitch,
      eyeHeight,
      speed: Math.hypot(velX, velZ),
      velX,
      velZ,
      headBobPhase,
      rockAng: posture === 'SEATED_ROCKER' ? currentRockAng : 0,
      chairYaw: activeChair ? activeChair.group.rotation.y + Math.PI / 2 : null,
      chairSpeed: Math.hypot(chairVelX, chairVelZ),
      target: currentTarget
    };
  }

  function update(dt = 0.016) {
    if (!active) return false;
    const cdt = Math.min(0.08, Math.max(0.001, dt));
    elapsedTime += cdt;
    let moved = false;

    // 0. Pneumatic chair compression spring
    if (activeChair && Math.abs(chairCompressionGoal - chairCompression) > 0.01) {
      chairCompression += (chairCompressionGoal - chairCompression) * (1 - Math.exp(-12 * cdt));
      activeChair.setSeatCompression?.(chairCompression);
      moved = true;
    }

    // 1. Choreographed posture transition sequence
    if (sequence) {
      const step = sequence.steps[sequence.stepIdx];
      sequence.t += cdt / Math.max(0.05, step.dur);
      const u = easeInOutCubic(Math.min(1, sequence.t));
      pos.x = THREE.MathUtils.lerp(sequence.fromPos.x, step.x, u);
      pos.z = THREE.MathUtils.lerp(sequence.fromPos.z, step.z, u);
      eyeHeight = THREE.MathUtils.lerp(sequence.fromPos.y, step.eyeY, u);
      yaw = sequence.fromYaw + wrapAngleDelta(step.yaw - sequence.fromYaw) * u;
      pitch = THREE.MathUtils.lerp(sequence.fromPitch, step.pitch, u);
      roll = THREE.MathUtils.lerp(sequence.fromRoll, step.roll || 0, u);
      moved = true;

      if (sequence.t >= 1) {
        pos.x = step.x;
        pos.z = step.z;
        eyeHeight = step.eyeY;
        yaw = step.yaw;
        pitch = step.pitch;
        roll = step.roll || 0;
        sequence.stepIdx++;
        if (sequence.stepIdx >= sequence.steps.length) {
          const doneCb = sequence.onComplete;
          sequence = null;
          doneCb?.();
        } else {
          sequence.t = 0;
          sequence.fromPos.set(pos.x, eyeHeight, pos.z);
          sequence.fromYaw = yaw;
          sequence.fromPitch = pitch;
          sequence.fromRoll = roll;
        }
      }

      applyCameraPose(0, 0);
      inspectAccum += cdt;
      if (inspectAccum > 0.06) {
        inspectAccum = 0;
        currentTarget = interactables?.inspectCenter(getState()) || null;
        emitPrompt(false);
      }
      onUpdate?.(getState());
      return true;
    }

    // Gather directional input (WASD + Arrows + Mobile Analog Stick)
    let inputForward = stickZ;
    let inputRight = stickX;
    if (posture !== 'PLAYING_PIANO') {
      if (keys.has('KeyW') || keys.has('ArrowUp')) inputForward += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inputForward -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inputRight += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inputRight -= 1;
    }
    const inputMag = Math.hypot(inputForward, inputRight);
    const norm = inputMag > 1 ? 1 / inputMag : 1;
    const fwdIn = inputForward * norm;
    const rightIn = inputRight * norm;

    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    let bobY = 0;
    let bobSide = 0;

    // 2. Smooth eye height interpolation (standing <-> crouching)
    if (posture === 'STANDING' || posture === 'CROUCHING' || posture === 'DRAGGING_CHAIR') {
      const goalEye = posture === 'CROUCHING' ? EYE_CROUCH_CM : EYE_STAND_CM;
      if (Math.abs(goalEye - eyeHeight) > 0.12) {
        eyeHeight += (goalEye - eyeHeight) * (1 - Math.exp(-10.5 * cdt));
        moved = true;
      } else {
        eyeHeight = goalEye;
      }

      // Natural indoor locomotion with Shift brisk-walk, smooth wall-sliding & crisp small-room stopping
      const isBrisk = posture === 'STANDING' && shiftHeld && inputMag > 0.08;
      const maxSpeed = posture === 'CROUCHING'
        ? CROUCH_SPEED_CM_S
        : (posture === 'DRAGGING_CHAIR' ? DRAG_CHAIR_SPEED_CM_S : (isBrisk ? RUN_SPEED_CM_S : WALK_SPEED_CM_S));
      const targetVx = (fwdX * fwdIn + rightX * rightIn) * maxSpeed;
      const targetVz = (fwdZ * fwdIn + rightZ * rightIn) * maxSpeed;
      const accel = inputMag > 0.02 ? 12.5 : 17.5;
      const alpha = 1 - Math.exp(-accel * cdt);
      velX += (targetVx - velX) * alpha;
      velZ += (targetVz - velZ) * alpha;

      const curSpeed = Math.hypot(velX, velZ);
      if (curSpeed > 0.5) {
        const expectedStep = curSpeed * cdt;
        const colOpts = { ignoreChair: posture === 'DRAGGING_CHAIR' };
        let resolved = resolveCollisions(pos.x + velX * cdt, pos.z + velZ * cdt, PLAYER_RADIUS_CM, colOpts);
        let actualStep = Math.hypot(resolved.x - pos.x, resolved.z - pos.z);

        // Smooth wall-sliding: if diagonal step got snagged on a corner/doorframe, test axis-separated slide!
        if (actualStep < expectedStep * 0.45 && Math.abs(velX) > 2 && Math.abs(velZ) > 2) {
          const tryX = resolveCollisions(pos.x + velX * cdt, pos.z, PLAYER_RADIUS_CM, colOpts);
          const tryZ = resolveCollisions(pos.x, pos.z + velZ * cdt, PLAYER_RADIUS_CM, colOpts);
          const stepX = Math.hypot(tryX.x - pos.x, tryX.z - pos.z);
          const stepZ = Math.hypot(tryZ.x - pos.x, tryZ.z - pos.z);
          if (stepX > actualStep && stepX >= stepZ) {
            resolved = tryX;
            actualStep = stepX;
          } else if (stepZ > actualStep) {
            resolved = tryZ;
            actualStep = stepZ;
          }
        }

        pos.x = resolved.x;
        pos.z = resolved.z;
        if (actualStep > 0.01) {
          moved = true;
          const strideRate = posture === 'CROUCHING' ? 0.092 : (isBrisk ? 0.104 : 0.112);
          headBobPhase += actualStep * strideRate;
          bobY = Math.sin(headBobPhase * 2) * (posture === 'CROUCHING' ? 0.52 : (isBrisk ? 1.32 : 0.98));
          bobSide = Math.cos(headBobPhase) * (isBrisk ? 0.44 : 0.34);

          const footCycle = Math.floor((headBobPhase + Math.PI * 0.25) / Math.PI);
          if (footCycle !== lastFootstepCycle) {
            lastFootstepCycle = footCycle;
            audio?.playFootstep(detectFloorSurface(pos.x, pos.z));
          }
        }
      } else {
        velX = 0;
        velZ = 0;
      }

      // Subtle dynamic FOV boost (+2.4 deg) during brisk-walk, returning smoothly to baseFov
      const goalFovKick = (isBrisk && curSpeed > 85) ? 2.4 : 0.0;
      if (Math.abs(goalFovKick - fovKick) > 0.02) {
        fovKick += (goalFovKick - fovKick) * (1 - Math.exp(-7.5 * cdt));
        if (Math.abs(goalFovKick - fovKick) <= 0.02) fovKick = goalFovKick;
        if (camera) {
          camera.fov = baseFov + fovKick;
          camera.updateProjectionMatrix();
        }
        moved = true;
      }

      // Dragging / Rolling the chair ahead of you while walking!
      if (posture === 'DRAGGING_CHAIR' && activeChair) {
        const goalCx = pos.x + fwdX * 64;
        const goalCz = pos.z + fwdZ * 64;
        const prevCx = activeChair.group.position.x;
        const prevCz = activeChair.group.position.z;
        const followA = 1 - Math.exp(-9.5 * cdt);
        const candX = prevCx + (goalCx - prevCx) * followA;
        const candZ = prevCz + (goalCz - prevCz) * followA;
        const safeChair = resolveCollisions(candX, candZ, CHAIR_RADIUS_CM, { ignoreChair: true, chairOnlyRoom: false });
        activeChair.group.position.set(safeChair.x, 0, safeChair.z);

        const cStep = Math.hypot(safeChair.x - prevCx, safeChair.z - prevCz);
        const cSpeed = cStep / cdt;
        if (cStep > 0.04) {
          const moveYaw = Math.atan2(-(safeChair.z - prevCz), safeChair.x - prevCx);
          activeChair.spinCasters?.(cStep, moveYaw);
          // Gently rotate chair to face where you're pushing it (or magnetically face piano/desk when close!)
          let targetChairRot = Math.atan2(fwdZ, -fwdX);
          const piano = getItemById('piano');
          const desk = getItemById('desk');
          if (piano) {
            const pA = piano.getPianoPlayAnchor();
            if (Math.hypot(safeChair.x - pA.chairPos.x, safeChair.z - pA.chairPos.z) < 62) {
              targetChairRot = pA.chairRotY;
            }
          }
          if (desk) {
            const dA = desk.getDeskSitAnchor();
            if (Math.hypot(safeChair.x - dA.chairPos.x, safeChair.z - dA.chairPos.z) < 62) {
              targetChairRot = dA.chairRotY;
            }
          }
          activeChair.group.rotation.y += wrapAngleDelta(targetChairRot - activeChair.group.rotation.y) * (1 - Math.exp(-7 * cdt));
          onChairMoved?.(activeChair);
          moved = true;
        }
        audio?.updateChairRollSound(cSpeed);
      } else {
        audio?.updateChairRollSound(0);
      }
    }

    // 3. Seated in Rolling Chair — SCOOT / ROLL AROUND THE ROOM WITH WASD / STICK!
    if (posture === 'SEATED_CHAIR' && activeChair) {
      const targetVx = (fwdX * fwdIn + rightX * rightIn) * CHAIR_SCOOT_SPEED_CM_S;
      const targetVz = (fwdZ * fwdIn + rightZ * rightIn) * CHAIR_SCOOT_SPEED_CM_S;
      const accel = inputMag > 0.02 ? 6.5 : 5.8; // Weighty caster rolling inertia!
      const alpha = 1 - Math.exp(-accel * cdt);
      chairVelX += (targetVx - chairVelX) * alpha;
      chairVelZ += (targetVz - chairVelZ) * alpha;

      const cSpeed = Math.hypot(chairVelX, chairVelZ);
      if (cSpeed > 0.8) {
        const prevCx = activeChair.group.position.x;
        const prevCz = activeChair.group.position.z;
        const safeChair = resolveCollisions(prevCx + chairVelX * cdt, prevCz + chairVelZ * cdt, CHAIR_RADIUS_CM, {
          ignoreChair: true,
          chairOnlyRoom: false
        });
        const step = Math.hypot(safeChair.x - prevCx, safeChair.z - prevCz);
        activeChair.group.position.set(safeChair.x, 0, safeChair.z);
        pos.x = safeChair.x;
        pos.z = safeChair.z;
        velX = chairVelX;
        velZ = chairVelZ;
        if (step > 0.02) {
          const moveYaw = Math.atan2(-(safeChair.z - prevCz), safeChair.x - prevCx);
          activeChair.spinCasters?.(step, moveYaw);
          onChairMoved?.(activeChair);
          moved = true;
        }
        audio?.updateChairRollSound(step / cdt);
      } else {
        chairVelX = 0;
        chairVelZ = 0;
        velX = 0;
        velZ = 0;
        audio?.updateChairRollSound(0);
      }

      // Smoothly swivel chair upper seat toward camera yaw (chair local forward = -X -> (-cos, +sin))
      const desiredChairRot = Math.atan2(fwdZ, -fwdX);
      const swivelDelta = wrapAngleDelta(desiredChairRot - activeChair.group.rotation.y);
      activeChair.group.rotation.y += swivelDelta * (1 - Math.exp(-5.5 * cdt));
      activeChair.setSwivel?.(swivelDelta * 0.35);
      eyeHeight = EYE_SEAT_CM - chairCompression * 0.8;
    }

    // 4. Lying on Bed — subtle realistic breathing sway!
    let extraPitch = 0;
    let extraDz = 0;
    if (posture === 'LYING_BED') {
      bobY = Math.sin(elapsedTime * 1.45) * 0.42;
      moved = true;
    }

    // 4B. Seated in Mecedora Costeña — gentle hypnotic rocking in locked rigid-body arc until click/WASD!
    if (posture === 'SEATED_ROCKER') {
      if (Math.abs(stickZ) > 0.25 || Math.abs(stickX) > 0.25) {
        currentRockAng = 0;
        standUpFromRocker();
      } else {
        rockerPhase += cdt * 1.95;
        const rockAng = Math.sin(rockerPhase) * 0.052;
        currentRockAng = rockAng;
        arch?.house?.setRockerAngle(rockAng);
        // Rigid-body rotation of eye offset (0, eyeHeight, +4) around floor contact pivot (0, 0, 0):
        // Positive rockAng tilts chair forward (-Z), pitching camera slightly down & shifting eye cleanly along arc!
        extraPitch = rockAng * 0.55;
        extraDz = Math.sin(rockAng) * eyeHeight * 0.42;
        bobY = (Math.cos(rockAng) - 1.0) * eyeHeight * 0.4;
        if (Math.abs(Math.cos(rockerPhase)) > 0.96) {
          audio?.playRockerMotion?.(0.28);
        }
        moved = true;
      }
    } else {
      currentRockAng = 0;
    }

    // 5. Camera look changes
    if (dirtyCamera) {
      moved = true;
      dirtyCamera = false;
    }

    if (moved) {
      applyCameraPose(bobY, bobSide, extraPitch, extraDz);
      onUpdate?.(getState());
    }

    // Periodic center-reticle proximity raycast (~12 Hz; clicks always run an immediate fresh raycast!)
    inspectAccum += cdt;
    if (inspectAccum >= 0.082) {
      inspectAccum = 0;
      currentTarget = interactables?.inspectCenter(getState()) || null;
      emitPrompt(false);
    }

    return moved;
  }

  function dispose() {
    exit();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    document.removeEventListener('pointerlockchange', onPointerLockChangeNative);
    document.removeEventListener('mousemove', onMouseMove);
    if (domElement) {
      domElement.removeEventListener('pointerdown', onPointerDown, { capture: true });
      domElement.removeEventListener('pointermove', onPointerMove, { capture: true });
      domElement.removeEventListener('pointerup', onPointerUp, { capture: true });
      domElement.removeEventListener('pointercancel', onPointerUp, { capture: true });
      domElement.removeEventListener('contextmenu', onContextMenu, { capture: true });
      domElement.removeEventListener('wheel', onWheel, { capture: true });
    }
  }

  return {
    enter,
    exit,
    isActive: () => active,
    isPointerLocked: () => pointerLocked,
    requestPointerLock: requestPointerLockSafe,
    setVirtualStick,
    applyTouchLook,
    triggerPrimaryInteract,
    interactAtScreenPoint,
    exitPianoMode,
    standUpFromChair,
    standUpFromRocker,
    sitInRocker,
    getUpFromBed,
    toggleCrouch: () => {
      if (posture === 'STANDING') {
        crouchToggled = true;
        setPosture('CROUCHING');
      } else if (posture === 'CROUCHING') {
        crouchToggled = false;
        setPosture('STANDING');
      } else if (posture === 'LYING_BED') {
        toggleBedFlat();
      }
    },
    setPose: ({ x, z, lookAt, eyeY } = {}) => {
      if (typeof x === 'number') pos.x = x;
      if (typeof z === 'number') pos.z = z;
      if (typeof eyeY === 'number') eyeHeight = eyeY;
      if (Array.isArray(lookAt) && lookAt.length === 3) {
        const ang = computeYawPitch([pos.x, eyeHeight, pos.z], lookAt);
        yaw = ang.yaw;
        pitch = ang.pitch;
      }
      sequence = null;
      applyCameraPose(0, 0);
      currentTarget = interactables?.inspectCenter(getState()) || null;
      emitPrompt(true);
      onUpdate?.(getState());
    },
    getState,
    update,
    dispose
  };
}
