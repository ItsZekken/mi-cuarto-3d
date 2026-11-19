import * as THREE from 'three';
import { DESK_HEIGHT } from '../room/constants.js';
import { getSharedUnitPlane, mergeStaticGeometries } from '../room/optimizer.js';
import {
  makeBedsheetMap,
  getFabricWeaveNormalMap,
  makeQuiltedDuvetNormalMap,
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
  const monitorTex = makeMonitorScreenTexture('primary');
  const monitorSecondaryTex = makeMonitorScreenTexture('secondary');
  const monitorUltrawideTex = makeMonitorScreenTexture('ultrawide');
  const chairMeshTex = makeChairMeshTexture();
  const deskWoodPBR = makeWoodGrainPBR('#f3efe4', 0.045, 2, 2);
  const fabricNormal = getFabricWeaveNormalMap();
  const duvetNormal = makeQuiltedDuvetNormalMap();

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

    const topY = deskY + 1.4; // Exact top surface of the beveled 80 cm melamine desktop
    const darkMat = new THREE.MeshStandardMaterial({ color: '#181a20', roughness: 0.38, metalness: 0.28 });
    const mattePlasticMat = new THREE.MeshStandardMaterial({ color: '#22252d', roughness: 0.56, metalness: 0.10 });
    const brushedMetalMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.26, metalness: 0.82 });

    // Helper to build a mathematically connected cylindrical segment between two 3D points
    function makeRodPart(pA, pB, radiusTop, radiusBot = radiusTop, segs = 12) {
      const a = new THREE.Vector3(...pA);
      const b = new THREE.Vector3(...pB);
      const diff = new THREE.Vector3().subVectors(b, a);
      const len = diff.length();
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const geo = new THREE.CylinderGeometry(radiusTop, radiusBot, len, segs);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        diff.clone().normalize()
      );
      geo.applyQuaternion(q);
      return { geo, pos: [mid.x, mid.y, mid.z] };
    }

    // PC Tower in L-Corner (Tempered-Glass Mid-Tower + Front Mesh + White Router)
    const pcGroup = new THREE.Group();
    pcGroup.position.set(-16, topY, -61);
    pcGroup.rotation.y = -0.22;

    const pcChassisParts = [
      // Main body slightly raised on 4 rubber feet
      { geo: new THREE.BoxGeometry(41, 41, 20.5), pos: [0, 22.0, 0] },
      // 4 rubber feet
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 1.6, 12), pos: [-17, 0.8, -7.5] },
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 1.6, 12), pos: [17, 0.8, -7.5] },
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 1.6, 12), pos: [-17, 0.8, 7.5] },
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 1.6, 12), pos: [17, 0.8, 7.5] },
      // Top magnetic dust filter frame
      { geo: new THREE.BoxGeometry(28, 0.4, 14.5), pos: [-2, 42.65, 0] }
    ];
    const pcChassis = new THREE.Mesh(mergeStaticGeometries(pcChassisParts), darkMat);
    pcChassis.castShadow = true;
    pcChassis.receiveShadow = true;
    pcGroup.add(pcChassis);

    const pcRecess = new THREE.Mesh(
      new THREE.BoxGeometry(35, 34, 1.2),
      new THREE.MeshStandardMaterial({ color: '#090c12', roughness: 0.65 })
    );
    pcRecess.position.set(-1, 23.0, 9.8);
    pcRecess.userData.skipReflectorLayer = true;

    const psuShroud = new THREE.Mesh(
      new THREE.BoxGeometry(35, 7.5, 1.6),
      mattePlasticMat
    );
    psuShroud.position.set(-1, 9.8, 9.95);
    psuShroud.userData.skipReflectorLayer = true;

    const pcGlowMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.35
    });
    const pcGlowParts = [
      // CPU AIO ring
      { geo: new THREE.TorusGeometry(3.8, 0.55, 10, 24), pos: [-4, 27.5, 10.0] },
      // Rear exhaust fan ring
      { geo: new THREE.TorusGeometry(4.4, 0.45, 10, 24), pos: [-13.5, 29.5, 10.0] },
      // 3 front intake fan rings on +X face
      { geo: new THREE.TorusGeometry(4.5, 0.4, 8, 22), pos: [20.6, 33.5, 0], rot: [0, Math.PI / 2, 0] },
      { geo: new THREE.TorusGeometry(4.5, 0.4, 8, 22), pos: [20.6, 22.5, 0], rot: [0, Math.PI / 2, 0] },
      { geo: new THREE.TorusGeometry(4.5, 0.4, 8, 22), pos: [20.6, 11.5, 0], rot: [0, Math.PI / 2, 0] },
      // Subtle GPU accent strip
      { geo: new THREE.BoxGeometry(19, 0.6, 0.6), pos: [-1.5, 19.6, 10.25] }
    ];
    const pcGlowMesh = new THREE.Mesh(mergeStaticGeometries(pcGlowParts), pcGlowMat);
    pcGlowMesh.userData.skipReflectorLayer = true;

    const gpuBar = new THREE.Mesh(
      new THREE.BoxGeometry(22, 3.6, 2.0),
      new THREE.MeshStandardMaterial({ color: '#2b3445', metalness: 0.72, roughness: 0.28 })
    );
    gpuBar.position.set(-1.5, 18.2, 9.9);
    gpuBar.userData.skipReflectorLayer = true;

    const pcGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(36.5, 35.5),
      new THREE.MeshPhysicalMaterial({
        color: '#1e293b',
        roughness: 0.06,
        metalness: 0.82,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.52
      })
    );
    pcGlass.position.set(-1, 22.8, 10.42);
    pcGlass.userData.skipMirror = true;
    pcGlass.userData.skipReflectorLayer = true;

    const whiteRouter = new THREE.Mesh(
      new THREE.CylinderGeometry(5.0, 5.3, 3.6, 28),
      new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.22, clearcoat: 0.3 })
    );
    whiteRouter.position.set(-11.5, 44.3, -1.5);
    whiteRouter.castShadow = true;
    pcGroup.add(pcRecess, psuShroud, pcGlowMesh, gpuBar, pcGlass, whiteRouter);
    g.add(pcGroup);

    // Shared Primary Display Material (synced across Single / Dual-Left / Ultrawide + Custom Image!)
    const monDisplayMat = new THREE.MeshStandardMaterial({
      map: monitorTex,
      emissiveMap: monitorTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.62,
      roughness: 0.56,
      metalness: 0.02
    });
    monDisplayMat.userData.dynamicMaterial = true;
    monDisplayMat.userData.useEmissiveMap = true;
    monDisplayMat.userData.targetAspect = 52.0 / 29.2;

    const monSecondaryDisplayMat = new THREE.MeshStandardMaterial({
      map: monitorSecondaryTex,
      emissiveMap: monitorSecondaryTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.58,
      roughness: 0.56,
      metalness: 0.02
    });

    // --- A) SINGLE 24" MONITOR (Default) ---
    const singleMonitorGroup = new THREE.Group();
    const vesaArmParts = [
      // Desk C-clamp base
      { geo: new THREE.BoxGeometry(6.5, 1.4, 7.5), pos: [-37.5, topY + 0.7, 5] },
      // Vertical steel pole
      { geo: new THREE.CylinderGeometry(1.5, 1.7, 30, 16), pos: [-37.5, topY + 15.5, 5] },
      // Collar + horizontal arm bridging cleanly from pole (-37.5) to monitor back (-30.0)
      { geo: new THREE.CylinderGeometry(2.2, 2.2, 4.5, 14), pos: [-37.5, topY + 26.5, 5] },
      makeRodPart([-37.5, topY + 26.5, 5], [-30.0, topY + 26.5, 5], 1.2, 1.2, 12),
      // Rear VESA mount plate attached flush to monitor back
      { geo: new THREE.BoxGeometry(1.4, 9.5, 9.5), pos: [-30.2, topY + 26.5, 5] }
    ];
    const monArmMesh = new THREE.Mesh(mergeStaticGeometries(vesaArmParts), darkMat);
    monArmMesh.castShadow = true;

    const monScreen = new THREE.Mesh(new THREE.BoxGeometry(1.8, 31.5, 54.0), darkMat);
    monScreen.position.set(-28.8, topY + 26.8, 5);
    monScreen.rotation.y = 0.04;
    monScreen.castShadow = true;

    const monDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(52.0, 29.2),
      monDisplayMat
    );
    monDisplay.rotation.y = Math.PI / 2;
    monDisplay.position.set(0.95, 0.35, 0);
    monScreen.add(monDisplay);
    singleMonitorGroup.add(monArmMesh, monScreen);

    // --- B) DUAL 24" MONITORS ON CONNECTED DUAL VESA ARM ---
    const dualMonitorGroup = new THREE.Group();
    dualMonitorGroup.visible = false;
    const dualArmY = topY + 30.2;
    const dualVesaParts = [
      { geo: new THREE.BoxGeometry(6.8, 1.4, 8.2), pos: [-37.5, topY + 0.7, 6] },
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 34, 16), pos: [-37.5, topY + 17.5, 6] },
      { geo: new THREE.CylinderGeometry(2.4, 2.4, 5.2, 14), pos: [-37.5, dualArmY, 6] },
      // Left articulated branch
      makeRodPart([-37.5, dualArmY, 6], [-34.5, dualArmY, -9], 1.15, 1.15, 10),
      { geo: new THREE.SphereGeometry(1.5, 10, 8), pos: [-34.5, dualArmY, -9] },
      makeRodPart([-34.5, dualArmY, -9], [-29.5, dualArmY, -20], 1.05, 1.05, 10),
      { geo: new THREE.BoxGeometry(1.4, 9.2, 9.2), pos: [-29.6, dualArmY, -20], rot: [0, -0.16, 0] },
      // Right articulated branch
      makeRodPart([-37.5, dualArmY, 6], [-34.5, dualArmY, 21], 1.15, 1.15, 10),
      { geo: new THREE.SphereGeometry(1.5, 10, 8), pos: [-34.5, dualArmY, 21] },
      makeRodPart([-34.5, dualArmY, 21], [-29.5, dualArmY, 32.5], 1.05, 1.05, 10),
      { geo: new THREE.BoxGeometry(1.4, 9.2, 9.2), pos: [-29.6, dualArmY, 32.5], rot: [0, 0.16, 0] }
    ];
    const dualArmMesh = new THREE.Mesh(mergeStaticGeometries(dualVesaParts), darkMat);
    dualArmMesh.castShadow = true;

    const dualLeftMon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 31.5, 52.0), darkMat);
    dualLeftMon.position.set(-28.2, topY + 30.5, -20);
    dualLeftMon.rotation.y = -0.16;
    dualLeftMon.castShadow = true;
    const dualLeftDisplay = new THREE.Mesh(new THREE.PlaneGeometry(50.0, 29.2), monDisplayMat);
    dualLeftDisplay.rotation.y = Math.PI / 2;
    dualLeftDisplay.position.set(0.95, 0.35, 0);
    dualLeftMon.add(dualLeftDisplay);

    const dualRightMon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 31.5, 52.0), darkMat);
    dualRightMon.position.set(-28.2, topY + 30.5, 32.5);
    dualRightMon.rotation.y = 0.16;
    dualRightMon.castShadow = true;
    const dualRightDisplay = new THREE.Mesh(new THREE.PlaneGeometry(50.0, 29.2), monSecondaryDisplayMat);
    dualRightDisplay.rotation.y = Math.PI / 2;
    dualRightDisplay.position.set(0.95, 0.35, 0);
    dualRightMon.add(dualRightDisplay);
    dualMonitorGroup.add(dualArmMesh, dualLeftMon, dualRightMon);

    // --- C) SLEEK 34" ULTRAWIDE MONITOR ON HEAVY VESA ARM ---
    const ultrawideMonitorGroup = new THREE.Group();
    ultrawideMonitorGroup.visible = false;
    const ultraArmY = topY + 30.6;
    const ultraVesaParts = [
      { geo: new THREE.BoxGeometry(7.0, 1.5, 8.5), pos: [-37.5, topY + 0.75, 5] },
      { geo: new THREE.CylinderGeometry(1.7, 1.9, 34, 16), pos: [-37.5, topY + 17.5, 5] },
      { geo: new THREE.CylinderGeometry(2.5, 2.5, 5.2, 14), pos: [-37.5, ultraArmY, 5] },
      makeRodPart([-37.5, ultraArmY, 5], [-30.0, ultraArmY, 5], 1.35, 1.35, 12),
      { geo: new THREE.BoxGeometry(1.6, 10.5, 11.5), pos: [-30.2, ultraArmY, 5] }
    ];
    const ultraArmMesh = new THREE.Mesh(mergeStaticGeometries(ultraVesaParts), darkMat);
    ultraArmMesh.castShadow = true;

    const ultraMon = new THREE.Mesh(new THREE.BoxGeometry(1.9, 34.0, 80.0), darkMat);
    ultraMon.position.set(-28.8, topY + 31.0, 5);
    ultraMon.rotation.y = 0.03;
    ultraMon.castShadow = true;

    const ultraDisplay = new THREE.Mesh(new THREE.PlaneGeometry(77.6, 31.6), monDisplayMat);
    ultraDisplay.rotation.y = Math.PI / 2;
    ultraDisplay.position.set(1.0, 0.35, 0);
    ultraMon.add(ultraDisplay);
    ultrawideMonitorGroup.add(ultraArmMesh, ultraMon);

    // --- D) MONITOR LIGHT BAR (Clipped onto top bezel of active primary monitor) ---
    const lightBarGroup = new THREE.Group();
    lightBarGroup.visible = false;
    const lightBarBody = new THREE.Mesh(
      mergeStaticGeometries([
        // Main matte-black anodized aluminum bar (along Z)
        { geo: new THREE.CylinderGeometry(1.05, 1.05, 44, 16), pos: [1.4, 1.25, 0], rot: [Math.PI / 2, 0, 0] },
        // End caps
        { geo: new THREE.CylinderGeometry(1.08, 1.08, 0.8, 16), pos: [1.4, 1.25, -22.2], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(1.08, 1.08, 0.8, 16), pos: [1.4, 1.25, 22.2], rot: [Math.PI / 2, 0, 0] },
        // Center clip & rear counterweight resting behind monitor top bezel
        { geo: new THREE.BoxGeometry(4.2, 1.8, 6.2), pos: [-0.2, 0.8, 0] },
        { geo: new THREE.CylinderGeometry(1.3, 1.3, 6.2, 14), pos: [-2.4, -0.8, 0], rot: [Math.PI / 2, 0, 0] }
      ]),
      darkMat
    );
    lightBarBody.castShadow = true;
    const lightBarStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(40.5, 1.15),
      new THREE.MeshStandardMaterial({
        color: '#fff9eb',
        emissive: '#ffebc2',
        emissiveIntensity: 1.55,
        roughness: 0.2
      })
    );
    lightBarStrip.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    lightBarStrip.position.set(1.55, 0.16, 0);
    lightBarStrip.userData.skipReflectorLayer = true;
    lightBarGroup.add(lightBarBody, lightBarStrip);

    // --- E) 2-OCTAVE (25-KEY) MIDI CONTROLLER (Akai MPK / Arturia MiniLab style on L-wing) ---
    const midi25Group = new THREE.Group();
    midi25Group.position.set(22, topY, -58);
    midi25Group.rotation.y = -0.18;
    midi25Group.visible = false;

    const midiChassis = new THREE.Mesh(
      mergeStaticGeometries([
        // Main compact body (34 x 3.2 x 18 cm)
        { geo: new THREE.BoxGeometry(34, 3.0, 18), pos: [0, 1.7, 0] },
        // 4 subtle rubber feet
        { geo: new THREE.CylinderGeometry(0.9, 1.0, 0.35, 10), pos: [-14.5, 0.18, -7] },
        { geo: new THREE.CylinderGeometry(0.9, 1.0, 0.35, 10), pos: [14.5, 0.18, -7] },
        { geo: new THREE.CylinderGeometry(0.9, 1.0, 0.35, 10), pos: [-14.5, 0.18, 7] },
        { geo: new THREE.CylinderGeometry(0.9, 1.0, 0.35, 10), pos: [14.5, 0.18, 7] },
        // Pitch/Mod mini joystick base & stick
        { geo: new THREE.CylinderGeometry(1.1, 1.3, 0.6, 12), pos: [-13.8, 3.4, -3.5] },
        { geo: new THREE.CylinderGeometry(0.35, 0.45, 1.8, 10), pos: [-13.8, 4.3, -3.5] },
        // Recessed keybed lip
        { geo: new THREE.BoxGeometry(32.4, 0.5, 9.8), pos: [0, 3.2, 3.4] }
      ]),
      darkMat
    );
    midiChassis.castShadow = true;
    midiChassis.receiveShadow = true;

    // Sleek crimson side cheek accents
    const midiAccentMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.36, metalness: 0.25 });
    const midiAccents = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(0.65, 3.1, 18.2), pos: [-17.1, 1.7, 0] },
        { geo: new THREE.BoxGeometry(0.65, 3.1, 18.2), pos: [17.1, 1.7, 0] },
        // Joystick cap
        { geo: new THREE.SphereGeometry(0.65, 10, 8), pos: [-13.8, 5.2, -3.5] }
      ]),
      midiAccentMat
    );
    midiAccents.userData.skipReflectorLayer = true;

    // 25-key miniature keybed (using shared keysTex with cloned UV repeat for ~2 octaves)
    const midiKeysTex = keysTex.clone();
    midiKeysTex.repeat.set(0.42, 1);
    midiKeysTex.needsUpdate = true;
    const midiKeybed = new THREE.Mesh(
      new THREE.PlaneGeometry(31.2, 8.8),
      new THREE.MeshStandardMaterial({ map: midiKeysTex, roughness: 0.22 })
    );
    midiKeybed.rotation.x = -Math.PI / 2;
    midiKeybed.position.set(0, 3.48, 3.4);

    // 8 backlit MPC drum pads (2 rows x 4 cols)
    const padParts = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        padParts.push({
          geo: new THREE.BoxGeometry(2.8, 0.5, 2.6),
          pos: [-8.8 + c * 3.5, 3.45, -6.2 + r * 3.3]
        });
      }
    }
    const midiPads = new THREE.Mesh(
      mergeStaticGeometries(padParts),
      new THREE.MeshStandardMaterial({
        color: '#2a2d36',
        emissive: '#f97316',
        emissiveIntensity: 0.42,
        roughness: 0.55
      })
    );
    midiPads.userData.skipReflectorLayer = true;

    // 4 rotary encoder knobs + tiny OLED screen
    const knobParts = [];
    for (let k = 0; k < 4; k++) {
      knobParts.push({
        geo: new THREE.CylinderGeometry(0.85, 0.95, 1.4, 14),
        pos: [5.2 + k * 3.1, 3.9, -5.8]
      });
    }
    const midiKnobs = new THREE.Mesh(mergeStaticGeometries(knobParts), brushedMetalMat);
    midiKnobs.userData.skipReflectorLayer = true;

    const midiOled = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 1.8),
      new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#38bdf8', emissiveIntensity: 0.85 })
    );
    midiOled.rotation.x = -Math.PI / 2;
    midiOled.position.set(10.0, 3.26, -2.8);
    midiOled.userData.skipReflectorLayer = true;

    midi25Group.add(midiChassis, midiAccents, midiKeybed, midiPads, midiKnobs, midiOled);

    // --- F) COMPACT STUDIO AUDIO INTERFACE (Scarlett-style anodized red/black box under monitor) ---
    const audioInterfaceGroup = new THREE.Group();
    audioInterfaceGroup.position.set(-27.0, topY + 0.35, -10.0);
    audioInterfaceGroup.visible = false;

    const interfaceRedMat = new THREE.MeshPhysicalMaterial({
      color: '#b91c1c',
      roughness: 0.28,
      metalness: 0.72,
      clearcoat: 0.42,
      clearcoatRoughness: 0.22
    });
    const interfaceBody = new THREE.Mesh(new THREE.BoxGeometry(10.0, 4.4, 14.4), interfaceRedMat);
    interfaceBody.position.y = 2.35;
    interfaceBody.castShadow = true;
    interfaceBody.receiveShadow = true;

    const interfaceFace = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 3.9, 13.8),
      new THREE.MeshPhysicalMaterial({ color: '#111318', roughness: 0.14, metalness: 0.2, clearcoat: 0.8 })
    );
    interfaceFace.position.set(4.95, 2.35, 0);
    interfaceFace.userData.skipReflectorLayer = true;

    // 2 XLR/TRS combo inputs + metallic gain knobs + large monitor knob
    const interfaceHardware = new THREE.Mesh(
      mergeStaticGeometries([
        // 2 XLR/TRS combo jacks on front (+X) face
        { geo: new THREE.CylinderGeometry(1.1, 1.1, 0.5, 16), pos: [5.15, 2.35, -4.6], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(1.1, 1.1, 0.5, 16), pos: [5.15, 2.35, -1.6], rot: [0, 0, Math.PI / 2] },
        // 2 metallic gain knobs
        { geo: new THREE.CylinderGeometry(0.75, 0.82, 1.1, 16), pos: [5.5, 2.75, 1.2], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.75, 0.82, 1.1, 16), pos: [5.5, 2.75, 3.3], rot: [0, 0, Math.PI / 2] },
        // Large main monitor volume knob
        { geo: new THREE.CylinderGeometry(1.15, 1.25, 1.35, 18), pos: [5.6, 2.45, 5.6], rot: [0, 0, Math.PI / 2] }
      ]),
      brushedMetalMat
    );
    interfaceHardware.userData.skipReflectorLayer = true;

    // Signature glowing green gain-halo LED rings
    const interfaceLedMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.TorusGeometry(0.92, 0.12, 8, 20), pos: [5.18, 2.75, 1.2], rot: [0, Math.PI / 2, 0] },
        { geo: new THREE.TorusGeometry(0.92, 0.12, 8, 20), pos: [5.18, 2.75, 3.3], rot: [0, Math.PI / 2, 0] }
      ]),
      new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1.45 })
    );
    interfaceLedMesh.userData.skipReflectorLayer = true;

    audioInterfaceGroup.add(interfaceBody, interfaceFace, interfaceHardware, interfaceLedMesh);

    // Unified single constant PointLight covering PC + Monitor glow (0 shader recompiles)
    const deskGlowLight = new THREE.PointLight('#4fc3f7', 44, 130, 1.15);
    deskGlowLight.position.set(-14, deskY + 27, -20);
    deskGlowLight.visible = true;
    deskGlowLight.userData.nominalIntensity = 44;
    g.add(
      singleMonitorGroup,
      dualMonitorGroup,
      ultrawideMonitorGroup,
      lightBarGroup,
      midi25Group,
      audioInterfaceGroup,
      deskGlowLight
    );

    // Compact Studio Speakers (cabinets + acoustic cones + subtle driver rings)
    const speakerBoxParts = [];
    const speakerConeParts = [];
    const speakerRingParts = [];
    [-25, 35].forEach((sz) => {
      const yaw = sz < 0 ? -0.14 : 0.14;
      speakerBoxParts.push({
        geo: new THREE.BoxGeometry(9.0, 14.5, 8.8),
        pos: [-28, topY + 7.25, sz],
        rot: [0, yaw, 0]
      });
      const fx = -28 + Math.cos(yaw) * 4.55;
      const fz = sz - Math.sin(yaw) * 4.55;
      speakerConeParts.push(
        { geo: new THREE.CylinderGeometry(2.7, 2.7, 0.4, 18), pos: [fx, topY + 5.0, fz], rot: [0, yaw, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(1.4, 1.4, 0.4, 16), pos: [fx, topY + 10.8, fz], rot: [0, yaw, Math.PI / 2] }
      );
      speakerRingParts.push({
        geo: new THREE.TorusGeometry(2.75, 0.22, 8, 20),
        pos: [fx + 0.18, topY + 5.0, fz],
        rot: [0, Math.PI / 2 + yaw, 0]
      });
    });
    const speakersMesh = new THREE.Mesh(mergeStaticGeometries(speakerBoxParts), darkMat);
    speakersMesh.castShadow = true;
    const speakerConesMesh = new THREE.Mesh(
      mergeStaticGeometries(speakerConeParts),
      new THREE.MeshStandardMaterial({ color: '#0d0f14', roughness: 0.72 })
    );
    speakerConesMesh.userData.skipReflectorLayer = true;
    const speakerRingsMesh = new THREE.Mesh(mergeStaticGeometries(speakerRingParts), brushedMetalMat);
    speakerRingsMesh.userData.skipReflectorLayer = true;

    // Deskpad, Mechanical Keyboard (with sculpted keycap banks), Ergonomic Mouse, Power Strip
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(32, 0.35, 70),
      new THREE.MeshStandardMaterial({ color: '#17191f', roughness: 0.92 })
    );
    pad.position.set(-9, topY + 0.18, 6);
    pad.receiveShadow = true;

    const kbBaseParts = [
      { geo: new THREE.BoxGeometry(13.2, 1.4, 35.5), pos: [-8.5, topY + 1.05, 8], rot: [0, 0, -0.05] }
    ];
    const kbKeyParts = [
      // Main alpha keybank + F-row + nav cluster
      { geo: new THREE.BoxGeometry(8.2, 0.85, 24.5), pos: [-7.9, topY + 1.95, 11.2], rot: [0, 0, -0.05] },
      { geo: new THREE.BoxGeometry(1.8, 0.85, 24.5), pos: [-13.2, topY + 2.22, 11.2], rot: [0, 0, -0.05] },
      { geo: new THREE.BoxGeometry(10.4, 0.85, 6.2), pos: [-8.6, topY + 2.0, -5.8], rot: [0, 0, -0.05] }
    ];
    const keyboardBase = new THREE.Mesh(mergeStaticGeometries(kbBaseParts), darkMat);
    keyboardBase.castShadow = true;
    const keyboardKeys = new THREE.Mesh(
      mergeStaticGeometries(kbKeyParts),
      new THREE.MeshStandardMaterial({ color: '#323642', roughness: 0.48 })
    );
    keyboardKeys.userData.skipReflectorLayer = true;

    const mouseParts = [
      { geo: new THREE.SphereGeometry(3.2, 18, 12), pos: [-8, topY + 1.5, -18], scale: [1.75, 0.56, 0.95] },
      { geo: new THREE.CylinderGeometry(0.45, 0.45, 1.1, 10), pos: [-10.5, topY + 2.7, -18], rot: [Math.PI / 2, 0, 0] }
    ];
    const mouse = new THREE.Mesh(mergeStaticGeometries(mouseParts), mattePlasticMat);
    mouse.userData.skipMirror = true;
    mouse.userData.skipReflectorLayer = true;

    // White surge power strip neatly placed near front-left desk edge
    const powerStrip = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 2.4, 21),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.34 })
    );
    powerStrip.position.set(1.5, topY + 1.2, 64);
    powerStrip.rotation.y = 0.12;
    powerStrip.castShadow = true;
    powerStrip.userData.skipMirror = true;
    powerStrip.userData.skipReflectorLayer = true;

    // Connected Articulated Boom Mic Arm (C-clamp -> lower arm -> elbow -> upper arm -> shock mount -> mic)
    // + Headphone Stand & Headphones + Gamepad (all merged into 1 draw call!)
    const pClamp  = [-36, topY + 1.6, 52];
    const pElbow  = [-31, topY + 26.5, 48];
    const pWrist  = [-19, topY + 34.0, 31];
    const pMicEnd = [-14, topY + 30.8, 25];

    const hpStandParts = [
      // Sleek aluminum/dark headphone stand base & vertical post
      { geo: new THREE.CylinderGeometry(5.2, 5.5, 0.9, 20), pos: [-16, topY + 0.45, 52] },
      { geo: new THREE.CylinderGeometry(0.7, 0.85, 22, 12), pos: [-16, topY + 11.5, 52] },
      { geo: new THREE.BoxGeometry(2.8, 1.0, 4.5), pos: [-16, topY + 22.5, 52] },
      // Headphones resting cleanly on the stand
      { geo: new THREE.TorusGeometry(6.8, 0.95, 12, 26, Math.PI * 1.15), pos: [-16, topY + 16.5, 52], rot: [0, Math.PI / 2, -0.18] },
      { geo: new THREE.CylinderGeometry(3.6, 3.6, 2.6, 18), pos: [-16, topY + 14.2, 45.2], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(3.6, 3.6, 2.6, 18), pos: [-16, topY + 14.2, 58.8], rot: [Math.PI / 2, 0, 0] }
    ];

    const gpGeo = mergeStaticGeometries([
      { geo: new THREE.CylinderGeometry(3.0, 3.0, 2.0, 16), scale: [1.15, 1, 1.75] },
      { geo: new THREE.CylinderGeometry(1.5, 1.15, 8.2, 12), pos: [1.5, 0, -4.2], rot: [0, 0.35, Math.PI / 2] },
      { geo: new THREE.CylinderGeometry(1.5, 1.15, 8.2, 12), pos: [1.5, 0, 4.2], rot: [0, -0.35, Math.PI / 2] }
    ]);

    const deskSmallDarkMesh = new THREE.Mesh(
      mergeStaticGeometries([
        // Boom mic C-clamp + connected scissor arm segments + joints + condenser microphone
        { geo: new THREE.BoxGeometry(4.8, 3.2, 4.8), pos: [-36, topY + 0.6, 52] },
        makeRodPart(pClamp, pElbow, 0.72, 0.72, 10),
        { geo: new THREE.SphereGeometry(1.35, 12, 10), pos: pElbow },
        makeRodPart(pElbow, pWrist, 0.65, 0.65, 10),
        { geo: new THREE.SphereGeometry(1.2, 12, 10), pos: pWrist },
        makeRodPart(pWrist, pMicEnd, 1.65, 1.45, 14),
        // Foam windscreen capsule tip
        { geo: new THREE.SphereGeometry(1.75, 12, 10), pos: pMicEnd },
        // Headphone stand + resting headphones
        ...hpStandParts,
        // Gamepad resting neatly on front desk area
        { geo: gpGeo, pos: [-2.5, topY + 1.2, 46], rot: [0, -0.25, 0], disposeSource: true }
      ]),
      darkMat
    );
    deskSmallDarkMesh.castShadow = true;
    deskSmallDarkMesh.userData.skipMirror = true;
    deskSmallDarkMesh.userData.skipReflectorLayer = true;

    // Subwoofer under desk with front acoustic driver ring
    const subwoofer = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(20, 26, 22), pos: [-28, 13, 46] },
        { geo: new THREE.TorusGeometry(6.2, 0.55, 8, 22), pos: [-17.9, 13.5, 46], rot: [0, Math.PI / 2, 0] }
      ]),
      darkMat
    );
    subwoofer.castShadow = true;

    g.add(speakersMesh, speakerConesMesh, speakerRingsMesh, pad, keyboardBase, keyboardKeys, mouse, powerStrip, deskSmallDarkMesh, subwoofer);

    // -------------------------------------------------------------------------
    // ERGONOMIC OFFICE CHAIR WITH ARMRESTS (properly oriented facing -X desk)
    // -------------------------------------------------------------------------
    const chair = new THREE.Group();
    chair.position.set(16, 0, 8);
    chair.rotation.y = -0.28;
    chair.add(makeContactShadow(60, 60, 0.40));

    const chromeMat = new THREE.MeshStandardMaterial({ color: '#dbe2ea', roughness: 0.16, metalness: 0.92 });
    const chairFrameMat = new THREE.MeshStandardMaterial({ color: '#1b1e26', roughness: 0.42, metalness: 0.18 });
    const chairCushionMat = new THREE.MeshStandardMaterial({
      color: '#252932',
      map: chairMeshTex,
      roughness: 0.84,
      metalness: 0.02
    });
    const chairBackMeshMat = new THREE.MeshStandardMaterial({
      color: '#232730',
      map: chairMeshTex,
      roughness: 0.86,
      side: THREE.DoubleSide
    });
    const armPadMat = new THREE.MeshStandardMaterial({ color: '#1f222a', roughness: 0.52, metalness: 0.05 });

    // 1. 5-Star Wheelbase + Gas Lift Cylinder + Dual Casters
    const chromeParts = [
      // Central pneumatic piston
      { geo: new THREE.CylinderGeometry(2.0, 2.3, 33, 16), pos: [0, 26, 0] },
      // Central hub cap
      { geo: new THREE.CylinderGeometry(4.2, 4.8, 4.5, 18), pos: [0, 9.2, 0] }
    ];
    const wheelParts = [
      // Telescoping gas-lift dust sleeve
      { geo: new THREE.CylinderGeometry(2.8, 3.2, 14, 14), pos: [0, 17, 0] },
      // Under-seat tilt control box + adjustment lever
      { geo: new THREE.BoxGeometry(16, 4.2, 13), pos: [2, 41.2, 0] },
      makeRodPart([2, 41.0, 6.5], [0, 39.5, 16.5], 0.55, 0.55, 8),
      { geo: new THREE.BoxGeometry(3.8, 0.9, 2.2), pos: [0, 39.5, 17.5] }
    ];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      chromeParts.push(
        makeRodPart([cosA * 3.5, 9.5, sinA * 3.5], [cosA * 26.5, 6.0, sinA * 26.5], 1.25, 1.55, 10)
      );
      wheelParts.push(
        // Caster vertical stem + twin wheel housing
        { geo: new THREE.CylinderGeometry(0.9, 1.1, 3.2, 10), pos: [cosA * 26.5, 4.6, sinA * 26.5] },
        { geo: new THREE.CylinderGeometry(2.4, 2.4, 3.2, 14), pos: [cosA * 26.5, 2.4, sinA * 26.5], rot: [Math.PI / 2, 0, -a] }
      );
    }
    const chairChromeBase = new THREE.Mesh(mergeStaticGeometries(chromeParts), chromeMat);
    chairChromeBase.castShadow = true;
    const chairWheelsMesh = new THREE.Mesh(mergeStaticGeometries(wheelParts), chairFrameMat);
    chairWheelsMesh.castShadow = true;
    chairWheelsMesh.userData.skipMirror = true;
    chairWheelsMesh.userData.skipReflectorLayer = true;
    chair.add(chairChromeBase, chairWheelsMesh);

    // 2. Contoured Rounded-Square Cushioned Seat (46 x 46 cm, waterfall front)
    const seatShape = makeRoundedRectShape(46, 46, 8);
    const seatGeo = new THREE.ExtrudeGeometry(seatShape, {
      depth: 5.5,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 1.6,
      bevelThickness: 1.5
    });
    seatGeo.rotateX(Math.PI / 2);
    const seat = new THREE.Mesh(seatGeo, chairCushionMat);
    seat.position.set(0, 49.0, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;

    const seatShell = new THREE.Mesh(
      new THREE.BoxGeometry(42, 1.6, 42),
      chairFrameMat
    );
    seatShell.position.set(0.5, 43.2, 0);
    chair.add(seat, seatShell);

    // 3. Ergonomic Backrest on +X (facing -X toward desk!) + Structural Spine & Outer Frame
    const backTilt = -0.09; // Gentle ergonomic recline toward +X
    const backGroup = new THREE.Group();
    backGroup.position.set(20.5, 50.0, 0);
    backGroup.rotation.z = backTilt;

    // Breathable curved mesh panel (centered at +X via thetaStart = PI/2 - 0.58)
    const backMeshGeo = new THREE.CylinderGeometry(36, 34, 52, 22, 1, true, Math.PI / 2 - 0.56, 1.12);
    backMeshGeo.translate(-34.5, 29, 0);
    const backMesh = new THREE.Mesh(backMeshGeo, chairBackMeshMat);
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    backGroup.add(backMesh);

    // Molded perimeter frame (smooth curved top/bottom tubes + side rails + ergonomic lumbar + flush J-spine)
    const topArcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.5, 54.8, -18.2),
      new THREE.Vector3(0.4, 55.3, -9.2),
      new THREE.Vector3(1.5, 55.5, 0),
      new THREE.Vector3(0.4, 55.3, 9.2),
      new THREE.Vector3(-3.5, 54.8, 18.2)
    ]);
    const botArcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.2, 3.0, -18.8),
      new THREE.Vector3(-0.3, 3.0, -9.5),
      new THREE.Vector3(0.8, 3.0, 0),
      new THREE.Vector3(-0.3, 3.0, 9.5),
      new THREE.Vector3(-4.2, 3.0, 18.8)
    ]);
    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-16.0, -8.5, 0),
      new THREE.Vector3(-2.5, -8.2, 0),
      new THREE.Vector3(2.2, -1.5, 0),
      new THREE.Vector3(2.4, 17.5, 0)
    ]);
    const backFrameParts = [
      // Left & right side vertical frame rails following the curved mesh edges
      makeRodPart([-4.2, 3.0, -18.8], [-3.5, 54.8, -18.2], 1.4, 1.5, 10),
      makeRodPart([-4.2, 3.0, 18.8], [-3.5, 54.8, 18.2], 1.4, 1.5, 10),
      // Smooth curved top & bottom perimeter rails
      { geo: new THREE.TubeGeometry(topArcCurve, 18, 1.45, 10, false) },
      { geo: new THREE.TubeGeometry(botArcCurve, 18, 1.45, 10, false) },
      // Rounded corner caps
      { geo: new THREE.SphereGeometry(1.45, 10, 8), pos: [-3.5, 54.8, -18.2] },
      { geo: new THREE.SphereGeometry(1.45, 10, 8), pos: [-3.5, 54.8, 18.2] },
      { geo: new THREE.SphereGeometry(1.45, 10, 8), pos: [-4.2, 3.0, -18.8] },
      { geo: new THREE.SphereGeometry(1.45, 10, 8), pos: [-4.2, 3.0, 18.8] },
      // Horizontal lumbar support cushion/bar
      { geo: new THREE.BoxGeometry(2.6, 7.2, 30.5), pos: [1.5, 17.5, 0] },
      // Sleek curved J-spine terminating cleanly into the lumbar support
      { geo: new THREE.TubeGeometry(spineCurve, 16, 2.2, 10, false) }
    ];
    const backFrameMesh = new THREE.Mesh(mergeStaticGeometries(backFrameParts), chairFrameMat);
    backFrameMesh.castShadow = true;
    backGroup.add(backFrameMesh);
    chair.add(backGroup);

    // 4. Normal Ergonomic Office Armrests (T-posts mounted under seat + contoured PU arm pads along X)
    const armStructParts = [];
    const armPadParts = [];
    const padShape = makeRoundedRectShape(27, 7.2, 2.8);
    const padGeoSrc = new THREE.ExtrudeGeometry(padShape, {
      depth: 1.8,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.6,
      bevelThickness: 0.6
    });
    padGeoSrc.rotateX(Math.PI / 2);

    [-25.5, 25.5].forEach((az) => {
      const sign = az < 0 ? -1 : 1;
      // Under-seat horizontal bracket out to side + vertical T-post up to elbow height (65 cm)
      armStructParts.push(
        makeRodPart([2, 43.2, sign * 15], [2, 43.8, az], 1.4, 1.4, 10),
        makeRodPart([2, 43.8, az], [1, 64.5, az], 1.55, 1.8, 10)
      );
      armPadParts.push({
        geo: padGeoSrc.clone(),
        pos: [-0.5, 66.2, az]
      });
    });
    padGeoSrc.dispose();

    const chairArmStructMesh = new THREE.Mesh(mergeStaticGeometries(armStructParts), chairFrameMat);
    chairArmStructMesh.castShadow = true;
    const chairArmPadsMesh = new THREE.Mesh(mergeStaticGeometries(armPadParts), armPadMat);
    chairArmPadsMesh.castShadow = true;
    chair.add(chairArmStructMesh, chairArmPadsMesh);

    g.add(chair);

    const lShapePts = [
      { lx: -41, lz: -80 },
      { lx:  41, lz: -80 },
      { lx:  41, lz: -40 },
      { lx:  14, lz: -40 },
      { lx:  14, lz:  80 },
      { lx: -41, lz:  80 }
    ];

    const deskSetup = {
      monitors: 'single', // 'single' | 'dual' | 'ultrawide'
      midi25: false,
      audioInterface: false,
      lightBar: false
    };

    function syncLightBarPosition() {
      if (deskSetup.monitors === 'dual') {
        lightBarGroup.position.set(-28.2, topY + 46.25, -20);
        lightBarGroup.rotation.y = -0.16;
      } else if (deskSetup.monitors === 'ultrawide') {
        lightBarGroup.position.set(-28.8, topY + 48.0, 5);
        lightBarGroup.rotation.y = 0.03;
      } else {
        lightBarGroup.position.set(-28.8, topY + 42.55, 5);
        lightBarGroup.rotation.y = 0.04;
      }
    }
    syncLightBarPosition();

    function syncDefaultMonitorTexture(customImageData) {
      const isUltra = deskSetup.monitors === 'ultrawide';
      monDisplayMat.userData.targetAspect = isUltra ? (77.6 / 31.6) : (52.0 / 29.2);
      if (!customImageData) {
        const defaultTex = isUltra ? monitorUltrawideTex : monitorTex;
        monDisplayMat.map = defaultTex;
        monDisplayMat.emissiveMap = defaultTex;
        monDisplayMat.needsUpdate = true;
        const link = monDisplayMat.userData._vaultLink;
        if (link) {
          [link.lofi, link.mirror].forEach((proxy) => {
            if (!proxy) return;
            proxy.emissiveMap = defaultTex;
            proxy.needsUpdate = true;
          });
        }
      }
    }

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
      deskSetup,
      setFinish(hex) {
        melamineMat.color.set(hex);
      },
      setDeskSetup(patch = {}) {
        if (patch && typeof patch === 'object') {
          if (patch.monitors === 'single' || patch.monitors === 'dual' || patch.monitors === 'ultrawide') {
            deskSetup.monitors = patch.monitors;
          }
          if (typeof patch.midi25 === 'boolean') deskSetup.midi25 = patch.midi25;
          if (typeof patch.audioInterface === 'boolean') deskSetup.audioInterface = patch.audioInterface;
          if (typeof patch.lightBar === 'boolean') deskSetup.lightBar = patch.lightBar;
        }
        singleMonitorGroup.visible = deskSetup.monitors === 'single';
        dualMonitorGroup.visible = deskSetup.monitors === 'dual';
        ultrawideMonitorGroup.visible = deskSetup.monitors === 'ultrawide';
        midi25Group.visible = deskSetup.midi25;
        audioInterfaceGroup.visible = deskSetup.audioInterface;
        lightBarGroup.visible = deskSetup.lightBar;
        syncLightBarPosition();
        syncDefaultMonitorTexture(this.customImageData);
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
          syncDefaultMonitorTexture(null);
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

    // 1. Plump, softly contoured sleeping pillows (2) + decorative accent throw cushions (2)
    const pillowMat = new THREE.MeshPhysicalMaterial({
      color: '#f5f2ec',
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.88,
      sheen: 0.85,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#ffffff'),
      envMapIntensity: 0.48
    });
    pillowMat.userData.dynamicMaterial = true;

    const cushionMat = new THREE.MeshPhysicalMaterial({
      color: '#3b4d63',
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.90,
      sheen: 0.88,
      sheenRoughness: 0.76,
      sheenColor: new THREE.Color('#ffffff'),
      envMapIntensity: 0.45
    });
    cushionMat.userData.dynamicMaterial = true;

    function makePlumpSleepingPillow() {
      const pw = 53, pd = 36;
      const pGeo = new THREE.BoxGeometry(pw, 4.4, pd, 26, 6, 20);
      const pAttr = pGeo.attributes.position;
      const pUv = pGeo.attributes.uv;
      for (let i = 0; i < pAttr.count; i++) {
        let px = pAttr.getX(i);
        let py = pAttr.getY(i);
        let pz = pAttr.getZ(i);
        const nx = px / (pw / 2); // -1..1
        const nz = pz / (pd / 2); // -1..1
        const u = (nx + 1) * 0.5;
        const v = (nz + 1) * 0.5;
        const puff = Math.pow(Math.max(0, Math.sin(u * Math.PI) * Math.sin(v * Math.PI)), 0.64);
        // Gentle pinched/gathered corners + organic side waist
        const cornerPinch = Math.abs(nx * nz);
        px *= (0.91 + 0.09 * Math.sin(v * Math.PI) - cornerPinch * 0.04);
        pz *= (0.88 + 0.12 * Math.sin(u * Math.PI) - cornerPinch * 0.04);
        // Subtle natural center crease
        const softDimple = Math.sin(nx * Math.PI * 1.5) * Math.cos(nz * Math.PI) * 0.25;
        const newY = py * 0.22 + (py >= 0 ? 1.0 : -0.62) * puff * 10.2 + (py > 0 ? softDimple : 0);
        pAttr.setXYZ(i, px, newY, pz);
        pUv.setXY(i, u * 0.6, v * 0.45);
      }
      pGeo.computeVertexNormals();
      const mesh = new THREE.Mesh(pGeo, pillowMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    }

    function makeAccentThrowCushion(cw = 35, ch = 32) {
      // Upright sculpted square-ish accent cushion (width X, height Y, thickness Z)
      const cGeo = new THREE.BoxGeometry(cw, ch, 4.0, 20, 20, 6);
      const cAttr = cGeo.attributes.position;
      const cUv = cGeo.attributes.uv;
      for (let i = 0; i < cAttr.count; i++) {
        let cx = cAttr.getX(i);
        let cy = cAttr.getY(i);
        let cz = cAttr.getZ(i);
        const nx = cx / (cw / 2);
        const ny = cy / (ch / 2);
        const u = (nx + 1) * 0.5;
        const v = (ny + 1) * 0.5;
        const puff = Math.pow(Math.max(0, Math.sin(u * Math.PI) * Math.sin(v * Math.PI)), 0.62);
        // Softly pinched corners like a real tailored throw cushion
        const cornerPinch = Math.abs(nx * ny);
        cx *= (0.92 + 0.08 * Math.sin(v * Math.PI) - cornerPinch * 0.05);
        cy *= (0.92 + 0.08 * Math.sin(u * Math.PI) - cornerPinch * 0.05);
        const newZ = cz * 0.25 + (cz >= 0 ? 1.0 : -0.82) * puff * 6.8;
        cAttr.setXYZ(i, cx, cy, newZ);
        cUv.setXY(i, u * 0.5, v * 0.5);
      }
      cGeo.computeVertexNormals();
      const mesh = new THREE.Mesh(cGeo, cushionMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    }

    const pillowL = makePlumpSleepingPillow();
    pillowL.position.set(-28.5, 59.8, -D / 2 + 23);
    pillowL.rotation.x = 0.26;
    pillowL.rotation.y = 0.06;

    const pillowR = makePlumpSleepingPillow();
    pillowR.position.set(28.5, 60.0, -D / 2 + 24);
    pillowR.rotation.x = 0.28;
    pillowR.rotation.y = -0.07;

    const cushionL = makeAccentThrowCushion(35, 31);
    cushionL.position.set(-22.5, 66.8, -D / 2 + 40.5);
    cushionL.rotation.x = -0.34;
    cushionL.rotation.y = 0.14;
    cushionL.rotation.z = 0.04;

    const cushionR = makeAccentThrowCushion(34, 30);
    cushionR.position.set(23.5, 66.2, -D / 2 + 41.5);
    cushionR.rotation.x = -0.36;
    cushionR.rotation.y = -0.16;
    cushionR.rotation.z = -0.04;

    g.add(pillowL, pillowR, cushionL, cushionR);

    // 2. Plush Folded-Down Cubrelecho / Duvet (lower ~76% of mattress + soft side overhang + folded top cuff)
    const duvetMat = new THREE.MeshPhysicalMaterial({
      color: '#e8e2d8',
      normalMap: duvetNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.88,
      sheen: 0.78,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color('#ffffff'),
      envMapIntensity: 0.48
    });
    duvetMat.userData.dynamicMaterial = true;

    const duvetGroup = new THREE.Group();

    // Main duvet body: covers z = -49 to +97 (146 cm = 76.8% of 190 cm mattress)
    const duvetLen = 146;
    const duvetW = 124;
    const duvetGeo = new THREE.BoxGeometry(duvetW, 5.4, duvetLen, 36, 5, 36);
    const dPos = duvetGeo.attributes.position;
    const dUv = duvetGeo.attributes.uv;
    for (let i = 0; i < dPos.count; i++) {
      let dx = dPos.getX(i);
      let dy = dPos.getY(i);
      let dz = dPos.getZ(i);

      const ax = Math.abs(dx) / (duvetW / 2); // 0..1
      const nz = dz / (duvetLen / 2);         // -1 (top fold) .. +1 (foot)

      // Smooth side overhang draping down over mattress edges (|x| > 53)
      const sideT = Math.max(0, (ax - 0.84) / 0.16);
      const sideDrop = Math.pow(sideT, 1.85) * 14.5;
      // Smooth foot overhang draping down over foot of mattress (nz > 0.86)
      const footT = Math.max(0, (nz - 0.86) / 0.14);
      const footDrop = Math.pow(footT, 1.9) * 12.5;
      // Soft rounded tuck at top edge
      const topT = Math.max(0, (-nz - 0.90) / 0.10);
      const topBevel = Math.pow(topT, 2.0) * 1.6;

      // Gentle plush loft in center + subtle organic cloth undulations
      const loft = Math.cos(Math.min(1, ax) * Math.PI * 0.5) * 1.45;
      const ripple = Math.sin(dx * 0.08 + dz * 0.045) * 0.48 + Math.cos(dz * 0.07 - dx * 0.05) * 0.35;

      dy = dy + (dy > 0 ? loft + ripple : ripple * 0.35) - sideDrop - footDrop - topBevel;

      // Keep draped corners softly rounded
      if (ax > 0.90 && nz > 0.88) {
        dx *= 0.975;
        dz *= 0.975;
      }

      dPos.setXYZ(i, dx, dy, dz);
      dUv.setXY(i, (dx + duvetW / 2) / duvetW, (dz + duvetLen / 2) / duvetLen);
    }
    duvetGeo.computeVertexNormals();
    const duvetBody = new THREE.Mesh(duvetGeo, duvetMat);
    duvetBody.position.set(0, 56.2, 24); // z spans -49 .. +97
    duvetBody.castShadow = true;
    duvetBody.receiveShadow = true;

    // Neat folded-back top cuff exposing the fitted bedsheet near the pillows
    const cuffLen = 22;
    const cuffW = 125.5;
    const cuffGeo = new THREE.BoxGeometry(cuffW, 3.6, cuffLen, 32, 4, 12);
    const cfPos = cuffGeo.attributes.position;
    const cfUv = cuffGeo.attributes.uv;
    for (let i = 0; i < cfPos.count; i++) {
      let cx = cfPos.getX(i);
      let cy = cfPos.getY(i);
      let cz = cfPos.getZ(i);

      const ax = Math.abs(cx) / (cuffW / 2);
      const az = Math.abs(cz) / (cuffLen / 2);

      const sideT = Math.max(0, (ax - 0.84) / 0.16);
      const sideDrop = Math.pow(sideT, 1.85) * 13.5;
      const rollBevel = Math.pow(Math.max(0, (az - 0.72) / 0.28), 2.0) * 1.65;
      const loft = Math.cos(Math.min(1, ax) * Math.PI * 0.5) * 1.1;
      const wave = Math.sin(cx * 0.09 + cz * 0.14) * 0.35;

      cy = cy + (cy > 0 ? loft + wave : wave * 0.3) - sideDrop - rollBevel;
      cfPos.setXYZ(i, cx, cy, cz);
      cfUv.setXY(i, (cx + cuffW / 2) / cuffW, (cz + cuffLen / 2) / (duvetLen * 0.5));
    }
    cuffGeo.computeVertexNormals();
    const duvetCuff = new THREE.Mesh(cuffGeo, duvetMat);
    duvetCuff.position.set(0, 59.0, -37.5); // sits neatly along top fold of duvet (-48.5 .. -26.5)
    duvetCuff.castShadow = true;
    duvetCuff.receiveShadow = true;

    duvetGroup.add(duvetBody, duvetCuff);
    g.add(duvetGroup);

    // 3. Casually draped pie de cama / throw blanket across the foot of the bed over the duvet
    const blanketGeo = new THREE.BoxGeometry(127.5, 4.6, 50, 32, 5, 18);
    const bPos = blanketGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      let bx = bPos.getX(i);
      let by = bPos.getY(i);
      let bz = bPos.getZ(i);
      const ax = Math.abs(bx) / (127.5 / 2);
      const az = Math.abs(bz) / 25;
      const edgeDropX = Math.pow(Math.max(0, (ax - 0.83) / 0.17), 1.82) * 15.8;
      const edgeDropZ = Math.pow(Math.max(0, (az - 0.82) / 0.18), 2.0) * 1.9;
      const loft = Math.cos(Math.min(1, ax) * Math.PI * 0.5) * 1.05;
      const fold = Math.sin(bx * 0.13 + bz * 0.09) * 0.72 + Math.cos(bz * 0.21) * 0.45;
      by = by + (by > 0 ? loft + fold : fold * 0.3) - edgeDropX - edgeDropZ;
      if (ax > 0.92 && az > 0.88) {
        bx *= 0.97;
        bz *= 0.97;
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
    const BLANKET_Y_WITH_DUVET = 59.4;
    const BLANKET_Y_NO_DUVET = 56.2;
    blanket.position.set(0, BLANKET_Y_WITH_DUVET, D / 2 - 34);
    blanket.castShadow = true;
    blanket.receiveShadow = true;
    g.add(blanket);

    const bedState = {
      sheetStyle: 'floral',
      sheetHex: '#f4f1ea',
      duvetColor: '#e8e2d8',
      pillowColor: '#f5f2ec',
      blanketColor: '#3b4d63'
    };

    function setBedsheetStyle(styleKey, customHex) {
      bedState.sheetStyle = styleKey;
      if (customHex) bedState.sheetHex = customHex;
      sheetMat.map = makeBedsheetMap(styleKey, bedState.sheetHex);
      sheetMat.needsUpdate = true;
    }

    function setDuvetStyle(colorOrNone) {
      bedState.duvetColor = colorOrNone;
      if (colorOrNone === 'none') {
        duvetGroup.visible = false;
        blanket.position.y = BLANKET_Y_NO_DUVET;
      } else {
        duvetGroup.visible = true;
        duvetMat.color.set(colorOrNone);
        blanket.position.y = BLANKET_Y_WITH_DUVET;
      }
    }

    function setPillowStyle(color) {
      if (!color) return;
      bedState.pillowColor = color;
      pillowMat.color.set(color);
    }

    function setBlanketStyle(colorOrNone) {
      bedState.blanketColor = colorOrNone;
      if (colorOrNone === 'none') {
        blanket.visible = false;
        cushionMat.color.set('#c9b9a6');
      } else {
        blanket.visible = true;
        blanketMat.color.set(colorOrNone);
        cushionMat.color.set(colorOrNone);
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
      setDuvetStyle,
      setPillowStyle,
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
