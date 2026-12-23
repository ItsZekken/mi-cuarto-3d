import * as THREE from 'three';
import { midiToName } from './interactiveAudio.js';

// =============================================================================
// INTERACTABLES SYSTEM — Pure Proximity Raycaster + Smooth Spring Animations
// Works seamlessly over ANY active room layout, preset, or custom user project.
// =============================================================================

export function createInteractablesSystem({
  camera,
  arch,
  movableItems,
  audio,
  ceilingLightState,
  onCeilingLightsChanged,
  onDoorChanged,
  onClosetChanged,
  onLightsPoolChanged,
  onMirrorTap,
  onVisualChange
}) {
  const raycaster = new THREE.Raycaster();
  const centerNdc = new THREE.Vector2(0, 0);
  const customNdc = new THREE.Vector2(0, 0);

  // Smooth spring states
  let doorCur = arch.doorOpen || 0;
  let doorGoal = doorCur;
  let doorKnobAnim = 0;

  const builtInClosetCur = {
    left: arch.closetDoors?.left || 0,
    right: arch.closetDoors?.right || 0,
    top: arch.closetDoors?.top || 0
  };
  const builtInClosetGoal = { ...builtInClosetCur };

  let acOn = false;
  let acTemp = 21;
  let acFlapPhase = 0;

  let shirtSwayAmp = 0;
  let shirtSwayPhase = 0;
  let shirtFocusIdx = 6;

  const basketCur = { teal: 0, lime: 0, kraft: 0 };
  const basketGoal = { teal: 0, lime: 0, kraft: 0 };

  let foldedPatT = 0;
  const shoeNudges = new Map(); // pairIdx -> t (0..1)

  let lanyardAmp = 0;
  let lanyardPhase = 0;

  let hwArtTilted = false;
  let hwArtCur = 0;

  // Desk micro-prop animations
  let hpSwingAmp = 0;
  let hpSwingPhase = 0;
  let micNudgeAmp = 0;
  let micNudgePhase = 0;
  let gamepadPulseT = 0;
  let smartGlowT = 0;
  let mouseNudgeT = 0;
  let mugClinkT = 0;
  let cushionFluffT = 0;

  const closetGoals = new Map();  // item -> { left, right }
  const curtainGoals = new Map(); // item -> targetOpen
  const guitarShakes = new Map(); // item -> { amp, phase, baseRotZ }

  // Liminal rest-of-house spring & ambient states
  let houseSalaCurtainCur = 0;
  let houseSalaCurtainGoal = 0;
  let houseRoom3BrushAmp = 0;
  let houseRoom3BrushPhase = 0;
  let houseFrontDoorRattleT = 0;
  let houseSunflowersTilted = false;
  let houseSunflowersCur = 0;
  let houseFridgeCur = 0;
  let houseFridgeGoal = 0;
  let houseStoveOn = false;
  let houseKitchenSinkOn = false;
  let houseMicrowaveGlowT = 0;
  let houseRoom2Cur = 0;
  let houseRoom2Goal = 0;
  let houseBathDoorCur = 0;
  let houseBathDoorGoal = 0;
  let houseBathSinkOn = false;
  let houseShowerOn = false;
  let houseShowerDoorCur = 0;
  let houseShowerDoorGoal = 0;
  let housePatioCur = 0;
  let housePatioGoal = 0;
  let housePatioRattleT = 0;
  let houseRockerAmp = 0;
  let houseRockerPhase = 0;
  let houseDripTimer = 2.6;
  let houseDripFallT = -1;
  let houseAmbientTick = 0;
  let houseWasherOn = false;
  let houseBateaFaucetOn = false;
  let houseTrashCur = 0;
  let houseTrashGoal = 0;
  let houseLaundryClothesAmp = 0;
  let houseLaundryClothesPhase = 0;
  let houseLaundryClothesIdx = 2;
  let housePatioClothesAmp = 0;
  let housePatioClothesPhase = 0;
  let houseBroomsAmp = 0;
  let houseBroomsPhase = 0;
  const houseBasketNudges = new Map();

  let liveScreenAccum = 0;
  let elapsedSec = 0;

  // Piano state
  let pianoOctave = 4;
  const pressedKeys = new Set();

  function getItemById(id) {
    return movableItems.find((m) => m && m.id === id) || null;
  }

  function areCeilingLightsOn() {
    const b = ceilingLightState.getFixture('back');
    const f = ceilingLightState.getFixture('front');
    return !!(b.enabled || f.enabled);
  }

  function syncSwitchFromCeilingState() {
    arch.setLightSwitchVisual(areCeilingLightsOn());
  }
  syncSwitchFromCeilingState();

  function isObjectHierarchyVisible(obj) {
    let cur = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  function hasInteractableAncestor(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.interactable) return true;
      cur = cur.parent;
    }
    return false;
  }

  // Cached flat list of solid masonry walls, ceilings, floors & partitions to block clicks through walls!
  let cachedOccluders = null;
  let cachedHallwayVis = null;
  function getWallOccluders() {
    const hwVis = !!(arch.hallwayGroup && arch.hallwayGroup.visible);
    if (cachedOccluders && cachedHallwayVis === hwVis) return cachedOccluders;
    const list = [];
    if (arch.shellGroup) {
      arch.shellGroup.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        if (o.userData?.isContactShadow || o.userData?.isReflector || o.userData?.isSkyDome) return;
        if (hasInteractableAncestor(o)) return;
        const mat = o.material;
        // Note: bedroom walls use transparent:true for Design-Mode cutaway fade, so only skip truly translucent/glass meshes!
        if (mat && !Array.isArray(mat) && (mat.opacity < 0.85 || (mat.transmission && mat.transmission > 0.1))) return;
        list.push(o);
      });
    }
    if (hwVis && arch.hallwayGroup) {
      arch.hallwayGroup.traverse((o) => {
        if (o.isMesh && o.userData?.isOccluder) list.push(o);
      });
    }
    cachedOccluders = list;
    cachedHallwayVis = hwVis;
    return list;
  }

  function collectRaycastTargets() {
    const targets = [];
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < arch.archInteractables.length; i++) {
      const m = arch.archInteractables[i];
      if (m && isObjectHierarchyVisible(m)) targets.push(m);
    }
    for (let i = 0; i < movableItems.length; i++) {
      const item = movableItems[i];
      if (!item || !item.group || !item.group.visible || item.isRug) continue;
      const dx = item.group.position.x - cx;
      const dz = item.group.position.z - cz;
      if (dx * dx + dz * dz > 520 * 520) continue;
      targets.push(item.group);
    }
    return targets;
  }

  function findAncestryMeta(obj) {
    let cur = obj;
    let itemRef = null;
    let closetLeaf = null;
    let interactable = null;
    let interactablePart = null;
    let garmentIdx = undefined;
    let shoePairIdx = undefined;
    let pianoMidi = undefined;
    let basketIdx = undefined;
    while (cur) {
      const ud = cur.userData;
      if (ud) {
        if (!interactable && ud.interactable) interactable = ud.interactable;
        if (!interactablePart && ud.interactablePart) interactablePart = ud.interactablePart;
        if (!closetLeaf && ud.closetLeaf) closetLeaf = ud.closetLeaf;
        if (!itemRef && ud.itemRef) itemRef = ud.itemRef;
        if (garmentIdx === undefined && ud.garmentIdx !== undefined) garmentIdx = ud.garmentIdx;
        if (shoePairIdx === undefined && ud.shoePairIdx !== undefined) shoePairIdx = ud.shoePairIdx;
        if (pianoMidi === undefined && ud.pianoMidi !== undefined) pianoMidi = ud.pianoMidi;
        if (basketIdx === undefined && ud.basketIdx !== undefined) basketIdx = ud.basketIdx;
      }
      cur = cur.parent;
    }
    return { itemRef, closetLeaf, interactable, interactablePart, garmentIdx, shoePairIdx, pianoMidi, basketIdx };
  }

  function classifyHit(hit, fpState) {
    const dist = hit.distance;
    const {
      itemRef,
      closetLeaf,
      interactable,
      interactablePart,
      garmentIdx,
      shoePairIdx,
      pianoMidi,
      basketIdx
    } = findAncestryMeta(hit.object);
    const posture = fpState?.posture || 'STANDING';
    const isInBed = posture === 'LYING_BED' || posture === 'SITTING_BED_EDGE';
    const isSeated = posture === 'SEATED_CHAIR' || posture === 'USING_PC' || posture === 'PLAYING_PIANO';
    const maxReach = 215;

    // 1. Architectural interactables
    if (interactable === 'light_switch' && dist <= maxReach) {
      return { kind: 'light_switch', label: 'luz', distance: dist, hit };
    }

    if (interactable === 'room_door' && dist <= maxReach) {
      const isOpen = doorGoal > 0.5;
      return { kind: 'room_door', label: isOpen ? 'cerrar puerta' : 'abrir puerta', distance: dist, hit };
    }

    if (interactable === 'ac_temp' && acOn && dist <= (isInBed ? 420 : 275)) {
      return { kind: 'ac_temp', label: `${acTemp}°`, distance: dist, hit };
    }

    if (interactable === 'ac_mabe' && dist <= (isInBed ? 420 : 275)) {
      return { kind: 'ac_mabe', label: acOn ? 'apagar aire' : 'aire', distance: dist, hit };
    }

    if (interactable === 'mirror_self' && dist <= maxReach) {
      return { kind: 'mirror_self', label: 'espejo', distance: dist, hit };
    }

    if (interactable === 'mirror_lanyard' && dist <= maxReach) {
      return { kind: 'mirror_lanyard', label: 'carnet', distance: dist, hit };
    }

    if (interactable === 'hallway_art' && dist <= maxReach) {
      return { kind: 'hallway_art', label: 'cuadro', distance: dist, hit };
    }

    if (interactable === 'closet_door_left' && dist <= 225) {
      return {
        kind: 'closet_door_left',
        label: builtInClosetGoal.left > 0.5 ? 'cerrar puerta izq.' : 'abrir puerta izq.',
        distance: dist,
        hit
      };
    }

    if (interactable === 'closet_door_right' && dist <= 225) {
      return {
        kind: 'closet_door_right',
        label: builtInClosetGoal.right > 0.5 ? 'cerrar puerta der.' : 'abrir puerta der.',
        distance: dist,
        hit
      };
    }

    if (interactable === 'closet_door_top' && dist <= 275) {
      return {
        kind: 'closet_door_top',
        label: builtInClosetGoal.top > 0.5 ? 'cerrar maletero' : 'abrir maletero',
        distance: dist,
        hit
      };
    }

    if (interactable === 'closet_led' && dist <= maxReach) {
      return { kind: 'closet_led', label: 'led clóset', distance: dist, hit };
    }

    if (interactable === 'closet_shirts' && dist <= maxReach) {
      return { kind: 'closet_shirts', garmentIdx: garmentIdx ?? 6, label: 'ropa', distance: dist, hit };
    }

    if (interactable === 'closet_folded' && dist <= maxReach) {
      return { kind: 'closet_folded', label: 'ropa doblada', distance: dist, hit };
    }

    if (interactable === 'closet_shoes' && dist <= maxReach) {
      return { kind: 'closet_shoes', shoePairIdx: shoePairIdx ?? 0, label: 'zapatos', distance: dist, hit };
    }

    if (
      (interactable === 'closet_basket_teal' ||
       interactable === 'closet_basket_lime' ||
       interactable === 'closet_basket_kraft') &&
      dist <= maxReach
    ) {
      const which = interactable === 'closet_basket_teal'
        ? 'teal'
        : (interactable === 'closet_basket_lime' ? 'lime' : 'kraft');
      return {
        kind: 'closet_basket',
        which,
        label: basketGoal[which] > 0.5 ? 'guardar' : 'caja',
        distance: dist,
        hit
      };
    }

    // 1B. Liminal rest-of-house interactables (minimalist Spanish 1–2 word cues)
    if (interactable && interactable.startsWith('house_') && dist <= (interactable === 'house_sunflowers' ? 260 : 230)) {
      const hLights = arch.house?.getLightsState?.() || {};
      const HOUSE_LABELS = {
        house_rocker: 'mecedora · G mecer',
        house_front_door: 'puerta calle',
        house_curtain_sala: houseSalaCurtainGoal > 0.5 ? 'cerrar cortina' : 'abrir cortina',
        house_sunflowers: 'girasoles',
        house_coffee_table: 'mesa centro',
        house_switch_sala: hLights.sala ? 'apagar sala' : 'luz sala',
        house_switch_kitchen: hLights.kitchen ? 'apagar cocina' : 'luz cocina',
        house_switch_laundry: hLights.laundry ? 'apagar pasillo' : 'luz pasillo',
        house_switch_bath: hLights.bath ? 'apagar baño' : 'luz baño',
        house_fridge: houseFridgeGoal > 0.5 ? 'cerrar nevera' : 'abrir nevera',
        house_stove: houseStoveOn ? 'apagar estufa' : 'estufa',
        house_kitchen_sink: houseKitchenSinkOn ? 'cerrar llave' : 'llave cocina',
        house_microwave: 'microondas',
        house_room2_door: houseRoom2Goal > 0.5 ? 'cerrar cuarto 1' : 'entreabrir cuarto 1',
        house_bath_door: houseBathDoorGoal > 0.5 ? 'cerrar baño' : 'abrir baño',
        house_bath_sink: houseBathSinkOn ? 'cerrar llave' : 'lavamanos',
        house_bath_shower: houseShowerOn ? 'cerrar ducha' : 'ducha',
        house_shower_door: houseShowerDoorGoal > 0.5 ? 'cerrar acrílico' : 'correr acrílico',
        house_bath_toilet: 'descargar',
        house_bath_mirror: 'espejo',
        house_patio_door: housePatioGoal > 0.5 ? 'cerrar patio' : 'abrir patio',
        house_room3_curtain: 'cortina cuarto 3',
        house_washer: houseWasherOn ? 'pausar lavadora' : 'lavadora',
        house_laundry_basket: 'canasta',
        house_laundry_clothes: 'ropa colgada',
        house_patio_clothes: 'ropa patio',
        house_trash_bin: houseTrashGoal > 0.5 ? 'cerrar basura' : 'caneca basura',
        house_water_tank: 'tanque agua',
        house_batea_faucet: houseBateaFaucetOn ? 'cerrar batea' : 'llave batea',
        house_brooms: 'escobas'
      };
      return {
        kind: interactable,
        label: HOUSE_LABELS[interactable] ?? '',
        mobileLabel: interactable === 'house_rocker' ? 'mecedora' : undefined,
        hasSecondaryMove: interactable === 'house_rocker',
        garmentIdx,
        basketIdx,
        distance: dist,
        hit
      };
    }

    if (!itemRef) return null;

    // 2. Sliding Closet Doors (independent left & right leaves!)
    if (itemRef.isClosetDoor && dist <= maxReach) {
      let side = closetLeaf;
      if (!side) {
        const localPt = itemRef.group.worldToLocal(hit.point.clone());
        side = localPt.x <= 0 ? 'left' : 'right';
      }
      const curGoal = closetGoals.get(itemRef) || {
        left: itemRef.doorOpenLeft || 0,
        right: itemRef.doorOpenRight || 0
      };
      const isOpen = side === 'left' ? curGoal.left > 0.5 : curGoal.right > 0.5;
      return {
        kind: 'closet_door',
        item: itemRef,
        side,
        label: side === 'left'
          ? (isOpen ? 'cerrar izq.' : 'abrir izq.')
          : (isOpen ? 'cerrar der.' : 'abrir der.'),
        distance: dist,
        hit
      };
    }

    if (itemRef.isCurtain && dist <= maxReach) {
      const cur = curtainGoals.has(itemRef) ? curtainGoals.get(itemRef) : (itemRef.curtainOpen || 0);
      return {
        kind: 'curtain',
        item: itemRef,
        label: cur > 0.5 ? 'cerrar cortina' : 'abrir cortina',
        distance: dist,
        hit
      };
    }

    // 3. Standalone Rolling Ergonomic Chair
    if (itemRef.isChair && dist <= maxReach) {
      if (posture === 'DRAGGING_CHAIR') {
        return { kind: 'chair_drop', item: itemRef, label: 'soltar silla', distance: dist, hit };
      }
      if (!isSeated && !isInBed) {
        return {
          kind: 'chair',
          item: itemRef,
          label: 'sentarse · G mover',
          mobileLabel: 'sentarse',
          hasSecondaryMove: true,
          distance: dist,
          hit
        };
      }
      return null;
    }

    // 4. Red 61-Key Piano
    if (itemRef.isPiano && dist <= maxReach) {
      if (posture === 'PLAYING_PIANO') {
        if (interactablePart === 'piano_keybed') {
          const midi = typeof pianoMidi === 'number' ? pianoMidi : itemRef.getMidiFromWorldHit(hit.point);
          return {
            kind: 'piano_key_direct',
            item: itemRef,
            midi,
            label: midiToName(midi),
            distance: dist,
            hit
          };
        }
        return null;
      }
      return { kind: 'piano', item: itemRef, label: 'tocar piano', distance: dist, hit };
    }

    // 5. L-Desk PC Setup (Tower / Smart Speaker / Monitor / Speakers / Keyboard / Mouse / Power Strip / Mic / Headphones / Gamepad / Mug / Light Bar / MIDI 25)
    if (itemRef.id === 'desk' && dist <= maxReach) {
      if (interactablePart === 'pc_smart_speaker') {
        return { kind: 'pc_smart_speaker', item: itemRef, label: 'asistente', distance: dist, hit };
      }
      if (interactablePart === 'pc_tower') {
        return { kind: 'pc_tower', item: itemRef, label: itemRef.pcPowered ? 'apagar pc' : 'encender pc', distance: dist, hit };
      }
      if (interactablePart === 'pc_lightbar' && itemRef.deskSetup?.lightBar) {
        return { kind: 'pc_lightbar', item: itemRef, label: 'luz monitor', distance: dist, hit };
      }
      if (interactablePart === 'pc_midi' && itemRef.deskSetup?.midi25) {
        return { kind: 'pc_midi', item: itemRef, label: 'tocar midi', distance: dist, hit };
      }
      if (interactablePart === 'pc_speakers') {
        return { kind: 'pc_speakers', item: itemRef, label: 'parlantes', distance: dist, hit };
      }
      if (interactablePart === 'pc_keyboard') {
        return { kind: 'pc_keyboard', item: itemRef, label: 'teclado', distance: dist, hit };
      }
      if (interactablePart === 'pc_mouse') {
        return { kind: 'pc_mouse', item: itemRef, label: 'mouse', distance: dist, hit };
      }
      if (interactablePart === 'pc_powerstrip') {
        return { kind: 'pc_powerstrip', item: itemRef, label: 'regleta', distance: dist, hit };
      }
      if (interactablePart === 'pc_mic') {
        return { kind: 'pc_mic', item: itemRef, label: 'micrófono', distance: dist, hit };
      }
      if (interactablePart === 'pc_headphones') {
        return { kind: 'pc_headphones', item: itemRef, label: 'audífonos', distance: dist, hit };
      }
      if (interactablePart === 'pc_gamepad') {
        return { kind: 'pc_gamepad', item: itemRef, label: 'control', distance: dist, hit };
      }
      if (interactablePart === 'pc_mug') {
        return { kind: 'pc_mug', item: itemRef, label: 'taza', distance: dist, hit };
      }
      if (interactablePart === 'pc_monitor') {
        return { kind: 'pc_monitor', item: itemRef, label: itemRef.pcPowered ? 'pantalla pc' : 'encender pc', distance: dist, hit };
      }
      return null;
    }

    // 6. Double Bed (throw cushion fluff OR full POV lie-down!)
    if (itemRef.isBed && dist <= maxReach && !isInBed && posture !== 'DRAGGING_CHAIR') {
      if (interactablePart === 'bed_cushion') {
        return { kind: 'bed_cushion', item: itemRef, label: 'cojín', distance: dist, hit };
      }
      return { kind: 'bed', item: itemRef, label: 'acostarse', distance: dist, hit };
    }

    // 7. 32" Wall TV (also reachable from bed like a remote!)
    if (itemRef.id === 'tv' && dist <= (isInBed ? 440 : 280)) {
      return {
        kind: 'tv',
        item: itemRef,
        label: itemRef.tvChannel === 'off' ? 'tv' : `tv · ${itemRef.tvChannel}`,
        distance: dist,
        hit
      };
    }

    // 8. Acoustic / Electric Guitars
    if (itemRef.isGuitar && dist <= maxReach) {
      return { kind: 'guitar', item: itemRef, label: 'rasguear', distance: dist, hit };
    }

    // 9. Any lamp / sconce / LED bar from catalog
    if (itemRef.hasLight && itemRef.toggleLight && dist <= (isInBed ? 380 : maxReach)) {
      return { kind: 'lamp', item: itemRef, label: itemRef.lightEnabled ? 'apagar luz' : 'lámpara', distance: dist, hit };
    }

    return null;
  }

  function raycastAt(ndcVec, fpState) {
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndcVec, camera);

    // 1. Compute nearest solid architectural wall / ceiling / partition hit to block clicks through walls!
    const occluders = getWallOccluders();
    const wallHits = raycaster.intersectObjects(occluders, false);
    let nearestWallDist = 445;
    for (let i = 0; i < wallHits.length; i++) {
      const wh = wallHits[i];
      if (!isObjectHierarchyVisible(wh.object)) continue;
      if (wh.distance < nearestWallDist) {
        nearestWallDist = wh.distance;
        break;
      }
    }

    // 2. Raycast against interactables & furniture, rejecting anything behind a solid wall (+2.5 cm grace for flush switches/mirrors)
    const targets = collectRaycastTargets();
    const hits = raycaster.intersectObjects(targets, true);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.object.visible) continue;
      if (h.object.userData?.isContactShadow) continue;
      if (h.distance > 445 || h.distance > nearestWallDist + 2.5) break;
      const candidate = classifyHit(h, fpState);
      if (candidate) return candidate;
      // Stop on opaque furniture/door blockers so you can't click through a closed door or piece of furniture!
      if (h.distance < 215 && !h.object.material?.transparent) {
        return null;
      }
    }
    return null;
  }

  function inspectCenter(fpState) {
    return raycastAt(centerNdc, fpState);
  }

  function inspectScreenPoint(clientX, clientY, domElement, fpState) {
    const r = domElement.getBoundingClientRect();
    customNdc.x = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    customNdc.y = -((clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
    return raycastAt(customNdc, fpState);
  }

  // Trigger an interactable descriptor; returns action directive if FP posture should transition
  function trigger(target, { secondary = false } = {}) {
    if (!target) return null;
    audio.unlock();

    switch (target.kind) {
      case 'light_switch': {
        const nextOn = !areCeilingLightsOn();
        ceilingLightState.setFixture('back', { enabled: nextOn });
        ceilingLightState.setFixture('front', { enabled: nextOn });
        arch.setLightSwitchVisual(nextOn);
        audio.playLightSwitch(nextOn);
        onCeilingLightsChanged?.(nextOn);
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'room_door': {
        const opening = doorGoal < 0.5;
        doorGoal = opening ? 1 : 0;
        doorKnobAnim = 1.0;
        audio.playDoorSwing(opening);
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'mirror_self': {
        audio.playGlassTap();
        onMirrorTap?.();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'mirror_lanyard': {
        lanyardAmp = 0.34;
        audio.playKeyClick();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'hallway_art': {
        hwArtTilted = !hwArtTilted;
        audio.playRubberTap();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'closet_door_left': {
        builtInClosetGoal.left = builtInClosetGoal.left > 0.5 ? 0 : 1;
        audio.playClosetSlide();
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'closet_door_right': {
        builtInClosetGoal.right = builtInClosetGoal.right > 0.5 ? 0 : 1;
        audio.playClosetSlide();
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'closet_door_top': {
        const opening = builtInClosetGoal.top <= 0.5;
        builtInClosetGoal.top = opening ? 1 : 0;
        audio.playDoorSwing(opening);
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'closet_door': {
        const item = target.item;
        const entry = closetGoals.get(item) || {
          left: item.doorOpenLeft || 0,
          right: item.doorOpenRight || 0
        };
        if (target.side === 'left') {
          entry.left = entry.left > 0.5 ? 0 : 1;
        } else {
          entry.right = entry.right > 0.5 ? 0 : 1;
        }
        closetGoals.set(item, entry);
        audio.playClosetSlide();
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'curtain': {
        const item = target.item;
        const cur = curtainGoals.has(item) ? curtainGoals.get(item) : (item.curtainOpen || 0);
        curtainGoals.set(item, cur > 0.5 ? 0 : 1);
        audio.playBedRustle();
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'closet_led': {
        const st = arch.getSurfaceState();
        const nextOn = !st.closetLed?.enabled;
        arch.setClosetLed(nextOn, st.closetLed?.color || '#ffd28a');
        audio.playLightSwitch(nextOn);
        onLightsPoolChanged?.();
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'closet_shirts': {
        shirtSwayAmp = 0.24;
        shirtFocusIdx = target.garmentIdx ?? 6;
        audio.playHangerClink();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'closet_folded': {
        foldedPatT = 0.01;
        audio.playBedRustle();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'closet_shoes': {
        shoeNudges.set(target.shoePairIdx ?? 0, 0.01);
        audio.playRubberTap();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'closet_basket': {
        const w = target.which;
        basketGoal[w] = basketGoal[w] > 0.5 ? 0 : 1;
        audio.playCardboardRustle();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_rocker': {
        if (secondary) {
          houseRockerAmp = Math.min(0.18, houseRockerAmp + 0.12);
          audio.playRockerMotion(0.75);
          onVisualChange?.(false);
          return { handled: true };
        }
        return { handled: true, postureCommand: 'SIT_ROCKER' };
      }

      case 'house_front_door': {
        houseFrontDoorRattleT = 0.01;
        audio.playAluminumRattle();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_curtain_sala': {
        houseSalaCurtainGoal = houseSalaCurtainGoal > 0.5 ? 0 : 1;
        audio.playCurtainRustle();
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'house_sunflowers': {
        houseSunflowersTilted = !houseSunflowersTilted;
        audio.playHollowTap();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_coffee_table': {
        audio.playGlassTap();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_switch_sala':
      case 'house_switch_kitchen':
      case 'house_switch_laundry':
      case 'house_switch_bath': {
        const house = arch.house;
        if (house) {
          const which = target.kind.replace('house_switch_', '');
          const cur = house.getLightsState()[which];
          house.setRoomLight(which, !cur);
          audio.playLightSwitch(!cur);
          onVisualChange?.(true);
        }
        return { handled: true };
      }

      case 'house_fridge': {
        const opening = houseFridgeGoal < 0.5;
        houseFridgeGoal = opening ? 1 : 0;
        audio.playFridgeDoor(opening);
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'house_stove': {
        houseStoveOn = !houseStoveOn;
        arch.house?.setStoveOn(houseStoveOn, 0);
        audio.playStoveSpark(houseStoveOn);
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_kitchen_sink': {
        houseKitchenSinkOn = !houseKitchenSinkOn;
        arch.house?.setKitchenSinkOn(houseKitchenSinkOn, 0);
        audio.playKeyClick();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_microwave': {
        houseMicrowaveGlowT = 1.0;
        audio.playMicrowaveBeep();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_room2_door': {
        const opening = houseRoom2Goal < 0.5;
        houseRoom2Goal = opening ? 1 : 0;
        audio.playDoorSwing(opening);
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_bath_door': {
        const opening = houseBathDoorGoal < 0.5;
        houseBathDoorGoal = opening ? 1 : 0;
        audio.playDoorSwing(opening);
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'house_bath_sink': {
        houseBathSinkOn = !houseBathSinkOn;
        arch.house?.setBathSinkOn(houseBathSinkOn, 0);
        audio.playKeyClick();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_bath_shower': {
        houseShowerOn = !houseShowerOn;
        arch.house?.setShowerOn(houseShowerOn, 0);
        audio.playKeyClick();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_shower_door': {
        const opening = houseShowerDoorGoal < 0.5;
        houseShowerDoorGoal = opening ? 1 : 0;
        audio.playClosetSlide ? audio.playClosetSlide(opening) : audio.playDoorSwing(opening);
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_bath_toilet': {
        audio.playToiletFlush();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_bath_mirror': {
        audio.playGlassTap();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_patio_door': {
        const opening = housePatioGoal < 0.5;
        housePatioGoal = opening ? 1 : 0;
        housePatioRattleT = 0.01;
        audio.playDoorSwing(opening);
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'house_room3_curtain': {
        houseRoom3BrushAmp = 0.95;
        audio.playCurtainRustle();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_washer': {
        houseWasherOn = !houseWasherOn;
        arch.house?.setWasherRunning?.(houseWasherOn, elapsedSec);
        audio.playUiBeep(houseWasherOn);
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_laundry_basket': {
        const idx = target.basketIdx ?? 0;
        houseBasketNudges.set(idx, 0.01);
        audio.playHollowTap?.();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_laundry_clothes': {
        houseLaundryClothesAmp = 0.24;
        houseLaundryClothesIdx = target.garmentIdx ?? 2;
        audio.playHangerClink();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_patio_clothes': {
        housePatioClothesAmp = 0.28;
        audio.playCurtainRustle();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_trash_bin': {
        const opening = houseTrashGoal < 0.5;
        houseTrashGoal = opening ? 1 : 0;
        audio.playHollowTap?.();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_water_tank': {
        audio.playWaterTankKnock?.();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_batea_faucet': {
        houseBateaFaucetOn = !houseBateaFaucetOn;
        arch.house?.setBateaFaucetOn?.(houseBateaFaucetOn, 0);
        audio.playKeyClick();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'house_brooms': {
        houseBroomsAmp = 0.14;
        audio.playHollowTap?.();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'chair': {
        return {
          handled: true,
          postureCommand: secondary ? 'DRAG_CHAIR' : 'SIT_CHAIR',
          item: target.item
        };
      }

      case 'chair_drop': {
        return {
          handled: true,
          postureCommand: 'DROP_CHAIR',
          item: target.item
        };
      }

      case 'piano': {
        return {
          handled: true,
          postureCommand: 'ENTER_PIANO',
          item: target.item
        };
      }

      case 'piano_key_direct': {
        playPianoNote(target.midi, true);
        setTimeout(() => playPianoNote(target.midi, false), 260);
        return { handled: true };
      }

      case 'pc_tower': {
        const nextOn = !target.item.pcPowered;
        target.item.setPcPower(nextOn);
        audio.playUiBeep(nextOn);
        onLightsPoolChanged?.();
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'pc_powerstrip': {
        const nextStrip = target.item.togglePowerStrip();
        if (!nextStrip) audio.setSpeakerMusic(false);
        audio.playLightSwitch(nextStrip);
        onLightsPoolChanged?.();
        onVisualChange?.(true);
        return { handled: true };
      }

      case 'pc_smart_speaker': {
        smartGlowT = 0.01;
        audio.playSmartChime();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_speakers': {
        if (target.item.stripPowered === false) {
          audio.playKeyClick();
          return { handled: true };
        }
        const playing = audio.toggleSpeakerMusic();
        if (!playing) target.item.setSpeakerPulse?.(0);
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_keyboard': {
        audio.playTypingBurst();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_mouse': {
        mouseNudgeT = 0.01;
        audio.playMouseClick();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_mic': {
        const muted = target.item.toggleMicMute();
        micNudgeAmp = 0.14;
        audio.playLightSwitch(!muted);
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_headphones': {
        hpSwingAmp = 0.26;
        audio.playRubberTap();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_gamepad': {
        gamepadPulseT = 0.01;
        audio.playGamepadBuzz();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_mug': {
        mugClinkT = 0.01;
        audio.playCeramicClink();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_monitor': {
        target.item.cyclePcApp();
        audio.playKeyClick();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_lightbar': {
        const on = target.item.toggleLightBarPower();
        audio.playLightSwitch(on);
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'pc_midi': {
        const scale = [60, 62, 64, 67, 69, 71, 72, 74, 76];
        const midi = scale[Math.floor(Math.random() * scale.length)];
        audio.noteOn(midi, 0.8);
        setTimeout(() => audio.noteOff(midi), 420);
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'bed_cushion': {
        cushionFluffT = 0.01;
        audio.playBedRustle();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'bed': {
        return {
          handled: true,
          postureCommand: 'LIE_BED',
          item: target.item
        };
      }

      case 'tv': {
        const ch = target.item.cycleTvChannel();
        audio.playUiBeep(ch !== 'off');
        onLightsPoolChanged?.();
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'ac_temp': {
        acTemp = acTemp >= 25 ? 18 : acTemp + 1;
        audio.playUiBeep(true);
        arch.setAcVisual({ on: true, temp: acTemp, flapAngle: 0.55 + Math.sin(acFlapPhase) * 0.28 });
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'ac_mabe': {
        acOn = !acOn;
        audio.playUiBeep(acOn);
        audio.setAcAmbience(acOn);
        arch.setAcVisual({ on: acOn, temp: acTemp, flapAngle: acOn ? 0.65 : 0.08 });
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'guitar': {
        audio.playGuitarStrum();
        const item = target.item;
        guitarShakes.set(item, { amp: 0.045, phase: 0, baseRotZ: item.group.rotation.z });
        onVisualChange?.(false);
        return { handled: true };
      }

      case 'lamp': {
        target.item.toggleLight();
        audio.playLightSwitch(target.item.lightEnabled);
        onLightsPoolChanged?.();
        onVisualChange?.(true);
        return { handled: true };
      }

      default:
        return null;
    }
  }

  // Piano helpers (shared by desktop keyboard, 3D key clicks & mobile touch keyboard)
  function playPianoNote(midi, down = true, velocity = 0.86) {
    const piano = getItemById('piano');
    if (down) {
      if (pressedKeys.has(midi)) return;
      pressedKeys.add(midi);
      audio.noteOn(midi, velocity);
      if (piano) {
        piano.pressKey3D(midi, true);
        piano.updateLcd(midiToName(midi), audio.getVoice().label, pianoOctave);
      }
      onVisualChange?.(false);
    } else {
      pressedKeys.delete(midi);
      audio.noteOff(midi);
      if (piano) piano.pressKey3D(midi, false);
      onVisualChange?.(false);
    }
  }

  function setPianoSustain(on) {
    audio.setSustain(on);
    const piano = getItemById('piano');
    if (piano) piano.setPedalDown(on);
    onVisualChange?.(false);
  }

  function setPianoOctave(oct) {
    pianoOctave = Math.max(2, Math.min(5, oct));
    const piano = getItemById('piano');
    if (piano) piano.updateLcd(`C${pianoOctave}`, audio.getVoice().label, pianoOctave);
    onVisualChange?.(false);
    return pianoOctave;
  }

  function getPianoOctave() {
    return pianoOctave;
  }

  function setPianoVoice(idxOrId) {
    const v = audio.setVoice(idxOrId);
    const piano = getItemById('piano');
    if (piano) piano.updateLcd(v.label, v.label, pianoOctave);
    audio.playKeyClick();
    onVisualChange?.(false);
    return v;
  }

  function releaseAllPianoKeys() {
    const piano = getItemById('piano');
    pressedKeys.forEach((m) => {
      if (piano) piano.pressKey3D(m, false);
    });
    pressedKeys.clear();
    audio.releaseAllNotes();
    if (piano) piano.setPedalDown(false);
  }

  function syncDoorGoal(t) {
    doorCur = t;
    doorGoal = t;
  }

  function syncBuiltInClosetGoals(state = {}) {
    if (!state || typeof state !== 'object') return;
    if (state.left !== undefined) {
      builtInClosetCur.left = state.left;
      builtInClosetGoal.left = state.left;
    }
    if (state.right !== undefined) {
      builtInClosetCur.right = state.right;
      builtInClosetGoal.right = state.right;
    }
    if (state.top !== undefined) {
      builtInClosetCur.top = state.top;
      builtInClosetGoal.top = state.top;
    }
  }

  // Per-frame smooth spring update; returns true if anything moved visually
  function update(dt, audioEnergy = 0.25, fpState = null) {
    const cdt = Math.min(0.1, Math.max(0.001, dt));
    elapsedSec += cdt;
    let dirty = false;

    const desk = getItemById('desk');
    const bed = getItemById('bed');
    const piano = getItemById('piano');

    // 0. Physical 3D piano key spring return/depression
    if (piano && piano.updatePianoKeys && piano.updatePianoKeys(cdt)) {
      dirty = true;
    }

    // 1. Entrance door smooth spring swing + doorknob twist
    if (Math.abs(doorGoal - doorCur) > 0.002) {
      const alpha = 1 - Math.exp(-7.5 * cdt);
      doorCur += (doorGoal - doorCur) * alpha;
      if (Math.abs(doorGoal - doorCur) < 0.004) doorCur = doorGoal;
      arch.setDoorOpen(doorCur);
      onDoorChanged?.(doorCur);
      dirty = true;
    }
    if (doorKnobAnim > 0.005) {
      doorKnobAnim = Math.max(0, doorKnobAnim - cdt * 3.8);
      arch.setDoorKnobTurn(Math.sin(doorKnobAnim * Math.PI));
      dirty = true;
    }

    // 1B. Built-in natural oak sliding closet doors & top hinged maletero flap
    let builtInMoved = false;
    const cdAlpha = 1 - Math.exp(-7.0 * cdt);
    if (Math.abs(builtInClosetGoal.left - builtInClosetCur.left) > 0.002) {
      builtInClosetCur.left += (builtInClosetGoal.left - builtInClosetCur.left) * cdAlpha;
      if (Math.abs(builtInClosetGoal.left - builtInClosetCur.left) < 0.004) builtInClosetCur.left = builtInClosetGoal.left;
      arch.setClosetDoorLeft?.(builtInClosetCur.left);
      builtInMoved = true;
    }
    if (Math.abs(builtInClosetGoal.right - builtInClosetCur.right) > 0.002) {
      builtInClosetCur.right += (builtInClosetGoal.right - builtInClosetCur.right) * cdAlpha;
      if (Math.abs(builtInClosetGoal.right - builtInClosetCur.right) < 0.004) builtInClosetCur.right = builtInClosetGoal.right;
      arch.setClosetDoorRight?.(builtInClosetCur.right);
      builtInMoved = true;
    }
    if (Math.abs(builtInClosetGoal.top - builtInClosetCur.top) > 0.002) {
      builtInClosetCur.top += (builtInClosetGoal.top - builtInClosetCur.top) * cdAlpha;
      if (Math.abs(builtInClosetGoal.top - builtInClosetCur.top) < 0.004) builtInClosetCur.top = builtInClosetGoal.top;
      arch.setClosetDoorTop?.(builtInClosetCur.top);
      builtInMoved = true;
    }
    if (builtInMoved) {
      onClosetChanged?.();
      dirty = true;
    }

    // 2. Independent closet sliding leaves
    closetGoals.forEach((goal, item) => {
      if (!item || !item.group || !item.group.parent) {
        closetGoals.delete(item);
        return;
      }
      const alpha = 1 - Math.exp(-6.8 * cdt);
      let moved = false;
      const curL = item.doorOpenLeft || 0;
      const curR = item.doorOpenRight || 0;
      if (Math.abs(goal.left - curL) > 0.002) {
        const nextL = Math.abs(goal.left - curL) < 0.005 ? goal.left : curL + (goal.left - curL) * alpha;
        item.setDoorLeftOpen(nextL);
        moved = true;
      }
      if (Math.abs(goal.right - curR) > 0.002) {
        const nextR = Math.abs(goal.right - curR) < 0.005 ? goal.right : curR + (goal.right - curR) * alpha;
        item.setDoorRightOpen(nextR);
        moved = true;
      }
      if (moved) {
        onClosetChanged?.(item);
        dirty = true;
      } else {
        closetGoals.delete(item);
      }
    });

    // 3. Curtain smooth slide
    curtainGoals.forEach((goal, item) => {
      if (!item || !item.group || !item.group.parent) {
        curtainGoals.delete(item);
        return;
      }
      const cur = item.curtainOpen || 0;
      if (Math.abs(goal - cur) > 0.003) {
        const alpha = 1 - Math.exp(-6.5 * cdt);
        const next = Math.abs(goal - cur) < 0.006 ? goal : cur + (goal - cur) * alpha;
        item.setCurtainOpen(next);
        dirty = true;
      } else {
        curtainGoals.delete(item);
      }
    });

    // 4. Closet hanging garments pendulum wave, pull-out lidded boxes, folded pat & sneaker nudges
    if (shirtSwayAmp > 0.002) {
      shirtSwayPhase += cdt * 9.0;
      shirtSwayAmp *= Math.exp(-2.4 * cdt);
      arch.setShirtSway(shirtSwayAmp, shirtSwayPhase, shirtFocusIdx);
      dirty = true;
    }
    ['teal', 'lime', 'kraft'].forEach((w) => {
      if (Math.abs(basketGoal[w] - basketCur[w]) > 0.003) {
        const alpha = 1 - Math.exp(-8.2 * cdt);
        basketCur[w] += (basketGoal[w] - basketCur[w]) * alpha;
        if (Math.abs(basketGoal[w] - basketCur[w]) < 0.006) basketCur[w] = basketGoal[w];
        arch.setBasketPull(w, basketCur[w]);
        dirty = true;
      }
    });
    if (foldedPatT > 0) {
      foldedPatT += cdt * 3.8;
      if (foldedPatT >= 1) {
        foldedPatT = 0;
        arch.setFoldedPat?.(0);
      } else {
        arch.setFoldedPat?.(foldedPatT);
      }
      dirty = true;
    }
    shoeNudges.forEach((val, idx) => {
      const next = val + cdt * 2.8;
      if (next >= 1) {
        shoeNudges.delete(idx);
        arch.setShoeNudge?.(idx, 0);
      } else {
        shoeNudges.set(idx, next);
        arch.setShoeNudge?.(idx, next);
      }
      dirty = true;
    });

    // 4B. Mirror lanyard pendulum & hallway framed art tilt
    if (lanyardAmp > 0.002) {
      lanyardPhase += cdt * 8.5;
      lanyardAmp *= Math.exp(-2.2 * cdt);
      arch.setLanyardSwing?.(Math.sin(lanyardPhase) * lanyardAmp);
      dirty = true;
    }
    const hwArtGoal = hwArtTilted ? 0.075 : 0.0;
    if (Math.abs(hwArtGoal - hwArtCur) > 0.001) {
      hwArtCur += (hwArtGoal - hwArtCur) * (1 - Math.exp(-10 * cdt));
      arch.setHallwayArtTilt?.(hwArtCur);
      dirty = true;
    }

    // 4C. Desk & bed micro-prop animations
    if (hpSwingAmp > 0.002 && desk) {
      hpSwingPhase += cdt * 10.5;
      hpSwingAmp *= Math.exp(-2.8 * cdt);
      desk.setHeadphonesSwing?.(Math.sin(hpSwingPhase) * hpSwingAmp);
      dirty = true;
    }
    if (micNudgeAmp > 0.002 && desk) {
      micNudgePhase += cdt * 12.0;
      micNudgeAmp *= Math.exp(-4.0 * cdt);
      desk.setMicNudge?.(Math.sin(micNudgePhase) * micNudgeAmp);
      dirty = true;
    }
    if (gamepadPulseT > 0 && desk) {
      gamepadPulseT += cdt * 3.2;
      if (gamepadPulseT >= 1) {
        gamepadPulseT = 0;
        desk.setGamepadPulse?.(0);
      } else {
        desk.setGamepadPulse?.(gamepadPulseT);
      }
      dirty = true;
    }
    if (smartGlowT > 0 && desk) {
      smartGlowT += cdt * 1.15;
      if (smartGlowT >= 1) {
        smartGlowT = 0;
        desk.setSmartSpeakerGlow?.(0);
      } else {
        desk.setSmartSpeakerGlow?.(smartGlowT);
      }
      dirty = true;
    }
    if (mouseNudgeT > 0 && desk) {
      mouseNudgeT += cdt * 4.5;
      if (mouseNudgeT >= 1) {
        mouseNudgeT = 0;
        desk.setMouseNudge?.(0);
      } else {
        desk.setMouseNudge?.(mouseNudgeT);
      }
      dirty = true;
    }
    if (mugClinkT > 0 && desk) {
      mugClinkT += cdt * 3.4;
      if (mugClinkT >= 1) {
        mugClinkT = 0;
        desk.setMugClink?.(0);
      } else {
        desk.setMugClink?.(mugClinkT);
      }
      dirty = true;
    }
    if (cushionFluffT > 0 && bed) {
      cushionFluffT += cdt * 3.5;
      if (cushionFluffT >= 1) {
        cushionFluffT = 0;
        bed.setCushionFluff?.(0);
      } else {
        bed.setCushionFluff?.(cushionFluffT);
      }
      dirty = true;
    }
    if (audio.isSpeakerMusicPlaying?.() && desk) {
      desk.setSpeakerPulse?.(audio.getSpeakerPulse());
      dirty = true;
    }

    // 5. Mabe AC oscillating louver flap
    if (acOn) {
      acFlapPhase += cdt * 0.85;
      const angle = 0.55 + Math.sin(acFlapPhase) * 0.28;
      arch.setAcVisual({ on: true, temp: acTemp, flapAngle: angle });
      dirty = true;
    }

    // 6. Subtle guitar strum resonance vibration
    guitarShakes.forEach((s, item) => {
      if (!item || !item.group) {
        guitarShakes.delete(item);
        return;
      }
      s.phase += cdt * 34;
      s.amp *= Math.exp(-5.5 * cdt);
      if (s.amp < 0.001) {
        item.group.rotation.z = s.baseRotZ;
        guitarShakes.delete(item);
      } else {
        item.group.rotation.z = s.baseRotZ + Math.sin(s.phase) * s.amp;
      }
      dirty = true;
    });

    // 7. Throttled live PC monitor & 32" TV screen animations (~15 Hz, skipped when player is outside bedroom!)
    const skipBedroomScreens = !!(fpState && fpState.zone !== 'bedroom' && (fpState.pos.x > 255 || fpState.pos.z > 375));
    if (!skipBedroomScreens) {
      liveScreenAccum += cdt;
      if (liveScreenAccum >= 0.066) {
        liveScreenAccum = 0;
        const effAudio = Math.max(audioEnergy, audio.getSpeakerPulse?.() || 0);
        if (desk && desk.updatePcScreen && desk.updatePcScreen(elapsedSec, effAudio)) {
          dirty = true;
        }
        const tv = getItemById('tv');
        if (tv && tv.updateTvScreen && tv.updateTvScreen(elapsedSec, effAudio)) {
          dirty = true;
        }
      }
    }

    // 8. Liminal Rest-of-House springs, curtains, fridge, bathroom door, rocker & irregular shower drip
    const house = arch.house;
    if (house && house.isVisible()) {
      // Sala orange curtain spring
      if (Math.abs(houseSalaCurtainGoal - houseSalaCurtainCur) > 0.002) {
        houseSalaCurtainCur += (houseSalaCurtainGoal - houseSalaCurtainCur) * (1 - Math.exp(-6.5 * cdt));
        if (Math.abs(houseSalaCurtainGoal - houseSalaCurtainCur) < 0.003) houseSalaCurtainCur = houseSalaCurtainGoal;
        house.setSalaCurtain(houseSalaCurtainCur, Math.sin(elapsedSec * 0.8));
        dirty = true;
      }

      // Cuarto 3 yellow curtain brush decay
      if (houseRoom3BrushAmp > 0.004) {
        houseRoom3BrushPhase += cdt * 4.4;
        houseRoom3BrushAmp *= Math.exp(-1.7 * cdt);
        if (houseRoom3BrushAmp <= 0.004) houseRoom3BrushAmp = 0;
        house.setRoom3Curtain(Math.sin(elapsedSec * 0.7), Math.sin(houseRoom3BrushPhase) * houseRoom3BrushAmp);
        dirty = true;
      }

      // White aluminum front door rattle
      if (houseFrontDoorRattleT > 0) {
        houseFrontDoorRattleT += cdt * 2.8;
        if (houseFrontDoorRattleT >= 1) {
          houseFrontDoorRattleT = 0;
          house.setFrontDoorRattle(0);
        } else {
          house.setFrontDoorRattle(houseFrontDoorRattleT);
        }
        dirty = true;
      }

      // Antique sunflowers painting subtle tilt
      const sfGoal = houseSunflowersTilted ? 0.045 : 0;
      if (Math.abs(sfGoal - houseSunflowersCur) > 0.0008) {
        houseSunflowersCur += (sfGoal - houseSunflowersCur) * (1 - Math.exp(-8.0 * cdt));
        if (Math.abs(sfGoal - houseSunflowersCur) < 0.001) houseSunflowersCur = sfGoal;
        house.setSunflowersTilt(houseSunflowersCur);
        dirty = true;
      }

      // Refrigerator door spring
      if (Math.abs(houseFridgeGoal - houseFridgeCur) > 0.002) {
        houseFridgeCur += (houseFridgeGoal - houseFridgeCur) * (1 - Math.exp(-7.5 * cdt));
        if (Math.abs(houseFridgeGoal - houseFridgeCur) < 0.003) houseFridgeCur = houseFridgeGoal;
        house.setFridgeOpen(houseFridgeCur);
        dirty = true;
      }

      // Microwave brief warm glow
      if (houseMicrowaveGlowT > 0) {
        houseMicrowaveGlowT = Math.max(0, houseMicrowaveGlowT - cdt * 0.45);
        house.setMicrowaveGlow(houseMicrowaveGlowT);
        dirty = true;
      }

      // Cuarto 2 ajar crack (~18 deg max)
      if (Math.abs(houseRoom2Goal - houseRoom2Cur) > 0.002) {
        houseRoom2Cur += (houseRoom2Goal - houseRoom2Cur) * (1 - Math.exp(-6.5 * cdt));
        if (Math.abs(houseRoom2Goal - houseRoom2Cur) < 0.003) houseRoom2Cur = houseRoom2Goal;
        house.setRoom2DoorOpen(houseRoom2Cur);
        dirty = true;
      }

      // Bathroom full-swing door
      if (Math.abs(houseBathDoorGoal - houseBathDoorCur) > 0.002) {
        houseBathDoorCur += (houseBathDoorGoal - houseBathDoorCur) * (1 - Math.exp(-7.2 * cdt));
        if (Math.abs(houseBathDoorGoal - houseBathDoorCur) < 0.003) houseBathDoorCur = houseBathDoorGoal;
        house.setBathDoorOpen(houseBathDoorCur);
        dirty = true;
      }

      // Bathroom sliding acrylic shower door
      if (Math.abs(houseShowerDoorGoal - houseShowerDoorCur) > 0.002) {
        houseShowerDoorCur += (houseShowerDoorGoal - houseShowerDoorCur) * (1 - Math.exp(-7.8 * cdt));
        if (Math.abs(houseShowerDoorGoal - houseShowerDoorCur) < 0.003) houseShowerDoorCur = houseShowerDoorGoal;
        house.setShowerDoorOpen?.(houseShowerDoorCur);
        dirty = true;
      }

      // Patio black aluminum door slight crack + rattle
      if (Math.abs(housePatioGoal - housePatioCur) > 0.002 || housePatioRattleT > 0) {
        housePatioCur += (housePatioGoal - housePatioCur) * (1 - Math.exp(-7.0 * cdt));
        if (Math.abs(housePatioGoal - housePatioCur) < 0.003) housePatioCur = housePatioGoal;
        let r = 0;
        if (housePatioRattleT > 0) {
          housePatioRattleT += cdt * 3.0;
          if (housePatioRattleT >= 1) housePatioRattleT = 0;
          else r = Math.sin(housePatioRattleT * Math.PI * 4) * (1 - housePatioRattleT);
        }
        house.setPatioDoorOpen(housePatioCur, r);
        dirty = true;
      }

      // Patio dark-green trash bin lid spring
      if (Math.abs(houseTrashGoal - houseTrashCur) > 0.002) {
        houseTrashCur += (houseTrashGoal - houseTrashCur) * (1 - Math.exp(-8.5 * cdt));
        if (Math.abs(houseTrashGoal - houseTrashCur) < 0.003) houseTrashCur = houseTrashGoal;
        house.setTrashLidOpen?.(houseTrashCur);
        dirty = true;
      }

      // Laundry hallway hanging clothes pendulum wave
      if (houseLaundryClothesAmp > 0.002) {
        houseLaundryClothesPhase += cdt * 8.2;
        houseLaundryClothesAmp *= Math.exp(-2.1 * cdt);
        if (houseLaundryClothesAmp <= 0.002) houseLaundryClothesAmp = 0;
        house.setLaundryClothesSway?.(houseLaundryClothesAmp, houseLaundryClothesPhase, houseLaundryClothesIdx);
        dirty = true;
      }

      // Patio clotheslines brush sway
      if (housePatioClothesAmp > 0.002) {
        housePatioClothesPhase += cdt * 6.5;
        housePatioClothesAmp *= Math.exp(-1.9 * cdt);
        if (housePatioClothesAmp <= 0.002) housePatioClothesAmp = 0;
        const breezeNow = Math.sin(elapsedSec * 0.72) + Math.sin(elapsedSec * 1.35) * 0.35;
        house.setPatioLaundrySway?.(breezeNow, housePatioClothesAmp, housePatioClothesPhase);
        dirty = true;
      }

      // Patio wall brooms & mops sway
      if (houseBroomsAmp > 0.002) {
        houseBroomsPhase += cdt * 9.5;
        houseBroomsAmp *= Math.exp(-2.8 * cdt);
        if (houseBroomsAmp <= 0.002) houseBroomsAmp = 0;
        house.setBroomsSway?.(houseBroomsAmp, houseBroomsPhase);
        dirty = true;
      }

      // Laundry woven baskets gentle wobble nudge
      houseBasketNudges.forEach((val, idx) => {
        const next = val + cdt * 2.6;
        if (next >= 1) {
          houseBasketNudges.delete(idx);
          house.setBasketNudge?.(idx, 0);
        } else {
          houseBasketNudges.set(idx, next);
          house.setBasketNudge?.(idx, next);
        }
        dirty = true;
      });

      // Empty rocking chair dampened rocking (when player is NOT seated in it)
      if (fpState?.posture !== 'SEATED_ROCKER' && houseRockerAmp > 0.002) {
        houseRockerPhase += cdt * 2.75;
        houseRockerAmp *= Math.exp(-0.62 * cdt);
        if (houseRockerAmp <= 0.002) {
          houseRockerAmp = 0;
          house.setRockerAngle(0);
        } else {
          const ang = Math.sin(houseRockerPhase) * houseRockerAmp;
          house.setRockerAngle(ang);
          if (Math.abs(Math.cos(houseRockerPhase)) > 0.96 && houseRockerAmp > 0.025) {
            audio.playRockerMotion?.(houseRockerAmp * 4.5);
          }
        }
        dirty = true;
      }

      // Active stove flame flicker / running water streams / washing machine vibration
      if (houseStoveOn) {
        house.setStoveOn(true, Math.sin(elapsedSec * 24) * 0.5 + 0.5);
        dirty = true;
      }
      if (houseKitchenSinkOn) {
        house.setKitchenSinkOn(true, Math.sin(elapsedSec * 28));
        dirty = true;
      }
      if (houseBathSinkOn) {
        house.setBathSinkOn(true, Math.sin(elapsedSec * 30));
        dirty = true;
      }
      if (houseShowerOn) {
        house.setShowerOn(true, Math.sin(elapsedSec * 22) * 0.5 + 0.5);
        dirty = true;
      }
      if (houseBateaFaucetOn) {
        house.setBateaFaucetOn?.(true, Math.sin(elapsedSec * 29));
        dirty = true;
      }
      if (houseWasherOn) {
        house.setWasherRunning?.(true, elapsedSec);
        dirty = true;
      }

      // Irregular bathroom shower drip (visual droplet + 3D spatialized audio drop!)
      if (!houseShowerOn) {
        if (houseDripFallT >= 0) {
          houseDripFallT += cdt * 2.15;
          if (houseDripFallT >= 1) {
            houseDripFallT = -1;
            house.setDripDropProgress(-1);
            if (fpState?.pos) {
              audio.playBathDripSpatial?.(
                fpState.pos.x,
                fpState.pos.z,
                fpState.yaw || 0,
                doorCur,
                houseBathDoorCur,
                fpState.zone || 'sala'
              );
            }
          } else {
            house.setDripDropProgress(houseDripFallT);
          }
          dirty = true;
        } else {
          houseDripTimer -= cdt;
          if (houseDripTimer <= 0) {
            houseDripFallT = 0.01;
            houseDripTimer = 2.6 + Math.random() * 3.1;
          }
        }
      } else if (houseDripFallT >= 0) {
        houseDripFallT = -1;
        house.setDripDropProgress(-1);
      }

      // Ultra-subtle ambient draft sway on curtains & patio cloth (paced gently so slow GPUs stay snappy)
      houseAmbientTick += cdt;
      if (houseAmbientTick >= 0.14) {
        houseAmbientTick = 0;
        const breeze = Math.sin(elapsedSec * 0.72) + Math.sin(elapsedSec * 1.35) * 0.35;
        house.setSalaCurtain(houseSalaCurtainCur, breeze);
        if (houseRoom3BrushAmp <= 0.004) house.setRoom3Curtain(breeze, 0);
        if (housePatioClothesAmp <= 0.002) house.setPatioLaundrySway(breeze);
      }
    }

    return dirty;
  }

  function kickRocker(amp = 0.09, startPhase = 0) {
    houseRockerAmp = Math.max(houseRockerAmp, amp);
    houseRockerPhase = startPhase;
  }

  function getHouseLiveState() {
    return {
      fridgeOpen: houseFridgeCur,
      salaCurtainOpen: houseSalaCurtainCur,
      patioDoorOpen: housePatioCur,
      bathDoorOpen: houseBathDoorCur,
      room2DoorOpen: houseRoom2Cur,
      kitchenSinkOn: houseKitchenSinkOn,
      bathSinkOn: houseBathSinkOn,
      showerOn: houseShowerOn,
      bateaFaucetOn: houseBateaFaucetOn,
      washerOn: houseWasherOn,
      stoveOn: houseStoveOn
    };
  }

  return {
    inspectCenter,
    inspectScreenPoint,
    trigger,
    update,
    syncDoorGoal,
    syncBuiltInClosetGoals,
    syncSwitchFromCeilingState,
    playPianoNote,
    setPianoSustain,
    setPianoOctave,
    getPianoOctave,
    setPianoVoice,
    releaseAllPianoKeys,
    kickRocker,
    getHouseLiveState,
    getDoorOpen: () => doorCur,
    getAcState: () => ({ on: acOn, temp: acTemp })
  };
}
