import * as THREE from 'three';
import { DESK_HEIGHT } from '../room/constants.js';
import {
  makeBedsheetMap,
  getFabricWeaveNormalMap,
  makeWoodGrainPBR,
  makeMonitorScreenTexture,
  makeChairMeshTexture,
  makePianoKeysTexture,
  makeSoftContactShadowTexture
} from '../room/textures.js';

export function makeRoundedRectShape(w, d, r) {
  const hw = w / 2, hd = d / 2;
  const cr = Math.min(r, hw * 0.45, hd * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hd);
  s.lineTo(hw - cr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + cr);
  s.lineTo(hw, hd - cr);
  s.quadraticCurveTo(hw, hd, hw - cr, hd);
  s.lineTo(-hw + cr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - cr);
  s.lineTo(-hw, -hd + cr);
  s.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);
  s.closePath();
  return s;
}

export function createCoreFurniture(registerMovable) {
  const contactShadowTex = makeSoftContactShadowTexture();
  const keysTex = makePianoKeysTexture();
  const monitorTex = makeMonitorScreenTexture();
  const chairMeshTex = makeChairMeshTexture();
  const deskWoodPBR = makeWoodGrainPBR('#f3efe4', 0.045, 2, 2);
  const fabricNormal = getFabricWeaveNormalMap();

  function makeContactShadow(w, d, opacity = 0.40) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity,
        depthWrite: false
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.22;
    m.userData.cannotReceiveAO = true;
    return m;
  }

  // ---------------------------------------------------------------------------
  // 1. FLOATING L-DESK (80 cm HEIGHT!) + PC SETUP + ERGONOMIC MESH CHAIR
  // ---------------------------------------------------------------------------
  function createLDeskItem() {
    const g = new THREE.Group();
    const deskY = DESK_HEIGHT; // Exact 80.0 cm custom-cut desk!

    const melamineMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: deskWoodPBR.map,
      normalMap: deskWoodPBR.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.24,
      metalness: 0.03,
      clearcoat: 0.22,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.80
    });
    const bracketMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.30, metalness: 0.35 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#16181e', roughness: 0.36, metalness: 0.30 });

    const lShape = new THREE.Shape();
    lShape.moveTo(-41, -78);
    lShape.quadraticCurveTo(-41, -80, -39, -80);
    lShape.lineTo(39, -80);
    lShape.quadraticCurveTo(41, -80, 41, -78);
    lShape.lineTo(41, -42);
    lShape.quadraticCurveTo(41, -40, 39, -40);
    lShape.lineTo(16, -40);
    lShape.quadraticCurveTo(14, -40, 14, -38);
    lShape.lineTo(14, 78);
    lShape.quadraticCurveTo(14, 80, 12, 80);
    lShape.lineTo(-39, 80);
    lShape.quadraticCurveTo(-41, 80, -41, 78);
    lShape.closePath();

    const lTopGeo = new THREE.ExtrudeGeometry(lShape, {
      depth: 2.0,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 0.4,
      bevelThickness: 0.4
    });
    lTopGeo.rotateX(Math.PI / 2);
    const lTopMesh = new THREE.Mesh(lTopGeo, melamineMat);
    lTopMesh.position.y = deskY + 1.0;
    lTopMesh.castShadow = true;
    lTopMesh.receiveShadow = true;
    g.add(lTopMesh);

    [-58, -5, 58].forEach((bz) => {
      const br = new THREE.Mesh(new THREE.BoxGeometry(34, 1.4, 2.2), bracketMat);
      br.position.set(-41 + 18, deskY - 1.5, bz);
      br.castShadow = true;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 26, 10), bracketMat);
      strut.position.set(-41 + 14, deskY - 8, bz);
      strut.rotation.z = 0.95;
      g.add(br, strut);
    });

    // PC Tower in L-Corner + subtle real internal glow + White Router
    const pcGroup = new THREE.Group();
    pcGroup.position.set(-16, deskY + 1.4, -61);
    pcGroup.rotation.y = -0.22;

    const pcChassis = new THREE.Mesh(new THREE.BoxGeometry(41, 42, 20.5), darkMat);
    pcChassis.position.y = 21;
    pcChassis.castShadow = true;
    pcChassis.receiveShadow = true;
    pcGroup.add(pcChassis);

    const pcRecess = new THREE.Mesh(
      new THREE.BoxGeometry(35, 34, 1.5),
      new THREE.MeshStandardMaterial({ color: '#0a0d14', roughness: 0.6 })
    );
    pcRecess.position.set(-1, 21.5, 9.8);
    const cpuCooler = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.6, 12, 24),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 1.4 })
    );
    cpuCooler.position.set(-4, 25, 9.9);
    const gpuBar = new THREE.Mesh(
      new THREE.BoxGeometry(21, 3.6, 2),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.3 })
    );
    gpuBar.position.set(-2, 16.5, 9.8);

    const pcGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(36.5, 35.5),
      new THREE.MeshPhysicalMaterial({
        color: '#1e293b',
        roughness: 0.06,
        metalness: 0.82,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.58
      })
    );
    pcGlass.position.set(-1, 21.5, 10.45);

    const pcGlowLight = new THREE.PointLight('#38bdf8', 38, 95, 1.2);
    pcGlowLight.position.set(-2, 24, 15);
    pcGroup.add(pcGlowLight);

    const whiteRouter = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 5.4, 3.8, 28),
      new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.22, clearcoat: 0.3 })
    );
    whiteRouter.position.set(-12.5, 43.9, -2);
    whiteRouter.castShadow = true;
    pcGroup.add(pcRecess, cpuCooler, gpuBar, pcGlass, whiteRouter);
    g.add(pcGroup);

    // 24" Monitor on VESA Arm + Realistic Wallpaper Display
    const monPost = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 28, 16), darkMat);
    monPost.position.set(-37, deskY + 14, 5);
    const monScreen = new THREE.Mesh(new THREE.BoxGeometry(2.0, 32, 54), darkMat);
    monScreen.position.set(-29, deskY + 28, 5);
    monScreen.rotation.y = 0.05;
    monScreen.castShadow = true;

    const monDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(51.5, 29.5),
      new THREE.MeshStandardMaterial({
        map: monitorTex,
        emissiveMap: monitorTex,
        emissive: '#ffffff',
        emissiveIntensity: 0.62,
        roughness: 0.58,
        metalness: 0.02
      })
    );
    monDisplay.rotation.y = Math.PI / 2;
    monDisplay.position.set(1.06, 0, 0);
    monScreen.add(monDisplay);

    const monGlowLight = new THREE.PointLight('#7dd3fc', 14, 110, 1.2);
    monGlowLight.position.set(-18, deskY + 28, 5);
    g.add(monPost, monScreen, monGlowLight);

    // Compact speakers
    [-24, 34].forEach((sz) => {
      const spk = new THREE.Mesh(new THREE.BoxGeometry(8, 11.5, 7.5), darkMat);
      spk.position.set(-28, deskY + 7.1, sz);
      spk.castShadow = true;
      g.add(spk);
    });

    // Deskpad, Mechanical Keyboard, Mouse, Headphones, Boom Mic, 2 Gamepads & White Power Strip
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(31, 0.35, 68),
      new THREE.MeshStandardMaterial({ color: '#18191e', roughness: 0.90 })
    );
    pad.position.set(-9, deskY + 1.5, 8);
    pad.receiveShadow = true;

    const keyboard = new THREE.Mesh(
      new THREE.BoxGeometry(13, 1.6, 36),
      new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.45 })
    );
    keyboard.position.set(-8, deskY + 2.3, 10);
    keyboard.rotation.z = -0.06;
    keyboard.castShadow = true;

    const mouse = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.32 })
    );
    mouse.scale.set(1.5, 0.55, 0.95);
    mouse.position.set(-7, deskY + 2.1, -16);

    const hpGroup = new THREE.Group();
    hpGroup.position.set(-14, deskY + 2.7, 39);
    hpGroup.rotation.y = 0.4;
    const hpBand = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.9, 12, 24, Math.PI * 1.25), darkMat);
    hpBand.rotation.x = Math.PI / 2;
    const earGeo = new THREE.CylinderGeometry(3.4, 3.4, 2.4, 18);
    const earL = new THREE.Mesh(earGeo, darkMat);
    earL.position.set(-5.2, 0, 2.2);
    const earR = new THREE.Mesh(earGeo, darkMat);
    earR.position.set(5.2, 0, 2.2);
    hpGroup.add(hpBand, earL, earR);

    const boomLower = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 36, 12), darkMat);
    boomLower.position.set(-14, deskY + 15, 62);
    boomLower.rotation.x = -0.50;
    const boomUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 30, 12), darkMat);
    boomUpper.position.set(-18, deskY + 30, 45);
    boomUpper.rotation.x = 0.44;
    const micBody = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.3, 11, 14), darkMat);
    micBody.rotation.z = Math.PI / 3;
    micBody.position.set(-18, deskY + 35, 32);

    // White surge power strip visible on front-left desk edge in photo
    const powerStrip = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 2.8, 22),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
    );
    powerStrip.position.set(2, deskY + 2.5, 65);
    powerStrip.rotation.y = 0.2;

    function makeGamepad() {
      const gp = new THREE.Group();
      const center = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 2.2, 16), darkMat);
      center.scale.set(1.2, 1, 1.8);
      const gripL = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.2, 9, 12), darkMat);
      gripL.rotation.z = Math.PI / 2;
      gripL.rotation.y = 0.35;
      gripL.position.set(1.5, 0, -4.5);
      const gripR = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.2, 9, 12), darkMat);
      gripR.rotation.z = Math.PI / 2;
      gripR.rotation.y = -0.35;
      gripR.position.set(1.5, 0, 4.5);
      gp.add(center, gripL, gripR);
      return gp;
    }
    const gp1 = makeGamepad();
    gp1.position.set(-3, deskY + 2.4, 52);
    gp1.rotation.y = 0.25;
    const gp2 = makeGamepad();
    gp2.position.set(3, deskY + 2.4, 46);
    gp2.rotation.y = -0.22;

    // Subwoofer under desk
    const subwoofer = new THREE.Mesh(new THREE.BoxGeometry(20, 26, 22), darkMat);
    subwoofer.position.set(-28, 13, 46);
    subwoofer.castShadow = true;

    g.add(pad, keyboard, mouse, hpGroup, boomLower, boomUpper, micBody, powerStrip, gp1, gp2, subwoofer);

    // Curved Ergonomic Breathable Mesh Chair + Draped Cream T-Shirt
    const chair = new THREE.Group();
    chair.position.set(15, 0, 10);
    chair.rotation.y = -0.32;
    chair.add(makeContactShadow(62, 62, 0.42));

    const chromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.14, metalness: 0.94 });
    const meshFabricMat = new THREE.MeshStandardMaterial({
      map: chairMeshTex,
      roughness: 0.82
    });

    const gasLift = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 39, 16), chromeMat);
    gasLift.position.y = 25;
    chair.add(gasLift);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 26, 12), chromeMat);
      leg.rotation.z = Math.PI / 2;
      leg.rotation.y = -a;
      leg.position.set(Math.cos(a) * 13, 5.5, Math.sin(a) * 13);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 2.2, 14), darkMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(Math.cos(a) * 25, 2.3, Math.sin(a) * 25);
      chair.add(leg, wheel);
    }

    const seat = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 6.5, 24), meshFabricMat);
    seat.scale.set(1.02, 1, 1.05);
    seat.position.y = 46;
    seat.castShadow = true;
    seat.receiveShadow = true;

    const backCurve = new THREE.CylinderGeometry(24, 22, 52, 24, 1, true, -0.85, 1.7);
    const back = new THREE.Mesh(
      backCurve,
      new THREE.MeshStandardMaterial({ map: chairMeshTex, roughness: 0.85, side: THREE.DoubleSide })
    );
    back.position.set(0, 75, 0);
    back.castShadow = true;

    [-21, 21].forEach((az) => {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 24, 12), darkMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(4, 60, az);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 15, 10), darkMat);
      post.position.set(4, 52, az);
      chair.add(arm, post);
    });

    const shirtGeoChair = new THREE.SphereGeometry(19, 24, 18);
    const posAttr = shirtGeoChair.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const py = posAttr.getY(i);
      const pz = posAttr.getZ(i);
      posAttr.setX(i, posAttr.getX(i) * 0.34 + Math.sin(py * 0.25) * 1.1);
      posAttr.setY(i, py * 1.15);
      posAttr.setZ(i, pz * 1.05);
    }
    shirtGeoChair.computeVertexNormals();
    const drapedShirt = new THREE.Mesh(
      shirtGeoChair,
      new THREE.MeshPhysicalMaterial({ color: '#f3efe6', roughness: 0.88, sheen: 0.55 })
    );
    drapedShirt.position.set(20.5, 80, 2);
    drapedShirt.castShadow = true;

    chair.add(seat, back, drapedShirt);
    g.add(chair);

    const lShapePts = [
      { lx: -41, lz: -80 },
      { lx:  41, lz: -80 },
      { lx:  41, lz: -40 },
      { lx:  14, lz: -40 },
      { lx:  14, lz:  80 },
      { lx: -41, lz:  80 }
    ];

    const item = registerMovable({
      id: 'desk',
      name: 'Escritorio en L (80 cm)',
      group: g,
      w: 82,
      d: 160,
      h: 124,
      isCore: true,
      samplePts: lShapePts,
      customizableFinish: true,
      setFinish(hex) {
        melamineMat.color.set(hex);
      }
    });
    item.accentLights = [pcGlowLight, monGlowLight];
    return item;
  }

  // ---------------------------------------------------------------------------
  // 2. ULTRA-SOFT DOUBLE BED (190 x 120 x 55 cm) WITH LIVE BEDSHEET DESIGNER
  // ---------------------------------------------------------------------------
  function createBedItem() {
    const g = new THREE.Group();
    const W = 120, D = 190;
    g.add(makeContactShadow(W + 20, D + 20, 0.46));

    const chromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.16, metalness: 0.94 });
    [
      [-W / 2 + 10, -D / 2 + 10], [W / 2 - 10, -D / 2 + 10],
      [-W / 2 + 10, 0],           [W / 2 - 10, 0],
      [-W / 2 + 10, D / 2 - 10],  [W / 2 - 10, D / 2 - 10]
    ].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.3, 4.5, 18), chromeMat);
      foot.position.set(fx, 2.25, fz);
      g.add(foot);
    });

    const sommierShape = makeRoundedRectShape(W - 3.6, D - 3.6, 7.5);
    const sommierGeo = new THREE.ExtrudeGeometry(sommierShape, {
      depth: 22.5,
      bevelEnabled: true,
      bevelSegments: 5,
      steps: 1,
      bevelSize: 1.8,
      bevelThickness: 1.8
    });
    sommierGeo.rotateX(Math.PI / 2);
    const sommier = new THREE.Mesh(
      sommierGeo,
      new THREE.MeshPhysicalMaterial({
        color: '#1b1d23',
        roughness: 0.65,
        sheen: 0.55,
        sheenColor: new THREE.Color('#3f4350'),
        sheenRoughness: 0.8
      })
    );
    sommier.position.y = 28.5;
    sommier.castShadow = true;
    sommier.receiveShadow = true;
    g.add(sommier);

    // Plush rounded pillow-top mattress
    const matGeo = new THREE.BoxGeometry(W, 25, D, 36, 10, 48);
    const mPos = matGeo.attributes.position;
    const mUv = matGeo.attributes.uv;
    const hw = W / 2, hd = D / 2;
    const cornerR = 11.0;

    for (let i = 0; i < mPos.count; i++) {
      let vx = mPos.getX(i);
      let vy = mPos.getY(i);
      let vz = mPos.getZ(i);

      const ix = Math.max(-(hw - cornerR), Math.min(hw - cornerR, vx));
      const iz = Math.max(-(hd - cornerR), Math.min(hd - cornerR, vz));
      const dx = vx - ix;
      const dz = vz - iz;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-4) {
        const maxR = Math.max(Math.abs(dx) / cornerR, Math.abs(dz) / cornerR);
        const targetDist = Math.min(cornerR, dist / Math.max(1e-4, maxR));
        vx = ix + (dx / dist) * targetDist;
        vz = iz + (dz / dist) * targetDist;
      }

      const ny = vy / 12.5;
      const edgeDistX = Math.max(0, (Math.abs(vx) - (hw - cornerR)) / cornerR);
      const edgeDistZ = Math.max(0, (Math.abs(vz) - (hd - cornerR)) / cornerR);
      const edgeFactor = Math.hypot(edgeDistX, edgeDistZ);

      const sideBulge = (1 - ny * ny) * 1.4;
      if (Math.abs(vx) > hw * 0.5) vx += Math.sign(vx) * sideBulge * (Math.abs(vx) / hw);
      if (Math.abs(vz) > hd * 0.5) vz += Math.sign(vz) * sideBulge * (Math.abs(vz) / hd);

      if (ny > 0) {
        const bevelDrop = Math.pow(Math.min(1.2, edgeFactor), 2.4) * 4.2;
        const centerCrown = Math.cos((vx / hw) * Math.PI * 0.5) * Math.cos((vz / hd) * Math.PI * 0.5) * 1.8;
        const sheetWave = Math.sin(vx * 0.085 + vz * 0.03) * Math.cos(vz * 0.075) * 0.55;
        vy = vy - bevelDrop + centerCrown + sheetWave;
      } else {
        const botBevel = Math.pow(Math.min(1.2, edgeFactor), 2.6) * 2.0;
        vy = vy + botBevel;
      }

      mPos.setXYZ(i, vx, vy, vz);
      mUv.setXY(i, (vx + hw) / W, (vz + hd) / D);
    }
    matGeo.computeVertexNormals();

    const sheetMat = new THREE.MeshPhysicalMaterial({
      map: makeBedsheetMap('floral'),
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.86,
      sheen: 0.82,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#ffffff'),
      envMapIntensity: 0.52
    });

    const mattress = new THREE.Mesh(matGeo, sheetMat);
    mattress.position.y = 42.5;
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    g.add(mattress);

    function makePlumpPillow() {
      const pGeo = new THREE.BoxGeometry(50, 4, 34, 24, 6, 18);
      const pAttr = pGeo.attributes.position;
      const pUv = pGeo.attributes.uv;
      for (let i = 0; i < pAttr.count; i++) {
        let px = pAttr.getX(i);
        let py = pAttr.getY(i);
        let pz = pAttr.getZ(i);
        const u = (px + 25) / 50;
        const v = (pz + 17) / 34;
        const puff = Math.pow(Math.sin(u * Math.PI) * Math.sin(v * Math.PI), 0.72);
        pz *= (0.86 + 0.14 * Math.sin(u * Math.PI));
        px *= (0.90 + 0.10 * Math.sin(v * Math.PI));
        const newY = py * 0.25 + (py >= 0 ? 1 : -0.65) * puff * 7.6;
        pAttr.setXYZ(i, px, newY, pz);
        pUv.setXY(i, u * 0.45, v * 0.35);
      }
      pGeo.computeVertexNormals();
      const mesh = new THREE.Mesh(pGeo, sheetMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    }

    const pillowL = makePlumpPillow();
    pillowL.position.set(-28, 58.2, -D / 2 + 25);
    pillowL.rotation.x = 0.14;
    pillowL.rotation.y = 0.05;

    const pillowR = makePlumpPillow();
    pillowR.position.set(28, 58.6, -D / 2 + 26);
    pillowR.rotation.x = 0.18;
    pillowR.rotation.y = -0.08;
    g.add(pillowL, pillowR);

    // Casually draped throw blanket with soft cloth folds & rounded drape
    const blanketGeo = new THREE.BoxGeometry(122, 6.2, 54, 30, 5, 18);
    const bPos = blanketGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      let bx = bPos.getX(i);
      let by = bPos.getY(i);
      let bz = bPos.getZ(i);
      const ax = Math.abs(bx) / 61;
      const az = Math.abs(bz) / 27;
      const edgeDropX = Math.pow(Math.max(0, ax - 0.84) / 0.16, 1.8) * 6.2;
      const edgeDropZ = Math.pow(Math.max(0, az - 0.82) / 0.18, 2.0) * 2.4;
      const fold = Math.sin(bx * 0.14 + bz * 0.09) * 0.85 + Math.cos(bz * 0.22) * 0.55;
      by = by - edgeDropX - edgeDropZ + (by > 0 ? fold : fold * 0.3);
      if (ax > 0.92 && az > 0.88) {
        bx *= 0.96;
        bz *= 0.96;
      }
      bPos.setXYZ(i, bx, by, bz);
    }
    blanketGeo.computeVertexNormals();
    const blanketMat = new THREE.MeshPhysicalMaterial({
      color: '#3b4d63',
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.90,
      sheen: 0.85,
      sheenRoughness: 0.78
    });
    const blanket = new THREE.Mesh(blanketGeo, blanketMat);
    blanket.position.set(0, 55.2, D / 2 - 35);
    blanket.castShadow = true;
    blanket.receiveShadow = true;
    g.add(blanket);

    const bedState = {
      sheetStyle: 'floral',
      sheetHex: '#f2f1ec',
      blanketColor: '#3b4d63'
    };

    function setBedsheetStyle(styleKey, customHex) {
      bedState.sheetStyle = styleKey;
      if (customHex) bedState.sheetHex = customHex;
      if (sheetMat.map) sheetMat.map.dispose();
      sheetMat.map = makeBedsheetMap(styleKey, bedState.sheetHex);
      sheetMat.needsUpdate = true;
    }

    function setBlanketStyle(colorOrNone) {
      bedState.blanketColor = colorOrNone;
      if (colorOrNone === 'none') {
        blanket.visible = false;
      } else {
        blanket.visible = true;
        blanketMat.color.set(colorOrNone);
      }
    }

    return registerMovable({
      id: 'bed',
      name: 'Cama Doble (190×120)',
      group: g,
      w: W,
      d: D,
      h: 55,
      isCore: true,
      isBed: true,
      bedState,
      setBedsheetStyle,
      setBlanketStyle
    });
  }

  // ---------------------------------------------------------------------------
  // 3. RED 61-KEY PIANO ON BLACK X-STAND (82 cm)
  // ---------------------------------------------------------------------------
  function createPianoItem() {
    const g = new THREE.Group();
    const W = 82, D = 27, standH = 71;
    g.add(makeContactShadow(W + 10, 48, 0.38));

    const blackMetal = new THREE.MeshStandardMaterial({ color: '#141519', roughness: 0.34, metalness: 0.75 });
    const redBodyMat = new THREE.MeshPhysicalMaterial({
      color: '#dc2626',
      roughness: 0.24,
      metalness: 0.12,
      clearcoat: 0.52,
      clearcoatRoughness: 0.20
    });

    [-W * 0.34, W * 0.34].forEach((lx) => {
      const bar1 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 82, 12), blackMetal);
      bar1.position.set(lx, standH / 2, 0);
      bar1.rotation.x = 0.54;
      bar1.castShadow = true;
      const bar2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 82, 12), blackMetal);
      bar2.position.set(lx, standH / 2, 0);
      bar2.rotation.x = -0.54;
      bar2.castShadow = true;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 42, 12), blackMetal);
      foot.rotation.x = Math.PI / 2;
      foot.position.set(lx, 1.4, 0);
      g.add(bar1, bar2, foot);
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(W - 2, 7.5, D), redBodyMat);
    body.position.y = standH + 4.0;
    body.castShadow = true;
    body.receiveShadow = true;

    [-W / 2 + 1, W / 2 - 1].forEach((cx) => {
      const cheek = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, D, 16), redBodyMat);
      cheek.rotation.x = Math.PI / 2;
      cheek.scale.set(0.45, 1, 1);
      cheek.position.set(cx, standH + 4.0, 0);
      g.add(cheek);
    });

    const keybed = new THREE.Mesh(
      new THREE.PlaneGeometry(W - 7, 13.5),
      new THREE.MeshStandardMaterial({ map: keysTex, roughness: 0.20 })
    );
    keybed.rotation.x = -Math.PI / 2;
    keybed.position.set(0, standH + 7.85, 5.2);

    // Subtle control panel & backlit mini LCD on top panel
    const panelStrip = new THREE.Mesh(
      new THREE.BoxGeometry(W - 14, 0.4, 6.2),
      new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.4 })
    );
    panelStrip.position.set(0, standH + 7.85, -6.5);
    const lcd = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 3.2),
      new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#38bdf8', emissiveIntensity: 0.65 })
    );
    lcd.rotation.x = -Math.PI / 2;
    lcd.position.set(0, standH + 8.1, -6.5);

    const musicRest = new THREE.Mesh(new THREE.BoxGeometry(38, 16, 0.9), blackMetal);
    musicRest.position.set(0, standH + 15.0, -8.5);
    musicRest.rotation.x = -0.22;
    musicRest.castShadow = true;

    const pedal = new THREE.Mesh(new THREE.BoxGeometry(7.5, 2.2, 11), blackMetal);
    pedal.position.set(7, 1.1, 11);

    g.add(body, keybed, panelStrip, lcd, musicRest, pedal);
    return registerMovable({
      id: 'piano',
      name: 'Piano 61 teclas (82 cm)',
      group: g,
      w: W,
      d: 42,
      h: 95,
      isCore: true
    });
  }

  // ---------------------------------------------------------------------------
  // 4. WALL-MOUNTED 32" FLAT TV
  // ---------------------------------------------------------------------------
  function createTVItem() {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(78, 45, 3.5),
      new THREE.MeshStandardMaterial({ color: '#111317', roughness: 0.30, metalness: 0.45 })
    );
    frame.position.y = 22.5;
    frame.castShadow = true;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(74.5, 41.5),
      new THREE.MeshPhysicalMaterial({
        color: '#0e1118',
        roughness: 0.06,
        metalness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.1
      })
    );
    screen.position.set(0, 22.5, 1.85);

    const raceway = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 22, 1.2),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 })
    );
    raceway.position.set(0, -11, -0.8);
    g.add(frame, screen, raceway);

    return registerMovable({
      id: 'tv',
      name: 'TV 32" Pared',
      group: g,
      w: 78,
      d: 8,
      h: 45,
      elevatable: true,
      wallMount: true,
      isCore: true
    });
  }

  // ---------------------------------------------------------------------------
  // 5. CONTOURED BLACK ACOUSTIC GUITAR GIG BAG
  // ---------------------------------------------------------------------------
  function createGuitarItem() {
    const g = new THREE.Group();
    g.add(makeContactShadow(34, 44, 0.40));

    const bagShape = new THREE.Shape();
    bagShape.moveTo(0, 0);
    bagShape.bezierCurveTo(19, 0, 22, 18, 14, 30);
    bagShape.bezierCurveTo(11, 35, 16, 42, 15, 52);
    bagShape.bezierCurveTo(14, 61, 6, 63, 4.2, 66);
    bagShape.lineTo(4.0, 98);
    bagShape.quadraticCurveTo(0, 102, -4.0, 98);
    bagShape.lineTo(-4.2, 66);
    bagShape.bezierCurveTo(-6, 63, -14, 61, -15, 52);
    bagShape.bezierCurveTo(-16, 42, -11, 35, -14, 30);
    bagShape.bezierCurveTo(-22, 18, -19, 0, 0, 0);

    const bagGeo = new THREE.ExtrudeGeometry(bagShape, {
      depth: 11,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 2.2,
      bevelThickness: 2.2
    });
    bagGeo.center();
    bagGeo.rotateY(Math.PI / 2);

    const bagMat = new THREE.MeshPhysicalMaterial({ color: '#141519', roughness: 0.78, sheen: 0.45 });
    const bagMesh = new THREE.Mesh(bagGeo, bagMat);
    bagMesh.position.y = 51;
    bagMesh.rotation.z = 0.14;
    bagMesh.castShadow = true;

    const pocket = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 22, 20),
      new THREE.MeshStandardMaterial({ color: '#1c1e24', roughness: 0.85 })
    );
    pocket.position.set(-5.5, 24, 0);
    pocket.rotation.z = 0.14;

    g.add(bagMesh, pocket);
    return registerMovable({
      id: 'guitar',
      name: 'Guitarra en funda',
      group: g,
      w: 22,
      d: 42,
      h: 102,
      isCore: true
    });
  }

  return {
    deskItem: createLDeskItem(),
    bedItem: createBedItem(),
    pianoItem: createPianoItem(),
    tvItem: createTVItem(),
    guitarItem: createGuitarItem()
  };
}
