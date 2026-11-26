import * as THREE from 'three';
import { clampToRoomPolygon, snapToNearestWall, DESK_HEIGHT } from '../room/constants.js';
import { getSharedUnitPlane, mergeStaticGeometries } from '../room/optimizer.js';
import {
  makeWoodGrainPBR,
  makeRugPBR,
  makeWallArtTexture,
  makeSoftContactShadowTexture,
  getFabricWeaveNormalMap
} from '../room/textures.js';
import { makeRoundedRectShape, applyDataUrlTexture } from './core.js';

export const CATALOG = {
  wpc:         { cat: 'pared',   name: 'Listones WPC',     w: 60,  d: 3,   h: 230, y: 0,   color: '#b8895a', elevatable: true,  wallMount: true,  customizableFinish: true },
  cabecero:    { cat: 'pared',   name: 'Cabecero acolch.', w: 124, d: 5,   h: 92,  y: 26,  color: '#d8cfbf', elevatable: true,  wallMount: true,  customizableFinish: true },
  moldura:     { cat: 'pared',   name: 'Molduras pared',   w: 160, d: 2,   h: 96,  y: 56,  color: '#ece7dd', elevatable: true,  wallMount: true,  customizableFinish: true },
  galeria:     { cat: 'pared',   name: 'Tríptico pared',   w: 120, d: 3,   h: 46,  y: 112, color: '#8b5e3c', elevatable: true,  wallMount: true,  customizableFinish: true, isArt: true },
  repisa:      { cat: 'pared',   name: 'Repisa flotante',  w: 80,  d: 22,  h: 4,   y: 145, color: '#d4b48c', elevatable: true,  wallMount: true,  customizableFinish: true, isSurfaceSupport: true, surfaceTopOffset: 4 },
  cuadro:      { cat: 'pared',   name: 'Cuadro marco',     w: 50,  d: 3,   h: 70,  y: 118, color: '#1e2024', elevatable: true,  wallMount: true,  customizableFinish: true, isArt: true },
  pegboard:    { cat: 'pared',   name: 'Pegboard Skadis',  w: 76,  d: 3,   h: 56,  y: 118, color: '#f1f5f9', elevatable: true,  wallMount: true,  customizableFinish: true },
  panel:       { cat: 'pared',   name: 'Panel acústico',   w: 60,  d: 5,   h: 60,  y: 120, color: '#334155', elevatable: true,  wallMount: true,  customizableFinish: true },

  lampara:     { cat: 'luz',     name: 'Lámpara de pie',   w: 34,  d: 34,  h: 158, y: 0,   color: '#f5ead6', elevatable: false, wallMount: false, hasLight: true, customizableFinish: true },
  velador:     { cat: 'luz',     name: 'Lámpara hongo',    w: 24,  d: 24,  h: 34,  y: 52,  color: '#fbbf24', elevatable: true,  wallMount: false, hasLight: true, customizableFinish: true },
  aplique:     { cat: 'luz',     name: 'Aplique pared',    w: 14,  d: 11,  h: 26,  y: 120, color: '#ffcf87', elevatable: true,  wallMount: true,  hasLight: true, customizableFinish: true },
  ledbar:      { cat: 'luz',     name: 'Tira LED pared',   w: 120, d: 2.5, h: 3,   y: 92,  color: '#fb923c', elevatable: true,  wallMount: true,  hasLight: true, customizableFinish: true },

  mesanoche:   { cat: 'muebles', name: 'Nochero moderno',  w: 45,  d: 40,  h: 52,  y: 0,   color: '#d4b48c', elevatable: false, wallMount: false, customizableFinish: true, isSurfaceSupport: true, surfaceTopOffset: 52 },
  mesa_aux:    { cat: 'muebles', name: 'Mesa auxiliar',    w: 40,  d: 40,  h: 48,  y: 0,   color: '#c49a6c', elevatable: false, wallMount: false, customizableFinish: true, isSurfaceSupport: true, surfaceTopOffset: 48 },
  banca:       { cat: 'muebles', name: 'Banca pie cama',   w: 104, d: 36,  h: 44,  y: 0,   color: '#e8e2d5', elevatable: false, wallMount: false, customizableFinish: true, isSurfaceSupport: true, surfaceTopOffset: 44 },
  cajonera:    { cat: 'muebles', name: 'Cómoda 4 cajones', w: 80,  d: 45,  h: 85,  y: 0,   color: '#ebe6dc', elevatable: false, wallMount: false, customizableFinish: true, isSurfaceSupport: true, surfaceTopOffset: 85 },
  zapatero:    { cat: 'muebles', name: 'Zapatero 3 niv',   w: 75,  d: 28,  h: 60,  y: 0,   color: '#1e2024', elevatable: false, wallMount: false, customizableFinish: true, isSurfaceSupport: true, surfaceTopOffset: 60 },
  puff:        { cat: 'muebles', name: 'Puff bouclé',      w: 72,  d: 72,  h: 40,  y: 0,   color: '#ede8de', elevatable: false, wallMount: false, customizableFinish: true },
  cortina:                { cat: 'muebles', name: 'Cortina Clóset',     w: 153,   d: 8,   h: 230, y: 0,   color: '#eae5da', elevatable: false, wallMount: true,  customizableFinish: true, closetOnlySnap: true, defaultPos: { x: 3.5, z: 274.0, rotY: Math.PI / 2 } },
  closet_listones:        { cat: 'muebles', name: 'Clóset Listones',    w: 150, d: 4.4, h: 233, y: 0, color: '#b8895a', elevatable: false, wallMount: true, customizableFinish: true, isClosetDoor: true, closetOnlySnap: true, defaultPos: { x: 2.0, z: 274.0, rotY: Math.PI / 2 } },
  closet_vidrio:          { cat: 'muebles', name: 'Clóset Vidrio/Alum', w: 150, d: 4.4, h: 233, y: 0, color: '#1e2024', elevatable: false, wallMount: true, customizableFinish: true, isClosetDoor: true, closetOnlySnap: true, defaultPos: { x: 2.0, z: 274.0, rotY: Math.PI / 2 } },
  closet_liso:            { cat: 'muebles', name: 'Clóset Minimal',     w: 150, d: 4.4, h: 233, y: 0, color: '#ebe6dc', elevatable: false, wallMount: true, customizableFinish: true, isClosetDoor: true, closetOnlySnap: true, defaultPos: { x: 2.0, z: 274.0, rotY: Math.PI / 2 } },
  escritorio:             { cat: 'muebles', name: 'Mesa recta 80cm',    w: 120,   d: 60,  h: DESK_HEIGHT, y: 0, color: '#f4f0e6', elevatable: false, wallMount: false, customizableFinish: true, isSurfaceSupport: true, surfaceTopOffset: DESK_HEIGHT },

  alfombra:               { cat: 'deco',    name: 'Alfombra tejida',    w: 160,   d: 110, h: 1.5, y: 0,   color: '#ebe6dc', elevatable: false, wallMount: false, isRug: true, customizableFinish: true },
  planta:                 { cat: 'deco',    name: 'Planta Monstera',    w: 42,    d: 42,  h: 95,  y: 0,   color: '#f5f5f4', elevatable: false, wallMount: false, customizableFinish: true },
  sansevieria:            { cat: 'deco',    name: 'Sansevieria',        w: 28,    d: 28,  h: 72,  y: 0,   color: '#d6d3cd', elevatable: false, wallMount: false, customizableFinish: true },
  guitar_tele:            { cat: 'deco',    name: 'Telecaster pared',   w: 33,    d: 8,   h: 100, y: 104, color: '#e8a849', elevatable: true,  wallMount: true,  customizableFinish: true },
  guitar_fender_acustica: { cat: 'deco',    name: 'Fender Acústica',    w: 40,    d: 30,  h: 104, y: 0,   color: '#e7c294', elevatable: true,  wallMount: false, customizableFinish: true },
  guitar_acustica_pared:  { cat: 'deco',    name: 'Acústica pared',     w: 41,    d: 14,  h: 105, y: 108, color: '#c9884c', elevatable: true,  wallMount: true,  customizableFinish: true, defaultPos: { x: 110, y: 108, z: 7.5, rotY: 0 } }
};

export function getItemTopSurfaceY(item) {
  if (!item || !item.group) return 0;
  const scaleY = item.group.scale?.y ?? 1;
  const localTop = item.surfaceTopY !== undefined
    ? item.surfaceTopY * scaleY
    : (item.surfaceTopOffset !== undefined ? item.surfaceTopOffset * scaleY : item.h);
  return item.group.position.y + localTop;
}

export function createCatalogSpawner(registerMovable) {
  const contactShadowTex = makeSoftContactShadowTexture();
  const woodOak = makeWoodGrainPBR('#b8895a', 0.16, 1, 2);
  const fabricNormal = getFabricWeaveNormalMap();
  const instDummy = new THREE.Object3D();

  function addContactShadow(g, w, d, opacity = 0.34) {
    const m = new THREE.Mesh(
      getSharedUnitPlane(),
      new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity, depthWrite: false })
    );
    m.scale.set(w, d, 1);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.2;
    m.userData.cannotReceiveAO = true;
    m.userData.isContactShadow = true;
    m.userData.noFidelitySwap = true;
    m.userData.skipMirror = true;
    m.userData.skipReflectorLayer = true;
    g.add(m);
  }

  function spawnCatalogItem(type, customOpts = {}) {
    const cfg = CATALOG[type] || customOpts;
    const rawShape = customOpts.shape || customOpts.customShape || 'box';
    const customShape = rawShape === 'foto_marco' ? 'photo_frame' : rawShape;
    const levels = Math.max(2, Math.min(8, Math.round(Number(customOpts.levels) || 4)));

    const w = customOpts.w || cfg.w || 60;
    const d = customOpts.d || cfg.d || 40;
    const h = customOpts.h || cfg.h || 75;
    let y = customOpts.y !== undefined ? customOpts.y : (cfg.y || 0);
    const color = customOpts.color || cfg.color || '#e2d9c8';
    const g = new THREE.Group();

    let primaryMat = null;
    let lightConfig = null;
    let emissiveMat = null;
    let artScreenMat = null;
    let rugMat = null;
    let lightEnabled = true;

    let leftLeafGroup = null;
    let rightLeafGroup = null;
    let curtainMesh = null;
    let doorXL = 0;
    let doorXR = 0;
    let isClosetDoor = !!cfg.isClosetDoor;
    let closetOnlySnap = !!cfg.closetOnlySnap;
    let isArt = !!cfg.isArt;
    let hasLight = !!cfg.hasLight;
    let wallMount = customOpts.wallMount !== undefined ? customOpts.wallMount : !!cfg.wallMount;
    let elevatable = customOpts.elevatable !== undefined ? customOpts.elevatable : !!cfg.elevatable;
    let isSurfaceSupport = customOpts.isSurfaceSupport !== undefined ? !!customOpts.isSurfaceSupport : !!cfg.isSurfaceSupport;
    let surfaceTopOffset = customOpts.surfaceTopOffset !== undefined
      ? customOpts.surfaceTopOffset
      : (cfg.surfaceTopOffset !== undefined ? h * (cfg.surfaceTopOffset / (cfg.h || h)) : undefined);
    let surfaceTopY = customOpts.surfaceTopY !== undefined ? customOpts.surfaceTopY : surfaceTopOffset;

    // If an external custom Three.js builder is provided (from Antigravity custom_items.js)
    if (typeof customOpts.builder === 'function') {
      const built = customOpts.builder(THREE, { w, d, h, color, makeWoodGrainPBR, makeRoundedRectShape });
      if (built) {
        g.add(built.group || built);
        primaryMat = built.primaryMat || null;
        lightConfig = built.lightConfig || null;
        emissiveMat = built.emissiveMat || null;
      }
    } else if (type === 'wpc') {
      const feltMat = new THREE.MeshStandardMaterial({ color: '#14161b', roughness: 0.92 });
      const felt = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.8), feltMat);
      felt.position.set(0, h / 2, -d / 2 + 0.4);
      felt.receiveShadow = true;
      g.add(felt);

      primaryMat = new THREE.MeshStandardMaterial({
        color,
        map: woodOak.map,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.56,
        metalness: 0.03
      });
      const slatCount = Math.max(4, Math.round(w / 4.8));
      const pitch = w / slatCount;
      const slatW = pitch * 0.62;
      const slatGeo = new THREE.BoxGeometry(slatW, h, d - 0.8);
      const slatInst = new THREE.InstancedMesh(slatGeo, primaryMat, slatCount);
      slatInst.castShadow = true;
      slatInst.receiveShadow = true;
      for (let i = 0; i < slatCount; i++) {
        instDummy.position.set(-w / 2 + pitch * (i + 0.5), h / 2, 0.4);
        instDummy.rotation.set(0, 0, 0);
        instDummy.scale.set(1, 1, 1);
        instDummy.updateMatrix();
        slatInst.setMatrixAt(i, instDummy.matrix);
      }
      g.add(slatInst);
    } else if (type === 'cabecero') {
      const backFrame = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, 1.2),
        new THREE.MeshStandardMaterial({ color: '#1b1d23', roughness: 0.78 })
      );
      backFrame.position.set(0, h / 2, -d / 2 + 0.6);
      backFrame.receiveShadow = true;
      g.add(backFrame);

      primaryMat = new THREE.MeshStandardMaterial({
        color,
        normalMap: fabricNormal,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.88,
        metalness: 0.02
      });
      const panelCount = 7;
      const pw = (w - 3.6) / panelCount;
      const panelShape = makeRoundedRectShape(pw - 0.8, h - 2.4, 2.2);
      const panelGeo = new THREE.ExtrudeGeometry(panelShape, {
        depth: d - 2.2,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.6,
        bevelThickness: 0.8
      });
      const panelInst = new THREE.InstancedMesh(panelGeo, primaryMat, panelCount);
      panelInst.castShadow = true;
      panelInst.receiveShadow = true;
      for (let i = 0; i < panelCount; i++) {
        instDummy.position.set(-(w - 3.6) / 2 + pw * (i + 0.5), h / 2, -d / 2 + 1.2);
        instDummy.rotation.set(0, 0, 0);
        instDummy.scale.set(1, 1, 1);
        instDummy.updateMatrix();
        panelInst.setMatrixAt(i, instDummy.matrix);
      }
      g.add(panelInst);
    } else if (type === 'moldura') {
      primaryMat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.52,
        metalness: 0.02
      });
      const parts = [];
      const outerPad = 2.4;
      const panelGap = 14;
      const pW = (w - panelGap) / 2;
      const addRectFrame = (cx, cy, rw, rh, bar, depth) => {
        parts.push(
          { geo: new THREE.BoxGeometry(rw, bar, depth), pos: [cx, cy + rh / 2 - bar / 2, 0] },
          { geo: new THREE.BoxGeometry(rw, bar, depth), pos: [cx, cy - rh / 2 + bar / 2, 0] },
          { geo: new THREE.BoxGeometry(bar, rh - bar * 2, depth), pos: [cx - rw / 2 + bar / 2, cy, 0] },
          { geo: new THREE.BoxGeometry(bar, rh - bar * 2, depth), pos: [cx + rw / 2 - bar / 2, cy, 0] }
        );
      };
      [-w / 2 + pW / 2, w / 2 - pW / 2].forEach((cx) => {
        addRectFrame(cx, h / 2, pW, h, outerPad, d);
        addRectFrame(cx, h / 2, pW - 14, h - 14, 1.4, d * 0.7);
      });
      const moldMesh = new THREE.Mesh(mergeStaticGeometries(parts), primaryMat);
      moldMesh.castShadow = true;
      moldMesh.receiveShadow = true;
      g.add(moldMesh);
    } else if (type === 'galeria') {
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.44, metalness: 0.04 });
      const frameThick = 2.2;
      const divW = 1.6;
      const frameMesh = new THREE.Mesh(
        mergeStaticGeometries([
          { geo: new THREE.BoxGeometry(w, frameThick, d), pos: [0, h - frameThick / 2, 0] },
          { geo: new THREE.BoxGeometry(w, frameThick, d), pos: [0, frameThick / 2, 0] },
          { geo: new THREE.BoxGeometry(frameThick, h, d), pos: [-w / 2 + frameThick / 2, h / 2, 0] },
          { geo: new THREE.BoxGeometry(frameThick, h, d), pos: [w / 2 - frameThick / 2, h / 2, 0] },
          { geo: new THREE.BoxGeometry(divW, h - frameThick * 2, d * 0.85), pos: [-w / 6, h / 2, 0.1] },
          { geo: new THREE.BoxGeometry(divW, h - frameThick * 2, d * 0.85), pos: [w / 6, h / 2, 0.1] }
        ]),
        primaryMat
      );
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;

      artScreenMat = new THREE.MeshStandardMaterial({
        map: makeWallArtTexture(customOpts.artStyle || 'nordic_arch', true),
        roughness: 0.38
      });
      artScreenMat.userData.targetAspect = (w - frameThick * 2) / Math.max(1, h - frameThick * 2);
      const art = new THREE.Mesh(new THREE.PlaneGeometry(w - frameThick * 2, h - frameThick * 2), artScreenMat);
      art.position.set(0, h / 2, d * 0.22);

      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(w - frameThick * 2, h - frameThick * 2),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.10 })
      );
      glass.position.set(0, h / 2, d * 0.45);
      glass.userData.skipMirror = true;
      glass.userData.skipReflectorLayer = true;
      g.add(frameMesh, art, glass);
    } else if (type === 'repisa') {
      primaryMat = new THREE.MeshStandardMaterial({
        color,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughness: 0.36,
        metalness: 0.04
      });
      const shelfShape = makeRoundedRectShape(w, d, 1.5);
      const shelfGeo = new THREE.ExtrudeGeometry(shelfShape, { depth: h, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.2, bevelThickness: 0.2 });
      shelfGeo.rotateX(Math.PI / 2);
      const shelf = new THREE.Mesh(shelfGeo, primaryMat);
      shelf.position.y = h;
      shelf.castShadow = true;
      shelf.receiveShadow = true;
      g.add(shelf);

      // Subtle minimal decorative books + tiny ceramic vase on shelf
      const bookCols = ['#1e293b', '#94a3b8', '#c86d51'];
      bookCols.forEach((bc, idx) => {
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 19 - idx * 1.5, 14),
          new THREE.MeshStandardMaterial({ color: bc, roughness: 0.72 })
        );
        book.position.set(-w * 0.32 + idx * 3.6, h + (19 - idx * 1.5) / 2, 0);
        book.castShadow = true;
        book.userData.skipReflectorLayer = true;
        g.add(book);
      });
      const miniPot = new THREE.Mesh(
        new THREE.CylinderGeometry(3.6, 2.8, 7, 16),
        new THREE.MeshStandardMaterial({ color: '#f5f5f4', roughness: 0.4 })
      );
      miniPot.position.set(w * 0.28, h + 3.5, 1);
      miniPot.castShadow = true;
      miniPot.userData.skipReflectorLayer = true;
      const miniLeaf = new THREE.Mesh(
        new THREE.SphereGeometry(4.2, 12, 10),
        new THREE.MeshStandardMaterial({ color: '#2e6f40', roughness: 0.68 })
      );
      miniLeaf.position.set(w * 0.28, h + 8.5, 1);
      miniLeaf.userData.skipReflectorLayer = true;
      g.add(miniPot, miniLeaf);
    } else if (type === 'cuadro') {
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
      const frameThick = 2.4;
      const frameMesh = new THREE.Mesh(
        mergeStaticGeometries([
          { geo: new THREE.BoxGeometry(w, frameThick, d), pos: [0, h - frameThick / 2, 0] },
          { geo: new THREE.BoxGeometry(w, frameThick, d), pos: [0, frameThick / 2, 0] },
          { geo: new THREE.BoxGeometry(frameThick, h, d), pos: [-w / 2 + frameThick / 2, h / 2, 0] },
          { geo: new THREE.BoxGeometry(frameThick, h, d), pos: [w / 2 - frameThick / 2, h / 2, 0] }
        ]),
        primaryMat
      );
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;

      artScreenMat = new THREE.MeshStandardMaterial({
        map: makeWallArtTexture(customOpts.artStyle || 'bauhaus'),
        roughness: 0.38
      });
      artScreenMat.userData.targetAspect = (w - frameThick * 2) / Math.max(1, h - frameThick * 2);
      const art = new THREE.Mesh(new THREE.PlaneGeometry(w - frameThick * 2, h - frameThick * 2), artScreenMat);
      art.position.set(0, h / 2, d * 0.2);

      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(w - frameThick * 2, h - frameThick * 2),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.10 })
      );
      glass.position.set(0, h / 2, d * 0.45);
      glass.userData.skipMirror = true;
      glass.userData.skipReflectorLayer = true;
      g.add(frameMesh, art, glass);
    } else if (type === 'pegboard') {
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.48 });
      const boardShape = makeRoundedRectShape(w, h, 3);
      const boardGeo = new THREE.ExtrudeGeometry(boardShape, { depth: 1.2, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.2, bevelThickness: 0.2 });
      const board = new THREE.Mesh(boardGeo, primaryMat);
      board.position.set(0, h / 2, -0.4);
      board.castShadow = true;
      board.receiveShadow = true;
      g.add(board);

      const holeMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.8 });
      const holeCoords = [];
      for (let gx = -w * 0.38; gx <= w * 0.38; gx += 12) {
        for (let gy = 10; gy <= h - 10; gy += 12) {
          holeCoords.push([gx, gy]);
        }
      }
      if (holeCoords.length > 0) {
        const holeInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 3.2, 0.2), holeMat, holeCoords.length);
        holeInst.userData.skipMirror = true;
        holeInst.userData.skipReflectorLayer = true;
        holeCoords.forEach(([gx, gy], idx) => {
          instDummy.position.set(gx, gy, 0.9);
          instDummy.rotation.set(0, 0, 0);
          instDummy.scale.set(1, 1, 1);
          instDummy.updateMatrix();
          holeInst.setMatrixAt(idx, instDummy.matrix);
        });
        g.add(holeInst);
      }
      const tray = new THREE.Mesh(new THREE.BoxGeometry(28, 3, 9), primaryMat);
      tray.position.set(-16, 16, 5);
      tray.castShadow = true;
      g.add(tray);
    } else if (type === 'panel') {
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2.2), primaryMat);
      base.position.set(0, h / 2, -d / 2 + 1.1);
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);
      const ribs = 6;
      const rw = w / ribs;
      const ribInst = new THREE.InstancedMesh(new THREE.BoxGeometry(rw * 0.65, h - 2, d - 2.2), primaryMat, ribs);
      ribInst.castShadow = true;
      ribInst.receiveShadow = true;
      for (let i = 0; i < ribs; i++) {
        instDummy.position.set(-w / 2 + rw * (i + 0.5), h / 2, 0.8);
        instDummy.rotation.set(0, 0, 0);
        instDummy.scale.set(1, 1, 1);
        instDummy.updateMatrix();
        ribInst.setMatrixAt(i, instDummy.matrix);
      }
      g.add(ribInst);
    } else if (type === 'lampara') {
      addContactShadow(g, w + 10, d + 10, 0.35);
      const metalMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.35, metalness: 0.72 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.38, w * 0.42, 2.8, 24), metalMat);
      base.position.y = 1.4;
      base.castShadow = true;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, h - 28, 14), metalMat);
      pole.position.y = (h - 28) / 2 + 2.4;
      pole.castShadow = true;

      primaryMat = new THREE.MeshStandardMaterial({
        color,
        emissive: '#ffb74d',
        emissiveIntensity: 0.95,
        roughness: 0.65,
        side: THREE.DoubleSide
      });
      emissiveMat = primaryMat;
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.34, w * 0.48, 28, 28, 1, true), primaryMat);
      shade.position.y = h - 14;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(4.2, 16, 12),
        new THREE.MeshStandardMaterial({ color: '#fffbeb', emissive: '#ffdf9e', emissiveIntensity: 2.2 })
      );
      bulb.position.y = h - 15;
      bulb.userData.skipReflectorLayer = true;

      lightConfig = { color: '#ffcf87', intensity: 170, distance: 320, decay: 1.15, localPos: new THREE.Vector3(0, h - 14, 0) };
      g.add(base, pole, shade, bulb);
    } else if (type === 'velador') {
      addContactShadow(g, w + 4, d + 4, 0.25);
      const stemMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25, metalness: 0.4 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.26, w * 0.34, h * 0.56, 24), stemMat);
      base.position.y = h * 0.28;
      base.castShadow = true;
      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.15,
        roughness: 0.28,
        clearcoat: 0.4
      });
      emissiveMat = primaryMat;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(w * 0.5, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.58), primaryMat);
      dome.scale.set(1, 0.72, 1);
      dome.position.y = h * 0.58;
      lightConfig = { color, intensity: 115, distance: 240, decay: 1.15, localPos: new THREE.Vector3(0, h * 0.52, 0) };
      g.add(base, dome);
    } else if (type === 'aplique') {
      const brassMat = new THREE.MeshStandardMaterial({ color: '#b08d57', roughness: 0.34, metalness: 0.78 });
      const canopyMesh = new THREE.Mesh(
        mergeStaticGeometries([
          { geo: new THREE.CylinderGeometry(5.2, 5.2, 1.8, 20), pos: [0, h * 0.55, -d / 2 + 0.9], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.CylinderGeometry(0.9, 0.9, d * 0.55, 12), pos: [0, h * 0.55, -d / 2 + d * 0.32], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.CylinderGeometry(1.1, 1.1, h * 0.38, 12), pos: [0, h * 0.36, 0.8] },
          { geo: new THREE.CylinderGeometry(3.2, 6.2, 4.5, 20), pos: [0, h * 0.76, 0.8] }
        ]),
        brassMat
      );
      canopyMesh.castShadow = true;

      primaryMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.25,
        roughness: 0.35
      });
      emissiveMat = primaryMat;
      const globe = new THREE.Mesh(new THREE.SphereGeometry(5.2, 20, 14), primaryMat);
      globe.position.set(0, h * 0.54, 1.2);
      lightConfig = { color, intensity: 105, distance: 230, decay: 1.15, localPos: new THREE.Vector3(0, h * 0.50, 10) };
      g.add(canopyMesh, globe);
    } else if (type === 'ledbar') {
      const alu = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, 1.4),
        new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.4, metalness: 0.7 })
      );
      alu.position.set(0, h / 2, -0.4);
      primaryMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.9,
        roughness: 0.2
      });
      emissiveMat = primaryMat;
      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(w - 2, h * 0.75, 1.0), primaryMat);
      diffuser.position.set(0, h / 2, 0.6);
      lightConfig = { color, intensity: 135, distance: 260, decay: 1.15, localPos: new THREE.Vector3(0, h / 2, 12) };
      g.add(alu, diffuser);
    } else if (type === 'mesanoche') {
      addContactShadow(g, w + 8, d + 8, 0.36);
      primaryMat = new THREE.MeshStandardMaterial({
        color,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughness: 0.42,
        metalness: 0.03
      });
      const legH = 14;
      const bodyH = h - legH;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, d), primaryMat);
      body.position.y = legH + bodyH / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      const drawerLine = new THREE.Mesh(
        new THREE.BoxGeometry(w - 3, 0.6, 1.2),
        new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.6 })
      );
      drawerLine.position.set(0, legH + bodyH * 0.52, d / 2 - 0.3);
      const knob = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.1, 2.2, 14),
        new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.6, roughness: 0.3 })
      );
      knob.rotation.x = Math.PI / 2;
      knob.position.set(0, legH + bodyH * 0.76, d / 2 + 1.0);
      const legsMesh = new THREE.Mesh(
        mergeStaticGeometries(
          [[-w / 2 + 4, -d / 2 + 4], [w / 2 - 4, -d / 2 + 4], [-w / 2 + 4, d / 2 - 4], [w / 2 - 4, d / 2 - 4]].map(([lx, lz]) => ({
            geo: new THREE.CylinderGeometry(1.5, 1.0, legH, 12),
            pos: [lx, legH / 2, lz]
          }))
        ),
        primaryMat
      );
      legsMesh.castShadow = true;
      g.add(body, drawerLine, knob, legsMesh);
    } else if (type === 'mesa_aux') {
      addContactShadow(g, w + 8, d + 8, 0.32);
      primaryMat = new THREE.MeshStandardMaterial({
        color,
        map: woodOak.map,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.44,
        metalness: 0.03
      });
      const rTop = Math.min(w, d) * 0.5;
      const tableParts = [
        { geo: new THREE.CylinderGeometry(rTop, rTop * 0.96, 2.8, 28), pos: [0, h - 1.4, 0] },
        { geo: new THREE.CylinderGeometry(rTop * 0.28, rTop * 0.34, h - 8, 20), pos: [0, (h - 8) / 2 + 3, 0] },
        { geo: new THREE.CylinderGeometry(rTop * 0.52, rTop * 0.58, 3.2, 24), pos: [0, 1.6, 0] }
      ];
      const pedMesh = new THREE.Mesh(mergeStaticGeometries(tableParts), primaryMat);
      pedMesh.castShadow = true;
      pedMesh.receiveShadow = true;
      g.add(pedMesh);
    } else if (type === 'banca') {
      addContactShadow(g, w + 8, d + 8, 0.34);
      const legMat = new THREE.MeshStandardMaterial({ color: '#1b1d23', roughness: 0.44, metalness: 0.48 });
      const legH = h - 14;
      const benchParts = [
        { geo: new THREE.BoxGeometry(w - 8, 2.6, d - 8), pos: [0, legH - 1.3, 0] },
        ...[[-w / 2 + 7, -d / 2 + 6], [w / 2 - 7, -d / 2 + 6], [-w / 2 + 7, d / 2 - 6], [w / 2 - 7, d / 2 - 6]].map(([lx, lz]) => ({
          geo: new THREE.CylinderGeometry(1.8, 1.3, legH, 12),
          pos: [lx, legH / 2, lz]
        }))
      ];
      const baseMesh = new THREE.Mesh(mergeStaticGeometries(benchParts), legMat);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;

      primaryMat = new THREE.MeshStandardMaterial({
        color,
        normalMap: fabricNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.90,
        metalness: 0.02
      });
      const cushShape = makeRoundedRectShape(w, d, 7.5);
      const cushGeo = new THREE.ExtrudeGeometry(cushShape, {
        depth: 10.5,
        bevelEnabled: true,
        bevelSegments: 3,
        bevelSize: 1.6,
        bevelThickness: 2.0
      });
      cushGeo.rotateX(Math.PI / 2);
      const cushion = new THREE.Mesh(cushGeo, primaryMat);
      cushion.position.y = h - 1.8;
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      g.add(baseMesh, cushion);
    } else if (type === 'cajonera') {
      addContactShadow(g, w + 10, d + 10, 0.38);
      primaryMat = new THREE.MeshStandardMaterial({
        color,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.2, 0.2),
        roughness: 0.42,
        metalness: 0.03
      });
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w, h - 6, d), primaryMat);
      cabinet.position.y = 6 + (h - 6) / 2;
      cabinet.castShadow = true;
      cabinet.receiveShadow = true;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w - 4, 6, d - 4), new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.6 }));
      plinth.position.y = 3;

      const handleMat = new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.7, roughness: 0.28 });
      const gapMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 });
      const drawerStep = (h - 10) / 4;
      const gapParts = [];
      const handleParts = [];
      for (let i = 0; i < 4; i++) {
        const dy = 8 + drawerStep * (i + 0.5);
        gapParts.push({ geo: new THREE.BoxGeometry(w - 2, 0.6, 0.8), pos: [0, dy - drawerStep / 2, d / 2 - 0.1] });
        handleParts.push({ geo: new THREE.BoxGeometry(12, 1.2, 2.0), pos: [0, dy + 2, d / 2 + 0.8] });
      }
      const gapsMesh = new THREE.Mesh(mergeStaticGeometries(gapParts), gapMat);
      const handlesMesh = new THREE.Mesh(mergeStaticGeometries(handleParts), handleMat);
      g.add(cabinet, plinth, gapsMesh, handlesMesh);
    } else if (type === 'zapatero') {
      addContactShadow(g, w + 6, d + 6, 0.32);
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.4 });
      const woodTop = new THREE.Mesh(
        new THREE.BoxGeometry(w, 2.4, d),
        new THREE.MeshStandardMaterial({ color: '#c49a6c', map: woodOak.map, roughness: 0.45 })
      );
      woodTop.position.y = h - 1.2;
      woodTop.castShadow = true;

      const frameParts = [
        ...[[-w / 2 + 2, -d / 2 + 2], [w / 2 - 2, -d / 2 + 2], [-w / 2 + 2, d / 2 - 2], [w / 2 - 2, d / 2 - 2]].map(([lx, lz]) => ({
          geo: new THREE.BoxGeometry(2.4, h, 2.4),
          pos: [lx, h / 2, lz]
        })),
        ...[10, 28, 44].map((sy) => ({
          geo: new THREE.BoxGeometry(w - 4, 1.5, d - 3),
          pos: [0, sy, 0]
        }))
      ];
      const frameMesh = new THREE.Mesh(mergeStaticGeometries(frameParts), primaryMat);
      frameMesh.castShadow = true;
      g.add(woodTop, frameMesh);
    } else if (type === 'puff') {
      addContactShadow(g, w + 8, d + 8, 0.36);
      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.94,
        sheen: 0.85,
        sheenRoughness: 0.82
      });
      const poufGeo = new THREE.CylinderGeometry(w * 0.48, w * 0.44, h, 32, 8);
      const pAttr = poufGeo.attributes.position;
      for (let i = 0; i < pAttr.count; i++) {
        const py = pAttr.getY(i);
        const ny = py / (h / 2);
        const swell = 1.0 + (1.0 - ny * ny) * 0.14;
        pAttr.setX(i, pAttr.getX(i) * swell);
        pAttr.setZ(i, pAttr.getZ(i) * swell);
        if (ny > 0.7) pAttr.setY(i, py - 2.2 * (1 - Math.hypot(pAttr.getX(i), pAttr.getZ(i)) / (w * 0.5)) * 0.3);
      }
      poufGeo.computeVertexNormals();
      const pouf = new THREE.Mesh(poufGeo, primaryMat);
      pouf.position.y = h / 2;
      pouf.castShadow = true;
      pouf.receiveShadow = true;
      g.add(pouf);
    } else if (type === 'cortina') {
      const track = new THREE.Mesh(
        new THREE.BoxGeometry(w, 2.5, 3.2),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3, metalness: 0.4 })
      );
      track.position.set(0, h - 1.5, 0);
      g.add(track);

      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.92,
        sheen: 0.75,
        sheenRoughness: 0.80,
        side: THREE.DoubleSide
      });
      const pleatGeo = new THREE.PlaneGeometry(w, h - 4, 48, 8);
      const pos = pleatGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        pos.setZ(i, Math.sin((px / w) * Math.PI * 16) * 2.8);
      }
      pleatGeo.computeVertexNormals();
      const curtain = new THREE.Mesh(pleatGeo, primaryMat);
      curtain.position.set(0, (h - 4) / 2 + 1, 0);
      curtain.castShadow = true;
      curtain.receiveShadow = true;
      curtainMesh = curtain;
      g.add(curtain);
    } else if (type === 'closet_listones' || type === 'closet_vidrio' || type === 'closet_liso') {
      isClosetDoor = true;
      closetOnlySnap = true;

      const trackD = Math.max(4.2, d);
      const darkAlumMat = new THREE.MeshStandardMaterial({ color: '#20232a', roughness: 0.32, metalness: 0.78 });
      const silverAlumMat = new THREE.MeshStandardMaterial({ color: '#c0c5ce', roughness: 0.28, metalness: 0.80 });
      const recessPocketMat = new THREE.MeshStandardMaterial({ color: '#0d0e12', roughness: 0.88, metalness: 0.15 });

      // Slim dual-channel top & bottom aluminum sliding rail track + side end-stops
      const jambW = 1.2;
      const topTrackH = 2.6;
      const botTrackH = 0.9;
      const railParts = [
        // Top sliding rail housing + central dual-track divider
        { geo: new THREE.BoxGeometry(w, topTrackH, trackD), pos: [0, h - topTrackH / 2 - 0.1, 0] },
        { geo: new THREE.BoxGeometry(w - jambW * 2, 0.7, 0.4), pos: [0, h - topTrackH - 0.4, 0] },
        // Bottom aluminum floor track + front (z=+1.0) & rear (z=-1.0) guide rails
        { geo: new THREE.BoxGeometry(w, botTrackH, trackD), pos: [0, botTrackH / 2 + 0.05, 0] },
        { geo: new THREE.BoxGeometry(w - jambW * 2, 0.4, 0.36), pos: [0, botTrackH + 0.22, 1.0] },
        { geo: new THREE.BoxGeometry(w - jambW * 2, 0.4, 0.36), pos: [0, botTrackH + 0.22, -1.0] },
        // Slim vertical side channels
        { geo: new THREE.BoxGeometry(jambW, h - topTrackH - botTrackH - 0.2, trackD), pos: [-w / 2 + jambW / 2, botTrackH + (h - topTrackH - botTrackH) / 2, 0] },
        { geo: new THREE.BoxGeometry(jambW, h - topTrackH - botTrackH - 0.2, trackD), pos: [w / 2 - jambW / 2, botTrackH + (h - topTrackH - botTrackH) / 2, 0] }
      ];

      // Two overlapping sliding leaves (~2 cm center overlap when closed)
      const innerW = w - jambW * 2;
      const centerOverlap = 2.0;
      const leafW = innerW * 0.5 + centerOverlap * 0.5;
      const leafH = h - topTrackH - botTrackH - 0.6;
      const leafY = botTrackH + 0.3 + leafH / 2;
      const xL = -innerW * 0.5 + leafW * 0.5;
      const xR = innerW * 0.5 - leafW * 0.5;
      const zFront = 1.0;
      const zRear = -1.0;
      doorXL = xL;
      doorXR = xR;

      // Front track leaf (left) slides smoothly over rear track leaf (right)
      leftLeafGroup = new THREE.Group();
      leftLeafGroup.position.set(xL, 0, zFront);
      rightLeafGroup = new THREE.Group();
      rightLeafGroup.position.set(xR, 0, zRear);

      // Helper: sleek vertical recessed handle/pull on the outer edge of each sliding leaf
      const addRecessedHandle = (targetGroup, hx, frontZ, bezelMat) => {
        const handleH = 36;
        const handleY = 108;
        const bezelMesh = new THREE.Mesh(
          mergeStaticGeometries([
            { geo: new THREE.BoxGeometry(2.2, 0.7, 0.14), pos: [hx, handleY + handleH / 2 - 0.35, frontZ + 0.05] },
            { geo: new THREE.BoxGeometry(2.2, 0.7, 0.14), pos: [hx, handleY - handleH / 2 + 0.35, frontZ + 0.05] },
            { geo: new THREE.BoxGeometry(0.45, handleH, 0.14), pos: [hx - 0.88, handleY, frontZ + 0.05] },
            { geo: new THREE.BoxGeometry(0.45, handleH, 0.14), pos: [hx + 0.88, handleY, frontZ + 0.05] }
          ]),
          bezelMat
        );
        bezelMesh.userData.skipReflectorLayer = true;

        const pocket = new THREE.Mesh(new THREE.BoxGeometry(1.32, handleH - 1.4, 0.08), recessPocketMat);
        pocket.position.set(hx, handleY, frontZ + 0.03);
        pocket.userData.skipReflectorLayer = true;

        targetGroup.add(bezelMesh, pocket);
      };

      if (type === 'closet_listones') {
        const frameMesh = new THREE.Mesh(mergeStaticGeometries(railParts), darkAlumMat);
        frameMesh.castShadow = true;
        frameMesh.receiveShadow = true;
        g.add(frameMesh);

        primaryMat = new THREE.MeshStandardMaterial({
          color,
          map: woodOak.map,
          normalMap: woodOak.normalMap,
          normalScale: new THREE.Vector2(0.35, 0.35),
          roughness: 0.50,
          metalness: 0.03
        });

        const slatsPerLeaf = 12;
        const buildListonesLeaf = (targetGroup, isLeft) => {
          const panelDepth = 1.1;
          const panel = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, panelDepth), primaryMat);
          panel.position.set(0, leafY, 0);
          panel.castShadow = true;
          panel.receiveShadow = true;
          targetGroup.add(panel);

          // Leave a clean outer vertical stile for the recessed pull
          const outerPad = 4.8;
          const innerPad = 1.2;
          const slatSpan = leafW - outerPad - innerPad;
          const slatStartX = isLeft ? (-leafW / 2 + outerPad) : (-leafW / 2 + innerPad);
          const pitch = slatSpan / slatsPerLeaf;
          const slatGeo = new THREE.BoxGeometry(pitch * 0.64, leafH - 1.4, 0.50);
          const slatInst = new THREE.InstancedMesh(slatGeo, primaryMat, slatsPerLeaf);
          slatInst.castShadow = true;
          slatInst.receiveShadow = true;
          for (let i = 0; i < slatsPerLeaf; i++) {
            instDummy.position.set(slatStartX + pitch * (i + 0.5), leafY, panelDepth / 2 + 0.25);
            instDummy.rotation.set(0, 0, 0);
            instDummy.scale.set(1, 1, 1);
            instDummy.updateMatrix();
            slatInst.setMatrixAt(i, instDummy.matrix);
          }
          slatInst.instanceMatrix.needsUpdate = true;
          targetGroup.add(slatInst);

          const handleX = isLeft ? (-leafW / 2 + 2.4) : (leafW / 2 - 2.4);
          addRecessedHandle(targetGroup, handleX, panelDepth / 2 + 0.16, darkAlumMat);
        };

        buildListonesLeaf(leftLeafGroup, true);
        buildListonesLeaf(rightLeafGroup, false);
        g.add(leftLeafGroup, rightLeafGroup);
      } else if (type === 'closet_vidrio') {
        primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.30, metalness: 0.76 });
        const outerFrameMesh = new THREE.Mesh(mergeStaticGeometries(railParts), primaryMat);
        outerFrameMesh.castShadow = true;
        outerFrameMesh.receiveShadow = true;
        g.add(outerFrameMesh);

        const glassMat = new THREE.MeshStandardMaterial({
          color: '#252c38',
          roughness: 0.16,
          metalness: 0.24,
          transparent: true,
          opacity: 0.78
        });

        const buildVidrioLeaf = (targetGroup, isLeft) => {
          const frameDepth = 1.5;
          const outerStileW = 3.6;
          const innerStileW = 2.4;
          const leftStileW = isLeft ? outerStileW : innerStileW;
          const rightStileW = isLeft ? innerStileW : outerStileW;

          const leafFrameParts = [
            { geo: new THREE.BoxGeometry(leftStileW, leafH, frameDepth), pos: [-leafW / 2 + leftStileW / 2, leafY, 0] },
            { geo: new THREE.BoxGeometry(rightStileW, leafH, frameDepth), pos: [leafW / 2 - rightStileW / 2, leafY, 0] },
            { geo: new THREE.BoxGeometry(leafW, 2.4, frameDepth), pos: [0, leafY + leafH / 2 - 1.2, 0] },
            { geo: new THREE.BoxGeometry(leafW, 2.4, frameDepth), pos: [0, leafY - leafH / 2 + 1.2, 0] }
          ];
          [0.25, 0.5, 0.75].forEach((frac) => {
            leafFrameParts.push({
              geo: new THREE.BoxGeometry(leafW - leftStileW - rightStileW + 0.4, 1.3, frameDepth - 0.15),
              pos: [(leftStileW - rightStileW) / 2, botTrackH + 0.3 + leafH * frac, 0]
            });
          });

          const leafAlumMesh = new THREE.Mesh(mergeStaticGeometries(leafFrameParts), primaryMat);
          leafAlumMesh.castShadow = true;
          leafAlumMesh.receiveShadow = true;

          const glassW = leafW - leftStileW - rightStileW + 0.4;
          const leafGlassMesh = new THREE.Mesh(new THREE.BoxGeometry(glassW, leafH - 4.4, 0.6), glassMat);
          leafGlassMesh.position.set((leftStileW - rightStileW) / 2, leafY, 0);

          targetGroup.add(leafAlumMesh, leafGlassMesh);

          const handleX = isLeft ? (-leafW / 2 + outerStileW / 2) : (leafW / 2 - outerStileW / 2);
          addRecessedHandle(targetGroup, handleX, frameDepth / 2, silverAlumMat);
        };

        buildVidrioLeaf(leftLeafGroup, true);
        buildVidrioLeaf(rightLeafGroup, false);
        g.add(leftLeafGroup, rightLeafGroup);
      } else {
        const frameMesh = new THREE.Mesh(mergeStaticGeometries(railParts), silverAlumMat);
        frameMesh.castShadow = true;
        frameMesh.receiveShadow = true;
        g.add(frameMesh);

        primaryMat = new THREE.MeshStandardMaterial({
          color,
          normalMap: woodOak.normalMap,
          normalScale: new THREE.Vector2(0.14, 0.14),
          roughness: 0.44,
          metalness: 0.03
        });

        const trimMat = new THREE.MeshStandardMaterial({ color: '#c4a47c', roughness: 0.28, metalness: 0.75 });
        const buildLisoLeaf = (targetGroup, isLeft) => {
          const panelDepth = 1.5;
          const panel = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, panelDepth), primaryMat);
          panel.position.set(0, leafY, 0);
          panel.castShadow = true;
          panel.receiveShadow = true;

          const edgeX = isLeft ? (-leafW / 2 + 0.45) : (leafW / 2 - 0.45);
          const edgeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.9, leafH - 1.2, panelDepth + 0.12), trimMat);
          edgeTrim.position.set(edgeX, leafY, 0);
          edgeTrim.userData.skipReflectorLayer = true;

          targetGroup.add(panel, edgeTrim);

          const handleX = isLeft ? (-leafW / 2 + 2.6) : (leafW / 2 - 2.6);
          addRecessedHandle(targetGroup, handleX, panelDepth / 2, trimMat);
        };

        buildLisoLeaf(leftLeafGroup, true);
        buildLisoLeaf(rightLeafGroup, false);
        g.add(leftLeafGroup, rightLeafGroup);
      }
    } else if (type === 'escritorio') {
      addContactShadow(g, w + 8, d + 8, 0.32);
      primaryMat = new THREE.MeshStandardMaterial({
        color,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.28,
        metalness: 0.04
      });
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 2.5, d), primaryMat);
      top.position.y = h - 1.25;
      top.castShadow = true;
      top.receiveShadow = true;
      const legMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.42, metalness: 0.65 });
      const legsMesh = new THREE.Mesh(
        mergeStaticGeometries(
          [[-w / 2 + 4, -d / 2 + 4], [w / 2 - 4, -d / 2 + 4], [-w / 2 + 4, d / 2 - 4], [w / 2 - 4, d / 2 - 4]].map(([lx, lz]) => ({
            geo: new THREE.BoxGeometry(3.5, h - 2.5, 3.5),
            pos: [lx, (h - 2.5) / 2, lz]
          }))
        ),
        legMat
      );
      legsMesh.castShadow = true;
      g.add(top, legsMesh);
    } else if (type === 'alfombra') {
      const rugPBR = makeRugPBR(customOpts.rugStyle || 'cream');
      rugMat = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: rugPBR.map,
        normalMap: rugPBR.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.96,
        sheen: 0.75,
        sheenRoughness: 0.85
      });
      primaryMat = rugMat;
      const rugShape = makeRoundedRectShape(w, d, 5.5);
      const rugGeo = new THREE.ExtrudeGeometry(rugShape, { depth: h, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.4, bevelThickness: 0.4 });
      rugGeo.rotateX(Math.PI / 2);
      const rugPos = rugGeo.attributes.position;
      const rugUv = rugGeo.attributes.uv;
      for (let i = 0; i < rugPos.count; i++) {
        rugUv.setXY(i, (rugPos.getX(i) + w / 2) / w, (rugPos.getZ(i) + d / 2) / d);
      }
      const mesh = new THREE.Mesh(rugGeo, rugMat);
      mesh.position.y = h + 0.1;
      mesh.receiveShadow = true;
      g.add(mesh);
    } else if (type === 'planta') {
      addContactShadow(g, w * 0.9, d * 0.9, 0.34);
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.40, metalness: 0.04 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.30, w * 0.24, h * 0.30, 22), primaryMat);
      pot.position.y = h * 0.15;
      pot.castShadow = true;
      pot.receiveShadow = true;
      const soil = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.28, w * 0.28, 1.5, 18),
        new THREE.MeshStandardMaterial({ color: '#2b2118', roughness: 0.95 })
      );
      soil.position.y = h * 0.29;
      soil.userData.skipReflectorLayer = true;
      g.add(pot, soil);

      const leafMat = new THREE.MeshStandardMaterial({
        color: '#1e6b3a',
        roughness: 0.34,
        metalness: 0.04,
        side: THREE.DoubleSide
      });
      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, 0);
      leafShape.bezierCurveTo(10, 4, 13, 15, 7, 24);
      leafShape.bezierCurveTo(3, 28, 0, 29, 0, 29);
      leafShape.bezierCurveTo(0, 29, -3, 28, -7, 24);
      leafShape.bezierCurveTo(-13, 15, -10, 4, 0, 0);
      const leafGeo = new THREE.ShapeGeometry(leafShape, 12);
      const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, 9);
      leafInst.castShadow = true;
      const lDummy = new THREE.Object3D();
      const stemParts = [];

      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2 + (i % 2) * 0.25;
        const heightFrac = 0.45 + (i % 3) * 0.16;
        const stemCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, h * 0.28, 0),
          new THREE.Vector3(Math.cos(ang) * w * 0.10, h * heightFrac, Math.sin(ang) * w * 0.10),
          new THREE.Vector3(Math.cos(ang) * w * 0.20, h * (heightFrac + 0.12), Math.sin(ang) * w * 0.20)
        ]);
        stemParts.push({ geo: new THREE.TubeGeometry(stemCurve, 6, 0.55, 5, false) });

        lDummy.position.set(Math.cos(ang) * w * 0.20, h * (heightFrac + 0.12), Math.sin(ang) * w * 0.20);
        lDummy.rotation.set(0.58 + (i % 3) * 0.14, -ang + Math.PI / 2, 0, 'YXZ');
        lDummy.scale.setScalar(0.58 + (i % 3) * 0.10);
        lDummy.updateMatrix();
        leafInst.setMatrixAt(i, lDummy.matrix);
      }
      const stemsMesh = new THREE.Mesh(mergeStaticGeometries(stemParts), leafMat);
      stemsMesh.castShadow = true;
      stemsMesh.userData.skipReflectorLayer = true;
      stemsMesh.userData.skipMirror = true;
      g.add(stemsMesh, leafInst);
    } else if (type === 'sansevieria') {
      addContactShadow(g, w * 0.9, d * 0.9, 0.30);
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.38, w * 0.34, h * 0.32, 20), primaryMat);
      pot.position.y = h * 0.16;
      pot.castShadow = true;
      g.add(pot);
      const bladeMat = new THREE.MeshStandardMaterial({ color: '#3b6e4c', roughness: 0.36, metalness: 0.04, side: THREE.DoubleSide });
      const bladeInst = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 1, 4), bladeMat, 11);
      bladeInst.castShadow = true;
      const bDummy = new THREE.Object3D();
      for (let i = 0; i < 11; i++) {
        const ang = (i / 11) * Math.PI * 2;
        const r = (i % 3) * 2.5 + 1.5;
        const bh = h * (0.48 + (i % 4) * 0.11);
        bDummy.position.set(Math.cos(ang) * r, h * 0.28 + bh * 0.45, Math.sin(ang) * r);
        bDummy.rotation.set(0, -ang, (i % 2 === 0 ? 1 : -1) * 0.06, 'YXZ');
        bDummy.scale.set(1, bh, 0.22);
        bDummy.updateMatrix();
        bladeInst.setMatrixAt(i, bDummy.matrix);
      }
      g.add(bladeInst);
    } else if (type === 'guitar_tele') {
      // Wall hanger plaque + rubber-tipped U-yoke cradling neck at y=83
      const wallPlaqueMat = new THREE.MeshStandardMaterial({ color: '#4a3122', roughness: 0.45 });
      const yokeMat = new THREE.MeshStandardMaterial({ color: '#141519', roughness: 0.55, metalness: 0.35 });
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(5.8, 9.2, 1.4), wallPlaqueMat);
      plaque.position.set(0, 84, -d / 2 + 0.7);
      plaque.castShadow = true;
      const yokeMesh = new THREE.Mesh(
        mergeStaticGeometries([
          { geo: new THREE.CylinderGeometry(0.45, 0.45, 4.6, 10), pos: [0, 83.2, -1.6], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.CylinderGeometry(0.55, 0.55, 3.8, 10), pos: [-2.1, 83.2, 0.9], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.CylinderGeometry(0.55, 0.55, 3.8, 10), pos: [2.1, 83.2, 0.9], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.BoxGeometry(4.6, 1.0, 1.0), pos: [0, 83.2, -0.5] }
        ]),
        yokeMat
      );
      plaque.userData.skipReflectorLayer = true;
      yokeMesh.userData.skipReflectorLayer = true;
      g.add(plaque, yokeMesh);

      // Telecaster single-cutaway body shape (y = 2..42)
      const teleShape = new THREE.Shape();
      teleShape.moveTo(0, 2.0);
      teleShape.bezierCurveTo(10.5, 2.0, 16.2, 5.5, 16.2, 12.8);
      teleShape.bezierCurveTo(16.2, 18.5, 11.4, 21.8, 11.4, 25.0);
      teleShape.bezierCurveTo(11.4, 28.2, 15.2, 31.8, 13.8, 35.4);
      teleShape.bezierCurveTo(12.6, 37.6, 10.6, 36.2, 9.4, 32.8);
      teleShape.bezierCurveTo(8.2, 29.5, 5.2, 29.8, 3.2, 36.5);
      teleShape.lineTo(-3.2, 36.5);
      teleShape.bezierCurveTo(-5.5, 40.5, -10.8, 41.8, -13.6, 38.6);
      teleShape.bezierCurveTo(-15.5, 36.4, -13.2, 30.2, -11.4, 25.5);
      teleShape.bezierCurveTo(-11.4, 21.5, -16.2, 18.5, -16.2, 12.8);
      teleShape.bezierCurveTo(-16.2, 5.5, -10.5, 2.0, 0, 2.0);

      const bodyGeo = new THREE.ExtrudeGeometry(teleShape, {
        depth: 3.8,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.35,
        bevelThickness: 0.35
      });
      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        map: woodOak.map,
        roughness: 0.22,
        metalness: 0.04,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14
      });
      const bodyMesh = new THREE.Mesh(bodyGeo, primaryMat);
      bodyMesh.position.z = -1.6;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      g.add(bodyMesh);

      // Iconic black Tele pickguard
      const pgShape = new THREE.Shape();
      pgShape.moveTo(-2.6, 35.8);
      pgShape.bezierCurveTo(-6.2, 36.6, -9.8, 35.6, -10.2, 30.6);
      pgShape.bezierCurveTo(-10.5, 26.2, -8.5, 23.0, -9.2, 19.2);
      pgShape.bezierCurveTo(-7.0, 17.5, 2.5, 17.6, 4.4, 18.5);
      pgShape.lineTo(4.4, 24.5);
      pgShape.bezierCurveTo(6.2, 26.8, 9.2, 29.8, 11.4, 33.4);
      pgShape.bezierCurveTo(10.0, 34.4, 8.2, 31.4, 6.4, 30.8);
      pgShape.bezierCurveTo(4.8, 30.4, 3.6, 33.2, 2.8, 35.8);
      pgShape.closePath();
      const pgMat = new THREE.MeshStandardMaterial({ color: '#141519', roughness: 0.32, metalness: 0.08 });
      const pgMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(pgShape, { depth: 0.25, bevelEnabled: false }), pgMat);
      pgMesh.position.z = 2.55;
      pgMesh.userData.skipReflectorLayer = true;
      g.add(pgMesh);

      // Maple neck, fretboard, and hooked Tele headstock
      const mapleMat = new THREE.MeshStandardMaterial({ color: '#e2bc7a', roughness: 0.34 });
      const headShape = new THREE.Shape();
      headShape.moveTo(-2.3, 83.5);
      headShape.lineTo(2.3, 83.5);
      headShape.bezierCurveTo(2.6, 88.0, 3.2, 95.5, 1.5, 98.5);
      headShape.bezierCurveTo(0.2, 100.2, -2.5, 99.6, -3.2, 97.4);
      headShape.bezierCurveTo(-3.8, 95.4, -2.8, 93.8, -3.4, 91.5);
      headShape.lineTo(-3.6, 85.0);
      headShape.closePath();
      const neckMesh = new THREE.Mesh(
        mergeStaticGeometries([
          { geo: new THREE.BoxGeometry(4.4, 48.0, 1.8), pos: [0, 59.8, 1.6] },
          { geo: new THREE.BoxGeometry(4.6, 48.0, 0.5), pos: [0, 59.8, 2.6] },
          { geo: new THREE.ExtrudeGeometry(headShape, { depth: 1.5, bevelEnabled: false }), pos: [0, 0, 1.35] }
        ]),
        mapleMat
      );
      neckMesh.castShadow = true;
      g.add(neckMesh);

      // Chrome hardware: ashtray bridge, neck pickup, control plate + 2 knobs, 6 tuners & strings
      const chromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.16, metalness: 0.92 });
      const chromeParts = [
        { geo: new THREE.BoxGeometry(7.2, 8.6, 0.5), pos: [0, 12.2, 2.7] },
        { geo: new THREE.BoxGeometry(6.0, 1.2, 0.8), pos: [0, 9.6, 3.05] },
        { geo: new THREE.BoxGeometry(6.4, 1.8, 0.5), pos: [0, 32.8, 2.8] },
        { geo: new THREE.BoxGeometry(2.6, 12.2, 0.35), pos: [6.8, 13.5, 2.7] },
        { geo: new THREE.CylinderGeometry(0.95, 0.95, 1.2, 14), pos: [6.8, 13.0, 3.2], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(0.95, 0.95, 1.2, 14), pos: [6.8, 9.2, 3.2], rot: [Math.PI / 2, 0, 0] }
      ];
      for (let t = 0; t < 6; t++) {
        chromeParts.push({
          geo: new THREE.CylinderGeometry(0.55, 0.55, 1.1, 10),
          pos: [-3.9, 86.2 + t * 2.15, 2.0],
          rot: [0, 0, Math.PI / 2]
        });
      }
      for (let s = 0; s < 6; s++) {
        chromeParts.push({
          geo: new THREE.CylinderGeometry(0.055, 0.055, 76, 5),
          pos: [-1.45 + s * 0.58, 48.0, 3.05]
        });
      }
      const chromeMesh = new THREE.Mesh(mergeStaticGeometries(chromeParts), chromeMat);
      chromeMesh.userData.skipReflectorLayer = true;
      g.add(chromeMesh);

      const darkDetails = new THREE.Mesh(
        mergeStaticGeometries([
          { geo: new THREE.BoxGeometry(6.2, 1.8, 0.6), pos: [0, 13.8, 2.95], rot: [0, 0, -0.14] },
          { geo: new THREE.BoxGeometry(0.7, 1.2, 1.1), pos: [6.8, 17.6, 3.1] },
          { geo: new THREE.BoxGeometry(1.1, 1.1, 1.1), pos: [-11.5, 39.2, 0.6] },
          { geo: new THREE.BoxGeometry(4.4, 0.6, 0.3), pos: [0, 83.5, 2.8] }
        ]),
        pgMat
      );
      darkDetails.userData.skipReflectorLayer = true;
      g.add(darkDetails);
    } else if (type === 'guitar_fender_acustica' || type === 'guitar_acustica_pared') {
      const buildFenderAcoustic = (targetRoot) => {
        // Dreadnought cutaway body silhouette (y = 0..49)
        const acShape = new THREE.Shape();
        acShape.moveTo(0, 0);
        acShape.bezierCurveTo(13.5, 0, 19.5, 4.5, 19.5, 14.5);
        acShape.bezierCurveTo(19.5, 22.0, 13.4, 24.8, 13.2, 29.0);
        acShape.bezierCurveTo(13.0, 33.8, 16.5, 37.8, 15.6, 42.5);
        acShape.bezierCurveTo(14.8, 45.2, 11.6, 45.6, 9.2, 41.8);
        acShape.bezierCurveTo(7.2, 38.5, 4.8, 39.2, 3.6, 45.2);
        acShape.lineTo(-3.6, 45.2);
        acShape.bezierCurveTo(-8.5, 46.8, -14.8, 45.2, -16.0, 39.2);
        acShape.bezierCurveTo(-17.0, 34.5, -13.0, 32.8, -13.2, 28.8);
        acShape.bezierCurveTo(-13.4, 24.8, -19.5, 22.0, -19.5, 14.5);
        acShape.bezierCurveTo(-19.5, 4.5, -13.5, 0, 0, 0);

        const mahoganyMat = new THREE.MeshPhysicalMaterial({
          color: '#522318',
          roughness: 0.30,
          metalness: 0.04,
          clearcoat: 0.48
        });
        const bodyBack = new THREE.Mesh(
          new THREE.ExtrudeGeometry(acShape, { depth: 9.6, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.3, bevelThickness: 0.3 }),
          mahoganyMat
        );
        bodyBack.position.z = -5.0;
        bodyBack.castShadow = true;
        bodyBack.receiveShadow = true;
        targetRoot.add(bodyBack);

        // Sitka spruce soundboard top
        primaryMat = new THREE.MeshPhysicalMaterial({
          color,
          map: woodOak.map,
          roughness: 0.30,
          metalness: 0.02,
          clearcoat: 0.42
        });
        const soundboard = new THREE.Mesh(
          new THREE.ExtrudeGeometry(acShape, { depth: 0.5, bevelEnabled: false }),
          primaryMat
        );
        soundboard.position.z = 4.65;
        soundboard.receiveShadow = true;
        targetRoot.add(soundboard);

        // Soundhole, rosette ring, black California teardrop pickguard cleanly outside rosette
        const darkVoidMat = new THREE.MeshStandardMaterial({ color: '#0f1014', roughness: 0.92 });
        const soundhole = new THREE.Mesh(new THREE.CircleGeometry(4.9, 28), darkVoidMat);
        soundhole.position.set(0, 31.0, 5.18);
        const rosetteMat = new THREE.MeshStandardMaterial({ color: '#e7dfd0', roughness: 0.45 });
        const rosette = new THREE.Mesh(new THREE.RingGeometry(5.05, 5.65, 28), rosetteMat);
        rosette.position.set(0, 31.0, 5.20);
        soundhole.userData.skipReflectorLayer = true;
        rosette.userData.skipReflectorLayer = true;

        const acPgShape = new THREE.Shape();
        acPgShape.absarc(0, 31.0, 5.95, 1.187, -0.82, true);
        acPgShape.bezierCurveTo(5.6, 23.8, 5.6, 19.8, 8.2, 18.4);
        acPgShape.bezierCurveTo(10.8, 17.2, 12.6, 20.5, 11.8, 25.8);
        acPgShape.bezierCurveTo(10.8, 31.5, 6.8, 35.8, 2.23, 36.52);
        acPgShape.closePath();
        const acPg = new THREE.Mesh(new THREE.ShapeGeometry(acPgShape, 20), darkVoidMat);
        acPg.position.z = 5.21;
        acPg.userData.skipReflectorLayer = true;

        const walnutMat = new THREE.MeshStandardMaterial({ color: '#4c2c20', roughness: 0.42 });
        const bridgeMesh = new THREE.Mesh(
          mergeStaticGeometries([
            { geo: new THREE.BoxGeometry(15.2, 2.8, 0.9), pos: [0, 14.5, 5.5] },
            { geo: new THREE.BoxGeometry(4.6, 42.0, 0.7), pos: [0, 65.5, 5.2] }
          ]),
          walnutMat
        );

        // Fender signature dark mahogany 6-in-line California headstock + neck shaft
        const fHeadShape = new THREE.Shape();
        fHeadShape.moveTo(-2.3, 86.2);
        fHeadShape.lineTo(2.3, 86.2);
        fHeadShape.bezierCurveTo(3.8, 88.2, 4.2, 90.2, 2.2, 91.6);
        fHeadShape.bezierCurveTo(2.4, 94.8, 3.8, 97.6, 1.4, 99.6);
        fHeadShape.bezierCurveTo(-0.8, 101.0, -3.4, 99.5, -3.6, 97.0);
        fHeadShape.lineTo(-3.2, 87.2);
        fHeadShape.closePath();
        const neckShaft = new THREE.Mesh(
          mergeStaticGeometries([
            { geo: new THREE.BoxGeometry(4.4, 41.5, 2.2), pos: [0, 65.5, 3.9] },
            { geo: new THREE.ExtrudeGeometry(fHeadShape, { depth: 1.5, bevelEnabled: false }), pos: [0, 0, 3.4] }
          ]),
          mahoganyMat
        );
        neckShaft.castShadow = true;

        // Ivory nut, bridge saddle, and 6 bridge pins
        const boneMat = new THREE.MeshStandardMaterial({ color: '#f5f0e4', roughness: 0.34 });
        const boneParts = [
          { geo: new THREE.BoxGeometry(7.2, 0.38, 0.65), pos: [0, 14.95, 5.9] },
          { geo: new THREE.BoxGeometry(4.5, 0.45, 0.45), pos: [0, 86.3, 5.55] }
        ];
        for (let i = 0; i < 6; i++) {
          boneParts.push({ geo: new THREE.SphereGeometry(0.30, 8, 6), pos: [-2.1 + i * 0.84, 13.8, 5.95] });
        }
        const boneMesh = new THREE.Mesh(mergeStaticGeometries(boneParts), boneMat);
        boneMesh.userData.skipReflectorLayer = true;

        // Chrome 6-in-line tuners & headstock bushings
        const acChromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.18, metalness: 0.90 });
        const acTunerParts = [];
        for (let i = 0; i < 6; i++) {
          acTunerParts.push({ geo: new THREE.CylinderGeometry(0.55, 0.55, 1.1, 10), pos: [-4.0, 88.0 + i * 1.9, 4.1], rot: [0, 0, Math.PI / 2] });
          acTunerParts.push({ geo: new THREE.CylinderGeometry(0.30, 0.30, 0.4, 8), pos: [-1.5, 88.0 + i * 1.9, 5.0], rot: [Math.PI / 2, 0, 0] });
        }
        const acChromeMesh = new THREE.Mesh(mergeStaticGeometries(acTunerParts), acChromeMat);
        acChromeMesh.userData.skipReflectorLayer = true;

        // Warm phosphor-bronze acoustic strings
        const bronzeMat = new THREE.MeshStandardMaterial({ color: '#d8b47c', roughness: 0.25, metalness: 0.85 });
        const stringParts = [];
        for (let i = 0; i < 6; i++) {
          stringParts.push({ geo: new THREE.CylinderGeometry(0.055, 0.055, 72.5, 5), pos: [-1.45 + i * 0.58, 51.0, 5.75] });
        }
        const acStringsMesh = new THREE.Mesh(mergeStaticGeometries(stringParts), bronzeMat);
        acStringsMesh.userData.skipReflectorLayer = true;

        targetRoot.add(soundhole, rosette, acPg, bridgeMesh, neckShaft, boneMesh, acChromeMesh, acStringsMesh);
      };

      const acRoot = new THREE.Group();
      if (type === 'guitar_fender_acustica') {
        addContactShadow(g, w * 0.9, d * 0.9, 0.34);

        // Minimalist matte black tubular A-frame floor stand
        const standMat = new THREE.MeshStandardMaterial({ color: '#16181e', roughness: 0.42, metalness: 0.55 });
        const standMesh = new THREE.Mesh(
          mergeStaticGeometries([
            { geo: new THREE.CylinderGeometry(0.75, 0.75, 28, 10), pos: [-9.5, 11.5, -1.5], rot: [0.32, 0.16, -0.22] },
            { geo: new THREE.CylinderGeometry(0.75, 0.75, 28, 10), pos: [9.5, 11.5, -1.5], rot: [0.32, -0.16, 0.22] },
            { geo: new THREE.CylinderGeometry(0.75, 0.75, 26, 10), pos: [-9.5, 4.5, 2.5], rot: [Math.PI / 2, 0, 0] },
            { geo: new THREE.CylinderGeometry(0.75, 0.75, 26, 10), pos: [9.5, 4.5, 2.5], rot: [Math.PI / 2, 0, 0] },
            { geo: new THREE.CylinderGeometry(0.95, 0.95, 4.2, 10), pos: [-9.5, 6.2, 11.2] },
            { geo: new THREE.CylinderGeometry(0.95, 0.95, 4.2, 10), pos: [9.5, 6.2, 11.2] }
          ]),
          standMat
        );
        standMesh.castShadow = true;
        g.add(standMesh);

        // Guitar body tilted slightly back on the A-stand
        acRoot.position.set(0, 6.2, 1.0);
        acRoot.rotation.x = -0.10;
      } else {
        // Wall hanger plaque + rubber-tipped U-yoke cradling acoustic neck at y=85
        const wallPlaqueMat = new THREE.MeshStandardMaterial({ color: '#4a3122', roughness: 0.45 });
        const yokeMat = new THREE.MeshStandardMaterial({ color: '#141519', roughness: 0.55, metalness: 0.35 });
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(6.2, 9.6, 1.4), wallPlaqueMat);
        plaque.position.set(0, 85, -d / 2 + 0.7);
        plaque.castShadow = true;
        const yokeMesh = new THREE.Mesh(
          mergeStaticGeometries([
            { geo: new THREE.CylinderGeometry(0.45, 0.45, 8.0, 10), pos: [0, 85.0, -1.6], rot: [Math.PI / 2, 0, 0] },
            { geo: new THREE.CylinderGeometry(0.55, 0.55, 3.8, 10), pos: [-2.3, 85.0, 4.1], rot: [Math.PI / 2, 0, 0] },
            { geo: new THREE.CylinderGeometry(0.55, 0.55, 3.8, 10), pos: [2.3, 85.0, 4.1], rot: [Math.PI / 2, 0, 0] },
            { geo: new THREE.BoxGeometry(5.0, 1.0, 1.0), pos: [0, 85.0, 2.3] }
          ]),
          yokeMat
        );
        plaque.userData.skipReflectorLayer = true;
        yokeMesh.userData.skipReflectorLayer = true;
        g.add(plaque, yokeMesh);
      }

      g.add(acRoot);
      buildFenderAcoustic(acRoot);
    } else {
      // Parametric Quick-Builder Shapes (Fase 5)
      if (customShape === 'shelf_rack') {
        addContactShadow(g, w + 6, d + 6, 0.32);
        const frameMat = new THREE.MeshStandardMaterial({ color: '#1b1d23', roughness: 0.38, metalness: 0.62 });
        primaryMat = new THREE.MeshStandardMaterial({
          color,
          normalMap: woodOak.normalMap,
          normalScale: new THREE.Vector2(0.22, 0.22),
          roughness: 0.42,
          metalness: 0.03
        });

        const postT = Math.min(2.4, Math.max(1.4, Math.min(w, d) * 0.05));
        const shelfT = Math.min(2.4, Math.max(1.4, h / (levels * 8)));
        const postParts = [
          [-w / 2 + postT / 2, -d / 2 + postT / 2],
          [w / 2 - postT / 2, -d / 2 + postT / 2],
          [-w / 2 + postT / 2, d / 2 - postT / 2],
          [w / 2 - postT / 2, d / 2 - postT / 2]
        ].map(([px, pz]) => ({
          geo: new THREE.BoxGeometry(postT, h, postT),
          pos: [px, h / 2, pz]
        }));

        const shelfParts = [];
        const bottomY = Math.min(8, h * 0.08) + shelfT / 2;
        const topY = Math.max(bottomY + 1, h - shelfT / 2);
        for (let i = 0; i < levels; i++) {
          const frac = levels > 1 ? i / (levels - 1) : 1;
          const sy = bottomY + frac * (topY - bottomY);
          shelfParts.push({
            geo: new THREE.BoxGeometry(Math.max(2, w - postT * 0.4), shelfT, Math.max(2, d - postT * 0.4)),
            pos: [0, sy, 0]
          });
          [-w / 2 + postT / 2, w / 2 - postT / 2].forEach((sx) => {
            postParts.push({
              geo: new THREE.BoxGeometry(postT * 0.7, 1.2, Math.max(2, d - postT * 1.4)),
              pos: [sx, sy - shelfT * 0.6, 0]
            });
          });
        }

        if (h > 80 && w > 24) {
          const diagLen = Math.hypot(w - postT * 2, h * 0.55);
          const diagAng = Math.atan2(h * 0.55, w - postT * 2);
          postParts.push(
            { geo: new THREE.CylinderGeometry(0.45, 0.45, diagLen, 8), pos: [0, h * 0.52, -d / 2 + postT * 0.5], rot: [0, 0, Math.PI / 2 - diagAng] },
            { geo: new THREE.CylinderGeometry(0.45, 0.45, diagLen, 8), pos: [0, h * 0.52, -d / 2 + postT * 0.5], rot: [0, 0, -(Math.PI / 2 - diagAng)] }
          );
        }

        const frameMesh = new THREE.Mesh(mergeStaticGeometries(postParts), frameMat);
        frameMesh.castShadow = true;
        frameMesh.receiveShadow = true;
        const shelvesMesh = new THREE.Mesh(mergeStaticGeometries(shelfParts), primaryMat);
        shelvesMesh.castShadow = true;
        shelvesMesh.receiveShadow = true;
        g.add(frameMesh, shelvesMesh);

        isSurfaceSupport = customOpts.isSurfaceSupport !== undefined ? !!customOpts.isSurfaceSupport : true;
        surfaceTopOffset = h;
        surfaceTopY = h;
      } else if (customShape === 'floating_ledge') {
        wallMount = customOpts.wallMount !== undefined ? customOpts.wallMount : true;
        elevatable = customOpts.elevatable !== undefined ? customOpts.elevatable : true;
        if (customOpts.y === undefined) y = 135;

        primaryMat = new THREE.MeshStandardMaterial({
          color,
          normalMap: woodOak.normalMap,
          normalScale: new THREE.Vector2(0.20, 0.20),
          roughness: 0.38,
          metalness: 0.04
        });
        const backT = Math.min(1.8, Math.max(1.0, d * 0.16));
        const deckT = Math.min(2.2, Math.max(1.2, h * 0.35));
        const lipT = Math.min(1.5, Math.max(0.9, d * 0.12));
        const lipH = Math.min(h * 0.72, Math.max(deckT + 1.8, 3.6));

        const ledgeMesh = new THREE.Mesh(
          mergeStaticGeometries([
            { geo: new THREE.BoxGeometry(w, h, backT), pos: [0, h / 2, -d / 2 + backT / 2] },
            { geo: new THREE.BoxGeometry(w, deckT, d), pos: [0, deckT / 2, 0] },
            { geo: new THREE.BoxGeometry(w, lipH, lipT), pos: [0, lipH / 2, d / 2 - lipT / 2] }
          ]),
          primaryMat
        );
        ledgeMesh.castShadow = true;
        ledgeMesh.receiveShadow = true;
        g.add(ledgeMesh);

        isSurfaceSupport = customOpts.isSurfaceSupport !== undefined ? !!customOpts.isSurfaceSupport : true;
        surfaceTopOffset = deckT;
        surfaceTopY = deckT;
      } else if (customShape === 'photo_frame') {
        isArt = true;
        wallMount = customOpts.wallMount !== undefined ? customOpts.wallMount : true;
        elevatable = customOpts.elevatable !== undefined ? customOpts.elevatable : true;
        if (customOpts.y === undefined) y = 120;

        primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.06 });
        const frameThick = Math.max(1.6, Math.min(3.2, Math.min(w, h) * 0.05));
        const frameMesh = new THREE.Mesh(
          mergeStaticGeometries([
            { geo: new THREE.BoxGeometry(w, frameThick, d), pos: [0, h - frameThick / 2, 0] },
            { geo: new THREE.BoxGeometry(w, frameThick, d), pos: [0, frameThick / 2, 0] },
            { geo: new THREE.BoxGeometry(frameThick, h, d), pos: [-w / 2 + frameThick / 2, h / 2, 0] },
            { geo: new THREE.BoxGeometry(frameThick, h, d), pos: [w / 2 - frameThick / 2, h / 2, 0] }
          ]),
          primaryMat
        );
        frameMesh.castShadow = true;
        frameMesh.receiveShadow = true;

        const innerW = Math.max(2, w - frameThick * 2);
        const innerH = Math.max(2, h - frameThick * 2);
        artScreenMat = new THREE.MeshStandardMaterial({
          map: makeWallArtTexture(customOpts.artStyle || 'bauhaus'),
          roughness: 0.36
        });
        artScreenMat.userData.targetAspect = innerW / innerH;
        const art = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), artScreenMat);
        art.position.set(0, h / 2, d * 0.22);

        const glass = new THREE.Mesh(
          new THREE.PlaneGeometry(innerW, innerH),
          new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.10 })
        );
        glass.position.set(0, h / 2, d * 0.46);
        glass.userData.skipMirror = true;
        glass.userData.skipReflectorLayer = true;
        g.add(frameMesh, art, glass);
      } else if (customShape === 'led_strip') {
        hasLight = true;
        wallMount = customOpts.wallMount !== undefined ? customOpts.wallMount : true;
        elevatable = customOpts.elevatable !== undefined ? customOpts.elevatable : true;
        if (customOpts.y === undefined) y = 105;

        const housingMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.36, metalness: 0.72 });
        const housingDepth = Math.max(0.8, d * 0.55);
        const alu = new THREE.Mesh(
          mergeStaticGeometries([
            { geo: new THREE.BoxGeometry(w, h, housingDepth), pos: [0, h / 2, -d * 0.18] },
            { geo: new THREE.BoxGeometry(1.0, h * 1.05, d), pos: [-w / 2 + 0.5, h / 2, 0] },
            { geo: new THREE.BoxGeometry(1.0, h * 1.05, d), pos: [w / 2 - 0.5, h / 2, 0] }
          ]),
          housingMat
        );

        primaryMat = new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 1.9,
          roughness: 0.20
        });
        emissiveMat = primaryMat;

        const tubeRadius = Math.max(0.45, Math.min(h, d) * 0.34);
        const tubeLen = Math.max(2, w - 2.0);
        const diffuser = new THREE.Mesh(
          new THREE.CylinderGeometry(tubeRadius, tubeRadius, tubeLen, 14),
          primaryMat
        );
        diffuser.rotation.z = Math.PI / 2;
        diffuser.position.set(0, h / 2, d * 0.22);

        const effLen = Math.max(w, h);
        lightConfig = {
          color,
          intensity: Math.min(200, Math.max(95, effLen * 1.15)),
          distance: Math.min(340, Math.max(200, effLen * 2.2)),
          decay: 1.15,
          localPos: new THREE.Vector3(0, h / 2, 12)
        };
        g.add(alu, diffuser);
      } else {
        if (y <= 0.5) addContactShadow(g, w + 4, d + 4, 0.28);
        primaryMat = new THREE.MeshStandardMaterial({
          color,
          normalMap: woodOak.normalMap,
          normalScale: new THREE.Vector2(0.14, 0.14),
          roughness: 0.44,
          metalness: 0.03
        });

        let mesh;
        if (w >= 6 && d >= 6 && h >= 4) {
          const bevS = Math.min(0.6, w * 0.04, d * 0.04);
          const bevT = Math.min(0.6, h * 0.12);
          const boxShape = makeRoundedRectShape(w - bevS * 2, d - bevS * 2, Math.min(2.0, w * 0.08, d * 0.08));
          const boxGeo = new THREE.ExtrudeGeometry(boxShape, {
            depth: Math.max(0.5, h - bevT * 2),
            bevelEnabled: true,
            bevelSegments: 2,
            steps: 1,
            bevelSize: bevS,
            bevelThickness: bevT
          });
          boxGeo.rotateX(Math.PI / 2);
          mesh = new THREE.Mesh(boxGeo, primaryMat);
          mesh.position.y = h - bevT;
        } else {
          mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
          mesh.position.y = h / 2;
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);

        isSurfaceSupport = customOpts.isSurfaceSupport !== undefined ? !!customOpts.isSurfaceSupport : true;
        surfaceTopOffset = h;
        surfaceTopY = h;
      }
    }

    if (primaryMat) primaryMat.userData.dynamicMaterial = true;
    if (artScreenMat) artScreenMat.userData.dynamicMaterial = true;
    if (rugMat) rugMat.userData.dynamicMaterial = true;
    if (emissiveMat) emissiveMat.userData.dynamicMaterial = true;

    let startX = customOpts.x !== undefined ? customOpts.x : 118;
    let startZ = customOpts.z !== undefined ? customOpts.z : 195;
    let rotY = customOpts.rotY !== undefined ? customOpts.rotY : 0;

    if (cfg.defaultPos && customOpts.x === undefined && customOpts.z === undefined) {
      startX = cfg.defaultPos.x;
      startZ = cfg.defaultPos.z;
      rotY = cfg.defaultPos.rotY !== undefined ? cfg.defaultPos.rotY : 0;
    } else if (wallMount && customOpts.x === undefined && customOpts.z === undefined) {
      const snapped = snapToNearestWall(118, 120, w, d, { onlyClosetMouth: closetOnlySnap });
      startX = snapped.x;
      startZ = snapped.z;
      rotY = snapped.rotY;
    } else {
      const clamped = clampToRoomPolygon(startX, startZ, w, d, rotY);
      startX = clamped.x;
      startZ = clamped.z;
    }

    g.position.set(startX, y, startZ);
    g.rotation.y = rotY;

    const effectiveHasLight = hasLight || !!lightConfig;

    const itemSpec = {
      id: 'item_' + Date.now() + '_' + Math.floor(Math.random() * 9999),
      catalogType: type,
      name: customOpts.name || cfg.name || 'Mueble',
      group: g,
      w,
      d,
      h,
      elevatable,
      wallMount,
      isCore: false,
      isArt,
      isRug: !!cfg.isRug,
      hasLight: effectiveHasLight,
      isClosetDoor,
      isGuitar: type === 'guitar_tele' || type === 'guitar_fender_acustica' || type === 'guitar_acustica_pared',
      closetOnlySnap,
      isSurfaceSupport,
      customShape,
      levels,
      customizableFinish: cfg.customizableFinish !== false,
      finishColor: color,
      artStyle: customOpts.artStyle || (type === 'galeria' ? 'nordic_arch' : 'bauhaus'),
      rugStyle: customOpts.rugStyle || 'cream',
      lightEnabled: true,
      lightConfig,
      accentLights: [],
      setFinish(hex) {
        this.finishColor = hex;
        if (primaryMat) primaryMat.color.set(hex);
        if (lightConfig && effectiveHasLight) lightConfig.color = hex;
        if (emissiveMat) emissiveMat.emissive.set(hex);
      },
      setArtStyle(styleKey) {
        if (!artScreenMat) return;
        this.artStyle = styleKey;
        this.customImageData = null;
        artScreenMat.userData._customTexReqId = (artScreenMat.userData._customTexReqId || 0) + 1;
        const prevTex = artScreenMat.userData._customUserTex;
        artScreenMat.userData._customUserTex = null;
        artScreenMat.map = makeWallArtTexture(styleKey, type === 'galeria');
        artScreenMat.needsUpdate = true;
        if (prevTex && !prevTex.userData?.shared) prevTex.dispose();
      },
      setRugStyle(styleKey) {
        if (!rugMat) return;
        this.rugStyle = styleKey;
        const pbr = makeRugPBR(styleKey);
        rugMat.map = pbr.map;
        rugMat.normalMap = pbr.normalMap;
      },
      toggleLight(on) {
        lightEnabled = on !== undefined ? on : !lightEnabled;
        this.lightEnabled = lightEnabled;
        const onIntensity = (type === 'ledbar' || customShape === 'led_strip') ? 1.9 : 1.05;
        if (emissiveMat) emissiveMat.emissiveIntensity = lightEnabled ? onIntensity : 0.0;
      }
    };

    if (surfaceTopOffset !== undefined) itemSpec.surfaceTopOffset = surfaceTopOffset;
    if (surfaceTopY !== undefined) itemSpec.surfaceTopY = surfaceTopY;

    if (curtainMesh) {
      itemSpec.isCurtain = true;
      itemSpec.curtainOpen = 0;
      itemSpec.setCurtainOpen = function setCurtainOpen(t) {
        const clamped = Math.max(0, Math.min(1, Number(t) || 0));
        this.curtainOpen = clamped;
        const scaleX = 1 - clamped * 0.72;
        curtainMesh.scale.x = scaleX;
        curtainMesh.position.x = -w * 0.5 * (1 - scaleX);
      };
    }

    if (isClosetDoor) {
      if (leftLeafGroup) {
        leftLeafGroup.userData.closetLeaf = 'left';
        leftLeafGroup.traverse((c) => { c.userData.closetLeaf = 'left'; });
      }
      if (rightLeafGroup) {
        rightLeafGroup.userData.closetLeaf = 'right';
        rightLeafGroup.traverse((c) => { c.userData.closetLeaf = 'right'; });
      }
      itemSpec.leftLeafGroup = leftLeafGroup;
      itemSpec.rightLeafGroup = rightLeafGroup;
      itemSpec.doorOpenLeft = 0;
      itemSpec.doorOpenRight = 0;
      itemSpec.doorOpen = 0;
      itemSpec.setDoorLeftOpen = function setDoorLeftOpen(t) {
        if (!leftLeafGroup) return;
        const clamped = Math.max(0, Math.min(1, Number(t) || 0));
        this.doorOpenLeft = clamped;
        leftLeafGroup.position.x = doorXL + clamped * (w * 0.46);
        this.doorOpen = Math.max(this.doorOpenLeft || 0, this.doorOpenRight || 0);
      };
      itemSpec.setDoorRightOpen = function setDoorRightOpen(t) {
        if (!rightLeafGroup) return;
        const clamped = Math.max(0, Math.min(1, Number(t) || 0));
        this.doorOpenRight = clamped;
        rightLeafGroup.position.x = doorXR - clamped * (w * 0.46);
        this.doorOpen = Math.max(this.doorOpenLeft || 0, this.doorOpenRight || 0);
      };
      itemSpec.setDoorOpen = function setDoorOpen(t) {
        if (t && typeof t === 'object') {
          if (t.left !== undefined) this.setDoorLeftOpen(t.left);
          if (t.right !== undefined) this.setDoorRightOpen(t.right);
        } else {
          this.setDoorLeftOpen(t);
        }
      };
    }

    if (isArt) {
      itemSpec.customImageData = customOpts.customImageData || null;
      itemSpec.setCustomImage = function setCustomImage(dataUrl, onLoaded) {
        if (!artScreenMat) return;
        if (dataUrl) {
          this.customImageData = dataUrl;
          applyDataUrlTexture(dataUrl, artScreenMat, onLoaded);
        } else {
          this.customImageData = null;
          artScreenMat.userData._customTexReqId = (artScreenMat.userData._customTexReqId || 0) + 1;
          const prevTex = artScreenMat.userData._customUserTex;
          artScreenMat.userData._customUserTex = null;
          artScreenMat.map = makeWallArtTexture(this.artStyle, type === 'galeria');
          artScreenMat.needsUpdate = true;
          if (prevTex && !prevTex.userData?.shared) prevTex.dispose();
          onLoaded?.();
        }
      };
    }

    const item = registerMovable(itemSpec);

    if (isClosetDoor) {
      const initLeft = customOpts.doorOpenLeft !== undefined ? customOpts.doorOpenLeft : customOpts.doorOpen;
      if (initLeft !== undefined) item.setDoorLeftOpen(initLeft);
      if (customOpts.doorOpenRight !== undefined) item.setDoorRightOpen(customOpts.doorOpenRight);
    }
    if (isArt && customOpts.customImageData) {
      item.setCustomImage(customOpts.customImageData, customOpts.onImageLoaded);
    }

    return item;
  }

  return { spawnCatalogItem };
}
