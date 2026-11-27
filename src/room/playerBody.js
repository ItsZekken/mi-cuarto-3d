import * as THREE from 'three';

// =============================================================================
// ARTICULATED RADIOHEAD "KID A MNESIA" PLAYER BODY RIG
// Powers BOTH:
//   1) World-space First-Person Visible Body & Feet (legs, cloak hem, knees,
//      ankles, boots — visible when looking down in Play Mode, skipMirror=true)
//   2) Full Stencil-Mirror Reflection Avatar (with glowing blinking uneven eyes,
//      bear/spirit ear-horns, crimson scarf, articulated arms & synced 2-joint legs!)
// =============================================================================

function wrapAngle(a) {
  let d = a % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function makeCloakCanvasTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#15171d';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(232,226,214,0.16)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 42; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 3.2);
    ctx.lineTo(128, i * 3.2 + (i % 2 ? 5 : -4));
    ctx.stroke();
  }
  // Iconic Kid A mountain-tooth paper-cut stripe
  ctx.fillStyle = '#991b1b';
  ctx.beginPath();
  ctx.moveTo(0, 82);
  ctx.lineTo(18, 62);
  ctx.lineTo(38, 76);
  ctx.lineTo(64, 56);
  ctx.lineTo(94, 78);
  ctx.lineTo(114, 60);
  ctx.lineTo(128, 74);
  ctx.lineTo(128, 92);
  ctx.lineTo(0, 92);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFaceCanvasTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const fCtx = c.getContext('2d');
  if (fCtx) {
    fCtx.fillStyle = '#0d0f15';
    fCtx.fillRect(0, 0, 256, 256);
    // Hand-cut chalk paper mask silhouette
    fCtx.fillStyle = '#ece8df';
    fCtx.beginPath();
    fCtx.moveTo(42, 46);
    fCtx.lineTo(212, 38);
    fCtx.lineTo(224, 152);
    fCtx.lineTo(192, 224);
    fCtx.lineTo(66, 220);
    fCtx.lineTo(30, 146);
    fCtx.closePath();
    fCtx.fill();
    fCtx.strokeStyle = 'rgba(13,15,21,0.16)';
    fCtx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      fCtx.beginPath();
      fCtx.moveTo(32 + i * 14, 34);
      fCtx.lineTo(26 + i * 15, 226);
      fCtx.stroke();
    }
    // Iconic Modified-Bear / Kid A Mnesia asymmetric jagged grin
    fCtx.fillStyle = '#0b0d12';
    fCtx.beginPath();
    fCtx.moveTo(56, 150);
    fCtx.quadraticCurveTo(128, 174, 200, 144);
    fCtx.lineTo(192, 198);
    fCtx.quadraticCurveTo(128, 218, 64, 196);
    fCtx.closePath();
    fCtx.fill();
    fCtx.fillStyle = '#ece8df';
    [72, 92, 114, 136, 158, 180].forEach((tx, idx) => {
      fCtx.beginPath();
      fCtx.moveTo(tx - 8, 157 + (idx % 2) * 3);
      fCtx.lineTo(tx, 180 + (idx % 3) * 4);
      fCtx.lineTo(tx + 8, 157 + (idx % 2) * 3);
      fCtx.closePath();
      fCtx.fill();
    });
    // Slight crimson ink smudge under left eye
    fCtx.fillStyle = 'rgba(185, 28, 28, 0.72)';
    fCtx.fillRect(68, 126, 24, 5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Builds a single articulated 2-joint leg: hip -> thigh -> knee -> shin -> ankle -> stylized Kid A boot
// Local convention: facing -Z, +Y up. Positive X rotation pitches limb FORWARD (-Z).
function buildArticulatedLeg(side, { inkMat, bootMat, soleMat, accentMat }) {
  const hip = new THREE.Group();
  hip.position.set(side * 8.2, 78, 0);

  // Upper thigh (39 cm)
  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 3.1, 39, 8), inkMat);
  thigh.position.set(0, -19.5, 0);
  hip.add(thigh);

  // Subtle sculpted knee cap
  const knee = new THREE.Group();
  knee.position.set(0, -39, 0);
  const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 8), inkMat);
  knee.add(kneeCap);

  // Lower shin (35 cm)
  const shin = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.2, 35, 8), inkMat);
  shin.position.set(0, -17.5, 0);
  knee.add(shin);

  // Ankle & sculpted stylized dark Kid A boot (4 cm sole height -> bottom touches Y = 0 when straight!)
  const ankle = new THREE.Group();
  ankle.position.set(0, -35, 0);

  // Boot cuff
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.1, 6.5, 8), bootMat);
  cuff.position.set(0, 1.2, 0.2);
  // Boot vamp & slightly angular stylized toe box extending forward (-Z)
  const vamp = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.4, 15.5), bootMat);
  vamp.position.set(0, -1.6, -4.4);
  const toeCap = new THREE.Mesh(new THREE.SphereGeometry(3.5, 10, 8), bootMat);
  toeCap.scale.set(1.02, 0.62, 1.28);
  toeCap.position.set(0, -1.9, -11.4);
  // Crisp off-white / muted sole edge & chalk heel trim so feet read vividly against dark rugs or pale porcelain!
  const sole = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.5, 19.2), soleMat);
  sole.position.set(0, -3.55, -5.0);
  const laceBar1 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 0.9), accentMat);
  laceBar1.position.set(0, 0.75, -5.8);
  const laceBar2 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 0.9), accentMat);
  laceBar2.position.set(0, 0.55, -8.2);

  ankle.add(cuff, vamp, toeCap, sole, laceBar1, laceBar2);
  knee.add(ankle);
  hip.add(knee);

  return { hip, knee, ankle };
}

export function createArticulatedKidAvatar({
  parent,
  mode = 'fp_world', // 'fp_world' (legs + cloak hem visible in FP, skipMirror) | 'mirror' (full body + glowing blinking eyes)
  wrapMaterial = (m) => m
} = {}) {
  const root = new THREE.Group();
  root.name = mode === 'mirror' ? 'kid_amnesia_mirror_avatar' : 'kid_amnesia_fp_body';
  root.visible = false;

  const isMirror = mode === 'mirror';
  if (!isMirror) {
    root.userData.skipMirror = true;
    root.userData.skipReflectorLayer = true;
  }

  const cloakTex = makeCloakCanvasTexture();
  const inkMat = wrapMaterial(new THREE.MeshStandardMaterial({ color: '#14161c', roughness: 0.90 }));
  const cloakMat = wrapMaterial(new THREE.MeshStandardMaterial({ map: cloakTex, color: '#e6e4de', roughness: 0.92, side: THREE.DoubleSide }));
  const bootMat = wrapMaterial(new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.68, metalness: 0.08 }));
  const soleMat = wrapMaterial(new THREE.MeshStandardMaterial({ color: '#c4bfb4', roughness: 0.85 }));
  const chalkMat = wrapMaterial(new THREE.MeshStandardMaterial({ color: '#ded9ce', roughness: 0.86 }));
  const redMat = wrapMaterial(new THREE.MeshStandardMaterial({ color: '#9e1c1c', roughness: 0.74 }));

  const bodyPivot = new THREE.Group();
  bodyPivot.scale.set(0.92, 0.96, 0.92);
  root.add(bodyPivot);

  // Lower pelvis + stylized dark cloak skirt (closed solid hip cap in fp_world so looking straight down never sees inside a hollow cylinder!)
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, 78, 0);
  bodyPivot.add(pelvisGroup);

  if (isMirror) {
    const cloakSkirt = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 17.2, 34, 7), cloakMat);
    cloakSkirt.position.set(0, 6, 0.5);
    cloakSkirt.scale.set(1.18, 1, 0.74);
    pelvisGroup.add(cloakSkirt);
  } else {
    // Low closed hip/pelvis cloak drape below waist line so camera looks smoothly down along legs & boots!
    const fpPelvis = new THREE.Mesh(new THREE.CylinderGeometry(11.2, 13.8, 16, 8), inkMat);
    fpPelvis.position.set(0, -4, 1.5);
    fpPelvis.scale.set(1.15, 1, 0.72);
    pelvisGroup.add(fpPelvis);
  }

  // Two 2-joint articulated legs attached to bodyPivot
  const legL = buildArticulatedLeg(-1, { inkMat, bootMat, soleMat, accentMat: chalkMat });
  const legR = buildArticulatedLeg(1, { inkMat, bootMat, soleMat, accentMat: chalkMat });
  bodyPivot.add(legL.hip, legR.hip);

  // Full upper body, arms, crimson scarf, and iconic glowing blinking eyes ONLY on the Mirror Avatar
  // (keeps the FP camera near-plane 100% unobstructed while preserving 11/10 blinking glowing eyes in mirror!)
  let headPivot = null;
  let armL = null;
  let armR = null;
  let eyeL = null;
  let eyeR = null;
  let pupilL = null;
  let pupilR = null;
  let eyeHaloL = null;
  let eyeHaloR = null;

  if (isMirror) {
    const faceTex = makeFaceCanvasTexture();
    const faceMat = wrapMaterial(new THREE.MeshStandardMaterial({ map: faceTex, color: '#ffffff', roughness: 0.88 }));
    const eyeGlowMat = wrapMaterial(new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#f8fafc',
      emissiveIntensity: 1.85,
      roughness: 0.16
    }));
    const eyeHaloMat = wrapMaterial(new THREE.MeshBasicMaterial({
      color: '#e2ecf8',
      transparent: true,
      opacity: 0.28,
      depthWrite: false
    }));

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(11.0, 15.2, 54, 6), cloakMat);
    torso.position.set(0, 114, 0);
    torso.scale.set(1.20, 1, 0.70);
    bodyPivot.add(torso);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(15.0, 11.8, 9, 5), inkMat);
    collar.position.set(0, 142, 0);
    collar.scale.set(1.22, 1, 0.74);
    collar.rotation.y = 0.18;
    bodyPivot.add(collar);

    const scarf = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.5, 10.5), redMat);
    scarf.position.set(0, 148, 0);
    scarf.rotation.y = 0.35;
    bodyPivot.add(scarf);

    headPivot = new THREE.Group();
    headPivot.position.set(0, 154, 0);
    bodyPivot.add(headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.5, 11, 6), inkMat);
    neck.position.set(0, -1.5, 0);
    neck.rotation.z = 0.08;
    headPivot.add(neck);

    const headBox = new THREE.Mesh(new THREE.BoxGeometry(19.2, 18.2, 15.2), [
      inkMat, inkMat, inkMat, inkMat, inkMat, faceMat
    ]);
    headBox.position.set(0, 12.2, -0.5);
    headBox.rotation.z = -0.04;
    headPivot.add(headBox);

    const earL = new THREE.Mesh(new THREE.ConeGeometry(4.1, 13.5, 4), inkMat);
    earL.position.set(-7.5, 26.2, -0.8);
    earL.rotation.set(0, 0.3, 0.24);
    const earR = new THREE.Mesh(new THREE.ConeGeometry(3.9, 15.0, 4), inkMat);
    earR.position.set(7.3, 26.9, -0.5);
    earR.rotation.set(0, -0.25, -0.32);
    const earInnerL = new THREE.Mesh(new THREE.ConeGeometry(1.75, 7.5, 3), chalkMat);
    earInnerL.position.set(-7.2, 24.7, -3.2);
    earInnerL.rotation.z = 0.24;
    const earInnerR = new THREE.Mesh(new THREE.ConeGeometry(1.65, 8.2, 3), chalkMat);
    earInnerR.position.set(7.0, 25.2, -3.0);
    earInnerR.rotation.z = -0.32;
    headPivot.add(earL, earR, earInnerL, earInnerR);

    // Beloved surreal uneven glowing white eyes + subtle luminous halos (smoothly blinkable!)
    eyeL = new THREE.Mesh(new THREE.CircleGeometry(2.45, 10), eyeGlowMat);
    eyeL.position.set(-4.3, 14.3, -8.35);
    eyeL.rotation.y = Math.PI;
    eyeR = new THREE.Mesh(new THREE.CircleGeometry(1.90, 10), eyeGlowMat);
    eyeR.position.set(4.5, 15.0, -8.35);
    eyeR.rotation.y = Math.PI;

    eyeHaloL = new THREE.Mesh(new THREE.CircleGeometry(4.1, 12), eyeHaloMat);
    eyeHaloL.position.set(-4.3, 14.3, -8.28);
    eyeHaloL.rotation.y = Math.PI;
    eyeHaloR = new THREE.Mesh(new THREE.CircleGeometry(3.3, 12), eyeHaloMat);
    eyeHaloR.position.set(4.5, 15.0, -8.28);
    eyeHaloR.rotation.y = Math.PI;

    pupilL = new THREE.Mesh(new THREE.CircleGeometry(0.76, 8), inkMat);
    pupilL.position.set(-4.2, 14.2, -8.50);
    pupilL.rotation.y = Math.PI;
    pupilR = new THREE.Mesh(new THREE.CircleGeometry(0.62, 8), inkMat);
    pupilR.position.set(4.4, 14.9, -8.50);
    pupilR.rotation.y = Math.PI;
    headPivot.add(eyeHaloL, eyeHaloR, eyeL, eyeR, pupilL, pupilR);

    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 16.0, 140, 0);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.5, 56, 6), inkMat);
      upper.position.set(side * 1.4, -27, 0);
      upper.rotation.z = side * 0.08;
      const hand = new THREE.Mesh(new THREE.OctahedronGeometry(3.3, 0), chalkMat);
      hand.position.set(side * 3.6, -56, -1.5);
      hand.scale.set(0.85, 1.35, 0.7);
      shoulder.add(upper, hand);
      bodyPivot.add(shoulder);
      return shoulder;
    };
    armL = makeArm(-1);
    armR = makeArm(1);
  }

  // Ensure every world-space FP body child is excluded from stencil mirror & casts crisp ground shadows
  if (!isMirror) {
    root.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
  }

  if (parent) parent.add(root);

  // Smooth procedural gait & body-yaw follow-lag state
  let bodyYaw = 0;
  let bodyYawInit = false;
  let stridePhase = 0;
  let crouchBlend = 0;
  let seatBlend = 0;
  let rockBlend = 0;
  let lieBlend = 0;
  let quirkUntil = 0;
  let quirkSign = 1;
  let lastTimeSec = 0;

  function triggerQuirk() {
    quirkUntil = performance.now() * 0.001 + 1.65;
    quirkSign = -quirkSign;
  }

  // Helper to pose a 2-joint leg cleanly (hipX > 0 lifts thigh forward; kneeX < 0 bends knee backward!)
  function setLegPose(leg, hipX, kneeX, ankleX, hipZ = 0, hipY = 0) {
    leg.hip.rotation.set(hipX, hipY, hipZ);
    leg.knee.rotation.set(kneeX, 0, 0);
    leg.ankle.rotation.set(ankleX, 0, 0);
  }

  function update({
    visible = false,
    x = 0,
    y = 154,
    z = 0,
    yaw = 0,
    pitch = 0,
    posture = 'STANDING',
    speed = 0,
    velX = 0,
    velZ = 0,
    headBobPhase = 0,
    rockAng = 0,
    chairYaw = null,
    chairSpeed = 0,
    timeSec = 0
  } = {}) {
    root.visible = !!visible;
    if (!visible) return;

    const dt = lastTimeSec > 0 ? Math.min(0.08, Math.max(0.001, timeSec - lastTimeSec)) : 0.016;
    lastTimeSec = timeSec;

    const isSeatedChair = posture === 'SEATED_CHAIR' || posture === 'USING_PC' || posture === 'PLAYING_PIANO';
    const isRocker = posture === 'SEATED_ROCKER';
    const isLying = posture === 'LYING_BED' || posture === 'SITTING_BED_EDGE';
    const isCrouch = posture === 'CROUCHING';

    // Smooth posture blend factors for lifelike sit/stand/crouch transitions!
    const blendRate = 1 - Math.exp(-10.0 * dt);
    crouchBlend += ((isCrouch ? 1 : 0) - crouchBlend) * blendRate;
    seatBlend += (((isSeatedChair || posture === 'SITTING_BED_EDGE') ? 1 : 0) - seatBlend) * blendRate;
    rockBlend += ((isRocker ? 1 : 0) - rockBlend) * blendRate;
    lieBlend += ((posture === 'LYING_BED' ? 1 : 0) - lieBlend) * blendRate;

    // Natural body yaw (classic FPS follow-lag when idle so glancing down shows feet naturally; locks to seat/walk when active!)
    if (!bodyYawInit) {
      bodyYaw = yaw;
      bodyYawInit = true;
    }
    if (isRocker) {
      // Align with the rocking chair facing direction (-0.08 rad)
      bodyYaw += wrapAngle(-0.08 - bodyYaw) * (1 - Math.exp(-10 * dt));
    } else if (isSeatedChair && typeof chairYaw === 'number') {
      bodyYaw += wrapAngle(chairYaw - bodyYaw) * (1 - Math.exp(-9 * dt));
    } else if (isLying) {
      bodyYaw += wrapAngle(yaw - bodyYaw) * (1 - Math.exp(-8 * dt));
    } else if (speed > 4) {
      bodyYaw += wrapAngle(yaw - bodyYaw) * (1 - Math.exp(-11 * dt));
    } else {
      const yawDiff = wrapAngle(yaw - bodyYaw);
      if (Math.abs(yawDiff) > 0.58) {
        const excess = yawDiff - Math.sign(yawDiff) * 0.58;
        bodyYaw += excess * (1 - Math.exp(-9 * dt));
      } else {
        bodyYaw += yawDiff * (1 - Math.exp(-2.2 * dt));
      }
    }

    const fwdX = -Math.sin(bodyYaw);
    const fwdZ = -Math.cos(bodyYaw);

    // Anchor root cleanly beneath the camera:
    //  - Standing/crouching: slight rear offset so looking straight down sees your boots cleanly in front of your toes!
    //  - Seated in rocker: anchored right at chair floor pivot so rocking arcs match the chair 1:1!
    //  - Lying on bed: positioned so outstretched legs & boots extend down the duvet toward the foot of the bed!
    if (isRocker) {
      root.position.set(x, 0, z);
      root.rotation.set(rockAng, bodyYaw, 0, 'YXZ');
    } else if (posture === 'LYING_BED') {
      root.position.set(x + fwdX * 14, 0, z + fwdZ * 14);
      root.rotation.set(0, bodyYaw, 0);
    } else if (isSeatedChair) {
      root.position.set(x - fwdX * 7.5, 0, z - fwdZ * 7.5);
      root.rotation.set(0, bodyYaw, 0);
    } else {
      // Standing / crouching / walking: subtle offset back so legs sit naturally right under your chin!
      const backShift = isMirror ? 8.5 : (11.5 + crouchBlend * 4.0);
      root.position.set(x - fwdX * backShift, 0, z - fwdZ * backShift);
      root.rotation.set(0, bodyYaw, 0);
    }

    // Breathing + Kid A blinking & mirror quirk
    const nowSec = performance.now() * 0.001;
    const quirkRem = Math.max(0, quirkUntil - nowSec);
    const quirkEnv = quirkRem > 0 ? Math.sin((quirkRem / 1.65) * Math.PI) : 0;
    const breathe = Math.sin(timeSec * 1.9) * 0.65;
    const weirdTilt = Math.sin(timeSec * 0.85) * 0.06 + quirkEnv * 0.30 * quirkSign;

    if (isMirror && eyeL && eyeR) {
      // Smooth periodic blink + occasional eerie natural double-blink!
      const blinkCycle = timeSec % 4.7;
      const doubleBlink = (timeSec % 14.1 > 13.55 && timeSec % 14.1 < 13.70);
      const quirkBlink = quirkRem > 1.25 && quirkRem < 1.38;
      const isBlinking = (blinkCycle > 4.52 && blinkCycle < 4.66) || doubleBlink || quirkBlink;
      const eyeScaleY = isBlinking ? 0.07 : 1.0;
      eyeL.scale.y = eyeScaleY;
      eyeR.scale.y = eyeScaleY;
      pupilL.scale.y = eyeScaleY;
      pupilR.scale.y = eyeScaleY;
      if (eyeHaloL && eyeHaloR) {
        eyeHaloL.scale.y = eyeScaleY;
        eyeHaloR.scale.y = eyeScaleY;
      }
    }

    // -------------------------------------------------------------------------
    // POSTURE-SPECIFIC REALISTIC 2-JOINT LEG, FOOT & BODY ANIMATIONS
    // -------------------------------------------------------------------------
    if (posture === 'LYING_BED') {
      // Outstretched on bed duvet: pelvis at mattress height (~46 cm), legs extended forward (-Z), relaxed boots!
      bodyPivot.position.set(0, 48 + breathe * 0.45, 0);
      bodyPivot.rotation.set(0, 0, 0);
      pelvisGroup.position.set(0, 4, 8);
      pelvisGroup.rotation.set(Math.PI * 0.48, 0, 0);

      // Legs stretched along -Z (hipX = +1.52 tilts legs horizontal forward!), slight cozy knee bend & relaxed feet
      const relaxSway = Math.sin(timeSec * 0.9) * 0.025;
      legL.hip.position.set(-9.2, 4, -2);
      legR.hip.position.set(9.2, 4, -2);
      setLegPose(legL, 1.50, -0.14 + relaxSway, 0.24, -0.05, 0.12);
      setLegPose(legR, 1.52, -0.10 - relaxSway, 0.28, 0.05, -0.14);

      if (headPivot) {
        headPivot.position.set(0, 18, 52);
        headPivot.rotation.set(-0.35 + pitch * 0.4, 0, weirdTilt);
        armL.rotation.set(-0.2, 0, -0.15);
        armR.rotation.set(-0.2, 0, 0.15);
      }
      return;
    }

    // Restore hip anchor height for upright / seated / crouching postures
    legL.hip.position.set(-8.2, 78, 0);
    legR.hip.position.set(8.2, 78, 0);
    pelvisGroup.position.set(0, 78, 0);
    pelvisGroup.rotation.set(0, 0, 0);

    if (isRocker) {
      // SEATED IN MECEDORA COSTEÑA:
      // Seat surface = 40 cm -> anatomical hip-joint center = 46.9 cm (bodyPivot.y = -28.0)
      // Keeps ankleY = +5.2 cm & boot sole bottom cleanly hovering ~1.6 cm above porcelain tiles (ZERO floor clipping!)
      bodyPivot.position.set(0, -28.0 + breathe * 0.25, 2.0);
      bodyPivot.rotation.set(-0.14, 0, 0); // Natural relaxed recline against the woven backrest!

      // Feet extended comfortably forward so full boots, pale soles & laces sway visibly above the tile!
      const pushFlex = rockAng * 2.0;
      const footIdleL = Math.sin(timeSec * 1.1) * 0.03;
      const footIdleR = Math.cos(timeSec * 0.95) * 0.03;
      setLegPose(legL, 1.44 + rockAng * 0.55, -0.96 - pushFlex * 0.3, -0.14 + pushFlex + footIdleL, -0.05, 0.10);
      setLegPose(legR, 1.42 + rockAng * 0.55, -0.92 - pushFlex * 0.3, -0.12 + pushFlex + footIdleR, 0.05, -0.11);

      if (headPivot) {
        headPivot.position.set(0, 154, 0);
        headPivot.rotation.set(THREE.MathUtils.clamp(pitch, -0.6, 0.6), wrapAngle(yaw - bodyYaw) * 0.65, weirdTilt);
        armL.rotation.set(0.45, 0, -0.18);
        armR.rotation.set(0.45, 0, 0.18);
      }
      return;
    }

    if (isSeatedChair || posture === 'SITTING_BED_EDGE') {
      // SEATED IN ROLLING CHAIR / PC / PIANO / BED EDGE (hip-joint center ~46 cm -> boots rest flush at Y >= 1.2 cm!)
      const dropY = Math.max(-29.0, (y - 154) * 0.72);
      bodyPivot.position.set(0, dropY + breathe * 0.3, 0);
      bodyPivot.rotation.set(posture === 'PLAYING_PIANO' ? 0.08 : 0.02, 0, 0);

      // Rolling chair foot-scooting animation when moving with WASD, or right-foot piano pedal tap!
      let scootL = 0;
      let scootR = 0;
      let pedalR = 0;
      if (chairSpeed > 2.5) {
        stridePhase += dt * Math.min(11, chairSpeed * 0.14);
        scootL = Math.sin(stridePhase) * 0.24;
        scootR = -Math.sin(stridePhase) * 0.24;
      } else if (posture === 'PLAYING_PIANO') {
        pedalR = Math.sin(timeSec * 3.2) * 0.10;
      }
      setLegPose(legL, 1.42 + scootL * 0.45, -1.16 - scootL * 0.45, -0.12 + scootL * 0.35, -0.04, 0.07);
      setLegPose(legR, 1.42 + scootR * 0.45, -1.16 - scootR * 0.45, -0.12 + scootR * 0.35 + pedalR, 0.04, -0.07);

      if (headPivot) {
        headPivot.position.set(0, 154, 0);
        headPivot.rotation.set(THREE.MathUtils.clamp(pitch, -0.6, 0.6), wrapAngle(yaw - bodyYaw) * 0.6, weirdTilt);
        const reach = (posture === 'USING_PC' || posture === 'PLAYING_PIANO') ? 0.72 : 0.38;
        const playWiggle = posture === 'PLAYING_PIANO' ? Math.sin(timeSec * 8.0) * 0.08 : 0;
        armL.rotation.set(reach + playWiggle, 0, -0.12);
        armR.rotation.set(reach - playWiggle, 0, 0.12);
      }
      return;
    }

    // -------------------------------------------------------------------------
    // STANDING / WALKING / CROUCHING / DRAGGING CHAIR (Exact 2-joint gait + squat!)
    // -------------------------------------------------------------------------
    // Determine forward vs backward walking sign & strafe component relative to body facing
    const fwdSpeed = velX * fwdX + velZ * fwdZ;
    const rightX = Math.cos(bodyYaw);
    const rightZ = -Math.sin(bodyYaw);
    const sideSpeed = velX * rightX + velZ * rightZ;
    const walkDir = fwdSpeed < -4 ? -1 : 1;

    const moveNorm = Math.min(1.0, speed / 76.0);
    const phase = speed > 2.0 ? headBobPhase * walkDir : stridePhase;
    if (speed > 2.0) stridePhase = phase;

    // 2-Joint Realistic Walking Gait (Heel strike -> flat stance -> toe-off -> knee-lift swing!)
    const swingAmp = moveNorm * (isCrouch ? 0.32 : 0.48);
    const sinL = Math.sin(phase);
    const cosL = Math.cos(phase);
    const sinR = Math.sin(phase + Math.PI);
    const cosR = Math.cos(phase + Math.PI);

    // Knee bends mostly during swing recovery (when cos > 0) and softens slightly on stance contact
    const walkHipL = sinL * swingAmp;
    const walkKneeL = -Math.max(0.04, (cosL * 0.5 + 0.5) * 0.68 * moveNorm + Math.max(0, -sinL) * 0.14 * moveNorm);
    const walkAnkleL = (sinL * 0.24 - cosL * 0.16) * moveNorm;

    const walkHipR = sinR * swingAmp;
    const walkKneeR = -Math.max(0.04, (cosR * 0.5 + 0.5) * 0.68 * moveNorm + Math.max(0, -sinR) * 0.14 * moveNorm);
    const walkAnkleR = (sinR * 0.24 - cosR * 0.16) * moveNorm;

    // Deep Realistic Crouch Squat (keeps both boots planted flat on Y = 0 and cleanly visible ahead of knees!)
    const cHip = crouchBlend * 0.80;
    const cKnee = -crouchBlend * 1.42;
    const cAnkle = crouchBlend * 0.62;

    // Pelvis height compensation so feet ALWAYS touch floor Y = 0 without sinking or floating!
    const crouchDropY = -crouchBlend * 28.5;
    const walkBounceY = Math.abs(Math.sin(phase)) * 1.4 * moveNorm;
    bodyPivot.position.set(0, crouchDropY + walkBounceY + breathe * (1 - crouchBlend) * 0.35, 0);
    bodyPivot.rotation.set(
      crouchBlend * 0.12 + moveNorm * 0.035,
      0,
      -sideSpeed * 0.0008 + Math.sin(timeSec * 0.7) * 0.012
    );

    // Subtle relaxed asymmetric idle foot splay
    const idleSpread = (1 - moveNorm) * 0.07;
    const strafeRoll = THREE.MathUtils.clamp(sideSpeed * 0.0018, -0.14, 0.14);

    setLegPose(
      legL,
      walkHipL + cHip + (1 - moveNorm) * 0.03,
      walkKneeL + cKnee - (1 - moveNorm) * 0.05,
      walkAnkleL + cAnkle + (1 - moveNorm) * 0.02,
      -0.02 + strafeRoll,
      idleSpread
    );
    setLegPose(
      legR,
      walkHipR + cHip - (1 - moveNorm) * 0.02,
      walkKneeR + cKnee - (1 - moveNorm) * 0.04,
      walkAnkleR + cAnkle + (1 - moveNorm) * 0.06,
      0.02 + strafeRoll,
      -idleSpread
    );

    // Subtle cloak hem billow when stepping
    pelvisGroup.rotation.x = moveNorm * 0.06 + crouchBlend * 0.08;

    if (headPivot) {
      headPivot.position.set(0, 154, 0);
      const lookYawRel = THREE.MathUtils.clamp(wrapAngle(yaw - bodyYaw), -0.85, 0.85);
      headPivot.rotation.set(THREE.MathUtils.clamp(pitch, -0.65, 0.65), lookYawRel, weirdTilt);

      const pushing = posture === 'DRAGGING_CHAIR' ? 0.85 : 0;
      const waveArm = quirkEnv > 0.01 ? (1.45 * quirkEnv) : 0;
      const waveWiggle = quirkEnv > 0.01 ? Math.sin(timeSec * 12) * 0.16 * quirkEnv : 0;
      armL.rotation.set(pushing ? pushing : -walkHipL * 0.85, 0, -0.06);
      armR.rotation.set(pushing ? pushing : (waveArm || walkHipR * 0.85), 0, 0.06 + waveWiggle);
    }
  }

  return {
    root,
    update,
    triggerQuirk
  };
}
