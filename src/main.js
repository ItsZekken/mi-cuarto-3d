import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';

import {
  H,
  CEILING_LEDS,
  FRONT_WALL_YAW,
  clampToRoomPolygon,
  snapToNearestWall
} from './room/constants.js';
import { buildRoomArchitecture } from './room/architecture.js';
import { makeWoodGrainPBR } from './room/textures.js';
import { createCoreFurniture, makeRoundedRectShape } from './furniture/core.js';
import { CATALOG, createCatalogSpawner } from './furniture/catalog.js';

(function () {
  'use strict';

  const container = document.getElementById('canvas-container');
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 768;

  // ===========================================================================
  // 1. RENDERER, SCENE, CAMERA & DUAL QUALITY PIPELINE (LO-FI vs FOTORREALISTA)
  // ===========================================================================
  RectAreaLightUniformsLib.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#12151c');
  scene.environmentIntensity = 0.36;

  const camera = new THREE.PerspectiveCamera(48, 1, 5, 4500);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.04;
  container.appendChild(renderer.domElement);

  // Build room architecture
  const arch = buildRoomArchitecture(scene, camera);

  // ===========================================================================
  // 2. DUAL VERTICALLY-ALIGNED CEILING LEDs + INDOOR BOUNCE LIGHTING RIG
  // ===========================================================================
  const hemiLight = new THREE.HemisphereLight(0xf4f7ff, 0x9ca3af, 0.36);
  scene.add(hemiLight);

  // Floor bounce light (soft upward porcelain bounce onto ceiling without saturating)
  const floorBounceLight = new THREE.DirectionalLight('#f8fafc', 0.18);
  floorBounceLight.position.set(115, 25, 175);
  floorBounceLight.target.position.set(115, 220, 195);
  scene.add(floorBounceLight, floorBounceLight.target);

  // Front transom soft fill
  const transomFill = new THREE.DirectionalLight('#ffffff', 0.12);
  transomFill.position.set(120, 165, 120);
  transomFill.target.position.set(145, 165, 340);
  scene.add(transomFill, transomFill.target);

  const ceilingLightsRig = CEILING_LEDS.map((cfg, idx) => {
    const spot = new THREE.SpotLight('#fffaf2', 95, 650, 1.32, 0.94, 0.90);
    spot.position.set(cfg.x, H - 3, cfg.z);
    spot.target.position.set(cfg.x, 0, cfg.z);
    spot.castShadow = true;
    const mapSize = isMobile ? 1024 : 1536;
    spot.shadow.mapSize.set(mapSize, mapSize);
    spot.shadow.camera.near = 12;
    spot.shadow.camera.far = 420;
    spot.shadow.bias = -0.0005;
    spot.shadow.normalBias = 0.4;
    spot.shadow.radius = 4.5;
    scene.add(spot, spot.target);

    // True RectAreaLight for realistic ceiling panel specular highlights
    const area = new THREE.RectAreaLight('#fffaf2', 1.3, 22, 22);
    area.position.set(cfg.x, H - 1.5, cfg.z);
    area.lookAt(cfg.x, 0, cfg.z);
    scene.add(area);

    // Gentle indirect ceiling fill around each fixture
    const fill = new THREE.PointLight('#fffaf2', 18, 450, 0.90);
    fill.position.set(cfg.x, H - 16, cfg.z);
    scene.add(fill);

    return {
      id: cfg.id,
      spot,
      area,
      fill,
      fixture: arch.ledFixtures[idx],
      enabled: true
    };
  });

  // ===========================================================================
  // 3. REAL-TIME INDOOR IBL PROBE (CubeCamera -> PMREMGenerator)
  // ===========================================================================
  let pmremGen = null;
  let cubeRT = null;
  let cubeCam = null;
  let activeEnvRT = null;
  let iblDirty = true;
  let shadowDirty = true;
  let mirrorDirty = true;
  let renderBudget = 12;

  try {
    pmremGen = new THREE.PMREMGenerator(renderer);
    pmremGen.compileCubemapShader();
    cubeRT = new THREE.WebGLCubeRenderTarget(128, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      colorSpace: THREE.SRGBColorSpace
    });
    cubeCam = new THREE.CubeCamera(4, 1400, cubeRT);
    cubeCam.position.set(115, 118, 175);
  } catch (e) {
    pmremGen = null;
  }

  // ===========================================================================
  // 4. POST-PROCESSING COMPOSER (N8AO + SUBTLE BLOOM + SMAA + OUTPUT)
  // ===========================================================================
  let renderQuality = 'photo'; // 'photo' | 'lofi'
  let composer = null;
  let n8aoPass = null;
  let bloomPass = null;
  let smaaPass = null;

  try {
    composer = new EffectComposer(renderer);
    n8aoPass = new N8AOPass(scene, camera, container.clientWidth || 800, container.clientHeight || 600);
    n8aoPass.autoDetectTransparency = false;
    n8aoPass.configuration.transparencyAware = false;
    n8aoPass.configuration.aoRadius = 26;
    n8aoPass.configuration.distanceFalloff = 1.0;
    n8aoPass.configuration.intensity = 1.75;
    n8aoPass.configuration.color = new THREE.Color('#090d16');
    n8aoPass.configuration.gammaCorrection = false;
    n8aoPass.configuration.accumulate = true;
    n8aoPass.configuration.halfRes = isMobile;
    n8aoPass.configuration.aoSamples = isMobile ? 8 : 12;
    n8aoPass.configuration.denoiseSamples = isMobile ? 6 : 8;
    n8aoPass.configuration.denoiseIterations = 2;
    n8aoPass.configuration.denoiseRadius = 12;
    composer.addPass(n8aoPass);

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth || 800, container.clientHeight || 600),
      0.16,
      0.34,
      1.32
    );
    composer.addPass(bloomPass);

    smaaPass = new SMAAPass();
    composer.addPass(smaaPass);

    composer.addPass(new OutputPass());
  } catch (err) {
    composer = null;
    renderQuality = 'lofi';
  }

  function requestRender(frames = 8, dirtyShadow = false, dirtyIBL = false) {
    renderBudget = Math.max(renderBudget, frames);
    mirrorDirty = true;
    if (dirtyShadow) {
      shadowDirty = true;
      if (n8aoPass) n8aoPass.firstFrame();
    }
    if (dirtyIBL) iblDirty = true;
  }

  // ===========================================================================
  // 5. MOVABLE ITEM REGISTRY, CORE FURNITURE & CATALOG SPAWNER
  // ===========================================================================
  const movableItems = [];
  let selectedItem = null;
  let snap5cm = true;
  let currentMood = 'natural';
  let ledScale = 1.0;

  function registerMovable(cfg) {
    cfg.baseW = cfg.w;
    cfg.baseD = cfg.d;
    cfg.baseH = cfg.h;
    cfg.group.traverse((child) => {
      child.userData.itemRef = cfg;
    });
    scene.add(cfg.group);
    movableItems.push(cfg);
    return cfg;
  }

  const { deskItem, bedItem, pianoItem, tvItem, guitarItem } = createCoreFurniture(registerMovable);
  const { spawnCatalogItem } = createCatalogSpawner(registerMovable);

  // External Custom Items Registry (Antigravity URL-scraped items via custom_items.js)
  const customCatalogItems = [];
  let catalogReady = false;
  window.ROOM_SANDBOX_API = { THREE, makeWoodGrainPBR, makeRoundedRectShape };
  window.registerRoomCustomItems = function (list) {
    if (!Array.isArray(list)) return;
    list.forEach((entry) => {
      if (!entry || !entry.id) return;
      const existingIdx = customCatalogItems.findIndex((c) => c.id === entry.id);
      if (existingIdx >= 0) customCatalogItems[existingIdx] = entry;
      else customCatalogItems.push(entry);
    });
    if (catalogReady) renderCatalogGrid();
  };
  window.registerRoomCustomItems([
    {
      id: 'elevador_monitor',
      name: 'Elevador Monitor',
      dimsLabel: '60×22×9',
      w: 60, d: 22, h: 9, y: 81.5, color: '#b8895a', elevatable: true, wallMount: false
    },
    {
      id: 'guitar_stand',
      name: 'Atril Guitarra',
      dimsLabel: '38×34×42',
      w: 38, d: 34, h: 42, y: 0, color: '#18181b', elevatable: false, wallMount: false
    }
  ]);
  if (Array.isArray(window.CUSTOM_ROOM_ITEMS)) {
    window.registerRoomCustomItems(window.CUSTOM_ROOM_ITEMS);
  }
  // Load ./custom_items.js asynchronously (enhances/overrides with custom builders)
  try {
    const extScript = document.createElement('script');
    extScript.src = './custom_items.js';
    extScript.onerror = () => {};
    document.body.appendChild(extScript);
  } catch (e) {}

  function applyRenderMode(mode) {
    renderQuality = mode === 'photo' && composer ? 'photo' : 'lofi';
    const isPhoto = renderQuality === 'photo';

    arch.setRenderQualityMode(isPhoto);
    renderer.toneMapping = isPhoto ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    ceilingLightsRig.forEach((rig) => {
      rig.area.visible = isPhoto && rig.enabled;
    });
    if (deskItem.accentLights) {
      deskItem.accentLights.forEach((l) => { l.visible = isPhoto || currentMood === 'noche' || currentMood === 'rgb'; });
    }
    document.querySelectorAll('.qual-btn').forEach((b) => {
      b.classList.toggle('btn-on', b.dataset.quality === renderQuality);
    });
    requestRender(isPhoto ? 14 : 4, true, true);
  }

  function refreshRoomIBL(selBoxHelper) {
    if (!pmremGen || !cubeCam || !cubeRT) return;
    const prevFloorRefl = arch.floorReflector.visible;
    const prevHelper = selBoxHelper ? selBoxHelper.visible : false;
    arch.floorReflector.visible = false;
    if (selBoxHelper) selBoxHelper.visible = false;

    const saved = arch.cutawaySegments.map((seg) => ({
      vis: seg.meshes.map((m) => m.visible),
      op: seg.mats.map((m) => m.opacity),
      dw: seg.mats.map((m) => m.depthWrite)
    }));
    arch.cutawaySegments.forEach((seg) => {
      seg.meshes.forEach((m, idx) => {
        if (arch.ledFixtures.some((lf) => lf.halo === m)) return;
        m.visible = true;
        if (seg.mats[idx]) {
          seg.mats[idx].opacity = 1.0;
          seg.mats[idx].depthWrite = true;
        }
      });
    });

    const prevTarget = renderer.getRenderTarget();
    const prevTone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    cubeCam.update(renderer, scene);
    renderer.toneMapping = prevTone;
    renderer.setRenderTarget(prevTarget);

    const newEnv = pmremGen.fromCubemap(cubeRT.texture);
    if (activeEnvRT) activeEnvRT.dispose();
    activeEnvRT = newEnv;
    scene.environment = activeEnvRT.texture;

    arch.cutawaySegments.forEach((seg, si) => {
      seg.meshes.forEach((m, mi) => { m.visible = saved[si].vis[mi]; });
      seg.mats.forEach((m, mi) => {
        if (saved[si].op[mi] !== undefined) m.opacity = saved[si].op[mi];
        if (saved[si].dw[mi] !== undefined) m.depthWrite = saved[si].dw[mi];
      });
    });
    arch.floorReflector.visible = prevFloorRefl;
    if (selBoxHelper) selBoxHelper.visible = prevHelper;
    iblDirty = false;
  }

  function syncViewport() {
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || window.innerWidth || 360));
    const h = Math.max(1, Math.floor(rect.height || window.innerHeight || 640));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (composer) composer.setSize(w, h);
    if (n8aoPass) n8aoPass.setSize(w, h);
    if (bloomPass) bloomPass.setSize(w, h);
    arch.resizeMirror(w, h);
    requestRender(12);
  }

  // ===========================================================================
  // 6. PRESETS, SERIALIZATION & UNDO STACK
  // ===========================================================================
  function removeAddedItems() {
    for (let i = movableItems.length - 1; i >= 0; i--) {
      if (!movableItems[i].isCore) {
        scene.remove(movableItems[i].group);
        movableItems.splice(i, 1);
      }
    }
  }

  function exportRoomState() {
    return {
      v: 6,
      mood: currentMood,
      bedSheet: bedItem.bedState,
      items: movableItems.map((m) => ({
        id: m.id,
        catalogType: m.catalogType || null,
        name: m.name,
        isCore: !!m.isCore,
        visible: m.group.visible,
        w: m.w,
        d: m.d,
        h: m.h,
        elevatable: !!m.elevatable,
        wallMount: !!m.wallMount,
        finishColor: m.finishColor || null,
        artStyle: m.artStyle || null,
        rugStyle: m.rugStyle || null,
        lightEnabled: m.lightEnabled !== false,
        x: m.group.position.x,
        y: m.group.position.y,
        z: m.group.position.z,
        rotY: m.group.rotation.y
      }))
    };
  }

  function restoreRoomState(data, silent) {
    const list = Array.isArray(data) ? data : (data && data.items) || [];
    removeAddedItems();
    selectItem(null);

    if (data && data.bedSheet) {
      bedItem.setBedsheetStyle(data.bedSheet.sheetStyle || 'floral', data.bedSheet.sheetHex);
      bedItem.setBlanketStyle(data.bedSheet.blanketColor || '#3b4d63');
    }

    list.forEach((s) => {
      if (s.isCore) {
        const core = movableItems.find((m) => m.id === s.id);
        if (core) {
          core.group.visible = s.visible !== false;
          core.group.position.set(s.x, s.y, s.z);
          core.group.rotation.y = s.rotY;
          if (s.w && s.d && s.h && core.baseW) {
            core.group.scale.set(s.w / core.baseW, s.h / core.baseH, s.d / core.baseD);
            core.w = s.w; core.d = s.d; core.h = s.h;
          }
          if (s.finishColor && core.setFinish) core.setFinish(s.finishColor);
        }
      } else {
        const customDef = customCatalogItems.find((c) => c.id === s.catalogType);
        const item = spawnCatalogItem(customDef ? 'custom' : (s.catalogType || 'custom'), {
          name: s.name,
          w: s.w,
          d: s.d,
          h: s.h,
          x: s.x,
          y: s.y,
          z: s.z,
          rotY: s.rotY,
          color: s.finishColor || undefined,
          artStyle: s.artStyle || undefined,
          rugStyle: s.rugStyle || undefined,
          elevatable: s.elevatable,
          wallMount: s.wallMount,
          builder: customDef ? customDef.builder : undefined
        });
        item.catalogType = s.catalogType || null;
        if (s.lightEnabled === false && item.toggleLight) item.toggleLight(false);
      }
    });
    requestRender(16, true, true);
    if (!silent) showToast('Diseño restaurado');
  }

  const undoStack = [];
  function pushUndoSnapshot() {
    undoStack.push(JSON.stringify(exportRoomState()));
    if (undoStack.length > 30) undoStack.shift();
  }
  function undoLastAction() {
    if (undoStack.length === 0) {
      showToast('Nada que deshacer');
      return;
    }
    const snap = JSON.parse(undoStack.pop());
    restoreRoomState(snap, true);
    showToast('Deshecho');
  }

  function placeCoreDefaults() {
    movableItems.forEach((m) => { m.group.visible = true; });
    bedItem.group.rotation.y = 0;
    const bPos = clampToRoomPolygon(169, 96, bedItem.w, bedItem.d, 0);
    bedItem.group.position.set(bPos.x, 0, bPos.z);

    deskItem.group.rotation.y = 0;
    deskItem.group.position.set(43.5, 0, 110.5);

    pianoItem.group.rotation.y = Math.PI - FRONT_WALL_YAW;
    const pPos = clampToRoomPolygon(46, 323, pianoItem.w, pianoItem.d, pianoItem.group.rotation.y);
    pianoItem.group.position.set(pPos.x, 0, pPos.z);

    tvItem.group.rotation.y = Math.PI - FRONT_WALL_YAW;
    tvItem.group.position.set(46.5, 162, 343.5);

    guitarItem.group.rotation.y = 0;
    const gPos = clampToRoomPolygon(217, 290, guitarItem.w, guitarItem.d, 0);
    guitarItem.group.position.set(gPos.x, 0, gPos.z);
  }

  function applyPreset(presetName, silent) {
    if (!silent) pushUndoSnapshot();
    removeAddedItems();
    selectItem(null);

    if (presetName === 'vacio') {
      movableItems.forEach((m) => { m.group.visible = false; });
      requestRender(14, true, true);
      if (!silent) showToast('Cuarto vacío · Solo estructura');
      return;
    }

    placeCoreDefaults();

    if (presetName === 'actual') {
      bedItem.setBedsheetStyle('floral');
      bedItem.setBlanketStyle('#3b4d63');
      deskItem.setFinish('#ffffff');
      arch.setWallTint('#ffffff');
      if (!silent) showToast('Diseño Actual (tal cual fotos)');
    } else if (presetName === 'acogedor') {
      bedItem.setBedsheetStyle('sage');
      bedItem.setBlanketStyle('#dfd4c3');
      // Wood WPC slats behind headboard
      const wpc1 = spawnCatalogItem('wpc', { x: 132, y: 0, z: 2, rotY: 0 });
      const wpc2 = spawnCatalogItem('wpc', { x: 192, y: 0, z: 2, rotY: 0 });
      // Floating shelf & botanical frame on left wall above desk
      spawnCatalogItem('repisa', { x: 12, y: 156, z: 112, rotY: Math.PI / 2, color: '#b8895a' });
      spawnCatalogItem('cuadro', { x: 2, y: 126, z: 158, rotY: Math.PI / 2, artStyle: 'botanical', color: '#8b5e3c' });
      // Woven bouclé rug beside bed + warm floor lamp + Monstera
      spawnCatalogItem('alfombra', { x: 112, y: 0, z: 215, rotY: 0, rugStyle: 'cream' });
      spawnCatalogItem('lampara', { x: 205, y: 0, z: 222, rotY: 0 });
      spawnCatalogItem('planta', { x: 22, y: 0, z: 214, rotY: 0 });
      spawnCatalogItem('ledbar', { x: 168, y: 58, z: 2.2, rotY: 0, color: '#fb923c' });
      selectItem(null);
      if (!silent) showToast('Idea Acogedor cargada');
    } else if (presetName === 'estudio') {
      bedItem.setBedsheetStyle('charcoal');
      bedItem.setBlanketStyle('#94a3b8');
      const bPos = clampToRoomPolygon(169, 122, bedItem.w, bedItem.d, 0);
      bedItem.group.position.set(bPos.x, 0, bPos.z);

      spawnCatalogItem('pegboard', { x: 2, y: 132, z: 114, rotY: Math.PI / 2 });
      spawnCatalogItem('panel', { x: 158, y: 122, z: 3, rotY: 0, color: '#334155' });
      spawnCatalogItem('ledbar', { x: 4, y: 78, z: 114, rotY: Math.PI / 2, color: '#38bdf8' });
      spawnCatalogItem('sansevieria', { x: 210, y: 0, z: 256, rotY: 0 });
      selectItem(null);
      if (!silent) showToast('Estudio Pro cargado');
    }
    requestRender(16, true, true);
  }

  // ===========================================================================
  // 7. SELECTION INSPECTOR, CLEARANCE LINES, COTAS & LASER RULER
  // ===========================================================================
  const selBoxHelper = new THREE.BoxHelper(new THREE.Mesh(), 0x38bdf8);
  selBoxHelper.visible = false;
  scene.add(selBoxHelper);

  const lineMatClear = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
  const clearLineX = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), lineMatClear);
  const clearLineZ = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), lineMatClear);
  clearLineX.visible = false;
  clearLineZ.visible = false;
  scene.add(clearLineX, clearLineZ);

  const labelsLayer = document.getElementById('labels-layer');
  const tagClearX = document.createElement('div');
  tagClearX.className = 'dim-tag clearance hidden';
  const tagClearZ = document.createElement('div');
  tagClearZ.className = 'dim-tag clearance hidden';
  labelsLayer.append(tagClearX, tagClearZ);

  const SHEET_SWATCHES = [
    { key: 'floral',      bg: 'conic-gradient(#a9cc1d, #94329c, #1e50b5, #f3f6ef)', label: 'Floral' },
    { key: 'linen_white', bg: '#f2f1ec', label: 'Blanco' },
    { key: 'sage',        bg: '#8ca189', label: 'Salvia' },
    { key: 'charcoal',    bg: '#2d323c', label: 'Carbón' },
    { key: 'sand',        bg: '#dfd4c3', label: 'Arena' },
    { key: 'terracotta',  bg: '#b96d54', label: 'Terracota' },
    { key: 'stripes',     bg: 'repeating-linear-gradient(90deg,#f4f2ec 0 4px,#64748b 4px 6px)', label: 'Rayas' },
    { key: 'gingham',     bg: 'repeating-conic-gradient(#f4f2ed 0 90deg, #9aa899 90deg 180deg)', label: 'Cuadros' }
  ];
  const BLANKET_SWATCHES = [
    { key: '#3b4d63', label: 'Azul' },
    { key: '#dfd4c3', label: 'Crema' },
    { key: '#b96d54', label: 'Terracota' },
    { key: '#6e7f6b', label: 'Oliva' },
    { key: '#22252c', label: 'Carbón' },
    { key: 'none',    label: 'Sin' }
  ];
  const FINISH_SWATCHES = ['#f3efe4', '#b8895a', '#6b4423', '#f8fafc', '#8ca189', '#1e2024'];
  const LIGHT_SWATCHES  = ['#ffcf87', '#fffaf0', '#fb923c', '#38bdf8', '#c084fc'];
  const ART_SWATCHES = [
    { key: 'bauhaus',   bg: 'linear-gradient(135deg,#1e293b 45%,#c86d51 45%,#d9a441)' },
    { key: 'botanical', bg: 'linear-gradient(135deg,#eef1ec 40%,#3b5d47 100%)' },
    { key: 'vinyl',     bg: 'radial-gradient(circle,#f8fafc 15%,#0f172a 16%,#e11d48 75%)' },
    { key: 'horizon',   bg: 'linear-gradient(180deg,#dfd6c8 45%,#8b5e3c 100%)' }
  ];
  const RUG_SWATCHES = [
    { key: 'cream', bg: '#ebe6dc' },
    { key: 'geo',   bg: 'repeating-linear-gradient(45deg,#e7e3da 0 4px,#94a3b8 4px 6px)' },
    { key: 'jute',  bg: '#c6ad86' },
    { key: 'slate', bg: '#475569' }
  ];

  function renderSelectionSwatches(item) {
    const box = document.getElementById('sel-swatches');
    box.innerHTML = '';

    if (!item) {
      box.classList.add('hidden');
      return;
    }

    let hasAny = false;

    if (item.isBed) {
      hasAny = true;
      const r1 = document.createElement('div');
      r1.className = 'swatch-strip';
      r1.innerHTML = '<span class="strip-tag">Sábana</span>';
      SHEET_SWATCHES.forEach((sw) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.bedState.sheetStyle === sw.key ? ' active' : '');
        b.style.background = sw.bg;
        b.title = sw.label;
        b.onclick = () => {
          pushUndoSnapshot();
          item.setBedsheetStyle(sw.key);
          renderSelectionSwatches(item);
          requestRender(12, false, true);
        };
        r1.appendChild(b);
      });
      const colPick = document.createElement('input');
      colPick.type = 'color';
      colPick.value = item.bedState.sheetHex || '#f2f1ec';
      colPick.title = 'Color libre';
      colPick.style.cssText = 'width:20px;height:20px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:transparent;padding:0;cursor:pointer;flex-shrink:0';
      colPick.oninput = (e) => {
        item.setBedsheetStyle('solid', e.target.value);
        requestRender(8, false, true);
      };
      r1.appendChild(colPick);

      const r2 = document.createElement('div');
      r2.className = 'swatch-strip';
      r2.innerHTML = '<span class="strip-tag">Manta</span>';
      BLANKET_SWATCHES.forEach((sw) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.bedState.blanketColor === sw.key ? ' active' : '');
        b.style.background = sw.key === 'none' ? 'rgba(255,255,255,0.08)' : sw.key;
        if (sw.key === 'none') {
          b.textContent = '∅';
          b.style.fontSize = '11px';
          b.style.color = '#cbd5e1';
        }
        b.title = sw.label;
        b.onclick = () => {
          pushUndoSnapshot();
          item.setBlanketStyle(sw.key);
          renderSelectionSwatches(item);
          requestRender(12, true, true);
        };
        r2.appendChild(b);
      });
      box.append(r1, r2);
    }

    if (item.isArt && item.setArtStyle) {
      hasAny = true;
      const rArt = document.createElement('div');
      rArt.className = 'swatch-strip';
      rArt.innerHTML = '<span class="strip-tag">Arte</span>';
      ART_SWATCHES.forEach((sw) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.artStyle === sw.key ? ' active' : '');
        b.style.background = sw.bg;
        b.onclick = () => {
          pushUndoSnapshot();
          item.setArtStyle(sw.key);
          renderSelectionSwatches(item);
          requestRender(8);
        };
        rArt.appendChild(b);
      });
      box.appendChild(rArt);
    }

    if (item.isRug && item.setRugStyle) {
      hasAny = true;
      const rRug = document.createElement('div');
      rRug.className = 'swatch-strip';
      rRug.innerHTML = '<span class="strip-tag">Diseño</span>';
      RUG_SWATCHES.forEach((sw) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.rugStyle === sw.key ? ' active' : '');
        b.style.background = sw.bg;
        b.onclick = () => {
          pushUndoSnapshot();
          item.setRugStyle(sw.key);
          renderSelectionSwatches(item);
          requestRender(10, false, true);
        };
        rRug.appendChild(b);
      });
      box.appendChild(rRug);
    }

    if (item.hasLight && item.toggleLight) {
      hasAny = true;
      const rLight = document.createElement('div');
      rLight.className = 'swatch-strip';
      rLight.innerHTML = '<span class="strip-tag">Luz</span>';
      const pwr = document.createElement('button');
      pwr.className = 'mini-btn' + (item.lightEnabled ? ' btn-on' : '');
      pwr.textContent = item.lightEnabled ? 'Encendida' : 'Apagada';
      pwr.onclick = () => {
        item.toggleLight();
        renderSelectionSwatches(item);
        requestRender(12, true, true);
      };
      rLight.appendChild(pwr);
      LIGHT_SWATCHES.forEach((hex) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.finishColor === hex ? ' active' : '');
        b.style.background = hex;
        b.onclick = () => {
          item.setFinish(hex);
          renderSelectionSwatches(item);
          requestRender(10, false, true);
        };
        rLight.appendChild(b);
      });
      box.appendChild(rLight);
    } else if (item.customizableFinish && item.setFinish && !item.isRug) {
      hasAny = true;
      const rFin = document.createElement('div');
      rFin.className = 'swatch-strip';
      rFin.innerHTML = '<span class="strip-tag">Acabado</span>';
      FINISH_SWATCHES.forEach((hex) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.finishColor === hex ? ' active' : '');
        b.style.background = hex;
        b.onclick = () => {
          pushUndoSnapshot();
          item.setFinish(hex);
          renderSelectionSwatches(item);
          requestRender(10, false, true);
        };
        rFin.appendChild(b);
      });
      const colPick = document.createElement('input');
      colPick.type = 'color';
      colPick.value = item.finishColor || '#d4b48c';
      colPick.style.cssText = 'width:20px;height:20px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:transparent;padding:0;cursor:pointer;flex-shrink:0';
      colPick.oninput = (e) => {
        item.setFinish(e.target.value);
        requestRender(8, false, true);
      };
      rFin.appendChild(colPick);
      box.appendChild(rFin);
    }

    box.classList.toggle('hidden', !hasAny);
  }

  function updateSelectedHUD() {
    const pill = document.getElementById('sel-pill');
    if (!selectedItem) {
      pill.classList.add('hidden');
      selBoxHelper.visible = false;
      clearLineX.visible = false;
      clearLineZ.visible = false;
      tagClearX.classList.add('hidden');
      tagClearZ.classList.add('hidden');
      return;
    }

    pill.classList.remove('hidden');
    document.getElementById('sel-title').textContent = selectedItem.name;
    document.getElementById('sel-size-badge').textContent = `${Math.round(selectedItem.w)}×${Math.round(selectedItem.d)}×${Math.round(selectedItem.h)} cm`;

    const deg = Math.round(THREE.MathUtils.radToDeg(selectedItem.group.rotation.y));
    document.getElementById('rng-rot').value = ((deg + 180) % 360) - 180;

    const rowElev = document.getElementById('row-elev');
    if (selectedItem.elevatable || selectedItem.group.position.y > 0) {
      rowElev.classList.remove('hidden');
      const yCm = Math.round(selectedItem.group.position.y);
      document.getElementById('val-elev').textContent = `${yCm} cm`;
      document.getElementById('rng-elev').value = yCm;
    } else {
      rowElev.classList.add('hidden');
    }

    document.getElementById('edit-w').value = Math.round(selectedItem.w);
    document.getElementById('edit-d').value = Math.round(selectedItem.d);
    document.getElementById('edit-h').value = Math.round(selectedItem.h);

    renderSelectionSwatches(selectedItem);
    selBoxHelper.setFromObject(selectedItem.group);
    selBoxHelper.visible = true;
  }

  function selectItem(item) {
    selectedItem = item;
    if (item) {
      document.getElementById('modal-add').classList.add('hidden');
      document.getElementById('modal-layouts').classList.add('hidden');
      document.getElementById('dock-add').classList.remove('btn-on');
      document.getElementById('dock-layouts').classList.remove('btn-on');
      document.getElementById('dock-move').classList.add('btn-on');
    } else {
      document.getElementById('box-edit-dims').classList.add('hidden');
    }
    updateSelectedHUD();
    requestRender(6);
  }

  function deleteSelectedItem() {
    if (!selectedItem) return;
    pushUndoSnapshot();
    const name = selectedItem.name;
    if (selectedItem.isCore) {
      selectedItem.group.visible = false;
      selectItem(null);
      requestRender(14, true, true);
      showToast(`${name} ocultado (Restaurar en Diseños → Actual)`);
      return;
    }
    const idx = movableItems.indexOf(selectedItem);
    if (idx !== -1) movableItems.splice(idx, 1);
    scene.remove(selectedItem.group);
    selectItem(null);
    requestRender(14, true, true);
    showToast(`${name} eliminado`);
  }

  window.addEventListener('keydown', (e) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItem && document.activeElement.tagName !== 'INPUT') {
      deleteSelectedItem();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undoLastAction();
    }
  });

  // Laser Tape Measure
  let laserActive = false;
  let laserPts = [];
  const dotA = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 16), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
  const dotB = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 16), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
  dotA.visible = dotB.visible = false;
  scene.add(dotA, dotB);

  const laserLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0x34d399 })
  );
  laserLine.visible = false;
  scene.add(laserLine);

  const tagLaser = document.createElement('div');
  tagLaser.className = 'dim-tag laser hidden';
  labelsLayer.appendChild(tagLaser);

  function clearLaser() {
    laserPts = [];
    dotA.visible = dotB.visible = laserLine.visible = false;
    tagLaser.classList.add('hidden');
    document.getElementById('laser-txt').textContent = 'Toca el punto 1 en el 3D';
  }

  // 3D Architectural Dimension Lines ('Cotas')
  let cotasOn = false;
  const cotasGroup = new THREE.Group();
  cotasGroup.visible = false;
  scene.add(cotasGroup);

  const COTAS_DATA = [
    { a: [83, 4, 2],      b: [230, 4, 2],       txt: '147 cm (230 total)' },
    { a: [0, 4, 32],      b: [83, 4, 32],       txt: 'Columna 83×30 cm' },
    { a: [5, 4, 30],      b: [5, 4, 197.5],     txt: '167.5 cm pared izq' },
    { a: [-4, 4, 197.5],  b: [-4, 4, 350.5],    txt: '153 cm clóset' },
    { a: [-53, 4, 274],   b: [0, 4, 274],       txt: '53 cm prof clóset' },
    { a: [0, 4, 349],     b: [93.0, 4, 341],    txt: '93 cm (146 c/clóset)' },
    { a: [93.0, 4, 296.9],b: [140.5, 4, 304.2], txt: 'Col 47.5 cm' },
    { a: [140.5, 4, 336], b: [230.0, 4, 328],   txt: 'Puerta 80×205 cm' },
    { a: [228, 4, 2],     b: [228, 231, 2],     txt: '233 cm alto' }
  ];

  const cotasTags = [];
  const cotasLineMat = new THREE.LineBasicMaterial({ color: 0xfbbf24 });
  COTAS_DATA.forEach((c) => {
    const pA = new THREE.Vector3(...c.a);
    const pB = new THREE.Vector3(...c.b);
    cotasGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([pA, pB]), cotasLineMat));
    const el = document.createElement('div');
    el.className = 'dim-tag hidden';
    el.textContent = c.txt;
    labelsLayer.appendChild(el);
    cotasTags.push({ mid: pA.clone().add(pB).multiplyScalar(0.5), el });
  });

  // ===========================================================================
  // 8. CAMERA CONTROLLER & POINTER / TOUCH INTERACTION
  // ===========================================================================
  const camCtrl = {
    target: new THREE.Vector3(102, 88, 175),
    spherical: new THREE.Spherical(395, 1.02, 0.68),
    goalTarget: null,
    goalSpherical: null,
    pointers: new Map(),
    prevPinch: 0,
    prevMid: null,
    action: null,
    dragStartedSnapshot: false
  };

  function applyCameraSpherical() {
    camCtrl.spherical.phi = Math.max(0.05, Math.min(Math.PI * 0.70, camCtrl.spherical.phi));
    camCtrl.spherical.radius = Math.max(52, Math.min(920, camCtrl.spherical.radius));
    const offset = new THREE.Vector3().setFromSpherical(camCtrl.spherical);
    camera.position.copy(camCtrl.target).add(offset);
    if (camera.position.y < 16) camera.position.y = 16;
    camera.lookAt(camCtrl.target);
  }
  applyCameraSpherical();

  if (window.ResizeObserver) {
    new ResizeObserver(syncViewport).observe(container);
  }
  window.addEventListener('resize', syncViewport);
  syncViewport();

  function panCamera(dx, dy) {
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const worldH = 2 * Math.tan(fovRad / 2) * camCtrl.spherical.radius;
    const scale = worldH / Math.max(1, container.clientHeight);
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    camera.matrix.extractBasis(right, up, new THREE.Vector3());
    camCtrl.target.addScaledVector(right, -dx * scale);
    camCtrl.target.addScaledVector(up, dy * scale);
    camCtrl.target.x = Math.max(-60, Math.min(260, camCtrl.target.x));
    camCtrl.target.y = Math.max(10, Math.min(210, camCtrl.target.y));
    camCtrl.target.z = Math.max(0, Math.min(360, camCtrl.target.z));
  }

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const dragOffset = new THREE.Vector3();
  const downXY = new THREE.Vector2();

  function updateNDC(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.x = ((clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((clientY - r.top) / r.height) * 2 + 1;
  }

  function findMovable(obj) {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.itemRef) return cur.userData.itemRef;
      cur = cur.parent;
    }
    return null;
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    document.getElementById('pop-light').classList.add('hidden');
    renderer.domElement.setPointerCapture(e.pointerId);
    camCtrl.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    camCtrl.goalTarget = null;
    camCtrl.goalSpherical = null;
    downXY.set(e.clientX, e.clientY);

    if (camCtrl.pointers.size === 2) {
      const pts = Array.from(camCtrl.pointers.values());
      camCtrl.prevPinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      camCtrl.prevMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      camCtrl.action = 'pinch';
      requestRender(8);
      return;
    }

    updateNDC(e.clientX, e.clientY);
    raycaster.setFromCamera(ndc, camera);

    if (laserActive) {
      const hits = raycaster.intersectObjects(scene.children, true);
      const hit = hits.find((h) => h.object.visible && h.object.type === 'Mesh' && (!h.object.material || h.object.material.opacity === undefined || h.object.material.opacity > 0.25));
      if (hit) {
        if (laserPts.length >= 2) clearLaser();
        laserPts.push(hit.point.clone());
        if (laserPts.length === 1) {
          dotA.position.copy(laserPts[0]);
          dotA.visible = true;
          document.getElementById('laser-txt').textContent = 'Ahora toca el punto 2';
        } else {
          dotB.position.copy(laserPts[1]);
          dotB.visible = true;
          laserLine.geometry.setFromPoints(laserPts);
          laserLine.visible = true;
          const dist = laserPts[0].distanceTo(laserPts[1]).toFixed(1);
          tagLaser.textContent = `${dist} cm`;
          tagLaser.classList.remove('hidden');
          document.getElementById('laser-txt').textContent = `Distancia: ${dist} cm`;
        }
        requestRender(6);
      }
      return;
    }

    if (e.button === 2 || e.shiftKey) {
      camCtrl.action = 'pan';
      return;
    }

    if (selectedItem && selectedItem.group.visible) {
      const hits = raycaster.intersectObject(selectedItem.group, true);
      if (hits.length > 0) {
        camCtrl.action = 'drag';
        camCtrl.dragStartedSnapshot = false;
        dragPlane.set(new THREE.Vector3(0, 1, 0), -selectedItem.group.position.y);
        const pt = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(dragPlane, pt)) {
          dragOffset.copy(selectedItem.group.position).sub(pt);
        }
        return;
      }
    }

    camCtrl.action = 'orbit';
  });

  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!camCtrl.pointers.has(e.pointerId)) return;
    const prev = camCtrl.pointers.get(e.pointerId);
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    camCtrl.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (camCtrl.pointers.size === 2) {
      const pts = Array.from(camCtrl.pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (camCtrl.prevPinch > 0) {
        camCtrl.spherical.radius *= camCtrl.prevPinch / Math.max(12, dist);
      }
      if (camCtrl.prevMid) {
        panCamera(mid.x - camCtrl.prevMid.x, mid.y - camCtrl.prevMid.y);
      }
      camCtrl.prevPinch = dist;
      camCtrl.prevMid = mid;
      applyCameraSpherical();
      requestRender(10);
      return;
    }

    if (camCtrl.action === 'drag' && selectedItem) {
      if (!camCtrl.dragStartedSnapshot) {
        pushUndoSnapshot();
        camCtrl.dragStartedSnapshot = true;
      }
      updateNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(ndc, camera);
      const pt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(dragPlane, pt)) {
        let nx = pt.x + dragOffset.x;
        let nz = pt.z + dragOffset.z;
        if (snap5cm) {
          nx = Math.round(nx / 5.0) * 5.0;
          nz = Math.round(nz / 5.0) * 5.0;
        }
        if (selectedItem.wallMount) {
          const wallSnapped = snapToNearestWall(nx, nz, selectedItem.w, selectedItem.d);
          selectedItem.group.position.x = wallSnapped.x;
          selectedItem.group.position.z = wallSnapped.z;
          selectedItem.group.rotation.y = wallSnapped.rotY;
        } else {
          const clamped = clampToRoomPolygon(
            nx,
            nz,
            selectedItem.w,
            selectedItem.d,
            selectedItem.group.rotation.y,
            selectedItem.samplePts
          );
          selectedItem.group.position.x = clamped.x;
          selectedItem.group.position.z = clamped.z;
        }
        selBoxHelper.setFromObject(selectedItem.group);
        requestRender(10, true);
      }
    } else if (camCtrl.action === 'pan') {
      panCamera(dx, dy);
      applyCameraSpherical();
      requestRender(10);
    } else if (camCtrl.action === 'orbit') {
      camCtrl.spherical.theta -= dx * 0.0066;
      camCtrl.spherical.phi -= dy * 0.0060;
      applyCameraSpherical();
      requestRender(10);
    }
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    camCtrl.pointers.delete(e.pointerId);
    const movedDist = Math.hypot(e.clientX - downXY.x, e.clientY - downXY.y);

    if (camCtrl.action === 'drag') {
      requestRender(14, true, true);
    }

    if (camCtrl.action === 'orbit' && movedDist < 6 && !laserActive) {
      updateNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(ndc, camera);
      const visibleGroups = movableItems.filter((m) => m.group.visible).map((m) => m.group);
      const hits = raycaster.intersectObjects(visibleGroups, true);
      if (hits.length > 0) {
        const item = findMovable(hits[0].object);
        if (item) {
          selectItem(item);
          camCtrl.action = null;
          return;
        }
      } else if (selectedItem) {
        selectItem(null);
      }
    }

    if (camCtrl.pointers.size === 0) {
      camCtrl.action = null;
      camCtrl.prevPinch = 0;
      camCtrl.prevMid = null;
    }
    requestRender(10);
  });

  renderer.domElement.addEventListener('wheel', (e) => {
    e.preventDefault();
    camCtrl.goalTarget = null;
    camCtrl.goalSpherical = null;
    camCtrl.spherical.radius *= e.deltaY > 0 ? 1.08 : 0.92;
    applyCameraSpherical();
    requestRender(10);
  }, { passive: false });

  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

  // ===========================================================================
  // 9. CATALOG GRID BUILDER & UI WIRING
  // ===========================================================================
  const ICONS = {
    wpc: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M5 4v16M9 4v16M13 4v16M17 4v16M21 4v16"/></svg>',
    repisa: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 14h18M6 14v4M18 14v4M7 10h4v4H7z"/></svg>',
    cuadro: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1.5"/><circle cx="10" cy="9" r="2"/><path d="M7 17l4-4 3 3 2-2 2 3"/></svg>',
    pegboard: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="10" r="1"/><circle cx="16" cy="10" r="1"/><circle cx="8" cy="14" r="1"/><circle cx="12" cy="14" r="1"/><circle cx="16" cy="14" r="1"/></svg>',
    panel: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16M12 4v16"/></svg>',
    lampara: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M9 4h6l2 6H7l2-6zM12 10v10M8 20h8"/></svg>',
    velador: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M5 13a7 7 0 0114 0H5zM10 13v7h4v-7M8 20h8"/></svg>',
    ledbar: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="10" width="18" height="4" rx="2"/><path d="M6 6v2M12 5v3M18 6v2M6 16v2M12 16v3M18 16v2"/></svg>',
    mesanoche: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="11" rx="1.5"/><path d="M5 10h14M7 16v4M17 16v4"/></svg>',
    cajonera: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 9.5h16M4 14.5h16M10 7h4M10 12h4M10 17h4"/></svg>',
    zapatero: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M4 6h16v14M4 6v14M4 11h16M4 16h16"/></svg>',
    puff: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><ellipse cx="12" cy="14" rx="8" ry="5"/><path d="M5 14v2a7 4 0 0014 0v-2"/></svg>',
    cortina: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 5h18M5 5v15c2-1 2 1 4 0s2 1 4 0 2 1 4 0 2 1 2 0V5"/></svg>',
    escritorio: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 8h18v3H3zM5 11v9M19 11v9"/></svg>',
    alfombra: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><rect x="6" y="9" width="12" height="6" rx="1"/></svg>',
    planta: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M8 14h8l-1.2 6H9.2L8 14zM12 14V7M12 10c-3-3-6-2-6-2s0 3 4 4M12 9c3-3 6-2 6-2s0 3-4 4"/></svg>',
    sansevieria: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M8 15h8l-1 5H9l-1-5zM10 15L9 5l2 5M12 15V4l2 6M14 15l2-9-1 9"/></svg>',
    custom: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>'
  };

  let activeCatTab = 'todo';
  function renderCatalogGrid() {
    const grid = document.getElementById('catalog-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (activeCatTab !== 'mios') {
      Object.entries(CATALOG).forEach(([type, cfg]) => {
        if (activeCatTab !== 'todo' && cfg.cat !== activeCatTab) return;
        const btn = document.createElement('button');
        btn.className = 'spawn-card';
        btn.innerHTML = `${ICONS[type] || ICONS.custom}<span class="spawn-name">${cfg.name}</span><span class="spawn-dims">${cfg.w}×${cfg.d}</span>`;
        btn.onclick = () => {
          pushUndoSnapshot();
          const item = spawnCatalogItem(type);
          setDockMode('move');
          selectItem(item);
          requestRender(16, true, true);
          showToast(`Agregado: ${item.name}`);
        };
        grid.appendChild(btn);
      });
    }

    if (activeCatTab === 'todo' || activeCatTab === 'mios') {
      customCatalogItems.forEach((entry) => {
        const btn = document.createElement('button');
        btn.className = 'spawn-card';
        btn.innerHTML = `${ICONS.custom}<span class="spawn-name">${entry.name}</span><span class="spawn-dims">${entry.dimsLabel || `${entry.w}×${entry.d}`}</span>`;
        btn.onclick = () => {
          pushUndoSnapshot();
          const item = spawnCatalogItem('custom', entry);
          item.catalogType = entry.id;
          setDockMode('move');
          selectItem(item);
          requestRender(16, true, true);
          showToast(`Agregado: ${item.name}`);
        };
        grid.appendChild(btn);
      });
    }
  }
  catalogReady = true;
  renderCatalogGrid();

  document.querySelectorAll('.cat-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.cat-tab').forEach((t) => t.classList.remove('btn-on'));
      tab.classList.add('btn-on');
      activeCatTab = tab.dataset.cat;
      renderCatalogGrid();
    });
  });

  function showToast(text) {
    const el = document.getElementById('toast');
    el.textContent = text;
    el.style.opacity = '1';
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.style.opacity = '0'; }, 2100);
  }

  // Camera Views
  document.querySelectorAll('.cam-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('btn-on'));
      btn.classList.add('btn-on');
      const mode = btn.dataset.cam;
      if (mode === 'orbit') {
        camCtrl.goalTarget = new THREE.Vector3(102, 88, 175);
        camCtrl.goalSpherical = new THREE.Spherical(395, 1.02, 0.68);
      } else if (mode === 'planta') {
        camCtrl.goalTarget = new THREE.Vector3(96, 20, 178);
        camCtrl.goalSpherical = new THREE.Spherical(430, 0.06, 0.005);
      } else if (mode === 'pov') {
        camCtrl.goalTarget = new THREE.Vector3(102, 138, 132);
        camCtrl.goalSpherical = new THREE.Spherical(186, 1.65, 0.42);
      } else if (mode === 'escritorio') {
        camCtrl.goalTarget = new THREE.Vector3(48, 92, 108);
        camCtrl.goalSpherical = new THREE.Spherical(165, 1.18, 1.25);
      } else if (mode === 'cama') {
        camCtrl.goalTarget = new THREE.Vector3(165, 65, 95);
        camCtrl.goalSpherical = new THREE.Spherical(195, 1.15, -0.62);
      } else if (mode === 'closet') {
        camCtrl.goalTarget = new THREE.Vector3(-12, 110, 275);
        camCtrl.goalSpherical = new THREE.Spherical(185, 1.24, 1.52);
      }
      requestRender(8);
    });
  });

  // Render Mode Buttons
  document.querySelectorAll('.qual-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyRenderMode(btn.dataset.quality);
      showToast(renderQuality === 'photo' ? 'Modo Fotorrealista' : 'Modo Lo-Fi ligero');
    });
  });

  // Wall Cutaway
  const cutOrder = ['auto', 'abierto', 'cerrado'];
  const cutNames = { auto: 'Auto', abierto: 'Abierto', cerrado: 'Cerrado' };
  function setCutawayMode(mode) {
    arch.cutawayMode = mode;
    document.querySelectorAll('.cut-btn').forEach((b) => b.classList.toggle('btn-on', b.dataset.cut === mode));
    document.getElementById('btn-cut-cycle').textContent = cutNames[mode];
    requestRender(10, false, false);
    if (n8aoPass) n8aoPass.firstFrame();
  }
  document.querySelectorAll('.cut-btn').forEach((btn) => {
    btn.addEventListener('click', () => setCutawayMode(btn.dataset.cut));
  });
  document.getElementById('btn-cut-cycle').addEventListener('click', () => {
    const next = cutOrder[(cutOrder.indexOf(arch.cutawayMode) + 1) % cutOrder.length];
    setCutawayMode(next);
  });

  // Cotas Toggle
  document.getElementById('btn-cotas').addEventListener('click', (e) => {
    cotasOn = !cotasOn;
    e.currentTarget.classList.toggle('btn-on', cotasOn);
    cotasGroup.visible = cotasOn;
    cotasTags.forEach((t) => t.el.classList.toggle('hidden', !cotasOn));
    requestRender(4);
  });

  // Hide UI Eye
  let uiHidden = false;
  document.getElementById('btn-eye').addEventListener('click', () => {
    uiHidden = !uiHidden;
    document.getElementById('svg-eye-open').classList.toggle('hidden', uiHidden);
    document.getElementById('svg-eye-closed').classList.toggle('hidden', !uiHidden);
    ['top-left-pills', 'top-right-pills', 'modals-container', 'bottom-dock'].forEach((id) => {
      document.getElementById(id).classList.toggle('hidden', uiHidden);
    });
    requestRender(4);
  });

  // Bottom Dock Navigation
  function setDockMode(mode) {
    ['modal-add', 'modal-layouts', 'modal-laser'].forEach((id) => document.getElementById(id).classList.add('hidden'));
    ['dock-move', 'dock-add', 'dock-laser', 'dock-layouts'].forEach((id) => document.getElementById(id).classList.remove('btn-on'));
    laserActive = false;

    if (mode === 'move') {
      document.getElementById('dock-move').classList.add('btn-on');
    } else if (mode === 'add') {
      selectItem(null);
      document.getElementById('modal-add').classList.remove('hidden');
      document.getElementById('dock-add').classList.add('btn-on');
    } else if (mode === 'laser') {
      selectItem(null);
      clearLaser();
      laserActive = true;
      document.getElementById('modal-laser').classList.remove('hidden');
      document.getElementById('dock-laser').classList.add('btn-on');
    } else if (mode === 'layouts') {
      selectItem(null);
      document.getElementById('modal-layouts').classList.remove('hidden');
      document.getElementById('dock-layouts').classList.add('btn-on');
    }
    requestRender(4);
  }

  document.getElementById('dock-move').addEventListener('click', () => setDockMode('move'));
  document.getElementById('dock-add').addEventListener('click', () => {
    const open = !document.getElementById('modal-add').classList.contains('hidden');
    setDockMode(open ? 'move' : 'add');
  });
  document.getElementById('dock-laser').addEventListener('click', () => {
    const open = !document.getElementById('modal-laser').classList.contains('hidden');
    setDockMode(open ? 'move' : 'laser');
  });
  document.getElementById('dock-layouts').addEventListener('click', () => {
    const open = !document.getElementById('modal-layouts').classList.contains('hidden');
    setDockMode(open ? 'move' : 'layouts');
  });
  document.getElementById('dock-undo').addEventListener('click', undoLastAction);
  document.getElementById('btn-laser-reset').addEventListener('click', () => {
    clearLaser();
    requestRender(4);
  });
  document.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', () => setDockMode('move')));

  // Lighting, Individual Ceiling LEDs & Wall Swatches
  function updateCeilingLightsIntensity() {
    ceilingLightsRig.forEach((rig) => {
      const on = rig.enabled && ledScale > 0.02;
      rig.spot.visible = on;
      rig.spot.intensity = (currentMood === 'noche' ? 45 : 95) * ledScale;
      rig.area.visible = on && renderQuality === 'photo';
      rig.area.intensity = (currentMood === 'noche' ? 0.8 : 1.3) * ledScale;
      rig.fill.visible = on;
      rig.fill.intensity = (currentMood === 'noche' ? 8 : 18) * ledScale;
      rig.fixture.enabled = on;
      rig.fixture.coreMat.emissiveIntensity = on ? (currentMood === 'noche' ? 1.4 : 3.2 * ledScale) : 0.0;
      rig.fixture.halo.visible = on && renderQuality === 'photo';
    });
  }

  document.getElementById('btn-light').addEventListener('click', () => {
    document.getElementById('pop-light').classList.toggle('hidden');
  });

  document.getElementById('rng-exposure').addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    renderer.toneMappingExposure = val / 100;
    document.getElementById('val-exposure').textContent = `${val}%`;
    requestRender(5);
  });

  document.getElementById('rng-led').addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    ledScale = val / 100;
    document.getElementById('val-led').textContent = `${val}%`;
    updateCeilingLightsIntensity();
    requestRender(8, false, true);
  });

  document.getElementById('btn-led-back').addEventListener('click', (e) => {
    ceilingLightsRig[0].enabled = !ceilingLightsRig[0].enabled;
    e.currentTarget.classList.toggle('btn-on', ceilingLightsRig[0].enabled);
    updateCeilingLightsIntensity();
    requestRender(8, true, true);
  });
  document.getElementById('btn-led-front').addEventListener('click', (e) => {
    ceilingLightsRig[1].enabled = !ceilingLightsRig[1].enabled;
    e.currentTarget.classList.toggle('btn-on', ceilingLightsRig[1].enabled);
    updateCeilingLightsIntensity();
    requestRender(8, true, true);
  });

  document.querySelectorAll('.mood-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('btn-on'));
      btn.classList.add('btn-on');
      currentMood = btn.dataset.mood;

      if (currentMood === 'natural') {
        hemiLight.color.set(0xf4f7ff);
        hemiLight.groundColor.set(0x9ca3af);
        hemiLight.intensity = 0.36;
        ceilingLightsRig.forEach((r) => {
          r.spot.color.set('#fffaf2');
          r.area.color.set('#fffaf2');
          r.fill.color.set('#fffaf2');
          r.fixture.coreMat.emissive.set('#fffbf0');
        });
        floorBounceLight.intensity = 0.18;
        transomFill.intensity = 0.12;
        scene.environmentIntensity = 0.36;
        ledScale = 1.0;
        renderer.toneMappingExposure = 1.04;
      } else if (currentMood === 'calido') {
        hemiLight.color.set(0xfef3c7);
        hemiLight.groundColor.set(0x785838);
        hemiLight.intensity = 0.28;
        ceilingLightsRig.forEach((r) => {
          r.spot.color.set('#ffd28a');
          r.area.color.set('#ffd28a');
          r.fill.color.set('#ffc978');
          r.fixture.coreMat.emissive.set('#ffd690');
        });
        floorBounceLight.intensity = 0.12;
        transomFill.intensity = 0.08;
        scene.environmentIntensity = 0.30;
        ledScale = 0.92;
        renderer.toneMappingExposure = 1.02;
      } else if (currentMood === 'noche') {
        hemiLight.color.set(0x475569);
        hemiLight.groundColor.set(0x0b1120);
        hemiLight.intensity = 0.14;
        ceilingLightsRig.forEach((r) => {
          r.spot.color.set('#94a3b8');
          r.area.color.set('#94a3b8');
          r.fill.color.set('#64748b');
          r.fixture.coreMat.emissive.set('#cbd5e1');
        });
        floorBounceLight.intensity = 0.03;
        transomFill.intensity = 0.03;
        scene.environmentIntensity = 0.20;
        ledScale = 0.16;
        renderer.toneMappingExposure = 1.08;
      } else if (currentMood === 'rgb') {
        hemiLight.color.set(0x6366f1);
        hemiLight.groundColor.set(0x16133a);
        hemiLight.intensity = 0.24;
        ceilingLightsRig[0].spot.color.set('#38bdf8');
        ceilingLightsRig[0].area.color.set('#38bdf8');
        ceilingLightsRig[0].fill.color.set('#38bdf8');
        ceilingLightsRig[0].fixture.coreMat.emissive.set('#38bdf8');
        ceilingLightsRig[1].spot.color.set('#c084fc');
        ceilingLightsRig[1].area.color.set('#c084fc');
        ceilingLightsRig[1].fill.color.set('#c084fc');
        ceilingLightsRig[1].fixture.coreMat.emissive.set('#c084fc');
        floorBounceLight.intensity = 0.08;
        transomFill.intensity = 0.08;
        scene.environmentIntensity = 0.28;
        ledScale = 0.85;
        renderer.toneMappingExposure = 1.02;
      }

      if (deskItem.accentLights) {
        deskItem.accentLights.forEach((l) => {
          l.visible = renderQuality === 'photo' || currentMood === 'noche' || currentMood === 'rgb';
        });
      }

      document.getElementById('rng-exposure').value = Math.round(renderer.toneMappingExposure * 100);
      document.getElementById('val-exposure').textContent = `${Math.round(renderer.toneMappingExposure * 100)}%`;
      document.getElementById('rng-led').value = Math.round(ledScale * 100);
      document.getElementById('val-led').textContent = `${Math.round(ledScale * 100)}%`;
      updateCeilingLightsIntensity();
      requestRender(8, true, true);
    });
  });

  document.querySelectorAll('.wall-sw').forEach((sw) => {
    sw.addEventListener('click', () => {
      document.querySelectorAll('.wall-sw').forEach((s) => s.classList.remove('active'));
      sw.classList.add('active');
      arch.setWallTint(sw.dataset.wall);
      requestRender(14, false, true);
    });
  });

  // HD Photo Snapshot Export
  document.getElementById('btn-snapshot').addEventListener('click', () => {
    const prevSel = selectedItem;
    selectItem(null);
    document.getElementById('pop-light').classList.add('hidden');
    if (shadowDirty) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }
    if (iblDirty) refreshRoomIBL(selBoxHelper);
    arch.renderMirrorReflection(renderer, selBoxHelper);
    if (renderQuality === 'photo' && composer) composer.render();
    else renderer.render(scene, camera);

    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.download = `mi_cuarto_render_${Date.now()}.png`;
    a.href = dataUrl;
    a.click();
    if (prevSel) selectItem(prevSel);
    requestRender(6);
    showToast('Foto PNG guardada');
  });

  // Selection Inspector Controls
  function rotateSelected(deltaRad, absoluteDeg) {
    if (!selectedItem) return;
    if (absoluteDeg !== undefined) {
      selectedItem.group.rotation.y = THREE.MathUtils.degToRad(absoluteDeg);
    } else {
      pushUndoSnapshot();
      selectedItem.group.rotation.y += deltaRad;
    }
    const clamped = clampToRoomPolygon(
      selectedItem.group.position.x,
      selectedItem.group.position.z,
      selectedItem.w,
      selectedItem.d,
      selectedItem.group.rotation.y,
      selectedItem.samplePts
    );
    selectedItem.group.position.x = clamped.x;
    selectedItem.group.position.z = clamped.z;
    updateSelectedHUD();
    requestRender(10, true);
  }

  document.getElementById('rot-m45').addEventListener('click', () => rotateSelected(-Math.PI / 4));
  document.getElementById('rot-p45').addEventListener('click', () => rotateSelected(Math.PI / 4));
  document.getElementById('rot-90').addEventListener('click', () => rotateSelected(Math.PI / 2));
  document.getElementById('rng-rot').addEventListener('input', (e) => rotateSelected(0, parseFloat(e.target.value)));

  document.getElementById('btn-wall-snap').addEventListener('click', () => {
    if (!selectedItem) return;
    pushUndoSnapshot();
    const snapped = snapToNearestWall(
      selectedItem.group.position.x,
      selectedItem.group.position.z,
      selectedItem.w,
      selectedItem.d
    );
    selectedItem.group.position.x = snapped.x;
    selectedItem.group.position.z = snapped.z;
    selectedItem.group.rotation.y = snapped.rotY;
    updateSelectedHUD();
    requestRender(12, true);
    showToast('Pegado a pared');
  });

  document.getElementById('rng-elev').addEventListener('input', (e) => {
    if (!selectedItem) return;
    const yVal = parseFloat(e.target.value);
    selectedItem.group.position.y = yVal;
    document.getElementById('val-elev').textContent = `${Math.round(yVal)} cm`;
    selBoxHelper.setFromObject(selectedItem.group);
    requestRender(8, true);
  });

  document.getElementById('btn-edit-dims').addEventListener('click', () => {
    document.getElementById('box-edit-dims').classList.toggle('hidden');
  });

  document.getElementById('btn-apply-dims').addEventListener('click', () => {
    if (!selectedItem) return;
    pushUndoSnapshot();
    const nw = Math.max(5, Math.min(220, parseFloat(document.getElementById('edit-w').value) || selectedItem.w));
    const nd = Math.max(5, Math.min(220, parseFloat(document.getElementById('edit-d').value) || selectedItem.d));
    const nh = Math.max(2, Math.min(230, parseFloat(document.getElementById('edit-h').value) || selectedItem.h));

    selectedItem.group.scale.set(nw / selectedItem.baseW, nh / selectedItem.baseH, nd / selectedItem.baseD);
    selectedItem.w = nw;
    selectedItem.d = nd;
    selectedItem.h = nh;
    const clamped = clampToRoomPolygon(
      selectedItem.group.position.x,
      selectedItem.group.position.z,
      nw,
      nd,
      selectedItem.group.rotation.y
    );
    selectedItem.group.position.x = clamped.x;
    selectedItem.group.position.z = clamped.z;
    updateSelectedHUD();
    requestRender(14, true, true);
    showToast(`Medidas: ${Math.round(nw)}×${Math.round(nd)}×${Math.round(nh)} cm`);
  });

  document.getElementById('btn-dup').addEventListener('click', () => {
    if (!selectedItem) return;
    pushUndoSnapshot();
    const item = spawnCatalogItem(selectedItem.catalogType || 'custom', {
      name: selectedItem.name,
      w: selectedItem.w,
      d: selectedItem.d,
      h: selectedItem.h,
      x: selectedItem.group.position.x + 18,
      y: selectedItem.group.position.y,
      z: selectedItem.group.position.z + 18,
      rotY: selectedItem.group.rotation.y,
      color: selectedItem.finishColor || '#e2d9c8',
      elevatable: selectedItem.elevatable,
      wallMount: selectedItem.wallMount
    });
    selectItem(item);
    requestRender(14, true, true);
    showToast('Objeto duplicado');
  });

  document.getElementById('btn-del').addEventListener('click', deleteSelectedItem);
  document.getElementById('btn-sel-close').addEventListener('click', () => selectItem(null));

  document.getElementById('btn-c-add').addEventListener('click', () => {
    pushUndoSnapshot();
    const name = document.getElementById('c-name').value.trim() || 'Mueble';
    const w = Math.max(5, Math.min(220, parseFloat(document.getElementById('c-w').value) || 60));
    const d = Math.max(5, Math.min(220, parseFloat(document.getElementById('c-d').value) || 40));
    const h = Math.max(2, Math.min(230, parseFloat(document.getElementById('c-h').value) || 75));
    const color = document.getElementById('c-col').value;
    const item = spawnCatalogItem('custom', { name, w, d, h, y: 0, color, elevatable: true });
    setDockMode('move');
    selectItem(item);
    requestRender(14, true, true);
    showToast(`Creado: ${name} (${w}×${d}×${h} cm)`);
  });

  document.getElementById('btn-snap').addEventListener('click', (e) => {
    snap5cm = !snap5cm;
    e.currentTarget.textContent = snap5cm ? 'Snap 5 cm' : 'Libre 1 mm';
    e.currentTarget.classList.toggle('btn-on', snap5cm);
    requestRender(2);
  });

  document.querySelectorAll('.preset-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preset-card').forEach((b) => b.classList.remove('btn-on'));
      btn.classList.add('btn-on');
      applyPreset(btn.dataset.preset);
    });
  });

  document.getElementById('btn-save-idea').addEventListener('click', () => {
    try {
      localStorage.setItem('mi_cuarto_3d_v6', JSON.stringify(exportRoomState()));
      showToast('Diseño guardado');
    } catch (err) {
      showToast('No se pudo guardar');
    }
  });

  document.getElementById('btn-load-idea').addEventListener('click', () => {
    try {
      const raw = localStorage.getItem('mi_cuarto_3d_v6');
      if (!raw) {
        showToast('Aún no has guardado un diseño');
        return;
      }
      pushUndoSnapshot();
      restoreRoomState(JSON.parse(raw));
    } catch (err) {
      showToast('Error al cargar diseño');
    }
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    const json = JSON.stringify(exportRoomState(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mi_cuarto_layout.json`;
    a.click();
    showToast('JSON descargado');
  });

  // ===========================================================================
  // 10. LIVE CLEARANCES, LABELS & MAIN ANIMATION LOOP
  // ===========================================================================
  function projectToScreen(vec3, el) {
    const p = vec3.clone().project(camera);
    if (p.z > 1) {
      el.style.opacity = '0';
      return;
    }
    const x = (p.x * 0.5 + 0.5) * container.clientWidth;
    const y = (-p.y * 0.5 + 0.5) * container.clientHeight;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.opacity = '1';
  }

  function updateLiveClearances() {
    if (!selectedItem || !selectedItem.group.visible) return;
    const box = new THREE.Box3().setFromObject(selectedItem.group);
    const center = box.getCenter(new THREE.Vector3());
    const yLine = Math.max(4, box.min.y + 4);

    const dLeft = Math.max(0, box.min.x);
    const dRight = Math.max(0, 230.0 - box.max.x);
    let p1X, p2X, cmX;
    if (dLeft <= dRight) {
      p1X = new THREE.Vector3(0, yLine, center.z);
      p2X = new THREE.Vector3(box.min.x, yLine, center.z);
      cmX = Math.round(dLeft);
    } else {
      p1X = new THREE.Vector3(box.max.x, yLine, center.z);
      p2X = new THREE.Vector3(230.0, yLine, center.z);
      cmX = Math.round(dRight);
    }
    clearLineX.geometry.setFromPoints([p1X, p2X]);
    clearLineX.visible = cmX > 0;
    tagClearX.classList.toggle('hidden', cmX <= 0);
    if (cmX > 0) {
      tagClearX.textContent = `${cmX} cm`;
      projectToScreen(p1X.clone().add(p2X).multiplyScalar(0.5), tagClearX);
    }

    const backLimitZ = center.x < 83 ? 30 : 0;
    const frontDiagZ = 350.5 - (center.x / 230.0) * (350.5 - 330.4);
    const dBack = Math.max(0, box.min.z - backLimitZ);
    const dFront = Math.max(0, frontDiagZ - box.max.z);
    let p1Z, p2Z, cmZ;
    if (dBack <= dFront) {
      p1Z = new THREE.Vector3(center.x, yLine, backLimitZ);
      p2Z = new THREE.Vector3(center.x, yLine, box.min.z);
      cmZ = Math.round(dBack);
    } else {
      p1Z = new THREE.Vector3(center.x, yLine, box.max.z);
      p2Z = new THREE.Vector3(center.x, yLine, frontDiagZ);
      cmZ = Math.round(dFront);
    }
    clearLineZ.geometry.setFromPoints([p1Z, p2Z]);
    clearLineZ.visible = cmZ > 0;
    tagClearZ.classList.toggle('hidden', cmZ <= 0);
    if (cmZ > 0) {
      tagClearZ.textContent = `${cmZ} cm`;
      projectToScreen(p1Z.clone().add(p2Z).multiplyScalar(0.5), tagClearZ);
    }
  }

  let lastMs = performance.now();
  function animate() {
    requestAnimationFrame(animate);

    const now = performance.now();
    const dt = Math.min(0.35, Math.max(0.008, (now - lastMs) / 1000));
    lastMs = now;

    let camMoving = false;
    if (camCtrl.goalTarget && camCtrl.goalSpherical) {
      camMoving = true;
      const alpha = 1 - Math.exp(-10.0 * dt);
      camCtrl.target.lerp(camCtrl.goalTarget, alpha);
      camCtrl.spherical.radius += (camCtrl.goalSpherical.radius - camCtrl.spherical.radius) * alpha;
      camCtrl.spherical.phi += (camCtrl.goalSpherical.phi - camCtrl.spherical.phi) * alpha;
      camCtrl.spherical.theta += (camCtrl.goalSpherical.theta - camCtrl.spherical.theta) * alpha;
      applyCameraSpherical();

      if (
        camCtrl.target.distanceTo(camCtrl.goalTarget) < 0.4 &&
        Math.abs(camCtrl.spherical.radius - camCtrl.goalSpherical.radius) < 0.4 &&
        Math.abs(camCtrl.spherical.phi - camCtrl.goalSpherical.phi) < 0.004 &&
        Math.abs(camCtrl.spherical.theta - camCtrl.goalSpherical.theta) < 0.004
      ) {
        camCtrl.target.copy(camCtrl.goalTarget);
        camCtrl.spherical.copy(camCtrl.goalSpherical);
        applyCameraSpherical();
        camCtrl.goalTarget = null;
        camCtrl.goalSpherical = null;
        mirrorDirty = true;
        renderBudget = Math.max(renderBudget, 4);
      }
    }

    const cutMoving = arch.updateSmartCutaway(false);
    if (cutMoving && n8aoPass) n8aoPass.firstFrame();

    updateLiveClearances();

    if (cotasOn) {
      cotasTags.forEach(({ mid, el }) => projectToScreen(mid, el));
    }

    if (laserPts.length === 2) {
      projectToScreen(laserPts[0].clone().add(laserPts[1]).multiplyScalar(0.5), tagLaser);
    }

    const needsRender = camMoving || !!camCtrl.action || cutMoving || renderBudget > 0 || shadowDirty || iblDirty;
    if (!needsRender) return;

    if (renderBudget > 0) renderBudget--;

    if (shadowDirty) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }

    if (iblDirty && camCtrl.action !== 'drag') {
      refreshRoomIBL(selBoxHelper);
    }

    if (mirrorDirty || camMoving || cutMoving || !!camCtrl.action) {
      arch.renderMirrorReflection(renderer, selBoxHelper);
      mirrorDirty = false;
    }

    if (renderQuality === 'photo' && composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  syncViewport();
  applyPreset('actual', true);
  applyRenderMode(composer ? 'photo' : 'lofi');
  updateCeilingLightsIntensity();
  arch.updateSmartCutaway(true);
  renderer.shadowMap.needsUpdate = true;
  refreshRoomIBL(selBoxHelper);
  requestRender(6, true, false);
  animate();
  window.addEventListener('load', syncViewport);
})();
