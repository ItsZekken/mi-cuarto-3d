/**
 * custom_items.js — Registro de Artículos Personalizados / Scrapeados en Antigravity
 * ----------------------------------------------------------------------------------
 * Cuando compartas el enlace de un mueble o accesorio en un chat de Antigravity,
 * el agente extraerá sus medidas reales en cm y agregará aquí su modelo 3D.
 * Aparecerán automáticamente en la pestaña "Míos" de "+ Añadir".
 */
window.CUSTOM_ROOM_ITEMS = [
  {
    id: 'elevador_monitor',
    name: 'Elevador Monitor',
    dimsLabel: '60×22×9',
    w: 60,
    d: 22,
    h: 9,
    y: 81.5,
    color: '#b8895a',
    elevatable: true,
    wallMount: false,
    builder(THREE, { w, d, h, color, makeWoodGrainPBR }) {
      const g = new THREE.Group();
      const wood = makeWoodGrainPBR(color, 0.14, 1, 1);
      const topMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: wood.map, normalMap: wood.normalMap, roughness: 0.35 });
      const legMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.4, metalness: 0.6 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 2.0, d), topMat);
      top.position.y = h - 1.0;
      top.castShadow = true;
      top.receiveShadow = true;
      const legL = new THREE.Mesh(new THREE.BoxGeometry(2.0, h - 2.0, d - 2), legMat);
      legL.position.set(-w / 2 + 4, (h - 2.0) / 2, 0);
      legL.castShadow = true;
      const legR = new THREE.Mesh(new THREE.BoxGeometry(2.0, h - 2.0, d - 2), legMat);
      legR.position.set(w / 2 - 4, (h - 2.0) / 2, 0);
      legR.castShadow = true;
      g.add(top, legL, legR);
      return { group: g, primaryMat: topMat };
    }
  },
  {
    id: 'guitar_stand',
    name: 'Atril Guitarra',
    dimsLabel: '38×34×42',
    w: 38,
    d: 34,
    h: 42,
    y: 0,
    color: '#18181b',
    elevatable: false,
    wallMount: false,
    builder(THREE, { w, d, h, color }) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.65 });
      [-w * 0.36, w * 0.36].forEach((lx) => {
        const legF = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, h, 10), mat);
        legF.position.set(lx, h / 2, d * 0.15);
        legF.rotation.x = -0.32;
        legF.castShadow = true;
        const legB = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, h, 10), mat);
        legB.position.set(lx, h / 2, -d * 0.15);
        legB.rotation.x = 0.32;
        legB.castShadow = true;
        g.add(legF, legB);
      });
      const cradle = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 2.2, 4), mat);
      cradle.position.set(0, 12, d * 0.25);
      g.add(cradle);
      return { group: g, primaryMat: mat };
    }
  }
];

if (typeof window.registerRoomCustomItems === 'function') {
  window.registerRoomCustomItems(window.CUSTOM_ROOM_ITEMS);
}
