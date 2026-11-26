import * as THREE from 'three';
import {
  H,
  WALL_T,
  FULL_FLOOR_PTS,
  WALKABLE_POLY,
  CEILING_LEDS,
  DOOR_GEOM,
  WALL_SURFACES_META,
  FULL_FLOOR_AREA_M2,
  WALKABLE_AREA_M2
} from './constants.js';

// =============================================================================
// 1. CURRENCY & DEFAULT COLOMBIAN MARKET PRICES (COP)
// =============================================================================

export const DEFAULT_PRICES_COP = {
  wpc: 85000,
  cabecero: 420000,
  moldura: 160000,
  galeria: 180000,
  repisa: 95000,
  cuadro: 85000,
  pegboard: 130000,
  panel: 65000,
  lampara: 260000,
  velador: 115000,
  aplique: 110000,
  ledbar: 65000,
  mesanoche: 290000,
  mesa_aux: 190000,
  banca: 380000,
  cajonera: 680000,
  zapatero: 180000,
  puff: 280000,
  cortina: 170000,
  closet_listones: 1650000,
  closet_vidrio: 2150000,
  closet_liso: 1450000,
  escritorio: 520000,
  alfombra: 240000,
  planta: 120000,
  sansevieria: 65000,
  guitar_tele: 0,
  guitar_fender_acustica: 0,
  guitar_acustica_pared: 0,
  elevador_monitor: 120000,
  guitar_stand: 75000,
  custom: 150000,
  paint_liter: 32000,
  paint_gallon: 105000,
  floor_spc_m2: 89000,
  closet_led: 95000
};

export const CURRENCY_META = {
  COP: { code: 'COP', label: 'COP ($)', symbol: '$', rateFromCop: 1, locale: 'es-CO' },
  USD: { code: 'USD', label: 'USD ($)', symbol: '$', rateFromCop: 1 / 4200, locale: 'es-CO' },
  MXN: { code: 'MXN', label: 'MXN ($)', symbol: '$', rateFromCop: 1 / 210, locale: 'es-CO' },
  EUR: { code: 'EUR', label: 'EUR (€)', symbol: '€', rateFromCop: 1 / 4550, locale: 'es-CO' }
};

export const BOM_STATUSES = ['idea', 'cotizado', 'comprado', 'instalado'];

export const BOM_STATUS_META = {
  idea:      { id: 'idea',      label: 'Idea',      color: '#94a3b8' },
  cotizado:  { id: 'cotizado',  label: 'Cotizado',  color: '#f59e0b' },
  comprado:  { id: 'comprado',  label: 'Comprado',  color: '#38bdf8' },
  instalado: { id: 'instalado', label: 'Instalado', color: '#10b981' }
};

export const NOTE_CATEGORIES = {
  arreglo:      { id: 'arreglo',      label: 'Arreglo / Obra',          color: '#f59e0b', short: 'Obra' },
  compra:       { id: 'compra',       label: 'Compra',                  color: '#10b981', short: 'Compra' },
  electricidad: { id: 'electricidad', label: 'Enchufes / Cables / Luz', color: '#38bdf8', short: 'Eléctr.' },
  idea:         { id: 'idea',         label: 'Idea Creativa',           color: '#a855f7', short: 'Idea' }
};

const KNOWN_COLOR_NAMES = {
  '#ffffff': 'Blanco Puro',
  '#f2f4f7': 'Blanco Cielo',
  '#f0e8dc': 'Lino Cálido',
  '#ece4d6': 'Arena Japandi',
  '#e8dfd1': 'Crema Piedra',
  '#d8dde3': 'Gris Estudio',
  '#d8c3b4': 'Terracota Suave',
  '#c9b8a3': 'Greige Natural',
  '#c5d0c4': 'Verde Salvia',
  '#8ca189': 'Salvia Profundo',
  '#6e7f6b': 'Oliva Mate',
  '#b96d54': 'Terracota Barro',
  '#3b4d63': 'Azul Pizarra',
  '#2d3748': 'Carbón Grafito',
  '#1e293b': 'Pizarra Oscuro',
  '#d4b48c': 'Roble Arena',
  '#b8895a': 'Roble Natural'
};

const FLOOR_STYLE_LABELS = {
  porcelain:   'Porcelanato Actual',
  spc_oak:     'Piso SPC Roble Natural',
  spc_walnut:  'Piso SPC Nogal Oscuro',
  spc_ash:     'Piso SPC Fresno Claro',
  spc_herringbone: 'Piso SPC Espiga',
  herringbone: 'Piso SPC Espiga',
  microcement: 'Microcemento Pulido',
  wood_oak:    'Piso Laminado Roble',
  terrazzo:    'Terrazo Mineral'
};

const CLOSET_STYLE_LABELS = {
  travertine:   'Cemento / Travertino Actual',
  white_plaster:'Clóset Estuco Blanco Mate',
  white:        'Clóset Pintura Blanca Mate',
  whitewash:    'Clóset Blanco Satinado',
  oak_wood:     'Revestimiento Clóset Roble',
  walnut_wood:  'Revestimiento Clóset Nogal',
  wood:         'Revestimiento Clóset Madera',
  charcoal:     'Clóset Gris Carbón Mate',
  microcement:  'Clóset Microcemento'
};

const GALLON_LITERS = 3.78;
const QUART_LITERS = 0.95;

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function normalizeHex(hex, fallback = '#ffffff') {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

function normalizeSplitPct(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0.42;
  const ratio = n > 1 ? n / 100 : n;
  return Math.max(0.1, Math.min(0.9, ratio));
}

function getFriendlyColorName(hex) {
  const norm = normalizeHex(hex, '#ffffff');
  return KNOWN_COLOR_NAMES[norm] || norm.toUpperCase();
}

export function formatMoney(amountCop, currency = 'COP') {
  const code = String(currency || 'COP').toUpperCase();
  const cfg = CURRENCY_META[code] || CURRENCY_META.COP;
  const safeCop = Number.isFinite(Number(amountCop)) ? Number(amountCop) : 0;
  const converted = safeCop * cfg.rateFromCop;
  const absVal = Math.abs(converted);
  const sign = converted < 0 ? '-' : '';
  const decimals = (cfg.code === 'USD' || cfg.code === 'EUR') && absVal > 0 && absVal < 10 ? 2 : 0;
  const rounded = decimals === 0 ? Math.round(absVal) : Math.round(absVal * 100) / 100;
  const formatted = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(rounded);
  return `${sign}${cfg.symbol}${formatted} ${cfg.code}`;
}

// =============================================================================
// 2. AUTOMATIC PAINT & FLOOR MATERIAL CALCULATOR
// =============================================================================

function computePaintContainers(litersNeeded, literPrice, gallonPrice) {
  if (litersNeeded <= 0) {
    return { gallons: 0, quarts: 0, containerLabel: '0 L', estimatedCostCop: 0 };
  }
  let gallons = Math.floor(litersNeeded / GALLON_LITERS);
  const rem = litersNeeded - gallons * GALLON_LITERS;
  let quarts = rem > 0.01 ? Math.ceil(rem / QUART_LITERS) : 0;

  if (gallons === 0 && quarts === 0) {
    quarts = 1;
  }
  // Upgrade to an extra gallon if 4+ quarts or if quarts cost >= 1 gallon
  if (quarts >= 4 || (quarts > 0 && quarts * literPrice >= gallonPrice)) {
    gallons += 1;
    quarts = 0;
  }

  const parts = [];
  if (gallons > 0) parts.push(`${gallons} ${gallons === 1 ? 'galón' : 'galones'}`);
  if (quarts > 0) parts.push(`${quarts} ${quarts === 1 ? 'cuarto' : 'cuartos'}`);

  const estimatedCostCop = gallons * gallonPrice + quarts * literPrice;
  return {
    gallons,
    quarts,
    containerLabel: parts.join(' + '),
    estimatedCostCop
  };
}

export function calculateMaterialsSummary(surfaceState = null, opts = {}) {
  const coverageM2PerLiter = Math.max(1, Number(opts.coverageM2PerLiter) || 10);
  const coats = Math.max(1, Number(opts.coats) || 2);
  const wasteFactor = Math.max(1, Number(opts.wasteFactor) || 1.10);
  const includeUnchanged = Boolean(opts.includeUnchanged);
  const prices = { ...DEFAULT_PRICES_COP, ...(opts.prices || {}) };

  const wallsMap = surfaceState && typeof surfaceState.walls === 'object' ? surfaceState.walls : null;
  const legacyWallTint = !wallsMap && surfaceState?.wallTint ? normalizeHex(surfaceState.wallTint) : null;

  const byColor = new Map();

  function addPaintArea(hexColor, areaM2, surfaceMeta, style, partLabel = '') {
    if (areaM2 <= 0.001) return;
    const norm = normalizeHex(hexColor);
    let bucket = byColor.get(norm);
    if (!bucket) {
      bucket = {
        color: norm,
        colorName: getFriendlyColorName(norm),
        rawAreaM2: 0,
        surfaces: []
      };
      byColor.set(norm, bucket);
    }
    bucket.rawAreaM2 += areaM2;
    bucket.surfaces.push({
      id: surfaceMeta.id,
      label: partLabel ? `${surfaceMeta.label} (${partLabel})` : surfaceMeta.label,
      areaM2: round2(areaM2),
      style
    });
  }

  for (const [surfaceId, meta] of Object.entries(WALL_SURFACES_META)) {
    const defaultColor = normalizeHex(meta.defaultColor || '#ffffff');
    let wallCfg = wallsMap ? wallsMap[surfaceId] : null;
    if (!wallCfg && legacyWallTint && surfaceId !== 'ceiling') {
      wallCfg = { style: 'solid', color: legacyWallTint };
    }

    const style = String(wallCfg?.style || 'solid').toLowerCase();
    const color = normalizeHex(wallCfg?.color || defaultColor, defaultColor);
    const accentColor = normalizeHex(wallCfg?.accentColor || '#c8b6a2', '#c8b6a2');
    const netArea = Number(meta.netAreaM2) || 0;
    const isBaseDefault = color === defaultColor;

    if (style === 'solid') {
      if (!isBaseDefault || includeUnchanged) {
        addPaintArea(color, netArea, meta, style);
      }
    } else if (style === 'limewash') {
      addPaintArea(color, netArea, meta, style, 'limewash');
    } else if (style === 'bicolor') {
      const splitPct = normalizeSplitPct(wallCfg?.splitHeightPct ?? wallCfg?.splitPct ?? 0.42);
      const upperArea = netArea * (1 - splitPct);
      const lowerArea = netArea * splitPct;
      if (!isBaseDefault || includeUnchanged) {
        addPaintArea(color, upperArea, meta, style, 'superior');
      }
      if (accentColor !== defaultColor || includeUnchanged) {
        addPaintArea(accentColor, lowerArea, meta, style, 'zócalo bicolor');
      }
    } else if (style === 'arch') {
      if (!isBaseDefault || includeUnchanged) {
        addPaintArea(color, netArea, meta, style, 'base');
      }
      if (accentColor !== defaultColor || includeUnchanged) {
        addPaintArea(accentColor, netArea * 0.42, meta, style, 'arco decorativo');
      }
    } else if (style === 'stripes') {
      if (!isBaseDefault || includeUnchanged) {
        addPaintArea(color, netArea * 0.60, meta, style, 'rayas base 60%');
      }
      if (accentColor !== defaultColor || includeUnchanged) {
        addPaintArea(accentColor, netArea * 0.40, meta, style, 'rayas acento 40%');
      }
    } else {
      if (!isBaseDefault || includeUnchanged) {
        addPaintArea(color, netArea, meta, style);
      }
    }
  }

  const paintGroups = [];
  let totalPaintAreaM2 = 0;
  let totalPaintLiters = 0;
  let totalPaintCostCop = 0;

  for (const bucket of byColor.values()) {
    const areaM2 = round2(bucket.rawAreaM2);
    const litersNeeded = round2(((bucket.rawAreaM2 * coats) / coverageM2PerLiter) * wasteFactor);
    const containers = computePaintContainers(litersNeeded, prices.paint_liter, prices.paint_gallon);

    totalPaintAreaM2 += areaM2;
    totalPaintLiters += litersNeeded;
    totalPaintCostCop += containers.estimatedCostCop;

    paintGroups.push({
      color: bucket.color,
      colorName: bucket.colorName,
      areaM2,
      litersNeeded,
      coats,
      gallons: containers.gallons,
      quarts: containers.quarts,
      containerLabel: containers.containerLabel,
      estimatedCostCop: containers.estimatedCostCop,
      surfaces: bucket.surfaces
    });
  }

  paintGroups.sort((a, b) => b.areaM2 - a.areaM2);

  // Floor upgrade (when not keeping current porcelain)
  const floorStyle = surfaceState?.floorStyle || 'porcelain';
  let floorUpgrade = null;
  if (floorStyle && floorStyle !== 'porcelain') {
    const requiredAreaM2 = round2(FULL_FLOOR_AREA_M2 * wasteFactor);
    const unitPriceCop = prices.floor_spc_m2;
    const estimatedCostCop = Math.round(requiredAreaM2 * unitPriceCop);
    floorUpgrade = {
      style: floorStyle,
      label: FLOOR_STYLE_LABELS[floorStyle] || `Piso ${floorStyle}`,
      baseAreaM2: FULL_FLOOR_AREA_M2,
      areaM2: requiredAreaM2,
      unitPriceCop,
      estimatedCostCop
    };
  }

  // Closet interior finish and/or LED strip upgrade
  const closetStyle = surfaceState?.closetStyle || 'travertine';
  const closetStyleChanged = Boolean(closetStyle && closetStyle !== 'travertine');
  const closetLedEnabled = Boolean(surfaceState?.closetLed?.enabled);
  let closetUpgrade = null;

  if (closetStyleChanged || closetLedEnabled) {
    const isWoodCladding = /wood|oak|walnut|melamine|roble|nogal/i.test(closetStyle);
    const styleCostCop = closetStyleChanged ? (isWoodCladding ? 185000 : 95000) : 0;
    const ledCostCop = closetLedEnabled ? prices.closet_led : 0;
    closetUpgrade = {
      style: closetStyle,
      styleLabel: CLOSET_STYLE_LABELS[closetStyle] || `Clóset ${closetStyle}`,
      styleChanged: closetStyleChanged,
      styleCostCop,
      ledEnabled: closetLedEnabled,
      ledColor: surfaceState?.closetLed?.color || '#ffd699',
      ledCostCop,
      estimatedCostCop: styleCostCop + ledCostCop
    };
  }

  totalPaintAreaM2 = round2(totalPaintAreaM2);
  totalPaintLiters = round2(totalPaintLiters);
  const totalMaterialsCostCop =
    totalPaintCostCop +
    (floorUpgrade ? floorUpgrade.estimatedCostCop : 0) +
    (closetUpgrade ? closetUpgrade.estimatedCostCop : 0);

  return {
    paintGroups,
    totalPaintAreaM2,
    totalPaintLiters,
    totalPaintCostCop,
    floorUpgrade,
    closetUpgrade,
    totalMaterialsCostCop,
    assumptions: { coverageM2PerLiter, coats, wasteFactor }
  };
}

// =============================================================================
// 3. LIVE SHOPPING LIST / BILL OF MATERIALS (BOM)
// =============================================================================

export function getBomItemKey(item) {
  const cat = item.catalogType || 'custom';
  const name = item.name || 'Mueble';
  const w = Math.round(Number(item.w) || 0);
  const d = Math.round(Number(item.d) || 0);
  const h = Math.round(Number(item.h) || 0);
  return `${cat}|${name}|${w}x${d}x${h}`;
}

export function buildShoppingList(movableItems = [], surfaceState = null, userItemMeta = {}, opts = {}) {
  const safeList = Array.isArray(movableItems) ? movableItems : [];
  const metaMap = userItemMeta && typeof userItemMeta === 'object' ? userItemMeta : {};
  const grouped = new Map();

  for (const item of safeList) {
    if (!item || item.isCore) continue;
    const isVisible = item.group ? item.group.visible !== false : item.visible !== false;
    if (!isVisible) continue;

    const key = getBomItemKey(item);
    let entry = grouped.get(key);
    if (!entry) {
      const catalogType = item.catalogType || 'custom';
      const defaultUnitPriceCop =
        DEFAULT_PRICES_COP[catalogType] !== undefined
          ? DEFAULT_PRICES_COP[catalogType]
          : DEFAULT_PRICES_COP.custom;
      const uMeta = metaMap[key] || {};
      const hasCustomPrice =
        uMeta.unitPriceCop !== undefined &&
        uMeta.unitPriceCop !== null &&
        uMeta.unitPriceCop !== '' &&
        Number.isFinite(Number(uMeta.unitPriceCop));
      const unitPriceCop = hasCustomPrice ? Math.max(0, Math.round(Number(uMeta.unitPriceCop))) : defaultUnitPriceCop;
      const status = BOM_STATUSES.includes(uMeta.status) ? uMeta.status : 'idea';

      const w = Math.round(Number(item.w) || 0);
      const d = Math.round(Number(item.d) || 0);
      const h = Math.round(Number(item.h) || 0);

      entry = {
        key,
        catalogType,
        name: item.name || 'Mueble',
        dims: { w, d, h },
        dimsLabel: `${w}×${d}×${h} cm`,
        finishColor: item.finishColor || null,
        qty: 0,
        itemIds: [],
        defaultUnitPriceCop,
        unitPriceCop,
        isCustomPrice: hasCustomPrice,
        totalPriceCop: 0,
        url: typeof uMeta.url === 'string' ? uMeta.url.trim() : '',
        status,
        note: typeof uMeta.note === 'string' ? uMeta.note : ''
      };
      grouped.set(key, entry);
    }

    entry.qty += 1;
    if (item.id !== undefined) entry.itemIds.push(item.id);
    entry.totalPriceCop = entry.unitPriceCop * entry.qty;
  }

  const items = Array.from(grouped.values()).sort((a, b) => b.totalPriceCop - a.totalPriceCop);
  const materials = calculateMaterialsSummary(surfaceState, opts);

  const totalsByStatus = {
    idea: 0,
    cotizado: 0,
    comprado: 0,
    instalado: 0
  };

  let furnitureTotalCop = 0;
  let itemCount = 0;

  for (const row of items) {
    furnitureTotalCop += row.totalPriceCop;
    itemCount += row.qty;
    totalsByStatus[row.status] += row.totalPriceCop;
  }

  const matMetaStatus = metaMap.__materials__?.status;
  const materialsStatus = BOM_STATUSES.includes(matMetaStatus) ? matMetaStatus : 'idea';
  totalsByStatus[materialsStatus] += materials.totalMaterialsCostCop;

  const grandTotalCop = furnitureTotalCop + materials.totalMaterialsCostCop;
  const remainingToBuyCop = totalsByStatus.idea + totalsByStatus.cotizado;

  return {
    items,
    materials,
    totalsByStatus,
    furnitureTotalCop,
    grandTotalCop,
    remainingToBuyCop,
    itemCount
  };
}

// =============================================================================
// 4. 3D SPATIAL POST-IT NOTES MANAGER
// =============================================================================

const _projVec = new THREE.Vector3();

function tagHelperObject(obj) {
  obj.userData.noFidelitySwap = true;
  obj.userData.skipMirror = true;
  obj.userData.skipReflectorLayer = true;
  obj.userData.cannotReceiveAO = true;
  obj.castShadow = false;
  obj.receiveShadow = false;
}

function truncateText(text, maxLen = 28) {
  const clean = String(text || '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function createNotesManager(scene, { labelsLayer = null, onSelectNote = null } = {}) {
  const notesGroup = new THREE.Group();
  notesGroup.name = 'room-notes-group';
  tagHelperObject(notesGroup);
  if (scene) scene.add(notesGroup);

  // Shared lightweight geometries & per-category materials (zero per-note GPU leaks)
  const stemGeo = new THREE.CylinderGeometry(0.42, 0.18, 11.0, 8);
  stemGeo.translate(0, 5.5, 0);
  const headGeo = new THREE.SphereGeometry(2.6, 14, 10);
  const haloGeo = new THREE.SphereGeometry(3.8, 12, 8);
  const baseDotGeo = new THREE.CircleGeometry(2.1, 14);
  baseDotGeo.rotateX(-Math.PI / 2);

  const stemMat = new THREE.MeshBasicMaterial({ color: '#1e293b' });
  const catMats = {};
  for (const [catId, catDef] of Object.entries(NOTE_CATEGORIES)) {
    catMats[catId] = {
      head: new THREE.MeshBasicMaterial({ color: catDef.color }),
      halo: new THREE.MeshBasicMaterial({
        color: catDef.color,
        transparent: true,
        opacity: 0.28,
        depthWrite: false
      }),
      base: new THREE.MeshBasicMaterial({
        color: catDef.color,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    };
  }

  let notesVisible = true;
  let nextSeq = 1;
  const records = []; // [{ data, pinGroup, headMesh, haloMesh, baseMesh, el }]

  function resolveCategory(cat) {
    return NOTE_CATEGORIES[cat] ? cat : 'idea';
  }

  function makeNoteDataCopy(rec, index) {
    return {
      id: rec.data.id,
      index: index + 1,
      x: rec.data.x,
      y: rec.data.y,
      z: rec.data.z,
      text: rec.data.text,
      category: rec.data.category,
      createdAt: rec.data.createdAt
    };
  }

  function buildPinGroup(data) {
    const cat = resolveCategory(data.category);
    const mats = catMats[cat];

    const pinGroup = new THREE.Group();
    pinGroup.position.set(data.x, data.y, data.z);
    pinGroup.userData.noteId = data.id;
    tagHelperObject(pinGroup);

    const stemMesh = new THREE.Mesh(stemGeo, stemMat);
    tagHelperObject(stemMesh);

    const headMesh = new THREE.Mesh(headGeo, mats.head);
    headMesh.position.y = 11.5;
    headMesh.userData.noteId = data.id;
    tagHelperObject(headMesh);

    const haloMesh = new THREE.Mesh(haloGeo, mats.halo);
    haloMesh.position.y = 11.5;
    haloMesh.userData.noteId = data.id;
    tagHelperObject(haloMesh);

    const baseMesh = new THREE.Mesh(baseDotGeo, mats.base);
    baseMesh.position.y = 0.25;
    tagHelperObject(baseMesh);

    pinGroup.add(stemMesh, headMesh, haloMesh, baseMesh);
    notesGroup.add(pinGroup);
    return { pinGroup, headMesh, haloMesh, baseMesh };
  }

  function stylePillElement(el, data, index) {
    const cat = NOTE_CATEGORIES[resolveCategory(data.category)];
    el.dataset.noteId = data.id;
    el.dataset.category = cat.id;
    el.title = `[${cat.label}] ${data.text}`;
    el.textContent = '';

    const badge = document.createElement('span');
    badge.className = 'note-pin-num';
    badge.textContent = String(index + 1);
    badge.style.display = 'inline-flex';
    badge.style.alignItems = 'center';
    badge.style.justifyContent = 'center';
    badge.style.width = '16px';
    badge.style.height = '16px';
    badge.style.borderRadius = '999px';
    badge.style.background = cat.color;
    badge.style.color = '#0f172a';
    badge.style.fontWeight = '700';
    badge.style.fontSize = '10px';
    badge.style.flexShrink = '0';

    const txt = document.createElement('span');
    txt.className = 'note-pin-text';
    txt.textContent = truncateText(data.text || cat.short, 26);

    el.style.borderColor = cat.color;
    el.append(badge, txt);
  }

  function createPillElement(rec, index) {
    if (!labelsLayer || typeof document === 'undefined') return null;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'note-pin-tag';
    el.style.position = 'absolute';
    el.style.transform = 'translate(-50%, -100%)';
    el.style.pointerEvents = 'auto';
    el.style.cursor = 'pointer';
    el.style.display = notesVisible ? 'inline-flex' : 'none';
    el.style.alignItems = 'center';
    el.style.gap = '5px';
    el.style.padding = '3px 8px 3px 4px';
    el.style.borderRadius = '999px';
    el.style.border = '1.5px solid #a855f7';
    el.style.background = 'rgba(15, 23, 42, 0.88)';
    el.style.color = '#f8fafc';
    el.style.fontSize = '11px';
    el.style.fontWeight = '500';
    el.style.lineHeight = '1.15';
    el.style.whiteSpace = 'nowrap';
    el.style.boxShadow = '0 4px 12px rgba(0,0,0,0.35)';
    el.style.backdropFilter = 'blur(6px)';

    stylePillElement(el, rec.data, index);

    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (typeof onSelectNote === 'function') {
        const idx = records.indexOf(rec);
        onSelectNote(makeNoteDataCopy(rec, idx >= 0 ? idx : 0));
      }
    });

    labelsLayer.appendChild(el);
    return el;
  }

  function reindexPills() {
    for (let i = 0; i < records.length; i++) {
      if (records[i].el) {
        stylePillElement(records[i].el, records[i].data, i);
      }
    }
  }

  function addNote({ id, x = 115, y = 0, z = 175, text = '', category = 'idea', createdAt } = {}) {
    const noteId = id || `note_${Date.now().toString(36)}_${nextSeq++}`;
    const data = {
      id: noteId,
      x: round2(Number(x) || 0),
      y: round2(Math.max(0, Number(y) || 0)),
      z: round2(Number(z) || 0),
      text: String(text || '').trim() || 'Nota de obra',
      category: resolveCategory(category),
      createdAt: createdAt || new Date().toISOString()
    };

    const pinParts = buildPinGroup(data);
    const rec = { data, ...pinParts, el: null };
    records.push(rec);
    rec.el = createPillElement(rec, records.length - 1);

    return makeNoteDataCopy(rec, records.length - 1);
  }

  function updateNote(id, patch = {}) {
    const idx = records.findIndex((r) => r.data.id === id);
    if (idx < 0) return null;
    const rec = records[idx];

    if (patch.text !== undefined) rec.data.text = String(patch.text).trim() || rec.data.text;
    if (patch.category !== undefined) {
      rec.data.category = resolveCategory(patch.category);
      const mats = catMats[rec.data.category];
      rec.headMesh.material = mats.head;
      rec.haloMesh.material = mats.halo;
      rec.baseMesh.material = mats.base;
    }
    if (patch.x !== undefined && Number.isFinite(Number(patch.x))) rec.data.x = round2(Number(patch.x));
    if (patch.y !== undefined && Number.isFinite(Number(patch.y))) rec.data.y = round2(Math.max(0, Number(patch.y)));
    if (patch.z !== undefined && Number.isFinite(Number(patch.z))) rec.data.z = round2(Number(patch.z));

    rec.pinGroup.position.set(rec.data.x, rec.data.y, rec.data.z);
    if (rec.el) stylePillElement(rec.el, rec.data, idx);
    return makeNoteDataCopy(rec, idx);
  }

  function removeNote(id) {
    const idx = records.findIndex((r) => r.data.id === id);
    if (idx < 0) return false;
    const [rec] = records.splice(idx, 1);
    notesGroup.remove(rec.pinGroup);
    if (rec.el && rec.el.parentNode) rec.el.parentNode.removeChild(rec.el);
    reindexPills();
    return true;
  }

  function clearNotes() {
    for (const rec of records) {
      notesGroup.remove(rec.pinGroup);
      if (rec.el && rec.el.parentNode) rec.el.parentNode.removeChild(rec.el);
    }
    records.length = 0;
  }

  function getNotes() {
    return records.map((rec, i) => makeNoteDataCopy(rec, i));
  }

  function setVisible(bool) {
    notesVisible = Boolean(bool);
    notesGroup.visible = notesVisible;
    for (const rec of records) {
      if (rec.el && !notesVisible) rec.el.style.display = 'none';
    }
  }

  function isVisible() {
    return notesVisible;
  }

  function projectLabels(camera, containerWidth, containerHeight) {
    if (!camera || !records.length) return;
    const w = Math.max(1, Number(containerWidth) || 1);
    const h = Math.max(1, Number(containerHeight) || 1);

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec.el) continue;
      if (!notesVisible) {
        rec.el.style.display = 'none';
        continue;
      }

      _projVec.set(rec.data.x, rec.data.y + 15.5, rec.data.z);
      _projVec.project(camera);

      // Behind camera or clipped outside depth frustum
      if (_projVec.z > 1 || _projVec.z < -1) {
        rec.el.style.display = 'none';
        continue;
      }

      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;

      if (sx < -120 || sx > w + 120 || sy < -80 || sy > h + 80) {
        rec.el.style.display = 'none';
        continue;
      }

      rec.el.style.display = 'inline-flex';
      rec.el.style.left = `${sx.toFixed(1)}px`;
      rec.el.style.top = `${sy.toFixed(1)}px`;
      rec.el.style.zIndex = String(Math.max(1, Math.min(999, Math.round((1 - _projVec.z) * 500))));
    }
  }

  function exportNotes() {
    return records.map((rec) => ({
      id: rec.data.id,
      x: rec.data.x,
      y: rec.data.y,
      z: rec.data.z,
      text: rec.data.text,
      category: rec.data.category,
      createdAt: rec.data.createdAt
    }));
  }

  function restoreNotes(arr) {
    clearNotes();
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      addNote(item);
    }
  }

  function dispose() {
    clearNotes();
    if (scene) scene.remove(notesGroup);
    stemGeo.dispose();
    headGeo.dispose();
    haloGeo.dispose();
    baseDotGeo.dispose();
    stemMat.dispose();
    for (const entry of Object.values(catMats)) {
      entry.head.dispose();
      entry.halo.dispose();
      entry.base.dispose();
    }
  }

  return {
    group: notesGroup,
    addNote,
    updateNote,
    removeNote,
    clearNotes,
    getNotes,
    setVisible,
    isVisible,
    projectLabels,
    exportNotes,
    restoreNotes,
    dispose
  };
}

// =============================================================================
// 5. 2D ARCHITECTURAL TECHNICAL BLUEPRINT EXPORTER (SVG & 2x PNG)
// =============================================================================

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDateES(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: '2-digit' });
}

function getItemCoords(item) {
  const x = item.group ? item.group.position.x : (Number(item.x) || 0);
  const y = item.group ? item.group.position.y : (Number(item.y) || 0);
  const z = item.group ? item.group.position.z : (Number(item.z) || 0);
  const rotY = item.group ? item.group.rotation.y : (Number(item.rotY) || 0);
  return { x, y, z, rotY };
}

export function generateBlueprintSVG({
  movableItems = [],
  surfaceState = null,
  notes = [],
  userItemMeta = {},
  currency = 'COP',
  projectName = 'Mi Cuarto 3D · Plano de Remodelación',
  date = new Date()
} = {}) {
  const W = 900;
  const H_SVG = 1120;
  const S = 1.65; // px per cm (exact scale)
  const OX = 310; // room x=0 -> svg x=310
  const OY = 152; // room z=0 -> svg y=152

  const px = (x) => (OX + x * S).toFixed(2);
  const py = (z) => (OY + z * S).toFixed(2);
  const polyPoints = (pts) => pts.map((p) => `${px(p.x)},${py(p.z)}`).join(' ');

  const bom = buildShoppingList(movableItems, surfaceState, userItemMeta);
  const materials = bom.materials;

  // Outer architectural shell polygon (adds WALL_T = 11 cm exterior wall thickness)
  const outerShellPts = [
    { x: -WALL_T, z: -WALL_T },
    { x: 230 + WALL_T, z: -WALL_T },
    { x: 230 + WALL_T, z: 351.0 + WALL_T },
    { x: -53 - WALL_T, z: 350.4 + WALL_T },
    { x: -53 - WALL_T, z: 197.5 - WALL_T },
    { x: -WALL_T, z: 197.5 - WALL_T }
  ];

  // Structural columns
  const colBackPts = [
    { x: 0, z: 0 },
    { x: 83, z: 0 },
    { x: 83, z: 30 },
    { x: 0, z: 30 }
  ];
  const colEntrancePts = [
    { x: 93.0,  z: 305.2 },
    { x: 127.0, z: 303.3 },
    { x: 127.0, z: 350.8 },
    { x: 93.0,  z: 350.7 }
  ];

  // Built-in cement closet interior polygon
  const closetPolyPts = [
    { x: -53.0, z: 197.5 },
    { x: 0.0,   z: 197.5 },
    { x: 0.0,   z: 350.5 },
    { x: -53.0, z: 350.4 }
  ];

  // Full-length mirror covering 100% of central-south column width (34 cm wide)
  const mirDx = 127.0 - 93.0;
  const mirDz = 303.3 - 305.2;
  const mirLen = Math.hypot(mirDx, mirDz);
  const mirUx = mirDx / mirLen;
  const mirUz = mirDz / mirLen;
  const mirNx = mirDz / mirLen;   // inward normal into room (-Z)
  const mirNz = -mirDx / mirLen;
  const mirCx = (93.0 + 127.0) / 2 + mirNx * 2.4;
  const mirCz = (305.2 + 303.3) / 2 + mirNz * 2.4;
  const mirHalf = mirLen / 2;
  const mirA = { x: mirCx - mirUx * mirHalf, z: mirCz - mirUz * mirHalf };
  const mirB = { x: mirCx + mirUx * mirHalf, z: mirCz + mirUz * mirHalf };

  // Door swing geometry (80 cm opening inward toward right wall X=230)
  const dHinge = DOOR_GEOM.hinge;
  const dClosed = DOOR_GEOM.latchClosed;
  const dOpen = DOOR_GEOM.latchOpen;
  const dRadiusPx = (DOOR_GEOM.width * S).toFixed(2);
  const doorMidArcAngle = (DOOR_GEOM.closedAngle + DOOR_GEOM.openAngle) / 2;
  // Note: closedAngle ≈ +3.05 rad, openAngle ≈ -1.66 rad; compute midpoint cleanly via vector bisector
  const vClosedX = dClosed.x - dHinge.x;
  const vClosedZ = dClosed.z - dHinge.z;
  const vOpenX = dOpen.x - dHinge.x;
  const vOpenZ = dOpen.z - dHinge.z;
  const bisX = vClosedX + vOpenX;
  const bisZ = vClosedZ + vOpenZ;
  const bisLen = Math.hypot(bisX, bisZ) || 1;
  const doorLblX = dHinge.x + (bisX / bisLen) * (DOOR_GEOM.width * 0.62);
  const doorLblZ = dHinge.z + (bisZ / bisLen) * (DOOR_GEOM.width * 0.62);
  void doorMidArcAngle;

  // Dimension arrow helper (SVG line with crisp architectural ticks & centered pill label)
  function drawDimension(x1, z1, x2, z2, offsetPx, label, opts = {}) {
    const p1x = OX + x1 * S;
    const p1y = OY + z1 * S;
    const p2x = OX + x2 * S;
    const p2y = OY + z2 * S;
    const dx = p2x - p1x;
    const dy = p2y - p1y;
    const len = Math.hypot(dx, dy) || 1;
    // Perpendicular unit vector
    const nx = -dy / len;
    const ny = dx / len;
    const ax = p1x + nx * offsetPx;
    const ay = p1y + ny * offsetPx;
    const bx = p2x + nx * offsetPx;
    const by = p2y + ny * offsetPx;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle > 90 || angle < -90) angle += 180;

    const stroke = opts.color || '#334155';
    const extSign = offsetPx >= 0 ? 1 : -1;
    const extStart = extSign * 5;
    const extEnd = offsetPx + extSign * 6;
    const pillW = Math.max(44, label.length * 6.2 + 12);

    return `
      <g class="dim-line">
        <line x1="${(p1x + nx * extStart).toFixed(1)}" y1="${(p1y + ny * extStart).toFixed(1)}"
              x2="${(p1x + nx * extEnd).toFixed(1)}" y2="${(p1y + ny * extEnd).toFixed(1)}"
              stroke="#94a3b8" stroke-width="0.9" />
        <line x1="${(p2x + nx * extStart).toFixed(1)}" y1="${(p2y + ny * extStart).toFixed(1)}"
              x2="${(p2x + nx * extEnd).toFixed(1)}" y2="${(p2y + ny * extEnd).toFixed(1)}"
              stroke="#94a3b8" stroke-width="0.9" />
        <line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}"
              stroke="${stroke}" stroke-width="1.15" marker-start="url(#arrow-start)" marker-end="url(#arrow-end)" />
        <g transform="translate(${mx.toFixed(1)}, ${my.toFixed(1)}) rotate(${angle.toFixed(1)})">
          <rect x="${(-pillW / 2).toFixed(1)}" y="-8.5" width="${pillW.toFixed(1)}" height="17" rx="3" fill="#ffffff" stroke="#e2e8f0" stroke-width="0.8" />
          <text x="0" y="3.5" text-anchor="middle" font-size="10" font-weight="600" fill="${stroke}">${escapeXml(label)}</text>
        </g>
      </g>`;
  }

  // Visible movable items separated into Rugs -> Floor Furniture -> Wall-Mounted
  const visibleItems = (Array.isArray(movableItems) ? movableItems : []).filter((item) => {
    if (!item) return false;
    return item.group ? item.group.visible !== false : item.visible !== false;
  });

  const rugs = [];
  const floorFurniture = [];
  const wallItems = [];

  for (const item of visibleItems) {
    const isRug = Boolean(item.isRug || item.catalogType === 'alfombra');
    const isWall = Boolean(item.wallMount || item.id === 'tv');
    if (isRug) rugs.push(item);
    else if (isWall) wallItems.push(item);
    else floorFurniture.push(item);
  }

  function renderFurnitureItem(item, layer) {
    const { x, z, rotY } = getItemCoords(item);
    const w = Math.max(4, Number(item.w) || 40);
    const d = Math.max(3, Number(item.d) || 30);
    const wPx = w * S;
    const dPx = d * S;
    const cx = OX + x * S;
    const cy = OY + z * S;
    // Three.js rotY (+CCW around Y looking from +Y) maps to -rotY in SVG (+X right, +Y down)
    const svgDeg = (-rotY * 180) / Math.PI;
    const shortName = truncateText(item.name || item.catalogType || 'Mueble', 18);
    const dimTxt = `${Math.round(w)}×${Math.round(d)}`;

    let shapeMarkup = '';
    if (layer === 'rug') {
      const rugFill = item.finishColor || '#f1ece1';
      shapeMarkup = `
        <rect x="${(-wPx / 2).toFixed(1)}" y="${(-dPx / 2).toFixed(1)}" width="${wPx.toFixed(1)}" height="${dPx.toFixed(1)}"
              rx="3" fill="${escapeXml(rugFill)}" fill-opacity="0.45" stroke="#94a3b8" stroke-width="1.1" stroke-dasharray="5 3" />`;
    } else if (item.id === 'desk' || /escritorio en l/i.test(item.name || '')) {
      // Exact L-desk footprint (-41..41, -80..80 with cutout x>14, z>-40)
      const scaleX = w / 82;
      const scaleZ = d / 160;
      const lPts = [
        [-41, -80], [41, -80], [41, -40], [14, -40], [14, 80], [-41, 80]
      ].map(([lx, lz]) => `${(lx * scaleX * S).toFixed(1)},${(lz * scaleZ * S).toFixed(1)}`).join(' ');
      shapeMarkup = `
        <polygon points="${lPts}" fill="#f1f5f9" stroke="#1e293b" stroke-width="1.4" stroke-linejoin="round" />`;
    } else if (item.id === 'bed' || /^cama/i.test(item.name || '')) {
      // Bed with headboard bar, 2 pillows & blanket fold
      const hw = wPx / 2;
      const hd = dPx / 2;
      const pilW = wPx * 0.38;
      const pilH = Math.min(34, dPx * 0.16);
      shapeMarkup = `
        <rect x="${(-hw).toFixed(1)}" y="${(-hd).toFixed(1)}" width="${wPx.toFixed(1)}" height="${dPx.toFixed(1)}"
              rx="4" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5" />
        <rect x="${(-hw).toFixed(1)}" y="${(-hd).toFixed(1)}" width="${wPx.toFixed(1)}" height="8"
              rx="2" fill="#cbd5e1" stroke="#334155" stroke-width="1" />
        <rect x="${(-hw + wPx * 0.08).toFixed(1)}" y="${(-hd + 13).toFixed(1)}" width="${pilW.toFixed(1)}" height="${pilH.toFixed(1)}"
              rx="5" fill="#ffffff" stroke="#64748b" stroke-width="1" />
        <rect x="${(hw - wPx * 0.08 - pilW).toFixed(1)}" y="${(-hd + 13).toFixed(1)}" width="${pilW.toFixed(1)}" height="${pilH.toFixed(1)}"
              rx="5" fill="#ffffff" stroke="#64748b" stroke-width="1" />
        <line x1="${(-hw).toFixed(1)}" y1="${(-hd + dPx * 0.36).toFixed(1)}" x2="${hw.toFixed(1)}" y2="${(-hd + dPx * 0.36).toFixed(1)}"
              stroke="#64748b" stroke-width="1" stroke-dasharray="4 3" />`;
    } else if (item.id === 'piano' || /piano/i.test(item.name || '')) {
      const hw = wPx / 2;
      const hd = dPx / 2;
      shapeMarkup = `
        <rect x="${(-hw).toFixed(1)}" y="${(-hd).toFixed(1)}" width="${wPx.toFixed(1)}" height="${dPx.toFixed(1)}"
              rx="2" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.4" />
        <rect x="${(-hw + 4).toFixed(1)}" y="${(hd - Math.min(12, dPx * 0.32)).toFixed(1)}" width="${(wPx - 8).toFixed(1)}" height="${Math.min(10, dPx * 0.28).toFixed(1)}"
              fill="#ffffff" stroke="#475569" stroke-width="0.9" />`;
    } else if (layer === 'wall') {
      const isClosetDoor = /^closet_|^cortina$/.test(item.catalogType || '');
      shapeMarkup = `
        <rect x="${(-wPx / 2).toFixed(1)}" y="${(-dPx / 2).toFixed(1)}" width="${wPx.toFixed(1)}" height="${Math.max(5, dPx).toFixed(1)}"
              rx="1.5" fill="${isClosetDoor ? '#fde68a' : '#dbeafe'}" fill-opacity="0.85"
              stroke="${isClosetDoor ? '#b45309' : '#1d4ed8'}" stroke-width="1.2"
              ${isClosetDoor ? '' : 'stroke-dasharray="4 2"'} />`;
    } else {
      const fill = item.isCore ? '#e2e8f0' : '#fef3c7';
      const stroke = item.isCore ? '#334155' : '#92400e';
      shapeMarkup = `
        <rect x="${(-wPx / 2).toFixed(1)}" y="${(-dPx / 2).toFixed(1)}" width="${wPx.toFixed(1)}" height="${dPx.toFixed(1)}"
              rx="3" fill="${fill}" fill-opacity="0.90" stroke="${stroke}" stroke-width="1.3" />`;
    }

    // Readable upright label centered on the furniture footprint
    const minDim = Math.min(wPx, dPx);
    const maxDim = Math.max(wPx, dPx);
    let labelMarkup = '';
    if (layer === 'rug') {
      labelMarkup = `
        <text x="${cx.toFixed(1)}" y="${(cy + dPx * 0.36).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="600" fill="#64748b">
          ${escapeXml(shortName)} (${dimTxt})
        </text>`;
    } else if (minDim >= 36 && maxDim >= 52) {
      labelMarkup = `
        <g>
          <text x="${cx.toFixed(1)}" y="${(cy - 2).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a">${escapeXml(shortName)}</text>
          <text x="${cx.toFixed(1)}" y="${(cy + 10).toFixed(1)}" text-anchor="middle" font-size="8.2" fill="#475569">${dimTxt} cm</text>
        </g>`;
    } else if (maxDim >= 28 && layer !== 'wall') {
      labelMarkup = `
        <text x="${cx.toFixed(1)}" y="${(cy + 3).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="600" fill="#0f172a">${escapeXml(truncateText(shortName, 12))}</text>`;
    }

    return `
      <g class="bp-item">
        <g transform="translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${svgDeg.toFixed(2)})">
          ${shapeMarkup}
        </g>
        ${labelMarkup}
      </g>`;
  }

  // Pinned 3D notes mapped onto 2D floor plan
  const safeNotes = Array.isArray(notes) ? notes : [];
  const notesMarkersMarkup = safeNotes.map((n, idx) => {
    const cat = NOTE_CATEGORIES[n.category] || NOTE_CATEGORIES.idea;
    const nx = OX + (Number(n.x) || 0) * S;
    const ny = OY + (Number(n.z) || 0) * S;
    return `
      <g class="bp-note-pin">
        <circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="10.5" fill="${cat.color}" stroke="#ffffff" stroke-width="2.2" />
        <circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="10.5" fill="none" stroke="#0f172a" stroke-width="0.7" />
        <text x="${nx.toFixed(1)}" y="${(ny + 3.6).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">${idx + 1}</text>
      </g>`;
  }).join('');

  const extraMaterialsLines = [];
  if (materials.floorUpgrade) {
    extraMaterialsLines.push(`Piso: ${materials.floorUpgrade.label} (${materials.floorUpgrade.areaM2} m²)`);
  }
  if (materials.closetUpgrade) {
    const parts = [];
    if (materials.closetUpgrade.styleChanged) parts.push(materials.closetUpgrade.styleLabel);
    if (materials.closetUpgrade.ledEnabled) parts.push('LED Clóset');
    extraMaterialsLines.push(`Clóset: ${parts.join(' + ')}`);
  }

  // Bottom Title Block: Paint Swatches (dynamically capped so extra lines never overlap)
  const maxPaintRows = extraMaterialsLines.length >= 2 ? 2 : (extraMaterialsLines.length === 1 ? 3 : 4);
  const shownPaintGroups = materials.paintGroups.slice(0, maxPaintRows);
  const hiddenPaintCount = Math.max(0, materials.paintGroups.length - shownPaintGroups.length);

  const paintSwatchesMarkup = (() => {
    if (!materials.paintGroups.length) {
      return `<text x="316" y="874" font-size="10.2" fill="#64748b">Sin cambios de pintura (paredes blancas actuales)</text>`;
    }
    return shownPaintGroups.map((pg, idx) => {
      const rowY = 872 + idx * 22;
      return `
        <g>
          <rect x="316" y="${rowY - 10}" width="13" height="13" rx="3" fill="${escapeXml(pg.color)}" stroke="#334155" stroke-width="0.9" />
          <text x="335" y="${rowY}" font-size="9.8" font-weight="600" fill="#0f172a">${escapeXml(truncateText(pg.colorName, 15))}</text>
          <text x="584" y="${rowY}" text-anchor="end" font-size="9.2" fill="#334155">${pg.areaM2} m² · ${pg.litersNeeded} L (${escapeXml(pg.containerLabel)})</text>
        </g>`;
    }).join('');
  })();

  const paintSummaryY = materials.paintGroups.length > 0
    ? 874 + shownPaintGroups.length * 22
    : 894;
  const extraMatStartY = paintSummaryY + (materials.paintGroups.length > 0 ? 18 : 2);

  // Notes legend strip inside bottom block (if any notes exist)
  const notesLegendMarkup = safeNotes.length > 0
    ? (() => {
      const maxNotes = 6;
      const shown = safeNotes.slice(0, maxNotes);
      const col1 = shown.slice(0, 3);
      const col2 = shown.slice(3, 6);
      const renderNoteRow = (n, globalIdx, xBase, rowIdx) => {
        const cat = NOTE_CATEGORIES[n.category] || NOTE_CATEGORIES.idea;
        const ry = 1025 + rowIdx * 20;
        return `
          <g>
            <circle cx="${xBase + 7}" cy="${ry - 3.5}" r="7" fill="${cat.color}" />
            <text x="${xBase + 7}" y="${ry}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#ffffff">${globalIdx + 1}</text>
            <text x="${xBase + 19}" y="${ry}" font-size="9.5" fill="#1e293b">
              <tspan font-weight="700">[${escapeXml(cat.short)}]</tspan> ${escapeXml(truncateText(n.text, 44))}
            </text>
          </g>`;
      };
      return `
        <line x1="36" y1="1002" x2="864" y2="1002" stroke="#cbd5e1" stroke-width="1" />
        <text x="36" y="1015" font-size="9" font-weight="700" letter-spacing="0.8" fill="#64748b">NOTAS DE OBRA EN PLANO (${safeNotes.length})</text>
        ${col1.map((n, i) => renderNoteRow(n, i, 36, i + 0.6)).join('')}
        ${col2.map((n, i) => renderNoteRow(n, i + 3, 456, i + 0.6)).join('')}
      `;
    })()
    : `
      <line x1="36" y1="1028" x2="864" y2="1028" stroke="#e2e8f0" stroke-width="1" />
      <text x="36" y="1052" font-size="9.5" fill="#64748b">
        Leyenda: Muros estructurales con achurado diagonal · Clóset empotrado con achurado suave · Arco punteado = giro real de puerta 80 cm hacia pared derecha.
      </text>
      <text x="36" y="1070" font-size="9.5" fill="#64748b">
        Generado con Mi Cuarto 3D · Medidas en centímetros (cm) · Áreas de pintura calculadas descontando puerta (1.64 m²), espejo (0.44 m²) y A/C.
      </text>
    `;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H_SVG}" width="${W}" height="${H_SVG}">
  <defs>
    <pattern id="wall-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="7" stroke="#334155" stroke-width="1.3" />
    </pattern>
    <pattern id="closet-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <line x1="0" y1="0" x2="0" y2="9" stroke="#cbd5e1" stroke-width="1" />
    </pattern>
    <pattern id="bp-grid" width="33" height="33" patternUnits="userSpaceOnUse">
      <path d="M 33 0 L 0 0 0 33" fill="none" stroke="#f1f5f9" stroke-width="0.9" />
    </pattern>
    <marker id="arrow-start" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 8 1 L 2 5 L 8 9" fill="none" stroke="#334155" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </marker>
    <marker id="arrow-end" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 2 1 L 8 5 L 2 9" fill="none" stroke="#334155" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </marker>
  </defs>

  <style>
    text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  </style>

  <!-- Crisp White Architectural Paper Background -->
  <rect x="0" y="0" width="${W}" height="${H_SVG}" fill="#ffffff" />
  <rect x="20" y="20" width="${W - 40}" height="${H_SVG - 40}" fill="none" stroke="#0f172a" stroke-width="1.8" />
  <rect x="25" y="25" width="${W - 50}" height="${H_SVG - 50}" fill="none" stroke="#cbd5e1" stroke-width="0.8" />

  <!-- Subtle 20 cm Architectural Reference Grid inside Drawing Area -->
  <rect x="26" y="80" width="${W - 52}" height="744" fill="url(#bp-grid)" />

  <!-- Header Bar -->
  <rect x="25" y="25" width="${W - 50}" height="55" fill="#f8fafc" />
  <line x1="25" y1="80" x2="${W - 25}" y2="80" stroke="#0f172a" stroke-width="1.4" />
  <text x="42" y="51" font-size="16" font-weight="800" fill="#0f172a">${escapeXml(projectName)}</text>
  <text x="42" y="68" font-size="10.5" fill="#475569">PLANO ARQUITECTÓNICO A ESCALA · PLANTA AMOBLADA &amp; COTAS REALES (cm)</text>

  <g transform="translate(856, 52)" text-anchor="end">
    <text x="0" y="-4" font-size="10.5" font-weight="700" fill="#0f172a">ESCALA 1:25 · h = ${H} cm</text>
    <text x="0" y="12" font-size="9.5" fill="#64748b">Fecha: ${escapeXml(fmtDateES(date))}</text>
  </g>

  <!-- Floor Plan Group -->
  <g id="floor-plan">
    <!-- Outer Wall Thickness Poché -->
    <polygon points="${polyPoints(outerShellPts)}" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="miter" />
    <polygon points="${polyPoints(outerShellPts)}" fill="url(#wall-hatch)" opacity="0.55" />

    <!-- Full Interior Floor (Walkable + Closet) -->
    <polygon points="${polyPoints(FULL_FLOOR_PTS)}" fill="#ffffff" stroke="#0f172a" stroke-width="2.1" stroke-linejoin="miter" />

    <!-- Built-in Closet Interior Cement Hatching -->
    <polygon points="${polyPoints(closetPolyPts)}" fill="#f8fafc" stroke="none" />
    <polygon points="${polyPoints(closetPolyPts)}" fill="url(#closet-hatch)" stroke="none" />
    <line x1="${px(0)}" y1="${py(197.5)}" x2="${px(0)}" y2="${py(350.5)}" stroke="#475569" stroke-width="1.2" stroke-dasharray="6 4" />
    <text x="${px(-26.5)}" y="${py(274)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#475569" transform="rotate(-90, ${px(-26.5)}, ${py(274)})">CLÓSET EMPOTRADO (53×153)</text>

    <!-- Walkable Floor Subtle Outline -->
    <polygon points="${polyPoints(WALKABLE_POLY)}" fill="none" stroke="#0f172a" stroke-width="1.8" />

    <!-- Structural Columns (Solid Poché) -->
    <polygon points="${polyPoints(colBackPts)}" fill="#cbd5e1" stroke="#0f172a" stroke-width="2" />
    <polygon points="${polyPoints(colBackPts)}" fill="url(#wall-hatch)" />
    <text x="${px(41.5)}" y="${py(17)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#0f172a">COL 83×30</text>

    <polygon points="${polyPoints(colEntrancePts)}" fill="#cbd5e1" stroke="#0f172a" stroke-width="2" />
    <polygon points="${polyPoints(colEntrancePts)}" fill="url(#wall-hatch)" />
    <text x="${px(110.0)}" y="${py(329)}" text-anchor="middle" font-size="7.6" font-weight="700" fill="#0f172a">COL 34</text>

    <!-- Full-Length Mirror Mark on Entrance Column (100% column width = 34 cm) -->
    <line x1="${px(mirA.x)}" y1="${py(mirA.z)}" x2="${px(mirB.x)}" y2="${py(mirB.z)}"
          stroke="#0284c7" stroke-width="4" stroke-linecap="round" />
    <line x1="${px(mirA.x)}" y1="${py(mirA.z)}" x2="${px(mirB.x)}" y2="${py(mirB.z)}"
          stroke="#bae6fd" stroke-width="1.4" stroke-linecap="round" />
    <text x="${px(mirCx + mirNx * 10)}" y="${py(mirCz + mirNz * 10)}" text-anchor="middle" font-size="8" font-weight="700" fill="#0369a1">ESPEJO 34×128</text>

    <!-- Mabe Mini-Split AC Mark on Right Wall (overhead h=210 cm, centered Z=198) -->
    <rect x="${px(208)}" y="${py(158)}" width="${(22 * S).toFixed(1)}" height="${(80 * S).toFixed(1)}"
          rx="2" fill="#e0f2fe" fill-opacity="0.45" stroke="#0284c7" stroke-width="1.2" stroke-dasharray="4 3" />
    <text x="${px(219)}" y="${py(198)}" text-anchor="middle" font-size="8" font-weight="700" fill="#0369a1"
          transform="rotate(-90, ${px(219)}, ${py(198)})">A/C MABE (h=210)</text>

    <!-- Recessed Ceiling LEDs (dashed projection) -->
    ${CEILING_LEDS.map((led) => `
      <g opacity="0.55">
        <circle cx="${px(led.x)}" cy="${py(led.z)}" r="${(led.radius * S).toFixed(1)}" fill="none" stroke="#64748b" stroke-width="1" stroke-dasharray="3 2" />
        <line x1="${(OX + (led.x - 5) * S).toFixed(1)}" y1="${py(led.z)}" x2="${(OX + (led.x + 5) * S).toFixed(1)}" y2="${py(led.z)}" stroke="#64748b" stroke-width="0.9" />
        <line x1="${px(led.x)}" y1="${(OY + (led.z - 5) * S).toFixed(1)}" x2="${px(led.x)}" y2="${(OY + (led.z + 5) * S).toFixed(1)}" stroke="#64748b" stroke-width="0.9" />
      </g>
    `).join('')}

    <!-- Rugs (underneath furniture) -->
    ${rugs.map((item) => renderFurnitureItem(item, 'rug')).join('')}

    <!-- Floor Furniture -->
    ${floorFurniture.map((item) => renderFurnitureItem(item, 'floor')).join('')}

    <!-- Wall-Mounted Items -->
    ${wallItems.map((item) => renderFurnitureItem(item, 'wall')).join('')}

    <!-- Entrance Door Opening & 80 cm Inward Swing Arc (toward Right Wall) -->
    <g id="door-swing">
      <!-- Clear white break over wall opening -->
      <line x1="${px(dClosed.x)}" y1="${py(dClosed.z)}" x2="${px(dHinge.x)}" y2="${py(dHinge.z)}"
            stroke="#ffffff" stroke-width="6" />
      <!-- Subtle threshold line -->
      <line x1="${px(dClosed.x)}" y1="${py(dClosed.z)}" x2="${px(dHinge.x)}" y2="${py(dHinge.z)}"
            stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 3" />
      <!-- Shaded swing sector -->
      <path d="M ${px(dHinge.x)} ${py(dHinge.z)} L ${px(dClosed.x)} ${py(dClosed.z)} A ${dRadiusPx} ${dRadiusPx} 0 0 1 ${px(dOpen.x)} ${py(dOpen.z)} Z"
            fill="#38bdf8" fill-opacity="0.09" />
      <!-- Dashed 90 deg swing arc -->
      <path d="M ${px(dClosed.x)} ${py(dClosed.z)} A ${dRadiusPx} ${dRadiusPx} 0 0 1 ${px(dOpen.x)} ${py(dOpen.z)}"
            fill="none" stroke="#0284c7" stroke-width="1.4" stroke-dasharray="5 3.5" />
      <!-- Door leaf (open position) -->
      <line x1="${px(dHinge.x)}" y1="${py(dHinge.z)}" x2="${px(dOpen.x)}" y2="${py(dOpen.z)}"
            stroke="#0f172a" stroke-width="3.6" stroke-linecap="round" />
      <circle cx="${px(dHinge.x)}" cy="${py(dHinge.z)}" r="3.2" fill="#0f172a" />
      <text x="${px(doorLblX)}" y="${py(doorLblZ)}" text-anchor="middle" font-size="9" font-weight="700" fill="#0369a1">PUERTA 80 cm</text>
    </g>

    <!-- Outer Architectural Dimension Arrows -->
    <!-- Top: Total 230 cm + Back-left col 83 cm + Headboard 147 cm -->
    ${drawDimension(0, 0, 230, 0, -56, '230 cm (Total)')}
    ${drawDimension(0, 0, 83, 0, -32, '83 cm')}
    ${drawDimension(83, 0, 230, 0, -32, '147 cm cabecera')}

    <!-- Left: Total 350.5 cm + Desk wall 167.5 cm + Closet mouth 153 cm -->
    ${drawDimension(-53, 0, -53, 350.5, 90, '350.5 cm')}
    ${drawDimension(0, 30, 0, 197.5, 134, '167.5 cm escritorio')}
    ${drawDimension(0, 197.5, 0, 350.5, 134, '153 cm clóset')}

    <!-- Right: Right wall 351 cm -->
    ${drawDimension(230, 0, 230, 351.0, -50, '351 cm')}

    <!-- Bottom: Piano wall 93 cm + Mirror column 34 cm + Door span 103 cm -->
    ${drawDimension(0, 350.5, 93, 350.7, 42, '93 cm piano')}
    ${drawDimension(127.0, 350.8, 230, 351.0, 42, '103 cm puerta')}

    <!-- Pinned 3D Notes on 2D Plan -->
    ${notesMarkersMarkup}
  </g>

  <!-- Architectural Bottom Title Block & Specifications -->
  <g id="title-block">
    <rect x="25" y="824" width="${W - 50}" height="271" fill="#f8fafc" />
    <line x1="25" y1="824" x2="${W - 25}" y2="824" stroke="#0f172a" stroke-width="1.6" />

    <!-- Column Dividers -->
    <line x1="298" y1="824" x2="298" y2="${safeNotes.length > 0 ? 1002 : 1028}" stroke="#cbd5e1" stroke-width="1" />
    <line x1="598" y1="824" x2="598" y2="${safeNotes.length > 0 ? 1002 : 1028}" stroke="#cbd5e1" stroke-width="1" />

    <!-- Col 1: Project & Areas + Graphic Scale -->
    <text x="38" y="846" font-size="9.5" font-weight="800" letter-spacing="0.8" fill="#64748b">DATOS DEL PROYECTO</text>
    <text x="38" y="866" font-size="11.5" font-weight="700" fill="#0f172a">${escapeXml(truncateText(projectName, 30))}</text>
    <text x="38" y="886" font-size="10" fill="#334155">Área caminable: <tspan font-weight="700" fill="#0f172a">${WALKABLE_AREA_M2} m²</tspan></text>
    <text x="38" y="903" font-size="10" fill="#334155">Área total (c/ clóset): <tspan font-weight="700" fill="#0f172a">${FULL_FLOOR_AREA_M2} m²</tspan></text>
    <text x="38" y="920" font-size="10" fill="#334155">Altura libre: <tspan font-weight="700" fill="#0f172a">${(H / 100).toFixed(2)} m (${H} cm)</tspan></text>
    <text x="38" y="937" font-size="10" fill="#334155">Fecha: <tspan font-weight="600" fill="#0f172a">${escapeXml(fmtDateES(date))}</tspan></text>

    <!-- Graphic Scale Bar (0 — 50 — 100 cm) -->
    <g transform="translate(38, 962)">
      <rect x="0" y="0" width="${(50 * S).toFixed(1)}" height="7" fill="#0f172a" />
      <rect x="${(50 * S).toFixed(1)}" y="0" width="${(50 * S).toFixed(1)}" height="7" fill="#ffffff" stroke="#0f172a" stroke-width="1" />
      <text x="0" y="19" font-size="8.5" font-weight="600" fill="#475569">0</text>
      <text x="${(50 * S).toFixed(1)}" y="19" text-anchor="middle" font-size="8.5" font-weight="600" fill="#475569">50 cm</text>
      <text x="${(100 * S).toFixed(1)}" y="19" text-anchor="end" font-size="8.5" font-weight="600" fill="#475569">100 cm</text>
    </g>

    <!-- Col 2: Paint Swatches & Materials Summary -->
    <text x="316" y="846" font-size="9.5" font-weight="800" letter-spacing="0.8" fill="#64748b">PINTURA Y ACABADOS (2 MANOS + 10%)</text>
    ${paintSwatchesMarkup}
    ${materials.paintGroups.length > 0 ? `
      <text x="316" y="${paintSummaryY}" font-size="9.3" font-weight="700" fill="#0f172a">
        Total Pintura${hiddenPaintCount > 0 ? ` (+${hiddenPaintCount})` : ''}: ${materials.totalPaintAreaM2} m² · ${materials.totalPaintLiters} L (${escapeXml(formatMoney(materials.totalPaintCostCop, currency))})
      </text>
    ` : ''}
    ${extraMaterialsLines.map((line, i) => `
      <text x="316" y="${extraMatStartY + i * 15}" font-size="9.2" fill="#334155">${escapeXml(truncateText(line, 44))}</text>
    `).join('')}

    <!-- Col 3: Budget Summary (BOM) -->
    <text x="614" y="846" font-size="9.5" font-weight="800" letter-spacing="0.8" fill="#64748b">PRESUPUESTO ESTIMADO (${escapeXml(String(currency).toUpperCase())})</text>
    <text x="614" y="870" font-size="10" fill="#334155">Muebles y deco (${bom.itemCount} ítems):</text>
    <text x="860" y="870" text-anchor="end" font-size="10.5" font-weight="700" fill="#0f172a">${escapeXml(formatMoney(bom.furnitureTotalCop, currency))}</text>

    <text x="614" y="891" font-size="10" fill="#334155">Pintura y acabados:</text>
    <text x="860" y="891" text-anchor="end" font-size="10.5" font-weight="700" fill="#0f172a">${escapeXml(formatMoney(materials.totalMaterialsCostCop, currency))}</text>

    <text x="614" y="912" font-size="10" fill="#334155">Pendiente por comprar:</text>
    <text x="860" y="912" text-anchor="end" font-size="10.5" font-weight="600" fill="#b45309">${escapeXml(formatMoney(bom.remainingToBuyCop, currency))}</text>

    <rect x="614" y="932" width="246" height="46" rx="6" fill="#0f172a" />
    <text x="626" y="950" font-size="8.5" font-weight="700" letter-spacing="0.7" fill="#94a3b8">TOTAL ESTIMADO OBRA</text>
    <text x="626" y="969" font-size="14" font-weight="800" fill="#ffffff">${escapeXml(formatMoney(bom.grandTotalCop, currency))}</text>

    <!-- Bottom Legend / Pinned Notes List -->
    ${notesLegendMarkup}
  </g>
</svg>`;

  return svg;
}

export function downloadBlueprintSVG(filename = 'plano-mi-cuarto-3d.svg', optionsOrSvg = {}) {
  const svgStr = typeof optionsOrSvg === 'string' ? optionsOrSvg : generateBlueprintSVG(optionsOrSvg);
  const safeName = filename.endsWith('.svg') ? filename : `${filename}.svg`;
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return svgStr;

  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return svgStr;
}

export function downloadBlueprintPNG(filename = 'plano-mi-cuarto-3d.png', optionsOrSvg = {}, scale = 2) {
  const svgStr = typeof optionsOrSvg === 'string' ? optionsOrSvg : generateBlueprintSVG(optionsOrSvg);
  const safeName = filename.endsWith('.png') ? filename : `${filename}.png`;
  const mult = Math.max(1, Math.min(4, Number(scale) || 2));

  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      reject(new Error('PNG export requires a browser DOM environment'));
      return;
    }

    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(900 * mult);
        canvas.height = Math.round(1120 * mult);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Could not initialize 2D canvas context'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);

        const triggerDownload = (href, shouldRevoke) => {
          const a = document.createElement('a');
          a.href = href;
          a.download = safeName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          if (shouldRevoke) setTimeout(() => URL.revokeObjectURL(href), 1500);
          resolve(true);
        };

        if (canvas.toBlob) {
          canvas.toBlob((pngBlob) => {
            if (!pngBlob) {
              triggerDownload(canvas.toDataURL('image/png'), false);
              return;
            }
            const pngUrl = URL.createObjectURL(pngBlob);
            triggerDownload(pngUrl, true);
          }, 'image/png');
        } else {
          triggerDownload(canvas.toDataURL('image/png'), false);
        }
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };

    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err || new Error('Failed to load SVG for PNG conversion'));
    };

    img.src = url;
  });
}
