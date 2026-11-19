import * as THREE from 'three';
import { DESK_HEIGHT } from '../room/constants.js';
import { getSharedUnitPlane, mergeStaticGeometries } from '../room/optimizer.js';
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

export function applyDataUrlTexture(dataUrl, material, onLoaded) {
  if (!dataUrl || !material) return;
  material.userData = material.userData || {};
  const reqId = (material.userData._customTexReqId || 0) + 1;
  material.userData._customTexReqId = reqId;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (material.userData._customTexReqId !== reqId) return;

    const maxDim = 1024;
    const rawAspect = material.userData.targetAspect;
    const targetAspect = Number.isFinite(rawAspect) && rawAspect > 0 ? rawAspect : 1;
    let cw = maxDim;
    let ch = maxDim;
    if (targetAspect > 1) {
      cw = maxDim;
      ch = Math.max(128, Math.round(maxDim / targetAspect));
    } else if (targetAspect < 1) {
      ch = maxDim;
      cw = Math.max(128, Math.round(maxDim * targetAspect));
    }

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const iw = Math.max(1, img.naturalWidth || img.width || cw);
      const ih = Math.max(1, img.naturalHeight || img.height || ch);
      const srcAspect = iw / ih;
      const dstAspect = cw / ch;
      let sx = 0;
      let sy = 0;
      let sw = iw;
      let sh = ih;
      if (srcAspect > dstAspect) {
        sw = ih * dstAspect;
        sx = (iw - sw) * 0.5;
      } else {
        sh = iw / dstAspect;
        sy = (ih - sh) * 0.5;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;

    const prevTex = material.userData._customUserTex;
    material.userData._customUserTex = tex;
    material.map = tex;
    if (material.userData.useEmissiveMap) {
      material.emissiveMap = tex;
    }
    material.needsUpdate = true;

    // Sync emissiveMap to linked Lo-Fi / Stencil Mirror proxy materials if already vaulted
    const link = material.userData._vaultLink;
    if (link && material.userData.useEmissiveMap) {
      [link.lofi, link.mirror].forEach((proxy) => {
        if (!proxy) return;
        proxy.emissiveMap = tex;
        proxy.needsUpdate = true;
      });
    }

    if (prevTex && prevTex !== tex && !prevTex.userData?.shared) {
      prevTex.dispose();
    }

    onLoaded?.();
  };
  img.src = dataUrl;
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
      getSharedUnitPlane(),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity,
        depthWrite: false
      })
    );
    m.scale.set(w, d, 1);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.22;
    m.userData.cannotReceiveAO = true;
    m.userData.isContactShadow = true;
    m.userData.noFidelitySwap = true;
    m.userData.skipMirror = true;
    m.userData.skipReflectorLayer = true;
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
    melamineMat.userData.dynamicMaterial = true;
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

    const bracketParts = [];
    [-58, -5, 58].forEach((bz) => {
      bracketParts.push(
        { geo: new THREE.BoxGeometry(34, 1.4, 2.2), pos: [-41 + 18, deskY - 1.5, bz] },
        { geo: new THREE.CylinderGeometry(0.6, 0.6, 26, 10), pos: [-41 + 14, deskY - 8, bz], rot: [0, 0, 0.95] }
      );
    });
    const bracketsMesh = new THREE.Mesh(mergeStaticGeometries(bracketParts), bracketMat);
    bracketsMesh.castShadow = true;
    bracketsMesh.userData.skipMirror = true;
    bracketsMesh.userData.skipReflectorLayer = true;
    g.add(bracketsMesh);

    // PC Tower in L-Corner + White Router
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
    pcRecess.userData.skipReflectorLayer = true;
    const cpuCooler = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.6, 12, 24),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 1.4 })
    );
    cpuCooler.position.set(-4, 25, 9.9);
    cpuCooler.userData.skipReflectorLayer = true;
    const gpuBar = new THREE.Mesh(
      new THREE.BoxGeometry(21, 3.6, 2),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.3 })
    );
    gpuBar.position.set(-2, 16.5, 9.8);
    gpuBar.userData.skipReflectorLayer = true;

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
    pcGlass.userData.skipMirror = true;
    pcGlass.userData.skipReflectorLayer = true;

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

    const monDisplayMat = new THREE.MeshStandardMaterial({
      map: monitorTex,
      emissiveMap: monitorTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.62,
      roughness: 0.58,
      metalness: 0.02
    });
    monDisplayMat.userData.dynamicMaterial = true;
    monDisplayMat.userData.useEmissiveMap = true;
    monDisplayMat.userData.targetAspect = 51.5 / 29.5;

    const monDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(51.5, 29.5),
      monDisplayMat
    );
    monDisplay.rotation.y = Math.PI / 2;
    monDisplay.position.set(1.06, 0, 0);
    monScreen.add(monDisplay);

    // Unified single constant PointLight covering PC + Monitor glow (0 shader recompiles)
    const deskGlowLight = new THREE.PointLight('#4fc3f7', 44, 130, 1.15);
    deskGlowLight.position.set(-14, deskY + 27, -20);
    deskGlowLight.visible = true;
    deskGlowLight.userData.nominalIntensity = 44;
    g.add(monPost, monScreen, deskGlowLight);

    // Compact speakers (merged 2 -> 1)
    const speakersMesh = new THREE.Mesh(
      mergeStaticGeometries([-24, 34].map((sz) => ({
        geo: new THREE.BoxGeometry(8, 11.5, 7.5),
        pos: [-28, deskY + 7.1, sz]
      }))),
      darkMat
    );
    speakersMesh.castShadow = true;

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
    mouse.userData.skipMirror = true;
    mouse.userData.skipReflectorLayer = true;

    // White surge power strip visible on front-left desk edge in photo
    const powerStrip = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 2.8, 22),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
    );
    powerStrip.position.set(2, deskY + 2.5, 65);
    powerStrip.rotation.y = 0.2;
    powerStrip.userData.skipMirror = true;
    powerStrip.userData.skipReflectorLayer = true;

    // Merged small dark desktop peripherals (headphones + boom mic + 2 gamepads: 12 meshes -> 1 draw call!)
    const hpGeo = mergeStaticGeometries([
      { geo: new THREE.TorusGeometry(6.2, 0.9, 12, 24, Math.PI * 1.25), rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(3.4, 3.4, 2.4, 18), pos: [-5.2, 0, 2.2] },
      { geo: new THREE.CylinderGeometry(3.4, 3.4, 2.4, 18), pos: [5.2, 0, 2.2] }
    ]);
    const gpGeo = mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(3.2, 3.2, 2.2, 16), scale: [1.2, 1, 1.8] },
      { geo: new THREE.CylinderGeometry(1.6, 1.2, 9, 12), pos: [1.5, 0, -4.5], rot: [0, 0.35, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(1.6, 1.2, 9, 12), pos: [1.5, 0, 4.5], rot: [0, -0.35, Math.PI / 2] }
    ]);
    const deskSmallDarkMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: hpGeo, pos: [-14, deskY + 2.7, 39], rot: [0, 0.4, 0] },
        { geo: new THREE.CylinderGeometry(0.65, 0.65, 36, 12), pos: [-14, deskY + 15, 62], rot: [-0.50, 0, 0] },
        { geo: new THREE.CylinderGeometry(0.65, 0.65, 30, 12), pos: [-18, deskY + 30, 45], rot: [0.44, 0, 0] },
        { geo: new THREE.CylinderGeometry(1.7, 1.3, 11, 14), pos: [-18, deskY + 35, 32], rot: [0, 0, Math.PI / 3] },
        { geo: gpGeo, pos: [-3, deskY + 2.4, 52], rot: [0, 0.25, 0], disposeSource: false },
        { geo: gpGeo, pos: [3, deskY + 2.4, 46], rot: [0, -0.22, 0], disposeSource: true }
      ]),
      darkMat
    );
    deskSmallDarkMesh.userData.skipMirror = true;
    deskSmallDarkMesh.userData.skipReflectorLayer = true;

    // Subwoofer under desk
    const subwoofer = new THREE.Mesh(new THREE.BoxGeometry(20, 26, 22), darkMat);
    subwoofer.position.set(-28, 13, 46);
    subwoofer.castShadow = true;

    g.add(speakersMesh, pad, keyboard, mouse, powerStrip, deskSmallDarkMesh, subwoofer);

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

    const chromeParts = [{ geo: new THREE.CylinderGeometry(2.1, 2.5, 39, 16), pos: [0, 25, 0] }];
    const wheelParts = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      chromeParts.push({
        geo: new THREE.CylinderGeometry(1.1, 1.3, 26, 12),
        pos: [Math.cos(a) * 13, 5.5, Math.sin(a) * 13],
        rot: [0, -a, Math.PI / 2]
      });
      wheelParts.push({
        geo: new THREE.CylinderGeometry(2.3, 2.3, 2.2, 14),
        pos: [Math.cos(a) * 25, 2.3, Math.sin(a) * 25],
        rot: [Math.PI / 2, 0, 0]
      });
    }
    const chairChromeBase = new THREE.Mesh(mergeStaticGeometries(chromeParts), chromeMat);
    const chairWheelsMesh = new THREE.Mesh(mergeStaticGeometries(wheelParts), darkMat);
    chairWheelsMesh.userData.skipMirror = true;
    chairWheelsMesh.userData.skipReflectorLayer = true;
    chair.add(chairChromeBase, chairWheelsMesh);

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

    const armParts = [];
    [-21, 21].forEach((az) => {
      armParts.push(
        { geo: new THREE.CylinderGeometry(1.6, 1.6, 24, 12), pos: [4, 60, az], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(1.2, 1.2, 15, 10), pos: [4, 52, az] }
      );
    });
    const chairArmsMesh = new THREE.Mesh(mergeStaticGeometries(armParts), darkMat);
    chair.add(chairArmsMesh);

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
      isSurfaceSupport: true,
      surfaceTopY: DESK_HEIGHT + 1.4,
      samplePts: lShapePts,
      customizableFinish: true,
      customImageData: null,
      setFinish(hex) {
        melamineMat.color.set(hex);
      },
      setCustomImage(dataUrl, onLoaded) {
        if (dataUrl) {
          this.customImageData = dataUrl;
          applyDataUrlTexture(dataUrl, monDisplayMat, onLoaded);
        } else {
          this.customImageData = null;
          monDisplayMat.userData._customTexReqId = (monDisplayMat.userData._customTexReqId || 0) + 1;
          const prevTex = monDisplayMat.userData._customUserTex;
          monDisplayMat.userData._customUserTex = null;
          monDisplayMat.map = monitorTex;
          monDisplayMat.emissiveMap = monitorTex;
          monDisplayMat.needsUpdate = true;
          const link = monDisplayMat.userData._vaultLink;
          if (link) {
            [link.lofi, link.mirror].forEach((proxy) => {
              if (!proxy) return;
              proxy.emissiveMap = monitorTex;
              proxy.needsUpdate = true;
            });
          }
          if (prevTex && !prevTex.userData?.shared) prevTex.dispose();
          onLoaded?.();
        }
      }
    });
    item.accentLights = [deskGlowLight];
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
    const bedFeetMesh = new THREE.Mesh(
      mergeStaticGeometries([
        [-W / 2 + 10, -D / 2 + 10], [W / 2 - 10, -D / 2 + 10],
        [-W / 2 + 10, 0],           [W / 2 - 10, 0],
        [-W / 2 + 10, D / 2 - 10],  [W / 2 - 10, D / 2 - 10]
      ].map(([fx, fz]) => ({
        geo: new THREE.CylinderGeometry(2.6, 2.3, 4.5, 18),
        pos: [fx, 2.25, fz]
      }))),
      chromeMat
    );
    g.add(bedFeetMesh);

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
    sheetMat.userData.dynamicMaterial = true;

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
    blanketMat.userData.dynamicMaterial = true;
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
      sheetMat.map = makeBedsheetMap(styleKey, bedState.sheetHex);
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
      isSurfaceSupport: true,
      surfaceTopY: 55,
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

    const standParts = [
      { geo: new THREE.BoxGeometry(38, 16, 0.9), pos: [0, standH + 15.0, -8.5], rot: [-0.22, 0, 0] }
    ];
    [-W * 0.34, W * 0.34].forEach((lx) => {
      standParts.push(
        { geo: new THREE.CylinderGeometry(1.1, 1.1, 82, 12), pos: [lx, standH / 2, 0], rot: [0.54, 0, 0] },
        { geo: new THREE.CylinderGeometry(1.1, 1.1, 82, 12), pos: [lx, standH / 2, 0], rot: [-0.54, 0, 0] },
        { geo: new THREE.CylinderGeometry(1.4, 1.4, 42, 12), pos: [lx, 1.4, 0], rot: [Math.PI / 2, 0, 0] }
      );
    });
    const standMesh = new THREE.Mesh(mergeStaticGeometries(standParts), blackMetal);
    standMesh.castShadow = true;

    const bodyParts = [
      { geo: new THREE.BoxGeometry(W - 2, 7.5, D), pos: [0, standH + 4.0, 0] }
    ];
    [-W / 2 + 1, W / 2 - 1].forEach((cx) => {
      bodyParts.push({
        geo: new THREE.CylinderGeometry(3.8, 3.8, D, 16),
        pos: [cx, standH + 4.0, 0],
        rot: [Math.PI / 2, 0, 0],
        scale: [0.45, 1, 1]
      });
    });
    const bodyMesh = new THREE.Mesh(mergeStaticGeometries(bodyParts), redBodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;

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
    panelStrip.userData.skipReflectorLayer = true;
    const lcd = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 3.2),
      new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#38bdf8', emissiveIntensity: 0.65 })
    );
    lcd.rotation.x = -Math.PI / 2;
    lcd.position.set(0, standH + 8.1, -6.5);
    lcd.userData.skipReflectorLayer = true;

    const pedal = new THREE.Mesh(new THREE.BoxGeometry(7.5, 2.2, 11), blackMetal);
    pedal.position.set(7, 1.1, 11);
    pedal.userData.skipMirror = true;
    pedal.userData.skipReflectorLayer = true;

    g.add(standMesh, bodyMesh, keybed, panelStrip, lcd, pedal);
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
    const tvScreenMat = new THREE.MeshPhysicalMaterial({
      color: '#0e1118',
      emissive: '#000000',
      emissiveIntensity: 0.0,
      roughness: 0.06,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.1
    });
    tvScreenMat.userData.dynamicMaterial = true;
    tvScreenMat.userData.useEmissiveMap = true;
    tvScreenMat.userData.targetAspect = 74.5 / 41.5;

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(74.5, 41.5),
      tvScreenMat
    );
    screen.position.set(0, 22.5, 1.85);

    const raceway = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 22, 1.2),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 })
    );
    raceway.position.set(0, -11, -0.8);
    raceway.userData.skipMirror = true;
    raceway.userData.skipReflectorLayer = true;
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
      isCore: true,
      customImageData: null,
      setCustomImage(dataUrl, onLoaded) {
        if (dataUrl) {
          this.customImageData = dataUrl;
          applyDataUrlTexture(dataUrl, tvScreenMat, () => {
            tvScreenMat.color.set('#ffffff');
            tvScreenMat.emissive.set('#ffffff');
            tvScreenMat.emissiveIntensity = 0.52;
            tvScreenMat.roughness = 0.22;
            tvScreenMat.metalness = 0.05;
            tvScreenMat.needsUpdate = true;
            onLoaded?.();
          });
        } else {
          this.customImageData = null;
          tvScreenMat.userData._customTexReqId = (tvScreenMat.userData._customTexReqId || 0) + 1;
          const prevTex = tvScreenMat.userData._customUserTex;
          tvScreenMat.userData._customUserTex = null;
          tvScreenMat.map = null;
          tvScreenMat.emissiveMap = null;
          tvScreenMat.color.set('#0e1118');
          tvScreenMat.emissive.set('#000000');
          tvScreenMat.emissiveIntensity = 0.0;
          tvScreenMat.roughness = 0.06;
          tvScreenMat.metalness = 0.25;
          tvScreenMat.needsUpdate = true;
          const link = tvScreenMat.userData._vaultLink;
          if (link) {
            [link.lofi, link.mirror].forEach((proxy) => {
              if (!proxy) return;
              proxy.emissiveMap = null;
              proxy.needsUpdate = true;
            });
          }
          if (prevTex && !prevTex.userData?.shared) prevTex.dispose();
          onLoaded?.();
        }
      }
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
    pocket.userData.skipMirror = true;
    pocket.userData.skipReflectorLayer = true;

    g.add(bagMesh, pocket);
    return registerMovable({
      id: 'guitar',
      name: 'Guitarra en funda',
      group: g,
      w: 28,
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
