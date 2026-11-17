import * as THREE from 'three';
import { clampToRoomPolygon, snapToNearestWall, DESK_HEIGHT } from '../room/constants.js';
import {
  makeWoodGrainPBR,
  makeRugPBR,
  makeWallArtTexture,
  makeSoftContactShadowTexture
} from '../room/textures.js';
import { makeRoundedRectShape } from './core.js';

export const CATALOG = {
  wpc:         { cat: 'pared',   name: 'Listones WPC',     w: 60,  d: 3,   h: 230, y: 0,   color: '#b8895a', elevatable: true,  wallMount: true,  customizableFinish: true },
  repisa:      { cat: 'pared',   name: 'Repisa flotante',  w: 80,  d: 22,  h: 4,   y: 145, color: '#d4b48c', elevatable: true,  wallMount: true,  customizableFinish: true },
  cuadro:      { cat: 'pared',   name: 'Cuadro marco',     w: 50,  d: 3,   h: 70,  y: 118, color: '#1e2024', elevatable: true,  wallMount: true,  customizableFinish: true, isArt: true },
  pegboard:    { cat: 'pared',   name: 'Pegboard Skadis',  w: 76,  d: 3,   h: 56,  y: 118, color: '#f1f5f9', elevatable: true,  wallMount: true,  customizableFinish: true },
  panel:       { cat: 'pared',   name: 'Panel acústico',   w: 60,  d: 5,   h: 60,  y: 120, color: '#334155', elevatable: true,  wallMount: true,  customizableFinish: true },

  lampara:     { cat: 'luz',     name: 'Lámpara de pie',   w: 34,  d: 34,  h: 158, y: 0,   color: '#f5ead6', elevatable: false, wallMount: false, hasLight: true, customizableFinish: true },
  velador:     { cat: 'luz',     name: 'Lámpara hongo',    w: 24,  d: 24,  h: 34,  y: 52,  color: '#fbbf24', elevatable: true,  wallMount: false, hasLight: true, customizableFinish: true },
  ledbar:      { cat: 'luz',     name: 'Tira LED pared',   w: 120, d: 2.5, h: 3,   y: 92,  color: '#fb923c', elevatable: true,  wallMount: true,  hasLight: true, customizableFinish: true },

  mesanoche:   { cat: 'muebles', name: 'Nochero moderno',  w: 45,  d: 40,  h: 52,  y: 0,   color: '#d4b48c', elevatable: false, wallMount: false, customizableFinish: true },
  cajonera:    { cat: 'muebles', name: 'Cómoda 4 cajones', w: 80,  d: 45,  h: 85,  y: 0,   color: '#ebe6dc', elevatable: false, wallMount: false, customizableFinish: true },
  zapatero:    { cat: 'muebles', name: 'Zapatero 3 niv',   w: 75,  d: 28,  h: 60,  y: 0,   color: '#1e2024', elevatable: false, wallMount: false, customizableFinish: true },
  puff:        { cat: 'muebles', name: 'Puff bouclé',      w: 72,  d: 72,  h: 40,  y: 0,   color: '#ede8de', elevatable: false, wallMount: false, customizableFinish: true },
  cortina:     { cat: 'muebles', name: 'Cortina Clóset',   w: 153, d: 8,   h: 230, y: 0,   color: '#eae5da', elevatable: false, wallMount: true,  customizableFinish: true },
  escritorio:  { cat: 'muebles', name: 'Mesa recta 80cm',  w: 120, d: 60,  h: DESK_HEIGHT, y: 0, color: '#f4f0e6', elevatable: false, wallMount: false, customizableFinish: true },

  alfombra:    { cat: 'deco',    name: 'Alfombra tejida',  w: 160, d: 110, h: 1.5, y: 0,   color: '#ebe6dc', elevatable: false, wallMount: false, isRug: true, customizableFinish: true },
  planta:      { cat: 'deco',    name: 'Planta Monstera',  w: 42,  d: 42,  h: 95,  y: 0,   color: '#f5f5f4', elevatable: false, wallMount: false, customizableFinish: true },
  sansevieria: { cat: 'deco',    name: 'Sansevieria',      w: 28,  d: 28,  h: 72,  y: 0,   color: '#d6d3cd', elevatable: false, wallMount: false, customizableFinish: true }
};

export function createCatalogSpawner(registerMovable) {
  const contactShadowTex = makeSoftContactShadowTexture();
  const woodOak = makeWoodGrainPBR('#b8895a', 0.16, 1, 2);

  function addContactShadow(g, w, d, opacity = 0.34) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.2;
    m.userData.cannotReceiveAO = true;
    g.add(m);
  }

  function spawnCatalogItem(type, customOpts = {}) {
    const cfg = CATALOG[type] || customOpts;
    const w = customOpts.w || cfg.w || 60;
    const d = customOpts.d || cfg.d || 40;
    const h = customOpts.h || cfg.h || 75;
    const y = customOpts.y !== undefined ? customOpts.y : (cfg.y || 0);
    const color = customOpts.color || cfg.color || '#e2d9c8';
    const g = new THREE.Group();

    let primaryMat = null;
    let accentLight = null;
    let emissiveMat = null;
    let artScreenMat = null;
    let rugMat = null;
    let lightEnabled = true;

    // If an external custom Three.js builder is provided (from Antigravity custom_items.js)
    if (typeof customOpts.builder === 'function') {
      const built = customOpts.builder(THREE, { w, d, h, color, makeWoodGrainPBR, makeRoundedRectShape });
      if (built) {
        g.add(built.group || built);
        primaryMat = built.primaryMat || null;
        accentLight = built.accentLight || null;
        emissiveMat = built.emissiveMat || null;
      }
    } else if (type === 'wpc') {
      const feltMat = new THREE.MeshStandardMaterial({ color: '#14161b', roughness: 0.92 });
      const felt = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.8), feltMat);
      felt.position.set(0, h / 2, -d / 2 + 0.4);
      felt.receiveShadow = true;
      g.add(felt);

      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        map: woodOak.map,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.56,
        clearcoat: 0.08
      });
      const slatCount = Math.max(4, Math.round(w / 4.8));
      const pitch = w / slatCount;
      const slatW = pitch * 0.62;
      const slatGeo = new THREE.BoxGeometry(slatW, h, d - 0.8);
      for (let i = 0; i < slatCount; i++) {
        const slat = new THREE.Mesh(slatGeo, primaryMat);
        slat.position.set(-w / 2 + pitch * (i + 0.5), h / 2, 0.4);
        slat.castShadow = true;
        slat.receiveShadow = true;
        g.add(slat);
      }
    } else if (type === 'repisa') {
      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughness: 0.36,
        clearcoat: 0.14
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
        g.add(book);
      });
      const miniPot = new THREE.Mesh(
        new THREE.CylinderGeometry(3.6, 2.8, 7, 16),
        new THREE.MeshStandardMaterial({ color: '#f5f5f4', roughness: 0.4 })
      );
      miniPot.position.set(w * 0.28, h + 3.5, 1);
      miniPot.castShadow = true;
      const miniLeaf = new THREE.Mesh(
        new THREE.SphereGeometry(4.2, 12, 10),
        new THREE.MeshStandardMaterial({ color: '#2e6f40', roughness: 0.68 })
      );
      miniLeaf.position.set(w * 0.28, h + 8.5, 1);
      g.add(miniPot, miniLeaf);
    } else if (type === 'cuadro') {
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
      const frameThick = 2.4;
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, frameThick, d), primaryMat);
      top.position.set(0, h - frameThick / 2, 0);
      const bot = new THREE.Mesh(new THREE.BoxGeometry(w, frameThick, d), primaryMat);
      bot.position.set(0, frameThick / 2, 0);
      const left = new THREE.Mesh(new THREE.BoxGeometry(frameThick, h, d), primaryMat);
      left.position.set(-w / 2 + frameThick / 2, h / 2, 0);
      const right = new THREE.Mesh(new THREE.BoxGeometry(frameThick, h, d), primaryMat);
      right.position.set(w / 2 - frameThick / 2, h / 2, 0);
      [top, bot, left, right].forEach((m) => { m.castShadow = true; m.receiveShadow = true; });

      artScreenMat = new THREE.MeshStandardMaterial({
        map: makeWallArtTexture(customOpts.artStyle || 'bauhaus'),
        roughness: 0.38
      });
      const art = new THREE.Mesh(new THREE.PlaneGeometry(w - frameThick * 2, h - frameThick * 2), artScreenMat);
      art.position.set(0, h / 2, d * 0.2);

      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(w - frameThick * 2, h - frameThick * 2),
        new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.14 })
      );
      glass.position.set(0, h / 2, d * 0.45);
      g.add(top, bot, left, right, art, glass);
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
      for (let gx = -w * 0.38; gx <= w * 0.38; gx += 12) {
        for (let gy = 10; gy <= h - 10; gy += 12) {
          const slot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.2, 0.2), holeMat);
          slot.position.set(gx, gy, 0.9);
          g.add(slot);
        }
      }
      const tray = new THREE.Mesh(new THREE.BoxGeometry(28, 3, 9), primaryMat);
      tray.position.set(-16, 16, 5);
      tray.castShadow = true;
      g.add(tray);
    } else if (type === 'panel') {
      primaryMat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.94, sheen: 0.5 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2.2), primaryMat);
      base.position.set(0, h / 2, -d / 2 + 1.1);
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);
      const ribs = 6;
      const rw = w / ribs;
      for (let i = 0; i < ribs; i++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.65, h - 2, d - 2.2), primaryMat);
        rib.position.set(-w / 2 + rw * (i + 0.5), h / 2, 0.8);
        rib.castShadow = true;
        rib.receiveShadow = true;
        g.add(rib);
      }
    } else if (type === 'lampara') {
      addContactShadow(g, w + 10, d + 10, 0.35);
      const metalMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.35, metalness: 0.72 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.38, w * 0.42, 2.8, 24), metalMat);
      base.position.y = 1.4;
      base.castShadow = true;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, h - 28, 14), metalMat);
      pole.position.y = (h - 28) / 2 + 2.4;
      pole.castShadow = true;

      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        emissive: '#ffb74d',
        emissiveIntensity: 0.95,
        roughness: 0.62,
        sheen: 0.5,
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

      accentLight = new THREE.PointLight('#ffcf87', 170, 320, 1.15);
      accentLight.position.set(0, h - 14, 0);
      g.add(base, pole, shade, bulb, accentLight);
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
      accentLight = new THREE.PointLight(color, 115, 240, 1.15);
      accentLight.position.set(0, h * 0.52, 0);
      g.add(base, dome, accentLight);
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
      accentLight = new THREE.PointLight(color, 135, 260, 1.15);
      accentLight.position.set(0, h / 2, 12);
      g.add(alu, diffuser, accentLight);
    } else if (type === 'mesanoche') {
      addContactShadow(g, w + 8, d + 8, 0.36);
      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.25, 0.25),
        roughness: 0.42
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
      g.add(body, drawerLine, knob);
      [[-w / 2 + 4, -d / 2 + 4], [w / 2 - 4, -d / 2 + 4], [-w / 2 + 4, d / 2 - 4], [w / 2 - 4, d / 2 - 4]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.0, legH, 12), primaryMat);
        leg.position.set(lx, legH / 2, lz);
        leg.castShadow = true;
        g.add(leg);
      });
    } else if (type === 'cajonera') {
      addContactShadow(g, w + 10, d + 10, 0.38);
      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.2, 0.2),
        roughness: 0.42
      });
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w, h - 6, d), primaryMat);
      cabinet.position.y = 6 + (h - 6) / 2;
      cabinet.castShadow = true;
      cabinet.receiveShadow = true;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w - 4, 6, d - 4), new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.6 }));
      plinth.position.y = 3;
      g.add(cabinet, plinth);

      const handleMat = new THREE.MeshStandardMaterial({ color: '#18181b', metalness: 0.7, roughness: 0.28 });
      const gapMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 });
      const drawerStep = (h - 10) / 4;
      for (let i = 0; i < 4; i++) {
        const dy = 8 + drawerStep * (i + 0.5);
        const gap = new THREE.Mesh(new THREE.BoxGeometry(w - 2, 0.6, 0.8), gapMat);
        gap.position.set(0, dy - drawerStep / 2, d / 2 - 0.1);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(12, 1.2, 2.0), handleMat);
        handle.position.set(0, dy + 2, d / 2 + 0.8);
        g.add(gap, handle);
      }
    } else if (type === 'zapatero') {
      addContactShadow(g, w + 6, d + 6, 0.32);
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.4 });
      const woodTop = new THREE.Mesh(
        new THREE.BoxGeometry(w, 2.4, d),
        new THREE.MeshStandardMaterial({ color: '#c49a6c', map: woodOak.map, roughness: 0.45 })
      );
      woodTop.position.y = h - 1.2;
      woodTop.castShadow = true;
      g.add(woodTop);
      [[-w / 2 + 2, -d / 2 + 2], [w / 2 - 2, -d / 2 + 2], [-w / 2 + 2, d / 2 - 2], [w / 2 - 2, d / 2 - 2]].forEach(([lx, lz]) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(2.4, h, 2.4), primaryMat);
        post.position.set(lx, h / 2, lz);
        post.castShadow = true;
        g.add(post);
      });
      [10, 28, 44].forEach((sy) => {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(w - 4, 1.5, d - 3), primaryMat);
        shelf.position.y = sy;
        shelf.castShadow = true;
        g.add(shelf);
      });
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
      g.add(curtain);
    } else if (type === 'escritorio') {
      addContactShadow(g, w + 8, d + 8, 0.32);
      primaryMat = new THREE.MeshPhysicalMaterial({
        color,
        normalMap: woodOak.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.28,
        clearcoat: 0.18
      });
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 2.5, d), primaryMat);
      top.position.y = h - 1.25;
      top.castShadow = true;
      top.receiveShadow = true;
      g.add(top);
      const legMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.42, metalness: 0.65 });
      [[-w / 2 + 4, -d / 2 + 4], [w / 2 - 4, -d / 2 + 4], [-w / 2 + 4, d / 2 - 4], [w / 2 - 4, d / 2 - 4]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(3.5, h - 2.5, 3.5), legMat);
        leg.position.set(lx, (h - 2.5) / 2, lz);
        leg.castShadow = true;
        g.add(leg);
      });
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
      primaryMat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.15 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.30, w * 0.24, h * 0.30, 22), primaryMat);
      pot.position.y = h * 0.15;
      pot.castShadow = true;
      pot.receiveShadow = true;
      const soil = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.28, w * 0.28, 1.5, 18),
        new THREE.MeshStandardMaterial({ color: '#2b2118', roughness: 0.95 })
      );
      soil.position.y = h * 0.29;
      g.add(pot, soil);

      const leafMat = new THREE.MeshPhysicalMaterial({
        color: '#1e6b3a',
        roughness: 0.38,
        clearcoat: 0.22,
        side: THREE.DoubleSide
      });
      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, 0);
      leafShape.bezierCurveTo(10, 4, 13, 15, 7, 24);
      leafShape.bezierCurveTo(3, 28, 0, 29, 0, 29);
      leafShape.bezierCurveTo(0, 29, -3, 28, -7, 24);
      leafShape.bezierCurveTo(-13, 15, -10, 4, 0, 0);
      const leafGeo = new THREE.ShapeGeometry(leafShape, 12);

      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2 + (i % 2) * 0.25;
        const heightFrac = 0.45 + (i % 3) * 0.18;
        const stemCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, h * 0.28, 0),
          new THREE.Vector3(Math.cos(ang) * w * 0.15, h * heightFrac, Math.sin(ang) * w * 0.15),
          new THREE.Vector3(Math.cos(ang) * w * 0.32, h * (heightFrac + 0.12), Math.sin(ang) * w * 0.32)
        ]);
        const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 8, 0.55, 6, false), leafMat);
        stem.castShadow = true;

        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.scale.setScalar(0.75 + (i % 3) * 0.14);
        leaf.position.set(Math.cos(ang) * w * 0.32, h * (heightFrac + 0.12), Math.sin(ang) * w * 0.32);
        leaf.rotation.y = -ang + Math.PI / 2;
        leaf.rotation.x = 0.85 + (i % 3) * 0.15;
        leaf.castShadow = true;
        g.add(stem, leaf);
      }
    } else if (type === 'sansevieria') {
      addContactShadow(g, w * 0.9, d * 0.9, 0.30);
      primaryMat = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.38, w * 0.34, h * 0.32, 20), primaryMat);
      pot.position.y = h * 0.16;
      pot.castShadow = true;
      g.add(pot);
      const bladeMat = new THREE.MeshPhysicalMaterial({ color: '#3b6e4c', roughness: 0.42, clearcoat: 0.18, side: THREE.DoubleSide });
      for (let i = 0; i < 11; i++) {
        const ang = (i / 11) * Math.PI * 2;
        const r = (i % 3) * 2.5 + 1.5;
        const bh = h * (0.48 + (i % 4) * 0.11);
        const blade = new THREE.Mesh(new THREE.ConeGeometry(2.6, bh, 4), bladeMat);
        blade.scale.set(1, 1, 0.22);
        blade.position.set(Math.cos(ang) * r, h * 0.28 + bh * 0.45, Math.sin(ang) * r);
        blade.rotation.y = -ang;
        blade.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.06;
        blade.castShadow = true;
        g.add(blade);
      }
    } else {
      addContactShadow(g, w + 4, d + 4, 0.28);
      primaryMat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.48
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
      mesh.position.y = h / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }

    let startX = customOpts.x !== undefined ? customOpts.x : 118;
    let startZ = customOpts.z !== undefined ? customOpts.z : 195;
    let rotY = customOpts.rotY !== undefined ? customOpts.rotY : 0;

    if (cfg.wallMount && customOpts.x === undefined && customOpts.z === undefined) {
      const snapped = snapToNearestWall(118, 120, w, d);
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

    const item = registerMovable({
      id: 'item_' + Date.now() + '_' + Math.floor(Math.random() * 9999),
      catalogType: type,
      name: customOpts.name || cfg.name || 'Mueble',
      group: g,
      w,
      d,
      h,
      elevatable: customOpts.elevatable !== undefined ? customOpts.elevatable : !!cfg.elevatable,
      wallMount: customOpts.wallMount !== undefined ? customOpts.wallMount : !!cfg.wallMount,
      isCore: false,
      isArt: !!cfg.isArt,
      isRug: !!cfg.isRug,
      hasLight: !!cfg.hasLight || !!accentLight,
      customizableFinish: cfg.customizableFinish !== false,
      finishColor: color,
      artStyle: customOpts.artStyle || 'bauhaus',
      rugStyle: customOpts.rugStyle || 'cream',
      lightEnabled: true,
      accentLights: accentLight ? [accentLight] : [],
      setFinish(hex) {
        this.finishColor = hex;
        if (primaryMat) primaryMat.color.set(hex);
        if (accentLight && cfg.hasLight) accentLight.color.set(hex);
        if (emissiveMat) emissiveMat.emissive.set(hex);
      },
      setArtStyle(styleKey) {
        if (!artScreenMat) return;
        this.artStyle = styleKey;
        if (artScreenMat.map) artScreenMat.map.dispose();
        artScreenMat.map = makeWallArtTexture(styleKey);
        artScreenMat.needsUpdate = true;
      },
      setRugStyle(styleKey) {
        if (!rugMat) return;
        this.rugStyle = styleKey;
        const pbr = makeRugPBR(styleKey);
        if (rugMat.map) rugMat.map.dispose();
        if (rugMat.normalMap) rugMat.normalMap.dispose();
        rugMat.map = pbr.map;
        rugMat.normalMap = pbr.normalMap;
        rugMat.needsUpdate = true;
      },
      toggleLight(on) {
        lightEnabled = on !== undefined ? on : !lightEnabled;
        this.lightEnabled = lightEnabled;
        if (accentLight) accentLight.visible = lightEnabled;
        if (emissiveMat) emissiveMat.emissiveIntensity = lightEnabled ? (type === 'ledbar' ? 1.9 : 1.05) : 0.0;
      }
    });

    return item;
  }

  return { spawnCatalogItem };
}
