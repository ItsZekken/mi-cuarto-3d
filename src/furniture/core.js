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

  // ---------------------------------------------------------------------------
  // 1. FLOATING L-DESK (80 cm HEIGHT!) + PC SETUP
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
      color: '#ff3b3b',
      emissive: '#ef4444',
      emissiveIntensity: 1.55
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
      // GPU red accent strip + front power dot LED
      { geo: new THREE.BoxGeometry(19, 0.6, 0.6), pos: [-1.5, 19.6, 10.25] },
      { geo: new THREE.SphereGeometry(0.45, 8, 8), pos: [20.6, 39.2, 6.2] }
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
        color: '#1c1820',
        roughness: 0.06,
        metalness: 0.82,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.50
      })
    );
    pcGlass.position.set(-1, 22.8, 10.42);
    pcGlass.userData.skipMirror = true;
    pcGlass.userData.skipReflectorLayer = true;

    // Detailed Interactive Smart Speaker / Echo Dot on top of PC Tower
    const smartSpeakerGroup = new THREE.Group();
    smartSpeakerGroup.position.set(-11.5, 42.6, -1.5);
    const smartBody = new THREE.Mesh(
      new THREE.CylinderGeometry(5.0, 5.3, 3.4, 28),
      new THREE.MeshPhysicalMaterial({ color: '#f4f4f6', roughness: 0.24, clearcoat: 0.28 })
    );
    smartBody.position.y = 1.7;
    smartBody.castShadow = true;
    const smartFabricBand = new THREE.Mesh(
      new THREE.CylinderGeometry(5.16, 5.32, 2.2, 28, 1, true),
      new THREE.MeshPhysicalMaterial({ color: '#d6d8df', normalMap: fabricNormal, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.88 })
    );
    smartFabricBand.position.y = 1.25;
    const smartLedMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      emissive: '#ef4444',
      emissiveIntensity: 0.15,
      roughness: 0.2
    });
    smartLedMat.userData.dynamicMaterial = true;
    const smartLedRing = new THREE.Mesh(new THREE.TorusGeometry(4.78, 0.22, 8, 28), smartLedMat);
    smartLedRing.rotation.x = Math.PI / 2;
    smartLedRing.position.y = 3.42;
    const smartBtns = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(0.42, 0.42, 0.18, 10), pos: [-1.4, 3.46, 0] },
        { geo: new THREE.CylinderGeometry(0.42, 0.42, 0.18, 10), pos: [1.4, 3.46, 0] },
        { geo: new THREE.CylinderGeometry(0.42, 0.42, 0.18, 10), pos: [0, 3.46, -1.4] },
        { geo: new THREE.CylinderGeometry(0.42, 0.42, 0.18, 10), pos: [0, 3.46, 1.4] }
      ]),
      mattePlasticMat
    );
    [smartFabricBand, smartLedRing, smartBtns].forEach((m) => {
      m.userData.skipMirror = true;
      m.userData.skipReflectorLayer = true;
    });
    smartSpeakerGroup.add(smartBody, smartFabricBand, smartLedRing, smartBtns);
    pcGroup.add(pcRecess, psuShroud, pcGlowMesh, gpuBar, pcGlass, smartSpeakerGroup);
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
      { geo: new THREE.BoxGeometry(6.5, 1.4, 7.5), pos: [-37.5, topY + 0.7, 5] },
      { geo: new THREE.CylinderGeometry(1.5, 1.7, 30, 16), pos: [-37.5, topY + 15.5, 5] },
      { geo: new THREE.CylinderGeometry(2.2, 2.2, 4.5, 14), pos: [-37.5, topY + 26.5, 5] },
      makeRodPart([-37.5, topY + 26.5, 5], [-30.0, topY + 26.5, 5], 1.2, 1.2, 12),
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
      makeRodPart([-37.5, dualArmY, 6], [-34.5, dualArmY, -9], 1.15, 1.15, 10),
      { geo: new THREE.SphereGeometry(1.5, 10, 8), pos: [-34.5, dualArmY, -9] },
      makeRodPart([-34.5, dualArmY, -9], [-29.5, dualArmY, -20], 1.05, 1.05, 10),
      { geo: new THREE.BoxGeometry(1.4, 9.2, 9.2), pos: [-29.6, dualArmY, -20], rot: [0, -0.16, 0] },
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
        { geo: new THREE.CylinderGeometry(1.05, 1.05, 44, 16), pos: [1.4, 1.25, 0], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(1.08, 1.08, 0.8, 16), pos: [1.4, 1.25, -22.2], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(1.08, 1.08, 0.8, 16), pos: [1.4, 1.25, 22.2], rot: [Math.PI / 2, 0, 0] },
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

    // --- E) 2-OCTAVE (25-KEY) MIDI CONTROLLER ---
    const midi25Group = new THREE.Group();
    midi25Group.position.set(22, topY, -58);
    midi25Group.rotation.y = -0.18;
    midi25Group.visible = false;

    const midiChassis = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(34, 3.0, 18), pos: [0, 1.7, 0] },
        { geo: new THREE.CylinderGeometry(0.9, 1.0, 0.35, 10), pos: [-14.5, 0.18, -7] },
        { geo: new THREE.CylinderGeometry(0.9, 1.0, 0.35, 10), pos: [14.5, 0.18, -7] },
        { geo: new THREE.CylinderGeometry(0.9, 1.0, 0.35, 10), pos: [-14.5, 0.18, 7] },
        { geo: new THREE.CylinderGeometry(0.9, 1.0, 0.35, 10), pos: [14.5, 0.18, 7] },
        { geo: new THREE.CylinderGeometry(1.1, 1.3, 0.6, 12), pos: [-13.8, 3.4, -3.5] },
        { geo: new THREE.CylinderGeometry(0.35, 0.45, 1.8, 10), pos: [-13.8, 4.3, -3.5] },
        { geo: new THREE.BoxGeometry(32.4, 0.5, 9.8), pos: [0, 3.2, 3.4] }
      ]),
      darkMat
    );
    midiChassis.castShadow = true;
    midiChassis.receiveShadow = true;

    const midiAccentMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.36, metalness: 0.25 });
    const midiAccents = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(0.65, 3.1, 18.2), pos: [-17.1, 1.7, 0] },
        { geo: new THREE.BoxGeometry(0.65, 3.1, 18.2), pos: [17.1, 1.7, 0] },
        { geo: new THREE.SphereGeometry(0.65, 10, 8), pos: [-13.8, 5.2, -3.5] }
      ]),
      midiAccentMat
    );
    midiAccents.userData.skipReflectorLayer = true;

    const midiKeysTex = keysTex.clone();
    midiKeysTex.repeat.set(0.42, 1);
    midiKeysTex.needsUpdate = true;
    const midiKeybed = new THREE.Mesh(
      new THREE.PlaneGeometry(31.2, 8.8),
      new THREE.MeshStandardMaterial({ map: midiKeysTex, roughness: 0.22 })
    );
    midiKeybed.rotation.x = -Math.PI / 2;
    midiKeybed.position.set(0, 3.48, 3.4);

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
        emissive: '#ef4444',
        emissiveIntensity: 0.48,
        roughness: 0.55
      })
    );
    midiPads.userData.skipReflectorLayer = true;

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
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.78 })
    );
    midiOled.rotation.x = -Math.PI / 2;
    midiOled.position.set(10.0, 3.26, -2.8);
    midiOled.userData.skipReflectorLayer = true;

    midi25Group.add(midiChassis, midiAccents, midiKeybed, midiPads, midiKnobs, midiOled);

    // --- F) COMPACT STUDIO AUDIO INTERFACE ---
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

    const interfaceHardware = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(1.1, 1.1, 0.5, 16), pos: [5.15, 2.35, -4.6], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(1.1, 1.1, 0.5, 16), pos: [5.15, 2.35, -1.6], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.75, 0.82, 1.1, 16), pos: [5.5, 2.75, 1.2], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.75, 0.82, 1.1, 16), pos: [5.5, 2.75, 3.3], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(1.15, 1.25, 1.35, 18), pos: [5.6, 2.45, 5.6], rot: [0, 0, Math.PI / 2] }
      ]),
      brushedMetalMat
    );
    interfaceHardware.userData.skipReflectorLayer = true;

    const interfaceLedMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.TorusGeometry(0.92, 0.12, 8, 20), pos: [5.18, 2.75, 1.2], rot: [0, Math.PI / 2, 0] },
        { geo: new THREE.TorusGeometry(0.92, 0.12, 8, 20), pos: [5.18, 2.75, 3.3], rot: [0, Math.PI / 2, 0] }
      ]),
      new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1.45 })
    );
    interfaceLedMesh.userData.skipReflectorLayer = true;

    audioInterfaceGroup.add(interfaceBody, interfaceFace, interfaceHardware, interfaceLedMesh);

    // Unified single constant PointLight covering PC + Monitor RED glow (0 shader recompiles)
    const deskGlowLight = new THREE.PointLight('#ef4444', 44, 130, 1.15);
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

    // Compact Studio Speakers (cabinets + interactive pulsing acoustic cones + driver rings + red power dots)
    const speakerBoxParts = [];
    const speakerConeParts = [];
    const speakerRingParts = [];
    const speakerLedParts = [];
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
      speakerLedParts.push({
        geo: new THREE.SphereGeometry(0.24, 8, 8),
        pos: [fx + 0.15, topY + 1.4, fz]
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
    const speakerLedMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.7
    });
    speakerLedMat.userData.dynamicMaterial = true;
    const speakerLedsMesh = new THREE.Mesh(mergeStaticGeometries(speakerLedParts), speakerLedMat);
    speakerLedsMesh.userData.skipReflectorLayer = true;
    speakerLedsMesh.userData.skipMirror = true;

    // Deskpad, Detailed Mechanical Keyboard (sculpted keycap rows + red RGB underglow + red Esc), Ergonomic Mouse
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(32, 0.35, 70),
      new THREE.MeshStandardMaterial({ color: '#17191f', roughness: 0.92 })
    );
    pad.position.set(-9, topY + 0.18, 6);
    pad.receiveShadow = true;

    const keyboardGroup = new THREE.Group();
    keyboardGroup.position.set(-8.5, topY + 1.05, 8);
    keyboardGroup.rotation.z = -0.05;
    const keyboardBase = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.4, 35.5), darkMat);
    keyboardBase.castShadow = true;
    const kbKeyParts = [];
    // 5 sculpted keycap rows + arrow cluster for tactile realism
    for (let row = 0; row < 5; row++) {
      const rx = -4.2 + row * 2.1;
      const rw = row === 4 ? 1.7 : 1.55;
      kbKeyParts.push({ geo: new THREE.BoxGeometry(rw, 0.85, 24.4), pos: [rx, 0.92, 3.2] });
    }
    // Nav / numpad cluster
    kbKeyParts.push(
      { geo: new THREE.BoxGeometry(4.6, 0.85, 5.8), pos: [-2.1, 0.92, -13.6] },
      { geo: new THREE.BoxGeometry(3.8, 0.85, 5.8), pos: [3.2, 0.92, -13.6] }
    );
    const keyboardKeys = new THREE.Mesh(
      mergeStaticGeometries(kbKeyParts),
      new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.48 })
    );
    keyboardKeys.userData.skipReflectorLayer = true;
    const kbRedAccentMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#b91c1c',
      emissiveIntensity: 0.68,
      roughness: 0.34
    });
    kbRedAccentMat.userData.dynamicMaterial = true;
    const kbRedAccents = new THREE.Mesh(
      mergeStaticGeometries([
        // Red Esc keycap
        { geo: new THREE.BoxGeometry(1.55, 0.95, 1.65), pos: [-4.2, 0.98, 14.5] },
        // Red RGB underglow strip along rear & keybed seam
        { geo: new THREE.BoxGeometry(0.45, 0.35, 34.4), pos: [-6.5, 0.55, 0] },
        { geo: new THREE.BoxGeometry(12.2, 0.16, 34.2), pos: [0, 0.72, 0] }
      ]),
      kbRedAccentMat
    );
    kbRedAccents.userData.skipReflectorLayer = true;
    kbRedAccents.userData.skipMirror = true;
    keyboardGroup.add(keyboardBase, keyboardKeys, kbRedAccents);

    const mouseGroup = new THREE.Group();
    mouseGroup.position.set(-8, topY + 0.35, -18);
    const mouseBody = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 18, 12),
      mattePlasticMat
    );
    mouseBody.position.set(0, 1.15, 0);
    mouseBody.scale.set(1.75, 0.56, 0.95);
    const mouseWheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 1.1, 10),
      kbRedAccentMat
    );
    mouseWheel.rotation.x = Math.PI / 2;
    mouseWheel.position.set(-2.5, 2.35, 0);
    mouseGroup.add(mouseBody, mouseWheel);
    mouseGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // Detailed White Surge Power Strip with 4 AC sockets + glowing red rocker power switch
    const powerStripGroup = new THREE.Group();
    powerStripGroup.position.set(1.5, topY + 1.2, 64);
    powerStripGroup.rotation.y = 0.12;
    const powerStripBody = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 2.4, 21),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.34 })
    );
    powerStripBody.castShadow = true;
    const socketParts = [];
    for (let si = 0; si < 4; si++) {
      socketParts.push({ geo: new THREE.BoxGeometry(2.6, 0.3, 2.4), pos: [0, 1.16, -6.2 + si * 3.8] });
    }
    const stripSockets = new THREE.Mesh(mergeStaticGeometries(socketParts), darkMat);
    const stripSwitchMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#dc2626',
      emissiveIntensity: 1.2,
      roughness: 0.3
    });
    stripSwitchMat.userData.dynamicMaterial = true;
    const stripSwitch = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.65, 2.6), stripSwitchMat);
    stripSwitch.position.set(0, 1.38, 8.2);
    stripSwitch.rotation.x = 0.14;
    powerStripGroup.add(powerStripBody, stripSockets, stripSwitch);
    powerStripGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // Detailed Interactive Boom Mic Arm + Condenser Mic with Mute/Live LED
    const pClamp  = [-36, topY + 1.6, 52];
    const pElbow  = [-31, topY + 26.5, 48];
    const pWrist  = [-19, topY + 34.0, 31];
    const pMicEnd = [-14, topY + 30.8, 25];

    const micBoomGroup = new THREE.Group();
    const micArmMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(4.8, 3.2, 4.8), pos: [-36, topY + 0.6, 52] },
        makeRodPart(pClamp, pElbow, 0.72, 0.72, 10),
        { geo: new THREE.SphereGeometry(1.35, 12, 10), pos: pElbow },
        makeRodPart(pElbow, pWrist, 0.65, 0.65, 10),
        { geo: new THREE.SphereGeometry(1.2, 12, 10), pos: pWrist }
      ]),
      darkMat
    );
    micArmMesh.castShadow = true;
    const micCapsulePivot = new THREE.Group();
    micCapsulePivot.position.set(pWrist[0], pWrist[1], pWrist[2]);
    const relEnd = [pMicEnd[0] - pWrist[0], pMicEnd[1] - pWrist[1], pMicEnd[2] - pWrist[2]];
    const micCapsuleBody = new THREE.Mesh(
      mergeStaticGeometries([
        makeRodPart([0, 0, 0], relEnd, 1.65, 1.45, 14),
        { geo: new THREE.SphereGeometry(1.75, 12, 10), pos: relEnd }
      ]),
      darkMat
    );
    const micLedMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 1.35,
      roughness: 0.25
    });
    micLedMat.userData.dynamicMaterial = true;
    const micLedRing = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.16, 8, 18), micLedMat);
    micLedRing.position.set(relEnd[0] * 0.55, relEnd[1] * 0.55, relEnd[2] * 0.55);
    micLedRing.rotation.set(0.55, 0.7, 0.3);
    micCapsulePivot.add(micCapsuleBody, micLedRing);
    micBoomGroup.add(micArmMesh, micCapsulePivot);
    micBoomGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // Detailed Interactive Headphones on Stand (separate swinging headphones with plush pads & red rings!)
    const hpStandGroup = new THREE.Group();
    const hpStandMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(5.2, 5.5, 0.9, 20), pos: [-16, topY + 0.45, 52] },
        { geo: new THREE.CylinderGeometry(0.7, 0.85, 22, 12), pos: [-16, topY + 11.5, 52] },
        { geo: new THREE.BoxGeometry(2.8, 1.0, 4.5), pos: [-16, topY + 22.5, 52] }
      ]),
      darkMat
    );
    hpStandMesh.castShadow = true;

    const headphonesPivot = new THREE.Group();
    headphonesPivot.position.set(-16, topY + 22.8, 52);
    const hpBandAndCups = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.TorusGeometry(6.8, 0.98, 12, 26, Math.PI * 1.15), pos: [0, -6.3, 0], rot: [0, Math.PI / 2, -0.18] },
        { geo: new THREE.CylinderGeometry(3.7, 3.7, 2.2, 18), pos: [0, -8.6, -6.8], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(3.7, 3.7, 2.2, 18), pos: [0, -8.6, 6.8], rot: [Math.PI / 2, 0, 0] }
      ]),
      darkMat
    );
    const hpEarPads = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.TorusGeometry(2.8, 1.1, 10, 18), pos: [0, -8.6, -5.5], rot: [0, 0, 0] },
        { geo: new THREE.TorusGeometry(2.8, 1.1, 10, 18), pos: [0, -8.6, 5.5], rot: [0, 0, 0] }
      ]),
      new THREE.MeshPhysicalMaterial({ color: '#14161c', roughness: 0.65, sheen: 0.35 })
    );
    const hpRedRings = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.TorusGeometry(2.9, 0.2, 8, 20), pos: [0, -8.6, -7.95] },
        { geo: new THREE.TorusGeometry(2.9, 0.2, 8, 20), pos: [0, -8.6, 7.95] }
      ]),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.3, metalness: 0.45 })
    );
    headphonesPivot.add(hpBandAndCups, hpEarPads, hpRedRings);
    hpStandGroup.add(hpStandMesh, headphonesPivot);
    hpStandGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // Detailed Interactive Gamepad (dual thumbsticks, D-pad, buttons, glowing red home LED!)
    const gamepadGroup = new THREE.Group();
    gamepadGroup.position.set(-2.5, topY + 1.2, 46);
    gamepadGroup.rotation.y = -0.25;
    const gpBody = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(3.0, 3.0, 2.0, 16), scale: [1.15, 1, 1.75] },
        { geo: new THREE.CylinderGeometry(1.5, 1.15, 8.2, 12), pos: [1.5, 0, -4.2], rot: [0, 0.35, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(1.5, 1.15, 8.2, 12), pos: [1.5, 0, 4.2], rot: [0, -0.35, Math.PI / 2] },
        // Dual analog sticks
        { geo: new THREE.CylinderGeometry(0.75, 0.6, 0.9, 12), pos: [0.4, 1.35, -2.0] },
        { geo: new THREE.CylinderGeometry(0.75, 0.6, 0.9, 12), pos: [0.4, 1.35, 2.0] },
        // D-pad cross
        { geo: new THREE.BoxGeometry(1.8, 0.45, 0.55), pos: [-1.1, 1.15, -2.9] },
        { geo: new THREE.BoxGeometry(0.55, 0.45, 1.8), pos: [-1.1, 1.15, -2.9] }
      ]),
      darkMat
    );
    gpBody.castShadow = true;
    const gpLedMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.25
    });
    gpLedMat.userData.dynamicMaterial = true;
    const gpLed = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.25, 12), gpLedMat);
    gpLed.position.set(-0.6, 1.1, 0);
    gamepadGroup.add(gpBody, gpLed);
    gamepadGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // Cozy Matte Ceramic Coffee Mug on Cork Coaster (open spot front-right of mousepad)
    const mugGroup = new THREE.Group();
    mugGroup.position.set(5.8, topY, -31.5);
    const coaster = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.4, 0.45, 20),
      new THREE.MeshStandardMaterial({ color: '#b58d63', roughness: 0.88 })
    );
    coaster.position.y = 0.22;
    const mugCupPivot = new THREE.Group();
    mugCupPivot.position.y = 0.45;
    const mugMat = new THREE.MeshPhysicalMaterial({ color: '#ebe6dc', roughness: 0.32, clearcoat: 0.35 });
    const mugWall = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.1, 8.2, 20, 1, true), mugMat);
    mugWall.position.y = 4.1;
    mugWall.castShadow = true;
    const mugRim = new THREE.Mesh(new THREE.TorusGeometry(3.32, 0.24, 8, 20), mugMat);
    mugRim.rotation.x = Math.PI / 2;
    mugRim.position.y = 8.15;
    const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.42, 8, 16, Math.PI), mugMat);
    mugHandle.rotation.z = -Math.PI / 2;
    mugHandle.position.set(3.25, 4.4, 0);
    const mugCoffee = new THREE.Mesh(
      new THREE.CircleGeometry(3.15, 18),
      new THREE.MeshPhysicalMaterial({ color: '#2b1810', roughness: 0.08, clearcoat: 0.9 })
    );
    mugCoffee.rotation.x = -Math.PI / 2;
    mugCoffee.position.y = 6.9;
    mugCupPivot.add(mugWall, mugRim, mugHandle, mugCoffee);
    mugGroup.add(coaster, mugCupPivot);
    mugGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // Subwoofer under desk with front acoustic driver ring
    const subwoofer = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(20, 26, 22), pos: [-28, 13, 46] },
        { geo: new THREE.TorusGeometry(6.2, 0.55, 8, 22), pos: [-17.9, 13.5, 46], rot: [0, Math.PI / 2, 0] }
      ]),
      darkMat
    );
    subwoofer.castShadow = true;

    g.add(
      speakersMesh,
      speakerConesMesh,
      speakerRingsMesh,
      speakerLedsMesh,
      pad,
      keyboardGroup,
      mouseGroup,
      powerStripGroup,
      micBoomGroup,
      hpStandGroup,
      gamepadGroup,
      mugGroup,
      subwoofer
    );

    // Interactive part tags for First-Person proximity raycasting
    pcGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_tower'; });
    smartSpeakerGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_smart_speaker'; });
    [singleMonitorGroup, dualMonitorGroup, ultrawideMonitorGroup].forEach((mg) => {
      mg.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_monitor'; });
    });
    lightBarGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_lightbar'; });
    midi25Group.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_midi'; });
    [speakersMesh, speakerConesMesh, speakerRingsMesh, speakerLedsMesh, subwoofer].forEach((m) => {
      m.userData.interactablePart = 'pc_speakers';
    });
    keyboardGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_keyboard'; });
    mouseGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_mouse'; });
    powerStripGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_powerstrip'; });
    micBoomGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_mic'; });
    hpStandGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_headphones'; });
    gamepadGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_gamepad'; });
    mugGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_mug'; });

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

    // Live Dynamic PC Screen Canvas (apps: 'default' | 'daw' | 'clock' | 'synth')
    const PC_APPS = ['default', 'daw', 'clock', 'synth'];
    const pcLiveCanvas = document.createElement('canvas');
    pcLiveCanvas.width = 512;
    pcLiveCanvas.height = 288;
    const pcLiveCtx = pcLiveCanvas.getContext('2d');
    const pcLiveTex = new THREE.CanvasTexture(pcLiveCanvas);
    pcLiveTex.colorSpace = THREE.SRGBColorSpace;
    let pcPowered = true;
    let stripPowered = true;
    let pcAppIdx = 0;
    let pcLightBarOn = true;
    let micMuted = false;

    function syncMonitorVaultProxy(tex) {
      const link = monDisplayMat.userData._vaultLink;
      if (link) {
        [link.lofi, link.mirror].forEach((proxy) => {
          if (!proxy) return;
          proxy.emissiveMap = tex;
          proxy.emissiveIntensity = monDisplayMat.emissiveIntensity;
          proxy.needsUpdate = true;
        });
      }
    }

    function drawLivePcApp(appName, t = 0, audioLevel = 0.25) {
      if (!pcLiveCtx) return;
      const ctx = pcLiveCtx;
      const W = 512, H = 288;
      if (appName === 'daw') {
        ctx.fillStyle = '#0e0b10';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#19131c';
        ctx.fillRect(0, 0, W, 28);
        ctx.fillStyle = '#f87171';
        ctx.font = 'bold 12px monospace';
        ctx.fillText('ABLETON / STUDIO · 78 BPM · REC', 14, 18);
        const cols = ['#ef4444', '#fb923c', '#f43f5e', '#fbbf24', '#c084fc'];
        for (let r = 0; r < 5; r++) {
          const y = 40 + r * 30;
          ctx.fillStyle = '#1d1620';
          ctx.fillRect(14, y, 76, 22);
          ctx.fillStyle = cols[r];
          ctx.fillRect(14, y, 4, 22);
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          ctx.fillRect(96, y, 402, 22);
          ctx.fillStyle = cols[r];
          ctx.globalAlpha = 0.55;
          for (let c = 0; c < 4; c++) {
            const cx = 104 + ((c * 98 + r * 34) % 360);
            ctx.fillRect(cx, y + 3, 72, 16);
          }
          ctx.globalAlpha = 1;
        }
        const ph = 96 + ((t * 44) % 402);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(ph, 36, 1.5, 152);
        const bars = 28;
        for (let i = 0; i < bars; i++) {
          const v = 0.22 + 0.78 * Math.abs(Math.sin(t * 3.8 + i * 0.48)) * (0.45 + audioLevel * 1.1);
          const bh = Math.min(64, Math.max(4, v * 62));
          ctx.fillStyle = i < 10 ? '#ef4444' : (i < 20 ? '#f87171' : '#fb923c');
          ctx.fillRect(18 + i * 17.2, H - 14 - bh, 11, bh);
        }
      } else if (appName === 'clock') {
        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#0c090e');
        grad.addColorStop(1, '#261016');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = String(now.getSeconds()).padStart(2, '0');
        ctx.fillStyle = '#f8fafc';
        ctx.font = '300 72px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${hh}:${mm}`, W / 2, 146);
        ctx.fillStyle = '#fca5a5';
        ctx.font = '14px monospace';
        ctx.fillText(`:${ss}  ·  MI CUARTO STUDIO`, W / 2, 180);
        ctx.strokeStyle = 'rgba(239,68,68,0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 48; x <= W - 48; x += 6) {
          const y = 224 + Math.sin(x * 0.032 + t * 2.4) * (7 + audioLevel * 16);
          if (x === 48) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.textAlign = 'left';
      } else if (appName === 'synth') {
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#0a050a');
        grad.addColorStop(0.55, '#3b0a14');
        grad.addColorStop(1, '#0c0608');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
        const sunGrad = ctx.createLinearGradient(0, 56, 0, 152);
        sunGrad.addColorStop(0, '#fca5a5');
        sunGrad.addColorStop(1, '#dc2626');
        ctx.fillStyle = sunGrad;
        ctx.beginPath();
        ctx.arc(W / 2, 118, 48, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(239,68,68,0.55)';
        ctx.lineWidth = 1.2;
        for (let i = -8; i <= 8; i++) {
          ctx.beginPath();
          ctx.moveTo(W / 2 + i * 16, 156);
          ctx.lineTo(W / 2 + i * 68, H);
          ctx.stroke();
        }
        for (let r = 0; r < 7; r++) {
          const frac = ((r / 7) + (t * 0.28)) % 1;
          const y = 156 + frac * frac * (H - 156);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
      }
      pcLiveTex.needsUpdate = true;
    }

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
      if (!pcPowered || !stripPowered) {
        monDisplayMat.map = null;
        monDisplayMat.emissiveMap = null;
        monDisplayMat.color.set('#0a0d13');
        monDisplayMat.emissiveIntensity = 0.0;
        monDisplayMat.needsUpdate = true;
        monSecondaryDisplayMat.emissiveIntensity = 0.0;
        monSecondaryDisplayMat.color.set('#0a0d13');
        syncMonitorVaultProxy(null);
        return;
      }
      monDisplayMat.color.set('#ffffff');
      monDisplayMat.emissiveIntensity = 0.62;
      monSecondaryDisplayMat.color.set('#ffffff');
      monSecondaryDisplayMat.emissiveIntensity = 0.58;

      if (customImageData && monDisplayMat.userData._customUserTex && pcAppIdx === 0) {
        const tex = monDisplayMat.userData._customUserTex;
        monDisplayMat.map = tex;
        monDisplayMat.emissiveMap = tex;
        monDisplayMat.needsUpdate = true;
        syncMonitorVaultProxy(tex);
      } else if (pcAppIdx === 0) {
        const defaultTex = isUltra ? monitorUltrawideTex : monitorTex;
        monDisplayMat.map = defaultTex;
        monDisplayMat.emissiveMap = defaultTex;
        monDisplayMat.needsUpdate = true;
        syncMonitorVaultProxy(defaultTex);
      } else {
        drawLivePcApp(PC_APPS[pcAppIdx], performance.now() * 0.001, 0.25);
        monDisplayMat.map = pcLiveTex;
        monDisplayMat.emissiveMap = pcLiveTex;
        monDisplayMat.needsUpdate = true;
        syncMonitorVaultProxy(pcLiveTex);
      }
    }

    function applyDeskPowerVisuals(customImg) {
      const effOn = pcPowered && stripPowered;
      pcGlowMat.emissiveIntensity = effOn ? 1.55 : 0.0;
      pcGlowMat.color.set(effOn ? '#ff3b3b' : '#1e1b20');
      kbRedAccentMat.emissiveIntensity = effOn ? 0.68 : 0.0;
      speakerLedMat.emissiveIntensity = stripPowered ? 0.7 : 0.0;
      stripSwitchMat.emissiveIntensity = stripPowered ? 1.2 : 0.0;
      stripSwitch.rotation.x = stripPowered ? 0.14 : -0.14;
      deskGlowLight.userData.nominalIntensity = effOn ? 44 : 0;
      deskGlowLight.intensity = effOn ? 44 : 0;
      syncDefaultMonitorTexture(customImg);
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
      get pcPowered() { return pcPowered && stripPowered; },
      get stripPowered() { return stripPowered; },
      get pcApp() { return PC_APPS[pcAppIdx]; },
      get micMuted() { return micMuted; },
      setFinish(hex) {
        melamineMat.color.set(hex);
      },
      setPcPower(on) {
        pcPowered = !!on;
        if (pcPowered) stripPowered = true;
        applyDeskPowerVisuals(this.customImageData);
      },
      togglePowerStrip() {
        stripPowered = !stripPowered;
        applyDeskPowerVisuals(this.customImageData);
        return stripPowered;
      },
      cyclePcApp() {
        if (!pcPowered || !stripPowered) {
          this.setPcPower(true);
          return PC_APPS[pcAppIdx];
        }
        pcAppIdx = (pcAppIdx + 1) % PC_APPS.length;
        syncDefaultMonitorTexture(this.customImageData);
        return PC_APPS[pcAppIdx];
      },
      updatePcScreen(t, audioLevel = 0.25) {
        if (!pcPowered || !stripPowered || pcAppIdx === 0) return false;
        drawLivePcApp(PC_APPS[pcAppIdx], t, audioLevel);
        return true;
      },
      toggleLightBarPower() {
        if (!deskSetup.lightBar) return false;
        pcLightBarOn = !pcLightBarOn;
        lightBarStrip.material.emissiveIntensity = pcLightBarOn ? 1.55 : 0.0;
        lightBarStrip.material.color.set(pcLightBarOn ? '#fff9eb' : '#262a33');
        return pcLightBarOn;
      },
      toggleMicMute() {
        micMuted = !micMuted;
        micLedMat.color.set(micMuted ? '#22c55e' : '#ef4444');
        micLedMat.emissive.set(micMuted ? '#22c55e' : '#ef4444');
        return micMuted;
      },
      setMicNudge(rad = 0) {
        micCapsulePivot.rotation.y = rad;
      },
      setHeadphonesSwing(rad = 0) {
        headphonesPivot.rotation.z = rad;
      },
      setGamepadPulse(t = 0) {
        const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
        gamepadGroup.position.y = topY + 1.2 + env * 1.4;
        gpLedMat.emissiveIntensity = 0.25 + env * 2.2;
      },
      setSmartSpeakerGlow(t = 0) {
        const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
        smartLedMat.emissive.set(env > 0.05 ? '#ffffff' : '#ef4444');
        smartLedMat.emissiveIntensity = 0.15 + env * 2.4;
      },
      setMouseNudge(t = 0) {
        const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
        mouseGroup.position.z = -18 + env * 2.2;
        mouseGroup.rotation.y = env * 0.14;
      },
      setMugClink(t = 0) {
        const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
        mugCupPivot.position.y = 0.45 + env * 1.6;
        mugCupPivot.rotation.y += t > 0.01 ? 0.04 : 0;
      },
      setSpeakerPulse(amp = 0) {
        const s = 1 + Math.max(0, amp) * 0.045;
        speakerConesMesh.scale.set(1, s, 1);
        speakerLedMat.emissiveIntensity = stripPowered ? (0.7 + amp * 1.6) : 0;
      },
      getDeskSitAnchor() {
        g.updateMatrixWorld(true);
        const seatLocal = new THREE.Vector3(16, 0, 8);
        const monLocal = new THREE.Vector3(-28, topY + 27, 5);
        const seatWorld = seatLocal.applyMatrix4(g.matrixWorld);
        const monWorld = monLocal.applyMatrix4(g.matrixWorld);
        const dx = monWorld.x - seatWorld.x;
        const dz = monWorld.z - seatWorld.z;
        return {
          chairPos: seatWorld,
          chairRotY: g.rotation.y,
          lookAt: monWorld,
          yaw: Math.atan2(-dx, -dz)
        };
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
          pcAppIdx = 0;
          pcPowered = true;
          stripPowered = true;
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
  // 1B. STANDALONE ROLLING ERGONOMIC OFFICE CHAIR (articulated swivel + casters)
  // ---------------------------------------------------------------------------
  function createChairItem() {
    const chair = new THREE.Group();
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

    // 1. 5-Star Wheelbase + Gas Lift Cylinder + Articulated Twin Casters
    const baseGroup = new THREE.Group();
    const chromeParts = [
      { geo: new THREE.CylinderGeometry(2.0, 2.3, 33, 16), pos: [0, 26, 0] },
      { geo: new THREE.CylinderGeometry(4.2, 4.8, 4.5, 18), pos: [0, 9.2, 0] }
    ];
    const dustSleeve = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.2, 14, 14), chairFrameMat);
    dustSleeve.position.set(0, 17, 0);
    dustSleeve.castShadow = true;
    dustSleeve.userData.skipMirror = true;
    dustSleeve.userData.skipReflectorLayer = true;
    baseGroup.add(dustSleeve);

    const casterPivots = [];
    const casterWheels = [];
    const stemGeo = new THREE.CylinderGeometry(0.9, 1.1, 3.2, 10);
    const wheelGeo = new THREE.CylinderGeometry(2.4, 2.4, 3.2, 14);
    wheelGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      chromeParts.push(
        makeRodPart([cosA * 3.5, 9.5, sinA * 3.5], [cosA * 26.5, 6.0, sinA * 26.5], 1.25, 1.55, 10)
      );
      const cPivot = new THREE.Group();
      cPivot.position.set(cosA * 26.5, 0, sinA * 26.5);
      cPivot.rotation.y = -a;
      const stem = new THREE.Mesh(stemGeo, chairFrameMat);
      stem.position.set(0, 4.6, 0);
      stem.userData.skipMirror = true;
      stem.userData.skipReflectorLayer = true;
      const wheel = new THREE.Mesh(wheelGeo, chairFrameMat);
      wheel.position.set(0, 2.4, 0);
      wheel.castShadow = true;
      wheel.userData.skipMirror = true;
      wheel.userData.skipReflectorLayer = true;
      cPivot.add(stem, wheel);
      baseGroup.add(cPivot);
      casterPivots.push(cPivot);
      casterWheels.push(wheel);
    }

    const chairChromeBase = new THREE.Mesh(mergeStaticGeometries(chromeParts), chromeMat);
    chairChromeBase.castShadow = true;
    baseGroup.add(chairChromeBase);
    chair.add(baseGroup);

    // 2. Articulated Upper Seat Assembly (swivels freely + pneumatic sit bounce)
    const seatSwivelGroup = new THREE.Group();
    const tiltBoxMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(16, 4.2, 13), pos: [2, 41.2, 0] },
        makeRodPart([2, 41.0, 6.5], [0, 39.5, 16.5], 0.55, 0.55, 8),
        { geo: new THREE.BoxGeometry(3.8, 0.9, 2.2), pos: [0, 39.5, 17.5] }
      ]),
      chairFrameMat
    );
    tiltBoxMesh.castShadow = true;
    tiltBoxMesh.userData.skipMirror = true;
    tiltBoxMesh.userData.skipReflectorLayer = true;
    seatSwivelGroup.add(tiltBoxMesh);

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
    seatSwivelGroup.add(seat, seatShell);

    // 3. Ergonomic Backrest on +X (facing -X forward!)
    const backTilt = -0.09;
    const backGroup = new THREE.Group();
    backGroup.position.set(20.5, 50.0, 0);
    backGroup.rotation.z = backTilt;

    const backMeshGeo = new THREE.CylinderGeometry(36, 34, 52, 22, 1, true, Math.PI / 2 - 0.56, 1.12);
    backMeshGeo.translate(-34.5, 29, 0);
    const backMesh = new THREE.Mesh(backMeshGeo, chairBackMeshMat);
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    backGroup.add(backMesh);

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
      makeRodPart([-4.2, 3.0, -18.8], [-3.5, 54.8, -18.2], 1.4, 1.5, 10),
      makeRodPart([-4.2, 3.0, 18.8], [-3.5, 54.8, 18.2], 1.4, 1.5, 10),
      { geo: new THREE.TubeGeometry(topArcCurve, 18, 1.45, 10, false) },
      { geo: new THREE.TubeGeometry(botArcCurve, 18, 1.45, 10, false) },
      { geo: new THREE.SphereGeometry(1.45, 10, 8), pos: [-3.5, 54.8, -18.2] },
      { geo: new THREE.SphereGeometry(1.45, 10, 8), pos: [-3.5, 54.8, 18.2] },
      { geo: new THREE.SphereGeometry(1.45, 10, 8), pos: [-4.2, 3.0, -18.8] },
      { geo: new THREE.SphereGeometry(1.45, 10, 8), pos: [-4.2, 3.0, 18.8] },
      { geo: new THREE.BoxGeometry(2.6, 7.2, 30.5), pos: [1.5, 17.5, 0] },
      { geo: new THREE.TubeGeometry(spineCurve, 16, 2.2, 10, false) }
    ];
    const backFrameMesh = new THREE.Mesh(mergeStaticGeometries(backFrameParts), chairFrameMat);
    backFrameMesh.castShadow = true;
    backGroup.add(backFrameMesh);
    seatSwivelGroup.add(backGroup);

    // 4. Armrests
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
    seatSwivelGroup.add(chairArmStructMesh, chairArmPadsMesh);
    chair.add(seatSwivelGroup);

    let casterRollRad = 0;

    return registerMovable({
      id: 'chair',
      name: 'Silla Ergonómica',
      group: chair,
      w: 58,
      d: 58,
      h: 108,
      isCore: true,
      isChair: true,
      seatSwivelGroup,
      baseGroup,
      setSwivel(rad = 0) {
        seatSwivelGroup.rotation.y = rad;
      },
      setSeatCompression(cm = 0) {
        seatSwivelGroup.position.y = -THREE.MathUtils.clamp(Number(cm) || 0, 0, 3.0);
      },
      spinCasters(distCm = 0, worldMoveYaw = null) {
        casterRollRad += distCm / 2.4;
        for (let i = 0; i < casterWheels.length; i++) {
          casterWheels[i].rotation.z = casterRollRad;
          if (worldMoveYaw !== null) {
            const targetLocal = worldMoveYaw - chair.rotation.y;
            let diff = targetLocal - casterPivots[i].rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            casterPivots[i].rotation.y += diff * 0.22;
          }
        }
      }
    });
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
    cushionL.userData.interactablePart = 'bed_cushion';

    const cushionR = makeAccentThrowCushion(34, 30);
    cushionR.position.set(23.5, 66.2, -D / 2 + 41.5);
    cushionR.rotation.x = -0.36;
    cushionR.rotation.y = -0.16;
    cushionR.rotation.z = -0.04;
    cushionR.userData.interactablePart = 'bed_cushion';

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

    function getBedAnchors() {
      g.updateMatrixWorld(true);
      // Determine which side (-X or +X in bed local space) is closer to room center (115, 175) so entry always picks the open side!
      const sideL = new THREE.Vector3(-W / 2 - 28, 0, 0).applyMatrix4(g.matrixWorld);
      const sideR = new THREE.Vector3(W / 2 + 28, 0, 0).applyMatrix4(g.matrixWorld);
      const center = new THREE.Vector3(115, 0, 175);
      const openSign = sideL.distanceToSquared(center) <= sideR.distanceToSquared(center) ? -1 : 1;

      const standPos = new THREE.Vector3(openSign * (W / 2 + 26), 0, -14).applyMatrix4(g.matrixWorld);
      const edgeSitPos = new THREE.Vector3(openSign * (W / 2 - 14), 0, -14).applyMatrix4(g.matrixWorld);
      const pillowPos = new THREE.Vector3(openSign * 14, 0, -D / 2 + 30).applyMatrix4(g.matrixWorld);
      const footPos = new THREE.Vector3(0, 0, D / 2 + 60).applyMatrix4(g.matrixWorld);
      const headForward = new THREE.Vector3().subVectors(footPos, pillowPos).normalize();
      const baseYaw = Math.atan2(-headForward.x, -headForward.z);
      return {
        standPos,
        edgeSitPos,
        pillowPos,
        footPos,
        baseYaw,
        edgeYaw: Math.atan2(-(standPos.x - edgeSitPos.x), -(standPos.z - edgeSitPos.z)),
        sitEyeY: 112,
        proppedEyeY: 88,
        flatEyeY: 74
      };
    }

    function setDuvetTuck(t = 0) {
      const clamped = THREE.MathUtils.clamp(Number(t) || 0, 0, 1);
      duvetGroup.position.z = -clamped * 12;
      duvetGroup.position.y = clamped * 1.6;
    }

    function setCushionFluff(t = 0) {
      const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
      const sx = 1 + env * 0.09;
      const sy = 1 - env * 0.13;
      const sz = 1 + env * 0.12;
      cushionL.scale.set(sx, sy, sz);
      cushionR.scale.set(sx, sy, sz);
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
      setBlanketStyle,
      getBedAnchors,
      setDuvetTuck,
      setCushionFluff
    });
  }

  // ---------------------------------------------------------------------------
  // 3. RED 61-KEY PIANO ON BLACK X-STAND (82 cm) — PLAYABLE 3D KEYBED + LIVE LCD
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
      // Rear control chassis (full height)
      { geo: new THREE.BoxGeometry(W - 2, 7.6, D * 0.50), pos: [0, standH + 4.0, -D * 0.25] },
      // Front recessed keybed tray (leaves genuine cavity under 3D keys!)
      { geo: new THREE.BoxGeometry(W - 2, 5.2, D * 0.50), pos: [0, standH + 2.8, D * 0.25] },
      // Left & right sculpted red cheek blocks flanking the 61 keys
      { geo: new THREE.BoxGeometry(3.2, 7.6, D * 0.50), pos: [-W / 2 + 2.6, standH + 4.0, D * 0.25] },
      { geo: new THREE.BoxGeometry(3.2, 7.6, D * 0.50), pos: [W / 2 - 2.6, standH + 4.0, D * 0.25] },
      // Front red lip trim below key fronts
      { geo: new THREE.BoxGeometry(W - 2, 2.2, 1.3), pos: [0, standH + 5.0, D * 0.5 - 0.65] }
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

    // Dark recessed keybed floor + crimson key-felt rail behind the 61 physical 3D keys
    const keybedW = W - 7.4; // 74.6 cm
    const keybedD = 12.6;
    const keybedY = standH + 7.75;
    const keybedZ = 6.1;
    const keyHingeZ = keybedZ - keybedD * 0.5;

    const keyWellFloor = new THREE.Mesh(
      new THREE.BoxGeometry(keybedW + 0.6, 0.35, keybedD + 0.4),
      new THREE.MeshStandardMaterial({ color: '#090a0d', roughness: 0.92 })
    );
    keyWellFloor.position.set(0, standH + 5.55, keybedZ);
    keyWellFloor.userData.interactablePart = 'piano_keybed';

    const keyFeltStrip = new THREE.Mesh(
      new THREE.BoxGeometry(keybedW + 0.2, 0.42, 0.48),
      new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.92 })
    );
    keyFeltStrip.position.set(0, keybedY + 0.12, keyHingeZ + 0.18);
    keyFeltStrip.userData.skipMirror = true;
    keyFeltStrip.userData.skipReflectorLayer = true;

    // 61 REAL PHYSICAL ARTICULATED 3D KEYS (36 Ivory White + 25 Ebony Black) — Zero color highlight!
    const WHITE_SEMITONES = new Set([0, 2, 4, 5, 7, 9, 11]);
    const WHITE_COUNT = 36; // C2 (36) .. C7 (96)
    const whiteW = keybedW / WHITE_COUNT;
    const keyMetaByMidi = new Map();
    const keyRigByMidi = new Map();

    const ivoryKeyMat = new THREE.MeshPhysicalMaterial({
      color: '#f7f5f0',
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18
    });
    const ebonyKeyMat = new THREE.MeshPhysicalMaterial({
      color: '#14161b',
      roughness: 0.28,
      metalness: 0.06,
      clearcoat: 0.35,
      clearcoatRoughness: 0.24
    });

    const whiteKeyGeo = new THREE.BoxGeometry(whiteW * 0.90, 1.55, keybedD);
    whiteKeyGeo.translate(0, 0, keybedD * 0.5); // Pivot sits exactly at rear hinge!
    const blackKeyLen = keybedD * 0.59;
    const blackKeyGeo = new THREE.BoxGeometry(whiteW * 0.58, 1.45, blackKeyLen);
    blackKeyGeo.translate(0, 0, blackKeyLen * 0.5);

    const keysGroup = new THREE.Group();
    let whiteIdx = 0;
    for (let midi = 36; midi <= 96; midi++) {
      const semi = midi % 12;
      const isBlack = !WHITE_SEMITONES.has(semi);
      if (!isBlack) {
        const kx = -keybedW / 2 + (whiteIdx + 0.5) * whiteW;
        const baseY = standH + 6.95;
        keyMetaByMidi.set(midi, { isBlack: false, x: kx });

        const pivot = new THREE.Group();
        pivot.position.set(kx, baseY, keyHingeZ);
        const mesh = new THREE.Mesh(whiteKeyGeo, ivoryKeyMat);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.interactablePart = 'piano_keybed';
        mesh.userData.pianoMidi = midi;
        mesh.userData.skipReflectorLayer = true;
        pivot.add(mesh);
        keysGroup.add(pivot);
        keyRigByMidi.set(midi, { pivot, isBlack: false, baseY, cur: 0, target: 0 });
        whiteIdx++;
      } else {
        const kx = -keybedW / 2 + whiteIdx * whiteW;
        const baseY = standH + 8.05;
        keyMetaByMidi.set(midi, { isBlack: true, x: kx });

        const pivot = new THREE.Group();
        pivot.position.set(kx, baseY, keyHingeZ);
        const mesh = new THREE.Mesh(blackKeyGeo, ebonyKeyMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.interactablePart = 'piano_keybed';
        mesh.userData.pianoMidi = midi;
        mesh.userData.skipReflectorLayer = true;
        pivot.add(mesh);
        keysGroup.add(pivot);
        keyRigByMidi.set(midi, { pivot, isBlack: true, baseY, cur: 0, target: 0 });
      }
    }

    function pressKey3D(midi, down) {
      const rig = keyRigByMidi.get(midi);
      if (!rig) return;
      rig.target = down ? 1 : 0;
      if (down && rig.cur < 0.85) {
        rig.cur = 0.85;
        rig.pivot.rotation.x = rig.cur * (rig.isBlack ? 0.115 : 0.088);
        rig.pivot.position.y = rig.baseY - rig.cur * (rig.isBlack ? 0.30 : 0.24);
      }
    }

    function updatePianoKeys(dt = 0.016) {
      let moving = false;
      const alpha = 1 - Math.exp(-36 * Math.min(0.08, Math.max(0.001, dt)));
      keyRigByMidi.forEach((rig) => {
        const diff = rig.target - rig.cur;
        if (Math.abs(diff) > 0.002) {
          rig.cur += diff * alpha;
          if (Math.abs(rig.target - rig.cur) < 0.004) rig.cur = rig.target;
          rig.pivot.rotation.x = rig.cur * (rig.isBlack ? 0.115 : 0.088);
          rig.pivot.position.y = rig.baseY - rig.cur * (rig.isBlack ? 0.30 : 0.24);
          moving = true;
        }
      });
      return moving;
    }

    function getMidiFromWorldHit(worldPoint) {
      g.updateMatrixWorld(true);
      const local = g.worldToLocal(worldPoint.clone());
      const normX = THREE.MathUtils.clamp((local.x + keybedW / 2) / keybedW, 0, 0.9999);
      const normZ = THREE.MathUtils.clamp((local.z - keyHingeZ) / keybedD, 0, 1);
      if (normZ < 0.59) {
        let bestBlack = null;
        let bestDist = whiteW * 0.42;
        keyMetaByMidi.forEach((meta, midi) => {
          if (!meta.isBlack) return;
          const dist = Math.abs(local.x - meta.x);
          if (dist < bestDist) {
            bestDist = dist;
            bestBlack = midi;
          }
        });
        if (bestBlack !== null) return bestBlack;
      }
      const wIdx = Math.min(WHITE_COUNT - 1, Math.floor(normX * WHITE_COUNT));
      const oct = Math.floor(wIdx / 7);
      const whiteSteps = [0, 2, 4, 5, 7, 9, 11];
      return Math.min(96, 36 + oct * 12 + whiteSteps[wIdx % 7]);
    }

    // Subtle control panel, rotary volume knob & LIVE backlit mini LCD on top panel
    const panelStrip = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(W - 14, 0.4, 6.2), pos: [0, standH + 7.85, -6.5] },
        // Volume knob & voice selector buttons
        { geo: new THREE.CylinderGeometry(1.0, 1.1, 1.3, 14), pos: [-26, standH + 8.5, -6.5] },
        { geo: new THREE.BoxGeometry(2.0, 0.55, 1.2), pos: [14, standH + 8.15, -6.5] },
        { geo: new THREE.BoxGeometry(2.0, 0.55, 1.2), pos: [17.2, standH + 8.15, -6.5] },
        { geo: new THREE.BoxGeometry(2.0, 0.55, 1.2), pos: [20.4, standH + 8.15, -6.5] },
        { geo: new THREE.BoxGeometry(2.0, 0.55, 1.2), pos: [23.6, standH + 8.15, -6.5] }
      ]),
      new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.4 })
    );
    panelStrip.userData.skipReflectorLayer = true;

    const lcdCanvas = document.createElement('canvas');
    lcdCanvas.width = 256;
    lcdCanvas.height = 96;
    const lcdCtx = lcdCanvas.getContext('2d');
    const lcdTex = new THREE.CanvasTexture(lcdCanvas);
    lcdTex.colorSpace = THREE.SRGBColorSpace;

    function updateLcd(noteLabel = 'READY', voiceLabel = 'PIANO', octave = 4) {
      if (!lcdCtx) return;
      lcdCtx.fillStyle = '#12151c';
      lcdCtx.fillRect(0, 0, 256, 96);
      lcdCtx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      lcdCtx.lineWidth = 3;
      lcdCtx.strokeRect(4, 4, 248, 88);
      lcdCtx.fillStyle = '#f8fafc';
      lcdCtx.font = 'bold 34px monospace';
      lcdCtx.textAlign = 'left';
      lcdCtx.fillText(noteLabel.slice(0, 8), 16, 48);
      lcdCtx.fillStyle = '#cbd5e1';
      lcdCtx.font = 'bold 17px monospace';
      lcdCtx.fillText(`${voiceLabel} · OCT ${octave}`, 16, 78);
      lcdTex.needsUpdate = true;
    }
    updateLcd('C4', 'PIANO', 4);

    const lcdMat = new THREE.MeshStandardMaterial({
      map: lcdTex,
      emissiveMap: lcdTex,
      color: '#ffffff',
      emissive: '#e2e8f0',
      emissiveIntensity: 0.45,
      roughness: 0.3
    });
    lcdMat.userData.dynamicMaterial = true;
    const lcd = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 3.6), lcdMat);
    lcd.rotation.x = -Math.PI / 2;
    lcd.position.set(0, standH + 8.12, -6.5);
    lcd.userData.skipReflectorLayer = true;

    const pedalPivot = new THREE.Group();
    pedalPivot.position.set(7, 1.1, 11);
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(7.5, 2.2, 11), blackMetal);
    pedal.userData.skipMirror = true;
    pedal.userData.skipReflectorLayer = true;
    pedalPivot.add(pedal);

    function setPedalDown(down) {
      pedalPivot.rotation.x = down ? 0.14 : 0.0;
    }

    function getPianoPlayAnchor() {
      g.updateMatrixWorld(true);
      const seatWorld = new THREE.Vector3(0, 0, 50).applyMatrix4(g.matrixWorld);
      const standWorld = new THREE.Vector3(0, 0, 54).applyMatrix4(g.matrixWorld);
      const keysCenter = new THREE.Vector3(0, keybedY, keybedZ).applyMatrix4(g.matrixWorld);
      const dx = keysCenter.x - seatWorld.x;
      const dz = keysCenter.z - seatWorld.z;
      const facingYaw = Math.atan2(-dx, -dz);
      // Chair local forward is -X -> under Three.js rotY, (-1,0,0) maps to (-cos, 0, +sin)
      const chairRotY = Math.atan2(dz, -dx);
      return {
        chairPos: seatWorld,
        chairRotY,
        standPos: standWorld,
        keysCenter,
        facingYaw
      };
    }

    g.add(standMesh, bodyMesh, keyWellFloor, keyFeltStrip, keysGroup, panelStrip, lcd, pedalPivot);
    return registerMovable({
      id: 'piano',
      name: 'Piano 61 teclas (82 cm)',
      group: g,
      w: W,
      d: 42,
      h: 95,
      isCore: true,
      isPiano: true,
      pressKey3D,
      updatePianoKeys,
      getMidiFromWorldHit,
      updateLcd,
      setPedalDown,
      getPianoPlayAnchor
    });
  }

  // ---------------------------------------------------------------------------
  // 4. WALL-MOUNTED 32" FLAT TV — INTERACTIVE LIVE CHANNELS + SCREEN GLOW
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

    // Live TV Canvas Renderer (channels: 'off' | 'cinema' | 'lofi' | 'visualizer' | 'clock')
    const TV_CHANNELS = ['off', 'cinema', 'lofi', 'visualizer', 'clock'];
    const tvCanvas = document.createElement('canvas');
    tvCanvas.width = 512;
    tvCanvas.height = 288;
    const tvCtx = tvCanvas.getContext('2d');
    const tvTex = new THREE.CanvasTexture(tvCanvas);
    tvTex.colorSpace = THREE.SRGBColorSpace;
    let tvChannelIdx = 0;

    function syncTvVaultProxy(tex) {
      const link = tvScreenMat.userData._vaultLink;
      if (link) {
        [link.lofi, link.mirror].forEach((proxy) => {
          if (!proxy) return;
          proxy.emissiveMap = tex;
          proxy.emissiveIntensity = tvScreenMat.emissiveIntensity;
          proxy.needsUpdate = true;
        });
      }
    }

    function drawTvFrame(channel, t = 0, audioLevel = 0.25) {
      if (!tvCtx) return;
      const ctx = tvCtx;
      const W = 512, H = 288;
      if (channel === 'cinema') {
        // Warm moody sci-fi/indie cinema shot with animated clouds & letterbox bars
        const grad = ctx.createLinearGradient(0, 34, 0, H - 34);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.5, '#7c2d12');
        grad.addColorStop(0.72, '#ea580c');
        grad.addColorStop(1, '#1e1b4b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
        // Drifting horizon glow
        const cx = W * 0.5 + Math.sin(t * 0.25) * 45;
        const sun = ctx.createRadialGradient(cx, 172, 6, cx, 172, 110);
        sun.addColorStop(0, 'rgba(254,240,138,0.92)');
        sun.addColorStop(0.45, 'rgba(251,146,60,0.45)');
        sun.addColorStop(1, 'rgba(15,23,42,0)');
        ctx.fillStyle = sun;
        ctx.fillRect(0, 34, W, H - 68);
        // Silhouetted skyline hills
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.moveTo(0, H - 34);
        for (let x = 0; x <= W; x += 32) {
          const y = 186 + Math.sin(x * 0.015 + t * 0.12) * 14 + Math.cos(x * 0.04) * 8;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H - 34);
        ctx.closePath();
        ctx.fill();
        // Letterbox bars
        ctx.fillStyle = '#040507';
        ctx.fillRect(0, 0, W, 34);
        ctx.fillRect(0, H - 34, W, 34);
      } else if (channel === 'lofi') {
        // Rainy midnight window lo-fi vibe
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#0c1426');
        grad.addColorStop(1, '#1e293b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
        // Distant warm bokeh city lights
        for (let i = 0; i < 18; i++) {
          const bx = (i * 53 + 29) % W;
          const by = 155 + (i * 31) % 95;
          const pulse = 0.45 + 0.35 * Math.sin(t * 1.4 + i);
          ctx.fillStyle = i % 3 === 0 ? `rgba(251,191,36,${pulse})` : (i % 3 === 1 ? `rgba(56,189,248,${pulse})` : `rgba(244,114,182,${pulse})`);
          ctx.beginPath();
          ctx.arc(bx, by, 5 + (i % 4) * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        // Falling diagonal raindrops
        ctx.strokeStyle = 'rgba(186,230,253,0.34)';
        ctx.lineWidth = 1.4;
        for (let r = 0; r < 34; r++) {
          const rx = ((r * 37 + t * 24) % (W + 40)) - 20;
          const ry = ((r * 71 + t * 185) % (H + 40)) - 20;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 4, ry + 16);
          ctx.stroke();
        }
        // Window mullions
        ctx.fillStyle = '#090d14';
        ctx.fillRect(W / 2 - 4, 0, 8, H);
        ctx.fillRect(0, H * 0.62, W, 8);
      } else if (channel === 'visualizer') {
        ctx.fillStyle = '#070a12';
        ctx.fillRect(0, 0, W, H);
        const bars = 32;
        for (let i = 0; i < bars; i++) {
          const wave = Math.abs(Math.sin(t * 3.2 + i * 0.38) * Math.cos(t * 1.5 - i * 0.21));
          const bh = 16 + wave * (115 + audioLevel * 110);
          const hue = (195 + i * 5 + t * 16) % 360;
          ctx.fillStyle = `hsl(${hue}, 82%, 62%)`;
          ctx.fillRect(24 + i * 14.5, (H - bh) * 0.5, 9, bh);
        }
      } else if (channel === 'clock') {
        ctx.fillStyle = '#080b12';
        ctx.fillRect(0, 0, W, H);
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        ctx.fillStyle = '#f1f5f9';
        ctx.font = '200 94px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${hh}:${mm}`, W / 2, 168);
        ctx.textAlign = 'left';
      }
      tvTex.needsUpdate = true;
    }

    const tvLightColors = {
      off: '#000000',
      cinema: '#fb923c',
      lofi: '#38bdf8',
      visualizer: '#a78bfa',
      clock: '#cbd5e1'
    };

    const tvItem = registerMovable({
      id: 'tv',
      name: 'TV 32" Pared',
      group: g,
      w: 78,
      d: 8,
      h: 45,
      elevatable: true,
      wallMount: true,
      isCore: true,
      hasLight: true,
      lightEnabled: false,
      lightConfig: {
        color: '#38bdf8',
        intensity: 26,
        distance: 220,
        decay: 1.35,
        offset: [0, 22, 14]
      },
      customImageData: null,
      get tvChannel() { return TV_CHANNELS[tvChannelIdx]; },
      setTvChannel(channelName) {
        const idx = TV_CHANNELS.indexOf(channelName);
        tvChannelIdx = idx >= 0 ? idx : 0;
        const ch = TV_CHANNELS[tvChannelIdx];
        if (ch === 'off') {
          this.lightEnabled = false;
          if (this.customImageData && tvScreenMat.userData._customUserTex) {
            const tex = tvScreenMat.userData._customUserTex;
            tvScreenMat.map = tex;
            tvScreenMat.emissiveMap = tex;
            tvScreenMat.color.set('#ffffff');
            tvScreenMat.emissive.set('#ffffff');
            tvScreenMat.emissiveIntensity = 0.52;
            syncTvVaultProxy(tex);
          } else {
            tvScreenMat.map = null;
            tvScreenMat.emissiveMap = null;
            tvScreenMat.color.set('#0e1118');
            tvScreenMat.emissive.set('#000000');
            tvScreenMat.emissiveIntensity = 0.0;
            tvScreenMat.roughness = 0.06;
            syncTvVaultProxy(null);
          }
          tvScreenMat.needsUpdate = true;
        } else {
          drawTvFrame(ch, performance.now() * 0.001, 0.25);
          tvScreenMat.map = tvTex;
          tvScreenMat.emissiveMap = tvTex;
          tvScreenMat.color.set('#ffffff');
          tvScreenMat.emissive.set('#ffffff');
          tvScreenMat.emissiveIntensity = ch === 'clock' ? 0.42 : 0.78;
          tvScreenMat.roughness = 0.16;
          tvScreenMat.needsUpdate = true;
          this.lightEnabled = true;
          this.lightConfig.color = tvLightColors[ch] || '#38bdf8';
          this.lightConfig.intensity = ch === 'clock' ? 10 : 26;
          syncTvVaultProxy(tvTex);
        }
        return ch;
      },
      cycleTvChannel() {
        const nextIdx = (tvChannelIdx + 1) % TV_CHANNELS.length;
        return this.setTvChannel(TV_CHANNELS[nextIdx]);
      },
      updateTvScreen(t, audioLevel = 0.25) {
        const ch = TV_CHANNELS[tvChannelIdx];
        if (ch === 'off') return false;
        drawTvFrame(ch, t, audioLevel);
        return true;
      },
      setCustomImage(dataUrl, onLoaded) {
        if (dataUrl) {
          this.customImageData = dataUrl;
          tvChannelIdx = 0;
          this.lightEnabled = false;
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
          tvChannelIdx = 0;
          this.lightEnabled = false;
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
          syncTvVaultProxy(null);
          if (prevTex && !prevTex.userData?.shared) prevTex.dispose();
          onLoaded?.();
        }
      }
    });
    return tvItem;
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

    const bagMat = new THREE.MeshPhysicalMaterial({
      color: '#141519',
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.78,
      sheen: 0.45
    });
    const bagMesh = new THREE.Mesh(bagGeo, bagMat);
    bagMesh.position.y = 51;
    bagMesh.rotation.z = 0.14;
    bagMesh.castShadow = true;

    const pocket = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(3.5, 22, 20), pos: [-5.5, 24, 0], rot: [0, 0, 0.14] },
        { geo: new THREE.BoxGeometry(2.4, 14, 7.5), pos: [-1.4, 74, 0], rot: [0, 0, 0.14] },
        // Side padded carry handle
        { geo: new THREE.TorusGeometry(4.2, 0.8, 8, 14, Math.PI), pos: [-2.2, 46, 17.5], rot: [0, Math.PI / 2, 0.14] }
      ]),
      new THREE.MeshStandardMaterial({ color: '#1c1e24', roughness: 0.85 })
    );
    pocket.userData.skipMirror = true;
    pocket.userData.skipReflectorLayer = true;

    const zipHardware = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(0.6, 2.2, 0.9), pos: [-7.4, 34, 8.2] },
        { geo: new THREE.BoxGeometry(0.6, 2.2, 0.9), pos: [-7.4, 34, -8.2] },
        { geo: new THREE.BoxGeometry(0.6, 2.0, 0.9), pos: [-2.8, 80, 2.5] }
      ]),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 })
    );
    zipHardware.userData.skipMirror = true;
    zipHardware.userData.skipReflectorLayer = true;

    g.add(bagMesh, pocket, zipHardware);
    return registerMovable({
      id: 'guitar',
      name: 'Guitarra en funda',
      group: g,
      w: 28,
      d: 42,
      h: 102,
      isCore: true,
      isGuitar: true
    });
  }

  return {
    deskItem: createLDeskItem(),
    chairItem: createChairItem(),
    bedItem: createBedItem(),
    pianoItem: createPianoItem(),
    tvItem: createTVItem(),
    guitarItem: createGuitarItem()
  };
}
