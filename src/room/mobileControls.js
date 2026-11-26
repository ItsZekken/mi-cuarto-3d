// =============================================================================
// MOBILE TOUCH CONTROLS — Ultra-Minimal Multi-Touch First-Person & Piano Strip
// - Invisible left-half floating analog thumbstick (hairline appears on touch)
// - Independent right-half lookpad + quick tap-to-interact
// - Minimal multi-touch piano overlay shown ONLY while playing the piano
// =============================================================================

import { PIANO_VOICES } from './interactiveAudio.js';

const TOUCH_PIANO_WHITE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];
const TOUCH_PIANO_BLACK = [
  { semi: 1,  afterWhite: 0 },
  { semi: 3,  afterWhite: 1 },
  { semi: 6,  afterWhite: 3 },
  { semi: 8,  afterWhite: 4 },
  { semi: 10, afterWhite: 5 },
  { semi: 13, afterWhite: 7 },
  { semi: 15, afterWhite: 8 },
  { semi: 18, afterWhite: 10 },
  { semi: 20, afterWhite: 11 },
  { semi: 22, afterWhite: 12 }
];

export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.innerWidth < 768;
}

export function createMobileTouchControls({
  touchLayerEl,
  pianoDockEl,
  onStickChange,
  onLookDelta,
  onTapWorld,
  onPianoNote,
  onPianoOctaveStep,
  onPianoVoiceCycle,
  onPianoSustainToggle,
  onPianoExit
}) {
  let enabled = false;
  let pianoVisible = false;
  let baseOctave = 4;
  let sustainOn = false;
  let voiceIdx = 0;

  // Floating hairline joystick visuals inside touchLayerEl
  const stickBase = document.createElement('div');
  stickBase.className = 'fp-stick-ring';
  const stickKnob = document.createElement('div');
  stickKnob.className = 'fp-stick-dot';
  stickBase.appendChild(stickKnob);
  if (touchLayerEl) touchLayerEl.appendChild(stickBase);

  let stickPointerId = null;
  let stickOriginX = 0;
  let stickOriginY = 0;
  const STICK_MAX_R = 46;

  let lookPointerId = null;
  let lookLastX = 0;
  let lookLastY = 0;
  let lookDownX = 0;
  let lookDownY = 0;
  let lookDownTime = 0;

  function resetStick() {
    stickPointerId = null;
    stickBase.classList.remove('active');
    stickKnob.style.transform = 'translate(-50%, -50%)';
    onStickChange?.(0, 0);
  }

  function resetAllTouches() {
    resetStick();
    lookPointerId = null;
  }

  function onTouchPointerDown(e) {
    if (!enabled || pianoVisible) return;
    if (e.target && e.target.closest && e.target.closest('button, .fp-tappable')) return;
    const rect = touchLayerEl.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const isLeftZone = relX < rect.width * 0.44;

    if (isLeftZone && stickPointerId === null) {
      e.preventDefault();
      stickPointerId = e.pointerId;
      stickOriginX = e.clientX;
      stickOriginY = e.clientY;
      stickBase.style.left = `${stickOriginX}px`;
      stickBase.style.top = `${stickOriginY}px`;
      stickBase.classList.add('active');
      stickKnob.style.transform = 'translate(-50%, -50%)';
      try { touchLayerEl.setPointerCapture(e.pointerId); } catch (_) {}
      return;
    }

    if (!isLeftZone && lookPointerId === null) {
      e.preventDefault();
      lookPointerId = e.pointerId;
      lookLastX = e.clientX;
      lookLastY = e.clientY;
      lookDownX = e.clientX;
      lookDownY = e.clientY;
      lookDownTime = performance.now();
      try { touchLayerEl.setPointerCapture(e.pointerId); } catch (_) {}
    }
  }

  function onTouchPointerMove(e) {
    if (!enabled) return;

    if (e.pointerId === stickPointerId) {
      e.preventDefault();
      const dx = e.clientX - stickOriginX;
      const dy = e.clientY - stickOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(STICK_MAX_R, dist);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;
      stickKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
      const norm = clamped / STICK_MAX_R;
      const curved = norm < 0.08 ? 0 : Math.pow(norm, 1.25);
      onStickChange?.((Math.cos(angle) * curved), (-Math.sin(angle) * curved));
      return;
    }

    if (e.pointerId === lookPointerId) {
      e.preventDefault();
      const dx = e.clientX - lookLastX;
      const dy = e.clientY - lookLastY;
      lookLastX = e.clientX;
      lookLastY = e.clientY;
      if (dx !== 0 || dy !== 0) {
        onLookDelta?.(dx, dy);
      }
    }
  }

  function onTouchPointerUp(e) {
    if (e.pointerId === stickPointerId) {
      resetStick();
      try { touchLayerEl.releasePointerCapture(e.pointerId); } catch (_) {}
      return;
    }

    if (e.pointerId === lookPointerId) {
      const elapsed = performance.now() - lookDownTime;
      const moved = Math.hypot(e.clientX - lookDownX, e.clientY - lookDownY);
      lookPointerId = null;
      try { touchLayerEl.releasePointerCapture(e.pointerId); } catch (_) {}
      if (enabled && !pianoVisible && elapsed < 260 && moved < 14) {
        onTapWorld?.(e.clientX, e.clientY);
      }
    }
  }

  if (touchLayerEl) {
    touchLayerEl.addEventListener('pointerdown', onTouchPointerDown, { passive: false });
    touchLayerEl.addEventListener('pointermove', onTouchPointerMove, { passive: false });
    touchLayerEl.addEventListener('pointerup', onTouchPointerUp);
    touchLayerEl.addEventListener('pointercancel', onTouchPointerUp);
  }

  // ---------------------------------------------------------------------------
  // ULTRA-MINIMAL MULTI-TOUCH PIANO STRIP (Only shown during PLAYING_PIANO)
  // ---------------------------------------------------------------------------
  const activeKeyPointers = new Map(); // pointerId -> { midi, el }
  let octLabelEl = null;
  let voiceBtnEl = null;
  let sustainBtnEl = null;
  let keysWrapEl = null;

  function buildPianoDock() {
    if (!pianoDockEl) return;
    pianoDockEl.innerHTML = '';

    const bar = document.createElement('div');
    bar.className = 'fp-piano-mini-bar';

    const btnOctDown = document.createElement('button');
    btnOctDown.type = 'button';
    btnOctDown.className = 'fp-piano-txt-btn';
    btnOctDown.textContent = '−';
    btnOctDown.addEventListener('click', () => {
      const next = onPianoOctaveStep?.(-1);
      if (typeof next === 'number') {
        baseOctave = next;
        renderPianoKeys();
      }
    });

    octLabelEl = document.createElement('span');
    octLabelEl.className = 'fp-piano-meta';
    octLabelEl.textContent = `C${baseOctave}`;

    const btnOctUp = document.createElement('button');
    btnOctUp.type = 'button';
    btnOctUp.className = 'fp-piano-txt-btn';
    btnOctUp.textContent = '+';
    btnOctUp.addEventListener('click', () => {
      const next = onPianoOctaveStep?.(1);
      if (typeof next === 'number') {
        baseOctave = next;
        renderPianoKeys();
      }
    });

    voiceBtnEl = document.createElement('button');
    voiceBtnEl.type = 'button';
    voiceBtnEl.className = 'fp-piano-txt-btn';
    voiceBtnEl.textContent = PIANO_VOICES[voiceIdx].label.toLowerCase();
    voiceBtnEl.addEventListener('click', () => {
      const v = onPianoVoiceCycle?.();
      if (v && v.label) voiceBtnEl.textContent = v.label.toLowerCase();
    });

    sustainBtnEl = document.createElement('button');
    sustainBtnEl.type = 'button';
    sustainBtnEl.className = 'fp-piano-txt-btn';
    sustainBtnEl.textContent = 'sustain';
    sustainBtnEl.addEventListener('click', () => {
      sustainOn = !sustainOn;
      sustainBtnEl.classList.toggle('on', sustainOn);
      onPianoSustainToggle?.(sustainOn);
    });

    const btnExit = document.createElement('button');
    btnExit.type = 'button';
    btnExit.className = 'fp-piano-txt-btn exit';
    btnExit.textContent = 'listo';
    btnExit.addEventListener('click', () => onPianoExit?.());

    bar.append(btnOctDown, octLabelEl, btnOctUp, voiceBtnEl, sustainBtnEl, btnExit);

    keysWrapEl = document.createElement('div');
    keysWrapEl.className = 'fp-piano-keys';
    pianoDockEl.append(bar, keysWrapEl);
    renderPianoKeys();
  }

  function releasePointerKey(pointerId) {
    const rec = activeKeyPointers.get(pointerId);
    if (!rec) return;
    activeKeyPointers.delete(pointerId);
    rec.el.classList.remove('down');
    onPianoNote?.(rec.midi, false);
  }

  function renderPianoKeys() {
    if (!keysWrapEl) return;
    activeKeyPointers.forEach((_, pid) => releasePointerKey(pid));
    keysWrapEl.innerHTML = '';
    if (octLabelEl) octLabelEl.textContent = `C${baseOctave}`;

    const baseMidi = (baseOctave + 1) * 12; // C4 = 60
    const whiteCount = TOUCH_PIANO_WHITE.length;

    TOUCH_PIANO_WHITE.forEach((semi) => {
      const midi = baseMidi + semi;
      const keyEl = document.createElement('div');
      keyEl.className = 'fp-pkey white';
      keyEl.dataset.midi = String(midi);
      bindKeyTouch(keyEl, midi);
      keysWrapEl.appendChild(keyEl);
    });

    TOUCH_PIANO_BLACK.forEach(({ semi, afterWhite }) => {
      const midi = baseMidi + semi;
      const keyEl = document.createElement('div');
      keyEl.className = 'fp-pkey black';
      keyEl.dataset.midi = String(midi);
      keyEl.style.left = `${((afterWhite + 1) / whiteCount) * 100}%`;
      bindKeyTouch(keyEl, midi);
      keysWrapEl.appendChild(keyEl);
    });
  }

  function bindKeyTouch(el, midi) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeKeyPointers.has(e.pointerId)) releasePointerKey(e.pointerId);
      el.classList.add('down');
      activeKeyPointers.set(e.pointerId, { midi, el });
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      onPianoNote?.(midi, true);
    });
    const endFn = (e) => {
      releasePointerKey(e.pointerId);
    };
    el.addEventListener('pointerup', endFn);
    el.addEventListener('pointercancel', endFn);
  }

  buildPianoDock();

  function setEnabled(on) {
    enabled = !!on;
    if (touchLayerEl) touchLayerEl.classList.toggle('hidden', !enabled);
    if (!enabled) {
      resetAllTouches();
      setPianoVisible(false);
    }
  }

  function setPianoVisible(show, { octave, voiceLabel } = {}) {
    pianoVisible = !!show;
    if (typeof octave === 'number' && octave !== baseOctave) {
      baseOctave = octave;
      renderPianoKeys();
    }
    if (voiceLabel && voiceBtnEl) {
      voiceBtnEl.textContent = voiceLabel.toLowerCase();
    }
    if (!pianoVisible) {
      activeKeyPointers.forEach((_, pid) => releasePointerKey(pid));
    }
    if (pianoDockEl) {
      pianoDockEl.classList.toggle('hidden', !pianoVisible);
    }
    if (touchLayerEl && enabled) {
      touchLayerEl.classList.toggle('piano-mode', pianoVisible);
    }
  }

  function dispose() {
    setEnabled(false);
    if (touchLayerEl) {
      touchLayerEl.removeEventListener('pointerdown', onTouchPointerDown);
      touchLayerEl.removeEventListener('pointermove', onTouchPointerMove);
      touchLayerEl.removeEventListener('pointerup', onTouchPointerUp);
      touchLayerEl.removeEventListener('pointercancel', onTouchPointerUp);
    }
  }

  return {
    setEnabled,
    setPianoVisible,
    resetAllTouches,
    dispose
  };
}
