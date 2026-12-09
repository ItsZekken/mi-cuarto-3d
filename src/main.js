import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';

import {
  H,
  CEILING_LEDS,
  FRONT_WALL_YAW,
  FULL_FLOOR_PTS,
  CLOSET_SHELVES_Y,
  CLOSET_BOUNDS,
  WALL_SURFACES_META,
  CHAIR_DEFAULT_OFFSET,
  clampToRoomPolygon,
  snapToNearestWall,
  findNearestWallSegment,
  computeBoxWallClearances
} from './room/constants.js';
import { buildRoomArchitecture } from './room/architecture.js';
import { makeWoodGrainPBR, onPbrTexturesUpdated, getPbrLoadStats } from './room/textures.js';
import {
  createMaterialVault,
  applyFidelityRecursive,
  tagReflectorLayerRecursive,
  disposeHierarchyRecursive,
  createAccentLightPool,
  createMirrorPortalSystem
} from './room/optimizer.js';
import { createSpatialOverlays } from './room/spatialOverlays.js';
import { createFirstPersonController } from './room/firstPerson.js';
import { createArticulatedKidAvatar } from './room/playerBody.js';
import { createInteractiveAudio } from './room/interactiveAudio.js';
import { createInteractablesSystem } from './room/interactables.js';
import { createMobileTouchControls, isTouchDevice } from './room/mobileControls.js';
import {
  createCeilingLightState,
  createSplitComparator,
  createAudioVibeEngine
} from './room/sensoryStudio.js';
import {
  BOM_STATUSES,
  BOM_STATUS_META,
  NOTE_CATEGORIES,
  formatMoney,
  calculateMaterialsSummary,
  getBomItemKey,
  buildShoppingList,
  createNotesManager,
  downloadBlueprintSVG,
  downloadBlueprintPNG
} from './room/planner.js';
import { createCoreFurniture, makeRoundedRectShape } from './furniture/core.js';
import { CATALOG, createCatalogSpawner, getItemTopSurfaceY } from './furniture/catalog.js';
import { createStudioRenderer, applyStudioGrade, STUDIO_GRADE_DEFAULTS } from './room/studioRenderer.js';

(function () {
  'use strict';

  const container = document.getElementById('canvas-container');
  const labelsLayer = document.getElementById('labels-layer');
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 768;

  // ===========================================================================
  // 1. RENDERER, SCENE, CAMERA & DUAL QUALITY PIPELINE (LO-FI vs FOTORREALISTA)
  // ===========================================================================
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#12151c');
  // Pre-attach FogExp2 once with density 0 so toggling Play Mode fog NEVER recompiles shaders!
  scene.fog = new THREE.FogExp2('#161411', 0.0);
  scene.environmentIntensity = 0.36;

  const initRect = container.getBoundingClientRect();
  const initW = Math.max(1, Math.round(initRect.width || window.innerWidth || 800));
  const initH = Math.max(1, Math.round(initRect.height || window.innerHeight || 600));
  const initAspect = initW / initH;
  let userFov = 56;
  const initFov = initAspect < 0.72 ? Math.min(85, userFov + (0.72 - initAspect) * 20) : userFov;
  const initPhotoDpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.5);

  const camera = new THREE.PerspectiveCamera(initFov, initAspect, 8, 4500);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    stencil: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false
  });
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(initPhotoDpr);
  renderer.setSize(initW, initH, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.04;
  container.appendChild(renderer.domElement);

  // Build room architecture, material vault, 8-slot light pool & stencil portal mirror
  const arch = buildRoomArchitecture(scene, camera);
  const vault = createMaterialVault();
  const lightPool = createAccentLightPool(scene, 8);
  const mirrorPortal = createMirrorPortalSystem({
    camera,
    mirrorNormal: arch.mirrorNormal,
    mirrorCenter: arch.mirrorCenter,
    mirrorPlane: arch.mirrorPlane,
    mirrorGlass: arch.mirrorGlass,
    mirrorOpacityProxy: arch.mirrorOpacityProxy,
    vault
  });
  mirrorPortal.buildStaticShell(arch.shellGroup);
  // World-space visible First-Person lower body & feet (visible when looking down in Play Mode; skipMirror=true)
  const fpPlayerBody = createArticulatedKidAvatar({ parent: scene, mode: 'fp_world' });

  // Spatial X-Ray / Acoustics, Notes Manager & Sensory Studio
  const spatialOverlays = createSpatialOverlays(scene, { labelsLayer });
  const ceilingLightState = createCeilingLightState();
  const notesManager = createNotesManager(scene, {
    labelsLayer,
    onSelectNote: (note) => {
      setDockMode('obra');
      setObraTab('notes');
      showToast(`Nota: ${note.text}`);
    }
  });

  // ===========================================================================
  // 2. DUAL VERTICALLY-ALIGNED CEILING LEDs (INDEPENDENT KELVIN + DIMMER)
  // ===========================================================================
  const hemiLight = new THREE.HemisphereLight(0xfffaf2, 0xb8b4ac, 0.56);
  hemiLight.layers.enable(1);
  scene.add(hemiLight);

  const floorBounceLight = new THREE.DirectionalLight('#fffbf4', 0.34);
  floorBounceLight.position.set(115, 25, 175);
  floorBounceLight.target.position.set(115, 220, 195);
  floorBounceLight.layers.enable(1);
  scene.add(floorBounceLight, floorBounceLight.target);

  const transomFill = new THREE.DirectionalLight('#fffcf7', 0.24);
  transomFill.position.set(120, 165, 120);
  transomFill.target.position.set(145, 165, 340);
  transomFill.layers.enable(1);
  scene.add(transomFill, transomFill.target);

  // Localized interior GI bounce lights strictly inside the bedroom (0 when bedroom LEDs are OFF!)
  const bedroomFloorBounce = new THREE.PointLight('#fffaf2', 38, 290, 0.84);
  bedroomFloorBounce.position.set(115, 122, 175);
  bedroomFloorBounce.layers.enable(1);
  scene.add(bedroomFloorBounce);

  const closetFillBounce = new THREE.PointLight('#fff8ee', 32, 185, 0.88);
  closetFillBounce.position.set(6, 138, 274);
  closetFillBounce.layers.enable(1);
  scene.add(closetFillBounce);

  const ceilingLightsRig = CEILING_LEDS.map((cfg, idx) => {
    const spot = new THREE.SpotLight('#fffaf2', 170, 680, 1.40, 0.90, 0.78);
    spot.position.set(cfg.x, H - 3, cfg.z);
    spot.target.position.set(cfg.x, 0, cfg.z);
    spot.castShadow = true;
    const mapSize = isMobile ? 768 : 1024;
    spot.shadow.mapSize.set(mapSize, mapSize);
    spot.shadow.camera.near = 12;
    spot.shadow.camera.far = 440;
    spot.shadow.bias = -0.0005;
    spot.shadow.normalBias = 0.4;
    spot.shadow.radius = 3.5;
    spot.layers.enable(1);
    scene.add(spot, spot.target);

    const fill = new THREE.PointLight('#fffaf2', 64, 500, 0.84);
    fill.position.set(cfg.x, H - 24, cfg.z);
    fill.layers.enable(1);
    scene.add(fill);

    return {
      id: cfg.id,
      spot,
      fill,
      fixture: arch.ledFixtures[idx],
      enabled: true
    };
  });

  // Dedicated lightweight 2-light Lo-Fi rig
  const lofiHemi = new THREE.HemisphereLight('#f6f8ff', '#9aa3b2', 0.96);
  const lofiKeyDir = new THREE.DirectionalLight('#fffaf2', 0.88);
  lofiKeyDir.position.set(135, 225, 165);
  lofiKeyDir.target.position.set(95, 35, 185);
  lofiHemi.visible = false;
  lofiKeyDir.visible = false;
  scene.add(lofiHemi, lofiKeyDir, lofiKeyDir.target);

  function syncLofiLights() {
    const inHousePlay = !!(arch.house && arch.house.isVisible());
    const bFix = ceilingLightState.getFixture('back');
    const fFix = ceilingLightState.getFixture('front');
    const activeFrac = (bFix.enabled ? 0.5 * bFix.intensity : 0) + (fFix.enabled ? 0.5 * fFix.intensity : 0);
    // In Play Mode (whole house), global Lo-Fi ambient stays fixed at a moody overcast baseline
    // so flipping the bedroom wall switch NEVER darkens the corridor, Sala, kitchen, bathroom or patio!
    const dim = inHousePlay
      ? 0.66
      : (0.25 + 0.75 * ledScale * (0.35 + 0.65 * Math.min(1.3, activeFrac)));
    if (inHousePlay) {
      const isNight = currentMood === 'noche';
      lofiHemi.color.set(isNight ? '#3a4a66' : '#dec698');
      lofiHemi.groundColor.set(isNight ? '#10141c' : '#4a3d2a');
      lofiKeyDir.color.set(isNight ? '#445878' : '#e6c588');
      lofiHemi.intensity = isNight ? 0.022 : 0.075;
      lofiKeyDir.intensity = isNight ? 0.004 : 0.022;
      return;
    }
    if (currentMood === 'calido') {
      lofiHemi.color.set('#fef3c7');
      lofiHemi.groundColor.set('#8c7154');
      lofiKeyDir.color.set(bFix.hex);
      lofiHemi.intensity = 0.90 * dim;
      lofiKeyDir.intensity = 0.86 * dim;
    } else if (currentMood === 'noche') {
      lofiHemi.color.set('#64748b');
      lofiHemi.groundColor.set('#1e293b');
      lofiKeyDir.color.set('#93c5fd');
      lofiHemi.intensity = 0.56 * Math.max(0.45, dim);
      lofiKeyDir.intensity = 0.42 * Math.max(0.45, dim);
    } else if (currentMood === 'rgb') {
      lofiHemi.color.set('#818cf8');
      lofiHemi.groundColor.set('#2e1f5e');
      lofiKeyDir.color.set('#c4b5fd');
      lofiHemi.intensity = 0.88 * dim;
      lofiKeyDir.intensity = 0.78 * dim;
    } else {
      lofiHemi.color.set('#f6f8ff');
      lofiHemi.groundColor.set('#9aa3b2');
      lofiKeyDir.color.set(bFix.hex);
      lofiHemi.intensity = 0.96 * dim;
      lofiKeyDir.intensity = 0.88 * dim;
    }
  }

  // ===========================================================================
  // 3. INSTANT NEUTRAL IBL + DEBOUNCED ASYNC 64x64 INDOOR PROBE (CubeCam -> PMREM)
  // ===========================================================================
  let pmremGen = null;
  let cubeRT = null;
  let cubeCam = null;
  let fallbackEnvRT = null;
  let activeEnvRT = null;
  let envStale = true;
  let iblTimer = null;
  let shadowDirty = true;
  let renderBudget = 6;

  try {
    pmremGen = new THREE.PMREMGenerator(renderer);
    pmremGen.compileCubemapShader();

    const miniIblScene = new THREE.Scene();
    const miniGeo = new THREE.BoxGeometry(10, 10, 10);
    const miniMat = new THREE.MeshLambertMaterial({
      color: '#d8dce4',
      emissive: '#3f4450',
      side: THREE.BackSide
    });
    const miniBox = new THREE.Mesh(miniGeo, miniMat);
    const miniHemi = new THREE.HemisphereLight('#fffaf2', '#8f96a3', 1.25);
    miniIblScene.add(miniBox, miniHemi);
    fallbackEnvRT = pmremGen.fromScene(miniIblScene, 0.04);
    miniGeo.dispose();
    miniMat.dispose();
    scene.environment = fallbackEnvRT.texture;

    cubeRT = new THREE.WebGLCubeRenderTarget(64, {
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
  // 4. POST-PROCESSING COMPOSER (HALF-RES STENCIL N8AO + BLOOM + SMAA + OUTPUT)
  // ===========================================================================
  let renderQuality = 'photo';
  let composer = null;
  let n8aoPass = null;
  let bloomPass = null;
  let smaaPass = null;
  let outputPass = null;
  let lastVpW = 0;
  let lastVpH = 0;
  let lastVpDpr = 0;
  let lastCompW = 0;
  let lastCompH = 0;
  let lastCompDpr = 0;

  try {
    composer = new EffectComposer(renderer);
    n8aoPass = new N8AOPass(scene, camera, Math.round(initW * initPhotoDpr), Math.round(initH * initPhotoDpr));
    n8aoPass.autoDetectTransparency = false;
    n8aoPass.configuration.transparencyAware = false;
    n8aoPass.configuration.autoRenderBeauty = false;
    n8aoPass.configuration.stencil = true;
    n8aoPass.configuration.aoRadius = 16;
    n8aoPass.configuration.distanceFalloff = 1.15;
    n8aoPass.configuration.intensity = 0.88;
    n8aoPass.configuration.color = new THREE.Color('#232834');
    n8aoPass.configuration.gammaCorrection = false;
    n8aoPass.configuration.accumulate = true;
    n8aoPass.configuration.halfRes = true;
    n8aoPass.configuration.aoSamples = isMobile ? 6 : 8;
    n8aoPass.configuration.denoiseSamples = isMobile ? 4 : 6;
    n8aoPass.configuration.denoiseIterations = isMobile ? 1 : 2;
    n8aoPass.configuration.denoiseRadius = 12;
    composer.addPass(n8aoPass);

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.round(initW * initPhotoDpr), Math.round(initH * initPhotoDpr)),
      0.12,
      0.32,
      1.65
    );
    composer.addPass(bloomPass);

    smaaPass = new SMAAPass();
    composer.addPass(smaaPass);

    outputPass = new OutputPass();
    composer.addPass(outputPass);
  } catch (err) {
    composer = null;
    renderQuality = 'lofi';
  }

  function scheduleIBLRefresh(delayMs = 160) {
    envStale = true;
    if (!pmremGen || !cubeCam || !cubeRT || renderQuality !== 'photo') return;
    if (typeof fpCtrl !== 'undefined' && fpCtrl.isActive()) return;
    if (iblTimer) clearTimeout(iblTimer);
    iblTimer = setTimeout(() => {
      iblTimer = null;
      if (renderQuality !== 'photo') return;
      if (typeof fpCtrl !== 'undefined' && fpCtrl.isActive()) return;
      if (typeof camCtrl !== 'undefined' && camCtrl.action) {
        scheduleIBLRefresh(200);
        return;
      }
      refreshRoomIBL(typeof selBoxHelper !== 'undefined' ? selBoxHelper : null);
      requestRender(2, false, false);
    }, delayMs);
  }

  function requestRender(frames = 6, dirtyShadow = false, dirtyIBL = false) {
    const isPhoto = renderQuality === 'photo';
    const cap = isPhoto ? Math.min(frames, 6) : Math.min(frames, 2);
    renderBudget = Math.max(renderBudget, cap);
    if (dirtyShadow && isPhoto) {
      shadowDirty = true;
      if (n8aoPass) n8aoPass.firstFrame();
    }
    if (dirtyIBL) {
      envStale = true;
      if (isPhoto) scheduleIBLRefresh(160);
    }
  }

  onPbrTexturesUpdated((isHero) => {
    requestRender(6, false, isHero);
  });

  // ===========================================================================
  // 5. MOVABLE ITEM REGISTRY, CORE FURNITURE & CATALOG SPAWNER
  // ===========================================================================
  const movableItems = [];
  let selectedItem = null;
  let snap5cm = true;
  let autoStackEnabled = true;
  let currentMood = 'natural';
  let currentWallTint = '#ffffff';
  let ledScale = 1.0;
  let currentDockMode = 'move';
  let pinNoteActive = false;
  let currentCurrency = 'COP';
  let userBomMeta = {};
  let currentProjectName = 'Mi Cuarto 3D';

  const PROJECTS_STORAGE_KEY = 'mi_cuarto_3d_projects_v8';
  const LEGACY_STORAGE_KEY = 'mi_cuarto_3d_v6';

  function syncAllLights() {
    lightPool.sync(movableItems, arch.getClosetExtraLights());
  }

  function registerMovable(cfg) {
    cfg.baseW = cfg.w;
    cfg.baseD = cfg.d;
    cfg.baseH = cfg.h;
    cfg.locked = !!cfg.locked;
    cfg.group.traverse((child) => {
      child.userData.itemRef = cfg;
    });
    tagReflectorLayerRecursive(cfg.group, (n) => !!n.userData?.skipReflectorLayer);
    if (cfg.accentLights) {
      cfg.accentLights.forEach((l) => l.layers.enable(1));
    }
    applyFidelityRecursive(cfg.group, renderQuality === 'photo', vault);
    scene.add(cfg.group);
    movableItems.push(cfg);
    mirrorPortal.markMovablesDirty();
    return cfg;
  }

  const { deskItem, chairItem, bedItem, pianoItem, tvItem, guitarItem } = createCoreFurniture(registerMovable);
  const { spawnCatalogItem } = createCatalogSpawner(registerMovable);

  // External Custom Items Registry (Antigravity URL-scraped items via custom_items.js)
  const customCatalogItems = [];
  let catalogReady = false;
  window.ROOM_SANDBOX_API = { THREE, makeWoodGrainPBR, makeRoundedRectShape, getPbrLoadStats };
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
  try {
    const extScript = document.createElement('script');
    extScript.src = './custom_items.js';
    extScript.onerror = () => {};
    document.body.appendChild(extScript);
  } catch (e) {}

  function applyRenderMode(mode) {
    renderQuality = mode === 'photo' && composer ? 'photo' : 'lofi';
    const isPhoto = renderQuality === 'photo';

    applyFidelityRecursive(scene, isPhoto, vault);
    arch.setRenderQualityMode(isPhoto);
    renderer.shadowMap.enabled = isPhoto;
    renderer.toneMapping = isPhoto ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    scene.environment = isPhoto ? ((activeEnvRT || fallbackEnvRT)?.texture || null) : null;

    lofiHemi.visible = !isPhoto;
    lofiKeyDir.visible = !isPhoto;
    hemiLight.visible = isPhoto;
    floorBounceLight.visible = isPhoto;
    transomFill.visible = isPhoto;
    lightPool.slots.forEach((s) => { s.visible = isPhoto; });
    if (deskItem.accentLights) {
      deskItem.accentLights.forEach((l) => {
        l.visible = isPhoto;
        l.intensity = l.userData.nominalIntensity || 44;
      });
    }
    if (typeof ceilingLightsRig !== 'undefined') {
      updateCeilingLightsIntensity();
    }
    vault.syncLinkedMaterials();
    syncViewport();
    arch.markFloorReflectorDirty();

    document.querySelectorAll('.qual-btn').forEach((b) => {
      b.classList.toggle('btn-on', b.dataset.quality === renderQuality);
    });
    if (isPhoto && envStale) scheduleIBLRefresh(180);
    requestRender(isPhoto ? 6 : 2, isPhoto, false);
  }

  function refreshRoomIBL(selHelper) {
    if (!pmremGen || !cubeCam || !cubeRT || renderQuality !== 'photo') return;
    const prevFloorRefl = arch.floorReflector.visible;
    const prevHelper = selHelper ? selHelper.visible : false;
    const prevXRay = spatialOverlays.isXRayEnabled();
    const prevAc = spatialOverlays.isAcousticsEnabled();
    const prevNotes = notesManager.isVisible();

    arch.floorReflector.visible = false;
    if (selHelper) selHelper.visible = false;
    if (prevXRay) spatialOverlays.setXRayEnabled(false);
    if (prevAc) spatialOverlays.setAcousticsEnabled(false);
    if (prevNotes) notesManager.setVisible(false);

    const saved = arch.cutawaySegments.map((seg) => ({
      vis: seg.meshes.map((m) => m.visible),
      op: seg.mats.map((m) => m.opacity),
      dw: seg.mats.map((m) => m.depthWrite),
      tr: seg.mats.map((m) => m.transparent)
    }));
    arch.cutawaySegments.forEach((seg) => {
      seg.meshes.forEach((m, idx) => {
        if (arch.ledFixtures.some((lf) => lf.halo === m)) return;
        m.visible = true;
        if (seg.mats[idx] && !seg.mats[idx].isShaderMaterial) {
          seg.mats[idx].opacity = 1.0;
          seg.mats[idx].depthWrite = true;
          if (seg.mats[idx].transparent) seg.mats[idx].transparent = false;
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
    envStale = false;

    arch.cutawaySegments.forEach((seg, si) => {
      seg.meshes.forEach((m, mi) => { m.visible = saved[si].vis[mi]; });
      seg.mats.forEach((m, mi) => {
        if (saved[si].op[mi] !== undefined) m.opacity = saved[si].op[mi];
        if (saved[si].dw[mi] !== undefined) m.depthWrite = saved[si].dw[mi];
        if (saved[si].tr[mi] !== undefined && !m.isShaderMaterial) m.transparent = saved[si].tr[mi];
      });
    });
    arch.floorReflector.visible = prevFloorRefl;
    if (selHelper) selHelper.visible = prevHelper;
    if (prevXRay) spatialOverlays.setXRayEnabled(true);
    if (prevAc) spatialOverlays.setAcousticsEnabled(true);
    if (prevNotes) notesManager.setVisible(true);
  }

  function computeEffectiveFov(aspect) {
    return aspect < 0.72 ? Math.min(85, userFov + (0.72 - aspect) * 20) : userFov;
  }

  function syncViewport() {
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth || 360));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight || 640));
    const rawDpr = window.devicePixelRatio || 1;
    const isPhoto = renderQuality === 'photo';
    const dpr = isPhoto
      ? Math.min(rawDpr, isMobile ? 1.25 : 1.5)
      : Math.min(rawDpr, isMobile ? 1.0 : 1.15);

    const aspect = w / h;
    const targetFov = computeEffectiveFov(aspect);

    if (w !== lastVpW || h !== lastVpH || dpr !== lastVpDpr) {
      lastVpW = w;
      lastVpH = h;
      lastVpDpr = dpr;
      camera.aspect = aspect;
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
    } else if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    if (isPhoto && composer && (w !== lastCompW || h !== lastCompH || dpr !== lastCompDpr)) {
      lastCompW = w;
      lastCompH = h;
      lastCompDpr = dpr;
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      if (n8aoPass) n8aoPass.firstFrame();
    }

    requestRender(isPhoto ? 4 : 2);
  }

  function setFov(deg) {
    const clamped = Math.max(38, Math.min(85, Math.round(Number(deg) || 56)));
    userFov = clamped;
    const aspect = camera.aspect || (container.clientWidth / Math.max(1, container.clientHeight));
    camera.fov = computeEffectiveFov(aspect);
    camera.updateProjectionMatrix();

    const rng = document.getElementById('rng-fov');
    const lbl = document.getElementById('val-fov');
    if (rng) rng.value = String(clamped);
    if (lbl) lbl.textContent = `${clamped}°`;
    document.querySelectorAll('.fov-preset-btn').forEach((b) => {
      b.classList.toggle('btn-on', Number(b.dataset.fov) === clamped);
    });
    if (n8aoPass && renderQuality === 'photo') n8aoPass.firstFrame();
    requestRender(renderQuality === 'photo' ? 5 : 2);
  }

  // ===========================================================================
  // 6. SPATIAL ANALYSIS, PRESETS, SERIALIZATION (v8), UNDO & REDO STACK
  // ===========================================================================
  function refreshSpatialAnalytics() {
    const m = spatialOverlays.analyzeRoom(movableItems);
    const freeEl = document.getElementById('m-free-area');
    if (freeEl) {
      freeEl.textContent = `${m.freeAreaM2.toFixed(2)} m²`;
      document.getElementById('m-occ-pct').textContent = `${m.occupancyPct}%`;
      document.getElementById('m-corridor').textContent = `${m.minCorridorCm} cm`;
      const scoreEl = document.getElementById('m-score');
      scoreEl.textContent = `${m.score}/100`;
      scoreEl.style.color = m.score >= 80 ? '#34d399' : (m.score >= 60 ? '#fbbf24' : '#fb7185');

      const alertsEl = document.getElementById('xray-alerts');
      alertsEl.innerHTML = '';
      if (m.doorBlocked) {
        const names = m.doorBlockers.map((b) => b.name).join(', ');
        alertsEl.innerHTML += `<div class="alert-chip danger">🚪 Puerta 80 cm bloqueada por: ${names}</div>`;
      } else {
        alertsEl.innerHTML += `<div class="alert-chip ok">🚪 Arco de puerta 80 cm despejado</div>`;
      }
      if (m.acBlocked) {
        const names = m.acBlockers.map((b) => b.name).join(', ');
        alertsEl.innerHTML += `<div class="alert-chip danger">❄️ Colisión con Mini-Split Mabe: ${names}</div>`;
      } else if (m.acAirflowWarnings && m.acAirflowWarnings.length > 0) {
        alertsEl.innerHTML += `<div class="alert-chip warn">🌬️ Flujo de aire Mabe parcialmente obstruido</div>`;
      }
      if (m.collisions.length > 0) {
        const list = m.collisions.slice(0, 3).map((c) => `${c.aName} ↔ ${c.bName}`).join(' · ');
        alertsEl.innerHTML += `<div class="alert-chip warn">⚠️ ${m.collisions.length} cruce(s): ${list}</div>`;
      } else {
        alertsEl.innerHTML += `<div class="alert-chip ok">✓ Sin superposición entre muebles</div>`;
      }
    }

    if (spatialOverlays.isAcousticsEnabled()) {
      const ac = spatialOverlays.updateAcoustics(movableItems);
      const acEl = document.getElementById('acoustics-summary');
      if (acEl) {
        acEl.classList.remove('hidden');
        acEl.innerHTML = `<div class="alert-chip ${ac.treatedCount > 0 ? 'ok' : 'warn'}">🎵 Reflexiones 1.er orden: ${ac.treatedCount}/${ac.totalCount} tratadas (WPC / Panel)</div>`;
      }
    } else {
      const acEl = document.getElementById('acoustics-summary');
      if (acEl) acEl.classList.add('hidden');
    }

    if (!document.getElementById('modal-planner').classList.contains('hidden')) {
      renderPlannerUI();
    }
  }

  function setWallColorUI(hex) {
    currentWallTint = hex || '#ffffff';
    arch.setWallTint(currentWallTint);
    syncPaintStudioUI();
  }

  function syncCeilingLightUI() {
    const b = ceilingLightState.getFixture('back');
    const f = ceilingLightState.getFixture('front');
    document.getElementById('btn-led-back').classList.toggle('btn-on', b.enabled);
    document.getElementById('btn-led-front').classList.toggle('btn-on', f.enabled);
    document.getElementById('rng-kelvin-back').value = b.kelvin;
    document.getElementById('rng-int-back').value = Math.round(b.intensity * 100);
    document.getElementById('val-kelvin-back').textContent = `${b.kelvin}K · ${Math.round(b.intensity * 100)}%`;
    document.getElementById('rng-kelvin-front').value = f.kelvin;
    document.getElementById('rng-int-front').value = Math.round(f.intensity * 100);
    document.getElementById('val-kelvin-front').textContent = `${f.kelvin}K · ${Math.round(f.intensity * 100)}%`;
  }

  function applyMood(moodName, skipRender = false) {
    currentMood = moodName || 'natural';
    document.querySelectorAll('.mood-btn').forEach((b) => {
      b.classList.toggle('btn-on', b.dataset.mood === currentMood);
    });
    ceilingLightState.applyMoodPreset(currentMood);

    if (currentMood === 'natural') {
      hemiLight.color.set(0xfffaf2);
      hemiLight.groundColor.set(0xb8b4ac);
      hemiLight.intensity = 0.48;
      floorBounceLight.intensity = 0.28;
      transomFill.intensity = 0.20;
      scene.environmentIntensity = 0.44;
      ledScale = 1.0;
      renderer.toneMappingExposure = 1.06;
    } else if (currentMood === 'calido') {
      hemiLight.color.set(0xfef3c7);
      hemiLight.groundColor.set(0x8e7254);
      hemiLight.intensity = 0.38;
      floorBounceLight.intensity = 0.20;
      transomFill.intensity = 0.14;
      scene.environmentIntensity = 0.38;
      ledScale = 0.94;
      renderer.toneMappingExposure = 1.04;
    } else if (currentMood === 'noche') {
      hemiLight.color.set(0x475569);
      hemiLight.groundColor.set(0x0b1120);
      hemiLight.intensity = 0.16;
      floorBounceLight.intensity = 0.05;
      transomFill.intensity = 0.05;
      scene.environmentIntensity = 0.22;
      ledScale = 0.20;
      renderer.toneMappingExposure = 1.08;
    } else if (currentMood === 'rgb') {
      hemiLight.color.set(0x6366f1);
      hemiLight.groundColor.set(0x1e1948);
      hemiLight.intensity = 0.34;
      floorBounceLight.intensity = 0.14;
      transomFill.intensity = 0.12;
      scene.environmentIntensity = 0.36;
      ledScale = 0.88;
      renderer.toneMappingExposure = 1.06;
    }

    if (deskItem.accentLights) {
      deskItem.accentLights.forEach((l) => {
        l.visible = renderQuality === 'photo';
        l.intensity = l.userData.nominalIntensity || 44;
      });
    }

    document.getElementById('rng-exposure').value = Math.round(renderer.toneMappingExposure * 100);
    document.getElementById('val-exposure').textContent = `${Math.round(renderer.toneMappingExposure * 100)}%`;
    document.getElementById('rng-led').value = Math.round(ledScale * 100);
    document.getElementById('val-led').textContent = `${Math.round(ledScale * 100)}%`;
    syncCeilingLightUI();
    updateCeilingLightsIntensity();
    if (!skipRender) {
      arch.markFloorReflectorDirty();
      requestRender(6, true, true);
    }
  }

  function removeAddedItems() {
    let removed = false;
    for (let i = movableItems.length - 1; i >= 0; i--) {
      if (!movableItems[i].isCore) {
        const grp = movableItems[i].group;
        scene.remove(grp);
        disposeHierarchyRecursive(grp);
        movableItems.splice(i, 1);
        removed = true;
      }
    }
    if (removed) mirrorPortal.markMovablesDirty();
  }

  function exportRoomState() {
    return {
      v: 8,
      name: currentProjectName,
      mood: currentMood,
      wallTint: currentWallTint,
      ledScale,
      exposure: renderer.toneMappingExposure,
      ceilingLights: ceilingLightState.exportState(),
      surfaces: arch.getSurfaceState(),
      bedSheet: { ...bedItem.bedState },
      deskSetup: { ...deskItem.deskSetup },
      notes: notesManager.exportNotes(),
      bomMeta: JSON.parse(JSON.stringify(userBomMeta || {})),
      currency: currentCurrency,
      items: movableItems.map((m) => ({
        id: m.id,
        catalogType: m.catalogType || null,
        name: m.name,
        isCore: !!m.isCore,
        visible: m._userVisibleBeforeClosetHide !== undefined ? m._userVisibleBeforeClosetHide : m.group.visible,
        locked: !!m.locked,
        w: m.w,
        d: m.d,
        h: m.h,
        elevatable: !!m.elevatable,
        wallMount: !!m.wallMount,
        finishColor: m.finishColor || null,
        artStyle: m.artStyle || null,
        rugStyle: m.rugStyle || null,
        customShape: m.customShape || null,
        levels: m.levels || null,
        doorOpen: m.isClosetDoor ? (m.doorOpen || 0) : null,
        doorOpenLeft: m.isClosetDoor ? (m.doorOpenLeft || 0) : null,
        doorOpenRight: m.isClosetDoor ? (m.doorOpenRight || 0) : null,
        customImageData: m.customImageData || null,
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

    if (data && data.name) currentProjectName = data.name;
    if (data && data.currency) {
      currentCurrency = data.currency;
      const selCur = document.getElementById('sel-currency');
      if (selCur) selCur.value = currentCurrency;
    }
    if (data && data.bomMeta && typeof data.bomMeta === 'object') {
      userBomMeta = { ...data.bomMeta };
    }
    if (data && data.mood) applyMood(data.mood, true);
    if (data && data.surfaces) {
      arch.restoreSurfaceState(data.surfaces);
      const backWall = data.surfaces.walls?.wall_back;
      if (backWall && backWall.color) currentWallTint = backWall.color;
    } else if (data && data.wallTint) {
      setWallColorUI(data.wallTint);
    }
    if (data && data.ceilingLights) {
      ceilingLightState.restoreState(data.ceilingLights);
    }
    if (data && typeof data.ledScale === 'number') {
      ledScale = data.ledScale;
      document.getElementById('rng-led').value = Math.round(ledScale * 100);
      document.getElementById('val-led').textContent = `${Math.round(ledScale * 100)}%`;
    }
    if (data && typeof data.exposure === 'number') {
      renderer.toneMappingExposure = data.exposure;
      document.getElementById('rng-exposure').value = Math.round(data.exposure * 100);
      document.getElementById('val-exposure').textContent = `${Math.round(data.exposure * 100)}%`;
    }
    if (data && data.bedSheet) {
      bedItem.setBedsheetStyle(data.bedSheet.sheetStyle || 'black_velvet', data.bedSheet.sheetHex);
      if (bedItem.setDuvetStyle) bedItem.setDuvetStyle(data.bedSheet.duvetColor || '#14161b');
      if (bedItem.setPillowStyle) bedItem.setPillowStyle(data.bedSheet.pillowColor || 'black_stripes');
      bedItem.setBlanketStyle(data.bedSheet.blanketColor !== undefined ? data.bedSheet.blanketColor : 'none');
      if (bedItem.setSpidermanPillow) {
        bedItem.setSpidermanPillow(data.bedSheet.spidermanPillow !== undefined ? !!data.bedSheet.spidermanPillow : (data.bedSheet.sheetStyle === 'black_velvet'));
      }
    }
    if (deskItem.setDeskSetup) {
      deskItem.setDeskSetup(
        (data && data.deskSetup && typeof data.deskSetup === 'object')
          ? data.deskSetup
          : { monitors: 'single', midi25: false, audioInterface: true, lightBar: false }
      );
    }
    if (data && Array.isArray(data.notes)) {
      notesManager.restoreNotes(data.notes);
    } else if (!Array.isArray(data)) {
      notesManager.clearNotes();
    }

    list.forEach((s) => {
      if (s.isCore) {
        const core = movableItems.find((m) => m.id === s.id);
        if (core) {
          core.group.visible = s.visible !== false;
          core.locked = !!s.locked;
          core.group.position.set(s.x, s.y, s.z);
          core.group.rotation.y = s.rotY;
          if (s.w && s.d && s.h && core.baseW) {
            core.group.scale.set(s.w / core.baseW, s.h / core.baseH, s.d / core.baseD);
            core.w = s.w; core.d = s.d; core.h = s.h;
          }
          if (s.finishColor && core.setFinish) core.setFinish(s.finishColor);
          if (core.setCustomImage) {
            core.setCustomImage(s.customImageData || null, () => {
              vault.syncLinkedMaterials();
              requestRender(4, false, false);
            });
          }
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
          shape: s.customShape || undefined,
          levels: s.levels || undefined,
          doorOpen: s.doorOpen || 0,
          doorOpenLeft: (s.doorOpenLeft !== undefined && s.doorOpenLeft !== null) ? s.doorOpenLeft : undefined,
          doorOpenRight: (s.doorOpenRight !== undefined && s.doorOpenRight !== null) ? s.doorOpenRight : undefined,
          customImageData: s.customImageData || undefined,
          onImageLoaded: () => {
            vault.syncLinkedMaterials();
            requestRender(4, false, false);
          },
          elevatable: s.elevatable,
          wallMount: s.wallMount,
          builder: customDef ? customDef.builder : undefined
        });
        item.catalogType = s.catalogType || null;
        item.locked = !!s.locked;
        if (s.lightEnabled === false && item.toggleLight) item.toggleLight(false);
      }
    });

    // Legacy saved layouts (pre-chair extraction) did not serialize id: 'chair' — place cleanly at desk offset
    const hasSavedChair = list.some((s) => s && s.id === 'chair');
    if (!hasSavedChair && chairItem && deskItem) {
      deskItem.group.updateMatrixWorld(true);
      const cWorld = new THREE.Vector3(CHAIR_DEFAULT_OFFSET.lx, 0, CHAIR_DEFAULT_OFFSET.lz).applyMatrix4(deskItem.group.matrixWorld);
      chairItem.group.visible = deskItem.group.visible;
      chairItem.group.position.set(cWorld.x, 0, cWorld.z);
      chairItem.group.rotation.y = (deskItem.group.rotation.y || 0) + CHAIR_DEFAULT_OFFSET.rotY;
      chairItem.setSwivel?.(0);
      chairItem.setSeatCompression?.(0);
    }

    syncCeilingLightUI();
    updateCeilingLightsIntensity();
    syncPaintStudioUI();
    if (typeof interactables !== 'undefined') interactables.syncDoorGoal(arch.doorOpen || 0);
    syncDoorAndClosetUI();
    vault.syncLinkedMaterials();
    syncAllLights();
    mirrorPortal.markMovablesDirty();
    arch.markFloorReflectorDirty();
    refreshSpatialAnalytics();
    requestRender(6, true, true);
    if (!silent) showToast('Diseño restaurado');
  }

  const undoStack = [];
  const redoStack = [];
  function pushUndoSnapshot() {
    undoStack.push(JSON.stringify(exportRoomState()));
    if (undoStack.length > 35) undoStack.shift();
    redoStack.length = 0;
  }
  function undoLastAction() {
    if (undoStack.length === 0) {
      showToast('Nada que deshacer');
      return;
    }
    redoStack.push(JSON.stringify(exportRoomState()));
    if (redoStack.length > 35) redoStack.shift();
    const snap = JSON.parse(undoStack.pop());
    restoreRoomState(snap, true);
    showToast('Deshecho');
  }
  function redoLastAction() {
    if (redoStack.length === 0) {
      showToast('Nada que rehacer');
      return;
    }
    undoStack.push(JSON.stringify(exportRoomState()));
    const snap = JSON.parse(redoStack.pop());
    restoreRoomState(snap, true);
    showToast('Rehecho');
  }

  function placeCoreDefaults(bedX = 169, bedZ = 96, guitarZ = 248) {
    movableItems.forEach((m) => {
      m.group.visible = true;
      m.locked = false;
    });
    bedItem.group.rotation.y = 0;
    const bPos = clampToRoomPolygon(bedX, bedZ, bedItem.w, bedItem.d, 0);
    bedItem.group.position.set(bPos.x, 0, bPos.z);

    deskItem.group.rotation.y = 0;
    deskItem.group.position.set(43.5, 0, 110.5);
    if (deskItem.setCustomImage) deskItem.setCustomImage(null);

    chairItem.group.position.set(43.5 + CHAIR_DEFAULT_OFFSET.lx, 0, 110.5 + CHAIR_DEFAULT_OFFSET.lz);
    chairItem.group.rotation.y = CHAIR_DEFAULT_OFFSET.rotY;
    chairItem.setSwivel?.(0);
    chairItem.setSeatCompression?.(0);

    pianoItem.group.rotation.y = Math.PI - FRONT_WALL_YAW;
    const pPos = clampToRoomPolygon(46.5, 329.5, pianoItem.w, pianoItem.d, pianoItem.group.rotation.y);
    pianoItem.group.position.set(pPos.x, 0, pPos.z);

    tvItem.group.rotation.y = Math.PI - FRONT_WALL_YAW;
    tvItem.group.position.set(46.5, 162, 347.7);
    if (tvItem.setCustomImage) tvItem.setCustomImage(null);

    guitarItem.group.rotation.y = 0;
    const gPos = clampToRoomPolygon(215, guitarZ, guitarItem.w, guitarItem.d, 0);
    guitarItem.group.position.set(gPos.x, 0, gPos.z);
  }

  function applyPreset(presetName, silent) {
    if (!silent) pushUndoSnapshot();
    removeAddedItems();
    selectItem(null);

    document.querySelectorAll('.preset-card').forEach((b) => {
      b.classList.toggle('btn-on', b.dataset.preset === presetName);
    });

    // Reset floor, closet & door to defaults cleanly for presets
    arch.setFloorStyle('porcelain');
    arch.setClosetStyle('travertine');
    arch.setClosetLed(false);
    arch.setDoorColor('#1b1d22');
    arch.setDoorOpen(0);
    if (typeof interactables !== 'undefined') interactables.syncDoorGoal(0);
    arch.setSurfaceFinish('ceiling', { style: 'solid', color: '#f2f4f7' });

    if (presetName === 'vacio') {
      movableItems.forEach((m) => { m.group.visible = false; });
      applyMood('natural', true);
      setWallColorUI('#ffffff');
      syncDoorAndClosetUI();
      vault.syncLinkedMaterials();
      syncAllLights();
      mirrorPortal.markMovablesDirty();
      arch.markFloorReflectorDirty();
      refreshSpatialAnalytics();
      requestRender(6, true, true);
      if (!silent) showToast('Cuarto vacío · Solo estructura');
      return;
    }

    if (presetName === 'actual') {
      placeCoreDefaults(169, 96, 248);
      applyMood('natural', true);
      setWallColorUI('#ffffff');
      deskItem.setFinish('#ffffff');
      if (deskItem.setDeskSetup) deskItem.setDeskSetup({ monitors: 'single', midi25: false, audioInterface: true, lightBar: false });
      bedItem.setBedsheetStyle('black_velvet');
      if (bedItem.setDuvetStyle) bedItem.setDuvetStyle('#14161b');
      if (bedItem.setPillowStyle) bedItem.setPillowStyle('black_stripes');
      bedItem.setBlanketStyle('none');
      if (bedItem.setSpidermanPillow) bedItem.setSpidermanPillow(true);
      if (!silent) showToast('Diseño Actual (tal cual fotos)');
    } else if (presetName === 'acogedor') {
      placeCoreDefaults(164, 100, 248);
      applyMood('calido', true);
      setWallColorUI('#f0e8dc');
      arch.setFloorStyle('spc_oak');
      deskItem.setFinish('#f4efe4');
      if (deskItem.setDeskSetup) deskItem.setDeskSetup({ monitors: 'single', midi25: false, audioInterface: true, lightBar: true });
      bedItem.setBedsheetStyle('warm_oat');
      if (bedItem.setDuvetStyle) bedItem.setDuvetStyle('#ebe4d8');
      if (bedItem.setPillowStyle) bedItem.setPillowStyle('#f8f5ef');
      bedItem.setBlanketStyle('#dfd4c3');
      if (bedItem.setSpidermanPillow) bedItem.setSpidermanPillow(false);

      spawnCatalogItem('wpc', { x: 164, y: 0, z: 1.8, w: 68, rotY: 0, color: '#b8895a' });
      spawnCatalogItem('aplique', { x: 114, y: 126, z: 5.8, rotY: 0, color: '#ffcf87' });
      spawnCatalogItem('aplique', { x: 214, y: 126, z: 5.8, rotY: 0, color: '#ffcf87' });
      spawnCatalogItem('moldura', { x: 228.7, y: 58, z: 98, w: 164, d: 2, h: 68, rotY: -Math.PI / 2, color: '#e6dfd3' });
      spawnCatalogItem('galeria', { x: 228.2, y: 136, z: 92, w: 112, d: 3, h: 46, rotY: -Math.PI / 2, artStyle: 'nordic_arch', color: '#8b5e3c' });
      spawnCatalogItem('repisa', { x: 11.3, y: 146, z: 98, rotY: Math.PI / 2, color: '#b8895a' });
      spawnCatalogItem('cuadro', { x: 1.8, y: 128, z: 168, rotY: Math.PI / 2, artStyle: 'botanical', color: '#8b5e3c' });
      spawnCatalogItem('alfombra', { x: 134, y: 0, z: 248, w: 140, d: 90, rotY: 0, rugStyle: 'cream' });
      spawnCatalogItem('mesa_aux', { x: 176, y: 0, z: 218, rotY: 0, color: '#c49a6c' });
      spawnCatalogItem('velador', { x: 176, y: 48, z: 218, rotY: 0, color: '#fbbf24' });
      spawnCatalogItem('sansevieria', { x: 214, y: 0, z: 211, rotY: 0, color: '#e6dfd3' });
      if (!silent) showToast('Nórdico Cálido cargado');
    } else if (presetName === 'japandi') {
      placeCoreDefaults(164, 100, 248);
      applyMood('natural', true);
      setWallColorUI('#ece4d6');
      arch.setSurfaceFinish('wall_back', { style: 'arch', color: '#ece4d6', accentColor: '#c9b39b', archHeightPct: 0.78 });
      arch.setClosetStyle('microcement');
      arch.setClosetLed(true, '#ffd28a');
      deskItem.setFinish('#f2ece1');
      if (deskItem.setDeskSetup) deskItem.setDeskSetup({ monitors: 'single', midi25: false, audioInterface: true, lightBar: true });
      bedItem.setBedsheetStyle('minimal_check');
      if (bedItem.setDuvetStyle) bedItem.setDuvetStyle('#dfd6c7');
      if (bedItem.setPillowStyle) bedItem.setPillowStyle('#f5f2ec');
      bedItem.setBlanketStyle('#6e7f6b');
      if (bedItem.setSpidermanPillow) bedItem.setSpidermanPillow(false);

      spawnCatalogItem('cabecero', { x: 164, y: 26, z: 2.8, rotY: 0, color: '#dfd4c3' });
      spawnCatalogItem('galeria', { x: 164, y: 130, z: 1.8, rotY: 0, artStyle: 'japanese', color: '#8b5e3c' });
      spawnCatalogItem('wpc', { x: 228.2, y: 0, z: 44, rotY: -Math.PI / 2, color: '#b8895a' });
      spawnCatalogItem('aplique', { x: 224.2, y: 124, z: 92, rotY: -Math.PI / 2, color: '#ffcf87' });
      spawnCatalogItem('repisa', { x: 219.7, y: 136, z: 152, w: 86, d: 20, h: 4, rotY: -Math.PI / 2, color: '#b8895a' });
      spawnCatalogItem('cuadro', { x: 1.8, y: 134, z: 114, rotY: Math.PI / 2, artStyle: 'japanese', color: '#6b4423' });
      spawnCatalogItem('alfombra', { x: 142, y: 0, z: 246, w: 136, d: 96, rotY: 0, rugStyle: 'jute' });
      spawnCatalogItem('banca', { x: 112, y: 0, z: 215, rotY: 0, color: '#eae3d5' });
      spawnCatalogItem('planta', { x: 136, y: 0, z: 258, rotY: 0, color: '#d6d3cd' });
      if (!silent) showToast('Japandi Zen cargado');
    } else if (presetName === 'estudio') {
      placeCoreDefaults(164, 100, 248);
      applyMood('natural', true);
      setWallColorUI('#d8dde3');
      arch.setSurfaceFinish('wall_left', { style: 'bicolor', color: '#d8dde3', accentColor: '#2d3748', splitHeightPct: 0.44 });
      deskItem.setFinish('#262930');
      if (deskItem.setDeskSetup) deskItem.setDeskSetup({ monitors: 'dual', midi25: true, audioInterface: true, lightBar: true });
      bedItem.setBedsheetStyle('nordic_slate');
      if (bedItem.setDuvetStyle) bedItem.setDuvetStyle('#3b4d63');
      if (bedItem.setPillowStyle) bedItem.setPillowStyle('#cbd5e1');
      bedItem.setBlanketStyle('#22252c');
      if (bedItem.setSpidermanPillow) bedItem.setSpidermanPillow(false);

      spawnCatalogItem('panel', { x: 132, y: 102, z: 2.8, rotY: 0, color: '#334155' });
      spawnCatalogItem('panel', { x: 196, y: 102, z: 2.8, rotY: 0, color: '#334155' });
      spawnCatalogItem('ledbar', { x: 164, y: 84, z: 1.5, rotY: 0, color: '#38bdf8' });
      spawnCatalogItem('panel', { x: 227.2, y: 106, z: 44, rotY: -Math.PI / 2, color: '#334155' });
      spawnCatalogItem('cuadro', { x: 228.2, y: 101, z: 108, rotY: -Math.PI / 2, artStyle: 'vinyl', color: '#1e2024' });
      spawnCatalogItem('panel', { x: 227.2, y: 106, z: 172, rotY: -Math.PI / 2, color: '#334155' });
      spawnCatalogItem('ledbar', { x: 228.4, y: 84, z: 108, rotY: -Math.PI / 2, color: '#38bdf8' });
      spawnCatalogItem('pegboard', { x: 1.8, y: 134, z: 114, rotY: Math.PI / 2, color: '#f1f5f9' });
      spawnCatalogItem('ledbar', { x: 1.5, y: 198, z: 114, w: 110, rotY: Math.PI / 2, color: '#38bdf8' });
      spawnCatalogItem('alfombra', { x: 132, y: 0, z: 248, w: 140, d: 96, rotY: 0, rugStyle: 'slate' });
      spawnCatalogItem('mesanoche', { x: 176, y: 0, z: 220, rotY: -Math.PI / 2, color: '#1e2024' });
      spawnCatalogItem('sansevieria', { x: 214, y: 0, z: 211, rotY: 0, color: '#334155' });
      if (!silent) showToast('Estudio Pro cargado');
    } else if (presetName === 'loft') {
      placeCoreDefaults(164, 100, 248);
      applyMood('calido', true);
      setWallColorUI('#d8c3b4');
      arch.setSurfaceFinish('wall_back', { style: 'limewash', color: '#c88c72' });
      arch.setFloorStyle('spc_walnut');
      deskItem.setFinish('#b8895a');
      if (deskItem.setDeskSetup) deskItem.setDeskSetup({ monitors: 'single', midi25: false, audioInterface: true, lightBar: true });
      bedItem.setBedsheetStyle('terracotta');
      if (bedItem.setDuvetStyle) bedItem.setDuvetStyle('#dfd4c3');
      if (bedItem.setPillowStyle) bedItem.setPillowStyle('#f4efe4');
      bedItem.setBlanketStyle('#22252c');
      if (bedItem.setSpidermanPillow) bedItem.setSpidermanPillow(false);

      spawnCatalogItem('cabecero', { x: 164, y: 24, z: 2.8, h: 90, rotY: 0, color: '#6b4423' });
      spawnCatalogItem('cuadro', { x: 164, y: 124, z: 1.8, rotY: 0, artStyle: 'bauhaus', color: '#1e2024' });
      spawnCatalogItem('aplique', { x: 116, y: 134, z: 5.8, rotY: 0, color: '#ffcf87' });
      spawnCatalogItem('aplique', { x: 212, y: 134, z: 5.8, rotY: 0, color: '#ffcf87' });
      spawnCatalogItem('moldura', { x: 228.7, y: 56, z: 98, w: 168, d: 2, h: 82, rotY: -Math.PI / 2, color: '#ebe4d8' });
      spawnCatalogItem('galeria', { x: 228.2, y: 146, z: 92, w: 112, rotY: -Math.PI / 2, artStyle: 'bauhaus', color: '#1e2024' });
      spawnCatalogItem('repisa', { x: 11.3, y: 148, z: 112, rotY: Math.PI / 2, color: '#6b4423' });
      spawnCatalogItem('alfombra', { x: 132, y: 0, z: 248, w: 140, d: 96, rotY: 0, rugStyle: 'terracotta' });
      spawnCatalogItem('puff', { x: 116, y: 0, z: 246, rotY: 0, color: '#dfd4c3' });
      spawnCatalogItem('mesa_aux', { x: 176, y: 0, z: 218, rotY: 0, color: '#6b4423' });
      spawnCatalogItem('velador', { x: 176, y: 48, z: 218, rotY: 0, color: '#fbbf24' });
      spawnCatalogItem('sansevieria', { x: 214, y: 0, z: 211, rotY: 0, color: '#c86d51' });
      if (!silent) showToast('Mid-Century Loft cargado');
    } else if (presetName === 'minimal') {
      placeCoreDefaults(164, 100, 248);
      applyMood('natural', true);
      setWallColorUI('#ffffff');
      arch.setFloorStyle('microcement');
      deskItem.setFinish('#ffffff');
      if (deskItem.setDeskSetup) deskItem.setDeskSetup({ monitors: 'single', midi25: false, audioInterface: true, lightBar: true });
      bedItem.setBedsheetStyle('botanical_cream');
      if (bedItem.setDuvetStyle) bedItem.setDuvetStyle('#f4f2ee');
      if (bedItem.setPillowStyle) bedItem.setPillowStyle('#ffffff');
      bedItem.setBlanketStyle('#dfd4c3');
      if (bedItem.setSpidermanPillow) bedItem.setSpidermanPillow(false);

      spawnCatalogItem('cabecero', { x: 164, y: 24, z: 2.8, h: 88, rotY: 0, color: '#ebe6dc' });
      spawnCatalogItem('cuadro', { x: 164, y: 122, z: 1.8, rotY: 0, artStyle: 'botanical', color: '#d4b48c' });
      spawnCatalogItem('moldura', { x: 228.7, y: 58, z: 98, w: 160, d: 2, h: 64, rotY: -Math.PI / 2, color: '#f2f1ec' });
      spawnCatalogItem('galeria', { x: 228.2, y: 134, z: 92, w: 112, rotY: -Math.PI / 2, artStyle: 'botanical', color: '#b8895a' });
      spawnCatalogItem('aplique', { x: 224.2, y: 144, z: 22, rotY: -Math.PI / 2, color: '#fffaf0' });
      spawnCatalogItem('aplique', { x: 224.2, y: 144, z: 182, rotY: -Math.PI / 2, color: '#fffaf0' });
      spawnCatalogItem('repisa', { x: 11.3, y: 148, z: 112, rotY: Math.PI / 2, color: '#f3efe4' });
      spawnCatalogItem('alfombra', { x: 134, y: 0, z: 248, w: 140, d: 96, rotY: 0, rugStyle: 'olive' });
      spawnCatalogItem('banca', { x: 112, y: 0, z: 215, rotY: 0, color: '#f3efe4' });
      spawnCatalogItem('planta', { x: 136, y: 0, z: 258, rotY: 0, color: '#f5f5f4' });
      if (!silent) showToast('Galería Minimal cargado');
    } else if (presetName === 'synth') {
      placeCoreDefaults(164, 100, 248);
      applyMood('rgb', true);
      setWallColorUI('#2b3749');
      arch.setClosetLed(true, '#c084fc');
      deskItem.setFinish('#1e2024');
      if (deskItem.setDeskSetup) deskItem.setDeskSetup({ monitors: 'ultrawide', midi25: true, audioInterface: true, lightBar: true });
      bedItem.setBedsheetStyle('black_velvet');
      if (bedItem.setDuvetStyle) bedItem.setDuvetStyle('#14161b');
      if (bedItem.setPillowStyle) bedItem.setPillowStyle('black_stripes');
      bedItem.setBlanketStyle('none');
      if (bedItem.setSpidermanPillow) bedItem.setSpidermanPillow(false);

      spawnCatalogItem('wpc', { x: 134, y: 0, z: 1.8, rotY: 0, color: '#463830' });
      spawnCatalogItem('wpc', { x: 194, y: 0, z: 1.8, rotY: 0, color: '#463830' });
      spawnCatalogItem('ledbar', { x: 164, y: 90, z: 4.5, rotY: 0, color: '#c084fc' });
      spawnCatalogItem('cuadro', { x: 164, y: 100, z: 4.9, rotY: 0, artStyle: 'music', color: '#1e2024' });
      spawnCatalogItem('panel', { x: 227.2, y: 106, z: 44, rotY: -Math.PI / 2, color: '#1e2024' });
      spawnCatalogItem('galeria', { x: 228.2, y: 114, z: 142, w: 116, rotY: -Math.PI / 2, artStyle: 'music', color: '#1e2024' });
      spawnCatalogItem('ledbar', { x: 228.4, y: 96, z: 142, w: 116, rotY: -Math.PI / 2, color: '#38bdf8' });
      spawnCatalogItem('pegboard', { x: 1.8, y: 134, z: 114, rotY: Math.PI / 2, color: '#1e2024' });
      spawnCatalogItem('ledbar', { x: 1.5, y: 198, z: 114, w: 110, rotY: Math.PI / 2, color: '#38bdf8' });
      spawnCatalogItem('alfombra', { x: 132, y: 0, z: 248, w: 140, d: 96, rotY: 0, rugStyle: 'check' });
      spawnCatalogItem('lampara', { x: 178, y: 0, z: 215, rotY: 0, color: '#c084fc' });
      spawnCatalogItem('sansevieria', { x: 214, y: 0, z: 211, rotY: 0, color: '#1e2024' });
      if (!silent) showToast('Noche Synth cargado');
    }

    selectItem(null);
    syncDoorAndClosetUI();
    syncPaintStudioUI();
    vault.syncLinkedMaterials();
    syncAllLights();
    mirrorPortal.markMovablesDirty();
    arch.markFloorReflectorDirty();
    refreshSpatialAnalytics();
    requestRender(6, true, true);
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

  const tagClearX = document.createElement('div');
  tagClearX.className = 'dim-tag clearance hidden';
  const tagClearZ = document.createElement('div');
  tagClearZ.className = 'dim-tag clearance hidden';
  labelsLayer.append(tagClearX, tagClearZ);

  const SHEET_SWATCHES = [
    { key: 'black_velvet',    bg: 'radial-gradient(circle at 35% 35%, #2c3240, #0c0d11 75%)', label: 'Negro Terciopelo' },
    { key: 'floral',          bg: 'conic-gradient(#a9cc1d, #94329c, #1e50b5, #f3f6ef)', label: 'Floral' },
    { key: 'botanical_cream', bg: 'linear-gradient(135deg,#f3efe6 52%,#7f957a 100%)', label: 'Botánico' },
    { key: 'nordic_slate',    bg: 'linear-gradient(135deg,#4f5d6b 52%,#9fb1c1 100%)', label: 'Nórdico' },
    { key: 'warm_oat',        bg: 'linear-gradient(135deg,#e6dccb 52%,#cbbba4 100%)', label: 'Avena' },
    { key: 'linen_white',     bg: '#f2f1ec', label: 'Blanco' },
    { key: 'sage',            bg: '#8ca189', label: 'Salvia' },
    { key: 'olive',           bg: '#5c6b57', label: 'Oliva' },
    { key: 'charcoal',        bg: '#2d323c', label: 'Carbón' },
    { key: 'sand',            bg: '#dfd4c3', label: 'Arena' },
    { key: 'terracotta',      bg: '#b96d54', label: 'Terracota' },
    { key: 'ochre',           bg: '#c79a52', label: 'Ocre' },
    { key: 'stripes',         bg: 'repeating-linear-gradient(90deg,#f4f2ec 0 4px,#64748b 4px 6px)', label: 'Rayas' },
    { key: 'gingham',         bg: 'repeating-conic-gradient(#f4f2ed 0 90deg, #9aa899 90deg 180deg)', label: 'Cuadros' },
    { key: 'minimal_check',   bg: 'repeating-linear-gradient(0deg,#ede8de 0 6px,#b8a996 6px 7px)', label: 'Grilla' }
  ];
  const DUVET_SWATCHES = [
    { key: '#14161b', label: 'Terciopelo Negro' },
    { key: '#e8e2d8', label: 'Lino Crema' },
    { key: '#f4f2ee', label: 'Blanco Nube' },
    { key: '#8ca189', label: 'Salvia' },
    { key: '#b96d54', label: 'Terracota' },
    { key: '#3b4d63', label: 'Pizarra' },
    { key: '#2d323c', label: 'Carbón' },
    { key: 'none',    label: 'Sin' }
  ];
  const PILLOW_SWATCHES = [
    { key: 'black_stripes', bg: 'repeating-linear-gradient(90deg,#14161c 0 3px,#2a303d 3px 6px)', label: 'Negro Rayas' },
    { key: '#f5f2ec', label: 'Crema' },
    { key: '#ffffff', label: 'Blanco' },
    { key: '#dfd4c3', label: 'Arena' },
    { key: '#9aa899', label: 'Salvia' },
    { key: '#475569', label: 'Pizarra' },
    { key: '#2b2f38', label: 'Carbón' }
  ];
  const BLANKET_SWATCHES = [
    { key: 'none',    label: 'Sin' },
    { key: '#3b4d63', label: 'Azul' },
    { key: '#dfd4c3', label: 'Crema' },
    { key: '#b96d54', label: 'Terracota' },
    { key: '#6e7f6b', label: 'Oliva' },
    { key: '#22252c', label: 'Carbón' }
  ];
  const FINISH_SWATCHES = ['#f3efe4', '#b8895a', '#6b4423', '#f8fafc', '#8ca189', '#1e2024'];
  const LIGHT_SWATCHES  = ['#ffcf87', '#fffaf0', '#fb923c', '#38bdf8', '#c084fc'];
  const WALL_PALETTE    = ['#ffffff', '#f0e8dc', '#ece4d6', '#d8c3b4', '#c87d5e', '#d8dde3', '#c8d4c5', '#5c6b57', '#474d59', '#2b3749'];
  const ART_SWATCHES = [
    { key: 'bauhaus',     bg: 'linear-gradient(135deg,#1e293b 45%,#c86d51 45%,#d9a441)' },
    { key: 'botanical',   bg: 'linear-gradient(135deg,#eef1ec 40%,#3b5d47 100%)' },
    { key: 'nordic_arch', bg: 'linear-gradient(180deg,#f1ece2 42%,#c87d5e 42%,#8ca189)' },
    { key: 'japanese',    bg: 'radial-gradient(circle at 50% 38%,#b9583f 28%,#f4efe4 30%,#272a2e 78%)' },
    { key: 'vinyl',       bg: 'radial-gradient(circle,#f8fafc 15%,#0f172a 16%,#e11d48 75%)' },
    { key: 'music',       bg: 'linear-gradient(90deg,#12151e,#38bdf8,#818cf8,#f472b6,#fbbf24)' },
    { key: 'horizon',     bg: 'linear-gradient(180deg,#dfd6c8 45%,#8b5e3c 100%)' }
  ];
  const RUG_SWATCHES = [
    { key: 'cream',      bg: '#ebe6dc' },
    { key: 'geo',        bg: 'repeating-linear-gradient(45deg,#e7e3da 0 4px,#94a3b8 4px 6px)' },
    { key: 'jute',       bg: '#c6ad86' },
    { key: 'slate',      bg: '#475569' },
    { key: 'terracotta', bg: '#b86a4f' },
    { key: 'check',      bg: 'repeating-conic-gradient(#ece6db 0 90deg,#584f46 90deg 180deg)' },
    { key: 'olive',      bg: '#6b7c64' }
  ];

  // Photo upload bridge for art frames, TV & PC monitor
  let photoUploadTargetItem = null;
  const photoInput = document.getElementById('input-custom-photo');
  photoInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !photoUploadTargetItem || !photoUploadTargetItem.setCustomImage) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') return;
      pushUndoSnapshot();
      const target = photoUploadTargetItem;
      target.setCustomImage(dataUrl, () => {
        vault.syncLinkedMaterials();
        arch.markFloorReflectorDirty();
        renderSelectionSwatches(selectedItem);
        requestRender(6, false, false);
        showToast(`Imagen aplicada a ${target.name}`);
      });
    };
    reader.readAsDataURL(file);
  });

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
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(5, false, false);
        };
        r1.appendChild(b);
      });
      const colPick = document.createElement('input');
      colPick.type = 'color';
      colPick.value = item.bedState.sheetHex || '#12141a';
      colPick.title = 'Color libre';
      colPick.style.cssText = 'width:20px;height:20px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:transparent;padding:0;cursor:pointer;flex-shrink:0';
      colPick.oninput = (e) => {
        item.setBedsheetStyle('solid', e.target.value);
        vault.syncLinkedMaterials();
        arch.markFloorReflectorDirty();
        requestRender(4, false, false);
      };
      r1.appendChild(colPick);

      const rDuvet = document.createElement('div');
      rDuvet.className = 'swatch-strip';
      rDuvet.innerHTML = '<span class="strip-tag">Cubrelecho</span>';
      DUVET_SWATCHES.forEach((sw) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.bedState.duvetColor === sw.key ? ' active' : '');
        b.style.background = sw.key === 'none' ? 'rgba(255,255,255,0.08)' : sw.key;
        if (sw.key === 'none') {
          b.textContent = '∅';
          b.style.fontSize = '11px';
          b.style.color = '#cbd5e1';
        }
        b.title = sw.label;
        b.onclick = () => {
          pushUndoSnapshot();
          item.setDuvetStyle(sw.key);
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(5, true, false);
        };
        rDuvet.appendChild(b);
      });
      const duvetPick = document.createElement('input');
      duvetPick.type = 'color';
      duvetPick.value = (item.bedState.duvetColor && item.bedState.duvetColor !== 'none') ? item.bedState.duvetColor : '#14161b';
      duvetPick.title = 'Color cubrelecho';
      duvetPick.style.cssText = 'width:20px;height:20px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:transparent;padding:0;cursor:pointer;flex-shrink:0';
      duvetPick.oninput = (e) => {
        item.setDuvetStyle(e.target.value);
        vault.syncLinkedMaterials();
        arch.markFloorReflectorDirty();
        requestRender(4, false, false);
      };
      rDuvet.appendChild(duvetPick);

      const rPillow = document.createElement('div');
      rPillow.className = 'swatch-strip';
      rPillow.innerHTML = '<span class="strip-tag">Almohadas</span>';
      PILLOW_SWATCHES.forEach((sw) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.bedState.pillowColor === sw.key ? ' active' : '');
        b.style.background = sw.bg || sw.key;
        b.title = sw.label;
        b.onclick = () => {
          pushUndoSnapshot();
          item.setPillowStyle(sw.key);
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(5, false, false);
        };
        rPillow.appendChild(b);
      });
      const pilPick = document.createElement('input');
      pilPick.type = 'color';
      pilPick.value = (item.bedState.pillowColor && item.bedState.pillowColor.startsWith('#')) ? item.bedState.pillowColor : '#181b22';
      pilPick.title = 'Color almohadas';
      pilPick.style.cssText = 'width:20px;height:20px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:transparent;padding:0;cursor:pointer;flex-shrink:0';
      pilPick.oninput = (e) => {
        item.setPillowStyle(e.target.value);
        vault.syncLinkedMaterials();
        arch.markFloorReflectorDirty();
        requestRender(4, false, false);
      };
      rPillow.appendChild(pilPick);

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
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(5, true, false);
        };
        r2.appendChild(b);
      });

      if (item.setSpidermanPillow) {
        const spideyBtn = document.createElement('button');
        spideyBtn.className = 'mini-btn' + (item.bedState.spidermanPillow ? ' btn-on' : '');
        spideyBtn.textContent = 'Spider-Man';
        spideyBtn.title = 'Mostrar u ocultar almohadita de Spider-Man';
        spideyBtn.onclick = () => {
          pushUndoSnapshot();
          item.setSpidermanPillow(!item.bedState.spidermanPillow);
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(5, true, false);
        };
        r2.appendChild(spideyBtn);
      }

      box.append(r1, rDuvet, rPillow, r2);
    }

    if (item.id === 'desk' && item.setDeskSetup && item.deskSetup) {
      hasAny = true;
      const rMon = document.createElement('div');
      rMon.className = 'swatch-strip';
      rMon.innerHTML = '<span class="strip-tag">Setup PC</span>';
      [
        { key: 'single', label: '1 Monitor' },
        { key: 'dual', label: '2 Monitores' },
        { key: 'ultrawide', label: 'Ultrawide 34"' }
      ].forEach((opt) => {
        const btn = document.createElement('button');
        btn.className = 'mini-btn' + (item.deskSetup.monitors === opt.key ? ' btn-on' : '');
        btn.textContent = opt.label;
        btn.onclick = () => {
          pushUndoSnapshot();
          item.setDeskSetup({ monitors: opt.key });
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(6, true, false);
        };
        rMon.appendChild(btn);
      });

      const rGear = document.createElement('div');
      rGear.className = 'swatch-strip';
      rGear.innerHTML = '<span class="strip-tag">Equipo</span>';
      [
        { key: 'midi25', label: 'MIDI 25t' },
        { key: 'audioInterface', label: 'Interfaz Audio' },
        { key: 'lightBar', label: 'Light Bar' }
      ].forEach((opt) => {
        const btn = document.createElement('button');
        btn.className = 'mini-btn' + (item.deskSetup[opt.key] ? ' btn-on' : '');
        btn.textContent = opt.label;
        btn.onclick = () => {
          pushUndoSnapshot();
          item.setDeskSetup({ [opt.key]: !item.deskSetup[opt.key] });
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(6, true, false);
        };
        rGear.appendChild(btn);
      });
      box.append(rMon, rGear);
    }

    if (item.isClosetDoor && item.setDoorOpen) {
      hasAny = true;
      const leftVal = item.doorOpenLeft !== undefined ? item.doorOpenLeft : (item.doorOpen || 0);
      const rightVal = item.doorOpenRight || 0;
      const anyOpen = Math.max(leftVal, rightVal) > 0.2;

      const rDoor = document.createElement('div');
      rDoor.className = 'swatch-strip';
      rDoor.innerHTML = `<span class="strip-tag">Puerta Izq</span>`;
      const qBtn = document.createElement('button');
      qBtn.className = 'mini-btn' + (anyOpen ? ' btn-on' : '');
      qBtn.textContent = anyOpen ? 'Cerrar' : 'Abrir';
      const rngL = document.createElement('input');
      rngL.type = 'range';
      rngL.min = '0';
      rngL.max = '100';
      rngL.value = String(Math.round(leftVal * 100));
      rngL.style.flex = '1';
      const lblL = document.createElement('span');
      lblL.style.cssText = 'font-size:10px;color:#7dd3fc;min-width:34px;text-align:right';
      lblL.textContent = `${rngL.value}%`;

      const rDoorR = document.createElement('div');
      rDoorR.className = 'swatch-strip';
      rDoorR.innerHTML = `<span class="strip-tag">Puerta Der</span>`;
      const rngR = document.createElement('input');
      rngR.type = 'range';
      rngR.min = '0';
      rngR.max = '100';
      rngR.value = String(Math.round(rightVal * 100));
      rngR.style.flex = '1';
      const lblR = document.createElement('span');
      lblR.style.cssText = 'font-size:10px;color:#7dd3fc;min-width:34px;text-align:right';
      lblR.textContent = `${rngR.value}%`;

      const syncQuickBtn = () => {
        const openNow = Math.max(item.doorOpenLeft || 0, item.doorOpenRight || 0) > 0.2;
        qBtn.textContent = openNow ? 'Cerrar' : 'Abrir';
        qBtn.classList.toggle('btn-on', openNow);
      };

      qBtn.onclick = () => {
        pushUndoSnapshot();
        const openNow = Math.max(item.doorOpenLeft || 0, item.doorOpenRight || 0) > 0.2;
        if (openNow) {
          item.setDoorOpen({ left: 0, right: 0 });
        } else {
          item.setDoorLeftOpen ? item.setDoorLeftOpen(1) : item.setDoorOpen(1);
        }
        syncDoorAndClosetUI();
        arch.markFloorReflectorDirty();
        renderSelectionSwatches(item);
        requestRender(5, true, false);
      };
      rngL.oninput = () => {
        const t = parseFloat(rngL.value) / 100;
        item.setDoorLeftOpen ? item.setDoorLeftOpen(t) : item.setDoorOpen(t);
        lblL.textContent = `${rngL.value}%`;
        syncQuickBtn();
        syncDoorAndClosetUI();
        arch.markFloorReflectorDirty();
        requestRender(5, true, false);
      };
      rngR.oninput = () => {
        const t = parseFloat(rngR.value) / 100;
        if (item.setDoorRightOpen) item.setDoorRightOpen(t);
        lblR.textContent = `${rngR.value}%`;
        syncQuickBtn();
        syncDoorAndClosetUI();
        arch.markFloorReflectorDirty();
        requestRender(5, true, false);
      };

      rDoor.append(qBtn, rngL, lblL);
      rDoorR.append(rngR, lblR);
      box.append(rDoor, rDoorR);
    }

    if (item.isArt && item.setArtStyle) {
      hasAny = true;
      const rArt = document.createElement('div');
      rArt.className = 'swatch-strip';
      rArt.innerHTML = '<span class="strip-tag">Arte</span>';
      ART_SWATCHES.forEach((sw) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (!item.customImageData && item.artStyle === sw.key ? ' active' : '');
        b.style.background = sw.bg;
        b.onclick = () => {
          pushUndoSnapshot();
          item.setArtStyle(sw.key);
          vault.syncLinkedMaterials();
          renderSelectionSwatches(item);
          requestRender(4);
        };
        rArt.appendChild(b);
      });
      box.appendChild(rArt);
    }

    if (item.setCustomImage) {
      hasAny = true;
      const rImg = document.createElement('div');
      rImg.className = 'swatch-strip';
      rImg.innerHTML = '<span class="strip-tag">Imagen</span>';
      const upBtn = document.createElement('button');
      upBtn.className = 'mini-btn btn-on';
      upBtn.textContent = item.customImageData ? 'Cambiar foto / póster' : 'Subir mi foto / póster';
      upBtn.onclick = () => {
        photoUploadTargetItem = item;
        photoInput.click();
      };
      rImg.appendChild(upBtn);
      if (item.customImageData) {
        const clrBtn = document.createElement('button');
        clrBtn.className = 'mini-btn';
        clrBtn.textContent = 'Quitar';
        clrBtn.onclick = () => {
          pushUndoSnapshot();
          item.setCustomImage(null);
          vault.syncLinkedMaterials();
          renderSelectionSwatches(item);
          requestRender(4);
        };
        rImg.appendChild(clrBtn);
      }
      box.appendChild(rImg);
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
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(5, false, false);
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
        vault.syncLinkedMaterials();
        syncAllLights();
        arch.markFloorReflectorDirty();
        renderSelectionSwatches(item);
        requestRender(6, true, true);
      };
      rLight.appendChild(pwr);
      LIGHT_SWATCHES.forEach((hex) => {
        const b = document.createElement('button');
        b.className = 'swatch' + (item.finishColor === hex ? ' active' : '');
        b.style.background = hex;
        b.onclick = () => {
          item.setFinish(hex);
          vault.syncLinkedMaterials();
          syncAllLights();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(5, false, true);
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
          vault.syncLinkedMaterials();
          arch.markFloorReflectorDirty();
          renderSelectionSwatches(item);
          requestRender(5, false, false);
        };
        rFin.appendChild(b);
      });
      const colPick = document.createElement('input');
      colPick.type = 'color';
      colPick.value = item.finishColor || '#d4b48c';
      colPick.style.cssText = 'width:20px;height:20px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:transparent;padding:0;cursor:pointer;flex-shrink:0';
      colPick.oninput = (e) => {
        item.setFinish(e.target.value);
        vault.syncLinkedMaterials();
        arch.markFloorReflectorDirty();
        requestRender(4, false, false);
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
    document.getElementById('sel-title').textContent = selectedItem.name + (selectedItem.locked ? ' 🔒' : '');
    document.getElementById('sel-size-badge').textContent = `${Math.round(selectedItem.w)}×${Math.round(selectedItem.d)}×${Math.round(selectedItem.h)} cm`;

    const lockBtn = document.getElementById('btn-lock');
    lockBtn.textContent = selectedItem.locked ? '🔒' : '🔓';
    lockBtn.classList.toggle('btn-warn', !!selectedItem.locked);

    const deg = Math.round(THREE.MathUtils.radToDeg(selectedItem.group.rotation.y));
    document.getElementById('rng-rot').value = ((deg + 180) % 360) - 180;

    const rowElev = document.getElementById('row-elev');
    if (selectedItem.elevatable || selectedItem.group.position.y > 0) {
      rowElev.classList.remove('hidden');
      const yCm = Math.round(selectedItem.group.position.y);
      document.getElementById('val-elev').textContent = `${yCm} cm`;
      document.getElementById('rng-elev').value = yCm;
      document.getElementById('btn-auto-stack').classList.toggle('hidden', !!selectedItem.wallMount);
      document.getElementById('btn-auto-stack').classList.toggle('btn-on', autoStackEnabled);
    } else {
      rowElev.classList.add('hidden');
    }

    document.getElementById('edit-w').value = Math.round(selectedItem.w);
    document.getElementById('edit-d').value = Math.round(selectedItem.d);
    document.getElementById('edit-h').value = Math.round(selectedItem.h);

    renderSelectionSwatches(selectedItem);
    selBoxHelper.setFromObject(selectedItem.group);
    selBoxHelper.material.color.set(selectedItem.locked ? 0xf59e0b : 0x38bdf8);
    selBoxHelper.visible = true;
  }

  function selectItem(item) {
    selectedItem = item;
    if (item) {
      ['modal-add', 'modal-layouts', 'modal-paint', 'modal-planner'].forEach((id) => document.getElementById(id).classList.add('hidden'));
      ['dock-add', 'dock-layouts', 'dock-paint', 'dock-obra'].forEach((id) => document.getElementById(id).classList.remove('btn-on'));
      document.getElementById('dock-move').classList.add('btn-on');
      currentDockMode = 'move';
    } else {
      document.getElementById('box-edit-dims').classList.add('hidden');
    }
    updateSelectedHUD();
    requestRender(3);
  }

  function deleteSelectedItem() {
    if (!selectedItem) return;
    if (selectedItem.locked) {
      showToast('Objeto bloqueado · Desbloquéalo (L) para eliminar');
      return;
    }
    pushUndoSnapshot();
    const name = selectedItem.name;
    if (selectedItem.isCore) {
      selectedItem.group.visible = false;
      syncAllLights();
      arch.markFloorReflectorDirty();
      selectItem(null);
      refreshSpatialAnalytics();
      requestRender(6, true, false);
      showToast(`${name} ocultado (Restaurar en Diseños → Actual)`);
      return;
    }
    const idx = movableItems.indexOf(selectedItem);
    if (idx !== -1) movableItems.splice(idx, 1);
    scene.remove(selectedItem.group);
    disposeHierarchyRecursive(selectedItem.group);
    mirrorPortal.markMovablesDirty();
    syncAllLights();
    arch.markFloorReflectorDirty();
    selectItem(null);
    refreshSpatialAnalytics();
    requestRender(6, true, false);
    showToast(`${name} eliminado`);
  }

  // ===========================================================================
  // SURFACE STACKING (AUTO-APOYO) & POLYGON CLAMPING (Fase 5)
  // ===========================================================================
  const _supportBox = new THREE.Box3();
  function computeAutoStackY(item, x, z) {
    if (!autoStackEnabled || !item || !item.elevatable || item.wallMount) {
      return item ? item.group.position.y : 0;
    }

    // 1) Inside built-in cement closet -> snap to nearest closet shelf!
    if (x >= CLOSET_BOUNDS.minX && x <= CLOSET_BOUNDS.maxX && z >= CLOSET_BOUNDS.minZ && z <= CLOSET_BOUNDS.maxZ) {
      const curY = item.group.position.y;
      let bestY = CLOSET_SHELVES_Y[0];
      let bestDist = Infinity;
      for (const sy of CLOSET_SHELVES_Y) {
        if (sy + item.h <= H - 1) {
          const d = Math.abs(sy - curY);
          if (d < bestDist) {
            bestDist = d;
            bestY = sy;
          }
        }
      }
      return bestY;
    }

    // 2) Over any surface-support furniture (desk, nightstand, side table, bench, dresser, shelf)
    let bestTop = 0;
    for (let i = 0; i < movableItems.length; i++) {
      const other = movableItems[i];
      if (!other || other === item || !other.group.visible || !other.isSurfaceSupport) continue;
      _supportBox.setFromObject(other.group);
      if (x >= _supportBox.min.x + 2 && x <= _supportBox.max.x - 2 && z >= _supportBox.min.z + 2 && z <= _supportBox.max.z - 2) {
        const topY = getItemTopSurfaceY(other);
        if (topY > bestTop && topY + item.h <= H) {
          bestTop = topY;
        }
      }
    }
    return bestTop;
  }

  function moveItemTo(item, nx, nz) {
    if (item.wallMount) {
      const snapped = snapToNearestWall(nx, nz, item.w, item.d, {
        onlyClosetMouth: !!item.closetOnlySnap,
        allowClosetMouth: !!item.closetOnlySnap || item.catalogType === 'cortina'
      });
      item.group.position.x = snapped.x;
      item.group.position.z = snapped.z;
      item.group.rotation.y = snapped.rotY;
    } else {
      // Allow compact elevatable objects to enter the closet shelves!
      const canEnterCloset = item.elevatable && Math.max(item.w, item.d) <= 50 && nx < 4 && nz >= 197.5 && nz <= 350.5;
      const clamped = clampToRoomPolygon(
        nx,
        nz,
        item.w,
        item.d,
        item.group.rotation.y,
        item.samplePts,
        canEnterCloset ? FULL_FLOOR_PTS : undefined
      );
      item.group.position.x = clamped.x;
      item.group.position.z = clamped.z;
      if (autoStackEnabled && item.elevatable) {
        item.group.position.y = computeAutoStackY(item, clamped.x, clamped.z);
      }
    }
  }

  // Keyboard shortcuts: Delete, Undo, Redo, Lock (L), Rotate (R), Arrow nudge (1cm / 5cm)
  window.addEventListener('keydown', (e) => {
    const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (inInput) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redoLastAction();
      else undoLastAction();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redoLastAction();
      return;
    }

    if (fpCtrl.isActive()) return;

    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItem) {
      e.preventDefault();
      deleteSelectedItem();
      return;
    }
    if (selectedItem && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      toggleLockSelected();
      return;
    }
    if (selectedItem && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      rotateSelected(Math.PI / 4);
      return;
    }
    if (selectedItem && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      if (selectedItem.locked) {
        showToast('Objeto bloqueado · Pulsa L para desbloquear');
        return;
      }
      pushUndoSnapshot();
      const step = e.shiftKey ? 5 : 1;
      let dx = 0, dz = 0;
      if (e.key === 'ArrowUp') dz = -step;
      if (e.key === 'ArrowDown') dz = step;
      if (e.key === 'ArrowLeft') dx = -step;
      if (e.key === 'ArrowRight') dx = step;
      moveItemTo(selectedItem, selectedItem.group.position.x + dx, selectedItem.group.position.z + dz);
      updateSelectedHUD();
      syncAllLights();
      arch.markFloorReflectorDirty();
      refreshSpatialAnalytics();
      requestRender(5, true, false);
    }
  });

  // Laser Tape Measure
  let laserActive = false;
  let laserPts = [];
  const dotA = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 16), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
  const dotB = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 16), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
  dotA.visible = dotB.visible = false;
  [dotA, dotB].forEach((d) => {
    d.userData.noFidelitySwap = true;
    d.userData.skipMirror = true;
    d.userData.skipReflectorLayer = true;
  });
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
    { a: [226, 4, 0],     b: [226, 4, 351.0],   txt: '351 cm pared der' },
    { a: [0, 4, 349],     b: [93.0, 4, 349.2],  txt: '93 cm (146 c/clóset)' },
    { a: [93.0, 4, 305.2],b: [127.0, 4, 303.3], txt: 'Col / Espejo 34 cm' },
    { a: [127.0, 4, 349], b: [230.0, 4, 349.2], txt: 'Puerta 80×205 cm' },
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
  // 8. CAMERA CONTROLLER, FIRST-PERSON MODE & POINTER INTERACTION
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

  const fpHudEl = document.getElementById('fp-hud');
  const fpReticleEl = document.getElementById('fp-reticle');
  const fpExitBtn = document.getElementById('btn-fp-exit');
  const fpTouchLayerEl = document.getElementById('fp-touch-layer');
  const fpPianoTouchEl = document.getElementById('fp-piano-touch');

  const interactiveAudio = createInteractiveAudio();
  let chairShadowTick = 0;
  let doorShadowTick = 0;

  const interactables = createInteractablesSystem({
    camera,
    arch,
    movableItems,
    audio: interactiveAudio,
    ceilingLightState,
    onCeilingLightsChanged: () => {
      syncCeilingLightUI();
      updateCeilingLightsIntensity();
      arch.markFloorReflectorDirty();
      requestRender(4, true, !fpCtrl.isActive());
    },
    onDoorChanged: (t) => {
      doorShadowTick++;
      syncDoorAndClosetUI();
      const settled = t <= 0.005 || t >= 0.995;
      if (settled || (doorShadowTick % 4) === 0) {
        arch.markFloorReflectorDirty();
      }
      requestRender(2, settled || (doorShadowTick % 5) === 0, false);
    },
    onClosetChanged: () => {
      doorShadowTick++;
      syncDoorAndClosetUI();
      requestRender(2, (doorShadowTick % 5) === 0, false);
    },
    onLightsPoolChanged: () => {
      syncAllLights();
      vault.syncLinkedMaterials();
      arch.markFloorReflectorDirty();
      requestRender(4, false, !fpCtrl.isActive());
    },
    onMirrorTap: () => {
      mirrorPortal.triggerAvatarQuirk();
      requestRender(8);
    },
    onVisualChange: (dirtyShadow = false) => {
      vault.syncLinkedMaterials();
      requestRender(3, dirtyShadow, false);
    }
  });

  let mobileControls = null;

  const fpCtrl = createFirstPersonController({
    camera,
    domElement: renderer.domElement,
    arch,
    movableItems,
    interactables,
    audio: interactiveAudio,
    onUpdate: () => {
      requestRender(3);
    },
    onPromptChange: (info) => {
      if (fpReticleEl) {
        fpReticleEl.classList.toggle('hidden-dot', info.posture === 'PLAYING_PIANO');
      }
    },
    onPostureChange: (nextPosture) => {
      const touch = isTouchDevice();
      if (mobileControls) {
        mobileControls.setPianoVisible(touch && nextPosture === 'PLAYING_PIANO', {
          octave: interactables.getPianoOctave(),
          voiceLabel: interactiveAudio.getVoice().label
        });
      }
      if (fpReticleEl) {
        fpReticleEl.classList.toggle('hidden-dot', nextPosture === 'PLAYING_PIANO');
      }
      requestRender(5);
    },
    onPointerLockChange: () => {},
    onChairMoved: () => {
      chairShadowTick++;
      arch.markFloorReflectorDirty();
      requestRender(4, (chairShadowTick % 4) === 0, false);
    },
    onExit: () => {
      document.body.classList.remove('fp-active', 'fp-touch');
      fpHudEl.classList.add('hidden');
      if (mobileControls) mobileControls.setEnabled(false);
      interactiveAudio.silenceHouseAmbience();
      fpPlayerBody.update({ visible: false });
      mirrorPortal.updatePlayerAvatar({ visible: false });
      arch.setHallwayVisible(false);
      arch.setBedroomUnderDoorLeak(0);
      if (scene.fog) scene.fog.density = 0.0;
      updateCeilingLightsIntensity();
      arch.cutawayMode = 'auto';
      camera.near = 8;
      camera.updateProjectionMatrix();
      arch.updateSmartCutaway(true);
      syncClosetDoorAutoHide();
      syncDoorAndClosetUI();
      syncCeilingLightUI();
      refreshSpatialAnalytics();
      document.querySelectorAll('.cam-btn').forEach((b) => b.classList.toggle('btn-on', b.dataset.cam === 'orbit'));
      camCtrl.goalTarget = new THREE.Vector3(102, 88, 175);
      camCtrl.goalSpherical = new THREE.Spherical(395, 1.02, 0.68);
      requestRender(6, true, false);
    }
  });

  mobileControls = createMobileTouchControls({
    touchLayerEl: fpTouchLayerEl,
    pianoDockEl: fpPianoTouchEl,
    onStickChange: (vx, vz) => fpCtrl.setVirtualStick(vx, vz),
    onLookDelta: (dx, dy) => fpCtrl.applyTouchLook(dx, dy),
    onTapWorld: (cx, cy) => fpCtrl.interactAtScreenPoint(cx, cy),
    onPianoNote: (midi, down) => interactables.playPianoNote(midi, down, 0.88),
    onPianoOctaveStep: (delta) => interactables.setPianoOctave(interactables.getPianoOctave() + delta),
    onPianoVoiceCycle: () => {
      const nextIdx = (interactiveAudio.getVoice() ? ['piano', 'rhodes', 'synth', 'organ'].indexOf(interactiveAudio.getVoice().id) + 1 : 0) % 4;
      return interactables.setPianoVoice(nextIdx);
    },
    onPianoSustainToggle: (on) => interactables.setPianoSustain(on),
    onPianoExit: () => fpCtrl.exitPianoMode()
  });

  function enterPlayMode({ spawnInRocker = true, spawnOutside = true, requestLock } = {}) {
    selectItem(null);
    setDockMode('move');
    document.getElementById('pop-light').classList.add('hidden');
    document.getElementById('pop-xray').classList.add('hidden');
    camCtrl.goalTarget = null;
    camCtrl.goalSpherical = null;

    const touch = isTouchDevice();
    document.body.classList.add('fp-active');
    document.body.classList.toggle('fp-touch', touch);
    fpHudEl.classList.remove('hidden');

    arch.cutawayMode = 'cerrado';
    arch.setHallwayVisible(true);
    if (scene.fog) {
      scene.fog.color.set(currentMood === 'noche' ? '#06070a' : '#181511');
      scene.fog.density = 0.00024;
    }
    updateCeilingLightsIntensity();
    arch.updateSmartCutaway(true);
    syncClosetDoorAutoHide();
    interactables.syncDoorGoal(arch.doorOpen || 0);
    interactables.syncSwitchFromCeilingState();

    // One-time shader pre-compile for all house rooms so walking into Laundry/Bath/Patio never hitches!
    if (!enterPlayMode._compiled) {
      enterPlayMode._compiled = true;
      try { renderer.compile(scene, camera); } catch (_) {}
    }

    camera.near = 2.5;
    camera.updateProjectionMatrix();

    fpCtrl.enter({
      spawnInRocker,
      spawnOutside,
      requestLock: requestLock !== undefined ? requestLock : !touch
    });
    mobileControls.setEnabled(touch);
    if (n8aoPass && renderQuality === 'photo') n8aoPass.firstFrame();
    requestRender(4, true, false);
  }

  fpExitBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (fpCtrl.getState().posture === 'PLAYING_PIANO') {
      fpCtrl.exitPianoMode();
    } else {
      fpCtrl.exit();
    }
  });

  if (window.ResizeObserver) {
    new ResizeObserver(syncViewport).observe(container);
  }
  window.addEventListener('resize', syncViewport);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', syncViewport);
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
    if (fpCtrl.isActive()) return;
    document.getElementById('pop-light').classList.add('hidden');
    document.getElementById('pop-xray').classList.add('hidden');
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

    if (pinNoteActive) {
      const hits = raycaster.intersectObjects(scene.children, true);
      const hit = hits.find((h) => h.object.visible && h.object.type === 'Mesh' && !h.object.userData?.noFidelitySwap && (!h.object.material || h.object.material.opacity === undefined || h.object.material.opacity > 0.25));
      if (hit) {
        pushUndoSnapshot();
        const cat = document.getElementById('note-cat').value || 'idea';
        const txtInput = document.getElementById('note-text');
        const text = (txtInput.value || '').trim() || `${NOTE_CATEGORIES[cat]?.label || 'Nota'} (${Math.round(hit.point.x)}, ${Math.round(hit.point.y)})`;
        notesManager.addNote({ x: hit.point.x, y: hit.point.y, z: hit.point.z, text, category: cat });
        txtInput.value = '';
        pinNoteActive = false;
        document.getElementById('modal-pin-bar').classList.add('hidden');
        document.getElementById('modal-planner').classList.remove('hidden');
        renderPlannerUI();
        requestRender(5);
        showToast('Post-it 3D clavado');
      }
      return;
    }

    if (laserActive) {
      const hits = raycaster.intersectObjects(scene.children, true);
      const hit = hits.find((h) => h.object.visible && h.object.type === 'Mesh' && !h.object.userData?.noFidelitySwap && (!h.object.material || h.object.material.opacity === undefined || h.object.material.opacity > 0.25));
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

    if (selectedItem && selectedItem.group.visible && !selectedItem.locked && currentDockMode === 'move') {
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
    if (fpCtrl.isActive() || !camCtrl.pointers.has(e.pointerId)) return;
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

    if (camCtrl.action === 'drag' && selectedItem && !selectedItem.locked) {
      if (!camCtrl.dragStartedSnapshot) {
        pushUndoSnapshot();
        camCtrl.dragStartedSnapshot = true;
        spatialOverlays.setCollisionWarningsEnabled(true);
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
        moveItemTo(selectedItem, nx, nz);
        if (selectedItem.elevatable) {
          const yCm = Math.round(selectedItem.group.position.y);
          document.getElementById('val-elev').textContent = `${yCm} cm`;
          document.getElementById('rng-elev').value = yCm;
        }
        selBoxHelper.setFromObject(selectedItem.group);
        syncAllLights();
        arch.markFloorReflectorDirty();
        spatialOverlays.analyzeRoom(movableItems);
        requestRender(5, true);
      }
    } else if (camCtrl.action === 'pan') {
      panCamera(dx, dy);
      applyCameraSpherical();
      requestRender(5);
    } else if (camCtrl.action === 'orbit') {
      camCtrl.spherical.theta -= dx * 0.0066;
      camCtrl.spherical.phi -= dy * 0.0060;
      applyCameraSpherical();
      requestRender(5);
    }
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    if (fpCtrl.isActive()) return;
    camCtrl.pointers.delete(e.pointerId);
    const movedDist = Math.hypot(e.clientX - downXY.x, e.clientY - downXY.y);

    if (camCtrl.action === 'drag') {
      spatialOverlays.setCollisionWarningsEnabled(false);
      syncAllLights();
      arch.markFloorReflectorDirty();
      refreshSpatialAnalytics();
      requestRender(6, true, false);
    }

    if (camCtrl.action === 'orbit' && movedDist < 6 && !laserActive && !pinNoteActive) {
      updateNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(ndc, camera);

      // Direct 3D surface click when in Paint Studio mode!
      if (currentDockMode === 'paint') {
        const surfHits = raycaster.intersectObjects(arch.paintableMeshes, false);
        const sHit = surfHits.find((h) => h.object.visible && h.object.userData?.surfaceId);
        if (sHit) {
          selectPaintSurface(sHit.object.userData.surfaceId);
          camCtrl.action = null;
          return;
        }
      }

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
    requestRender(5);
  });

  renderer.domElement.addEventListener('wheel', (e) => {
    if (fpCtrl.isActive()) return;
    e.preventDefault();
    camCtrl.goalTarget = null;
    camCtrl.goalSpherical = null;
    camCtrl.spherical.radius *= e.deltaY > 0 ? 1.08 : 0.92;
    applyCameraSpherical();
    requestRender(5);
  }, { passive: false });

  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

  // ===========================================================================
  // 9. SENSORY STUDIO: SPLIT A/B COMPARATOR & AUDIO-REACTIVE VIBE ENGINE
  // ===========================================================================
  function renderFrameNow() {
    const isPhoto = renderQuality === 'photo';
    if (shadowDirty && isPhoto) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }
    const beautyTarget = isPhoto && composer && n8aoPass ? n8aoPass.beautyRenderTarget : null;
    mirrorPortal.renderMainAndMirror(renderer, scene, beautyTarget, movableItems);
    if (isPhoto && composer) composer.render();
  }

  const splitComparator = createSplitComparator({
    container,
    captureBeforeDataUrl: () => {
      const savedDesign = exportRoomState();
      const prevSel = selectedItem;
      const prevXRay = spatialOverlays.isXRayEnabled();
      const prevAc = spatialOverlays.isAcousticsEnabled();
      const prevNotes = notesManager.isVisible();
      if (prevXRay) spatialOverlays.setXRayEnabled(false);
      if (prevAc) spatialOverlays.setAcousticsEnabled(false);
      if (prevNotes) notesManager.setVisible(false);

      // Render "Actual" baseline from the exact same camera
      applyPreset('actual', true);
      shadowDirty = true;
      if (n8aoPass && renderQuality === 'photo') n8aoPass.firstFrame();
      renderFrameNow();
      const dataUrl = renderer.domElement.toDataURL('image/png');

      // Restore user's design immediately
      restoreRoomState(savedDesign, true);
      if (prevXRay) spatialOverlays.setXRayEnabled(true);
      if (prevAc) spatialOverlays.setAcousticsEnabled(true);
      if (prevNotes) notesManager.setVisible(true);
      if (prevSel) {
        const match = movableItems.find((m) => m.name === prevSel.name && m.catalogType === prevSel.catalogType);
        if (match) selectItem(match);
      }
      shadowDirty = true;
      renderFrameNow();
      return dataUrl;
    },
    onStateChange: (active) => {
      document.getElementById('btn-split-ab').classList.toggle('btn-on', active);
      showToast(active ? 'Comparador A/B activo · Arrastra la barra' : 'Comparador A/B cerrado');
      requestRender(4);
    }
  });

  document.getElementById('btn-split-ab').addEventListener('click', () => {
    splitComparator.toggle();
  });

  const audioVibe = createAudioVibeEngine({
    onStateChange: (mode) => {
      document.getElementById('btn-vibe-off').classList.toggle('btn-on', mode === 'off');
      document.getElementById('btn-vibe-lofi').classList.toggle('btn-on', mode === 'lofi');
      document.getElementById('btn-vibe-mic').classList.toggle('btn-on', mode === 'mic');
      if (mode === 'off') {
        movableItems.forEach((m) => { m.audioBoost = 1; });
        if (deskItem.accentLights) {
          deskItem.accentLights.forEach((l) => { l.intensity = l.userData.nominalIntensity || 44; });
        }
        syncAllLights();
        requestRender(4);
      } else {
        requestRender(6);
      }
    }
  });

  document.getElementById('btn-vibe-off').addEventListener('click', () => {
    audioVibe.stop();
    showToast('Vibe Audio-Reactivo apagado');
  });
  document.getElementById('btn-vibe-lofi').addEventListener('click', async () => {
    await audioVibe.startLofi();
    showToast('Vibe Lo-Fi activo · Luces reactivas');
  });
  document.getElementById('btn-vibe-mic').addEventListener('click', async () => {
    const res = await audioVibe.startMic();
    if (res && res.ok === false) {
      showToast('Micrófono no disponible · Usando Lo-Fi');
      await audioVibe.startLofi();
    } else {
      showToast('Vibe Micrófono activo');
    }
  });

  // ===========================================================================
  // 10. PAINT STUDIO, PLANNER (COP), MULTI-PROJECT SLOTS & CATALOG UI
  // ===========================================================================
  const ICONS = {
    wpc: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M5 4v16M9 4v16M13 4v16M17 4v16M21 4v16"/></svg>',
    cabecero: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 6v12M12 6v12M17 6v12"/></svg>',
    moldura: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="5" width="8" height="14" rx="1"/><rect x="13" y="5" width="8" height="14" rx="1"/><rect x="5" y="7" width="4" height="10" rx="0.5"/><rect x="15" y="7" width="4" height="10" rx="0.5"/></svg>',
    galeria: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="1.5"/><path d="M8.6 6v12M15.4 6v12"/></svg>',
    repisa: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 14h18M6 14v4M18 14v4M7 10h4v4H7z"/></svg>',
    cuadro: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1.5"/><circle cx="10" cy="9" r="2"/><path d="M7 17l4-4 3 3 2-2 2 3"/></svg>',
    pegboard: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="10" r="1"/><circle cx="16" cy="10" r="1"/><circle cx="8" cy="14" r="1"/><circle cx="12" cy="14" r="1"/><circle cx="16" cy="14" r="1"/></svg>',
    panel: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16M12 4v16"/></svg>',
    lampara: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M9 4h6l2 6H7l2-6zM12 10v10M8 20h8"/></svg>',
    velador: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M5 13a7 7 0 0114 0H5zM10 13v7h4v-7M8 20h8"/></svg>',
    aplique: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M5 6v12M5 12h6"/><circle cx="15" cy="12" r="3.5"/><path d="M12 8h6"/></svg>',
    ledbar: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="10" width="18" height="4" rx="2"/><path d="M6 6v2M12 5v3M18 6v2M6 16v2M12 16v3M18 16v2"/></svg>',
    mesanoche: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="11" rx="1.5"/><path d="M5 10h14M7 16v4M17 16v4"/></svg>',
    mesa_aux: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><ellipse cx="12" cy="7" rx="7" ry="2.5"/><path d="M10 9.5v9M14 9.5v9M8 19h8"/></svg>',
    banca: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="5" rx="2"/><path d="M6 14v5M18 14v5"/></svg>',
    cajonera: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 9.5h16M4 14.5h16M10 7h4M10 12h4M10 17h4"/></svg>',
    zapatero: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M4 6h16v14M4 6v14M4 11h16M4 16h16"/></svg>',
    puff: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><ellipse cx="12" cy="14" rx="8" ry="5"/><path d="M5 14v2a7 4 0 0014 0v-2"/></svg>',
    cortina: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 5h18M5 5v15c2-1 2 1 4 0s2 1 4 0 2 1 4 0 2 1 2 0V5"/></svg>',
    closet_listones: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M12 4v16M6.5 4v16M9.2 4v16M14.8 4v16M17.5 4v16"/></svg>',
    closet_vidrio: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M12 4v16M3 9.5h18M3 14.5h18"/></svg>',
    closet_liso: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M12 4v16M10 10v4M14 10v4"/></svg>',
    escritorio: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 8h18v3H3zM5 11v9M19 11v9"/></svg>',
    alfombra: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><rect x="6" y="9" width="12" height="6" rx="1"/></svg>',
    planta: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M8 14h8l-1.2 6H9.2L8 14zM12 14V7M12 10c-3-3-6-2-6-2s0 3 4 4M12 9c3-3 6-2 6-2s0 3-4 4"/></svg>',
    sansevieria: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M8 15h8l-1 5H9l-1-5zM10 15L9 5l2 5M12 15V4l2 6M14 15l2-9-1 9"/></svg>',
    guitar_tele: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M12 3v9M10 4l2-1 1 2M9 12c-1.5 1-2.5 3-2 5.5C7.4 19.8 9.2 21 12 21s4.6-1.2 5-3.5c.4-2-.4-4-1.5-4.5-1-.5-1.5 1-2.5 1h-1c-1 0-1.5-2-3-2z"/></svg>',
    guitar_fender_acustica: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M12 3v8M10 3.5h3.5M8.5 11.5C6.5 13 6 16 7 18.5 8 20.5 10 21 12 21s4-.5 5-2.5c1-2.5.4-5.2-1.5-6.2-1-.5-1.6.7-2.5.7h-1c-1 0-2-2.2-3.5-1.5z"/><circle cx="12" cy="15.5" r="1.4"/></svg>',
    guitar_acustica_pared: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M9 2.5h6M12 3v8M10 3.5h3.5M8.5 11.5C6.5 13 6 16 7 18.5 8 20.5 10 21 12 21s4-.5 5-2.5c1-2.5.4-5.2-1.5-6.2-1-.5-1.6.7-2.5.7h-1c-1 0-2-2.2-3.5-1.5z"/><circle cx="12" cy="15.5" r="1.4"/></svg>',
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
          syncAllLights();
          mirrorPortal.markMovablesDirty();
          arch.markFloorReflectorDirty();
          setDockMode('move');
          selectItem(item);
          refreshSpatialAnalytics();
          requestRender(6, true, false);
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
          syncAllLights();
          mirrorPortal.markMovablesDirty();
          arch.markFloorReflectorDirty();
          setDockMode('move');
          selectItem(item);
          refreshSpatialAnalytics();
          requestRender(6, true, false);
          showToast(`Agregado: ${item.name}`);
        };
        grid.appendChild(btn);
      });
    }
  }
  catalogReady = true;
  renderCatalogGrid();

  document.querySelectorAll('.cat-tab:not(.paint-tab):not(.obra-tab)').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.cat-tab:not(.paint-tab):not(.obra-tab)').forEach((t) => t.classList.remove('btn-on'));
      tab.classList.add('btn-on');
      activeCatTab = tab.dataset.cat;
      renderCatalogGrid();
    });
  });

  // Parametric Quick-Builder shape presets
  const shapeSel = document.getElementById('c-shape');
  const levelsInput = document.getElementById('c-levels');
  shapeSel.addEventListener('change', () => {
    const sh = shapeSel.value;
    levelsInput.classList.toggle('hidden', sh !== 'shelf_rack');
    if (sh === 'shelf_rack') {
      document.getElementById('c-name').value = 'Estantería';
      document.getElementById('c-w').value = 70;
      document.getElementById('c-d').value = 30;
      document.getElementById('c-h').value = 150;
    } else if (sh === 'floating_ledge') {
      document.getElementById('c-name').value = 'Repisa vinilos';
      document.getElementById('c-w').value = 90;
      document.getElementById('c-d').value = 14;
      document.getElementById('c-h').value = 5;
    } else if (sh === 'photo_frame') {
      document.getElementById('c-name').value = 'Póster marco';
      document.getElementById('c-w').value = 50;
      document.getElementById('c-d').value = 3;
      document.getElementById('c-h').value = 70;
    } else if (sh === 'led_strip') {
      document.getElementById('c-name').value = 'Tira LED';
      document.getElementById('c-w').value = 110;
      document.getElementById('c-d').value = 2.5;
      document.getElementById('c-h').value = 3;
      document.getElementById('c-col').value = '#38bdf8';
    }
  });

  // Paint Studio UI & Swatches
  function setPaintTab(tabKey) {
    document.querySelectorAll('.paint-tab').forEach((t) => t.classList.toggle('btn-on', t.dataset.ptab === tabKey));
    ['walls', 'floor', 'closet', 'door'].forEach((k) => {
      document.getElementById(`ptab-${k}`).classList.toggle('hidden', k !== tabKey);
    });
  }
  document.querySelectorAll('.paint-tab').forEach((t) => t.addEventListener('click', () => setPaintTab(t.dataset.ptab)));

  function selectPaintSurface(surfaceId) {
    if (surfaceId === 'floor') {
      setPaintTab('floor');
      showToast('Superficie: Piso');
      return;
    }
    if (surfaceId === 'closet_interior') {
      setPaintTab('closet');
      showToast('Superficie: Interior Clóset');
      return;
    }
    if (surfaceId === 'door_panel') {
      setPaintTab('door');
      showToast('Superficie: Puerta de acceso');
      return;
    }
    if (WALL_SURFACES_META[surfaceId]) {
      setPaintTab('walls');
      document.getElementById('sel-wall-target').value = surfaceId;
      syncPaintStudioUI();
      showToast(`Superficie: ${WALL_SURFACES_META[surfaceId].label}`);
    }
  }

  function applyPaintPatch(patch) {
    pushUndoSnapshot();
    const target = document.getElementById('sel-wall-target').value;
    if (target === 'all') {
      Object.keys(WALL_SURFACES_META).forEach((sid) => {
        if (sid !== 'ceiling') arch.setSurfaceFinish(sid, patch);
      });
      if (patch.color) currentWallTint = patch.color;
    } else {
      arch.setSurfaceFinish(target, patch);
    }
    vault.syncLinkedMaterials();
    arch.markFloorReflectorDirty();
    syncPaintStudioUI();
    if (!document.getElementById('modal-planner').classList.contains('hidden')) renderPlannerUI();
    requestRender(6, false, true);
  }

  function buildPaintSwatchRow(containerId, onPick) {
    const el = document.getElementById(containerId);
    el.innerHTML = '';
    WALL_PALETTE.forEach((hex) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.hex = hex;
      b.style.background = hex === '#ffffff' ? '#eef0f2' : hex;
      b.onclick = () => onPick(hex);
      el.appendChild(b);
    });
  }
  buildPaintSwatchRow('paint-base-swatches', (hex) => applyPaintPatch({ color: hex }));
  buildPaintSwatchRow('paint-accent-swatches', (hex) => applyPaintPatch({ accentColor: hex }));

  document.getElementById('paint-base-picker').addEventListener('input', (e) => applyPaintPatch({ color: e.target.value }));
  document.getElementById('paint-accent-picker').addEventListener('input', (e) => applyPaintPatch({ accentColor: e.target.value }));
  document.getElementById('sel-wall-target').addEventListener('change', syncPaintStudioUI);
  document.querySelectorAll('#wall-style-pills .style-pill').forEach((btn) => {
    btn.addEventListener('click', () => applyPaintPatch({ style: btn.dataset.wstyle }));
  });
  document.getElementById('rng-paint-split').addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10) / 100;
    document.getElementById('val-paint-split').textContent = `${Math.round(pct * H)} cm`;
    const target = document.getElementById('sel-wall-target').value;
    const patch = { splitHeightPct: pct, archHeightPct: Math.min(0.92, Math.max(0.45, pct + 0.18)) };
    if (target === 'all') {
      Object.keys(WALL_SURFACES_META).forEach((sid) => { if (sid !== 'ceiling') arch.setSurfaceFinish(sid, patch); });
    } else {
      arch.setSurfaceFinish(target, patch);
    }
    vault.syncLinkedMaterials();
    requestRender(4, false, false);
  });

  document.getElementById('btn-paint-all-reset').addEventListener('click', () => {
    pushUndoSnapshot();
    arch.setWallTint('#ffffff');
    arch.setSurfaceFinish('ceiling', { style: 'solid', color: '#f2f4f7' });
    arch.setFloorStyle('porcelain');
    arch.setClosetStyle('travertine');
    arch.setClosetLed(false);
    arch.setDoorColor('#1b1d22');
    syncPaintStudioUI();
    syncDoorAndClosetUI();
    vault.syncLinkedMaterials();
    syncAllLights();
    arch.markFloorReflectorDirty();
    requestRender(6, false, true);
    showToast('Superficies restauradas al estado original');
  });

  document.querySelectorAll('.floor-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushUndoSnapshot();
      arch.setFloorStyle(btn.dataset.floor);
      syncPaintStudioUI();
      vault.syncLinkedMaterials();
      arch.markFloorReflectorDirty();
      requestRender(6, false, true);
      showToast(`Piso: ${btn.textContent}`);
    });
  });

  document.querySelectorAll('.closet-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushUndoSnapshot();
      arch.setClosetStyle(btn.dataset.closet);
      syncPaintStudioUI();
      vault.syncLinkedMaterials();
      requestRender(6, false, true);
      showToast(`Clóset: ${btn.textContent}`);
    });
  });

  function syncDoorAndClosetUI() {
    const st = arch.getSurfaceState();
    const ledOn = !!st.closetLed?.enabled;
    document.getElementById('btn-closet-led').classList.toggle('btn-on', ledOn);
    const pLed = document.getElementById('btn-paint-closet-led');
    pLed.classList.toggle('btn-on', ledOn);
    pLed.textContent = ledOn ? 'Encendido' : 'Apagado';
    document.querySelectorAll('.cled-sw').forEach((s) => s.classList.toggle('active', s.dataset.cled === (st.closetLed?.color || '#ffd28a')));

    const doorPct = Math.round((st.doorOpen || 0) * 100);
    document.getElementById('rng-door-open').value = doorPct;
    document.getElementById('val-door-open').textContent = `${doorPct}%`;
    document.getElementById('rng-paint-door').value = doorPct;
    document.getElementById('val-paint-door').textContent = `${doorPct}%`;
    document.getElementById('btn-door-quick').classList.toggle('btn-on', doorPct > 5);
    document.getElementById('btn-toggle-door-open').classList.toggle('btn-on', doorPct > 5);

    const closetDoors = movableItems.filter((m) => m.isClosetDoor && m.setDoorOpen);
    const anyClosetOpen = closetDoors.some((d) => (d.doorOpen || 0) > 0.2);
    const cdQuick = document.getElementById('btn-closet-door-quick');
    const cdPaint = document.getElementById('btn-paint-closet-door');
    if (cdQuick) cdQuick.classList.toggle('btn-on', anyClosetOpen);
    if (cdPaint) cdPaint.classList.toggle('btn-on', anyClosetOpen);
  }

  function toggleSpawnedClosetDoors() {
    const closetDoors = movableItems.filter((m) => m.isClosetDoor && m.setDoorOpen);
    if (closetDoors.length === 0) {
      showToast('Agrega una puerta corrediza desde Añadir → Muebles');
      return;
    }
    pushUndoSnapshot();
    const anyOpen = closetDoors.some((d) => (d.doorOpen || 0) > 0.2);
    const target = anyOpen ? 0 : 1;
    closetDoors.forEach((d) => {
      if (target === 0) d.setDoorOpen({ left: 0, right: 0 });
      else if (d.setDoorLeftOpen) d.setDoorLeftOpen(1);
      else d.setDoorOpen(1);
    });
    syncDoorAndClosetUI();
    if (selectedItem && selectedItem.isClosetDoor) renderSelectionSwatches(selectedItem);
    arch.markFloorReflectorDirty();
    requestRender(6, true, false);
    showToast(target > 0 ? 'Puerta del clóset abierta' : 'Puerta del clóset cerrada');
  }

  function setRoomDoorOpen(pct) {
    const t = Math.max(0, Math.min(1, pct / 100));
    arch.setDoorOpen(t);
    interactables.syncDoorGoal(t);
    syncDoorAndClosetUI();
    arch.markFloorReflectorDirty();
    requestRender(6, true, false);
  }

  function toggleClosetLed() {
    const st = arch.getSurfaceState();
    arch.setClosetLed(!st.closetLed?.enabled, st.closetLed?.color || '#ffd28a');
    syncDoorAndClosetUI();
    vault.syncLinkedMaterials();
    syncAllLights();
    arch.markFloorReflectorDirty();
    requestRender(6, true, true);
  }

  document.getElementById('btn-closet-led').addEventListener('click', toggleClosetLed);
  document.getElementById('btn-paint-closet-led').addEventListener('click', toggleClosetLed);
  document.getElementById('btn-closet-door-quick').addEventListener('click', toggleSpawnedClosetDoors);
  document.getElementById('btn-paint-closet-door').addEventListener('click', toggleSpawnedClosetDoors);
  document.querySelectorAll('.cled-sw').forEach((sw) => {
    sw.addEventListener('click', () => {
      arch.setClosetLed(true, sw.dataset.cled);
      syncDoorAndClosetUI();
      vault.syncLinkedMaterials();
      syncAllLights();
      requestRender(6, false, true);
    });
  });

  document.querySelectorAll('.door-sw').forEach((sw) => {
    sw.addEventListener('click', () => {
      pushUndoSnapshot();
      arch.setDoorColor(sw.dataset.doorcol);
      document.querySelectorAll('.door-sw').forEach((b) => b.classList.toggle('active', b === sw));
      vault.syncLinkedMaterials();
      requestRender(5, false, false);
    });
  });

  document.getElementById('rng-door-open').addEventListener('input', (e) => setRoomDoorOpen(parseInt(e.target.value, 10)));
  document.getElementById('rng-paint-door').addEventListener('input', (e) => setRoomDoorOpen(parseInt(e.target.value, 10)));
  document.getElementById('btn-door-quick').addEventListener('click', () => {
    const cur = arch.getSurfaceState().doorOpen || 0;
    setRoomDoorOpen(cur > 0.2 ? 0 : 95);
  });
  document.getElementById('btn-toggle-door-open').addEventListener('click', () => {
    const cur = arch.getSurfaceState().doorOpen || 0;
    setRoomDoorOpen(cur > 0.2 ? 0 : 95);
  });

  function syncPaintStudioUI() {
    const st = arch.getSurfaceState();
    const target = document.getElementById('sel-wall-target').value;
    const cfg = target === 'all' ? (st.walls.wall_back || { style: 'solid', color: '#ffffff' }) : (st.walls[target] || { style: 'solid', color: '#ffffff' });
    const style = cfg.style || 'solid';

    document.querySelectorAll('#wall-style-pills .style-pill').forEach((b) => b.classList.toggle('btn-on', b.dataset.wstyle === style));
    document.querySelectorAll('#paint-base-swatches .swatch').forEach((b) => b.classList.toggle('active', b.dataset.hex.toLowerCase() === (cfg.color || '#ffffff').toLowerCase()));
    document.getElementById('paint-base-picker').value = cfg.color || '#ffffff';

    const needsAccent = style === 'bicolor' || style === 'arch' || style === 'stripes';
    document.getElementById('paint-accent-wrap').classList.toggle('hidden', !needsAccent);
    document.getElementById('paint-split-wrap').classList.toggle('hidden', !(style === 'bicolor' || style === 'arch'));
    document.querySelectorAll('#paint-accent-swatches .swatch').forEach((b) => b.classList.toggle('active', b.dataset.hex.toLowerCase() === (cfg.accentColor || '#c87d5e').toLowerCase()));
    document.getElementById('paint-accent-picker').value = cfg.accentColor || '#c87d5e';
    const pct = Math.round((cfg.splitHeightPct || 0.48) * 100);
    document.getElementById('rng-paint-split').value = pct;
    document.getElementById('val-paint-split').textContent = `${Math.round((pct / 100) * H)} cm`;

    document.querySelectorAll('.floor-btn').forEach((b) => b.classList.toggle('btn-on', b.dataset.floor === st.floorStyle));
    document.querySelectorAll('.closet-btn').forEach((b) => b.classList.toggle('btn-on', b.dataset.closet === st.closetStyle));
  }

  // Planner / Obra UI (BOM COP + Paint Calc + Post-its 3D + 2D Blueprint)
  function setObraTab(tabKey) {
    document.querySelectorAll('.obra-tab').forEach((t) => t.classList.toggle('btn-on', t.dataset.otab === tabKey));
    ['bom', 'paint', 'notes', 'blueprint'].forEach((k) => {
      document.getElementById(`otab-${k}`).classList.toggle('hidden', k !== tabKey);
    });
    renderPlannerUI();
  }
  document.querySelectorAll('.obra-tab').forEach((t) => t.addEventListener('click', () => setObraTab(t.dataset.otab)));

  document.getElementById('sel-currency').addEventListener('change', (e) => {
    currentCurrency = e.target.value;
    renderPlannerUI();
  });
  document.getElementById('paint-coats').addEventListener('input', renderPlannerUI);
  document.getElementById('paint-cov').addEventListener('input', renderPlannerUI);

  function renderPlannerUI() {
    const surfaceState = arch.getSurfaceState();
    const coats = Math.max(1, parseInt(document.getElementById('paint-coats').value, 10) || 2);
    const coverageM2PerLiter = Math.max(4, parseFloat(document.getElementById('paint-cov').value) || 10);
    const bom = buildShoppingList(movableItems, surfaceState, userBomMeta, { coats, coverageM2PerLiter });

    // 1) BOM List
    const bomEl = document.getElementById('bom-list');
    bomEl.innerHTML = '';
    if (bom.items.length === 0 && bom.materials.totalMaterialsCostCop === 0) {
      bomEl.innerHTML = '<div style="padding:14px;text-align:center;color:var(--muted)">Agrega muebles o pinta paredes para ver tu presupuesto vivo en COP.</div>';
    } else {
      bom.items.forEach((entry) => {
        const row = document.createElement('div');
        row.className = 'bom-row';
        const statusMeta = BOM_STATUS_META[entry.status] || BOM_STATUS_META.idea;
        row.innerHTML = `
          <div>
            <div class="bom-name">${entry.qty}× ${entry.name}</div>
            <div class="bom-meta">${entry.dimsLabel} · Subtotal: <strong style="color:#e0f2fe">${formatMoney(entry.totalPriceCop, currentCurrency)}</strong></div>
          </div>
          <input class="bom-price-in" type="number" step="5000" min="0" value="${entry.unitPriceCop}" title="Precio unitario COP">
          <select class="bom-status-sel" style="border-color:${statusMeta.color};color:${statusMeta.color}">
            ${BOM_STATUSES.map((st) => `<option value="${st}" ${st === entry.status ? 'selected' : ''}>${BOM_STATUS_META[st].label}</option>`).join('')}
          </select>
          <div class="bom-row-sub">
            <input class="bom-url-in" type="url" placeholder="Link tienda (opcional)" value="${entry.url || ''}" style="flex:1;min-width:120px;font-size:10px;padding:3px 6px">
            ${entry.url ? `<a href="${entry.url}" target="_blank" rel="noopener" class="mini-btn" style="text-decoration:none">Abrir ↗</a>` : ''}
          </div>
        `;
        const priceIn = row.querySelector('.bom-price-in');
        const statusSel = row.querySelector('.bom-status-sel');
        const urlIn = row.querySelector('.bom-url-in');
        priceIn.addEventListener('change', () => {
          userBomMeta[entry.key] = { ...(userBomMeta[entry.key] || {}), unitPriceCop: Math.max(0, parseInt(priceIn.value, 10) || 0) };
          renderPlannerUI();
        });
        statusSel.addEventListener('change', () => {
          userBomMeta[entry.key] = { ...(userBomMeta[entry.key] || {}), status: statusSel.value };
          renderPlannerUI();
        });
        urlIn.addEventListener('change', () => {
          userBomMeta[entry.key] = { ...(userBomMeta[entry.key] || {}), url: urlIn.value.trim() };
          renderPlannerUI();
        });
        bomEl.appendChild(row);
      });

      if (bom.materials.totalMaterialsCostCop > 0) {
        const mRow = document.createElement('div');
        mRow.className = 'bom-row';
        mRow.innerHTML = `
          <div>
            <div class="bom-name">Pintura y Acabados de Superficie</div>
            <div class="bom-meta">${bom.materials.totalPaintAreaM2.toFixed(1)} m² pintura (${bom.materials.totalPaintLiters.toFixed(1)} L)${bom.materials.floorUpgrade ? ' + Piso' : ''}${bom.materials.closetUpgrade ? ' + Clóset' : ''}</div>
          </div>
          <div style="font-size:11px;font-weight:700;color:#fde68a">${formatMoney(bom.materials.totalMaterialsCostCop, currentCurrency)}</div>
          <span class="mini-btn" style="pointer-events:none">Auto</span>
        `;
        bomEl.appendChild(mRow);
      }
    }
    document.getElementById('bom-total-val').textContent = formatMoney(bom.grandTotalCop, currentCurrency);
    document.getElementById('bom-remaining-val').textContent = formatMoney(bom.remainingToBuyCop, currentCurrency);

    // 2) Paint & Materials Calculator
    const paintEl = document.getElementById('paint-calc-list');
    paintEl.innerHTML = '';
    const mat = calculateMaterialsSummary(surfaceState, { coats, coverageM2PerLiter });
    if (mat.paintGroups.length === 0 && !mat.floorUpgrade && !mat.closetUpgrade) {
      paintEl.innerHTML = '<div style="padding:12px;text-align:center;color:var(--muted)">Todos los muros están en blanco original. Usa <strong>Pintar</strong> para elegir colores o arcos y ver los litros exactos.</div>';
    } else {
      mat.paintGroups.forEach((pg) => {
        const div = document.createElement('div');
        div.className = 'note-row';
        const packTxt = pg.containerLabel || [
          pg.gallons > 0 ? `${pg.gallons} gal` : '',
          pg.quarts > 0 ? `${pg.quarts} cuarto(s)` : ''
        ].filter(Boolean).join(' + ');
        div.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <span class="swatch" style="background:${pg.color};pointer-events:none"></span>
            <div style="min-width:0">
              <div class="bom-name">${pg.colorName || pg.color.toUpperCase()} · ${pg.areaM2.toFixed(2)} m² netos</div>
              <div class="bom-meta">${pg.litersNeeded.toFixed(2)} L (${coats} manos +10%) → <strong>${packTxt}</strong></div>
            </div>
          </div>
          <div style="font-size:11px;font-weight:600;color:#fde68a;white-space:nowrap">${formatMoney(pg.estimatedCostCop, currentCurrency)}</div>
        `;
        paintEl.appendChild(div);
      });
      if (mat.floorUpgrade) {
        paintEl.innerHTML += `
          <div class="note-row">
            <div><div class="bom-name">Piso: ${mat.floorUpgrade.label}</div><div class="bom-meta">${mat.floorUpgrade.areaM2.toFixed(2)} m² (base ${mat.floorUpgrade.baseAreaM2.toFixed(2)} m² + 10% merma)</div></div>
            <div style="font-size:11px;font-weight:600;color:#7dd3fc">${formatMoney(mat.floorUpgrade.estimatedCostCop, currentCurrency)}</div>
          </div>`;
      }
      if (mat.closetUpgrade) {
        const cParts = [];
        if (mat.closetUpgrade.styleChanged) cParts.push(mat.closetUpgrade.styleLabel);
        if (mat.closetUpgrade.ledEnabled) cParts.push('Tiras LED interior clóset');
        paintEl.innerHTML += `
          <div class="note-row">
            <div><div class="bom-name">${mat.closetUpgrade.styleLabel}</div><div class="bom-meta">${cParts.join(' + ') || 'Mejora de clóset'}</div></div>
            <div style="font-size:11px;font-weight:600;color:#7dd3fc">${formatMoney(mat.closetUpgrade.estimatedCostCop, currentCurrency)}</div>
          </div>`;
      }
    }

    // 3) 3D Notes List
    const notesEl = document.getElementById('notes-list');
    notesEl.innerHTML = '';
    const notes = notesManager.getNotes();
    if (notes.length === 0) {
      notesEl.innerHTML = '<div style="padding:10px;text-align:center;color:var(--muted)">Sin post-its aún. Escribe una nota de obra y pulsa <strong>Pinchar en 3D</strong>.</div>';
    } else {
      notes.forEach((n) => {
        const catMeta = NOTE_CATEGORIES[n.category] || NOTE_CATEGORIES.idea;
        const row = document.createElement('div');
        row.className = 'note-row';
        row.innerHTML = `
          <div style="display:flex;align-items:center;gap:7px;min-width:0">
            <span class="note-dot" style="background:${catMeta.color}"></span>
            <div style="min-width:0">
              <div class="bom-name truncate">${n.text}</div>
              <div class="bom-meta">${catMeta.label} · (${Math.round(n.x)}, ${Math.round(n.y)}, ${Math.round(n.z)}) cm</div>
            </div>
          </div>
          <button class="mini-btn danger">✕</button>
        `;
        row.querySelector('button').onclick = () => {
          pushUndoSnapshot();
          notesManager.removeNote(n.id);
          renderPlannerUI();
          requestRender(4);
        };
        notesEl.appendChild(row);
      });
    }
  }

  document.getElementById('btn-pin-note-mode').addEventListener('click', () => {
    pinNoteActive = true;
    document.getElementById('modal-planner').classList.add('hidden');
    document.getElementById('modal-pin-bar').classList.remove('hidden');
    showToast('Toca el punto exacto en el 3D para clavar tu nota');
  });
  document.getElementById('btn-pin-cancel').addEventListener('click', () => {
    pinNoteActive = false;
    document.getElementById('modal-pin-bar').classList.add('hidden');
    document.getElementById('modal-planner').classList.remove('hidden');
  });

  document.getElementById('btn-dl-svg').addEventListener('click', () => {
    downloadBlueprintSVG(`plano_${currentProjectName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.svg`, {
      movableItems,
      surfaceState: arch.getSurfaceState(),
      notes: notesManager.getNotes(),
      userItemMeta: userBomMeta,
      currency: currentCurrency,
      projectName: currentProjectName
    });
    showToast('Plano 2D SVG descargado');
  });
  document.getElementById('btn-dl-png').addEventListener('click', async () => {
    await downloadBlueprintPNG(`plano_${currentProjectName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.png`, {
      movableItems,
      surfaceState: arch.getSurfaceState(),
      notes: notesManager.getNotes(),
      userItemMeta: userBomMeta,
      currency: currentCurrency,
      projectName: currentProjectName
    });
    showToast('Plano 2D PNG descargado');
  });

  // Multi-Project Saved Slots
  function loadSavedProjectsList() {
    try {
      const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
      // Migrate legacy single slot seamlessly
      const leg = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (leg) {
        const parsed = JSON.parse(leg);
        return [{ id: 'legacy_1', name: 'Diseño Guardado (v6)', savedAt: new Date().toLocaleDateString('es-CO'), data: parsed }];
      }
    } catch (e) {}
    return [];
  }

  function saveProjectsList(list) {
    try {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
      showToast('Espacio local lleno · Exporta como JSON');
    }
  }

  function renderSavedProjectsUI() {
    const box = document.getElementById('saved-projects-list');
    if (!box) return;
    const list = loadSavedProjectsList();
    box.innerHTML = '';
    if (list.length === 0) {
      box.innerHTML = '<div style="font-size:10px;color:var(--muted);padding:4px 2px">Aún no has guardado ideas. Escribe un nombre abajo y pulsa Guardar.</div>';
      return;
    }
    list.forEach((proj) => {
      const row = document.createElement('div');
      row.className = 'saved-row';
      row.innerHTML = `
        <div style="min-width:0">
          <div class="preset-card-title truncate">${proj.name}</div>
          <div class="preset-card-sub">${proj.savedAt || ''}</div>
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0">
          <button class="mini-btn btn-on">Cargar</button>
          <button class="mini-btn danger">✕</button>
        </div>
      `;
      row.querySelector('.btn-on').onclick = () => {
        pushUndoSnapshot();
        restoreRoomState(proj.data);
        showToast(`Cargado: ${proj.name}`);
      };
      row.querySelector('.danger').onclick = () => {
        const next = loadSavedProjectsList().filter((p) => p.id !== proj.id);
        saveProjectsList(next);
        renderSavedProjectsUI();
        showToast('Idea eliminada');
      };
      box.appendChild(row);
    });
  }

  function showToast(text) {
    const el = document.getElementById('toast');
    el.textContent = text;
    el.style.opacity = '1';
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.style.opacity = '0'; }, 2200);
  }

  // Camera Views + First-Person "Habitar"
  document.querySelectorAll('.cam-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.cam;
      if (mode === 'habitar') {
        document.querySelectorAll('.cam-btn').forEach((b) => b.classList.toggle('btn-on', b === btn));
        enterPlayMode({ spawnOutside: true });
        return;
      }

      if (fpCtrl.isActive()) {
        fpCtrl.exit();
      }
      document.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('btn-on'));
      btn.classList.add('btn-on');

      if (mode === 'orbit') {
        camCtrl.goalTarget = new THREE.Vector3(102, 88, 175);
        camCtrl.goalSpherical = new THREE.Spherical(395, 1.02, 0.68);
      } else if (mode === 'planta') {
        camCtrl.goalTarget = new THREE.Vector3(96, 20, 178);
        camCtrl.goalSpherical = new THREE.Spherical(430, 0.06, 0.005);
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
      requestRender(5);
    });
  });

  // Render Mode Buttons
  document.querySelectorAll('.qual-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyRenderMode(btn.dataset.quality);
      showToast(renderQuality === 'photo' ? 'Modo Fotorrealista' : 'Modo Lo-Fi ligero');
    });
  });

  // Wall Cutaway (permanently Auto; programmatic setter kept safe for diagnostics)
  arch.cutawayMode = 'auto';
  function setCutawayMode(mode) {
    arch.cutawayMode = mode || 'auto';
    if (renderQuality !== 'photo') arch.updateSmartCutaway(true);
    syncClosetDoorAutoHide();
    requestRender(renderQuality === 'photo' ? 5 : 2, false, false);
    if (n8aoPass && renderQuality === 'photo') n8aoPass.firstFrame();
  }

  // Cotas Toggle
  document.getElementById('btn-cotas').addEventListener('click', (e) => {
    cotasOn = !cotasOn;
    e.currentTarget.classList.toggle('btn-on', cotasOn);
    cotasGroup.visible = cotasOn;
    cotasTags.forEach((t) => t.el.classList.toggle('hidden', !cotasOn));
    requestRender(4);
  });

  // X-Ray & Acoustics Popover Wiring
  document.getElementById('btn-xray').addEventListener('click', () => {
    document.getElementById('pop-light').classList.add('hidden');
    const pop = document.getElementById('pop-xray');
    pop.classList.toggle('hidden');
    if (!pop.classList.contains('hidden')) refreshSpatialAnalytics();
  });
  document.getElementById('btn-toggle-xray').addEventListener('click', (e) => {
    const on = !spatialOverlays.isXRayEnabled();
    spatialOverlays.setXRayEnabled(on);
    e.currentTarget.classList.toggle('btn-on', on);
    document.getElementById('btn-xray').classList.toggle('btn-on', on || spatialOverlays.isAcousticsEnabled());
    refreshSpatialAnalytics();
    requestRender(5);
  });
  document.getElementById('btn-toggle-acoustics').addEventListener('click', (e) => {
    const on = !spatialOverlays.isAcousticsEnabled();
    spatialOverlays.setAcousticsEnabled(on);
    e.currentTarget.classList.toggle('btn-on', on);
    document.getElementById('btn-xray').classList.toggle('btn-on', on || spatialOverlays.isXRayEnabled());
    refreshSpatialAnalytics();
    requestRender(5);
  });
  document.getElementById('btn-toggle-notes-vis').addEventListener('click', (e) => {
    const on = !notesManager.isVisible();
    notesManager.setVisible(on);
    e.currentTarget.classList.toggle('btn-on', on);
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
    currentDockMode = mode;
    ['modal-add', 'modal-layouts', 'modal-laser', 'modal-paint', 'modal-planner', 'modal-pin-bar'].forEach((id) => document.getElementById(id).classList.add('hidden'));
    ['dock-move', 'dock-add', 'dock-paint', 'dock-laser', 'dock-obra', 'dock-layouts'].forEach((id) => document.getElementById(id).classList.remove('btn-on'));
    laserActive = false;
    pinNoteActive = false;

    if (mode === 'move') {
      document.getElementById('dock-move').classList.add('btn-on');
    } else if (mode === 'add') {
      selectItem(null);
      document.getElementById('modal-add').classList.remove('hidden');
      document.getElementById('dock-add').classList.add('btn-on');
    } else if (mode === 'paint') {
      selectItem(null);
      syncPaintStudioUI();
      syncDoorAndClosetUI();
      document.getElementById('modal-paint').classList.remove('hidden');
      document.getElementById('dock-paint').classList.add('btn-on');
    } else if (mode === 'laser') {
      selectItem(null);
      clearLaser();
      laserActive = true;
      document.getElementById('modal-laser').classList.remove('hidden');
      document.getElementById('dock-laser').classList.add('btn-on');
    } else if (mode === 'obra') {
      selectItem(null);
      renderPlannerUI();
      document.getElementById('modal-planner').classList.remove('hidden');
      document.getElementById('dock-obra').classList.add('btn-on');
    } else if (mode === 'layouts') {
      selectItem(null);
      renderSavedProjectsUI();
      document.getElementById('modal-layouts').classList.remove('hidden');
      document.getElementById('dock-layouts').classList.add('btn-on');
    }
    requestRender(4);
  }

  document.getElementById('dock-move').addEventListener('click', () => setDockMode('move'));
  document.getElementById('dock-add').addEventListener('click', () => setDockMode(currentDockMode === 'add' ? 'move' : 'add'));
  document.getElementById('dock-paint').addEventListener('click', () => setDockMode(currentDockMode === 'paint' ? 'move' : 'paint'));
  document.getElementById('dock-laser').addEventListener('click', () => setDockMode(currentDockMode === 'laser' ? 'move' : 'laser'));
  document.getElementById('dock-obra').addEventListener('click', () => setDockMode(currentDockMode === 'obra' ? 'move' : 'obra'));
  document.getElementById('dock-layouts').addEventListener('click', () => setDockMode(currentDockMode === 'layouts' ? 'move' : 'layouts'));
  document.getElementById('dock-undo').addEventListener('click', undoLastAction);
  document.getElementById('dock-redo').addEventListener('click', redoLastAction);
  document.getElementById('btn-laser-reset').addEventListener('click', () => { clearLaser(); requestRender(4); });
  document.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', () => setDockMode('move')));

  // Smooth Play-Mode indoor radiosity blend (1.0 when standing inside lit bedroom, 0.0 in hallway/house or when lights OFF!)
  let playBedroomPresence = 0.0;
  let lastAnyCeilingOn = true;
  let lastAvgCeilingEff = 1.0;
  const _blendedLedCol = new THREE.Color('#fffaf2');
  const _tmpLedCol = new THREE.Color();

  function applyPlayBedroomAmbient(presence) {
    const isNight = currentMood === 'noche';
    const baseHouseHemi = isNight ? 0.008 : 0.024;
    const baseHouseBounce = isNight ? 0.0 : 0.005;
    const baseHouseEnv = isNight ? 0.008 : 0.024;

    const litHemi = isNight ? 0.14 : (currentMood === 'calido' ? 0.40 : (currentMood === 'rgb' ? 0.30 : 0.46));
    const litBounce = isNight ? 0.05 : (currentMood === 'calido' ? 0.22 : (currentMood === 'rgb' ? 0.14 : 0.28));
    const litTransom = isNight ? 0.04 : 0.18;
    const litEnv = isNight ? 0.14 : 0.40;

    const eff = Math.min(1.25, lastAvgCeilingEff);
    const t = Math.max(0, Math.min(1, presence)) * (lastAnyCeilingOn ? Math.min(1.0, 0.25 + 0.75 * eff) : 0.0);

    const houseSky = isNight ? '#3a4a66' : '#e0c696';
    const houseGnd = isNight ? '#0e121a' : '#4a3d2a';
    hemiLight.color.set(houseSky).lerp(_blendedLedCol, t);
    _tmpLedCol.copy(_blendedLedCol).multiplyScalar(0.68);
    hemiLight.groundColor.set(houseGnd).lerp(_tmpLedCol, t);
    hemiLight.intensity = baseHouseHemi + (litHemi * eff - baseHouseHemi) * t;
    floorBounceLight.color.copy(_blendedLedCol);
    floorBounceLight.intensity = baseHouseBounce + (litBounce * eff - baseHouseBounce) * t;
    transomFill.color.copy(_blendedLedCol);
    transomFill.intensity = litTransom * eff * t;
    scene.environmentIntensity = baseHouseEnv + (litEnv * eff - baseHouseEnv) * t;
  }

  // Lighting & Independent Kelvin + Dimmer Controls
  function updateCeilingLightsIntensity() {
    const isPhoto = renderQuality === 'photo';
    const inHousePlay = !!(arch.house && arch.house.isVisible());
    const isNight = currentMood === 'noche';
    arch.house?.setNightMode(isNight);

    let anyCeilingOn = false;
    let totalEff = 0;
    let rSum = 0, gSum = 0, bSum = 0;
    const fixturesSnapshot = [];

    ceilingLightsRig.forEach((rig) => {
      const fix = ceilingLightState.getFixture(rig.id);
      const effScale = ledScale * fix.intensity;
      const on = fix.enabled && effScale > 0.02;
      fixturesSnapshot.push({ id: rig.id, hex: fix.hex, enabled: fix.enabled, intensity: fix.intensity });
      if (on) {
        anyCeilingOn = true;
        totalEff += effScale;
        _tmpLedCol.set(fix.hex);
        rSum += _tmpLedCol.r * effScale;
        gSum += _tmpLedCol.g * effScale;
        bSum += _tmpLedCol.b * effScale;
      }
      rig.enabled = fix.enabled;
      // NEVER toggle .visible based on switch state -> prevents multi-second WebGL shader recompiles!
      rig.spot.visible = isPhoto;
      rig.spot.color.set(fix.hex);
      // Wide ceiling-panel flood cone; castShadow=true blocks all bleed through bedroom walls into corridor/bath!
      rig.spot.distance = inHousePlay ? 460 : 680;
      rig.spot.angle = 1.40;
      rig.spot.penumbra = 0.90;
      rig.spot.decay = 0.80;
      rig.spot.intensity = on ? (isNight ? 96 : (inHousePlay ? 185 : 148)) * effScale : 0;

      rig.fill.visible = true;
      rig.fill.color.set(fix.hex);
      rig.fill.distance = inHousePlay ? (rig.id === 'back' ? 265 : 245) : 500;
      rig.fill.decay = 0.86;
      rig.fill.intensity = on ? (isNight ? (isPhoto ? 30 : 54) : (inHousePlay ? (isPhoto ? 84 : 132) : (isPhoto ? 48 : 0))) * effScale : 0;

      rig.fixture.enabled = on;
      rig.fixture.coreMat.emissive.set(fix.hex);
      rig.fixture.coreMat.emissiveIntensity = on ? (isNight ? 2.0 : 3.4 * effScale) : 0.0;
      rig.fixture.halo.visible = on && isPhoto;
    });

    const avgEff = anyCeilingOn ? totalEff / ceilingLightsRig.length : 0;
    lastAnyCeilingOn = anyCeilingOn;
    lastAvgCeilingEff = avgEff;

    if (anyCeilingOn && totalEff > 0.001) {
      _blendedLedCol.setRGB(rSum / totalEff, gSum / totalEff, bSum / totalEff);
    } else {
      _blendedLedCol.set(isNight ? '#475569' : '#fffaf2');
    }

    // Localized bedroom GI bounce lights (0 when bedroom LEDs are OFF -> preserves true dark room!)
    bedroomFloorBounce.visible = isPhoto;
    bedroomFloorBounce.color.copy(_blendedLedCol);
    bedroomFloorBounce.intensity = anyCeilingOn
      ? (isNight ? 24 : (inHousePlay ? 68 : 38)) * avgEff
      : 0;

    closetFillBounce.visible = isPhoto;
    closetFillBounce.color.copy(_blendedLedCol);
    closetFillBounce.intensity = anyCeilingOn
      ? (isNight ? 18 : (inHousePlay ? 56 : 32)) * avgEff
      : 0;

    if (inHousePlay) {
      // Check current camera position immediately (in case switch was just flipped while standing in bedroom!)
      const inBedroomNow = camera.position.x >= -56 && camera.position.x <= 236 && camera.position.z >= -5 && camera.position.z <= 356;
      playBedroomPresence = inBedroomNow && anyCeilingOn ? 1.0 : 0.0;
      applyPlayBedroomAmbient(playBedroomPresence);
    } else {
      // Orbit / Design Mode: modulate bedroom-only ambient bounce when ceiling LEDs toggle
      const baseHemi = isNight ? 0.16 : (currentMood === 'calido' ? 0.38 : (currentMood === 'rgb' ? 0.32 : 0.48));
      const baseBounce = isNight ? 0.05 : (currentMood === 'calido' ? 0.20 : (currentMood === 'rgb' ? 0.14 : 0.28));
      const baseTransom = isNight ? 0.05 : (currentMood === 'calido' ? 0.14 : (currentMood === 'rgb' ? 0.12 : 0.20));
      const baseEnv = isNight ? 0.22 : (currentMood === 'calido' ? 0.38 : (currentMood === 'rgb' ? 0.34 : 0.44));
      const roomLightFactor = anyCeilingOn ? Math.min(1.25, 0.35 + 0.65 * avgEff) : 0.22;
      hemiLight.color.copy(_blendedLedCol);
      hemiLight.groundColor.copy(_blendedLedCol).multiplyScalar(0.68);
      hemiLight.intensity = baseHemi * roomLightFactor;
      floorBounceLight.color.copy(_blendedLedCol);
      floorBounceLight.intensity = baseBounce * roomLightFactor;
      transomFill.color.copy(_blendedLedCol);
      transomFill.intensity = baseTransom * roomLightFactor;
      scene.environmentIntensity = baseEnv * (anyCeilingOn ? Math.min(1.2, 0.4 + 0.6 * avgEff) : 0.32);
    }

    arch.setLightSwitchVisual(anyCeilingOn);
    syncLofiLights();
    if (typeof mirrorPortal !== 'undefined') {
      mirrorPortal.syncLighting({
        mood: currentMood,
        ledScale,
        fixtures: fixturesSnapshot,
        anyCeilingOn,
        inHousePlay
      });
    }
  }

  document.getElementById('btn-light').addEventListener('click', () => {
    document.getElementById('pop-xray').classList.add('hidden');
    document.getElementById('pop-light').classList.toggle('hidden');
  });

  document.getElementById('rng-exposure').addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    renderer.toneMappingExposure = val / 100;
    document.getElementById('val-exposure').textContent = `${val}%`;
    requestRender(3);
  });

  document.getElementById('rng-led').addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    ledScale = val / 100;
    document.getElementById('val-led').textContent = `${val}%`;
    updateCeilingLightsIntensity();
    requestRender(5, false, true);
  });

  ['back', 'front'].forEach((fid) => {
    document.getElementById(`btn-led-${fid}`).addEventListener('click', () => {
      const cur = ceilingLightState.getFixture(fid);
      ceilingLightState.setFixture(fid, { enabled: !cur.enabled });
      syncCeilingLightUI();
      updateCeilingLightsIntensity();
      requestRender(6, true, true);
    });
    document.getElementById(`rng-kelvin-${fid}`).addEventListener('input', (e) => {
      ceilingLightState.setFixture(fid, { kelvin: parseInt(e.target.value, 10) });
      syncCeilingLightUI();
      updateCeilingLightsIntensity();
      requestRender(5, false, true);
    });
    document.getElementById(`rng-int-${fid}`).addEventListener('input', (e) => {
      ceilingLightState.setFixture(fid, { intensity: parseInt(e.target.value, 10) / 100 });
      syncCeilingLightUI();
      updateCeilingLightsIntensity();
      requestRender(5, false, true);
    });
  });

  document.querySelectorAll('.mood-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyMood(btn.dataset.mood));
  });

  // Camera FOV / Wide-Angle Lens Controls
  document.getElementById('rng-fov').addEventListener('input', (e) => {
    setFov(parseInt(e.target.value, 10));
  });
  document.querySelectorAll('.fov-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => setFov(parseInt(btn.dataset.fov, 10)));
  });

  // Quick Photo Snapshot Export
  document.getElementById('btn-snapshot').addEventListener('click', () => {
    const prevSel = selectedItem;
    selectItem(null);
    document.getElementById('pop-light').classList.add('hidden');
    renderFrameNow();

    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.download = `mi_cuarto_render_${Date.now()}.png`;
    a.href = dataUrl;
    a.click();
    if (prevSel) selectItem(prevSel);
    requestRender(3);
    showToast('Foto PNG guardada');
  });

  // ===========================================================================
  // ESTUDIO DE RENDER ARCHVIZ (OFFLINE PROGRESSIVE GI + SSAA + DOF + GRADING)
  // ===========================================================================
  let savedStudioOverlays = null;
  function setStudioOverlayVisibility(visible) {
    if (!visible) {
      if (!savedStudioOverlays) {
        savedStudioOverlays = {
          sel: selectedItem,
          xray: spatialOverlays.isXRayEnabled(),
          acoustics: spatialOverlays.isAcousticsEnabled(),
          notes: notesManager.isVisible(),
          cotas: cotasOn,
          laserVis: laserLine.visible,
          dotAVis: dotA.visible,
          dotBVis: dotB.visible
        };
      }
      selBoxHelper.visible = false;
      clearLineX.visible = false;
      clearLineZ.visible = false;
      tagClearX.classList.add('hidden');
      tagClearZ.classList.add('hidden');
      cotasGroup.visible = false;
      cotasTags.forEach((t) => t.el.classList.add('hidden'));
      dotA.visible = false;
      dotB.visible = false;
      laserLine.visible = false;
      tagLaser.classList.add('hidden');
      if (spatialOverlays.isXRayEnabled()) spatialOverlays.setXRayEnabled(false);
      if (spatialOverlays.isAcousticsEnabled()) spatialOverlays.setAcousticsEnabled(false);
      if (notesManager.isVisible()) notesManager.setVisible(false);
    } else if (savedStudioOverlays) {
      const sv = savedStudioOverlays;
      savedStudioOverlays = null;
      if (sv.cotas) {
        cotasGroup.visible = true;
        cotasTags.forEach((t) => t.el.classList.remove('hidden'));
      }
      dotA.visible = sv.dotAVis;
      dotB.visible = sv.dotBVis;
      laserLine.visible = sv.laserVis;
      if (laserPts.length === 2) tagLaser.classList.remove('hidden');
      if (sv.xray) spatialOverlays.setXRayEnabled(true);
      if (sv.acoustics) spatialOverlays.setAcousticsEnabled(true);
      if (sv.notes) notesManager.setVisible(true);
      if (sv.sel && selectedItem === sv.sel) {
        selBoxHelper.setFromObject(sv.sel.group);
        selBoxHelper.visible = true;
      }
    }
  }

  const studioRenderer = createStudioRenderer({
    renderer,
    scene,
    camera,
    composer,
    n8aoPass,
    bloomPass,
    outputPass,
    arch,
    mirrorPortal,
    ceilingLightsRig,
    movableItems,
    pmremGen,
    getRenderQuality: () => renderQuality,
    getCurrentMood: () => currentMood,
    applyRenderMode,
    syncViewport: () => {
      lastVpW = 0;
      lastCompW = 0;
      syncViewport();
    },
    getCameraTarget: () => camCtrl.target,
    setOverlayVisibility: setStudioOverlayVisibility
  });

  let selectedStudioQuality = 'studio';
  let selectedStudioDof = 'sharp';
  let currentStudioGrade = { ...STUDIO_GRADE_DEFAULTS };
  let lastRawRenderCanvas = null;
  let baselinePreviewDataUrl = null;
  let comparePreviewMode = false;

  const rhdModal = document.getElementById('modal-render-hd');
  const rhdMetaEl = document.getElementById('render-hd-meta');
  const rhdRunBtn = document.getElementById('btn-render-hd-run');
  const rhdProgFill = document.getElementById('render-hd-prog-fill');
  const rhdStatusEl = document.getElementById('render-hd-status');
  const rhdCanvas = document.getElementById('render-hd-canvas');
  const rhdPreviewImg = document.getElementById('render-hd-preview-img');
  const rhdStageBadge = document.getElementById('render-hd-stage-badge');
  const rhdGradePanel = document.getElementById('render-hd-grade-panel');
  const rhdCompareBtn = document.getElementById('btn-render-hd-compare');
  const rhdDlBtn = document.getElementById('btn-render-hd-dl');

  function syncStudioChoicePills() {
    document.querySelectorAll('.rhd-qual-btn').forEach((b) => {
      b.classList.toggle('btn-on', b.dataset.rhdQual === selectedStudioQuality);
    });
    document.querySelectorAll('.rhd-dof-btn').forEach((b) => {
      b.classList.toggle('btn-on', b.dataset.rhdDof === selectedStudioDof);
    });
  }

  function syncStudioGradeUI() {
    document.querySelectorAll('.rhd-look-btn').forEach((b) => {
      b.classList.toggle('btn-on', b.dataset.look === currentStudioGrade.look);
    });
    document.getElementById('rng-rhd-exp').value = String(currentStudioGrade.exposure);
    document.getElementById('rng-rhd-warm').value = String(currentStudioGrade.warmth);
    document.getElementById('rng-rhd-con').value = String(currentStudioGrade.contrast);
    document.getElementById('rng-rhd-vig').value = String(currentStudioGrade.vignette);
    document.getElementById('rng-rhd-sharp').value = String(currentStudioGrade.sharpness);

    const expSign = currentStudioGrade.exposure >= 0 ? '+' : '';
    document.getElementById('val-rhd-exp').textContent = `${expSign}${currentStudioGrade.exposure.toFixed(2)}`;
    const warmPct = Math.round(currentStudioGrade.warmth * 100);
    document.getElementById('val-rhd-warm').textContent = `${warmPct >= 0 ? '+' : ''}${warmPct}%`;
    document.getElementById('val-rhd-con').textContent = `${Math.round(currentStudioGrade.contrast * 100)}%`;
    document.getElementById('val-rhd-vig').textContent = `${Math.round(currentStudioGrade.vignette * 100)}%`;
    document.getElementById('val-rhd-sharp').textContent = `${Math.round(currentStudioGrade.sharpness * 100)}%`;
  }

  function setComparePreviewMode(on) {
    comparePreviewMode = !!(on && baselinePreviewDataUrl && lastRawRenderCanvas);
    rhdCompareBtn.classList.toggle('btn-on', comparePreviewMode);
    if (comparePreviewMode) {
      rhdCanvas.classList.add('hidden');
      rhdPreviewImg.src = baselinePreviewDataUrl;
      rhdPreviewImg.classList.remove('hidden');
      rhdStageBadge.textContent = 'VISTA PREVIA 3D';
      rhdStageBadge.classList.add('is-preview');
      rhdCompareBtn.textContent = 'Ver Render ArchViz';
    } else {
      rhdPreviewImg.classList.add('hidden');
      if (lastRawRenderCanvas) {
        rhdCanvas.classList.remove('hidden');
      }
      rhdStageBadge.textContent = 'RENDER ARCHVIZ';
      rhdStageBadge.classList.remove('is-preview');
      rhdCompareBtn.textContent = 'Comparar con Vista Previa';
    }
  }

  function regradeStudioOutput() {
    if (!lastRawRenderCanvas) return;
    applyStudioGrade(lastRawRenderCanvas, rhdCanvas, currentStudioGrade);
    if (comparePreviewMode) {
      setComparePreviewMode(false);
    }
  }

  async function runHdRender(opts = {}) {
    if (studioRenderer.isRendering()) return null;

    if (opts.quality) selectedStudioQuality = opts.quality;
    if (opts.dof) selectedStudioDof = opts.dof;
    syncStudioChoicePills();

    document.getElementById('pop-light').classList.add('hidden');
    document.getElementById('pop-xray').classList.add('hidden');
    rhdModal.classList.remove('hidden');

    comparePreviewMode = false;
    rhdCompareBtn.classList.remove('btn-on');
    rhdCompareBtn.textContent = 'Comparar con Vista Previa';
    rhdCompareBtn.disabled = true;
    rhdDlBtn.disabled = true;
    rhdGradePanel.classList.add('hidden');

    rhdRunBtn.textContent = 'Cancelar';
    rhdRunBtn.classList.add('danger');
    rhdProgFill.style.width = '3%';
    rhdStatusEl.textContent = 'Capturando vista previa base y preparando estudio ArchViz...';
    rhdMetaEl.textContent = 'Renderizando...';
    rhdCanvas.classList.add('hidden');
    rhdStageBadge.textContent = 'RENDERIZANDO...';
    rhdStageBadge.classList.remove('is-preview');

    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 24)));

    let result = null;
    try {
      // Capture clean interactive baseline frame with overlays hidden for instant A/B compare
      setStudioOverlayVisibility(false);
      arch.updateSmartCutaway(true);
      syncClosetDoorAutoHide();
      shadowDirty = true;
      renderFrameNow();
      baselinePreviewDataUrl = renderer.domElement.toDataURL('image/png');
      rhdPreviewImg.src = baselinePreviewDataUrl;
      rhdPreviewImg.classList.remove('hidden');

      result = await studioRenderer.renderStill({
        quality: selectedStudioQuality,
        dof: selectedStudioDof,
        onProgress: ({ progress, message }) => {
          const pct = Math.max(3, Math.min(100, Math.round((progress || 0) * 100)));
          rhdProgFill.style.width = `${pct}%`;
          if (message) rhdStatusEl.textContent = message;
        },
        onPreviewFrame: ({ previewDataUrl, sample, totalSamples }) => {
          if (previewDataUrl) {
            rhdPreviewImg.src = previewDataUrl;
            rhdPreviewImg.classList.remove('hidden');
          }
          rhdStageBadge.textContent = `CONVERGIENDO ${sample}/${totalSamples}`;
        }
      });
    } finally {
      setStudioOverlayVisibility(true);
      rhdRunBtn.textContent = 'Renderizar';
      rhdRunBtn.classList.remove('danger');
      lastVpW = 0;
      lastCompW = 0;
      syncViewport();
      shadowDirty = true;
      requestRender(4, true, false);
    }

    if (result && !result.cancelled && result.rawCanvas) {
      lastRawRenderCanvas = result.rawCanvas;
      applyStudioGrade(lastRawRenderCanvas, rhdCanvas, currentStudioGrade);
      syncStudioGradeUI();

      rhdPreviewImg.classList.add('hidden');
      rhdCanvas.classList.remove('hidden');
      rhdStageBadge.textContent = 'RENDER ARCHVIZ';
      rhdStageBadge.classList.remove('is-preview');
      rhdGradePanel.classList.remove('hidden');
      rhdCompareBtn.disabled = !baselinePreviewDataUrl;
      rhdDlBtn.disabled = false;
      rhdProgFill.style.width = '100%';
      rhdMetaEl.textContent = `${result.width}×${result.height} px · ${result.samples}x · ${(result.elapsedMs / 1000).toFixed(1)}s · ${Math.round(camera.fov)}°`;
      rhdStatusEl.textContent = `Render ArchViz listo (${result.width}×${result.height} px · ${result.samples} muestras · ${(result.elapsedMs / 1000).toFixed(1)}s)`;

      const dataUrl = rhdCanvas.toDataURL('image/png');
      return {
        width: result.width,
        height: result.height,
        samples: result.samples,
        elapsedMs: result.elapsedMs,
        dataUrlLength: dataUrl.length
      };
    }

    rhdStatusEl.textContent = 'Render cancelado';
    rhdMetaEl.textContent = lastRawRenderCanvas ? rhdMetaEl.textContent : 'Cancelado';
    if (lastRawRenderCanvas) {
      rhdPreviewImg.classList.add('hidden');
      rhdCanvas.classList.remove('hidden');
      rhdStageBadge.textContent = 'RENDER ARCHVIZ';
      rhdGradePanel.classList.remove('hidden');
      rhdCompareBtn.disabled = !baselinePreviewDataUrl;
      rhdDlBtn.disabled = false;
    } else {
      rhdStageBadge.textContent = 'VISTA PREVIA 3D';
      rhdStageBadge.classList.add('is-preview');
    }

    return {
      cancelled: true,
      width: 0,
      height: 0,
      samples: result?.samples || 0,
      elapsedMs: result?.elapsedMs || 0,
      dataUrlLength: 0
    };
  }

  document.getElementById('btn-render-hd').addEventListener('click', () => {
    runHdRender({ quality: selectedStudioQuality, dof: selectedStudioDof });
  });
  document.querySelectorAll('.rhd-qual-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (studioRenderer.isRendering()) return;
      selectedStudioQuality = btn.dataset.rhdQual || 'studio';
      syncStudioChoicePills();
    });
  });
  document.querySelectorAll('.rhd-dof-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (studioRenderer.isRendering()) return;
      selectedStudioDof = btn.dataset.rhdDof || 'sharp';
      syncStudioChoicePills();
    });
  });
  rhdRunBtn.addEventListener('click', () => {
    if (studioRenderer.isRendering()) {
      studioRenderer.cancel();
      rhdStatusEl.textContent = 'Cancelando render...';
    } else {
      runHdRender({ quality: selectedStudioQuality, dof: selectedStudioDof });
    }
  });
  document.querySelectorAll('.rhd-look-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentStudioGrade.look = btn.dataset.look || 'natural';
      syncStudioGradeUI();
      regradeStudioOutput();
    });
  });
  document.getElementById('btn-render-hd-grade-reset').addEventListener('click', () => {
    currentStudioGrade = { ...STUDIO_GRADE_DEFAULTS };
    syncStudioGradeUI();
    regradeStudioOutput();
  });
  const bindGradeSlider = (id, key) => {
    document.getElementById(id).addEventListener('input', (e) => {
      currentStudioGrade[key] = parseFloat(e.target.value);
      syncStudioGradeUI();
      regradeStudioOutput();
    });
  };
  bindGradeSlider('rng-rhd-exp', 'exposure');
  bindGradeSlider('rng-rhd-warm', 'warmth');
  bindGradeSlider('rng-rhd-con', 'contrast');
  bindGradeSlider('rng-rhd-vig', 'vignette');
  bindGradeSlider('rng-rhd-sharp', 'sharpness');

  rhdCompareBtn.addEventListener('click', () => {
    setComparePreviewMode(!comparePreviewMode);
  });
  document.getElementById('btn-render-hd-close').addEventListener('click', () => {
    studioRenderer.cancel();
    rhdModal.classList.add('hidden');
  });
  rhdModal.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      studioRenderer.cancel();
      rhdModal.classList.add('hidden');
    }
  });
  rhdDlBtn.addEventListener('click', () => {
    if (!lastRawRenderCanvas || rhdCanvas.width <= 0) return;
    const a = document.createElement('a');
    a.download = `mi_cuarto_archviz_${currentStudioGrade.look}_${Date.now()}.png`;
    a.href = rhdCanvas.toDataURL('image/png');
    a.click();
    showToast('Render ArchViz Ultra HD descargado');
  });
  syncStudioGradeUI();

  // Selection Inspector Controls (Fase 5: Lock, Auto-Center, Auto-Stack, Fixed Custom Duplicate)
  function toggleLockSelected() {
    if (!selectedItem) return;
    selectedItem.locked = !selectedItem.locked;
    updateSelectedHUD();
    requestRender(3);
    showToast(selectedItem.locked ? `${selectedItem.name} bloqueado 🔒` : `${selectedItem.name} desbloqueado`);
  }
  document.getElementById('btn-lock').addEventListener('click', toggleLockSelected);

  document.getElementById('btn-center-wall').addEventListener('click', () => {
    if (!selectedItem) return;
    if (selectedItem.locked) { showToast('Objeto bloqueado'); return; }
    pushUndoSnapshot();
    const pos = selectedItem.group.position;
    const near = findNearestWallSegment(pos.x, pos.z, {
      onlyClosetMouth: !!selectedItem.closetOnlySnap,
      allowClosetMouth: !!selectedItem.closetOnlySnap
    });
    if (near && near.seg) {
      // Special smart rule: if near back_bed wall and bed is visible, center over bed!
      if (near.seg.id === 'back_bed' && bedItem.group.visible && selectedItem !== bedItem) {
        const cx = bedItem.group.position.x;
        const cz = selectedItem.wallMount ? selectedItem.d / 2 + 0.5 : pos.z;
        moveItemTo(selectedItem, cx, cz);
        showToast('Centrado sobre la cama');
      } else {
        const mx = (near.seg.a.x + near.seg.b.x) / 2 + near.seg.nx * (selectedItem.d / 2 + 0.5);
        const mz = (near.seg.a.z + near.seg.b.z) / 2 + near.seg.nz * (selectedItem.d / 2 + 0.5);
        moveItemTo(selectedItem, mx, mz);
        showToast('Centrado en este tramo de pared');
      }
      updateSelectedHUD();
      syncAllLights();
      arch.markFloorReflectorDirty();
      refreshSpatialAnalytics();
      requestRender(6, true, false);
    }
  });

  document.getElementById('btn-auto-stack').addEventListener('click', (e) => {
    autoStackEnabled = !autoStackEnabled;
    e.currentTarget.classList.toggle('btn-on', autoStackEnabled);
    showToast(autoStackEnabled ? 'Auto-apoyo en superficies activo' : 'Altura Y manual');
  });

  function rotateSelected(deltaRad, absoluteDeg) {
    if (!selectedItem) return;
    if (selectedItem.locked) { showToast('Objeto bloqueado'); return; }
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
    syncAllLights();
    arch.markFloorReflectorDirty();
    updateSelectedHUD();
    refreshSpatialAnalytics();
    requestRender(6, true);
  }

  document.getElementById('rot-m45').addEventListener('click', () => rotateSelected(-Math.PI / 4));
  document.getElementById('rot-p45').addEventListener('click', () => rotateSelected(Math.PI / 4));
  document.getElementById('rot-90').addEventListener('click', () => rotateSelected(Math.PI / 2));
  document.getElementById('rng-rot').addEventListener('input', (e) => rotateSelected(0, parseFloat(e.target.value)));

  document.getElementById('btn-wall-snap').addEventListener('click', () => {
    if (!selectedItem) return;
    if (selectedItem.locked) { showToast('Objeto bloqueado'); return; }
    pushUndoSnapshot();
    const snapped = snapToNearestWall(
      selectedItem.group.position.x,
      selectedItem.group.position.z,
      selectedItem.w,
      selectedItem.d,
      {
        onlyClosetMouth: !!selectedItem.closetOnlySnap,
        allowClosetMouth: !!selectedItem.closetOnlySnap || selectedItem.catalogType === 'cortina'
      }
    );
    selectedItem.group.position.x = snapped.x;
    selectedItem.group.position.z = snapped.z;
    selectedItem.group.rotation.y = snapped.rotY;
    syncAllLights();
    arch.markFloorReflectorDirty();
    updateSelectedHUD();
    refreshSpatialAnalytics();
    requestRender(6, true);
    showToast('Pegado a pared');
  });

  document.getElementById('rng-elev').addEventListener('input', (e) => {
    if (!selectedItem || selectedItem.locked) return;
    const yVal = parseFloat(e.target.value);
    selectedItem.group.position.y = yVal;
    document.getElementById('val-elev').textContent = `${Math.round(yVal)} cm`;
    selBoxHelper.setFromObject(selectedItem.group);
    syncAllLights();
    arch.markFloorReflectorDirty();
    spatialOverlays.analyzeRoom(movableItems);
    requestRender(5, true);
  });

  document.getElementById('btn-edit-dims').addEventListener('click', () => {
    document.getElementById('box-edit-dims').classList.toggle('hidden');
  });

  document.getElementById('btn-apply-dims').addEventListener('click', () => {
    if (!selectedItem) return;
    if (selectedItem.locked) { showToast('Objeto bloqueado'); return; }
    pushUndoSnapshot();
    const nw = Math.max(5, Math.min(220, parseFloat(document.getElementById('edit-w').value) || selectedItem.w));
    const nd = Math.max(2, Math.min(220, parseFloat(document.getElementById('edit-d').value) || selectedItem.d));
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
    syncAllLights();
    arch.markFloorReflectorDirty();
    updateSelectedHUD();
    refreshSpatialAnalytics();
    requestRender(6, true, false);
    showToast(`Medidas: ${Math.round(nw)}×${Math.round(nd)}×${Math.round(nh)} cm`);
  });

  // Fixed Duplicate: preserves custom_items.js builders, parametric shapes, custom images & closet doorOpen!
  document.getElementById('btn-dup').addEventListener('click', () => {
    if (!selectedItem) return;
    pushUndoSnapshot();
    const customDef = customCatalogItems.find((c) => c.id === selectedItem.catalogType);
    const spawnType = customDef ? 'custom' : (selectedItem.catalogType || 'custom');
    const item = spawnCatalogItem(spawnType, {
      name: selectedItem.name,
      w: selectedItem.w,
      d: selectedItem.d,
      h: selectedItem.h,
      x: selectedItem.group.position.x + 18,
      y: selectedItem.group.position.y,
      z: selectedItem.group.position.z + 18,
      rotY: selectedItem.group.rotation.y,
      color: selectedItem.finishColor || '#e2d9c8',
      artStyle: selectedItem.artStyle || undefined,
      rugStyle: selectedItem.rugStyle || undefined,
      shape: selectedItem.customShape || undefined,
      levels: selectedItem.levels || undefined,
      doorOpen: selectedItem.isClosetDoor ? (selectedItem.doorOpen || 0) : undefined,
      doorOpenLeft: selectedItem.isClosetDoor ? (selectedItem.doorOpenLeft || 0) : undefined,
      doorOpenRight: selectedItem.isClosetDoor ? (selectedItem.doorOpenRight || 0) : undefined,
      customImageData: selectedItem.customImageData || undefined,
      onImageLoaded: () => {
        vault.syncLinkedMaterials();
        requestRender(4);
      },
      elevatable: selectedItem.elevatable,
      wallMount: selectedItem.wallMount,
      builder: customDef ? customDef.builder : undefined
    });
    if (customDef) item.catalogType = customDef.id;
    vault.syncLinkedMaterials();
    syncAllLights();
    mirrorPortal.markMovablesDirty();
    arch.markFloorReflectorDirty();
    selectItem(item);
    refreshSpatialAnalytics();
    requestRender(6, true, false);
    showToast('Objeto duplicado');
  });

  document.getElementById('btn-del').addEventListener('click', deleteSelectedItem);
  document.getElementById('btn-sel-close').addEventListener('click', () => selectItem(null));

  // Parametric Quick-Builder Add Button
  document.getElementById('btn-c-add').addEventListener('click', () => {
    pushUndoSnapshot();
    const shape = document.getElementById('c-shape').value || 'box';
    const name = document.getElementById('c-name').value.trim() || 'Mueble';
    const w = Math.max(5, Math.min(220, parseFloat(document.getElementById('c-w').value) || 60));
    const d = Math.max(2, Math.min(220, parseFloat(document.getElementById('c-d').value) || 40));
    const h = Math.max(2, Math.min(230, parseFloat(document.getElementById('c-h').value) || 75));
    const levels = Math.max(2, Math.min(8, parseInt(document.getElementById('c-levels').value, 10) || 4));
    const color = document.getElementById('c-col').value;
    const isWallShape = shape === 'floating_ledge' || shape === 'photo_frame' || shape === 'led_strip';
    const item = spawnCatalogItem('custom', {
      shape,
      levels,
      name,
      w,
      d,
      h,
      y: isWallShape ? 120 : 0,
      color,
      elevatable: true,
      wallMount: isWallShape
    });
    syncAllLights();
    mirrorPortal.markMovablesDirty();
    arch.markFloorReflectorDirty();
    setDockMode('move');
    selectItem(item);
    refreshSpatialAnalytics();
    requestRender(6, true, false);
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

  // Save Named Project Slot
  document.getElementById('btn-save-idea').addEventListener('click', () => {
    const inp = document.getElementById('inp-project-name');
    const title = (inp.value || '').trim() || `Idea ${loadSavedProjectsList().length + 1}`;
    currentProjectName = title;
    const list = loadSavedProjectsList();
    const entry = {
      id: 'proj_' + Date.now(),
      name: title,
      savedAt: new Date().toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
      data: exportRoomState()
    };
    const existIdx = list.findIndex((p) => p.name.toLowerCase() === title.toLowerCase());
    if (existIdx >= 0) list[existIdx] = entry;
    else list.unshift(entry);
    saveProjectsList(list.slice(0, 15));
    inp.value = '';
    renderSavedProjectsUI();
    showToast(`Guardado: ${title}`);
  });

  // JSON Export & Import (+ Drag-and-Drop JSON anywhere on window!)
  document.getElementById('btn-export-json').addEventListener('click', () => {
    const json = JSON.stringify(exportRoomState(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mi_cuarto_${currentProjectName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`;
    a.click();
    showToast('JSON descargado');
  });

  const jsonInput = document.getElementById('input-import-json');
  function importJsonText(text) {
    try {
      const parsed = JSON.parse(text);
      pushUndoSnapshot();
      restoreRoomState(parsed);
      showToast('Diseño JSON importado ✓');
    } catch (err) {
      showToast('Archivo JSON inválido');
    }
  }
  document.getElementById('btn-import-json').addEventListener('click', () => jsonInput.click());
  jsonInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => importJsonText(String(reader.result || ''));
    reader.readAsText(file);
  });

  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    document.body.classList.add('drag-over');
  });
  window.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null) document.body.classList.remove('drag-over');
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = () => importJsonText(String(reader.result || ''));
      reader.readAsText(file);
    } else if (file.type.startsWith('image/') && selectedItem && selectedItem.setCustomImage) {
      const reader = new FileReader();
      reader.onload = () => {
        pushUndoSnapshot();
        selectedItem.setCustomImage(String(reader.result || ''), () => {
          vault.syncLinkedMaterials();
          requestRender(5);
          showToast(`Imagen soltada en ${selectedItem.name}`);
        });
      };
      reader.readAsDataURL(file);
    }
  });

  // ===========================================================================
  // 11. LIVE POLYGON-ACCURATE CLEARANCES, LABELS & MAIN ANIMATION LOOP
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

    // Polygon-accurate clearances against WALKABLE_POLY (respects entrance column & diagonal front!)
    const clr = computeBoxWallClearances(box.min.x, box.max.x, box.min.z, box.max.z, center.x, center.z);
    let p1X, p2X, cmX;
    if (clr.dLeft <= clr.dRight) {
      p1X = new THREE.Vector3(clr.leftPt.x, yLine, center.z);
      p2X = new THREE.Vector3(box.min.x, yLine, center.z);
      cmX = Math.round(clr.dLeft);
    } else {
      p1X = new THREE.Vector3(box.max.x, yLine, center.z);
      p2X = new THREE.Vector3(clr.rightPt.x, yLine, center.z);
      cmX = Math.round(clr.dRight);
    }
    clearLineX.geometry.setFromPoints([p1X, p2X]);
    clearLineX.visible = cmX > 0;
    tagClearX.classList.toggle('hidden', cmX <= 0);
    if (cmX > 0) {
      tagClearX.textContent = `${cmX} cm`;
      projectToScreen(p1X.clone().add(p2X).multiplyScalar(0.5), tagClearX);
    }

    let p1Z, p2Z, cmZ;
    if (clr.dBack <= clr.dFront) {
      p1Z = new THREE.Vector3(center.x, yLine, clr.backPt.z);
      p2Z = new THREE.Vector3(center.x, yLine, box.min.z);
      cmZ = Math.round(clr.dBack);
    } else {
      p1Z = new THREE.Vector3(center.x, yLine, box.max.z);
      p2Z = new THREE.Vector3(center.x, yLine, clr.frontPt.z);
      cmZ = Math.round(clr.dFront);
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
  let frameCounter = 0;
  let lastMirrorDrawn = false;
  let lastRenderMs = 0;
  const _audioColor = new THREE.Color();

  function syncClosetDoorAutoHide() {
    const hidden = !!arch.isClosetHidden;
    for (let i = 0; i < movableItems.length; i++) {
      const m = movableItems[i];
      if (!m.isClosetDoor && m.catalogType !== 'cortina') continue;
      if (hidden) {
        if (m._userVisibleBeforeClosetHide === undefined) {
          m._userVisibleBeforeClosetHide = m.group.visible;
        }
        if (m.group.visible) m.group.visible = false;
      } else if (m._userVisibleBeforeClosetHide !== undefined) {
        m.group.visible = m._userVisibleBeforeClosetHide;
        delete m._userVisibleBeforeClosetHide;
      }
    }
  }

  window.__ROOM_PERF__ = {
    get quality() { return renderQuality; },
    get mirrorVisible() { return lastMirrorDrawn; },
    get frameCount() { return frameCounter; },
    get lastRenderMs() { return lastRenderMs; },
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get programs() { return renderer.info.programs ? renderer.info.programs.length : 0; },
    get cameraAspect() { return camera.aspect; },
    get cameraFov() { return camera.fov; },
    get isClosetHidden() { return arch.isClosetHidden; },
    get canvasSize() {
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        cssW: Math.round(rect.width * 100) / 100,
        cssH: Math.round(rect.height * 100) / 100,
        bufW: renderer.domElement.width,
        bufH: renderer.domElement.height,
        dpr: renderer.getPixelRatio()
      };
    },
    applyRenderMode: (m) => applyRenderMode(m),
    applyPreset: (p, silent = true) => applyPreset(p, silent),
    applyMood: (m) => applyMood(m),
    setCutawayMode: (m) => setCutawayMode(m),
    setFov: (deg) => setFov(deg),
    runHdRender: (opts = {}) => runHdRender(opts),
    getDeskSetup: () => ({ ...deskItem.deskSetup }),
    setDeskSetup: (patch) => {
      if (deskItem.setDeskSetup) deskItem.setDeskSetup(patch);
      vault.syncLinkedMaterials();
      arch.markFloorReflectorDirty();
      requestRender(6, true, false);
    },
    spawnCatalogItem: (type, opts) => {
      const item = spawnCatalogItem(type, opts);
      syncAllLights();
      mirrorPortal.markMovablesDirty();
      arch.markFloorReflectorDirty();
      syncDoorAndClosetUI();
      requestRender(6, true, false);
      return item;
    },
    setDoorOpen: (t) => setRoomDoorOpen(Math.round(t * 100)),
    setSurfaceFinish: (sid, patch) => {
      arch.setSurfaceFinish(sid, patch);
      vault.syncLinkedMaterials();
      requestRender(4, false, true);
    },
    getSurfaceState: () => arch.getSurfaceState(),
    analyzeRoom: () => spatialOverlays.analyzeRoom(movableItems),
    setXRay: (on) => { spatialOverlays.setXRayEnabled(on); refreshSpatialAnalytics(); requestRender(4); },
    setAcoustics: (on) => { spatialOverlays.setAcousticsEnabled(on); refreshSpatialAnalytics(); requestRender(4); },
    enterFirstPerson: (opts = {}) => { enterPlayMode(typeof opts === 'object' ? opts : { spawnOutside: opts !== 'inside' }); },
    exitFirstPerson: () => { fpCtrl.exit(); requestRender(4); },
    getFirstPersonState: () => fpCtrl.getState(),
    triggerFirstPersonInteract: (secondary = false) => fpCtrl.triggerPrimaryInteract(null, { secondary }),
    interactables,
    fpCtrl,
    camera,
    arch,
    movableItems,
    requestRender,
    getShoppingList: () => buildShoppingList(movableItems, arch.getSurfaceState(), userBomMeta),
    toggleSplitAB: () => splitComparator.toggle(),
    setCameraView: (camMode, instant = false) => {
      const btn = document.querySelector(`.cam-btn[data-cam="${camMode}"]`);
      if (btn) btn.click();
      if (instant && camCtrl.goalTarget && camCtrl.goalSpherical) {
        camCtrl.target.copy(camCtrl.goalTarget);
        camCtrl.spherical.copy(camCtrl.goalSpherical);
        camCtrl.goalTarget = null;
        camCtrl.goalSpherical = null;
        applyCameraSpherical();
        arch.updateSmartCutaway(true);
        syncClosetDoorAutoHide();
        requestRender(renderQuality === 'photo' ? 5 : 2, false, false);
      }
    },
    setCameraOrbit: (tx, ty, tz, radius, phi, theta) => {
      if (fpCtrl.isActive()) fpCtrl.exit();
      camCtrl.goalTarget = null;
      camCtrl.goalSpherical = null;
      camCtrl.target.set(tx, ty, tz);
      camCtrl.spherical.set(radius, phi, theta);
      applyCameraSpherical();
      arch.updateSmartCutaway(true);
      syncClosetDoorAutoHide();
      requestRender(renderQuality === 'photo' ? 5 : 2, false, false);
    },
    getDiagnostics: () => {
      scene.updateMatrixWorld(true);
      const rect = renderer.domElement.getBoundingClientRect();
      const box = new THREE.Box3();
      const subBox = new THREE.Box3();
      const items = movableItems
        .filter((m) => m.group.visible)
        .map((m) => {
          box.makeEmpty();
          m.group.traverse((child) => {
            if (!child.visible || !child.geometry || (child.userData && child.userData.isContactShadow)) return;
            subBox.setFromObject(child);
            box.union(subBox);
          });
          return {
            id: m.id,
            catalogType: m.catalogType || null,
            name: m.name,
            isRug: !!m.isRug,
            wallMount: !!m.wallMount,
            elevatable: !!m.elevatable,
            locked: !!m.locked,
            min: [Math.round(box.min.x * 10) / 10, Math.round(box.min.y * 10) / 10, Math.round(box.min.z * 10) / 10],
            max: [Math.round(box.max.x * 10) / 10, Math.round(box.max.y * 10) / 10, Math.round(box.max.z * 10) / 10]
          };
        });
      return {
        quality: renderQuality,
        cameraAspect: camera.aspect,
        cssAspect: rect.height > 0 ? rect.width / rect.height : 0,
        bufAspect: renderer.domElement.height > 0 ? renderer.domElement.width / renderer.domElement.height : 0,
        cssW: rect.width,
        cssH: rect.height,
        bufW: renderer.domElement.width,
        bufH: renderer.domElement.height,
        metrics: spatialOverlays.getLastMetrics(),
        items
      };
    }
  };

  let lastIdleMirrorMs = 0;

  function animate() {
    requestAnimationFrame(animate);
    if (studioRenderer.isRendering()) return;

    const now = performance.now();
    const dt = Math.min(0.35, Math.max(0.008, (now - lastMs) / 1000));
    lastMs = now;

    let camMoving = false;
    if (fpCtrl.isActive()) {
      camMoving = fpCtrl.update(dt);
    } else if (camCtrl.goalTarget && camCtrl.goalSpherical) {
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
        renderBudget = Math.max(renderBudget, renderQuality === 'photo' ? 3 : 1);
      }
    }

    // Audio-Reactive Vibe modulation (only runs when user starts Lo-Fi or Mic!)
    let vibeRunning = false;
    let audioEnergy = 0.25;
    if (audioVibe.getMode() !== 'off') {
      vibeRunning = true;
      const s = audioVibe.sample();
      if (s.active) {
        audioEnergy = s.energy || 0.25;
        const boost = 0.72 + s.bass * 1.15 + s.energy * 0.45;
        movableItems.forEach((m) => {
          if (m.hasLight) m.audioBoost = boost;
        });
        if (deskItem.accentLights) {
          _audioColor.setHSL(s.pulseHue, 0.75, 0.58);
          deskItem.accentLights.forEach((l) => {
            l.intensity = (l.userData.nominalIntensity || 44) * (0.75 + s.mid * 0.9);
            if (currentMood === 'rgb') l.color.copy(_audioColor);
          });
        }
        syncAllLights();
      }
    }

    // Interactive spring animations (door swing, closet slides, AC flap, PC/TV live screens, liminal house)
    const fpStateNow = fpCtrl.isActive() ? fpCtrl.getState() : null;
    const intMoving = interactables.update(dt, audioEnergy, fpStateNow);

    // Sync Radiohead Kid A Mnesia stylized mirror avatar, zero-recompile room darkness, floorReflector culling & 3D spatial audio
    let mirrorAvatarActive = false;
    const skipMirrorPass = !!(fpStateNow && (fpStateNow.pos.x > 240 || fpStateNow.pos.x < -60 || fpStateNow.pos.z > 372));
    if (fpStateNow) {
      const hLive = interactables.getHouseLiveState();
      const bedDoorOpenNow = interactables.getDoorOpen();
      const isNight = currentMood === 'noche';
      const isPhotoNow = renderQuality === 'photo';

      // Hide bedroom planar floorReflector mesh when outside bedroom (pure mesh visibility -> 0 shader recompiles, saves full render pass!)
      if (arch.floorReflector) {
        arch.floorReflector.visible = isPhotoNow && !skipMirrorPass;
      }

      // Warm yellowish Sala-curtain corridor bounce & bedroom under-door light leak (intensity-only -> 0 shader recompiles!)
      const spill = arch.house?.getHallwaySpill?.() || { bounceIntensity: 14, leakStrength: 0.35, hex: '#d8a956', nightMode: isNight };
      arch.setHallwayBounce(spill.bounceIntensity, spill.hex);

      const bedLightsOn = ceilingLightsRig.some((r) => r.fixture.enabled);
      const hLights = arch.house?.getLightsState?.() || {};
      const inBedroom = fpStateNow.zone === 'bedroom';
      const inBathroom = fpStateNow.zone === 'bathroom';
      const litBedroom = inBedroom && bedLightsOn;
      const sealedDarkBedroom = inBedroom && !bedLightsOn && bedDoorOpenNow < 0.08;
      const openDarkBedroom = inBedroom && !bedLightsOn && bedDoorOpenNow >= 0.08;
      const sealedDarkBath = inBathroom && !hLights.bath && hLive.bathDoorOpen < 0.08;

      // Under-door sliver of hallway light seeping beneath our closed bedroom door when dark
      const bedLeak = (!bedLightsOn && bedDoorOpenNow < 0.14)
        ? (1 - bedDoorOpenNow / 0.14) * spill.leakStrength
        : 0;
      arch.setBedroomUnderDoorLeak(bedLeak, spill.hex);

      // Zoned Play Mode Ambient & Radiosity modulation (pure uniform float updates -> ZERO shader recompiles!)
      let targetHemi = isNight ? 0.008 : 0.024;
      let targetBounce = isNight ? 0.0 : 0.005;
      let targetTransom = 0.0;
      let targetEnv = isNight ? 0.008 : 0.024;
      let targetLofiHemi = isNight ? 0.020 : 0.072;
      let targetLofiKey = isNight ? 0.004 : 0.022;
      let targetFogDens = isNight ? 0.00020 : 0.00024;
      let targetPresence = 0.0;

      if (litBedroom) {
        // Full bright interior radiosity inside our lit white bedroom (eliminates dark corners & muddy hallway fog!)
        const eff = Math.min(1.25, Math.max(0.28, lastAvgCeilingEff));
        targetHemi = (isNight ? 0.16 : (currentMood === 'calido' ? 0.38 : (currentMood === 'rgb' ? 0.30 : 0.48))) * eff;
        targetBounce = (isNight ? 0.06 : (currentMood === 'calido' ? 0.20 : (currentMood === 'rgb' ? 0.14 : 0.28))) * eff;
        targetTransom = (isNight ? 0.05 : 0.20) * eff;
        targetEnv = (isNight ? 0.18 : 0.42) * eff;
        targetLofiHemi = (isNight ? 0.44 : 0.88) * eff;
        targetLofiKey = (isNight ? 0.32 : 0.78) * eff;
        targetFogDens = 0.0;
        targetPresence = 1.0;
      } else if (sealedDarkBedroom || sealedDarkBath) {
        // Sealed dark room with door closed & lights OFF -> nearly pitch black (only thin under-door crack + PC LEDs!)
        targetHemi = 0.0035;
        targetBounce = 0.0;
        targetEnv = 0.004;
        targetLofiHemi = 0.011;
        targetLofiKey = 0.002;
        targetFogDens = 0.0;
      } else if (openDarkBedroom) {
        // Dark bedroom with door open -> deep shadowed room, subtle dim spill from doorway
        const doorSpillFrac = Math.min(1, bedDoorOpenNow) * (isNight ? 0.25 : 0.65);
        targetHemi = 0.005 + doorSpillFrac * 0.014;
        targetBounce = 0.0;
        targetEnv = 0.006 + doorSpillFrac * 0.012;
        targetLofiHemi = 0.016 + doorSpillFrac * 0.036;
        targetLofiKey = 0.003 + doorSpillFrac * 0.008;
        targetFogDens = 0.00014;
      }

      const ambAlpha = 1 - Math.exp(-9.0 * Math.min(0.1, dt));
      if (
        Math.abs(targetHemi - hemiLight.intensity) > 0.0004 ||
        Math.abs(targetLofiHemi - lofiHemi.intensity) > 0.0008 ||
        Math.abs(targetPresence - playBedroomPresence) > 0.002
      ) {
        hemiLight.intensity += (targetHemi - hemiLight.intensity) * ambAlpha;
        floorBounceLight.intensity += (targetBounce - floorBounceLight.intensity) * ambAlpha;
        transomFill.intensity += (targetTransom - transomFill.intensity) * ambAlpha;
        scene.environmentIntensity += (targetEnv - scene.environmentIntensity) * ambAlpha;
        lofiHemi.intensity += (targetLofiHemi - lofiHemi.intensity) * ambAlpha;
        lofiKeyDir.intensity += (targetLofiKey - lofiKeyDir.intensity) * ambAlpha;
        playBedroomPresence += (targetPresence - playBedroomPresence) * ambAlpha;
        if (scene.fog) scene.fog.density += (targetFogDens - scene.fog.density) * ambAlpha;
        renderBudget = Math.max(renderBudget, 1);
      } else {
        hemiLight.intensity = targetHemi;
        floorBounceLight.intensity = targetBounce;
        transomFill.intensity = targetTransom;
        scene.environmentIntensity = targetEnv;
        lofiHemi.intensity = targetLofiHemi;
        lofiKeyDir.intensity = targetLofiKey;
        playBedroomPresence = targetPresence;
        if (scene.fog) scene.fog.density = targetFogDens;
      }

      const houseSkyHex = isNight ? '#3a4a66' : '#e0c696';
      const houseGndHex = isNight ? '#0e121a' : '#4a3d2a';
      hemiLight.color.set(houseSkyHex).lerp(_blendedLedCol, playBedroomPresence);
      _tmpLedCol.copy(_blendedLedCol).multiplyScalar(0.68);
      hemiLight.groundColor.set(houseGndHex).lerp(_tmpLedCol, playBedroomPresence);
      floorBounceLight.color.copy(_blendedLedCol);
      transomFill.color.copy(_blendedLedCol);
      if (scene.fog) {
        scene.fog.color.set(isNight || sealedDarkBedroom || sealedDarkBath ? '#06070a' : '#181511');
      }

      interactiveAudio.updateSpatialAmbience({
        active: true,
        x: fpStateNow.pos.x,
        z: fpStateNow.pos.z,
        yaw: fpStateNow.yaw,
        zone: fpStateNow.zone,
        bedroomDoorOpen: bedDoorOpenNow,
        bathDoorOpen: hLive.bathDoorOpen,
        fridgeOpen: hLive.fridgeOpen,
        salaCurtainOpen: hLive.salaCurtainOpen,
        patioDoorOpen: hLive.patioDoorOpen,
        kitchenSinkOn: hLive.kitchenSinkOn,
        bathSinkOn: hLive.bathSinkOn,
        showerOn: hLive.showerOn,
        bateaFaucetOn: hLive.bateaFaucetOn,
        washerOn: hLive.washerOn,
        dt,
        timeSec: now * 0.001
      });

      const avatarPayload = {
        visible: true,
        x: fpStateNow.pos.x,
        y: fpStateNow.eyeHeight,
        z: fpStateNow.pos.z,
        yaw: fpStateNow.yaw,
        pitch: fpStateNow.pitch,
        posture: fpStateNow.posture,
        speed: Math.max(fpStateNow.speed, fpStateNow.chairSpeed),
        velX: fpStateNow.velX || 0,
        velZ: fpStateNow.velZ || 0,
        headBobPhase: fpStateNow.headBobPhase || 0,
        rockAng: fpStateNow.rockAng || 0,
        chairYaw: fpStateNow.chairYaw,
        chairSpeed: fpStateNow.chairSpeed || 0,
        timeSec: now * 0.001
      };
      fpPlayerBody.update(avatarPayload);
      if (!skipMirrorPass) {
        mirrorPortal.updatePlayerAvatar(avatarPayload);
        if (mirrorPortal.isMirrorVisible(camera)) {
          const idleIntervalMs = Math.max(45, lastRenderMs * 3.0);
          if (camMoving || intMoving || (now - lastIdleMirrorMs) >= idleIntervalMs) {
            mirrorAvatarActive = true;
            lastIdleMirrorMs = now;
          }
        }
      }
    }

    // Skip Design-Mode per-frame cutaway, clearances, and labels while walking in First-Person Play Mode!
    let cutMoving = false;
    if (!fpStateNow) {
      cutMoving = arch.updateSmartCutaway(false);
      syncClosetDoorAutoHide();
      if (cutMoving && n8aoPass && renderQuality === 'photo') n8aoPass.firstFrame();

      updateLiveClearances();

      if (cotasOn) {
        cotasTags.forEach(({ mid, el }) => projectToScreen(mid, el));
      }

      if (laserPts.length === 2) {
        projectToScreen(laserPts[0].clone().add(laserPts[1]).multiplyScalar(0.5), tagLaser);
      }

      notesManager.projectLabels(camera, container.clientWidth, container.clientHeight);
      if (spatialOverlays.isAcousticsEnabled() || spatialOverlays.isXRayEnabled()) {
        spatialOverlays.updateLabels(camera, container.clientWidth, container.clientHeight);
      }
    }

    const needsRender = camMoving || intMoving || mirrorAvatarActive || !!camCtrl.action || cutMoving || vibeRunning || renderBudget > 0 || shadowDirty;
    if (!needsRender) return;

    if (renderBudget > 0) renderBudget--;

    const t0 = performance.now();
    const isPhoto = renderQuality === 'photo';
    if (shadowDirty && isPhoto) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    } else if (!isPhoto) {
      shadowDirty = false;
    }

    const beautyTarget = isPhoto && composer && n8aoPass ? n8aoPass.beautyRenderTarget : null;
    lastMirrorDrawn = mirrorPortal.renderMainAndMirror(renderer, scene, beautyTarget, movableItems, skipMirrorPass);

    if (isPhoto && composer) {
      composer.render();
    }
    lastRenderMs = performance.now() - t0;
    frameCounter++;
  }

  applyPreset('actual', true);
  applyRenderMode(composer ? 'photo' : 'lofi');
  updateCeilingLightsIntensity();
  arch.updateSmartCutaway(true);
  syncClosetDoorAutoHide();
  syncAllLights();
  syncViewport();
  scheduleIBLRefresh(450);
  refreshSpatialAnalytics();
  requestRender(4, true, false);
  animate();
  window.addEventListener('load', syncViewport);
})();
