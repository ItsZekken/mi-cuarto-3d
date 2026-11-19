// =============================================================================
// FASE 3 · ESTUDIO SENSORIAL
// 1. Luz Física Kelvin (Tanner Helland) + Control Independiente de Luminarias
// 2. Comparador A/B Split-Screen "Antes vs Después"
// 3. Motor Audio-Reactivo "Modo Vibe" (Sintetizador Lo-Fi Procedural + Micrófono)
// =============================================================================

const KELVIN_MIN = 1800;
const KELVIN_MAX = 7500;
const KELVIN_DEFAULT = 4200;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function toHexByte(n) {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
}

// =============================================================================
// 1. CONVERSIÓN FÍSICA KELVIN -> RGB / HEX (Algoritmo de Tanner Helland)
// =============================================================================

/**
 * Convierte una temperatura de color física en Kelvin [1800K..7500K] a RGB (0..255).
 * Referencias:
 *  - 2200K: Ámbar cálido tipo vela
 *  - 2700K: Incandescente cálido de dormitorio
 *  - 3500K: Blanco cálido suave
 *  - 4200K: LED empotrado neutro (por defecto del cuarto)
 *  - 5500K–6500K: Luz de día nítida / fría
 *
 * @param {number} kelvin
 * @returns {{ r: number, g: number, b: number }}
 */
export function kelvinToRGB(kelvin) {
  const k = Number.isFinite(Number(kelvin))
    ? clamp(Number(kelvin), KELVIN_MIN, KELVIN_MAX)
    : KELVIN_DEFAULT;

  const temp = k / 100;
  let r;
  let g;
  let b;

  // Canal Rojo
  if (temp <= 66) {
    r = 255;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
  }

  // Canal Verde
  if (temp <= 66) {
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
  } else {
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
  }

  // Canal Azul
  if (temp >= 66) {
    b = 255;
  } else if (temp <= 19) {
    b = 0;
  } else {
    b = 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  }

  return {
    r: clamp(Math.round(r), 0, 255),
    g: clamp(Math.round(g), 0, 255),
    b: clamp(Math.round(b), 0, 255)
  };
}

/**
 * Convierte una temperatura de color física en Kelvin [1800K..7500K] a string #rrggbb.
 *
 * @param {number} kelvin
 * @returns {string}
 */
export function kelvinToHex(kelvin) {
  const { r, g, b } = kelvinToRGB(kelvin);
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

// =============================================================================
// 2. ESTADO INDEPENDIENTE DE LUMINARIAS LED EMPOTRADAS (back & front)
// =============================================================================

const CEILING_MOOD_PRESETS = {
  natural: {
    back:  { enabled: true, intensity: 1.0,  kelvin: 4200, colorOverride: null },
    front: { enabled: true, intensity: 1.0,  kelvin: 4200, colorOverride: null }
  },
  calido: {
    back:  { enabled: true, intensity: 0.92, kelvin: 2700, colorOverride: null },
    front: { enabled: true, intensity: 0.92, kelvin: 2700, colorOverride: null }
  },
  noche: {
    back:  { enabled: true, intensity: 0.16, kelvin: 6200, colorOverride: null },
    front: { enabled: true, intensity: 0.16, kelvin: 6200, colorOverride: null }
  },
  rgb: {
    back:  { enabled: true, intensity: 0.85, kelvin: 6500, colorOverride: '#38bdf8' },
    front: { enabled: true, intensity: 0.85, kelvin: 6500, colorOverride: '#c084fc' }
  },
  dia: {
    back:  { enabled: true, intensity: 1.05, kelvin: 5600, colorOverride: null },
    front: { enabled: true, intensity: 1.05, kelvin: 5600, colorOverride: null }
  },
  estudio: {
    back:  { enabled: true, intensity: 1.0,  kelvin: 5200, colorOverride: null },
    front: { enabled: true, intensity: 1.05, kelvin: 5500, colorOverride: null }
  },
  lectura: {
    back:  { enabled: true, intensity: 0.82, kelvin: 3500, colorOverride: null },
    front: { enabled: true, intensity: 0.96, kelvin: 4500, colorOverride: null }
  },
  relax: {
    back:  { enabled: true, intensity: 0.48, kelvin: 2200, colorOverride: null },
    front: { enabled: true, intensity: 0.36, kelvin: 2700, colorOverride: null }
  },
  cine: {
    back:  { enabled: false, intensity: 0.0,  kelvin: 2400, colorOverride: null },
    front: { enabled: true,  intensity: 0.14, kelvin: 2200, colorOverride: null }
  }
};

function sanitizeFixture(raw, fallback) {
  const base = fallback || { enabled: true, intensity: 1.0, kelvin: KELVIN_DEFAULT, colorOverride: null };
  const src = raw && typeof raw === 'object' ? raw : {};
  const enabled = typeof src.enabled === 'boolean' ? src.enabled : base.enabled;
  const intensity = Number.isFinite(Number(src.intensity))
    ? Number(clamp(Number(src.intensity), 0, 1.5).toFixed(3))
    : base.intensity;
  const kelvin = Number.isFinite(Number(src.kelvin))
    ? Math.round(clamp(Number(src.kelvin), KELVIN_MIN, KELVIN_MAX))
    : base.kelvin;
  const colorOverride =
    typeof src.colorOverride === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.colorOverride)
      ? src.colorOverride.toLowerCase()
      : null;

  return { enabled, intensity, kelvin, colorOverride };
}

/**
 * Gestiona el estado independiente de las 2 luminarias empotradas del techo (`back` y `front`).
 *
 * @param {object} [options]
 * @param {function} [options.onChange] - Callback invocado cuando cambia el estado
 * @param {object} [options.initial] - Estado inicial opcional
 */
export function createCeilingLightState(options = {}) {
  const { onChange, initial } = options || {};

  const state = {
    back: sanitizeFixture(initial && initial.back, {
      enabled: true,
      intensity: 1.0,
      kelvin: KELVIN_DEFAULT,
      colorOverride: null
    }),
    front: sanitizeFixture(initial && initial.front, {
      enabled: true,
      intensity: 1.0,
      kelvin: KELVIN_DEFAULT,
      colorOverride: null
    })
  };

  function serializeFixture(f, includeHex = false) {
    const out = {
      enabled: f.enabled,
      intensity: f.intensity,
      kelvin: f.kelvin
    };
    if (f.colorOverride) out.colorOverride = f.colorOverride;
    if (includeHex) out.hex = f.colorOverride || kelvinToHex(f.kelvin);
    return out;
  }

  function exportState() {
    return {
      back: serializeFixture(state.back, false),
      front: serializeFixture(state.front, false)
    };
  }

  function emitChange() {
    if (typeof onChange === 'function') {
      onChange(exportState());
    }
  }

  function setFixture(id, patch) {
    if (id !== 'back' && id !== 'front') return null;
    if (!patch || typeof patch !== 'object') return serializeFixture(state[id], true);

    const cur = state[id];
    const next = { ...cur };

    if (typeof patch.enabled === 'boolean') {
      next.enabled = patch.enabled;
    }
    if (patch.intensity !== undefined && Number.isFinite(Number(patch.intensity))) {
      next.intensity = Number(clamp(Number(patch.intensity), 0, 1.5).toFixed(3));
    }
    if (patch.kelvin !== undefined && Number.isFinite(Number(patch.kelvin))) {
      next.kelvin = Math.round(clamp(Number(patch.kelvin), KELVIN_MIN, KELVIN_MAX));
      // Ajustar Kelvin manualmente vuelve a color físico salvo que también se especifique colorOverride
      if (!('colorOverride' in patch)) {
        next.colorOverride = null;
      }
    }
    if ('colorOverride' in patch) {
      next.colorOverride =
        typeof patch.colorOverride === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.colorOverride)
          ? patch.colorOverride.toLowerCase()
          : null;
    }

    state[id] = next;
    emitChange();
    return serializeFixture(state[id], true);
  }

  function applyMoodPreset(mood) {
    const key = typeof mood === 'string' ? mood.toLowerCase() : 'natural';
    const preset = CEILING_MOOD_PRESETS[key] || CEILING_MOOD_PRESETS.natural;
    state.back = sanitizeFixture(preset.back);
    state.front = sanitizeFixture(preset.front);
    emitChange();
    return exportState();
  }

  function restoreState(data) {
    if (!data || typeof data !== 'object') return exportState();
    if (data.back) state.back = sanitizeFixture(data.back, state.back);
    if (data.front) state.front = sanitizeFixture(data.front, state.front);
    emitChange();
    return exportState();
  }

  function getFixture(id) {
    if (id !== 'back' && id !== 'front') return null;
    return serializeFixture(state[id], true);
  }

  function getFixtureHex(id) {
    if (id !== 'back' && id !== 'front') return kelvinToHex(KELVIN_DEFAULT);
    return state[id].colorOverride || kelvinToHex(state[id].kelvin);
  }

  function reset() {
    return applyMoodPreset('natural');
  }

  return {
    get back() {
      return state.back;
    },
    get front() {
      return state.front;
    },
    setFixture,
    getFixture,
    getFixtureHex,
    applyMoodPreset,
    exportState,
    restoreState,
    reset
  };
}

// =============================================================================
// 3. COMPARADOR A/B SPLIT-SCREEN ("ANTES vs DESPUÉS")
// =============================================================================

const SPLIT_STYLE_ID = 'sensory-split-comparator-styles';

function ensureSplitComparatorStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(SPLIT_STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = SPLIT_STYLE_ID;
  style.textContent = `
    .ss-split-overlay {
      position: fixed;
      inset: 0;
      z-index: 15;
      pointer-events: none;
      overflow: hidden;
      --split: 50%;
      opacity: 1;
      transition: opacity 0.18s ease;
    }
    .ss-split-overlay.ss-hidden {
      display: none;
      opacity: 0;
    }
    .ss-split-before-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      pointer-events: none;
      user-select: none;
      -webkit-user-drag: none;
      clip-path: inset(0 calc(100% - var(--split)) 0 0);
      will-change: clip-path;
    }
    .ss-split-divider {
      position: absolute;
      top: 0;
      bottom: 0;
      left: var(--split);
      width: 36px;
      transform: translateX(-50%);
      pointer-events: auto;
      cursor: ew-resize;
      touch-action: none;
      display: flex;
      align-items: center;
      justify-content: center;
      outline: none;
    }
    .ss-split-line {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      width: 2px;
      transform: translateX(-50%);
      background: linear-gradient(
        180deg,
        rgba(255, 255, 255, 0.92) 0%,
        rgba(56, 189, 248, 0.96) 50%,
        rgba(255, 255, 255, 0.92) 100%
      );
      box-shadow:
        0 0 12px rgba(56, 189, 248, 0.85),
        0 0 3px rgba(255, 255, 255, 0.95);
      pointer-events: none;
    }
    .ss-split-handle {
      position: relative;
      z-index: 2;
      width: 42px;
      height: 42px;
      border-radius: 999px;
      background: rgba(13, 16, 23, 0.82);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border: 1.5px solid rgba(56, 189, 248, 0.82);
      box-shadow:
        0 6px 22px rgba(0, 0, 0, 0.52),
        0 0 16px rgba(56, 189, 248, 0.42),
        inset 0 1px 0 rgba(255, 255, 255, 0.22);
      color: #f0f9ff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      font-weight: 600;
      line-height: 1;
      transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
      pointer-events: none;
    }
    .ss-split-divider:hover .ss-split-handle,
    .ss-split-divider:focus-visible .ss-split-handle,
    .ss-split-divider.ss-dragging .ss-split-handle {
      transform: scale(1.1);
      border-color: #ffffff;
      box-shadow:
        0 8px 26px rgba(0, 0, 0, 0.62),
        0 0 22px rgba(56, 189, 248, 0.72),
        inset 0 1px 0 rgba(255, 255, 255, 0.35);
    }
    .ss-split-badge {
      position: absolute;
      top: max(62px, calc(env(safe-area-inset-top) + 52px));
      padding: 5px 11px;
      border-radius: 999px;
      background: rgba(13, 16, 23, 0.74);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.34);
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #e2e8f0;
      pointer-events: none;
      white-space: nowrap;
      transition: opacity 0.16s ease;
    }
    .ss-split-badge-before {
      left: 14px;
      border-color: rgba(253, 230, 138, 0.32);
      color: #fef3c7;
    }
    .ss-split-badge-after {
      right: 14px;
      border-color: rgba(56, 189, 248, 0.42);
      color: #e0f2fe;
    }
    .ss-split-toolbar {
      position: absolute;
      top: max(60px, calc(env(safe-area-inset-top) + 50px));
      left: 50%;
      transform: translateX(-50%);
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      background: rgba(13, 16, 23, 0.80);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.44);
      pointer-events: auto;
    }
    .ss-split-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 11px;
      border-radius: 999px;
      border: 1px solid transparent;
      background: transparent;
      color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
    }
    .ss-split-btn:hover {
      background: rgba(255, 255, 255, 0.09);
      color: #ffffff;
    }
    .ss-split-btn:active {
      transform: scale(0.96);
    }
    .ss-split-btn-sync {
      background: rgba(56, 189, 248, 0.16);
      border-color: rgba(56, 189, 248, 0.42);
      color: #e0f2fe;
    }
    .ss-split-btn-sync:hover {
      background: rgba(56, 189, 248, 0.28);
      border-color: rgba(56, 189, 248, 0.68);
    }
    .ss-split-btn-sync.ss-synced {
      background: rgba(34, 197, 94, 0.24);
      border-color: rgba(74, 222, 128, 0.62);
      color: #dcfce7;
    }
    .ss-split-btn-exit {
      color: #cbd5e1;
    }
    .ss-split-btn-exit:hover {
      background: rgba(239, 68, 68, 0.2);
      border-color: rgba(248, 113, 113, 0.45);
      color: #fee2e2;
    }
    @media (max-width: 640px) {
      .ss-split-badge {
        top: max(56px, calc(env(safe-area-inset-top) + 48px));
        padding: 4px 8px;
        font-size: 9.5px;
      }
      .ss-split-toolbar {
        top: max(90px, calc(env(safe-area-inset-top) + 82px));
      }
      .ss-split-btn {
        padding: 5px 9px;
        font-size: 10.5px;
      }
      .ss-split-handle {
        width: 38px;
        height: 38px;
        font-size: 15px;
      }
    }
  `;
  document.head.appendChild(style);
}

/**
 * Crea y controla el overlay full-viewport A/B Split-Screen "Antes vs Después".
 *
 * @param {object} config
 * @param {HTMLElement} [config.container] - Referencia opcional de viewport (se monta en document.body a z-index: 15)
 * @param {function} config.captureBeforeDataUrl - Callback que retorna un PNG dataUrl (o Promise<string>) del estado "Antes"
 * @param {function} [config.onStateChange] - Callback `{ active, splitPct }`
 */
export function createSplitComparator({ container, captureBeforeDataUrl, onStateChange } = {}) {
  ensureSplitComparatorStyles();

  // Montar en document.body para respetar el stacking context global (z-index: 15 > #canvas-container y < HUD/modales)
  const mountTarget =
    container && container !== document.body && container.id !== 'canvas-container'
      ? container
      : document.body;
  const boundsTarget = container || document.body;

  let active = false;
  let splitPct = 50;
  let dragging = false;
  let syncFlashTimer = null;
  let destroyed = false;

  // Estructura DOM
  const overlay = document.createElement('div');
  overlay.className = 'ss-split-overlay ss-hidden';
  overlay.setAttribute('aria-hidden', 'true');

  const beforeImg = document.createElement('img');
  beforeImg.className = 'ss-split-before-img';
  beforeImg.alt = 'Antes (Actual)';
  beforeImg.draggable = false;

  const badgeBefore = document.createElement('div');
  badgeBefore.className = 'ss-split-badge ss-split-badge-before';
  badgeBefore.textContent = 'ANTES (Actual)';

  const badgeAfter = document.createElement('div');
  badgeAfter.className = 'ss-split-badge ss-split-badge-after';
  badgeAfter.textContent = 'DESPUÉS (Tu Diseño)';

  const divider = document.createElement('div');
  divider.className = 'ss-split-divider';
  divider.setAttribute('role', 'slider');
  divider.setAttribute('tabindex', '0');
  divider.setAttribute('aria-label', 'Divisor comparador Antes y Después');
  divider.setAttribute('aria-valuemin', '0');
  divider.setAttribute('aria-valuemax', '100');
  divider.setAttribute('aria-valuenow', '50');

  const line = document.createElement('div');
  line.className = 'ss-split-line';

  const handle = document.createElement('div');
  handle.className = 'ss-split-handle';
  handle.textContent = '⟷';

  divider.appendChild(line);
  divider.appendChild(handle);

  const toolbar = document.createElement('div');
  toolbar.className = 'ss-split-toolbar';

  const btnSync = document.createElement('button');
  btnSync.type = 'button';
  btnSync.className = 'ss-split-btn ss-split-btn-sync';
  btnSync.innerHTML =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>' +
    '</svg><span>Sincronizar cámara</span>';

  const btnExit = document.createElement('button');
  btnExit.type = 'button';
  btnExit.className = 'ss-split-btn ss-split-btn-exit';
  btnExit.innerHTML =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>' +
    '</svg><span>Salir A/B</span>';

  toolbar.appendChild(btnSync);
  toolbar.appendChild(btnExit);

  overlay.appendChild(beforeImg);
  overlay.appendChild(badgeBefore);
  overlay.appendChild(badgeAfter);
  overlay.appendChild(divider);
  overlay.appendChild(toolbar);

  mountTarget.appendChild(overlay);

  function notify() {
    if (typeof onStateChange === 'function') {
      onStateChange({ active, splitPct });
    }
  }

  function applySplitVisuals() {
    overlay.style.setProperty('--split', `${splitPct.toFixed(2)}%`);
    divider.setAttribute('aria-valuenow', String(Math.round(splitPct)));
    badgeBefore.style.opacity = splitPct < 12 ? '0.18' : '1';
    badgeAfter.style.opacity = splitPct > 88 ? '0.18' : '1';
  }

  function setSplit(pct) {
    if (destroyed) return splitPct;
    const next = clamp(Number.isFinite(Number(pct)) ? Number(pct) : 50, 0, 100);
    splitPct = next;
    applySplitVisuals();
    notify();
    return splitPct;
  }

  function updateFromClientX(clientX) {
    const rect = boundsTarget.getBoundingClientRect();
    const width = Math.max(1, rect.width || window.innerWidth || 1);
    const rawPct = ((clientX - rect.left) / width) * 100;
    const next = clamp(rawPct, 2, 98);
    splitPct = next;
    applySplitVisuals();
    notify();
  }

  function applyCapturedUrl(dataUrl) {
    if (destroyed) return null;
    if (typeof dataUrl === 'string' && dataUrl.length > 0) {
      beforeImg.src = dataUrl;
    }
    return dataUrl || null;
  }

  function refreshBefore() {
    if (destroyed || typeof captureBeforeDataUrl !== 'function') return null;

    // Ocultamos temporalmente el overlay en caso de que algún flujo capture la vista
    const prevVis = overlay.style.visibility;
    overlay.style.visibility = 'hidden';

    let result;
    try {
      result = captureBeforeDataUrl();
    } catch (err) {
      overlay.style.visibility = prevVis;
      console.error('[sensoryStudio] Error al capturar vista Antes:', err);
      return null;
    }

    if (result && typeof result.then === 'function') {
      return result
        .then((url) => {
          overlay.style.visibility = prevVis;
          return applyCapturedUrl(url);
        })
        .catch((err) => {
          overlay.style.visibility = prevVis;
          console.error('[sensoryStudio] Error async al capturar vista Antes:', err);
          return null;
        });
    }

    overlay.style.visibility = prevVis;
    return applyCapturedUrl(result);
  }

  function enable() {
    if (destroyed) return false;
    active = true;
    applySplitVisuals();
    const captured = refreshBefore();
    overlay.classList.remove('ss-hidden');
    overlay.setAttribute('aria-hidden', 'false');
    notify();
    return captured;
  }

  function disable() {
    if (destroyed) return;
    active = false;
    dragging = false;
    divider.classList.remove('ss-dragging');
    overlay.classList.add('ss-hidden');
    overlay.setAttribute('aria-hidden', 'true');
    notify();
  }

  function toggle() {
    if (active) {
      disable();
      return false;
    }
    enable();
    return true;
  }

  function isActive() {
    return active;
  }

  function getSplit() {
    return splitPct;
  }

  function setLabels(beforeText, afterText) {
    if (typeof beforeText === 'string' && beforeText.trim()) {
      badgeBefore.textContent = beforeText;
    }
    if (typeof afterText === 'string' && afterText.trim()) {
      badgeAfter.textContent = afterText;
    }
  }

  // Eventos de arrastre (mouse + táctil con Pointer Capture)
  function onPointerDown(e) {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    dragging = true;
    divider.classList.add('ss-dragging');
    try {
      divider.setPointerCapture(e.pointerId);
    } catch (_) {
      // Ignorar si el pointerId no admite captura
    }
    updateFromClientX(e.clientX);
  }

  function onPointerMove(e) {
    if (!dragging || !active) return;
    e.preventDefault();
    e.stopPropagation();
    updateFromClientX(e.clientX);
  }

  function onPointerEnd(e) {
    if (!dragging) return;
    dragging = false;
    divider.classList.remove('ss-dragging');
    try {
      if (divider.hasPointerCapture && divider.hasPointerCapture(e.pointerId)) {
        divider.releasePointerCapture(e.pointerId);
      }
    } catch (_) {
      // Ignorar
    }
  }

  function onDividerKeyDown(e) {
    if (!active) return;
    const step = e.shiftKey ? 10 : 3;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSplit(splitPct - step);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSplit(splitPct + step);
    }
  }

  function onSyncClick(e) {
    e.preventDefault();
    e.stopPropagation();
    refreshBefore();
    btnSync.classList.add('ss-synced');
    if (syncFlashTimer) clearTimeout(syncFlashTimer);
    syncFlashTimer = setTimeout(() => {
      btnSync.classList.remove('ss-synced');
      syncFlashTimer = null;
    }, 450);
  }

  function onExitClick(e) {
    e.preventDefault();
    e.stopPropagation();
    disable();
  }

  divider.addEventListener('pointerdown', onPointerDown);
  divider.addEventListener('pointermove', onPointerMove);
  divider.addEventListener('pointerup', onPointerEnd);
  divider.addEventListener('pointercancel', onPointerEnd);
  divider.addEventListener('keydown', onDividerKeyDown);
  btnSync.addEventListener('click', onSyncClick);
  btnExit.addEventListener('click', onExitClick);

  applySplitVisuals();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    active = false;
    dragging = false;
    if (syncFlashTimer) {
      clearTimeout(syncFlashTimer);
      syncFlashTimer = null;
    }
    divider.removeEventListener('pointerdown', onPointerDown);
    divider.removeEventListener('pointermove', onPointerMove);
    divider.removeEventListener('pointerup', onPointerEnd);
    divider.removeEventListener('pointercancel', onPointerEnd);
    divider.removeEventListener('keydown', onDividerKeyDown);
    btnSync.removeEventListener('click', onSyncClick);
    btnExit.removeEventListener('click', onExitClick);
    beforeImg.removeAttribute('src');
    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
  }

  return {
    enable,
    disable,
    toggle,
    isActive,
    refreshBefore,
    setSplit,
    getSplit,
    setLabels,
    destroy
  };
}

// =============================================================================
// 4. MOTOR AUDIO-REACTIVO "MODO VIBE" (Web Audio API 100% Nativo)
// =============================================================================

// Progresión cálida chill lo-fi: Fmaj7 -> Em7 -> Dm7 -> Cmaj7 (~78 BPM)
const LOFI_BPM = 78;
const LOFI_STEP_SEC = (60 / LOFI_BPM) / 2; // Corcheas (8 pasos por compás)
const LOFI_CHORDS = [
  {
    name: 'Fmaj7',
    bass: 87.31, // F2
    notes: [174.61, 220.0, 261.63, 329.63], // F3 A3 C4 E4
    melody: [523.25, 440.0, 392.0]          // C5 A4 G4
  },
  {
    name: 'Em7',
    bass: 82.41, // E2
    notes: [164.81, 196.0, 246.94, 293.66], // E3 G3 B3 D4
    melody: [493.88, 392.0, 329.63]         // B4 G4 E4
  },
  {
    name: 'Dm7',
    bass: 73.42, // D2
    notes: [146.83, 174.61, 220.0, 261.63], // D3 F3 A3 C4
    melody: [440.0, 349.23, 329.63]         // A4 F4 E4
  },
  {
    name: 'Cmaj7',
    bass: 65.41, // C2
    notes: [130.81, 164.81, 196.0, 246.94], // C3 E3 G3 B3
    melody: [392.0, 329.63, 293.66]         // G4 E4 D4
  }
];

/**
 * Crea el motor de audio nativo para el Modo Vibe Audio-Reactivo.
 * Modos: 'off' | 'lofi' | 'mic'
 *
 * @param {object} [options]
 * @param {function} [options.onStateChange] - Callback `{ mode, volume }`
 */
export function createAudioVibeEngine({ onStateChange } = {}) {
  let mode = 'off'; // 'off' | 'lofi' | 'mic'
  let volume = 0.18;

  let audioCtx = null;
  let analyser = null;
  let freqData = null;

  // Nodos exclusivos de Lo-Fi
  let synthBus = null;
  let warmFilter = null;
  let lfoOsc = null;
  let lfoGain = null;
  let masterGain = null;
  let noiseBuffer = null;
  let schedulerTimer = null;
  let nextStepTime = 0;
  let currentStep = 0;

  // Nodos exclusivos de Micrófono
  let micStream = null;
  let micSource = null;

  // Estado suavizado para sample()
  let smoothBass = 0;
  let smoothMid = 0;
  let smoothTreble = 0;
  let smoothEnergy = 0;
  let pulseHue = 0.56; // Comienza cerca del cian/índigo suave
  let lastSampleMs = 0;

  function notify() {
    if (typeof onStateChange === 'function') {
      onStateChange({ mode, volume });
    }
  }

  function resetEnvelope() {
    smoothBass = 0;
    smoothMid = 0;
    smoothTreble = 0;
    smoothEnergy = 0;
    lastSampleMs = 0;
  }

  function getAudioContextCtor() {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function createSoftNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.08);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      // Decaimiento suave de escobilla lo-fi
      const env = Math.pow(1 - i / length, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    return buffer;
  }

  function cleanupAudioGraph() {
    if (schedulerTimer !== null) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }

    if (lfoOsc) {
      try { lfoOsc.stop(); } catch (_) { /* noop */ }
      try { lfoOsc.disconnect(); } catch (_) { /* noop */ }
      lfoOsc = null;
    }
    if (lfoGain) {
      try { lfoGain.disconnect(); } catch (_) { /* noop */ }
      lfoGain = null;
    }
    if (synthBus) {
      try { synthBus.disconnect(); } catch (_) { /* noop */ }
      synthBus = null;
    }
    if (warmFilter) {
      try { warmFilter.disconnect(); } catch (_) { /* noop */ }
      warmFilter = null;
    }
    if (masterGain) {
      try { masterGain.disconnect(); } catch (_) { /* noop */ }
      masterGain = null;
    }
    if (micSource) {
      try { micSource.disconnect(); } catch (_) { /* noop */ }
      micSource = null;
    }
    if (micStream) {
      try {
        micStream.getTracks().forEach((t) => t.stop());
      } catch (_) { /* noop */ }
      micStream = null;
    }
    if (analyser) {
      try { analyser.disconnect(); } catch (_) { /* noop */ }
      analyser = null;
    }

    noiseBuffer = null;
    freqData = null;

    if (audioCtx) {
      const ctxToClose = audioCtx;
      audioCtx = null;
      try {
        if (ctxToClose.state !== 'closed') {
          ctxToClose.close().catch(() => {});
        }
      } catch (_) { /* noop */ }
    }
  }

  // ---- Síntesis procedural Lo-Fi (Rhodes cálido + Bajo + Bombo suave + Escobilla) ----

  function scheduleRhodesChord(ctx, chord, startTime, durationSec) {
    if (!warmFilter) return;

    chord.notes.forEach((freq, idx) => {
      // Ligero arpegiado humano (strum de ~16ms por tecla)
      const noteStart = startTime + idx * 0.016;
      const noteGain = ctx.createGain();
      const peak = 0.16 / Math.sqrt(chord.notes.length);

      noteGain.gain.setValueAtTime(0.0001, noteStart);
      noteGain.gain.linearRampToValueAtTime(peak, noteStart + 0.045);
      noteGain.gain.exponentialRampToValueAtTime(peak * 0.48, noteStart + durationSec * 0.65);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + durationSec + 0.18);

      // Voz fundamental cálida (triángulo levemente desafinado)
      const oscMain = ctx.createOscillator();
      oscMain.type = 'triangle';
      oscMain.frequency.setValueAtTime(freq, noteStart);
      oscMain.detune.setValueAtTime((idx % 2 === 0 ? -4.5 : 4.5) + (Math.random() - 0.5) * 2.5, noteStart);

      // Armónico dulce tipo Rhodes (sine una octava arriba muy suave)
      const oscTine = ctx.createOscillator();
      const tineGain = ctx.createGain();
      oscTine.type = 'sine';
      oscTine.frequency.setValueAtTime(freq * 2, noteStart);
      oscTine.detune.setValueAtTime(idx % 2 === 0 ? 3 : -3, noteStart);
      tineGain.gain.setValueAtTime(0.14, noteStart);
      tineGain.gain.exponentialRampToValueAtTime(0.01, noteStart + 0.45);

      oscMain.connect(noteGain);
      oscTine.connect(tineGain);
      tineGain.connect(noteGain);
      noteGain.connect(warmFilter);

      const stopAt = noteStart + durationSec + 0.24;
      oscMain.start(noteStart);
      oscTine.start(noteStart);
      oscMain.stop(stopAt);
      oscTine.stop(stopAt);
    });
  }

  function scheduleBassNote(ctx, freq, startTime, durationSec) {
    if (!synthBus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const lp = ctx.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.28, startTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.16, startTime + durationSec * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.08);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(synthBus);

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.12);
  }

  function scheduleSoftKick(ctx, startTime, accent = 1.0) {
    if (!synthBus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(108, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.13);

    const amp = 0.44 * accent;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(amp, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.24);

    osc.connect(gain);
    gain.connect(synthBus);

    osc.start(startTime);
    osc.stop(startTime + 0.26);
  }

  function scheduleBrushedHat(ctx, startTime, accent = 1.0) {
    if (!synthBus || !noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(6400, startTime);
    hp.Q.setValueAtTime(1.4, startTime);

    const gain = ctx.createGain();
    const amp = 0.045 * accent;
    gain.gain.setValueAtTime(amp, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.055);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(synthBus);

    src.start(startTime);
    src.stop(startTime + 0.07);
  }

  function scheduleMelodyPluck(ctx, freq, startTime) {
    if (!warmFilter) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.detune.setValueAtTime((Math.random() - 0.5) * 6, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.068, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.85);

    osc.connect(gain);
    gain.connect(warmFilter);

    osc.start(startTime);
    osc.stop(startTime + 0.9);
  }

  function scheduleStep(stepIndex, stepTime) {
    if (!audioCtx || mode !== 'lofi') return;

    const barIndex = Math.floor(stepIndex / 8) % LOFI_CHORDS.length;
    const stepInBar = stepIndex % 8; // 0..7 (8 corcheas por compás de 4/4)
    const chord = LOFI_CHORDS[barIndex];

    // Ligero swing lo-fi en corcheas impares
    const swingOffset = stepInBar % 2 === 1 ? LOFI_STEP_SEC * 0.14 : 0;
    const t = stepTime + swingOffset;

    // Acorde Rhodes al inicio del compás (paso 0) y re-ataque suave en paso 5 (sincopado)
    if (stepInBar === 0) {
      scheduleRhodesChord(audioCtx, chord, t, LOFI_STEP_SEC * 5.2);
      scheduleBassNote(audioCtx, chord.bass, t, LOFI_STEP_SEC * 3.6);
      scheduleSoftKick(audioCtx, t, 1.0);
    } else if (stepInBar === 4) {
      scheduleBassNote(audioCtx, chord.bass, t, LOFI_STEP_SEC * 3.4);
      scheduleSoftKick(audioCtx, t, 0.82);
    } else if (stepInBar === 5) {
      scheduleRhodesChord(audioCtx, chord, t, LOFI_STEP_SEC * 2.8);
    } else if (stepInBar === 7 && barIndex % 2 === 1) {
      // Bombo fantasma muy suave para groove lo-fi
      scheduleSoftKick(audioCtx, t, 0.42);
    }

    // Escobilla / hi-hat suave en corcheas
    if (stepInBar % 2 === 0) {
      scheduleBrushedHat(audioCtx, t, stepInBar === 2 || stepInBar === 6 ? 1.0 : 0.55);
    } else {
      scheduleBrushedHat(audioCtx, t, 0.35);
    }

    // Nota melódica cálida ocasional en contratiempo
    if (stepInBar === 3 || stepInBar === 6) {
      const mIdx = (barIndex + stepInBar) % chord.melody.length;
      if (stepInBar === 3 || barIndex % 2 === 0) {
        scheduleMelodyPluck(audioCtx, chord.melody[mIdx], t);
      }
    }
  }

  function runScheduler() {
    if (!audioCtx || mode !== 'lofi') return;
    const lookaheadSec = 0.25;
    while (nextStepTime < audioCtx.currentTime + lookaheadSec) {
      scheduleStep(currentStep, nextStepTime);
      nextStepTime += LOFI_STEP_SEC;
      currentStep = (currentStep + 1) % (LOFI_CHORDS.length * 8);
    }
  }

  // ---- API pública ----

  async function startLofi() {
    cleanupAudioGraph();
    resetEnvelope();

    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) {
      mode = 'off';
      notify();
      return { ok: false, reason: 'Web Audio API no disponible en este navegador.' };
    }

    try {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      freqData = new Uint8Array(analyser.frequencyBinCount);

      synthBus = audioCtx.createGain();
      synthBus.gain.setValueAtTime(1.0, audioCtx.currentTime);

      // Filtro paso-bajo cálido con respiración LFO lenta para el piano Rhodes
      warmFilter = audioCtx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.setValueAtTime(1180, audioCtx.currentTime);
      warmFilter.Q.setValueAtTime(1.15, audioCtx.currentTime);

      lfoOsc = audioCtx.createOscillator();
      lfoGain = audioCtx.createGain();
      lfoOsc.type = 'sine';
      lfoOsc.frequency.setValueAtTime(0.16, audioCtx.currentTime);
      lfoGain.gain.setValueAtTime(220, audioCtx.currentTime);
      lfoOsc.connect(lfoGain);
      lfoGain.connect(warmFilter.frequency);
      lfoOsc.start();

      // Master Gain (volumen suave por defecto 0.18) -> destination
      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(volume, audioCtx.currentTime);

      // Enrutado:
      // warmFilter -> synthBus -> masterGain -> destination (audio audible)
      // synthBus -> analyser (análisis estable independiente del volumen de salida)
      warmFilter.connect(synthBus);
      synthBus.connect(masterGain);
      masterGain.connect(audioCtx.destination);
      synthBus.connect(analyser);

      noiseBuffer = createSoftNoiseBuffer(audioCtx);
      currentStep = 0;
      nextStepTime = audioCtx.currentTime + 0.05;
      mode = 'lofi';

      runScheduler();
      schedulerTimer = setInterval(runScheduler, 100);

      notify();
      return { ok: true, mode: 'lofi' };
    } catch (err) {
      cleanupAudioGraph();
      mode = 'off';
      notify();
      return {
        ok: false,
        reason: (err && err.message) || 'No se pudo iniciar el sintetizador Lo-Fi.'
      };
    }
  }

  async function startMic() {
    cleanupAudioGraph();
    resetEnvelope();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      mode = 'off';
      notify();
      return {
        ok: false,
        reason: 'Captura de micrófono no disponible (requiere HTTPS o localhost).'
      };
    }

    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) {
      mode = 'off';
      notify();
      return { ok: false, reason: 'Web Audio API no disponible en este navegador.' };
    }

    try {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: true
          }
        });
      } catch (_) {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      freqData = new Uint8Array(analyser.frequencyBinCount);

      // IMPORTANTE: el micrófono se enruta ÚNICAMENTE al AnalyserNode, NUNCA a destination (cero feedback)
      micSource = audioCtx.createMediaStreamSource(micStream);
      micSource.connect(analyser);

      mode = 'mic';
      notify();
      return { ok: true, mode: 'mic' };
    } catch (err) {
      cleanupAudioGraph();
      mode = 'off';
      notify();

      let reason = 'No se pudo acceder al micrófono.';
      if (err && err.name === 'NotAllowedError') {
        reason = 'Permiso de micrófono denegado por el usuario o el navegador.';
      } else if (err && err.name === 'NotFoundError') {
        reason = 'No se detectó ningún micrófono conectado.';
      } else if (err && err.name === 'NotReadableError') {
        reason = 'El micrófono está ocupado por otra aplicación.';
      } else if (err && err.message) {
        reason = err.message;
      }

      return { ok: false, reason };
    }
  }

  function stop() {
    const wasActive = mode !== 'off';
    cleanupAudioGraph();
    resetEnvelope();
    mode = 'off';
    if (wasActive) {
      notify();
    }
  }

  function getMode() {
    return mode;
  }

  function getVolume() {
    return volume;
  }

  function setVolume(v) {
    const next = Number.isFinite(Number(v)) ? clamp(Number(v), 0, 1) : volume;
    volume = Number(next.toFixed(3));
    if (masterGain && audioCtx && audioCtx.state === 'running') {
      masterGain.gain.setTargetAtTime(volume, audioCtx.currentTime, 0.04);
    }
    notify();
    return volume;
  }

  function sample() {
    if (mode === 'off' || !analyser || !freqData) {
      return {
        active: false,
        bass: 0,
        mid: 0,
        treble: 0,
        energy: 0,
        pulseHue: 0
      };
    }

    analyser.getByteFrequencyData(freqData);
    const len = freqData.length; // 128 bins con fftSize = 256

    // Promedios por banda espectral
    let bassSum = 0;
    const bassEnd = Math.min(5, len);
    for (let i = 0; i < bassEnd; i++) bassSum += freqData[i];
    const rawBass = bassEnd > 0 ? bassSum / (bassEnd * 255) : 0;

    let midSum = 0;
    const midEnd = Math.min(24, len);
    for (let i = bassEnd; i < midEnd; i++) midSum += freqData[i];
    const midCount = Math.max(1, midEnd - bassEnd);
    const rawMid = midSum / (midCount * 255);

    let trebleSum = 0;
    const trebleEnd = Math.min(72, len);
    for (let i = midEnd; i < trebleEnd; i++) trebleSum += freqData[i];
    const trebleCount = Math.max(1, trebleEnd - midEnd);
    const rawTreble = trebleSum / (trebleCount * 255);

    // Curva perceptual suave (amplifica niveles musicales sin saturar bruscamente)
    const gainFactor = mode === 'mic' ? 1.55 : 1.35;
    const targetBass = clamp(Math.pow(rawBass * gainFactor, 0.92), 0, 1);
    const targetMid = clamp(Math.pow(rawMid * (gainFactor * 1.15), 0.9), 0, 1);
    const targetTreble = clamp(Math.pow(rawTreble * (gainFactor * 1.6), 0.9), 0, 1);

    // Suavizado exponencial independiente de FPS (ataque ágil, decaimiento orgánico)
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = lastSampleMs > 0 ? clamp((now - lastSampleMs) / 1000, 0.001, 0.1) : 1 / 60;
    lastSampleMs = now;

    const attackAlpha = 1 - Math.exp(-dt * 14.0);
    const releaseAlpha = 1 - Math.exp(-dt * 4.8);

    smoothBass += (targetBass - smoothBass) * (targetBass > smoothBass ? attackAlpha : releaseAlpha);
    smoothMid += (targetMid - smoothMid) * (targetMid > smoothMid ? attackAlpha : releaseAlpha);
    smoothTreble += (targetTreble - smoothTreble) * (targetTreble > smoothTreble ? attackAlpha : releaseAlpha);

    const targetEnergy = clamp(smoothBass * 0.45 + smoothMid * 0.35 + smoothTreble * 0.2, 0, 1);
    smoothEnergy += (targetEnergy - smoothEnergy) * (targetEnergy > smoothEnergy ? attackAlpha : releaseAlpha);

    // Rotación de tono orgánica que respira con el pulso musical
    pulseHue = (pulseHue + dt * (0.025 + smoothEnergy * 0.11 + smoothBass * 0.07)) % 1;

    return {
      active: true,
      bass: Number(smoothBass.toFixed(4)),
      mid: Number(smoothMid.toFixed(4)),
      treble: Number(smoothTreble.toFixed(4)),
      energy: Number(smoothEnergy.toFixed(4)),
      pulseHue: Number(pulseHue.toFixed(4))
    };
  }

  return {
    startLofi,
    startMic,
    stop,
    getMode,
    getVolume,
    setVolume,
    sample
  };
}
