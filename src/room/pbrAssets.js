import * as THREE from 'three';

/**
 * Progressive WebP PBR Texture Loader (Nano Banana 3 + Photometric Multi-Scale Maps)
 *
 * Performance architecture:
 * - Zero synchronous 512x512 Canvas/Sobel CPU blocking on startup.
 * - Every texture initializes with a tiny 2x2 matched solid placeholder canvas
 *   (correct base hex for albedo, neutral #8080ff for tangent normal, calibrated ORM)
 *   so frame 0 paints instantly with zero black flash and zero shader recompiles.
 * - Bedroom hero PBR maps load immediately (`fetchPriority = 'high'`);
 *   rest-of-house PBR maps stream asynchronously after first paint (`fetchPriority = 'low'`).
 * - Single packed ORM WebP texture (R = AO, G = Roughness, B = Metalness, channel = 0)
 *   is shared across both `aoMap` and `roughnessMap` to cut VRAM & HTTP requests in half.
 */

const BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || './';
const PBR_BASE_PATH = `${BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`}textures/pbr/`;
const PBR_TEXTURE_CACHE = new Map();
const PBR_SET_CACHE = new Map();
const updateListeners = new Set();

let debounceTimer = null;
let pendingHeroRefresh = false;

const loadStats = {
  requested: 0,
  loaded: 0,
  failed: 0,
  fallbackUsed: 0
};

export function getPbrLoadStats() {
  return { ...loadStats };
}

export function onPbrTexturesUpdated(fn) {
  if (typeof fn === 'function') updateListeners.add(fn);
  return () => updateListeners.delete(fn);
}

function scheduleNotify(isHero = false) {
  if (isHero) pendingHeroRefresh = true;
  if (debounceTimer !== null) return;
  debounceTimer = setTimeout(() => {
    const heroFlag = pendingHeroRefresh;
    pendingHeroRefresh = false;
    debounceTimer = null;
    updateListeners.forEach((fn) => {
      try {
        fn(heroFlag);
      } catch (_) {
        // Ignore listener errors so texture streaming never breaks
      }
    });
  }, 75);
}

function makePlaceholderCanvas(hexColor) {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 2;
  const ctx = c.getContext('2d');
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 2, 2);
  return c;
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgbToHex(r, g, b) {
  const h = (n) => clampByte(n).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

// Deferred low-priority queue so bedroom hero textures & first frame never contend with house textures
const lowPriorityQueue = [];
let lowPriorityScheduled = false;

function flushLowPriorityQueue() {
  lowPriorityScheduled = false;
  while (lowPriorityQueue.length > 0) {
    const job = lowPriorityQueue.shift();
    job();
  }
}

function enqueueLowPriority(fn) {
  lowPriorityQueue.push(fn);
  if (lowPriorityScheduled) return;
  lowPriorityScheduled = true;
  const kick = () => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => flushLowPriorityQueue(), { timeout: 350 });
    } else {
      setTimeout(flushLowPriorityQueue, 120);
    }
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(kick));
  } else {
    setTimeout(kick, 60);
  }
}

/**
 * Loads a single WebP texture from `public/textures/pbr/<filename>` into a cached THREE.Texture.
 */
export function loadWebpTexture(filename, opts = {}) {
  const {
    colorSpace = THREE.SRGBColorSpace,
    fallbackHex = '#d8d8d8',
    repeatX = 1,
    repeatY = 1,
    wrapS = THREE.RepeatWrapping,
    wrapT = THREE.RepeatWrapping,
    anisotropy = 4,
    priority = 'high',
    fallbackCanvasFn = null
  } = opts;

  const cacheKey = `${filename}|${colorSpace}|${repeatX}|${repeatY}|${wrapS}|${wrapT}`;
  if (PBR_TEXTURE_CACHE.has(cacheKey)) {
    return PBR_TEXTURE_CACHE.get(cacheKey);
  }

  const placeholder = makePlaceholderCanvas(fallbackHex);
  const tex = new THREE.Texture(placeholder);
  tex.colorSpace = colorSpace;
  tex.channel = 0; // Ensures packed ORM works cleanly for both aoMap (R) and roughnessMap (G) on uv0
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData = { shared: true, pbrAsset: filename, loaded: false };

  PBR_TEXTURE_CACHE.set(cacheKey, tex);

  const startFetch = () => {
    loadStats.requested += 1;
    const img = new Image();
    img.decoding = 'async';
    try {
      if ('fetchPriority' in img) {
        img.fetchPriority = priority === 'high' ? 'high' : 'low';
      }
    } catch (_) {
      // Older browsers without fetchPriority
    }

    img.onload = () => {
      // Release the 2x2 immutable WebGL2 texStorage2D allocation so Three.js r187
      // allocates full-resolution storage + mipmaps on the next render pass.
      tex.dispose();
      tex.source = new THREE.Source(img);
      tex.userData.loaded = true;
      tex.needsUpdate = true;
      loadStats.loaded += 1;
      scheduleNotify(priority === 'high');
    };

    img.onerror = () => {
      loadStats.failed += 1;
      if (typeof fallbackCanvasFn === 'function') {
        try {
          const fb = fallbackCanvasFn();
          if (fb) {
            tex.dispose();
            tex.source = new THREE.Source(fb);
            tex.needsUpdate = true;
            loadStats.fallbackUsed += 1;
            scheduleNotify(priority === 'high');
          }
        } catch (_) {
          // Keep solid placeholder if fallback fails
        }
      }
    };

    img.src = `${PBR_BASE_PATH}${filename}`;
  };

  if (priority === 'low') {
    enqueueLowPriority(startFetch);
  } else {
    startFetch();
  }

  return tex;
}

/**
 * Loads a complete PBR material set (`albedo` + `normal` + optional packed `orm`).
 * Returns `{ map, normalMap, roughnessMap, aoMap }` where `roughnessMap === aoMap` (single ORM map).
 */
export function loadPbrMaterialSet(baseName, opts = {}) {
  const {
    repeatX = 1,
    repeatY = 1,
    wrapS = THREE.RepeatWrapping,
    wrapT = THREE.RepeatWrapping,
    fallbackColor = '#d8d8d8',
    fallbackRoughness = 0.65,
    hasNormal = true,
    hasOrm = true,
    priority = 'high',
    anisotropy = 4
  } = opts;

  const setKey = `${baseName}|${repeatX}|${repeatY}|${wrapS}|${wrapT}|${hasNormal ? 1 : 0}|${hasOrm ? 1 : 0}`;
  if (PBR_SET_CACHE.has(setKey)) {
    return PBR_SET_CACHE.get(setKey);
  }

  const map = loadWebpTexture(`${baseName}_albedo.webp`, {
    colorSpace: THREE.SRGBColorSpace,
    fallbackHex: fallbackColor,
    repeatX,
    repeatY,
    wrapS,
    wrapT,
    anisotropy,
    priority
  });

  const normalMap = hasNormal
    ? loadWebpTexture(`${baseName}_normal.webp`, {
        colorSpace: THREE.NoColorSpace,
        fallbackHex: '#8080ff', // Flat OpenGL tangent-space normal (0, 0, +1)
        repeatX,
        repeatY,
        wrapS,
        wrapT,
        anisotropy,
        priority
      })
    : null;

  const ormHex = rgbToHex(255, fallbackRoughness * 255, 0);
  const ormMap = hasOrm
    ? loadWebpTexture(`${baseName}_orm.webp`, {
        colorSpace: THREE.NoColorSpace,
        fallbackHex: ormHex, // R=1.0 AO, G=fallbackRoughness, B=0.0 metalness
        repeatX,
        repeatY,
        wrapS,
        wrapT,
        anisotropy,
        priority
      })
    : null;

  const result = {
    map,
    normalMap,
    roughnessMap: ormMap,
    aoMap: ormMap
  };

  PBR_SET_CACHE.set(setKey, result);
  return result;
}
