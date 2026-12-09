import * as THREE from 'three';
import { DESK_HEIGHT } from '../room/constants.js';
import { getSharedUnitPlane, mergeStaticGeometries } from '../room/optimizer.js';
import {
  makeBedsheetMap,
  getFabricWeaveNormalMap,
  makeQuiltedDuvetNormalMap,
  makeBlackVelvetPBR,
  makeBlackStripePillowPBR,
  makeSpidermanPillowTexture,
  makeBehringerTopTexture,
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
  // L-desk uses ExtrudeGeometry with UVs in centimeters (~82 x 160 cm) -> 1/65 tiles every 65 cm
  const deskWoodPBR = makeWoodGrainPBR('#eae2cf', 0.06, 1 / 65, 1 / 65);
  const fabricNormal = getFabricWeaveNormalMap();
  const duvetNormal = makeQuiltedDuvetNormalMap();
  const blackVelvetPBR = makeBlackVelvetPBR();
  const velvetNormal = blackVelvetPBR.normalMap;
  const blackStripePBR = makeBlackStripePillowPBR();
  const blackStripePillowTex = blackStripePBR.map;
  const spidermanPillowTex = makeSpidermanPillowTexture();
  const behringerTopTex = makeBehringerTopTexture();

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
  // 1. FLOATING L-DESK (80 cm HEIGHT!) + DETAILED ORGANIZED PC SETUP
  // ---------------------------------------------------------------------------
  function createLDeskItem() {
    const g = new THREE.Group();
    const deskY = DESK_HEIGHT; // Exact 80.0 cm custom-cut desk!

    const melamineMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: deskWoodPBR.map,
      normalMap: deskWoodPBR.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: deskWoodPBR.roughnessMap || null,
      aoMap: deskWoodPBR.aoMap || null,
      aoMapIntensity: 0.35,
      roughness: deskWoodPBR.roughnessMap ? 1.0 : 0.24,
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
    const darkMat = new THREE.MeshStandardMaterial({ color: '#16181e', roughness: 0.36, metalness: 0.30 });
    const mattePlasticMat = new THREE.MeshStandardMaterial({ color: '#20232b', roughness: 0.56, metalness: 0.12 });
    const cableMat = new THREE.MeshStandardMaterial({ color: '#111318', roughness: 0.72, metalness: 0.08 });
    const brushedMetalMat = new THREE.MeshStandardMaterial({ color: '#d1d9e4', roughness: 0.24, metalness: 0.86 });
    const gunmetalMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.32, metalness: 0.78 });

    // --- 1. PC TOWER IN L-CORNER + MOVISTAR MESH ROUTER + WIRELESS EARBUDS CASE ---
    const pcGroup = new THREE.Group();
    pcGroup.position.set(-14.5, topY, -59.5);
    pcGroup.rotation.y = -0.18;

    const pcChassisParts = [
      // Main mid-tower body slightly raised on 4 feet
      { geo: new THREE.BoxGeometry(41, 41.5, 20.5), pos: [0, 22.1, 0] },
      // 4 rubber feet
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 1.5, 12), pos: [-17, 0.75, -7.5] },
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 1.5, 12), pos: [17, 0.75, -7.5] },
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 1.5, 12), pos: [-17, 0.75, 7.5] },
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 1.5, 12), pos: [17, 0.75, 7.5] },
      // Chamfered side-window outer frame rails (matches photo bezel around window)
      { geo: new THREE.BoxGeometry(36.5, 1.8, 0.9), pos: [-1.0, 39.2, 10.35] },
      { geo: new THREE.BoxGeometry(36.5, 1.8, 0.9), pos: [-1.0, 6.4, 10.35] },
      { geo: new THREE.BoxGeometry(1.8, 34.4, 0.9), pos: [-18.4, 22.8, 10.35] },
      { geo: new THREE.BoxGeometry(1.8, 34.4, 0.9), pos: [16.4, 22.8, 10.35] },
      // Front glossy-trimmed intake bezel cheeks
      { geo: new THREE.BoxGeometry(1.4, 41.5, 3.2), pos: [20.9, 22.1, 8.6] },
      { geo: new THREE.BoxGeometry(1.4, 41.5, 3.2), pos: [20.9, 22.1, -8.6] },
      // Top-front I/O bar
      { geo: new THREE.BoxGeometry(4.2, 0.5, 18.2), pos: [17.8, 43.0, 0] }
    ];
    const pcChassis = new THREE.Mesh(mergeStaticGeometries(pcChassisParts), darkMat);
    pcChassis.castShadow = true;
    pcChassis.receiveShadow = true;
    pcGroup.add(pcChassis);

    // Top perforated magnetic mesh dust filter
    const pcTopMesh = new THREE.Mesh(
      new THREE.BoxGeometry(27.5, 0.35, 14.2),
      new THREE.MeshStandardMaterial({ color: '#242833', map: chairMeshTex, roughness: 0.78, metalness: 0.35 })
    );
    pcTopMesh.position.set(-2.5, 43.02, 0);
    pcTopMesh.userData.skipReflectorLayer = true;

    // Front smoked glossy acrylic fascia
    const pcFrontAcrylic = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 40.2, 14.6),
      new THREE.MeshPhysicalMaterial({ color: '#0d0f15', roughness: 0.12, metalness: 0.35, clearcoat: 0.95 })
    );
    pcFrontAcrylic.position.set(21.1, 22.1, 0);
    pcFrontAcrylic.userData.skipReflectorLayer = true;

    // Dark interior cavity + motherboard PCB + PSU shroud + GPU + CPU tower
    const pcRecess = new THREE.Mesh(
      new THREE.BoxGeometry(33.2, 31.2, 1.0),
      new THREE.MeshStandardMaterial({ color: '#090b10', roughness: 0.72 })
    );
    pcRecess.position.set(-1.0, 22.8, 9.85);
    pcRecess.userData.skipReflectorLayer = true;

    const pcInternalParts = new THREE.Mesh(
      mergeStaticGeometries([
        // PSU basement shroud
        { geo: new THREE.BoxGeometry(33.0, 7.2, 1.5), pos: [-1.0, 10.6, 9.9] },
        // Motherboard PCB
        { geo: new THREE.BoxGeometry(21.0, 21.5, 0.5), pos: [-3.5, 25.2, 9.85] },
        // GPU horizontal shroud
        { geo: new THREE.BoxGeometry(21.5, 3.4, 1.8), pos: [-1.5, 18.8, 10.0] },
        // RAM sticks
        { geo: new THREE.BoxGeometry(0.6, 7.2, 0.8), pos: [3.2, 28.4, 10.1] },
        { geo: new THREE.BoxGeometry(0.6, 7.2, 0.8), pos: [4.3, 28.4, 10.1] },
        // Rear exhaust fan frame
        { geo: new THREE.CylinderGeometry(4.4, 4.4, 0.8, 16), pos: [-13.2, 29.8, 10.0], rot: [Math.PI / 2, 0, 0] }
      ]),
      mattePlasticMat
    );
    pcInternalParts.userData.skipReflectorLayer = true;

    // Red front & internal LED glow accents
    const pcGlowMat = new THREE.MeshStandardMaterial({
      color: '#ff3b3b',
      emissive: '#ef4444',
      emissiveIntensity: 1.45
    });
    const pcGlowParts = [
      // Subtle red front intake strips on +X face
      { geo: new THREE.BoxGeometry(0.5, 12.0, 0.65), pos: [21.35, 22.0, 7.5] },
      { geo: new THREE.BoxGeometry(0.5, 12.0, 0.65), pos: [21.35, 22.0, -7.5] },
      // Internal red LED accent (GPU / mobo edge)
      { geo: new THREE.BoxGeometry(16.0, 0.55, 0.55), pos: [-1.5, 20.4, 10.35] },
      { geo: new THREE.SphereGeometry(0.45, 8, 8), pos: [18.5, 43.25, 5.2] }
    ];
    const pcGlowMesh = new THREE.Mesh(mergeStaticGeometries(pcGlowParts), pcGlowMat);
    pcGlowMesh.userData.skipReflectorLayer = true;

    // Subtle cool cyan/blue internal CPU/fan LED glow matching image_2.png!
    const pcBlueGlowMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.35
    });
    const pcBlueGlowMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.TorusGeometry(3.4, 0.42, 8, 22), pos: [-3.5, 28.2, 10.2] },
        { geo: new THREE.BoxGeometry(4.8, 0.5, 0.5), pos: [4.2, 24.8, 10.2] }
      ]),
      pcBlueGlowMat
    );
    pcBlueGlowMesh.userData.skipReflectorLayer = true;

    const pcGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(33.4, 31.4),
      new THREE.MeshPhysicalMaterial({
        color: '#191d26',
        roughness: 0.08,
        metalness: 0.72,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.46
      })
    );
    pcGlass.position.set(-1.0, 22.8, 10.62);
    pcGlass.userData.skipMirror = true;
    pcGlass.userData.skipReflectorLayer = true;

    // White Cylindrical Movistar Wi-Fi Mesh Pod on rear-top of PC Tower (matches image.png & image_2.png!)
    const smartSpeakerGroup = new THREE.Group();
    smartSpeakerGroup.position.set(-12.5, 42.9, -1.2);
    const smartBody = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 5.3, 6.2, 28),
      new THREE.MeshPhysicalMaterial({ color: '#f6f7f9', roughness: 0.26, clearcoat: 0.25 })
    );
    smartBody.position.y = 3.1;
    smartBody.castShadow = true;
    const smartTopGrille = new THREE.Mesh(
      new THREE.CylinderGeometry(4.75, 4.75, 0.35, 26),
      new THREE.MeshStandardMaterial({ color: '#2b303a', map: chairMeshTex, roughness: 0.78 })
    );
    smartTopGrille.position.y = 6.22;
    const smartMidSlot = new THREE.Mesh(
      new THREE.CylinderGeometry(5.32, 5.32, 0.52, 28, 1, true, -0.7, 1.4),
      new THREE.MeshStandardMaterial({ color: '#14171f', roughness: 0.55 })
    );
    smartMidSlot.position.y = 2.4;
    smartMidSlot.rotation.y = Math.PI * 0.5;
    const smartLedMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.65,
      roughness: 0.2
    });
    smartLedMat.userData.dynamicMaterial = true;
    const smartLedDot = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.25), smartLedMat);
    smartLedDot.position.set(1.6, 4.3, 5.18);
    [smartTopGrille, smartMidSlot, smartLedDot].forEach((m) => {
      m.userData.skipMirror = true;
      m.userData.skipReflectorLayer = true;
    });
    smartSpeakerGroup.add(smartBody, smartTopGrille, smartMidSlot, smartLedDot);

    // Glossy White Wireless Earbuds Charging Case resting neatly on front-top of PC Tower!
    const earbudsCaseGroup = new THREE.Group();
    earbudsCaseGroup.position.set(11.8, 42.9, 1.5);
    earbudsCaseGroup.rotation.y = 0.28;
    const earbudsMat = new THREE.MeshPhysicalMaterial({
      color: '#f8fafc',
      roughness: 0.14,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12
    });
    const earbudsShell = new THREE.Mesh(new THREE.SphereGeometry(2.6, 18, 12), earbudsMat);
    earbudsShell.position.y = 1.15;
    earbudsShell.scale.set(1.18, 0.46, 0.86);
    earbudsShell.castShadow = true;
    const earbudsSeam = new THREE.Mesh(
      new THREE.TorusGeometry(2.58, 0.08, 6, 20),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.4 })
    );
    earbudsSeam.rotation.x = Math.PI / 2;
    earbudsSeam.position.y = 1.32;
    earbudsSeam.scale.set(1.16, 0.85, 1);
    earbudsCaseGroup.add(earbudsShell, earbudsSeam);
    earbudsCaseGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    pcGroup.add(
      pcTopMesh,
      pcFrontAcrylic,
      pcRecess,
      pcInternalParts,
      pcGlowMesh,
      pcBlueGlowMesh,
      pcGlass,
      smartSpeakerGroup,
      earbudsCaseGroup
    );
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

    // --- A) SINGLE 24" LG MONITOR ON WALL-MOUNTED ARTICULATING VESA ARM (Default, matches image_2.png!) ---
    const singleMonitorGroup = new THREE.Group();
    const monCenterZ = -6.0;
    const monCenterY = topY + 26.2;
    const wallMountX = -43.0; // Flush against left bedroom wall (X = 0 when desk is at X = 43.5)
    const wallVesaParts = [
      // Vertical steel wall-mount plate bolted to the left wall (visible just above top-left of monitor!)
      { geo: new THREE.BoxGeometry(1.1, 17.5, 6.2), pos: [wallMountX, monCenterY + 11.5, monCenterZ - 1.5] },
      // Wall knuckle bracket & hinged articulating swing arm extending to rear of monitor
      { geo: new THREE.BoxGeometry(3.2, 6.8, 3.6), pos: [wallMountX + 1.8, monCenterY + 11.2, monCenterZ - 1.5] },
      makeRodPart([wallMountX + 2.8, monCenterY + 11.2, monCenterZ - 1.5], [-36.5, monCenterY + 7.5, monCenterZ - 6.8], 1.15, 1.15, 10),
      { geo: new THREE.CylinderGeometry(1.45, 1.45, 4.4, 12), pos: [-36.5, monCenterY + 7.5, monCenterZ - 6.8] },
      makeRodPart([-36.5, monCenterY + 7.5, monCenterZ - 6.8], [-32.2, monCenterY + 1.5, monCenterZ], 1.1, 1.1, 10),
      // Rear VESA plate attached to monitor back
      { geo: new THREE.BoxGeometry(1.4, 9.8, 9.8), pos: [-32.1, monCenterY, monCenterZ] }
    ];
    const monArmMesh = new THREE.Mesh(mergeStaticGeometries(wallVesaParts), darkMat);
    monArmMesh.castShadow = true;

    // 4 silver wall anchor bolts on wall plate
    const wallBoltsMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.5, 8), pos: [wallMountX + 0.65, monCenterY + 18.2, monCenterZ - 3.2], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.5, 8), pos: [wallMountX + 0.65, monCenterY + 18.2, monCenterZ + 0.2], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.5, 8), pos: [wallMountX + 0.65, monCenterY + 5.0, monCenterZ - 3.2], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.32, 0.32, 0.5, 8), pos: [wallMountX + 0.65, monCenterY + 5.0, monCenterZ + 0.2], rot: [0, 0, Math.PI / 2] }
      ]),
      brushedMetalMat
    );
    wallBoltsMesh.userData.skipMirror = true;
    wallBoltsMesh.userData.skipReflectorLayer = true;

    const monScreen = new THREE.Mesh(new THREE.BoxGeometry(1.7, 31.6, 54.0), darkMat);
    monScreen.position.set(-30.8, monCenterY, monCenterZ);
    monScreen.rotation.y = 0.03;
    monScreen.castShadow = true;

    // Subtle LG bottom chin emblem
    const lgBadge = new THREE.Mesh(
      new THREE.CircleGeometry(0.52, 12),
      brushedMetalMat
    );
    lgBadge.rotation.y = Math.PI / 2;
    lgBadge.position.set(0.88, -14.8, 0);
    lgBadge.userData.skipMirror = true;
    lgBadge.userData.skipReflectorLayer = true;
    monScreen.add(lgBadge);

    const monDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(52.2, 29.2),
      monDisplayMat
    );
    monDisplay.rotation.y = Math.PI / 2;
    monDisplay.position.set(0.90, 0.55, 0);
    monScreen.add(monDisplay);
    singleMonitorGroup.add(monArmMesh, wallBoltsMesh, monScreen);

    // --- B) DUAL 24" MONITORS ON CONNECTED DUAL VESA ARM ---
    const dualMonitorGroup = new THREE.Group();
    dualMonitorGroup.visible = false;
    const dualArmY = topY + 30.2;
    const dualVesaParts = [
      { geo: new THREE.BoxGeometry(6.8, 1.4, 8.2), pos: [-37.5, topY + 0.7, 4] },
      { geo: new THREE.CylinderGeometry(1.6, 1.8, 34, 16), pos: [-37.5, topY + 17.5, 4] },
      { geo: new THREE.CylinderGeometry(2.4, 2.4, 5.2, 14), pos: [-37.5, dualArmY, 4] },
      makeRodPart([-37.5, dualArmY, 4], [-34.5, dualArmY, -11], 1.15, 1.15, 10),
      { geo: new THREE.SphereGeometry(1.5, 10, 8), pos: [-34.5, dualArmY, -11] },
      makeRodPart([-34.5, dualArmY, -11], [-29.5, dualArmY, -22], 1.05, 1.05, 10),
      { geo: new THREE.BoxGeometry(1.4, 9.2, 9.2), pos: [-29.6, dualArmY, -22], rot: [0, -0.16, 0] },
      makeRodPart([-37.5, dualArmY, 4], [-34.5, dualArmY, 19], 1.15, 1.15, 10),
      { geo: new THREE.SphereGeometry(1.5, 10, 8), pos: [-34.5, dualArmY, 19] },
      makeRodPart([-34.5, dualArmY, 19], [-29.5, dualArmY, 30.5], 1.05, 1.05, 10),
      { geo: new THREE.BoxGeometry(1.4, 9.2, 9.2), pos: [-29.6, dualArmY, 30.5], rot: [0, 0.16, 0] }
    ];
    const dualArmMesh = new THREE.Mesh(mergeStaticGeometries(dualVesaParts), darkMat);
    dualArmMesh.castShadow = true;

    const dualLeftMon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 31.5, 52.0), darkMat);
    dualLeftMon.position.set(-28.2, topY + 30.5, -22);
    dualLeftMon.rotation.y = -0.16;
    dualLeftMon.castShadow = true;
    const dualLeftDisplay = new THREE.Mesh(new THREE.PlaneGeometry(50.0, 29.2), monDisplayMat);
    dualLeftDisplay.rotation.y = Math.PI / 2;
    dualLeftDisplay.position.set(0.95, 0.35, 0);
    dualLeftMon.add(dualLeftDisplay);

    const dualRightMon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 31.5, 52.0), darkMat);
    dualRightMon.position.set(-28.2, topY + 30.5, 30.5);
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
      { geo: new THREE.BoxGeometry(7.0, 1.5, 8.5), pos: [-37.5, topY + 0.75, -2] },
      { geo: new THREE.CylinderGeometry(1.7, 1.9, 34, 16), pos: [-37.5, topY + 17.5, -2] },
      { geo: new THREE.CylinderGeometry(2.5, 2.5, 5.2, 14), pos: [-37.5, ultraArmY, -2] },
      makeRodPart([-37.5, ultraArmY, -2], [-30.0, ultraArmY, -2], 1.35, 1.35, 12),
      { geo: new THREE.BoxGeometry(1.6, 10.5, 11.5), pos: [-30.2, ultraArmY, -2] }
    ];
    const ultraArmMesh = new THREE.Mesh(mergeStaticGeometries(ultraVesaParts), darkMat);
    ultraArmMesh.castShadow = true;

    const ultraMon = new THREE.Mesh(new THREE.BoxGeometry(1.9, 34.0, 80.0), darkMat);
    ultraMon.position.set(-28.8, topY + 31.0, -2);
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

    // --- F) BEHRINGER U-PHORIA UM2/UMC22 AUDIO INTERFACE (Default ON, matches image_2.png & image_4.png!) ---
    const audioInterfaceGroup = new THREE.Group();
    audioInterfaceGroup.position.set(-16.0, topY, 43.0);
    audioInterfaceGroup.rotation.y = -0.10;
    audioInterfaceGroup.visible = true;

    const behringerBodyMat = new THREE.MeshPhysicalMaterial({
      color: '#171a21',
      roughness: 0.34,
      metalness: 0.42,
      clearcoat: 0.18
    });
    const interfaceBody = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(12.2, 4.3, 15.2), pos: [0, 2.35, 0] },
        { geo: new THREE.CylinderGeometry(0.65, 0.75, 0.35, 10), pos: [-4.8, 0.18, -6.2] },
        { geo: new THREE.CylinderGeometry(0.65, 0.75, 0.35, 10), pos: [4.8, 0.18, -6.2] },
        { geo: new THREE.CylinderGeometry(0.65, 0.75, 0.35, 10), pos: [-4.8, 0.18, 6.2] },
        { geo: new THREE.CylinderGeometry(0.65, 0.75, 0.35, 10), pos: [4.8, 0.18, 6.2] }
      ]),
      behringerBodyMat
    );
    interfaceBody.castShadow = true;
    interfaceBody.receiveShadow = true;

    // Top printed graphic plate ("behringer U-PHORIA UM2", scales, SIG/CLIP LEDs)
    const interfaceTopPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(14.6, 11.6),
      new THREE.MeshStandardMaterial({ map: behringerTopTex, roughness: 0.36, metalness: 0.22 })
    );
    interfaceTopPlate.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    interfaceTopPlate.position.set(0, 4.53, 0);
    interfaceTopPlate.userData.skipReflectorLayer = true;

    // Brushed aluminum/silver front face (+X facing user)
    const interfaceFrontSilver = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 3.9, 14.6),
      brushedMetalMat
    );
    interfaceFrontSilver.position.set(6.14, 2.35, 0);
    interfaceFrontSilver.userData.skipReflectorLayer = true;

    // 3 sculpted chrome rotary knobs on top + front XLR combo jack + 1/4" jack + plugged metallic connectors
    const interfaceHardware = new THREE.Mesh(
      mergeStaticGeometries([
        // 3 silver top rotary knobs (MIC/LINE 1, INST 2, OUTPUT)
        { geo: new THREE.CylinderGeometry(1.12, 1.24, 1.55, 18), pos: [1.1, 5.28, -3.7] },
        { geo: new THREE.CylinderGeometry(1.12, 1.24, 1.55, 18), pos: [1.1, 5.28, 0.0] },
        { geo: new THREE.CylinderGeometry(1.12, 1.24, 1.55, 18), pos: [1.1, 5.28, 3.7] },
        // Front XLR/TRS combo jack bezel + metallic plugged XLR barrel
        { geo: new THREE.CylinderGeometry(1.22, 1.22, 0.55, 16), pos: [6.4, 2.25, -4.0], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.92, 0.92, 4.4, 14), pos: [8.5, 2.25, -4.0], rot: [0, 0, Math.PI / 2] },
        // Front 1/4" INST & PHONES jacks + plugged headphone TRS barrel
        { geo: new THREE.CylinderGeometry(0.68, 0.68, 0.5, 12), pos: [6.4, 2.25, 0.2], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.68, 0.68, 0.5, 12), pos: [6.4, 2.25, 4.2], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.46, 0.46, 2.2, 12), pos: [7.5, 2.25, 4.2], rot: [0, 0, Math.PI / 2] }
      ]),
      brushedMetalMat
    );
    interfaceHardware.userData.skipReflectorLayer = true;

    // Black XLR strain relief boot & knob top indicator caps
    const interfaceDarkParts = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(0.85, 0.52, 2.4, 12), pos: [11.6, 2.25, -4.0], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.36, 0.28, 1.4, 10), pos: [9.0, 2.25, 4.2], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.BoxGeometry(0.75, 0.14, 0.18), pos: [1.35, 6.08, -3.7] },
        { geo: new THREE.BoxGeometry(0.75, 0.14, 0.18), pos: [1.35, 6.08, 0.0] },
        { geo: new THREE.BoxGeometry(0.75, 0.14, 0.18), pos: [1.35, 6.08, 3.7] }
      ]),
      darkMat
    );
    interfaceDarkParts.userData.skipReflectorLayer = true;

    // Live green SIG & amber +48V indicator LEDs
    const interfaceLedMat = new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: '#22c55e',
      emissiveIntensity: 1.55
    });
    interfaceLedMat.userData.dynamicMaterial = true;
    const interfaceLedMesh = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.SphereGeometry(0.24, 8, 8), pos: [-1.1, 4.62, -4.2] },
        { geo: new THREE.SphereGeometry(0.24, 8, 8), pos: [-1.1, 4.62, 0.0] }
      ]),
      interfaceLedMat
    );
    interfaceLedMesh.userData.skipReflectorLayer = true;
    interfaceLedMesh.userData.skipMirror = true;

    audioInterfaceGroup.add(
      interfaceBody,
      interfaceTopPlate,
      interfaceFrontSilver,
      interfaceHardware,
      interfaceDarkParts,
      interfaceLedMesh
    );

    // Unified single constant PointLight covering PC + Monitor subtle glow (0 shader recompiles)
    const deskGlowLight = new THREE.PointLight('#ef4444', 36, 130, 1.15);
    deskGlowLight.position.set(-14, deskY + 27, -26);
    deskGlowLight.visible = true;
    deskGlowLight.userData.nominalIntensity = 36;
    g.add(
      singleMonitorGroup,
      dualMonitorGroup,
      ultrawideMonitorGroup,
      lightBarGroup,
      midi25Group,
      audioInterfaceGroup,
      deskGlowLight
    );

    // --- 2. COMPACT ANGLED BLACK DESKTOP SPEAKERS (Trust-style flanking monitor, matches image_2.png!) ---
    const speakerBoxParts = [];
    const speakerConeParts = [];
    const speakerRingParts = [];
    const speakerLedParts = [];
    [-25.5, 13.5].forEach((sz) => {
      const yaw = sz < -6 ? -0.14 : 0.14;
      const sx = -29.2;
      speakerBoxParts.push(
        // Angled matte-black main enclosure tilted slightly upward toward listener
        { geo: new THREE.BoxGeometry(8.6, 12.2, 8.2), pos: [sx, topY + 6.3, sz], rot: [0, yaw, 0.11] },
        // Small rubber foot base
        { geo: new THREE.BoxGeometry(7.6, 0.6, 7.2), pos: [sx + 0.3, topY + 0.3, sz], rot: [0, yaw, 0] }
      );
      const fx = sx + Math.cos(yaw) * 4.5;
      const fz = sz - Math.sin(yaw) * 4.5;
      speakerConeParts.push(
        // Main circular woofer cone & center dome
        { geo: new THREE.CylinderGeometry(2.75, 2.15, 0.55, 20), pos: [fx - 0.1, topY + 7.2, fz], rot: [0, yaw, Math.PI / 2 + 0.11] },
        { geo: new THREE.SphereGeometry(0.95, 12, 10), pos: [fx + 0.05, topY + 7.2, fz], scale: [0.45, 1, 1] }
      );
      speakerRingParts.push({
        geo: new THREE.TorusGeometry(2.85, 0.20, 8, 22),
        pos: [fx + 0.02, topY + 7.2, fz],
        rot: [0, Math.PI / 2 + yaw, 0]
      });
      // Subtle silver lower logo accent
      speakerLedParts.push({
        geo: new THREE.BoxGeometry(0.18, 0.55, 1.8),
        pos: [fx + 0.55, topY + 2.1, fz],
        rot: [0, yaw, 0.11]
      });
    });
    const speakersMesh = new THREE.Mesh(mergeStaticGeometries(speakerBoxParts), darkMat);
    speakersMesh.castShadow = true;
    speakersMesh.receiveShadow = true;
    const speakerConesMesh = new THREE.Mesh(
      mergeStaticGeometries(speakerConeParts),
      new THREE.MeshStandardMaterial({ color: '#0c0e13', roughness: 0.72 })
    );
    speakerConesMesh.userData.skipReflectorLayer = true;
    const speakerRingsMesh = new THREE.Mesh(mergeStaticGeometries(speakerRingParts), gunmetalMat);
    speakerRingsMesh.userData.skipReflectorLayer = true;
    const speakerLedMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      emissive: '#94a3b8',
      emissiveIntensity: 0.25
    });
    speakerLedMat.userData.dynamicMaterial = true;
    const speakerLedsMesh = new THREE.Mesh(mergeStaticGeometries(speakerLedParts), speakerLedMat);
    speakerLedsMesh.userData.skipReflectorLayer = true;
    speakerLedsMesh.userData.skipMirror = true;

    // --- 3. RGB-EDGED EXTENDED BLACK MOUSEPAD (matches image_2.png glowing pink-white border!) ---
    const padW = 33.0, padD = 72.0;
    const padCx = -9.5, padCz = -6.0;
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(padW, 0.32, padD),
      new THREE.MeshStandardMaterial({ color: '#14161c', roughness: 0.93 })
    );
    pad.position.set(padCx, topY + 0.16, padCz);
    pad.receiveShadow = true;

    // Continuous subtle glowing RGB fiber-optic perimeter piping around mousepad
    const padRgbMat = new THREE.MeshStandardMaterial({
      color: '#f5d0fe',
      emissive: '#e879f9',
      emissiveIntensity: 0.92,
      roughness: 0.25
    });
    padRgbMat.userData.dynamicMaterial = true;
    const padRgbPiping = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.BoxGeometry(padW + 0.45, 0.26, 0.32), pos: [padCx, topY + 0.22, padCz - padD * 0.5] },
        { geo: new THREE.BoxGeometry(padW + 0.45, 0.26, 0.32), pos: [padCx, topY + 0.22, padCz + padD * 0.5] },
        { geo: new THREE.BoxGeometry(0.32, 0.26, padD + 0.45), pos: [padCx - padW * 0.5, topY + 0.22, padCz] },
        { geo: new THREE.BoxGeometry(0.32, 0.26, padD + 0.45), pos: [padCx + padW * 0.5, topY + 0.22, padCz] }
      ]),
      padRgbMat
    );
    padRgbPiping.userData.skipMirror = true;
    padRgbPiping.userData.skipReflectorLayer = true;

    // Tiny USB RGB controller module on top-left corner of mousepad
    const padCtrlBox = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 2.2), darkMat);
    padCtrlBox.position.set(padCx - padW * 0.5 + 1.4, topY + 0.52, padCz + padD * 0.5 - 1.2);
    padCtrlBox.userData.skipMirror = true;
    padCtrlBox.userData.skipReflectorLayer = true;

    // --- 4. DETAILED GAMING KEYBOARD (Genius Scorpion style w/ contoured wrist rest & green side accents) ---
    const keyboardGroup = new THREE.Group();
    keyboardGroup.position.set(-9.0, topY + 0.92, -1.5);
    keyboardGroup.rotation.z = -0.045;

    // Sculpted angular gaming keyboard frame + integrated sloped palm rest
    const kbShape = new THREE.Shape();
    kbShape.moveTo(-7.2, -21.8);
    kbShape.lineTo(5.8, -21.8);
    kbShape.lineTo(8.8, -17.5);
    kbShape.lineTo(8.8, 17.5);
    kbShape.lineTo(5.8, 21.8);
    kbShape.lineTo(-7.2, 21.8);
    kbShape.lineTo(-8.0, 19.6);
    kbShape.lineTo(-8.0, -19.6);
    kbShape.closePath();
    const kbBodyGeo = new THREE.ExtrudeGeometry(kbShape, {
      depth: 1.35,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.35,
      bevelThickness: 0.35
    });
    kbBodyGeo.rotateX(Math.PI / 2);
    const keyboardBase = new THREE.Mesh(kbBodyGeo, darkMat);
    keyboardBase.position.y = 0.72;
    keyboardBase.castShadow = true;
    keyboardBase.receiveShadow = true;

    // Sculpted keycap clusters (F-row, main 5 rows, nav cluster, arrow keys, numpad)
    const kbKeyParts = [];
    // Function row
    kbKeyParts.push(
      { geo: new THREE.BoxGeometry(1.15, 0.78, 1.4), pos: [-6.1, 1.05, 19.3] },
      { geo: new THREE.BoxGeometry(1.15, 0.78, 6.2), pos: [-6.1, 1.05, 14.0] },
      { geo: new THREE.BoxGeometry(1.15, 0.78, 6.2), pos: [-6.1, 1.05, 6.6] },
      { geo: new THREE.BoxGeometry(1.15, 0.78, 6.2), pos: [-6.1, 1.05, -0.8] }
    );
    // 5 main alphanumeric rows
    for (let row = 0; row < 5; row++) {
      const rx = -4.1 + row * 1.95;
      const rw = row === 4 ? 1.55 : 1.42;
      kbKeyParts.push({ geo: new THREE.BoxGeometry(rw, 0.85, 24.4), pos: [rx, 1.08, 7.8] });
    }
    // Nav cluster (6 keys) + inverted-T arrow keys
    kbKeyParts.push(
      { geo: new THREE.BoxGeometry(3.2, 0.82, 4.8), pos: [-3.1, 1.05, -7.8] },
      { geo: new THREE.BoxGeometry(1.42, 0.82, 1.45), pos: [1.75, 1.05, -7.8] },
      { geo: new THREE.BoxGeometry(1.42, 0.82, 4.8), pos: [3.7, 1.05, -7.8] }
    );
    // Numpad block (right side -> -Z)
    for (let r = 0; r < 5; r++) {
      kbKeyParts.push({ geo: new THREE.BoxGeometry(1.42, 0.85, 6.4), pos: [-4.1 + r * 1.95, 1.08, -14.8] });
    }
    const keyboardKeys = new THREE.Mesh(
      mergeStaticGeometries(kbKeyParts),
      new THREE.MeshStandardMaterial({ color: '#242832', roughness: 0.46 })
    );
    keyboardKeys.userData.skipReflectorLayer = true;

    // Subtle emerald-green backlit keybed & side gaming vent LEDs (matches image_2.png!)
    const kbRedAccentMat = new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: '#16a34a',
      emissiveIntensity: 0.85,
      roughness: 0.30
    });
    kbRedAccentMat.userData.dynamicMaterial = true;
    const kbRedAccents = new THREE.Mesh(
      mergeStaticGeometries([
        // Left & right glowing green side accent vents
        { geo: new THREE.BoxGeometry(3.6, 0.38, 0.55), pos: [4.2, 0.82, 21.75] },
        { geo: new THREE.BoxGeometry(3.6, 0.38, 0.55), pos: [4.2, 0.82, -21.75] },
        // Soft backlit underglow plate beneath keycaps
        { geo: new THREE.BoxGeometry(11.4, 0.14, 38.6), pos: [-1.0, 0.74, 0.8] }
      ]),
      kbRedAccentMat
    );
    kbRedAccents.userData.skipReflectorLayer = true;
    kbRedAccents.userData.skipMirror = true;
    keyboardGroup.add(keyboardBase, keyboardKeys, kbRedAccents);

    // --- 5. DETAILED RGB GAMING MOUSE (curved rainbow heel light bar, matches image_2.png!) ---
    const mouseGroup = new THREE.Group();
    mouseGroup.position.set(-10.5, topY + 0.34, -30.5);
    const mouseBody = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.SphereGeometry(3.15, 20, 14), pos: [0, 1.2, 0], scale: [1.82, 0.58, 0.96] },
        // Side thumb buttons
        { geo: new THREE.BoxGeometry(1.5, 0.55, 0.35), pos: [-1.2, 1.55, 2.85] },
        { geo: new THREE.BoxGeometry(1.5, 0.55, 0.35), pos: [0.6, 1.55, 2.85] }
      ]),
      mattePlasticMat
    );
    mouseBody.castShadow = true;

    const mouseRgbMat = new THREE.MeshStandardMaterial({
      color: '#fb923c',
      emissive: '#f97316',
      emissiveIntensity: 1.35,
      roughness: 0.25
    });
    mouseRgbMat.userData.dynamicMaterial = true;
    const mouseRgbStrip = new THREE.Mesh(
      mergeStaticGeometries([
        // Curved glowing RGB rear heel arc
        { geo: new THREE.TorusGeometry(2.55, 0.16, 8, 20, Math.PI * 0.92), pos: [2.75, 1.05, 0], rot: [Math.PI / 2, 0, -Math.PI * 0.46] },
        // Illuminated scroll wheel
        { geo: new THREE.CylinderGeometry(0.48, 0.48, 0.95, 12), pos: [-2.8, 2.32, 0], rot: [Math.PI / 2, 0, 0] }
      ]),
      mouseRgbMat
    );
    mouseGroup.add(mouseBody, mouseRgbStrip);
    mouseGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // --- 6. ORGANIZED UNDER-DESK SURGE POWER STRIP (Clean desktop, still interactable!) ---
    const powerStripGroup = new THREE.Group();
    powerStripGroup.position.set(-37.2, topY - 4.0, 26.0);
    const powerStripBody = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.4, 21.0),
      darkMat
    );
    const stripSwitchMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#dc2626',
      emissiveIntensity: 1.2,
      roughness: 0.3
    });
    stripSwitchMat.userData.dynamicMaterial = true;
    const stripSwitch = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 2.2), stripSwitchMat);
    stripSwitch.position.set(2.45, 0, 7.8);
    stripSwitch.rotation.x = 0.14;
    powerStripGroup.add(powerStripBody, stripSwitch);
    powerStripGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // --- 7. TWIN-ROD SCISSOR BOOM MIC ARM + GOLD-GRILLE BM-800 CONDENSER MIC (matches image_2.png & image_4.png!) ---
    const pClamp  = [-39.6, topY + 2.2, 74.0];
    const pElbow  = [-37.6, topY + 12.2, 48.0];
    const pWrist  = [-36.6, topY + 23.0, 24.5];

    const micBoomGroup = new THREE.Group();
    const micArmParts = [
      // Heavy C-clamp on far-left rear corner of desk
      { geo: new THREE.BoxGeometry(3.8, 5.2, 4.4), pos: [-39.8, topY + 0.2, 74.2] },
      { geo: new THREE.CylinderGeometry(1.0, 1.0, 3.0, 10), pos: [-39.6, topY + 2.6, 74.0] },
      // Lower scissor arm: twin parallel steel tubes
      makeRodPart([pClamp[0], pClamp[1] + 0.9, pClamp[2]], [pElbow[0], pElbow[1] + 0.9, pElbow[2]], 0.42, 0.42, 8),
      makeRodPart([pClamp[0], pClamp[1] - 0.9, pClamp[2]], [pElbow[0], pElbow[1] - 0.9, pElbow[2]], 0.42, 0.42, 8),
      // Elbow knuckle joint + tightening knob
      { geo: new THREE.BoxGeometry(1.6, 2.8, 2.6), pos: pElbow },
      { geo: new THREE.CylinderGeometry(0.9, 0.9, 2.4, 10), pos: [pElbow[0] + 1.2, pElbow[1], pElbow[2]], rot: [0, 0, Math.PI / 2] },
      // Upper scissor arm: twin parallel steel tubes reaching beside left monitor edge
      makeRodPart([pElbow[0], pElbow[1] + 0.85, pElbow[2]], [pWrist[0], pWrist[1] + 0.85, pWrist[2]], 0.40, 0.40, 8),
      makeRodPart([pElbow[0], pElbow[1] - 0.85, pElbow[2]], [pWrist[0], pWrist[1] - 0.85, pWrist[2]], 0.40, 0.40, 8),
      // Wrist swivel joint & mic clip collar
      { geo: new THREE.SphereGeometry(1.15, 10, 8), pos: pWrist },
      { geo: new THREE.CylinderGeometry(1.9, 1.9, 2.8, 14), pos: [pWrist[0], pWrist[1] + 3.2, pWrist[2] - 0.8] }
    ];
    const micArmMesh = new THREE.Mesh(mergeStaticGeometries(micArmParts), darkMat);
    micArmMesh.castShadow = true;

    // Visible chrome tension springs along lower scissor arm (signature detail from image_2.png!)
    const micSpringsMesh = new THREE.Mesh(
      mergeStaticGeometries([
        makeRodPart([pClamp[0] + 0.6, pClamp[1] + 1.3, pClamp[2] - 2.0], [pElbow[0] + 0.6, pElbow[1] + 1.1, pElbow[2] + 3.5], 0.34, 0.34, 8),
        makeRodPart([pClamp[0] - 0.6, pClamp[1] + 1.3, pClamp[2] - 2.0], [pElbow[0] - 0.6, pElbow[1] + 1.1, pElbow[2] + 3.5], 0.34, 0.34, 8)
      ]),
      brushedMetalMat
    );

    // Upright BM-800 Condenser Microphone (matte-black tapered body + champagne-gold mesh capsule grille!)
    const micCapsulePivot = new THREE.Group();
    micCapsulePivot.position.set(pWrist[0], pWrist[1] + 3.2, pWrist[2] - 0.8);
    const micCapsuleBody = new THREE.Mesh(
      mergeStaticGeometries([
        // Tapered matte-black metal mic body
        { geo: new THREE.CylinderGeometry(2.05, 1.55, 10.5, 16), pos: [0, 3.0, 0] },
        // Bottom XLR connector stem
        { geo: new THREE.CylinderGeometry(0.9, 0.9, 2.4, 12), pos: [0, -3.2, 0] }
      ]),
      darkMat
    );
    micCapsuleBody.castShadow = true;

    // Iconic champagne-gold wire mesh dome grille (clearly visible beside monitor in image_2.png & image_4.png!)
    const micGoldMat = new THREE.MeshPhysicalMaterial({
      color: '#d4b468',
      roughness: 0.34,
      metalness: 0.84,
      clearcoat: 0.25
    });
    const micGoldGrille = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(2.12, 2.08, 4.6, 18), pos: [0, 10.5, 0] },
        { geo: new THREE.SphereGeometry(2.12, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), pos: [0, 12.8, 0] },
        // Gold center trim ring
        { geo: new THREE.TorusGeometry(2.16, 0.18, 8, 20), pos: [0, 8.3, 0], rot: [Math.PI / 2, 0, 0] }
      ]),
      micGoldMat
    );
    micGoldGrille.castShadow = true;

    const micLedMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 1.35,
      roughness: 0.25
    });
    micLedMat.userData.dynamicMaterial = true;
    const micLedRing = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), micLedMat);
    micLedRing.position.set(1.95, 5.2, 0);

    micCapsulePivot.add(micCapsuleBody, micGoldGrille, micLedRing);
    micBoomGroup.add(micArmMesh, micSpringsMesh, micCapsulePivot);
    micBoomGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // --- 8. STUDIO MONITOR HEADPHONES RESTING NEATLY ON LEFT DESK (Audio-Technica style, matches image_2.png!) ---
    const hpStandGroup = new THREE.Group();
    const headphonesPivot = new THREE.Group();
    headphonesPivot.position.set(-9.2, topY, 62.5);
    headphonesPivot.rotation.y = 0.22;

    const hpMatteMat = new THREE.MeshStandardMaterial({ color: '#181a20', roughness: 0.42, metalness: 0.22 });
    const hpPadMat = new THREE.MeshPhysicalMaterial({ color: '#12141a', roughness: 0.62, sheen: 0.42 });

    // Lying naturally flat on the desk surface (headband arch lying horizontal, cups angled neatly inward)
    const hpBandAndCups = new THREE.Mesh(
      mergeStaticGeometries([
        // Padded curved headband arch lying horizontally
        { geo: new THREE.TorusGeometry(8.2, 1.15, 12, 28, Math.PI * 1.18), pos: [-1.2, 1.35, 0], rot: [Math.PI / 2, 0, -Math.PI * 0.59] },
        // Twin swivel yokes / hinges
        { geo: new THREE.BoxGeometry(3.2, 1.2, 1.6), pos: [-1.0, 2.2, -8.2], rot: [0, 0.35, 0] },
        { geo: new THREE.BoxGeometry(3.2, 1.2, 1.6), pos: [-1.0, 2.2, 8.2], rot: [0, -0.35, 0] },
        // Left & right sculpted oval studio earcups
        { geo: new THREE.CylinderGeometry(4.3, 4.0, 2.6, 22), pos: [2.2, 3.9, -4.6], rot: [0.35, 0, Math.PI / 2], scale: [1.18, 1, 0.88] },
        { geo: new THREE.CylinderGeometry(4.3, 4.0, 2.6, 22), pos: [2.2, 3.9, 4.6], rot: [-0.35, 0, Math.PI / 2], scale: [1.18, 1, 0.88] }
      ]),
      hpMatteMat
    );
    hpBandAndCups.castShadow = true;
    hpBandAndCups.receiveShadow = true;

    const hpEarPads = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.TorusGeometry(3.2, 1.35, 12, 22), pos: [2.2, 3.9, -2.9], rot: [0, 0.12, 0], scale: [0.92, 1.16, 1] },
        { geo: new THREE.TorusGeometry(3.2, 1.35, 12, 22), pos: [2.2, 3.9, 2.9], rot: [0, -0.12, 0], scale: [0.92, 1.16, 1] }
      ]),
      hpPadMat
    );
    hpEarPads.castShadow = true;

    const hpSilverRings = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.TorusGeometry(3.1, 0.16, 8, 22), pos: [2.2, 3.9, -6.05], scale: [0.92, 1.15, 1] },
        { geo: new THREE.TorusGeometry(3.1, 0.16, 8, 22), pos: [2.2, 3.9, 6.05], scale: [0.92, 1.15, 1] }
      ]),
      brushedMetalMat
    );
    headphonesPivot.add(hpBandAndCups, hpEarPads, hpSilverRings);
    hpStandGroup.add(headphonesPivot);
    hpStandGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // --- 9. DUAL PLAYSTATION GAMEPADS + SMALL BLACK/YELLOW CUBE ON RIGHT WING (matches image_2.png!) ---
    const gamepadGroup = new THREE.Group();
    gamepadGroup.position.set(24.5, topY, -56.5);

    function buildDualShockParts(ox, oy, oz, yaw) {
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const tx = (lx, lz) => [ox + lx * cos + lz * sin, oz - lx * sin + lz * cos];
      const parts = [];
      const addP = (geo, lx, ly, lz, rx = 0, ry = 0, rz = 0, sc = [1, 1, 1]) => {
        const [wx, wz] = tx(lx, lz);
        parts.push({ geo, pos: [wx, oy + ly, wz], rot: [rx, ry + yaw, rz], scale: sc });
      };
      // Center bridge & dual sculpted hand grips
      addP(new THREE.BoxGeometry(5.8, 2.1, 10.2), 0, 1.25, 0);
      addP(new THREE.CylinderGeometry(1.45, 1.15, 7.6, 12), 2.4, 1.15, -4.4, 0, 0.34, Math.PI / 2);
      addP(new THREE.CylinderGeometry(1.45, 1.15, 7.6, 12), 2.4, 1.15, 4.4, 0, -0.34, Math.PI / 2);
      // Left & right circular button pads
      addP(new THREE.CylinderGeometry(2.35, 2.45, 2.2, 16), -0.3, 1.25, -4.2);
      addP(new THREE.CylinderGeometry(2.35, 2.45, 2.2, 16), -0.3, 1.25, 4.2);
      // Dual symmetrical PlayStation analog thumbsticks
      addP(new THREE.CylinderGeometry(0.78, 0.52, 1.1, 12), 1.4, 2.45, -1.85);
      addP(new THREE.CylinderGeometry(0.78, 0.52, 1.1, 12), 1.4, 2.45, 1.85);
      // Segmented D-pad cross
      addP(new THREE.BoxGeometry(1.9, 0.45, 0.55), -0.4, 2.42, -4.2);
      addP(new THREE.BoxGeometry(0.55, 0.45, 1.9), -0.4, 2.42, -4.2);
      // 4 PlayStation face buttons
      addP(new THREE.CylinderGeometry(0.38, 0.38, 0.45, 10), -1.35, 2.45, 4.2);
      addP(new THREE.CylinderGeometry(0.38, 0.38, 0.45, 10), 0.55, 2.45, 4.2);
      addP(new THREE.CylinderGeometry(0.38, 0.38, 0.45, 10), -0.4, 2.45, 3.25);
      addP(new THREE.CylinderGeometry(0.38, 0.38, 0.45, 10), -0.4, 2.45, 5.15);
      return parts;
    }

    const gpBody = new THREE.Mesh(
      mergeStaticGeometries([
        ...buildDualShockParts(0.5, 0, -5.8, -0.18),
        ...buildDualShockParts(3.5, 0, 5.4, 0.14)
      ]),
      darkMat
    );
    gpBody.castShadow = true;

    const gpLedMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 0.35
    });
    gpLedMat.userData.dynamicMaterial = true;
    const gpLed = new THREE.Mesh(
      mergeStaticGeometries([
        { geo: new THREE.CylinderGeometry(0.36, 0.36, 0.25, 10), pos: [0.3, 2.38, -5.8] },
        { geo: new THREE.CylinderGeometry(0.36, 0.36, 0.25, 10), pos: [3.3, 2.38, 5.4] }
      ]),
      gpLedMat
    );

    // Small matte-black cube with yellow accent stripe sitting neatly beside controllers (matches image_2.png!)
    const miniCubeBody = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 4.4, 4.6),
      mattePlasticMat
    );
    miniCubeBody.position.set(-9.0, 2.2, 5.8);
    miniCubeBody.rotation.y = 0.14;
    miniCubeBody.castShadow = true;
    const miniCubeYellow = new THREE.Mesh(
      new THREE.BoxGeometry(4.72, 0.75, 4.72),
      new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.38 })
    );
    miniCubeYellow.position.set(-9.0, 3.75, 5.8);
    miniCubeYellow.rotation.y = 0.14;

    gamepadGroup.add(gpBody, gpLed, miniCubeBody, miniCubeYellow);
    gamepadGroup.traverse((c) => {
      if (c.isMesh) {
        c.userData.skipMirror = true;
        c.userData.skipReflectorLayer = true;
      }
    });

    // --- 10. TIDY, ORGANIZED DESK CABLE ROUTING (Headphones -> Interface, Mic XLR -> Interface, Controller -> PC) ---
    const cableParts = [];
    const addCable = (pts, r = 0.22, segs = 16) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      cableParts.push({ geo: new THREE.TubeGeometry(curve, segs, r, 6, false) });
    };
    // Exact world-in-desk positions of Behringer front plugs (interface at [-16.0, topY, 43.0], rotY = -0.10)
    const behCos = Math.cos(-0.10);
    const behSin = Math.sin(-0.10);
    const behPt = (lx, ly, lz) => [
      -16.0 + lx * behCos + lz * behSin,
      topY + ly,
      43.0 - lx * behSin + lz * behCos
    ];
    // Tidy headphone cable from flat headphones neatly curving straight into Behringer front 1/4" TRS plug tip
    addCable([
      [-6.8, topY + 0.8, 65.2],
      [1.8, topY + 0.24, 61.5],
      [2.6, topY + 0.24, 52.8],
      [-3.5, topY + 0.9, 48.2],
      behPt(9.6, 2.25, 4.2)
    ], 0.19, 18);
    // Tidy XLR cable from Behringer front XLR boot curving neatly all the way to the scissor boom clamp
    addCable([
      behPt(12.6, 2.25, -4.0),
      [-1.2, topY + 0.35, 36.2],
      [-14.5, topY + 0.26, 32.5],
      [-33.5, topY + 0.28, 37.5],
      [-39.2, topY + 0.35, 58.0],
      [-39.6, topY + 1.8, 73.6]
    ], 0.23, 24);
    // Tidy USB cable from right-wing PlayStation controller smoothly up to PC top-front USB port
    addCable([
      [24.5, topY + 1.3, -62.5],
      [16.0, topY + 5.5, -67.0],
      [7.2, topY + 26.5, -64.0],
      [3.5, topY + 43.0, -56.2]
    ], 0.18, 16);
    // Neat keyboard & mouse cables going straight back toward the rear wall gap
    addCable([
      [-16.8, topY + 0.3, -1.5],
      [-28.5, topY + 0.26, -3.5],
      [-40.2, topY + 0.26, -12.0]
    ], 0.17, 10);
    addCable([
      [-16.0, topY + 0.3, -30.5],
      [-28.0, topY + 0.26, -33.5],
      [-40.2, topY + 0.26, -38.0]
    ], 0.16, 10);

    const organizedCablesMesh = new THREE.Mesh(mergeStaticGeometries(cableParts), cableMat);
    organizedCablesMesh.userData.skipMirror = true;
    organizedCablesMesh.userData.skipReflectorLayer = true;

    g.add(
      speakersMesh,
      speakerConesMesh,
      speakerRingsMesh,
      speakerLedsMesh,
      pad,
      padRgbPiping,
      padCtrlBox,
      keyboardGroup,
      mouseGroup,
      powerStripGroup,
      micBoomGroup,
      hpStandGroup,
      gamepadGroup,
      organizedCablesMesh
    );

    // Interactive part tags for First-Person proximity raycasting
    pcGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_tower'; });
    smartSpeakerGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_smart_speaker'; });
    [singleMonitorGroup, dualMonitorGroup, ultrawideMonitorGroup].forEach((mg) => {
      mg.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_monitor'; });
    });
    lightBarGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_lightbar'; });
    midi25Group.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_midi'; });
    audioInterfaceGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_speakers'; });
    [speakersMesh, speakerConesMesh, speakerRingsMesh, speakerLedsMesh].forEach((m) => {
      m.userData.interactablePart = 'pc_speakers';
    });
    keyboardGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_keyboard'; });
    mouseGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_mouse'; });
    powerStripGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_powerstrip'; });
    micBoomGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_mic'; });
    hpStandGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_headphones'; });
    gamepadGroup.traverse((c) => { if (c.isMesh) c.userData.interactablePart = 'pc_gamepad'; });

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
      audioInterface: true,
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
        lightBarGroup.position.set(-28.2, topY + 46.25, -22);
        lightBarGroup.rotation.y = -0.16;
      } else if (deskSetup.monitors === 'ultrawide') {
        lightBarGroup.position.set(-28.8, topY + 48.0, -2);
        lightBarGroup.rotation.y = 0.03;
      } else {
        lightBarGroup.position.set(-30.8, monCenterY + 15.85, monCenterZ);
        lightBarGroup.rotation.y = 0.03;
      }
    }
    syncLightBarPosition();

    function syncDefaultMonitorTexture(customImageData) {
      const isUltra = deskSetup.monitors === 'ultrawide';
      monDisplayMat.userData.targetAspect = isUltra ? (77.6 / 31.6) : (52.2 / 29.2);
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
      pcGlowMat.emissiveIntensity = effOn ? 1.45 : 0.0;
      pcGlowMat.color.set(effOn ? '#ff3b3b' : '#1e1b20');
      pcBlueGlowMat.emissiveIntensity = effOn ? 1.35 : 0.0;
      kbRedAccentMat.emissiveIntensity = effOn ? 0.85 : 0.0;
      padRgbMat.emissiveIntensity = effOn ? 0.92 : 0.0;
      mouseRgbMat.emissiveIntensity = effOn ? 1.35 : 0.0;
      interfaceLedMat.emissiveIntensity = effOn ? 1.55 : 0.0;
      speakerLedMat.emissiveIntensity = stripPowered ? 0.25 : 0.0;
      stripSwitchMat.emissiveIntensity = stripPowered ? 1.2 : 0.0;
      stripSwitch.rotation.x = stripPowered ? 0.14 : -0.14;
      deskGlowLight.userData.nominalIntensity = effOn ? 36 : 0;
      deskGlowLight.intensity = effOn ? 36 : 0;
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
        headphonesPivot.position.y = topY + Math.abs(rad) * 3.8;
        headphonesPivot.rotation.y = 0.22 + rad * 0.45;
      },
      setGamepadPulse(t = 0) {
        const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
        gamepadGroup.position.y = topY + env * 1.4;
        gpLedMat.emissiveIntensity = 0.35 + env * 2.2;
      },
      setSmartSpeakerGlow(t = 0) {
        const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
        smartLedMat.emissive.set(env > 0.05 ? '#38bdf8' : '#0284c7');
        smartLedMat.emissiveIntensity = 0.65 + env * 2.4;
      },
      setMouseNudge(t = 0) {
        const env = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
        mouseGroup.position.z = -30.5 + env * 2.2;
        mouseGroup.rotation.y = env * 0.14;
      },
      setMugClink() {},
      setSpeakerPulse(amp = 0) {
        const s = 1 + Math.max(0, amp) * 0.045;
        speakerConesMesh.scale.set(1, s, 1);
        speakerLedMat.emissiveIntensity = stripPowered ? (0.25 + amp * 1.4) : 0;
      },
      getDeskSitAnchor() {
        g.updateMatrixWorld(true);
        const seatLocal = new THREE.Vector3(18, 0, -2);
        const monLocal = new THREE.Vector3(-30.5, monCenterY, monCenterZ);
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
  // 1B. STANDALONE ROLLING ERGONOMIC OFFICE CHAIR (Sleek Armless Navy-Blue Slipcover + Black Mesh Trim + Chrome 5-Star)
  // ---------------------------------------------------------------------------
  function createChairItem() {
    const chair = new THREE.Group();
    chair.add(makeContactShadow(58, 58, 0.40));

    const chromeMat = new THREE.MeshStandardMaterial({ color: '#e6ecf2', roughness: 0.14, metalness: 0.94 });
    const chairFrameMat = new THREE.MeshStandardMaterial({ color: '#171920', roughness: 0.44, metalness: 0.18 });
    const chairBlackMeshMat = new THREE.MeshStandardMaterial({
      color: '#1b1e25',
      map: chairMeshTex,
      roughness: 0.86,
      metalness: 0.02
    });
    const navySlipcoverMat = new THREE.MeshPhysicalMaterial({
      color: '#1c2f56',
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughness: 0.84,
      metalness: 0.02,
      sheen: 0.55,
      sheenColor: new THREE.Color('#3b5998'),
      sheenRoughness: 0.72
    });

    // 1. Polished Mirror-Chrome 5-Star Wheelbase + Gas Lift Cylinder + Articulated Dual Casters
    const baseGroup = new THREE.Group();
    const chromeParts = [
      { geo: new THREE.CylinderGeometry(2.0, 2.3, 33, 16), pos: [0, 25.5, 0] },
      { geo: new THREE.CylinderGeometry(4.0, 4.7, 4.6, 18), pos: [0, 9.2, 0] }
    ];
    const dustSleeve = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.1, 14, 14), chairFrameMat);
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
        makeRodPart([cosA * 3.5, 9.6, sinA * 3.5], [cosA * 26.8, 6.0, sinA * 26.8], 1.25, 1.65, 12)
      );
      const cPivot = new THREE.Group();
      cPivot.position.set(cosA * 26.8, 0, sinA * 26.8);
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

    // Black breathable mesh lower seat cushion skirt (matches black mesh trim under slipcover in image_2.png!)
    const seatBaseShape = makeRoundedRectShape(45, 45, 8);
    const seatBaseGeo = new THREE.ExtrudeGeometry(seatBaseShape, {
      depth: 5.2,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 1.4,
      bevelThickness: 1.4
    });
    seatBaseGeo.rotateX(Math.PI / 2);
    const seatBase = new THREE.Mesh(seatBaseGeo, chairBlackMeshMat);
    seatBase.position.set(0, 48.2, 0);
    seatBase.castShadow = true;
    seatBase.receiveShadow = true;

    // Fitted navy-blue stretch slipcover wrapped cleanly across the top & front edge of seat cushion
    const seatCoverShape = makeRoundedRectShape(44.2, 44.2, 7.8);
    const seatCoverGeo = new THREE.ExtrudeGeometry(seatCoverShape, {
      depth: 3.4,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 1.4,
      bevelThickness: 1.3
    });
    seatCoverGeo.rotateX(Math.PI / 2);
    const seatCover = new THREE.Mesh(seatCoverGeo, navySlipcoverMat);
    seatCover.position.set(-0.2, 50.0, 0);
    seatCover.castShadow = true;
    seatCover.receiveShadow = true;

    const seatShell = new THREE.Mesh(
      new THREE.BoxGeometry(40, 1.6, 40),
      chairFrameMat
    );
    seatShell.position.set(0.5, 43.2, 0);
    seatSwivelGroup.add(seatBase, seatCover, seatShell);

    // 3. Sleek Contoured High-Back Rest Wrapped in Navy-Blue Slipcover (Armless, matches image.png & image_2.png!)
    const backTilt = -0.11;
    const backGroup = new THREE.Group();
    backGroup.position.set(19.5, 48.0, 0);
    backGroup.rotation.z = backTilt;

    // Sculpted contoured high-back shell (cinched lumbar waist, softly flared upper shoulders, rounded top crest)
    const backH = 62.0;
    const backW = 42.0;
    const backGeo = new THREE.BoxGeometry(7.2, backH, backW, 6, 22, 16);
    const bPos = backGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      let x = bPos.getX(i);
      let y = bPos.getY(i); // -31..+31
      let z = bPos.getZ(i); // -21..+21
      const v = (y + backH * 0.5) / backH; // 0 (bottom) .. 1 (top)
      const nz = z / (backW * 0.5);        // -1..1

      // Classic ergonomic waist taper at lower-mid back & wider shoulder support near top
      let widthScale = 0.94 - 0.14 * Math.sin(v * Math.PI * 1.15) + 0.12 * Math.pow(v, 1.8);
      // Softly rounded top headrest corners
      if (v > 0.84) {
        const topT = (v - 0.84) / 0.16;
        widthScale *= (1.0 - Math.pow(topT, 2.2) * 0.18);
      }
      z *= widthScale;

      // Subtle ergonomic S-curve lumbar forward bow + side wing cradle
      const sCurveX = -Math.sin(v * Math.PI) * 3.4 + (v > 0.65 ? (v - 0.65) * 3.2 : 0);
      const wingCurveX = -Math.pow(Math.abs(nz), 1.8) * 3.8 * (0.55 + 0.45 * Math.sin(v * Math.PI));

      // Taper thickness slightly toward top crest & outer side edges for sleek slipcover profile
      const edgeThin = 1.0 - Math.pow(Math.abs(nz), 2.4) * 0.42;
      const topThin = 1.0 - Math.pow(v, 2.5) * 0.28;
      x = x * edgeThin * topThin + sCurveX + wingCurveX;

      // Soft arched top crest
      if (v > 0.88) {
        y -= Math.pow(Math.abs(nz), 2.0) * 2.6 * ((v - 0.88) / 0.12);
      }
      bPos.setXYZ(i, x, y, z);
    }
    backGeo.computeVertexNormals();

    const backSlipcoverMesh = new THREE.Mesh(backGeo, navySlipcoverMat);
    backSlipcoverMesh.position.set(1.5, 34.0, 0);
    backSlipcoverMesh.castShadow = true;
    backSlipcoverMesh.receiveShadow = true;
    backGroup.add(backSlipcoverMesh);

    // Lower rear black mesh band & structural spine connector tucked cleanly inside slipcover waist
    const lowerBackMeshBand = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 7.2, 26.5),
      chairBlackMeshMat
    );
    lowerBackMeshBand.position.set(1.0, 2.2, 0);
    lowerBackMeshBand.castShadow = true;
    backGroup.add(lowerBackMeshBand);

    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-15.5, -6.5, 0),
      new THREE.Vector3(-2.5, -6.2, 0),
      new THREE.Vector3(2.8, 0.5, 0),
      new THREE.Vector3(3.2, 14.5, 0)
    ]);
    const spineMesh = new THREE.Mesh(new THREE.TubeGeometry(spineCurve, 14, 2.2, 10, false), chairFrameMat);
    spineMesh.castShadow = true;
    backGroup.add(spineMesh);

    seatSwivelGroup.add(backGroup);
    chair.add(seatSwivelGroup);

    let casterRollRad = 0;

    return registerMovable({
      id: 'chair',
      name: 'Silla Ergonómica',
      group: chair,
      w: 54,
      d: 54,
      h: 112,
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
  // 2. ULTRA-SOFT DOUBLE BED (190 x 120 x 55 cm) WITH BLACK VELVET DEFAULT & SPIDER-MAN PILLOW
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
        color: '#2d323c',
        normalMap: fabricNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.72,
        sheen: 0.55,
        sheenColor: new THREE.Color('#5a6272'),
        sheenRoughness: 0.75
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

    const blackVelvetMap = blackVelvetPBR.map;

    const sheetMat = new THREE.MeshPhysicalMaterial({
      map: blackVelvetMap,
      normalMap: velvetNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: blackVelvetPBR.roughnessMap || null,
      aoMap: blackVelvetPBR.aoMap || null,
      aoMapIntensity: 0.60,
      roughness: 1.0,
      sheen: 1.0,
      sheenRoughness: 0.52,
      sheenColor: new THREE.Color('#5a6578'),
      envMapIntensity: 0.55
    });
    sheetMat.userData.dynamicMaterial = true;

    const mattress = new THREE.Mesh(matGeo, sheetMat);
    mattress.position.y = 42.5;
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    g.add(mattress);

    // 1. Plump, softly contoured sleeping pillows (2, black satin-striped default!) + Spider-Man cushion + optional accent cushions
    const pillowMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: blackStripePillowTex,
      normalMap: blackStripePBR.normalMap || fabricNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: blackStripePBR.roughnessMap || null,
      aoMap: blackStripePBR.aoMap || null,
      aoMapIntensity: 0.38,
      roughness: 1.0,
      sheen: 0.72,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#64748b'),
      envMapIntensity: 0.55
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

    const spidermanMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: spidermanPillowTex,
      normalMap: fabricNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.84,
      sheen: 0.62,
      sheenRoughness: 0.74,
      sheenColor: new THREE.Color('#fca5a5'),
      envMapIntensity: 0.46
    });
    spidermanMat.userData.dynamicMaterial = true;

    function makePlumpSleepingPillow() {
      const pw = 54, pd = 36;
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
        const cornerPinch = Math.abs(nx * nz);
        px *= (0.91 + 0.09 * Math.sin(v * Math.PI) - cornerPinch * 0.04);
        pz *= (0.88 + 0.12 * Math.sin(u * Math.PI) - cornerPinch * 0.04);
        const softDimple = Math.sin(nx * Math.PI * 1.5) * Math.cos(nz * Math.PI) * 0.25;
        const newY = py * 0.22 + (py >= 0 ? 1.0 : -0.62) * puff * 10.2 + (py > 0 ? softDimple : 0);
        pAttr.setXYZ(i, px, newY, pz);
        pUv.setXY(i, u, v);
      }
      pGeo.computeVertexNormals();
      const mesh = new THREE.Mesh(pGeo, pillowMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    }

    function makeAccentThrowCushion(cw = 35, ch = 32, mat = cushionMat, fullUv = false) {
      // Upright sculpted square-ish accent cushion (width X, height Y, thickness Z)
      const cGeo = new THREE.BoxGeometry(cw, ch, 4.0, 22, 22, 6);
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
        const cornerPinch = Math.abs(nx * ny);
        cx *= (0.92 + 0.08 * Math.sin(v * Math.PI) - cornerPinch * 0.05);
        cy *= (0.92 + 0.08 * Math.sin(u * Math.PI) - cornerPinch * 0.05);
        const newZ = cz * 0.25 + (cz >= 0 ? 1.0 : -0.82) * puff * 6.8;
        cAttr.setXYZ(i, cx, cy, newZ);
        cUv.setXY(i, fullUv ? u : u * 0.5, fullUv ? v : v * 0.5);
      }
      cGeo.computeVertexNormals();
      const mesh = new THREE.Mesh(cGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    }

    const pillowL = makePlumpSleepingPillow();
    pillowL.position.set(-28.5, 59.5, -D / 2 + 21.5);
    pillowL.rotation.x = 0.22;
    pillowL.rotation.y = 0.04;

    const pillowR = makePlumpSleepingPillow();
    pillowR.position.set(28.5, 59.7, -D / 2 + 22.0);
    pillowR.rotation.x = 0.24;
    pillowR.rotation.y = -0.05;

    // Iconic Centered Spider-Man Throw Pillow resting cleanly atop duvet in front of the two black pillows (matches image.png!)
    const spidermanCushion = makeAccentThrowCushion(34, 32, spidermanMat, true);
    spidermanCushion.position.set(-1.5, 69.8, -D / 2 + 37.5);
    spidermanCushion.rotation.x = -0.62;
    spidermanCushion.rotation.y = 0.08;
    spidermanCushion.rotation.z = -0.05;
    spidermanCushion.userData.interactablePart = 'bed_cushion';

    const cushionL = makeAccentThrowCushion(35, 31, cushionMat, false);
    cushionL.position.set(-22.5, 66.8, -D / 2 + 40.5);
    cushionL.rotation.x = -0.34;
    cushionL.rotation.y = 0.14;
    cushionL.rotation.z = 0.04;
    cushionL.userData.interactablePart = 'bed_cushion';
    cushionL.visible = false;

    const cushionR = makeAccentThrowCushion(34, 30, cushionMat, false);
    cushionR.position.set(23.5, 66.2, -D / 2 + 41.5);
    cushionR.rotation.x = -0.36;
    cushionR.rotation.y = -0.16;
    cushionR.rotation.z = -0.04;
    cushionR.userData.interactablePart = 'bed_cushion';
    cushionR.visible = false;

    g.add(pillowL, pillowR, spidermanCushion, cushionL, cushionR);

    // 2. Plush Draped Cubrelecho / Velvet Fleece Bedspread (drapes deeply down over sides & foot!)
    const duvetMat = new THREE.MeshPhysicalMaterial({
      color: '#cfd4de',
      map: blackVelvetMap,
      normalMap: velvetNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: blackVelvetPBR.roughnessMap || null,
      aoMap: blackVelvetPBR.aoMap || null,
      aoMapIntensity: 0.62,
      roughness: 1.0,
      sheen: 0.78,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color('#3c4454'),
      envMapIntensity: 0.42
    });
    duvetMat.userData.dynamicMaterial = true;

    const duvetGroup = new THREE.Group();

    // Main duvet / plush fleece spread: covers z = -54 to +98 (reaches right up near the pillows, draping over sides & foot!)
    const duvetLen = 152;
    const duvetW = 125.5;
    const duvetGeo = new THREE.BoxGeometry(duvetW, 5.2, duvetLen, 40, 5, 40);
    const dPos = duvetGeo.attributes.position;
    const dUv = duvetGeo.attributes.uv;
    for (let i = 0; i < dPos.count; i++) {
      let dx = dPos.getX(i);
      let dy = dPos.getY(i);
      let dz = dPos.getZ(i);

      const ax = Math.abs(dx) / (duvetW / 2); // 0..1
      const nz = dz / (duvetLen / 2);         // -1 (top fold) .. +1 (foot)

      // Smooth plush side overhang draping down over mattress edges (leaving dark sommier peeking below!)
      const sideT = Math.max(0, (ax - 0.84) / 0.16);
      const sideDrop = Math.pow(sideT, 1.75) * 24.5;
      // Smooth foot overhang draping down over foot of mattress
      const footT = Math.max(0, (nz - 0.86) / 0.14);
      const footDrop = Math.pow(footT, 1.8) * 22.5;
      // Soft rounded tuck at top edge near pillows
      const topT = Math.max(0, (-nz - 0.90) / 0.10);
      const topBevel = Math.pow(topT, 2.0) * 1.8;

      // Gentle plush loft + subtle natural cloth contour
      const loft = Math.cos(Math.min(1, ax) * Math.PI * 0.5) * 1.35;
      const ripple = Math.sin(dx * 0.065 + dz * 0.032) * 0.38 + Math.cos(dz * 0.055 - dx * 0.042) * 0.30;

      dy = dy + (dy > 0 ? loft + ripple : ripple * 0.35) - sideDrop - footDrop - topBevel;

      if (ax > 0.90 && nz > 0.88) {
        dx *= 0.975;
        dz *= 0.975;
      }

      dPos.setXYZ(i, dx, dy, dz);
      dUv.setXY(i, (dx + duvetW / 2) / duvetW, (dz + duvetLen / 2) / duvetLen);
    }
    duvetGeo.computeVertexNormals();
    const duvetBody = new THREE.Mesh(duvetGeo, duvetMat);
    duvetBody.position.set(0, 56.2, 22); // z spans -54 .. +98
    duvetBody.castShadow = true;
    duvetBody.receiveShadow = true;

    // Optional folded-back top cuff (hidden automatically when black velvet spread is active for seamless photo look!)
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
    duvetCuff.position.set(0, 59.0, -42.5);
    duvetCuff.castShadow = true;
    duvetCuff.receiveShadow = true;
    duvetCuff.visible = false; // Hidden in black velvet default mode

    duvetGroup.add(duvetBody, duvetCuff);
    g.add(duvetGroup);

    // 3. Optional Casually Draped Pie de Cama / Throw Blanket (hidden by default in black velvet mode!)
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
    blanket.visible = false;
    g.add(blanket);

    const bedState = {
      sheetStyle: 'black_velvet',
      sheetHex: '#12141a',
      duvetColor: '#14161b',
      pillowColor: 'black_stripes',
      blanketColor: 'none',
      spidermanPillow: true
    };

    function syncCushionsVisibility() {
      const spideyOn = !!bedState.spidermanPillow;
      spidermanCushion.visible = spideyOn;
      cushionL.visible = !spideyOn;
      cushionR.visible = !spideyOn;
    }

    function setBedsheetStyle(styleKey, customHex) {
      bedState.sheetStyle = styleKey;
      if (customHex) bedState.sheetHex = customHex;
      sheetMat.map = makeBedsheetMap(styleKey, bedState.sheetHex);
      const isVelvet = styleKey === 'black_velvet';
      sheetMat.color.set(isVelvet ? '#cfd4de' : '#ffffff');
      sheetMat.normalMap = isVelvet ? velvetNormal : fabricNormal;
      sheetMat.normalScale.set(isVelvet ? 0.85 : 0.45, isVelvet ? 0.85 : 0.45);
      sheetMat.roughnessMap = isVelvet ? (blackVelvetPBR.roughnessMap || null) : null;
      sheetMat.aoMap = isVelvet ? (blackVelvetPBR.aoMap || null) : null;
      sheetMat.aoMapIntensity = isVelvet ? 0.60 : 0.0;
      sheetMat.roughness = isVelvet ? 1.0 : 0.86;
      sheetMat.sheen = isVelvet ? 0.78 : 0.82;
      sheetMat.sheenRoughness = isVelvet ? 0.58 : 0.72;
      sheetMat.sheenColor.set(isVelvet ? '#3c4454' : '#ffffff');
      sheetMat.needsUpdate = true;
    }

    function setDuvetStyle(colorOrNone) {
      bedState.duvetColor = colorOrNone;
      if (colorOrNone === 'none') {
        duvetGroup.visible = false;
        blanket.position.y = BLANKET_Y_NO_DUVET;
      } else {
        duvetGroup.visible = true;
        const isBlackVelvet = colorOrNone === '#14161b' || colorOrNone === 'black_velvet';
        if (isBlackVelvet) {
          duvetMat.map = blackVelvetMap;
          duvetMat.color.set('#cfd4de');
          duvetMat.normalMap = velvetNormal;
          duvetMat.normalScale.set(0.85, 0.85);
          duvetMat.roughnessMap = blackVelvetPBR.roughnessMap || null;
          duvetMat.aoMap = blackVelvetPBR.aoMap || null;
          duvetMat.aoMapIntensity = 0.62;
          duvetMat.roughness = 1.0;
          duvetMat.sheen = 0.78;
          duvetMat.sheenRoughness = 0.58;
          duvetMat.sheenColor.set('#3c4454');
          duvetCuff.visible = false;
        } else {
          duvetMat.map = null;
          duvetMat.color.set(colorOrNone);
          duvetMat.normalMap = duvetNormal;
          duvetMat.normalScale.set(0.55, 0.55);
          duvetMat.roughnessMap = null;
          duvetMat.aoMap = null;
          duvetMat.aoMapIntensity = 0.0;
          duvetMat.roughness = 0.88;
          duvetMat.sheen = 0.78;
          duvetMat.sheenRoughness = 0.75;
          duvetMat.sheenColor.set('#ffffff');
          duvetCuff.visible = true;
        }
        duvetMat.needsUpdate = true;
        blanket.position.y = BLANKET_Y_WITH_DUVET;
      }
    }

    function setPillowStyle(color) {
      if (!color) return;
      bedState.pillowColor = color;
      if (color === 'black_stripes') {
        pillowMat.map = blackStripePillowTex;
        pillowMat.normalMap = blackStripePBR.normalMap || fabricNormal;
        pillowMat.normalScale.set(0.45, 0.45);
        pillowMat.roughnessMap = blackStripePBR.roughnessMap || null;
        pillowMat.aoMap = blackStripePBR.aoMap || null;
        pillowMat.aoMapIntensity = 0.38;
        pillowMat.color.set('#ffffff');
        pillowMat.roughness = 1.0;
        pillowMat.sheen = 0.72;
        pillowMat.sheenColor.set('#64748b');
      } else {
        pillowMat.map = null;
        pillowMat.normalMap = fabricNormal;
        pillowMat.normalScale.set(0.35, 0.35);
        pillowMat.roughnessMap = null;
        pillowMat.aoMap = null;
        pillowMat.aoMapIntensity = 0.0;
        pillowMat.color.set(color);
        pillowMat.roughness = 0.88;
        pillowMat.sheen = 0.85;
        pillowMat.sheenColor.set('#ffffff');
      }
      pillowMat.needsUpdate = true;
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

    function setSpidermanPillow(enabled) {
      bedState.spidermanPillow = !!enabled;
      syncCushionsVisibility();
    }

    function getBedAnchors() {
      g.updateMatrixWorld(true);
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
      spidermanCushion.scale.set(sx, sy, sz);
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
      setSpidermanPillow,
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
