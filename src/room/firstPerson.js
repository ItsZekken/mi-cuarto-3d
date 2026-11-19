import * as THREE from 'three';
import {
  WALKABLE_POLY,
  pointInPolygon,
  closestPointOnSegment,
  closestPointInPolygon
} from './constants.js';

const WALL_PADDING_CM = 16.0;
const PITCH_MIN = -1.15;
const PITCH_MAX = 1.15;
const SPEED_NORMAL_CM_S = 110.0;
const SPEED_SLOW_CM_S = 45.0;
const LOOK_SENS_X = 0.0042;
const LOOK_SENS_Y = 0.0038;

export const FP_POSTURES = {
  entering: {
    id: 'entering',
    label: 'Entrando',
    eyeHeight: 165,
    pos: [184, 165, 314],
    lookAt: [96, 112, 110]
  },
  desk_seat: {
    id: 'desk_seat',
    label: 'En el Escritorio',
    eyeHeight: 118,
    pos: [72, 118, 116],
    lookAt: [6, 108, 112]
  },
  bed_tv: {
    id: 'bed_tv',
    label: 'En la Cama',
    eyeHeight: 86,
    pos: [166, 86, 36],
    lookAt: [56, 152, 336]
  },
  closet_view: {
    id: 'closet_view',
    label: 'Frente al Clóset',
    eyeHeight: 162,
    pos: [64, 162, 274],
    lookAt: [-28, 126, 274]
  }
};

function wrapAngleDelta(delta) {
  let d = delta % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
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

// Compute inward normals for WALKABLE_POLY edges once for robust corner push-out
const POLY_EDGES = WALKABLE_POLY.map((a, idx) => {
  const b = WALKABLE_POLY[(idx + 1) % WALKABLE_POLY.length];
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const len = Math.hypot(ex, ez) || 1;
  // Test midpoint + candidate normal to ensure it points inward
  const mx = (a.x + b.x) * 0.5;
  const mz = (a.z + b.z) * 0.5;
  let nx = -ez / len;
  let nz = ex / len;
  if (!pointInPolygon(mx + nx * 1.5, mz + nz * 1.5, WALKABLE_POLY)) {
    nx = -nx;
    nz = -nz;
  }
  return { a, b, nx, nz };
});

function clampWalkableWithPadding(x, z, pad = WALL_PADDING_CM) {
  let rx = x;
  let rz = z;

  if (!pointInPolygon(rx, rz, WALKABLE_POLY)) {
    const inside = closestPointInPolygon(rx, rz, WALKABLE_POLY);
    rx = inside.x;
    rz = inside.z;
  }

  for (let iter = 0; iter < 5; iter++) {
    let pushed = false;
    for (let i = 0; i < POLY_EDGES.length; i++) {
      const edge = POLY_EDGES[i];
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

  if (!pointInPolygon(rx, rz, WALKABLE_POLY)) {
    const fallback = closestPointInPolygon(rx, rz, WALKABLE_POLY);
    rx = fallback.x;
    rz = fallback.z;
  }

  return { x: rx, z: rz };
}

export function createFirstPersonController({ camera, domElement, onUpdate, onExit } = {}) {
  let active = false;
  let currentPosture = 'entering';

  const initPose = FP_POSTURES.entering;
  const initAngles = computeYawPitch(initPose.pos, initPose.lookAt);

  const pos = new THREE.Vector3(initPose.pos[0], initPose.pos[1], initPose.pos[2]);
  let yaw = initAngles.yaw;
  let pitch = initAngles.pitch;
  let eyeHeight = initPose.eyeHeight;

  // Smooth posture transition target (canceled immediately on manual input)
  let transition = null;

  // Input state
  const keys = new Set();
  let shiftHeld = false;
  let stickX = 0; // -1 left .. +1 right
  let stickZ = 0; // -1 backward .. +1 forward

  let dragPointerId = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dirtyCamera = false;

  const _lookTarget = new THREE.Vector3();

  function applyCameraPose() {
    if (!camera) return;
    pos.y = eyeHeight;
    camera.position.copy(pos);
    const cosP = Math.cos(pitch);
    const fx = -Math.sin(yaw) * cosP;
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * cosP;
    _lookTarget.set(pos.x + fx * 100, pos.y + fy * 100, pos.z + fz * 100);
    camera.lookAt(_lookTarget);
  }

  function isEditableElement(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function onKeyDown(e) {
    if (!active) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      exit();
      return;
    }
    if (isEditableElement(document.activeElement)) return;

    const code = e.code || '';
    const key = (e.key || '').toLowerCase();
    if (key === 'shift' || e.shiftKey) shiftHeld = true;

    if (
      key === 'w' || key === 'a' || key === 's' || key === 'd' ||
      code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight'
    ) {
      e.preventDefault();
      transition = null;
      keys.add(code || key);
    }
  }

  function onKeyUp(e) {
    const code = e.code || '';
    const key = (e.key || '').toLowerCase();
    if (key === 'shift' || !e.shiftKey) shiftHeld = !!e.shiftKey;
    keys.delete(code);
    keys.delete(key);
  }

  function onWindowBlur() {
    keys.clear();
    shiftHeld = false;
    stickX = 0;
    stickZ = 0;
    dragPointerId = null;
  }

  function onPointerDown(e) {
    if (!active) return;
    // Intercept canvas pointer drag so spherical orbit does not fight FP look-around
    e.stopImmediatePropagation();
    if (dragPointerId !== null) return;
    dragPointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    transition = null;
    try {
      domElement.setPointerCapture(e.pointerId);
    } catch (_) {
      // Ignore synthetic events without active pointer capture
    }
  }

  function onPointerMove(e) {
    if (!active) return;
    e.stopImmediatePropagation();
    if (e.pointerId !== dragPointerId) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    if (dx === 0 && dy === 0) return;

    yaw += dx * LOOK_SENS_X;
    pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, pitch + dy * LOOK_SENS_Y));
    dirtyCamera = true;
  }

  function onPointerUp(e) {
    if (!active) return;
    e.stopImmediatePropagation();
    if (e.pointerId === dragPointerId) {
      dragPointerId = null;
      try {
        domElement.releasePointerCapture(e.pointerId);
      } catch (_) {}
    }
  }

  function onWheel(e) {
    if (!active) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    transition = null;
    const step = e.deltaY > 0 ? -18 : 18;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const clamped = clampWalkableWithPadding(pos.x + fwdX * step, pos.z + fwdZ * step);
    if (Math.abs(clamped.x - pos.x) > 1e-3 || Math.abs(clamped.z - pos.z) > 1e-3) {
      pos.x = clamped.x;
      pos.z = clamped.z;
      dirtyCamera = true;
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  if (domElement) {
    domElement.addEventListener('pointerdown', onPointerDown, { capture: true });
    domElement.addEventListener('pointermove', onPointerMove, { capture: true });
    domElement.addEventListener('pointerup', onPointerUp, { capture: true });
    domElement.addEventListener('pointercancel', onPointerUp, { capture: true });
    domElement.addEventListener('wheel', onWheel, { capture: true, passive: false });
  }

  function applyPosture(name, { instant = false } = {}) {
    const preset = FP_POSTURES[name] || FP_POSTURES.entering;
    currentPosture = preset.id;
    const clamped = clampWalkableWithPadding(preset.pos[0], preset.pos[2]);
    const targetPos = new THREE.Vector3(clamped.x, preset.eyeHeight, clamped.z);
    const angles = computeYawPitch([clamped.x, preset.eyeHeight, clamped.z], preset.lookAt);

    if (instant || !active) {
      transition = null;
      pos.copy(targetPos);
      eyeHeight = preset.eyeHeight;
      yaw = angles.yaw;
      pitch = angles.pitch;
      dirtyCamera = true;
      if (active) {
        applyCameraPose();
        dirtyCamera = false;
        if (typeof onUpdate === 'function') onUpdate(getState());
      }
      return;
    }

    transition = {
      targetPos,
      targetEyeHeight: preset.eyeHeight,
      targetYaw: angles.yaw,
      targetPitch: angles.pitch
    };
  }

  function enter(posture = 'entering') {
    const wasActive = active;
    active = true;
    keys.clear();
    shiftHeld = false;
    stickX = 0;
    stickZ = 0;
    dragPointerId = null;
    applyPosture(posture, { instant: !wasActive });
    if (wasActive) {
      dirtyCamera = true;
    }
    return true;
  }

  function exit() {
    if (!active) return false;
    active = false;
    transition = null;
    keys.clear();
    shiftHeld = false;
    stickX = 0;
    stickZ = 0;
    dragPointerId = null;
    dirtyCamera = false;
    if (typeof onExit === 'function') onExit();
    return true;
  }

  function isActive() {
    return active;
  }

  function setVirtualStick(vx = 0, vz = 0) {
    const cx = Math.max(-1, Math.min(1, Number(vx) || 0));
    const cz = Math.max(-1, Math.min(1, Number(vz) || 0));
    stickX = Math.abs(cx) < 0.04 ? 0 : cx;
    stickZ = Math.abs(cz) < 0.04 ? 0 : cz;
    if (stickX !== 0 || stickZ !== 0) {
      transition = null;
    }
  }

  function getState() {
    return {
      active,
      posture: currentPosture,
      pos: pos.clone(),
      yaw,
      pitch,
      eyeHeight
    };
  }

  function update(dt = 0.016) {
    if (!active) return false;

    const clampedDt = Math.min(0.1, Math.max(0.001, dt));
    let moved = false;

    // 1. Smooth posture transition
    if (transition) {
      const alpha = 1 - Math.exp(-9.5 * clampedDt);
      pos.x += (transition.targetPos.x - pos.x) * alpha;
      pos.z += (transition.targetPos.z - pos.z) * alpha;
      eyeHeight += (transition.targetEyeHeight - eyeHeight) * alpha;
      const dYaw = wrapAngleDelta(transition.targetYaw - yaw);
      yaw += dYaw * alpha;
      pitch += (transition.targetPitch - pitch) * alpha;
      moved = true;

      if (
        Math.hypot(transition.targetPos.x - pos.x, transition.targetPos.z - pos.z) < 0.35 &&
        Math.abs(transition.targetEyeHeight - eyeHeight) < 0.35 &&
        Math.abs(dYaw) < 0.004 &&
        Math.abs(transition.targetPitch - pitch) < 0.004
      ) {
        pos.x = transition.targetPos.x;
        pos.z = transition.targetPos.z;
        eyeHeight = transition.targetEyeHeight;
        yaw = transition.targetYaw;
        pitch = transition.targetPitch;
        transition = null;
      }
    }

    // 2. Keyboard + mobile virtual stick horizontal locomotion
    let inputForward = stickZ;
    let inputRight = stickX;

    if (keys.has('KeyW') || keys.has('w') || keys.has('ArrowUp')) inputForward += 1;
    if (keys.has('KeyS') || keys.has('s') || keys.has('ArrowDown')) inputForward -= 1;
    if (keys.has('KeyD') || keys.has('d') || keys.has('ArrowRight')) inputRight += 1;
    if (keys.has('KeyA') || keys.has('a') || keys.has('ArrowLeft')) inputRight -= 1;

    const mag = Math.hypot(inputForward, inputRight);
    if (mag > 0.01) {
      const norm = mag > 1 ? 1 / mag : 1;
      const fwdInput = inputForward * norm;
      const rightInput = inputRight * norm;
      const speed = shiftHeld ? SPEED_SLOW_CM_S : SPEED_NORMAL_CM_S;

      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      const nextX = pos.x + (fwdX * fwdInput + rightX * rightInput) * speed * clampedDt;
      const nextZ = pos.z + (fwdZ * fwdInput + rightZ * rightInput) * speed * clampedDt;
      const clamped = clampWalkableWithPadding(nextX, nextZ, WALL_PADDING_CM);

      if (Math.hypot(clamped.x - pos.x, clamped.z - pos.z) > 1e-3) {
        pos.x = clamped.x;
        pos.z = clamped.z;
        moved = true;
      }
    }

    // 3. Pointer look-around / wheel delta
    if (dirtyCamera) {
      moved = true;
      dirtyCamera = false;
    }

    if (moved) {
      applyCameraPose();
      if (typeof onUpdate === 'function') {
        onUpdate(getState());
      }
    }

    return moved;
  }

  function dispose() {
    exit();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    if (domElement) {
      domElement.removeEventListener('pointerdown', onPointerDown, { capture: true });
      domElement.removeEventListener('pointermove', onPointerMove, { capture: true });
      domElement.removeEventListener('pointerup', onPointerUp, { capture: true });
      domElement.removeEventListener('pointercancel', onPointerUp, { capture: true });
      domElement.removeEventListener('wheel', onWheel, { capture: true });
    }
  }

  return {
    enter,
    exit,
    isActive,
    applyPosture,
    update,
    setVirtualStick,
    getState,
    dispose
  };
}
