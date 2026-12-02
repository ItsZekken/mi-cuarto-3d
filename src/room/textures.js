import * as THREE from 'three';

const TEXTURE_CACHE = new Map();

function createRng(seed = 1337) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getCached(key, builder) {
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key);
  const val = builder();
  if (val && typeof val === 'object') {
    if (val.isTexture) val.userData = { ...(val.userData || {}), shared: true };
    if (val.map) val.map.userData = { ...(val.map.userData || {}), shared: true };
    if (val.normalMap) val.normalMap.userData = { ...(val.normalMap.userData || {}), shared: true };
    if (val.roughnessMap) val.roughnessMap.userData = { ...(val.roughnessMap.userData || {}), shared: true };
    if (val.bumpMap) val.bumpMap.userData = { ...(val.bumpMap.userData || {}), shared: true };
  }
  TEXTURE_CACHE.set(key, val);
  return val;
}

// Fast typed-array Sobel tangent-space NormalMap generator -> direct WebGL DataTexture (zero offscreen canvas / putImageData)
export function grayBufferToNormalTexture(gray, w, h, strength = 2.0, repeatX = 1, repeatY = 1) {
  const dst = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const ym = (y === 0 ? h - 1 : y - 1) * w;
    const y0 = y * w;
    const yp = (y === h - 1 ? 0 : y + 1) * w;

    for (let x = 0; x < w; x++) {
      const xm = x === 0 ? w - 1 : x - 1;
      const xp = x === w - 1 ? 0 : x + 1;

      const tl = gray[ym + xm];
      const t  = gray[ym + x];
      const tr = gray[ym + xp];
      const l  = gray[y0 + xm];
      const r  = gray[y0 + xp];
      const bl = gray[yp + xm];
      const b  = gray[yp + x];
      const br = gray[yp + xp];

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      const nx = -dX * strength;
      const ny = -dY * strength;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);

      const idx = (y0 + x) << 2;
      dst[idx]     = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 1] = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(dst, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = true;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function heightCanvasToNormalTexture(heightCanvas, strength = 2.0, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d', { willReadFrequently: true });
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const gray = new Float32Array(w * h);
  const inv255 = 1 / 255;
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = src[p] * inv255;
  }
  return grayBufferToNormalTexture(gray, w, h, strength, repeatX, repeatY);
}

function makeLinearDataTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

function makeColorTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

// 1. White Satin-Porcelain Floor Tiles (55 x 55 cm)
export function makePorcelainTilePBR() {
  return getCached('porcelain_pbr', () => {
    const size = 512;
    const rng = createRng(4021);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cHeight = document.createElement('canvas');
    cHeight.width = cHeight.height = size;
    const hCtx = cHeight.getContext('2d', { willReadFrequently: true });

    const cRough = document.createElement('canvas');
    cRough.width = cRough.height = size;
    const rCtx = cRough.getContext('2d');

    ctx.fillStyle = '#f2f3f0';
    ctx.fillRect(0, 0, size, size);

    hCtx.fillStyle = '#ececec';
    hCtx.fillRect(0, 0, size, size);

    // Satin glazed porcelain face roughness (~0.27 -> grayscale ~69)
    rCtx.fillStyle = '#454545';
    rCtx.fillRect(0, 0, size, size);

    // Subtle natural ceramic clouding
    for (let i = 0; i < 64; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 28 + rng() * 90;
      const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(218,220,214,0.18)');
      g.addColorStop(1, 'rgba(242,243,240,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const rg = rCtx.createRadialGradient(x, y, 2, x, y, rad);
      rg.addColorStop(0, i % 2 === 0 ? 'rgba(84,84,84,0.22)' : 'rgba(54,54,54,0.2)');
      rg.addColorStop(1, 'rgba(69,69,69,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // Delicate mineral stone veins
    ctx.strokeStyle = 'rgba(198,200,194,0.26)';
    ctx.lineWidth = 1.1;
    for (let v = 0; v < 7; v++) {
      ctx.beginPath();
      let vx = rng() * size;
      let vy = rng() * size;
      ctx.moveTo(vx, vy);
      for (let s = 0; s < 5; s++) {
        vx += (rng() - 0.35) * 85;
        vy += (rng() - 0.35) * 85;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }

    // Soft beveled edge & 2.5 mm grout line
    ctx.strokeStyle = '#aeb2ab';
    ctx.lineWidth = 3.8;
    ctx.strokeRect(1.9, 1.9, size - 3.8, size - 3.8);

    hCtx.strokeStyle = '#929292';
    hCtx.lineWidth = 6.2;
    hCtx.strokeRect(3.1, 3.1, size - 6.2, size - 6.2);
    hCtx.strokeStyle = '#323232';
    hCtx.lineWidth = 2.8;
    hCtx.strokeRect(1.4, 1.4, size - 2.8, size - 2.8);

    rCtx.strokeStyle = '#e4e4e4';
    rCtx.lineWidth = 4.0;
    rCtx.strokeRect(2.0, 2.0, size - 4.0, size - 4.0);

    const rep = 1 / 55;
    return {
      map: makeColorTexture(cDiff, rep, rep),
      normalMap: heightCanvasToNormalTexture(cHeight, 2.2, rep, rep),
      roughnessMap: makeLinearDataTexture(cRough, rep, rep),
      bumpMap: makeLinearDataTexture(cHeight, rep, rep)
    };
  });
}

// 2. Matte Skim-Coat White Plaster Wall (#eef0f2) — Fast 256 diff + pure TypedArray 128 normal stipple
let sharedPlasterNormal = null;
function getPlasterNormalMap() {
  if (sharedPlasterNormal) return sharedPlasterNormal;
  const hSize = 128;
  const rng = createRng(511);
  const gray = new Float32Array(hSize * hSize);
  const inv255 = 1 / 255;
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (124 + ((rng() * 9) | 0)) * inv255;
  }
  sharedPlasterNormal = grayBufferToNormalTexture(gray, hSize, hSize, 0.42, 4, 4);
  sharedPlasterNormal.userData = { shared: true };
  return sharedPlasterNormal;
}

export function makePlasterWallPBR(withSubtlePatches = false) {
  return getCached(`plaster_${withSubtlePatches ? '1' : '0'}`, () => {
    const size = 256;
    const rng = createRng(withSubtlePatches ? 901 : 501);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    ctx.fillStyle = '#f4f5f6';
    ctx.fillRect(0, 0, size, size);

    const count = withSubtlePatches ? 46 : 26;
    for (let i = 0; i < count; i++) {
      const x = rng() * size;
      const y = (withSubtlePatches ? 0.22 + rng() * 0.68 : rng()) * size;
      const rad = 16 + rng() * 52;
      const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
      const darker = rng() > 0.45;
      g.addColorStop(0, darker ? 'rgba(226,230,235,0.16)' : 'rgba(255,255,255,0.24)');
      g.addColorStop(1, 'rgba(244,245,246,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    const aoV = ctx.createLinearGradient(0, 0, 0, size);
    aoV.addColorStop(0, 'rgba(205,210,218,0.08)');
    aoV.addColorStop(0.08, 'rgba(244,245,246,0)');
    aoV.addColorStop(0.92, 'rgba(244,245,246,0)');
    aoV.addColorStop(1, 'rgba(200,205,214,0.09)');
    ctx.fillStyle = aoV;
    ctx.fillRect(0, 0, size, size);

    return {
      map: makeColorTexture(cDiff, 1, 1),
      normalMap: getPlasterNormalMap()
    };
  });
}

// 3. Travertine Ceramic Tile for Built-In Cement Closet
export function makeTravertinePBR() {
  return getCached('travertine_pbr', () => {
    const size = 256;
    const rng = createRng(7712);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cHeight = document.createElement('canvas');
    cHeight.width = cHeight.height = size;
    const hCtx = cHeight.getContext('2d', { willReadFrequently: true });

    const cRough = document.createElement('canvas');
    cRough.width = cRough.height = size;
    const rCtx = cRough.getContext('2d');

    ctx.fillStyle = '#dfd1bc';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#dcdcdc';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#474747';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 65; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 10 + rng() * 42;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(182,162,132,0.28)' : 'rgba(248,241,229,0.26)');
      g.addColorStop(1, 'rgba(223,209,188,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    ctx.strokeStyle = 'rgba(168,146,118,0.25)';
    ctx.lineWidth = 1.2;
    hCtx.strokeStyle = 'rgba(185,185,185,0.45)';
    hCtx.lineWidth = 1.1;
    for (let y = 8; y < size; y += 12) {
      ctx.beginPath();
      hCtx.beginPath();
      ctx.moveTo(0, y);
      hCtx.moveTo(0, y);
      for (let x = 16; x <= size; x += 16) {
        const yy = y + Math.sin(x * 0.08 + y) * 2.0;
        ctx.lineTo(x, yy);
        hCtx.lineTo(x, yy);
      }
      ctx.stroke();
      hCtx.stroke();
    }

    const drawTileJoints = (context, color, lw) => {
      context.strokeStyle = color;
      context.lineWidth = lw;
      context.strokeRect(1, 1, size / 2 - 2, size / 2 - 2);
      context.strokeRect(size / 2 + 1, 1, size / 2 - 2, size / 2 - 2);
      context.strokeRect(1, size / 2 + 1, size / 2 - 2, size / 2 - 2);
      context.strokeRect(size / 2 + 1, size / 2 + 1, size / 2 - 2, size / 2 - 2);
    };
    drawTileJoints(ctx, '#ad9c84', 1.8);
    drawTileJoints(hCtx, '#525252', 2.2);
    drawTileJoints(rCtx, '#d8d8d8', 2.4);

    return {
      map: makeColorTexture(cDiff, 2, 2),
      normalMap: heightCanvasToNormalTexture(cHeight, 1.8, 2, 2),
      roughnessMap: makeLinearDataTexture(cRough, 2, 2)
    };
  });
}

// 4. Wood / Melamine PBR (Memoized + Pure Float32Array height synthesis)
export function makeWoodGrainPBR(baseHex = '#b88b5a', contrast = 0.16, repeatX = 1, repeatY = 1) {
  return getCached(`wood_${baseHex}_${contrast}_${repeatX}_${repeatY}`, () => {
    const size = 256;
    const rng = createRng(8842);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const colHeight = new Float32Array(size);
    const inv255 = 1 / 255;

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    for (let x = 0; x < size; x += 2) {
      const shade = (rng() - 0.5) * contrast;
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(25,14,5,${-shade})`;
      ctx.fillRect(x, 0, 1 + rng() * 2, size);

      const hVal = Math.round(128 + (rng() - 0.5) * 26) * inv255;
      colHeight[x] = hVal;
      colHeight[x + 1] = hVal;
    }

    const gray = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      gray.set(colHeight, y * size);
    }

    for (let i = 0; i < 18; i++) {
      const gx = rng() * size;
      ctx.strokeStyle = `rgba(30,15,5,${contrast * 0.65})`;
      ctx.lineWidth = 1.0 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      for (let y = 24; y <= size; y += 24) {
        ctx.lineTo(gx + Math.sin(y * 0.04 + i) * 3.0, y);
      }
      ctx.stroke();
    }

    return {
      map: makeColorTexture(cDiff, repeatX, repeatY),
      normalMap: grayBufferToNormalTexture(gray, size, size, 0.9, repeatX, repeatY)
    };
  });
}

// 5. Door Brushed Semi-Matte Black Texture
export function makeDoorPBR() {
  return getCached('door_pbr', () => {
    const size = 256;
    const rng = createRng(1919);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    ctx.fillStyle = '#1b1d22';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 32; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 16 + rng() * 48;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(42,46,54,0.16)' : 'rgba(12,13,16,0.18)');
      g.addColorStop(1, 'rgba(27,29,34,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    const inv255 = 1 / 255;
    const colNoise = new Float32Array(size);
    for (let x = 0; x < size; x++) colNoise[x] = (124 + ((rng() * 10) | 0)) * inv255;
    const gray = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      gray.set(colNoise, y * size);
    }

    return {
      map: makeColorTexture(cDiff, 1, 1),
      normalMap: grayBufferToNormalTexture(gray, size, size, 0.55, 1, 2)
    };
  });
}

// 6. Bedsheet Designs + Cotton Weave Normal Map (Memoized + Pure TypedArray weave)
export function getFabricWeaveNormalMap() {
  return getCached('fabric_weave_normal', () => {
    const size = 128;
    const gray = new Float32Array(size * size);
    const hi = 154 / 255;
    const lo = 120 / 255;
    for (let y = 0; y < size; y++) {
      const alt = (y & 2) === 0 ? 0 : 1;
      const evenY = (y & 1) === 0;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const isDot = evenY && (((x + alt) & 1) === 0);
        gray[row + x] = isDot ? hi : lo;
      }
    }
    return grayBufferToNormalTexture(gray, size, size, 1.15, 18, 26);
  });
}

export function makeQuiltedDuvetNormalMap() {
  return getCached('quilted_duvet_normal', () => {
    const size = 256;
    const rng = createRng(6421);
    const gray = new Float32Array(size * size);
    const cells = 4; // 4x4 diamond-quilted puffs per tile
    const invSize = 1 / size;

    for (let y = 0; y < size; y++) {
      const row = y * size;
      const v = y * invSize * cells;
      for (let x = 0; x < size; x++) {
        const u = x * invSize * cells;
        // Rotated diamond grid coordinates
        const du = (u + v) * 0.5;
        const dv = (u - v) * 0.5;
        const fu = du - Math.floor(du);
        const fv = dv - Math.floor(dv);

        // Soft pillowed dome inside each diamond cell
        const puff = Math.sin(fu * Math.PI) * Math.sin(fv * Math.PI);
        const dome = Math.pow(Math.max(0, puff), 0.52) * 0.52;

        // Delicate recessed stitch seam along cell borders
        const edgeDist = Math.min(fu, 1 - fu, fv, 1 - fv);
        const stitchGroove = edgeDist < 0.045 ? -0.14 * (1 - edgeDist / 0.045) : 0;

        // Subtle fine linen weave micro-grain
        const weave = (((x ^ y) & 1) === 0 ? 0.018 : -0.018) + (rng() - 0.5) * 0.02;

        gray[row + x] = Math.max(0, Math.min(1, 0.36 + dome + stitchGroove + weave));
      }
    }
    return grayBufferToNormalTexture(gray, size, size, 1.35, 2.4, 3.2);
  });
}

export function makeBedsheetMap(styleKey = 'floral', customHex = '#e8e4dc') {
  const key = styleKey === 'solid' ? `sheet_solid_${customHex}` : `sheet_${styleKey}`;
  return getCached(key, () => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const rng = createRng(621);

    const drawLinenWeaveOverlay = (strength = 1.0) => {
      // Soft organic cotton clouding so fabric never looks flat
      for (let i = 0; i < 24; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rad = 36 + rng() * 88;
        const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
        g.addColorStop(0, i % 2 === 0
          ? `rgba(255,252,245,${0.045 * strength})`
          : `rgba(45,40,34,${0.032 * strength})`);
        g.addColorStop(1, 'rgba(128,128,128,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }

      // Fine horizontal & vertical woven cotton/linen slub threads
      for (let i = 0; i < 320; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const len = 8 + rng() * 24;
        ctx.fillStyle = i % 2 === 0
          ? `rgba(255,255,255,${0.055 * strength})`
          : `rgba(28,24,20,${0.038 * strength})`;
        if (i % 3 === 0) {
          ctx.fillRect(x, y, 1, len);
        } else {
          ctx.fillRect(x, y, len, 1);
        }
      }
    };

    if (styleKey === 'floral') {
      // Tasteful vintage botanical cotton print on warm ivory ground
      ctx.fillStyle = '#f6f2ea';
      ctx.fillRect(0, 0, size, size);

      const blossoms = [
        { petal: '#cca19a', inner: '#b8837b', center: '#e6d3a7' }, // Dusty rose
        { petal: '#93a4b5', inner: '#76899e', center: '#e9dfc5' }, // Muted slate blue
        { petal: '#dfc9a3', inner: '#c7aa78', center: '#a88454' }, // Warm chamomile
        { petal: '#b99da8', inner: '#9b7b88', center: '#e5d6b5' }  // Soft mauve
      ];

      const grid = 4;
      const step = size / grid;
      for (let r = -1; r <= grid + 1; r++) {
        for (let c = -1; c <= grid + 1; c++) {
          const cx = c * step + ((r % 2) * step * 0.5) + (rng() - 0.5) * 18;
          const cy = r * step + (rng() - 0.5) * 18;
          const b = blossoms[Math.abs(r * 3 + c * 5) % blossoms.length];
          const sc = 0.85 + (Math.abs(r + c) % 3) * 0.14;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate((r * 1.1 + c * 0.85) % (Math.PI * 2));
          ctx.scale(sc, sc);

          // Delicate sage stem & botanical leaves
          ctx.strokeStyle = 'rgba(114, 134, 108, 0.72)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-22, 16);
          ctx.quadraticCurveTo(-4, 4, 18, -14);
          ctx.stroke();

          ctx.fillStyle = 'rgba(136, 156, 128, 0.76)';
          const leafCoords = [
            { x: -12, y: 11, a: -0.65, rx: 11, ry: 4.2 },
            { x: -3, y: 14, a: 0.45, rx: 10, ry: 3.8 },
            { x: 10, y: -4, a: -0.9, rx: 9.5, ry: 3.6 },
            { x: 13, y: 4, a: 0.3, rx: 8.5, ry: 3.4 }
          ];
          for (const lf of leafCoords) {
            ctx.save();
            ctx.translate(lf.x, lf.y);
            ctx.rotate(lf.a);
            ctx.beginPath();
            ctx.ellipse(0, 0, lf.rx, lf.ry, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Soft 5-petal vintage watercolor flower
          ctx.fillStyle = b.petal;
          for (let p = 0; p < 5; p++) {
            const ang = (p / 5) * Math.PI * 2;
            ctx.save();
            ctx.rotate(ang);
            ctx.beginPath();
            ctx.ellipse(10.5, 0, 9.2, 6.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          // Subtle inner petal shading
          ctx.fillStyle = b.inner;
          for (let p = 0; p < 5; p++) {
            const ang = (p / 5) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * 5.2, Math.sin(ang) * 5.2, 3.6, 0, Math.PI * 2);
            ctx.fill();
          }
          // Warm stamen center
          ctx.fillStyle = b.center;
          ctx.beginPath();
          ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
          ctx.fill();

          // Tiny companion bud
          ctx.fillStyle = b.petal;
          ctx.beginPath();
          ctx.arc(19, -15, 4.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
        }
      }

      // Delicate scattered botanical dots
      ctx.fillStyle = 'rgba(148, 162, 138, 0.36)';
      for (let i = 0; i < 65; i++) {
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 1.4 + rng() * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      drawLinenWeaveOverlay(0.95);
      return makeColorTexture(canvas, 2.0, 2.8);
    }

    if (styleKey === 'botanical_cream') {
      // Minimalist Scandinavian eucalyptus sprigs on warm cream linen
      ctx.fillStyle = '#f5f0e6';
      ctx.fillRect(0, 0, size, size);

      const grid = 4;
      const step = size / grid;
      for (let r = -1; r <= grid + 1; r++) {
        for (let c = -1; c <= grid + 1; c++) {
          const cx = c * step + ((r % 2) * step * 0.48);
          const cy = r * step + 16;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(((r * 3 + c * 2) % 5 - 2) * 0.28);

          ctx.strokeStyle = 'rgba(116, 134, 112, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, 26);
          ctx.quadraticCurveTo(4, 0, -2, -26);
          ctx.stroke();

          for (let i = 0; i < 6; i++) {
            const ly = 18 - i * 8.5;
            const side = i % 2 === 0 ? 1 : -1;
            ctx.save();
            ctx.translate(side * 6.5, ly);
            ctx.rotate(side * 0.55);
            ctx.fillStyle = i % 3 === 0 ? 'rgba(143, 160, 136, 0.58)' : 'rgba(118, 136, 114, 0.48)';
            ctx.beginPath();
            ctx.ellipse(0, 0, 7.2, 3.8, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.restore();
        }
      }
      drawLinenWeaveOverlay(1.0);
      return makeColorTexture(canvas, 2.0, 2.8);
    }

    if (styleKey === 'black_velvet') {
      // Plush obsidian black crushed-velvet / flannel fleece blanket (new real-world default!)
      ctx.fillStyle = '#12141a';
      ctx.fillRect(0, 0, size, size);

      // Organic brushed-velvet pile sheen streaks & soft plush clouding
      for (let i = 0; i < 110; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rx = 20 + rng() * 68;
        const ry = 10 + rng() * 34;
        const rot = rng() * Math.PI;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
        const light = i % 3 !== 0;
        g.addColorStop(0, light ? 'rgba(54, 62, 76, 0.24)' : 'rgba(4, 5, 8, 0.34)');
        g.addColorStop(0.55, light ? 'rgba(36, 42, 54, 0.10)' : 'rgba(6, 7, 10, 0.14)');
        g.addColorStop(1, 'rgba(18, 20, 26, 0)');
        ctx.scale(1, ry / rx);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Soft directional fleece brush highlights catching grazing light
      for (let i = 0; i < 48; i++) {
        const x0 = rng() * size;
        const y0 = rng() * size;
        const len = 36 + rng() * 90;
        const ang = (rng() - 0.5) * 1.4;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(68, 76, 92, 0.14)' : 'rgba(4, 5, 8, 0.24)';
        ctx.lineWidth = 5 + rng() * 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(
          x0 + Math.cos(ang) * len * 0.5 + (rng() - 0.5) * 18,
          y0 + Math.sin(ang) * len * 0.5 + (rng() - 0.5) * 18,
          x0 + Math.cos(ang) * len,
          y0 + Math.sin(ang) * len
        );
        ctx.stroke();
      }

      // Micro plush pile grain
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(72, 82, 98, 0.08)' : 'rgba(0, 0, 0, 0.14)';
        ctx.fillRect(rng() * size, rng() * size, 1.5 + rng() * 3.5, 1.2 + rng() * 2.5);
      }

      return makeColorTexture(canvas, 1.35, 1.85);
    }

    const solidColors = {
      linen_white: '#f4f1ea',
      sage: '#95a690',
      olive: '#68755e',
      charcoal: '#343942',
      sand: '#dfd3c2',
      terracotta: '#b87158',
      ochre: '#c49a5c',
      navy: '#2c3d52',
      nordic_slate: '#58697c',
      warm_oat: '#dcd1bf',
      solid: customHex
    };

    if (styleKey === 'stripes') {
      // Refined hotel ticking stripes on warm ivory cotton
      ctx.fillStyle = '#f5f2ea';
      ctx.fillRect(0, 0, size, size);
      for (let x = 0; x < size; x += 24) {
        ctx.fillStyle = 'rgba(84, 96, 110, 0.20)';
        ctx.fillRect(x, 0, 3.2, size);
        ctx.fillStyle = 'rgba(84, 96, 110, 0.11)';
        ctx.fillRect(x + 5.2, 0, 1.2, size);
        ctx.fillRect(x - 2.4, 0, 1.0, size);
      }
    } else if (styleKey === 'gingham') {
      // Soft woven sage-oat gingham check
      ctx.fillStyle = '#f5f2eb';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(118, 136, 114, 0.16)';
      for (let x = 0; x < size; x += 32) ctx.fillRect(x, 0, 16, size);
      ctx.fillStyle = 'rgba(118, 136, 114, 0.15)';
      for (let y = 0; y < size; y += 32) ctx.fillRect(0, y, size, 16);
    } else if (styleKey === 'minimal_check') {
      // Warm stone windowpane linen check
      ctx.fillStyle = '#f0ebe1';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(128, 112, 94, 0.17)';
      for (let x = 0; x < size; x += 48) {
        ctx.fillRect(x, 0, 2.2, size);
        ctx.fillRect(x + 4, 0, 0.9, size);
      }
      for (let y = 0; y < size; y += 48) {
        ctx.fillRect(0, y, size, 2.2);
        ctx.fillRect(0, y + 4, size, 0.9);
      }
    } else {
      ctx.fillStyle = solidColors[styleKey] || '#f4f1ea';
      ctx.fillRect(0, 0, size, size);
      // Subtle heathered linen flecks for warm_oat and nordic_slate
      if (styleKey === 'warm_oat' || styleKey === 'nordic_slate') {
        for (let i = 0; i < 420; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,242,0.08)' : 'rgba(35,30,24,0.06)';
          ctx.fillRect(rng() * size, rng() * size, 3 + rng() * 9, 1.2);
        }
      }
    }

    drawLinenWeaveOverlay(1.0);
    return makeColorTexture(canvas, 2.0, 2.8);
  });
}

// 7. Rug Textures (Bouclé Cream, Geo, Jute, Slate, Terracotta, Check, Olive) — Pure TypedArray DataTexture
let sharedRugNormal = null;
function getSharedRugNormal() {
  if (sharedRugNormal) return sharedRugNormal;
  const size = 256;
  const rng = createRng(3310);
  const gray = new Float32Array(size * size);
  const hi = 168 / 255;
  const lo = 92 / 255;
  for (let y = 0; y < size; y += 2) {
    const r0 = y * size;
    const r1 = (y + 1) * size;
    for (let x = 0; x < size; x += 2) {
      const hv = rng() > 0.5 ? hi : lo;
      gray[r0 + x] = hv;
      gray[r0 + x + 1] = hv;
      gray[r1 + x] = hv;
      gray[r1 + x + 1] = hv;
    }
  }
  sharedRugNormal = grayBufferToNormalTexture(gray, size, size, 1.85, 2, 2);
  sharedRugNormal.userData = { shared: true };
  return sharedRugNormal;
}

export function makeRugPBR(styleKey = 'cream') {
  return getCached(`rug_${styleKey}`, () => {
    const size = 256;
    const rng = createRng(3310);
    const baseMap = {
      cream:      [0xeb, 0xe6, 0xdc],
      geo:        [0xe7, 0xe3, 0xda],
      jute:       [0xc6, 0xad, 0x86],
      slate:      [0x47, 0x55, 0x69],
      terracotta: [0xb8, 0x6a, 0x4f],
      check:      [0xec, 0xe6, 0xdb],
      olive:      [0x6b, 0x7c, 0x64]
    };
    const [br, bg, bb] = baseMap[styleKey] || baseMap.cream;
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = br;
      data[i + 1] = bg;
      data[i + 2] = bb;
      data[i + 3] = 255;
    }

    if (styleKey === 'geo' || styleKey === 'terracotta' || styleKey === 'olive') {
      const mask = new Uint8Array(size * size);
      const fillRectStroke = (x0, y0, x1, y1, lw) => {
        const half = Math.floor(lw / 2);
        for (let t = -half; t <= half; t++) {
          const yt = y0 + t, yb = y1 + t;
          if (yt >= 0 && yt < size) for (let x = Math.max(0, x0 - half); x <= Math.min(size - 1, x1 + half); x++) mask[yt * size + x] = 1;
          if (yb >= 0 && yb < size) for (let x = Math.max(0, x0 - half); x <= Math.min(size - 1, x1 + half); x++) mask[yb * size + x] = 1;
          const xl = x0 + t, xr = x1 + t;
          if (xl >= 0 && xl < size) for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) mask[y * size + xl] = 1;
          if (xr >= 0 && xr < size) for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) mask[y * size + xr] = 1;
        }
      };
      if (styleKey === 'geo') {
        for (let i = 0; i < 4; i++) {
          const m = 24 + i * 26;
          fillRectStroke(m, m, size - m, size - m, 3);
        }
        const mid = size >> 1;
        for (let t = -1; t <= 1; t++) {
          for (let k = 0; k < size; k++) {
            mask[(mid + t) * size + k] = 1;
            mask[k * size + (mid + t)] = 1;
          }
        }
      } else {
        fillRectStroke(18, 18, size - 18, size - 18, 5);
        fillRectStroke(34, 34, size - 34, size - 34, 2);
      }
      const alpha = styleKey === 'geo' ? 0.34 : 0.28;
      const invA = 1 - alpha;
      const sr = styleKey === 'terracotta' ? 245 : (styleKey === 'olive' ? 236 : 55);
      const sg = styleKey === 'terracotta' ? 236 : (styleKey === 'olive' ? 232 : 65);
      const sb = styleKey === 'terracotta' ? 220 : (styleKey === 'olive' ? 218 : 81);
      for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue;
        const p = i << 2;
        data[p]     = (data[p] * invA + sr * alpha + 0.5) | 0;
        data[p + 1] = (data[p + 1] * invA + sg * alpha + 0.5) | 0;
        data[p + 2] = (data[p + 2] * invA + sb * alpha + 0.5) | 0;
      }
    } else if (styleKey === 'check') {
      const cell = size >> 2;
      for (let y = 0; y < size; y++) {
        const cy = (y / cell) | 0;
        const row = y * size;
        for (let x = 0; x < size; x++) {
          const cx = (x / cell) | 0;
          if (((cx + cy) & 1) === 1) {
            const p = (row + x) << 2;
            data[p] = 0x58;
            data[p + 1] = 0x4f;
            data[p + 2] = 0x46;
          }
        }
      }
    }

    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const delta = rng() > 0.5 ? 12 : -10;
        for (let dy = 0; dy < 2; dy++) {
          const row = (y + dy) * size;
          for (let dx = 0; dx < 2; dx++) {
            const idx = (row + x + dx) << 2;
            data[idx]     = Math.max(0, Math.min(255, data[idx] + delta));
            data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1] + delta));
            data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2] + delta));
          }
        }
      }
    }

    const mapTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.flipY = true;
    mapTex.wrapS = mapTex.wrapT = THREE.RepeatWrapping;
    mapTex.repeat.set(2, 2);
    mapTex.generateMipmaps = true;
    mapTex.minFilter = THREE.LinearMipmapLinearFilter;
    mapTex.magFilter = THREE.LinearFilter;
    mapTex.anisotropy = 4;
    mapTex.needsUpdate = true;

    return {
      map: mapTex,
      normalMap: getSharedRugNormal()
    };
  });
}

// 8. Framed Wall Art Styles (Memoized, portrait or wide panoramic triptych)
export function makeWallArtTexture(styleKey = 'bauhaus', wide = false) {
  return getCached(`art_${styleKey}_${wide ? 'w' : 'p'}`, () => {
    const w = wide ? 768 : 384;
    const h = wide ? 304 : 525;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#f7f4ed';
    ctx.fillRect(0, 0, w, h);

    const drawSingle = (ox, oy, pw, ph, variant) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.beginPath();
      ctx.rect(0, 0, pw, ph);
      ctx.clip();

      if (styleKey === 'bauhaus') {
        ctx.fillStyle = '#f5f1e6';
        ctx.fillRect(0, 0, pw, ph);
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(pw * (variant === 1 ? 0.48 : 0.5), ph * 0.36, Math.min(pw, ph) * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = variant === 2 ? '#2b4c7e' : '#c86d51';
        ctx.fillRect(pw * 0.18, ph * 0.54, pw * 0.64, ph * 0.24);
        ctx.fillStyle = '#d9a441';
        ctx.beginPath();
        ctx.arc(pw * (variant === 0 ? 0.65 : 0.36), ph * 0.62, Math.min(pw, ph) * 0.12, 0, Math.PI * 2);
        ctx.fill();
      } else if (styleKey === 'botanical') {
        ctx.fillStyle = '#eef1ec';
        ctx.fillRect(14, 14, pw - 28, ph - 28);
        ctx.strokeStyle = '#2d4436';
        ctx.lineWidth = Math.max(3, pw * 0.015);
        ctx.beginPath();
        ctx.moveTo(pw * 0.5, ph * 0.86);
        ctx.quadraticCurveTo(pw * (0.44 + variant * 0.04), ph * 0.5, pw * 0.54, ph * 0.18);
        ctx.stroke();
        ctx.fillStyle = variant === 1 ? '#4a6b54' : '#3b5d47';
        for (let i = 0; i < 6; i++) {
          const y = ph * (0.28 + i * 0.085);
          const dir = i % 2 === 0 ? 1 : -1;
          ctx.save();
          ctx.translate(pw * 0.5, y);
          ctx.rotate(dir * 0.55);
          ctx.beginPath();
          ctx.ellipse(dir * pw * 0.10, 0, pw * 0.11, ph * 0.035, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (styleKey === 'vinyl') {
        ctx.fillStyle = '#16181f';
        ctx.fillRect(0, 0, pw, ph);
        ctx.fillStyle = variant === 1 ? '#38bdf8' : (variant === 2 ? '#a855f7' : '#e11d48');
        ctx.fillRect(16, 16, pw - 32, ph * 0.40);
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(pw * 0.5, ph * 0.66, Math.min(pw, ph) * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1.4;
        const maxR = Math.min(pw, ph) * 0.23;
        for (let r = maxR * 0.35; r < maxR; r += 8) {
          ctx.beginPath();
          ctx.arc(pw * 0.5, ph * 0.66, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(pw * 0.5, ph * 0.66, maxR * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (styleKey === 'japanese') {
        ctx.fillStyle = '#f4efe4';
        ctx.fillRect(0, 0, pw, ph);
        ctx.fillStyle = '#b9583f';
        ctx.beginPath();
        ctx.arc(pw * (0.48 + variant * 0.06), ph * 0.36, Math.min(pw, ph) * 0.19, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#272a2e';
        ctx.beginPath();
        ctx.moveTo(0, ph);
        ctx.quadraticCurveTo(pw * 0.35, ph * (0.58 - variant * 0.04), pw * 0.72, ph * 0.72);
        ctx.quadraticCurveTo(pw * 0.88, ph * 0.78, pw, ph * 0.66);
        ctx.lineTo(pw, ph);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#474c52';
        ctx.fillRect(pw * 0.16, ph * 0.16, 4, ph * 0.24);
      } else if (styleKey === 'music') {
        ctx.fillStyle = '#12151e';
        ctx.fillRect(0, 0, pw, ph);
        const cols = ['#38bdf8', '#818cf8', '#f472b6', '#fbbf24'];
        const bars = 12;
        const bw = (pw - 44) / bars;
        for (let b = 0; b < bars; b++) {
          const bh = ph * (0.20 + Math.abs(Math.sin((b + variant * 3) * 0.7)) * 0.56);
          ctx.fillStyle = cols[(b + variant) % cols.length];
          ctx.fillRect(22 + b * bw + 2, (ph - bh) * 0.5, Math.max(3, bw - 5), bh);
        }
      } else if (styleKey === 'nordic_arch') {
        ctx.fillStyle = '#f1ece2';
        ctx.fillRect(0, 0, pw, ph);
        ctx.fillStyle = variant === 1 ? '#8ca189' : '#c87d5e';
        ctx.beginPath();
        ctx.arc(pw * 0.5, ph * 0.48, Math.min(pw, ph) * 0.26, Math.PI, 0);
        ctx.lineTo(pw * 0.5 + Math.min(pw, ph) * 0.26, ph * 0.82);
        ctx.lineTo(pw * 0.5 - Math.min(pw, ph) * 0.26, ph * 0.82);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#2a303a';
        ctx.beginPath();
        ctx.arc(pw * 0.62, ph * 0.28, Math.min(pw, ph) * 0.08, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 'horizon'
        ctx.fillStyle = '#dfd6c8';
        ctx.fillRect(16, 16, pw - 32, ph - 32);
        ctx.fillStyle = '#27272a';
        ctx.beginPath();
        ctx.arc(pw * 0.5, ph * 0.45, Math.min(pw, ph) * 0.22, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = variant === 1 ? '#6e7f6b' : '#8b5e3c';
        ctx.fillRect(pw * 0.22, ph * 0.48, pw * 0.56, ph * 0.28);
      }
      ctx.restore();
    };

    if (wide) {
      // Clean triptych matte layout (3 curated frames in 1 wide canvas)
      ctx.fillStyle = '#eae5dc';
      ctx.fillRect(0, 0, w, h);
      const pad = 18;
      const gap = 16;
      const panelW = (w - pad * 2 - gap * 2) / 3;
      const panelH = h - pad * 2;
      for (let i = 0; i < 3; i++) {
        const px = pad + i * (panelW + gap);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 4, pad - 4, panelW + 8, panelH + 8);
        drawSingle(px, pad, panelW, panelH, i);
      }
    } else {
      drawSingle(0, 0, w, h, 0);
    }

    return makeColorTexture(c, 1, 1);
  });
}

// 9. Realistic Monitor Screen Wallpaper (primary | secondary DAW/Mixer | ultrawide 21:9)
export function makeMonitorScreenTexture(variant = 'primary') {
  const key = variant === 'primary' ? 'monitor_screen' : `monitor_screen_${variant}`;
  return getCached(key, () => {
    const isUltra = variant === 'ultrawide';
    const w = isUltra ? 560 : 384;
    const h = 216;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    if (variant === 'secondary') {
      // Dark DAW / Audio Session + Terminal split screen
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#0b1120');
      g.addColorStop(1, '#171c2e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Top DAW toolbar
      ctx.fillStyle = '#1e2436';
      ctx.fillRect(10, 10, w - 20, 18);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(18, 15, 22, 8);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(46, 15, 10, 8);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(62, 15, 36, 8);

      // 5 colorful audio/MIDI tracks with waveform bars
      const trackCols = ['#38bdf8', '#a78bfa', '#34d399', '#fb7185', '#fbbf24'];
      for (let t = 0; t < 5; t++) {
        const ty = 34 + t * 24;
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
        ctx.fillRect(10, ty, 58, 20);
        ctx.fillStyle = trackCols[t];
        ctx.fillRect(10, ty, 4, 20);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(72, ty, w - 82, 20);

        // Audio clip blocks
        ctx.fillStyle = trackCols[t];
        ctx.globalAlpha = 0.28;
        ctx.fillRect(80 + (t % 3) * 28, ty + 2, 118 + (t % 2) * 44, 16);
        ctx.fillRect(245 + (t % 2) * 18, ty + 2, 92, 16);
        ctx.globalAlpha = 0.85;
        for (let x = 84 + (t % 3) * 28; x < 194 + (t % 2) * 44; x += 4) {
          const amp = 2 + Math.abs(Math.sin(x * 0.17 + t * 1.3)) * 10;
          ctx.fillRect(x, ty + 10 - amp * 0.5, 2, amp);
        }
        ctx.globalAlpha = 1.0;
      }

      // Bottom mixer faders
      ctx.fillStyle = '#131826';
      ctx.fillRect(10, 158, w - 20, 40);
      for (let ch = 0; ch < 10; ch++) {
        const cx = 24 + ch * 34;
        ctx.fillStyle = '#293247';
        ctx.fillRect(cx, 164, 5, 28);
        const lv = 8 + ((ch * 7) % 16);
        ctx.fillStyle = ch % 3 === 0 ? '#34d399' : '#38bdf8';
        ctx.fillRect(cx, 192 - lv, 5, lv);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(cx - 3, 188 - lv, 11, 3.5);
      }

      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
      ctx.fillRect(0, h - 14, w, 14);
      return makeColorTexture(c, 1, 1);
    }

    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#0f0c12');
    g.addColorStop(0.55, '#1e141b');
    g.addColorStop(1, '#450a0a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(239, 68, 68, 0.20)';
    ctx.beginPath();
    ctx.ellipse(w * 0.68, h * 0.42, isUltra ? 185 : 120, 66, -0.25, 0, Math.PI * 2);
    ctx.fill();

    if (isUltra) {
      // 21:9 split workspace: Left code IDE + Right live audio/3D preview
      ctx.fillStyle = 'rgba(18, 13, 18, 0.88)';
      ctx.fillRect(20, 18, 250, h - 48);
      ctx.fillStyle = 'rgba(18, 13, 18, 0.82)';
      ctx.fillRect(284, 18, 256, h - 48);

      const codeCols = ['rgba(248,113,113,0.62)', 'rgba(251,146,60,0.52)', 'rgba(148,163,184,0.42)', 'rgba(244,63,94,0.52)'];
      for (let r = 0; r < 10; r++) {
        ctx.fillStyle = codeCols[r % codeCols.length];
        ctx.fillRect(36 + (r % 3) * 12, 34 + r * 14, 72 + ((r * 41) % 126), 4.5);
      }

      // Right pane: spectrum & timeline
      const barCols = ['#ef4444', '#f87171', '#fb923c', '#f43f5e'];
      for (let b = 0; b < 22; b++) {
        const bh = 18 + Math.abs(Math.sin(b * 0.55)) * 78;
        ctx.fillStyle = barCols[b % barCols.length];
        ctx.globalAlpha = 0.72;
        ctx.fillRect(302 + b * 10, 138 - bh, 6, bh);
      }
      ctx.globalAlpha = 1.0;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.fillRect(302, 152, 220, 18);
    } else {
      ctx.fillStyle = 'rgba(16, 12, 16, 0.86)';
      ctx.fillRect(27, 21, w - 98, h - 58);
      ctx.fillStyle = 'rgba(248, 113, 113, 0.36)';
      ctx.fillRect(27, 21, w - 98, 2.5);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      for (let r = 0; r < 8; r++) {
        ctx.fillRect(43, 39 + r * 13.5, 68 + ((r * 35) % 120), 4.5);
      }
    }

    ctx.fillStyle = 'rgba(10, 6, 8, 0.76)';
    ctx.fillRect(0, h - 16, w, 16);

    return makeColorTexture(c, 1, 1);
  });
}

// 10. Breathable Chair Mesh Texture
export function makeChairMeshTexture() {
  return getCached('chair_mesh', () => {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#181a20';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#090a0d';
    for (let y = 0; y < size; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 4); x < size; x += 8) {
        ctx.beginPath();
        ctx.arc(x, y, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return makeColorTexture(c, 8, 8);
  });
}

// 11. Ceiling Light Soft Halo Gradient Texture
export function makeCeilingHaloTexture() {
  return getCached('ceiling_halo', () => {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 9, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 253, 244, 0.62)');
    g.addColorStop(0.28, 'rgba(255, 250, 236, 0.24)');
    g.addColorStop(0.65, 'rgba(255, 248, 230, 0.06)');
    g.addColorStop(1, 'rgba(255, 248, 230, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

// 12. Soft Floor Contact Shadow Texture
export function makeSoftContactShadowTexture() {
  return getCached('contact_shadow', () => {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(12,18,32,0.44)');
    g.addColorStop(0.6, 'rgba(12,18,32,0.16)');
    g.addColorStop(1, 'rgba(12,18,32,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  });
}

// 13. Mabe AC Front Panel Texture
export function makeMabeFrontTexture() {
  return getCached('mabe_front', () => {
    const w = 384, h = 120;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.75, '#f4f6f9');
    g.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(12, h * 0.72);
    ctx.lineTo(w - 12, h * 0.72);
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 16px Inter, sans-serif';
    ctx.fillText('mabe', 26, h * 0.62);
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(w - 32, h * 0.60, 4.5, 0, Math.PI * 2);
    ctx.fill();
    return makeColorTexture(canvas, 1, 1);
  });
}

// 14. Piano Keys Texture
export function makePianoKeysTexture() {
  return getCached('piano_keys', () => {
    const w = 512, h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const whiteCount = 36;
    const kw = w / whiteCount;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= whiteCount; i++) {
      ctx.beginPath();
      ctx.moveTo(i * kw, 0);
      ctx.lineTo(i * kw, h);
      ctx.stroke();
    }
    const pattern = [1, 1, 0, 1, 1, 1, 0];
    ctx.fillStyle = '#111318';
    for (let i = 0; i < whiteCount - 1; i++) {
      if (pattern[i % 7]) {
        ctx.fillRect((i + 0.67) * kw, 0, kw * 0.65, h * 0.62);
      }
    }
    return makeColorTexture(canvas, 1, 1);
  });
}

// -----------------------------------------------------------------------------
// FASE 1: TALLER DE SUPERFICIES Y PINTURA CREATIVA (Walls, Floors, Closet)
// -----------------------------------------------------------------------------
const CREATIVE_WALL_CACHE = new Map();
const CREATIVE_WALL_CACHE_MAX = 32;

function clamp01(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

function parseHexRgb(hex, fallback = [255, 255, 255]) {
  if (typeof hex !== 'string') return fallback.slice();
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return fallback.slice();
}

function rgbCss(r, g, b, a = 1) {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a >= 1 ? `rgb(${cr},${cg},${cb})` : `rgba(${cr},${cg},${cb},${a})`;
}

function mixRgb(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];
}

let sharedLimewashNormal = null;
function getLimewashNormalMap() {
  if (sharedLimewashNormal) return sharedLimewashNormal;
  const size = 256;
  const rng = createRng(4419);
  const gray = new Float32Array(size * size);

  // Broad crisscrossing limewash brush ridges + fine mineral grain
  for (let y = 0; y < size; y++) {
    const row = y * size;
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      const waveA = Math.sin(nx * 2 + ny * 3) * 0.14;
      const waveB = Math.cos(nx * 4 - ny * 2) * 0.11;
      const waveC = Math.sin(nx * 7 + ny * 5) * 0.06;
      const grain = (rng() - 0.5) * 0.08;
      gray[row + x] = clamp01(0.5 + waveA + waveB + waveC + grain);
    }
  }
  sharedLimewashNormal = grayBufferToNormalTexture(gray, size, size, 0.72, 2, 2);
  sharedLimewashNormal.userData = { shared: true };
  return sharedLimewashNormal;
}

function overlayPlasterTexture(ctx, size, rng, subtlePatches = false) {
  const cloudCount = subtlePatches ? 52 : 30;
  for (let i = 0; i < cloudCount; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 22 + rng() * 76;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    const lighter = rng() > 0.48;
    g.addColorStop(0, lighter ? 'rgba(255,255,255,0.065)' : 'rgba(18,22,28,0.042)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Subtle top/bottom architectural contact shading
  const aoV = ctx.createLinearGradient(0, 0, 0, size);
  aoV.addColorStop(0, 'rgba(20,24,32,0.045)');
  aoV.addColorStop(0.07, 'rgba(20,24,32,0)');
  aoV.addColorStop(0.93, 'rgba(20,24,32,0)');
  aoV.addColorStop(1, 'rgba(20,24,32,0.055)');
  ctx.fillStyle = aoV;
  ctx.fillRect(0, 0, size, size);
}

// 15. Creative Wall Finishes (solid, bicolor, arch, limewash, stripes)
export function makeCreativeWallPBR(opts = {}) {
  const cfg = {
    style: opts.style || 'solid',
    color: opts.color || '#ffffff',
    accentColor: opts.accentColor || '#c87d5e',
    splitHeightPct: Number(clamp01(opts.splitHeightPct ?? 0.48, 0.08, 0.92).toFixed(3)),
    archWidthPct: Number(clamp01(opts.archWidthPct ?? 0.56, 0.18, 0.92).toFixed(3)),
    archHeightPct: Number(clamp01(opts.archHeightPct ?? 0.78, 0.25, 0.96).toFixed(3)),
    subtlePatches: !!opts.subtlePatches
  };

  const cacheKey = JSON.stringify(cfg);
  if (CREATIVE_WALL_CACHE.has(cacheKey)) {
    const hit = CREATIVE_WALL_CACHE.get(cacheKey);
    // Refresh LRU order
    CREATIVE_WALL_CACHE.delete(cacheKey);
    CREATIVE_WALL_CACHE.set(cacheKey, hit);
    return hit;
  }

  const size = cfg.style === 'solid' ? 256 : 512;
  const cDiff = document.createElement('canvas');
  cDiff.width = cDiff.height = size;
  const ctx = cDiff.getContext('2d');
  const rng = createRng(cfg.subtlePatches ? 9041 : 5041);

  const baseRgb = parseHexRgb(cfg.color, [255, 255, 255]);
  const accentRgb = parseHexRgb(cfg.accentColor, [200, 125, 94]);

  ctx.fillStyle = rgbCss(baseRgb[0], baseRgb[1], baseRgb[2]);
  ctx.fillRect(0, 0, size, size);

  let normalMap = getPlasterNormalMap();
  let repX = 1;
  let repY = 1;

  if (cfg.style === 'bicolor') {
    // Three.js BoxGeometry UV v=0 is bottom, v=1 is top; Canvas2D y=0 is top, y=H is bottom
    const splitY = Math.round(size * (1 - cfg.splitHeightPct));
    ctx.fillStyle = rgbCss(accentRgb[0], accentRgb[1], accentRgb[2]);
    ctx.fillRect(0, splitY, size, size - splitY);

    // Subtle crisp painter's-tape edge micro-contrast
    const edgeGrad = ctx.createLinearGradient(0, splitY - 2, 0, splitY + 3);
    edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
    edgeGrad.addColorStop(0.45, 'rgba(0,0,0,0.06)');
    edgeGrad.addColorStop(0.55, 'rgba(255,255,255,0.05)');
    edgeGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, splitY - 2, size, 5);

    overlayPlasterTexture(ctx, size, rng, cfg.subtlePatches);
  } else if (cfg.style === 'arch') {
    const cx = size * 0.5;
    const rad = Math.max(24, (size * cfg.archWidthPct) * 0.5);
    const topY = size * (1 - cfg.archHeightPct);
    const arcCenterY = Math.min(size - 6, topY + rad);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - rad, size);
    ctx.lineTo(cx - rad, arcCenterY);
    ctx.arc(cx, arcCenterY, rad, Math.PI, 0, false);
    ctx.lineTo(cx + rad, size);
    ctx.closePath();

    // Gentle matte paint feathering along the arch contour
    ctx.shadowColor = rgbCss(accentRgb[0], accentRgb[1], accentRgb[2], 0.45);
    ctx.shadowBlur = 2.0;
    ctx.fillStyle = rgbCss(accentRgb[0], accentRgb[1], accentRgb[2]);
    ctx.fill();
    ctx.restore();

    // Subtle matte organic variation inside the arch
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - rad, size);
    ctx.lineTo(cx - rad, arcCenterY);
    ctx.arc(cx, arcCenterY, rad, Math.PI, 0, false);
    ctx.lineTo(cx + rad, size);
    ctx.closePath();
    ctx.clip();
    for (let i = 0; i < 22; i++) {
      const x = cx - rad + rng() * rad * 2;
      const y = topY + rng() * (size - topY);
      const r = 20 + rng() * 58;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();

    overlayPlasterTexture(ctx, size, rng, cfg.subtlePatches);
  } else if (cfg.style === 'limewash') {
    const warmHi = [baseRgb[0] + 20, baseRgb[1] + 17, baseRgb[2] + 11];
    const coolLo = [baseRgb[0] - 18, baseRgb[1] - 15, baseRgb[2] - 11];
    const deepLo = [baseRgb[0] - 28, baseRgb[1] - 24, baseRgb[2] - 20];

    // Seamless wrapped mineral limewash clouds
    for (let i = 0; i < 95; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 34 + rng() * 96;
      const mode = i % 3;
      const col = mode === 0 ? warmHi : (mode === 1 ? coolLo : deepLo);
      const alpha = mode === 2 ? 0.11 : 0.16;

      for (let ox = -size; ox <= size; ox += size) {
        if (x + ox + rad < 0 || x + ox - rad > size) continue;
        for (let oy = -size; oy <= size; oy += size) {
          if (y + oy + rad < 0 || y + oy - rad > size) continue;
          const g = ctx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, rad);
          g.addColorStop(0, rgbCss(col[0], col[1], col[2], alpha));
          g.addColorStop(1, rgbCss(col[0], col[1], col[2], 0));
          ctx.fillStyle = g;
          ctx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
        }
      }
    }

    // Broad crisscrossing limewash brush sweeps
    ctx.lineCap = 'round';
    for (let s = 0; s < 64; s++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 46 + rng() * 110;
      const ang = (rng() - 0.5) * 1.4 + (s % 2 === 0 ? 0.35 : -0.35);
      const lighter = s % 2 === 0;
      const col = lighter ? warmHi : coolLo;
      ctx.strokeStyle = rgbCss(col[0], col[1], col[2], 0.085);
      ctx.lineWidth = 10 + rng() * 20;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(ang) * len * 0.5, y - Math.sin(ang) * len * 0.5);
      ctx.lineTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5);
      ctx.stroke();
    }

    normalMap = getLimewashNormalMap();
  } else if (cfg.style === 'stripes') {
    // Refined Scandinavian designer stripes (softened contrast + subtle linen weave)
    const stripeCount = 16;
    const sw = size / stripeCount;
    const softAccent = mixRgb(baseRgb, accentRgb, 0.44);
    const pinLine = mixRgb(baseRgb, accentRgb, 0.22);

    for (let i = 0; i < stripeCount; i++) {
      if (i % 2 === 1) {
        ctx.fillStyle = rgbCss(softAccent[0], softAccent[1], softAccent[2]);
        ctx.fillRect(i * sw, 0, sw, size);
        // Subtle vertical woven paper/paint edges
        ctx.fillStyle = rgbCss(pinLine[0], pinLine[1], pinLine[2], 0.45);
        ctx.fillRect(i * sw, 0, 1.2, size);
        ctx.fillRect((i + 1) * sw - 1.2, 0, 1.2, size);
      }
    }

    // Delicate vertical Scandinavian wallpaper fiber lines
    for (let i = 0; i < 240; i++) {
      const x = rng() * size;
      const y = rng() * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(20,24,30,0.032)';
      ctx.fillRect(x, y, 1.2, 18 + rng() * 52);
    }

    overlayPlasterTexture(ctx, size, rng, cfg.subtlePatches);
  } else {
    // 'solid' matte architectural plaster tinted cleanly to cfg.color
    overlayPlasterTexture(ctx, size, rng, cfg.subtlePatches);
  }

  const map = makeColorTexture(cDiff, repX, repY);
  map.userData = { ...(map.userData || {}), shared: true };

  const result = { map, normalMap };
  CREATIVE_WALL_CACHE.set(cacheKey, result);

  // Evict oldest entry when cache exceeds cap
  if (CREATIVE_WALL_CACHE.size > CREATIVE_WALL_CACHE_MAX) {
    const oldestKey = CREATIVE_WALL_CACHE.keys().next().value;
    const evicted = CREATIVE_WALL_CACHE.get(oldestKey);
    CREATIVE_WALL_CACHE.delete(oldestKey);
    if (evicted && evicted.map) {
      evicted.map.dispose();
    }
  }

  return result;
}

// Helper for realistic staggered wood/SPC planks (120 x 120 cm world-scale tile)
function buildStaggeredPlankFloorPBR(palette, grainRgba, bevelColor, roughRange, seed) {
  const size = 512;
  const rng = createRng(seed);

  const cDiff = document.createElement('canvas');
  cDiff.width = cDiff.height = size;
  const ctx = cDiff.getContext('2d');

  const cHeight = document.createElement('canvas');
  cHeight.width = cHeight.height = size;
  const hCtx = cHeight.getContext('2d', { willReadFrequently: true });

  const cRough = document.createElement('canvas');
  cRough.width = cRough.height = size;
  const rCtx = cRough.getContext('2d');

  const rows = 6; // 6 planks across 120 cm = 20 cm wide planks
  const plankH = size / rows;
  const staggerFracs = [0.0, 0.35, 0.72, 0.18, 0.56, 0.85];

  hCtx.fillStyle = '#dcdcdc';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = rgbCss(roughRange[0], roughRange[0], roughRange[0]);
  rCtx.fillRect(0, 0, size, size);

  const drawPlankSegment = (px, py, pw, ph, pIdx) => {
    const baseHex = palette[pIdx % palette.length];
    const baseRgb = parseHexRgb(baseHex, [196, 165, 130]);
    const toneShift = (rng() - 0.5) * 14;
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, pw, ph);
    ctx.clip();

    ctx.fillStyle = rgbCss(baseRgb[0] + toneShift, baseRgb[1] + toneShift * 0.9, baseRgb[2] + toneShift * 0.8);
    ctx.fillRect(px, py, pw, ph);

    // Subtle roughness variation per plank
    const rVal = roughRange[0] + rng() * (roughRange[1] - roughRange[0]);
    rCtx.fillStyle = rgbCss(rVal, rVal, rVal);
    rCtx.fillRect(px, py, pw, ph);

    // Fine longitudinal wood fibers
    for (let y = py; y < py + ph; y += 2) {
      const delta = (rng() - 0.5) * 0.13;
      ctx.fillStyle = delta > 0 ? `rgba(255,248,235,${delta})` : `rgba(24,14,6,${-delta})`;
      ctx.fillRect(px, y, pw, 1.5);
    }

    // Flowing cathedral grain ribbons
    ctx.strokeStyle = grainRgba;
    for (let g = 0; g < 6; g++) {
      ctx.lineWidth = 0.8 + rng() * 1.4;
      const gy0 = py + (g + 0.5) * (ph / 6);
      const phase = rng() * Math.PI * 2;
      const amp = 2.2 + rng() * 4.5;
      ctx.beginPath();
      ctx.moveTo(px, gy0);
      for (let x = 0; x <= pw; x += 24) {
        ctx.lineTo(px + x, gy0 + Math.sin(x * 0.018 + phase) * amp);
      }
      ctx.stroke();

      hCtx.strokeStyle = 'rgba(180,180,180,0.35)';
      hCtx.lineWidth = 1.0;
      hCtx.beginPath();
      hCtx.moveTo(px, gy0);
      for (let x = 0; x <= pw; x += 24) {
        hCtx.lineTo(px + x, gy0 + Math.sin(x * 0.018 + phase) * amp);
      }
      hCtx.stroke();
    }

    ctx.restore();
  };

  for (let r = 0; r < rows; r++) {
    const py = r * plankH;
    const splitX = Math.round(staggerFracs[r % staggerFracs.length] * size);
    const pA = r * 2;
    const pB = r * 2 + 1;

    if (splitX > 2) {
      drawPlankSegment(0, py, splitX, plankH, pA);
      drawPlankSegment(splitX, py, size - splitX, plankH, pB);
    } else {
      drawPlankSegment(0, py, size, plankH, pA);
    }

    // Horizontal V-bevel seam between rows
    ctx.fillStyle = bevelColor;
    ctx.fillRect(0, py, size, 1.8);
    hCtx.fillStyle = '#4a4a4a';
    hCtx.fillRect(0, py - 1, size, 3.2);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, py, size, 2.2);

    // Vertical end-joint seam
    ctx.fillStyle = bevelColor;
    ctx.fillRect(splitX, py, 1.6, plankH);
    hCtx.fillStyle = '#525252';
    hCtx.fillRect(splitX - 1, py, 2.8, plankH);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(splitX, py, 2.0, plankH);
  }

  const rep = 1 / 120; // 120 x 120 cm tile matching floorGeo cm UVs
  return {
    map: makeColorTexture(cDiff, rep, rep),
    normalMap: heightCanvasToNormalTexture(cHeight, 1.85, rep, rep),
    roughnessMap: makeLinearDataTexture(cRough, rep, rep)
  };
}

// 16. Alternative Floor Styles (porcelain, spc_oak, spc_walnut, herringbone, microcement)
export function makeAlternativeFloorPBR(styleKey = 'porcelain') {
  if (styleKey === 'porcelain') {
    return makePorcelainTilePBR();
  }

  return getCached(`floor_alt_${styleKey}`, () => {
    if (styleKey === 'spc_oak') {
      return buildStaggeredPlankFloorPBR(
        ['#d2b690', '#c9aa82', '#d8bf9b', '#c2a279', '#cfb28b'],
        'rgba(82, 54, 28, 0.16)',
        'rgba(78, 56, 34, 0.55)',
        [132, 166],
        5101
      );
    }

    if (styleKey === 'spc_walnut') {
      return buildStaggeredPlankFloorPBR(
        ['#624532', '#563c2a', '#6e4e38', '#4d3525', '#684a35'],
        'rgba(22, 12, 6, 0.24)',
        'rgba(24, 15, 9, 0.68)',
        [108, 144],
        5209
      );
    }

    if (styleKey === 'herringbone') {
      const size = 512;
      const u = 32; // 16 cells across 512 px -> 7.5 cm wide x 30 cm long planks at 1/120 scale
      const k = 4;  // 1:4 plank aspect ratio, exact periodic tiling with period 2k = 8 cells
      const N = size / u; // 16 = 2 * 2k -> 100% seamless wrap
      const period = 2 * k;

      const cDiff = document.createElement('canvas');
      cDiff.width = cDiff.height = size;
      const ctx = cDiff.getContext('2d');

      const cHeight = document.createElement('canvas');
      cHeight.width = cHeight.height = size;
      const hCtx = cHeight.getContext('2d', { willReadFrequently: true });

      const cRough = document.createElement('canvas');
      cRough.width = cRough.height = size;
      const rCtx = cRough.getContext('2d');

      ctx.fillStyle = '#c8a981';
      ctx.fillRect(0, 0, size, size);
      hCtx.fillStyle = '#dcdcdc';
      hCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#8c8c8c';
      rCtx.fillRect(0, 0, size, size);

      const oakPalette = ['#d2b58e', '#c6a57c', '#d8be99', '#be9c73', '#ccb088', '#c3a279'];

      const drawHerringbonePlank = (gx, gy, horizontal) => {
        // Deterministic periodic hash so planks crossing canvas border match identically
        const wx = ((gx % N) + N) % N;
        const wy = ((gy % N) + N) % N;
        const hash = (wx * 73 + wy * 151 + (horizontal ? 17 : 41)) >>> 0;
        const prng = createRng(hash + 881);

        const x = gx * u;
        const y = gy * u;
        const w = horizontal ? k * u : u;
        const h = horizontal ? u : k * u;

        const baseRgb = parseHexRgb(oakPalette[hash % oakPalette.length], [204, 174, 134]);
        const shift = (prng() - 0.5) * 16;

        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();

        ctx.fillStyle = rgbCss(baseRgb[0] + shift, baseRgb[1] + shift * 0.9, baseRgb[2] + shift * 0.8);
        ctx.fillRect(x, y, w, h);

        // Directional grain along the plank's long axis
        const lines = 7;
        for (let i = 0; i < lines; i++) {
          const alpha = 0.07 + prng() * 0.08;
          ctx.fillStyle = i % 2 === 0 ? `rgba(74,48,24,${alpha})` : `rgba(255,246,232,${alpha * 0.7})`;
          if (horizontal) {
            ctx.fillRect(x, y + (i + 0.3) * (h / lines), w, 1.6);
          } else {
            ctx.fillRect(x + (i + 0.3) * (w / lines), y, 1.6, h);
          }
        }
        ctx.restore();

        // Roughness per plank
        const rVal = Math.round(126 + prng() * 34);
        rCtx.fillStyle = rgbCss(rVal, rVal, rVal);
        rCtx.fillRect(x + 1, y + 1, w - 2, h - 2);

        // Crisp parquet bevel grooves
        ctx.strokeStyle = 'rgba(72, 50, 28, 0.52)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x + 0.8, y + 0.8, w - 1.6, h - 1.6);

        hCtx.strokeStyle = '#4e4e4e';
        hCtx.lineWidth = 2.6;
        hCtx.strokeRect(x + 1.0, y + 1.0, w - 2.0, h - 2.0);

        rCtx.strokeStyle = '#d4d4d4';
        rCtx.lineWidth = 2.0;
        rCtx.strokeRect(x + 0.8, y + 0.8, w - 1.6, h - 1.6);
      };

      for (let gy = -k; gy < N + k; gy++) {
        for (let gx = -k; gx < N + k; gx++) {
          const diag = (((gx - gy) % period) + period) % period;
          if (diag === 0) {
            drawHerringbonePlank(gx, gy, true);
          } else if (diag === period - 1) {
            drawHerringbonePlank(gx, gy, false);
          }
        }
      }

      const rep = 1 / 120;
      return {
        map: makeColorTexture(cDiff, rep, rep),
        normalMap: heightCanvasToNormalTexture(cHeight, 2.0, rep, rep),
        roughnessMap: makeLinearDataTexture(cRough, rep, rep)
      };
    }

    // 'microcement': seamless warm-grey architectural microcement floor
    const size = 512;
    const rng = createRng(6301);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cHeight = document.createElement('canvas');
    cHeight.width = cHeight.height = size;
    const hCtx = cHeight.getContext('2d', { willReadFrequently: true });

    const cRough = document.createElement('canvas');
    cRough.width = cRough.height = size;
    const rCtx = cRough.getContext('2d');

    ctx.fillStyle = '#cac5bd';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#929292'; // soft satin-matte ~0.57
    rCtx.fillRect(0, 0, size, size);

    // Seamless wrapped trowel clouds
    for (let i = 0; i < 85; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 36 + rng() * 98;
      const light = i % 2 === 0;
      for (let ox = -size; ox <= size; ox += size) {
        if (x + ox + rad < 0 || x + ox - rad > size) continue;
        for (let oy = -size; oy <= size; oy += size) {
          if (y + oy + rad < 0 || y + oy - rad > size) continue;
          const g = ctx.createRadialGradient(x + ox, y + oy, 3, x + ox, y + oy, rad);
          g.addColorStop(0, light ? 'rgba(232,228,220,0.22)' : 'rgba(164,158,150,0.18)');
          g.addColorStop(1, 'rgba(202,197,189,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);

          const hg = hCtx.createRadialGradient(x + ox, y + oy, 3, x + ox, y + oy, rad);
          hg.addColorStop(0, light ? 'rgba(155,155,155,0.22)' : 'rgba(104,104,104,0.22)');
          hg.addColorStop(1, 'rgba(128,128,128,0)');
          hCtx.fillStyle = hg;
          hCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);

          const rg = rCtx.createRadialGradient(x + ox, y + oy, 3, x + ox, y + oy, rad);
          rg.addColorStop(0, light ? 'rgba(126,126,126,0.26)' : 'rgba(170,170,170,0.24)');
          rg.addColorStop(1, 'rgba(146,146,146,0)');
          rCtx.fillStyle = rg;
          rCtx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
        }
      }
    }

    // Fine mineral aggregate micro-speckles
    for (let i = 0; i < 420; i++) {
      const x = rng() * size;
      const y = rng() * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(92,88,82,0.10)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    const rep = 1 / 140;
    return {
      map: makeColorTexture(cDiff, rep, rep),
      normalMap: heightCanvasToNormalTexture(cHeight, 0.85, rep, rep),
      roughnessMap: makeLinearDataTexture(cRough, rep, rep)
    };
  });
}

// 17. Built-In Closet Interior Renovation Finishes (travertine, microcement, wood, whitewash)
export function makeClosetInteriorPBR(styleKey = 'travertine', color = '#dfd1bc') {
  if (styleKey === 'travertine') {
    return makeTravertinePBR();
  }
  if (styleKey === 'wood') {
    return makeWoodGrainPBR(color || '#c49a6c', 0.14, 1 / 80, 1 / 80);
  }

  const safeColor = color || (styleKey === 'whitewash' ? '#f4f3ef' : '#ded9d0');
  return getCached(`closet_${styleKey}_${safeColor}`, () => {
    const size = 256;
    const rng = createRng(styleKey === 'whitewash' ? 7911 : 7811);
    const baseRgb = parseHexRgb(safeColor, [224, 218, 208]);

    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cHeight = document.createElement('canvas');
    cHeight.width = cHeight.height = size;
    const hCtx = cHeight.getContext('2d', { willReadFrequently: true });

    const cRough = document.createElement('canvas');
    cRough.width = cRough.height = size;
    const rCtx = cRough.getContext('2d');

    ctx.fillStyle = rgbCss(baseRgb[0], baseRgb[1], baseRgb[2]);
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#888888';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = styleKey === 'whitewash' ? '#7a7a7a' : '#9c9c9c';
    rCtx.fillRect(0, 0, size, size);

    // Organic mineral plaster clouds
    for (let i = 0; i < 48; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 16 + rng() * 52;
      const lighter = i % 2 === 0;
      const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, lighter ? 'rgba(255,255,255,0.14)' : 'rgba(60,55,48,0.09)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const hg = hCtx.createRadialGradient(x, y, 2, x, y, rad);
      hg.addColorStop(0, lighter ? 'rgba(154,154,154,0.22)' : 'rgba(112,112,112,0.22)');
      hg.addColorStop(1, 'rgba(136,136,136,0)');
      hCtx.fillStyle = hg;
      hCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    if (styleKey === 'whitewash') {
      // Faint painted-over travertine masonry joints visible beneath satin paint
      const drawSoftJoints = (context, col, lw) => {
        context.strokeStyle = col;
        context.lineWidth = lw;
        context.strokeRect(1, 1, size / 2 - 2, size / 2 - 2);
        context.strokeRect(size / 2 + 1, 1, size / 2 - 2, size / 2 - 2);
        context.strokeRect(1, size / 2 + 1, size / 2 - 2, size / 2 - 2);
        context.strokeRect(size / 2 + 1, size / 2 + 1, size / 2 - 2, size / 2 - 2);
      };
      drawSoftJoints(ctx, 'rgba(160,158,152,0.22)', 1.5);
      drawSoftJoints(hCtx, 'rgba(92,92,92,0.55)', 2.0);
      drawSoftJoints(rCtx, 'rgba(176,176,176,0.55)', 2.0);
    }

    return {
      map: makeColorTexture(cDiff, 2, 2),
      normalMap: heightCanvasToNormalTexture(cHeight, styleKey === 'whitewash' ? 1.15 : 0.75, 2, 2),
      roughnessMap: makeLinearDataTexture(cRough, 2, 2)
    };
  });
}

// =============================================================================
// LIMINAL REST-OF-HOUSE PHOTOREALISTIC PROCEDURAL PBR TEXTURES
// Calibrated directly to real photographic reference values (AgX / PBR faithful)
// =============================================================================

// 1. Matte Aged Golden-Ochre Venetian Plaster (Sala/Cocina divider — matched to real photos)
export function makeVenetianPlasterOrangePBR(repX = 2.0, repY = 1.6) {
  return getCached(`venetian_ochre_v2|${repX}|${repY}`, () => {
    const size = 512;
    const rng = createRng(7421);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cH = document.createElement('canvas');
    cH.width = cH.height = size;
    const hCtx = cH.getContext('2d', { willReadFrequently: true });

    // Realistic muted golden-ochre / honey-mustard plaster base (zero neon saturation)
    ctx.fillStyle = '#c49d46';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);

    // Broad overlapping two-tone spatula trowel mottling (visual depth, matte faded sheen)
    for (let i = 0; i < 480; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rw = 30 + rng() * 88;
      const rh = 12 + rng() * 34;
      const ang = (rng() - 0.5) * 1.45;
      const lighter = rng() > 0.44;
      const alpha = 0.05 + rng() * 0.09;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = lighter
        ? `rgba(222, 192, 114, ${alpha.toFixed(3)})`
        : `rgba(154, 116, 40, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rw * 0.5, rh * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = lighter ? 'rgba(234,210,142,0.06)' : 'rgba(126,90,28,0.05)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();

      const hv = lighter ? 136 : 120;
      hCtx.save();
      hCtx.translate(x, y);
      hCtx.rotate(ang);
      hCtx.fillStyle = `rgba(${hv},${hv},${hv},0.12)`;
      hCtx.beginPath();
      hCtx.ellipse(0, 0, rw * 0.48, rh * 0.48, 0, 0, Math.PI * 2);
      hCtx.fill();
      hCtx.restore();
    }

    // Subtle mineral limewash speckle
    for (let i = 0; i < 1600; i++) {
      const x = rng() * size;
      const y = rng() * size;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(246,232,196,0.045)' : 'rgba(98,72,22,0.045)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    return {
      map: makeColorTexture(cDiff, repX, repY),
      normalMap: heightCanvasToNormalTexture(cH, 0.42, repX, repY)
    };
  });
}

// 2. Vertical Kitchen Ceramic Wall Tiles (25 cm wide x 40 cm tall — warm pale stone grey)
export function makeKitchenTilePBR(repX = 4, repY = 3) {
  return getCached(`kitchen_tile_28x40_v3|${repX}|${repY}`, () => {
    const w = 512;
    const h = 512;
    const rng = createRng(8812);
    const cDiff = document.createElement('canvas');
    cDiff.width = w;
    cDiff.height = h;
    const ctx = cDiff.getContext('2d');

    const cH = document.createElement('canvas');
    cH.width = w;
    cH.height = h;
    const hCtx = cH.getContext('2d', { willReadFrequently: true });

    const cols = 2;
    const rows = 2;
    const tw = w / cols;
    const th = h / rows;

    ctx.fillStyle = '#aba69e'; // fine realistic grout
    ctx.fillRect(0, 0, w, h);
    hCtx.fillStyle = '#383838';
    hCtx.fillRect(0, 0, w, h);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tw;
        const y = r * th;
        const shade = Math.round((rng() - 0.5) * 5);
        const cr = 222 + shade;
        const cg = 220 + shade;
        const cb = 214 + shade;
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        ctx.fillRect(x + 2, y + 2, tw - 4, th - 4);

        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 2, y + 2, tw - 4, th - 4);
        ctx.clip();
        for (let k = 0; k < 4; k++) {
          const sx = x + rng() * tw;
          const sy = y + rng() * th;
          ctx.strokeStyle = k % 2 === 0 ? 'rgba(182,178,170,0.08)' : 'rgba(248,246,242,0.11)';
          ctx.lineWidth = 10 + rng() * 14;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx - 24, sy + 18);
          ctx.quadraticCurveTo(sx, sy - 6, sx + 28, sy - 20);
          ctx.stroke();
        }
        ctx.restore();

        hCtx.fillStyle = '#e8e8e8';
        hCtx.fillRect(x + 3, y + 3, tw - 6, th - 6);
      }
    }

    return {
      map: makeColorTexture(cDiff, repX, repY),
      normalMap: heightCanvasToNormalTexture(cH, 1.2, repX, repY)
    };
  });
}

// 3. Horizontal Kitchen Decorative Border Tile (Cenefa 7 cm tall x 30 cm wide — matched to real kitchen photos!)
//    Alternating crisp terracotta-rust & dark espresso-olive decorative square medallions on warm beige ceramic
export function makeKitchenCenefaTex(repX = 6) {
  return getCached(`kitchen_cenefa_v2|${repX}`, () => {
    const w = 512;
    const h = 128;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#d5d0c6';
    ctx.fillRect(0, 0, w, h);

    // Subtle top & bottom grout border
    ctx.fillStyle = '#9e9990';
    ctx.fillRect(0, 0, w, 4);
    ctx.fillRect(0, h - 4, w, 4);

    // 8 crisp alternating square tiles across 512 px (matches the rhythmic square mosaic cenefa in reference photos 3 & 4)
    const sqCount = 8;
    const sw = w / sqCount;
    for (let i = 0; i < sqCount; i++) {
      const ox = i * sw;
      ctx.fillStyle = '#b4aea4';
      ctx.fillRect(ox, 4, 2, h - 8);

      const isAccent = i % 2 === 0;
      const isTerracotta = i % 4 === 0;
      const cx = ox + sw * 0.5;
      const cy = h * 0.5;

      if (isAccent) {
        // Framed colored tile square (terracotta red-ochre or deep espresso-olive)
        ctx.fillStyle = isTerracotta ? '#8e402c' : '#3d372f';
        ctx.fillRect(ox + 9, 18, sw - 18, h - 36);

        // Cream inner hairline border
        ctx.strokeStyle = '#dfd8cc';
        ctx.lineWidth = 2;
        ctx.strokeRect(ox + 14, 23, sw - 28, h - 46);

        // Stylized small domestic flower / diamond center motif
        ctx.fillStyle = isTerracotta ? '#d8b482' : '#c69952';
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isTerracotta ? '#5e2317' : '#26211c';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Pale warm-stone spacer square with tiny subtle botanical/geometric dot
        ctx.fillStyle = '#dedad0';
        ctx.fillRect(ox + 6, 14, sw - 12, h - 28);
        ctx.fillStyle = '#7c7163';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 10);
        ctx.lineTo(cx + 8, cy);
        ctx.lineTo(cx, cy + 10);
        ctx.lineTo(cx - 8, cy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#dedad0';
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return makeColorTexture(c, repX, 1);
  });
}

// 4. Antique Olive-Bronze Golden Long-Pile Shag Rug (Matched to real photo 1 & 2)
export function makeGoldenShagRugPBR() {
  return getCached('golden_shag_rug_pbr_v2', () => {
    const size = 512;
    const rng = createRng(5531);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cH = document.createElement('canvas');
    cH.width = cH.height = size;
    const hCtx = cH.getContext('2d', { willReadFrequently: true });

    // Deep earthy shadow backing between shaggy yarn tufts
    ctx.fillStyle = '#4c3a18';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#383838';
    hCtx.fillRect(0, 0, size, size);

    // Desaturated realistic antique-brass / olive-gold / bronze shag yarn strands
    const strands = ['#785e2a', '#8f7236', '#634c1f', '#a68948', '#523e18', '#b59958', '#6e5624'];
    for (let i = 0; i < 9200; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 6 + rng() * 13;
      const ang = rng() * Math.PI * 2;
      const x2 = x + Math.cos(ang) * len;
      const y2 = y + Math.sin(ang) * len;

      ctx.strokeStyle = strands[Math.floor(rng() * strands.length)];
      ctx.lineWidth = 1.2 + rng() * 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const hv = Math.round(90 + rng() * 155);
      hCtx.strokeStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.lineWidth = 1.7;
      hCtx.beginPath();
      hCtx.moveTo(x, y);
      hCtx.lineTo(x2, y2);
      hCtx.stroke();
    }

    return {
      map: makeColorTexture(cDiff, 2.8, 2.2),
      normalMap: heightCanvasToNormalTexture(cH, 2.35, 2.8, 2.2)
    };
  });
}

// 5. Classic Colombian Coastal Rocking Chair Woven Synthetic Fiber (with crisp realistic weave holes)
export function makeWovenCostenaFiberTex() {
  return getCached('woven_costena_fiber_v2', () => {
    const size = 256;
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cAlpha = document.createElement('canvas');
    cAlpha.width = cAlpha.height = size;
    const aCtx = cAlpha.getContext('2d');

    ctx.fillStyle = '#755930';
    ctx.fillRect(0, 0, size, size);
    aCtx.fillStyle = '#000000';
    aCtx.fillRect(0, 0, size, size);

    const step = 16;
    const drawStrand = (x1, y1, x2, y2, w, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      aCtx.strokeStyle = '#ffffff';
      aCtx.lineWidth = w;
      aCtx.beginPath();
      aCtx.moveTo(x1, y1);
      aCtx.lineTo(x2, y2);
      aCtx.stroke();
    };

    // Natural muted tan/straw synthetic cane strands leaving octagonal weave holes
    for (let p = 0; p <= size; p += step) {
      drawStrand(0, p, size, p, 4.2, '#b89756');
      drawStrand(0, p + 1.1, size, p + 1.1, 1.2, '#cfb376');
      drawStrand(p, 0, p, size, 4.2, '#ac8a4b');
      drawStrand(p + 1.1, 0, p + 1.1, size, 1.1, '#c8aa6c');
    }
    for (let d = -size; d <= size * 2; d += step * 2) {
      drawStrand(d, 0, d + size, size, 2.3, '#a48244');
      drawStrand(d, size, d + size, 0, 2.3, '#b59454');
    }

    return {
      map: makeColorTexture(cDiff, 3.2, 5.2),
      alphaMap: makeLinearDataTexture(cAlpha, 3.2, 5.2)
    };
  });
}

// 6. Sunflowers on Cerulean Blue Portrait Painting (Matched directly to reference photo 2! Placed on wall opposite sofa)
export function makeSunflowersPaintingTex() {
  return getCached('sunflowers_blue_portrait_v2', () => {
    const w = 384;
    const h = 512;
    const rng = createRng(9904);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Soft painterly cerulean-to-cobalt blue sky background (matched to reference photo 2)
    const bgGrad = ctx.createRadialGradient(w * 0.45, h * 0.42, 24, w * 0.5, h * 0.5, h * 0.68);
    bgGrad.addColorStop(0, '#72a8cf');
    bgGrad.addColorStop(0.42, '#437cb3');
    bgGrad.addColorStop(0.82, '#295793');
    bgGrad.addColorStop(1, '#1c3e70');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Painterly oil brushwork strokes
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(155, 202, 232, 0.08)' : 'rgba(20, 48, 92, 0.10)';
      ctx.fillRect(rng() * w, rng() * h, 14 + rng() * 38, 4 + rng() * 9);
    }

    // Long emerald-olive stems rising from bottom center
    const stemSpecs = [
      { x0: 175, y0: 512, cx: 184, cy: 320, x1: 238, y1: 108 },
      { x0: 158, y0: 512, cx: 145, cy: 400, x1: 128, y1: 318 },
      { x0: 205, y0: 512, cx: 222, cy: 420, x1: 266, y1: 372 },
      { x0: 190, y0: 512, cx: 204, cy: 360, x1: 214, y1: 245 }
    ];
    stemSpecs.forEach((s) => {
      ctx.strokeStyle = '#3c6e34';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x0, s.y0);
      ctx.quadraticCurveTo(s.cx, s.cy, s.x1, s.y1);
      ctx.stroke();
      ctx.strokeStyle = '#609848';
      ctx.lineWidth = 3;
      ctx.stroke();
    });

    // Broad dark-olive veined sunflower leaves fanning out across center
    const leaves = [
      { x: 132, y: 205, rx: 58, ry: 26, rot: -0.68 },
      { x: 248, y: 215, rx: 64, ry: 28, rot: 0.58 },
      { x: 185, y: 268, rx: 56, ry: 24, rot: -0.25 },
      { x: 112, y: 292, rx: 50, ry: 22, rot: -0.82 },
      { x: 242, y: 295, rx: 54, ry: 23, rot: 0.35 },
      { x: 162, y: 382, rx: 48, ry: 20, rot: -0.52 },
      { x: 248, y: 122, rx: 44, ry: 18, rot: 0.42 }
    ];
    leaves.forEach((lf) => {
      ctx.save();
      ctx.translate(lf.x, lf.y);
      ctx.rotate(lf.rot);
      const lg = ctx.createLinearGradient(-lf.rx, 0, lf.rx, 0);
      lg.addColorStop(0, '#224220');
      lg.addColorStop(0.55, '#3d6b30');
      lg.addColorStop(1, '#5d8b42');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(0, 0, lf.rx, lf.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 172, 92, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-lf.rx * 0.85, 0);
      ctx.lineTo(lf.rx * 0.82, 0);
      ctx.stroke();
      ctx.restore();
    });

    const drawSunflower = (cx, cy, rad, isBackView = false) => {
      const petals = 20;
      for (let layer = 0; layer < 2; layer++) {
        for (let i = 0; i < petals; i++) {
          const a = (i / petals) * Math.PI * 2 + layer * 0.16;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(a);
          ctx.fillStyle = layer === 0
            ? (i % 2 === 0 ? '#c4861c' : '#d69c24')
            : (i % 2 === 0 ? '#e5b732' : '#efca46');
          ctx.beginPath();
          ctx.ellipse(rad * (layer === 0 ? 0.72 : 0.58), 0, rad * 0.40, rad * 0.14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      if (isBackView) {
        // Green sepal calyx on the back-turned sunflower (bottom-right in reference photo 2!)
        ctx.fillStyle = '#385e2a';
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#55843c';
        ctx.beginPath();
        ctx.arc(cx - 3, cy - 3, rad * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const cg = ctx.createRadialGradient(cx - 5, cy - 5, 3, cx, cy, rad * 0.46);
        cg.addColorStop(0, '#6a4018');
        cg.addColorStop(0.55, '#42240c');
        cg.addColorStop(1, '#241205');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cf9528';
        for (let d = 0; d < 28; d++) {
          const da = rng() * Math.PI * 2;
          const dr = rad * (0.20 + rng() * 0.21);
          ctx.fillRect(cx + Math.cos(da) * dr, cy + Math.sin(da) * dr, 2.4, 2.4);
        }
      }
    };

    // Three signature blooms from reference photo 2: top main bloom, mid-left tilted bloom, lower-right back-turned bloom
    drawSunflower(234, 98, 66, false);
    drawSunflower(126, 320, 62, false);
    drawSunflower(268, 372, 46, true);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
}

// 7. Modern 3-Panel Abstract Curved Painting (Matched directly to reference photo 1 — wall behind blue sofa!)
export function makeModernAbstractPaintingTex() {
  return getCached('modern_abstract_3panel_v1', () => {
    const w = 640;
    const h = 420;
    const rng = createRng(4117);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Warm ochre/cream painterly underpainting
    const baseG = ctx.createLinearGradient(0, 0, w, h);
    baseG.addColorStop(0, '#c88c24');
    baseG.addColorStop(0.45, '#d2b23e');
    baseG.addColorStop(1, '#7c8234');
    ctx.fillStyle = baseG;
    ctx.fillRect(0, 0, w, h);

    // Sweeping overlapping abstract color ribbons (matching the curves in photo 1)
    const ribbons = [
      { pts: [[-20, 40], [180, 120], [420, 260], [660, 390]], w: 120, col: '#c4461d' },
      { pts: [[-20, 140], [220, 60], [460, 110], [660, 240]], w: 110, col: '#d89a22' },
      { pts: [[-20, 340], [160, 190], [360, 220], [560, 440]], w: 135, col: '#e2d7b4' },
      { pts: [[80, 440], [210, 260], [370, 80], [520, -20]], w: 98, col: '#b83222' },
      { pts: [[180, 430], [310, 280], [460, 160], [650, 80]], w: 96, col: '#4e7834' },
      { pts: [[-10, 240], [150, 280], [310, 360], [490, 440]], w: 112, col: '#9c7d28' },
      { pts: [[240, -20], [390, 120], [540, 230], [660, 330]], w: 88, col: '#e2b82a' },
      { pts: [[420, -20], [530, 80], [620, 160], [670, 60]], w: 120, col: '#4a6e32' },
      { pts: [[-10, 410], [110, 290], [210, 210], [310, 260]], w: 92, col: '#3d6930' }
    ];
    ribbons.forEach((rb) => {
      ctx.save();
      ctx.strokeStyle = rb.col;
      ctx.lineWidth = rb.w;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.84;
      ctx.beginPath();
      ctx.moveTo(rb.pts[0][0], rb.pts[0][1]);
      ctx.bezierCurveTo(
        rb.pts[1][0], rb.pts[1][1],
        rb.pts[2][0], rb.pts[2][1],
        rb.pts[3][0], rb.pts[3][1]
      );
      ctx.stroke();
      ctx.restore();
    });

    // Crisp curved dark geometric dividing arcs (exact signature graphic lines from photo 1!)
    ctx.strokeStyle = 'rgba(26, 20, 16, 0.85)';
    ctx.lineWidth = 4.2;
    const arcs = [
      [[-10, 250], [190, 95], [430, 10], [650, 80]],
      [[-10, 90], [210, 20], [420, 145], [650, 350]],
      [[60, 430], [210, 210], [380, 90], [640, 210]],
      [[190, -10], [270, 190], [370, 310], [560, 430]],
      [[-10, 370], [160, 270], [340, 295], [510, 430]]
    ];
    arcs.forEach((a) => {
      ctx.beginPath();
      ctx.moveTo(a[0][0], a[0][1]);
      ctx.bezierCurveTo(a[1][0], a[1][1], a[2][0], a[2][1], a[3][0], a[3][1]);
      ctx.stroke();
    });

    // Subtle matte acrylic brushwork & canvas grain
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,248,225,0.045)' : 'rgba(24,18,12,0.045)';
      ctx.fillRect(rng() * w, rng() * h, 8 + rng() * 24, 2 + rng() * 4);
    }

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
}

// 8. Muted Golden-Ochre Damask/Jacquard Curtain (Matched directly to left edge of photo 2!)
export function makeTranslucentCurtainTex() {
  return getCached('ochre_damask_curtain_v2', () => {
    const w = 256;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Realistic muted warm golden-ochre fabric (NOT neon orange!)
    ctx.fillStyle = '#bca05e';
    ctx.fillRect(0, 0, w, h);

    // Subtle soft vertical drape fold shading
    for (let x = 0; x < w; x++) {
      const fold = Math.sin((x / w) * Math.PI * 10);
      const r = Math.round(188 + fold * 14);
      const g = Math.round(158 + fold * 13);
      const b = Math.round(92 + fold * 9);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, 0, 1, h);
    }

    // Delicate tonal floral/botanical damask motifs seen on the real curtain in photo 2
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        const cx = col * 64 + ((r % 2) * 32) + 16;
        const cy = r * 64 + 32;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = 'rgba(222, 200, 144, 0.24)';
        for (let p = 0; p < 5; p++) {
          ctx.rotate((Math.PI * 2) / 5);
          ctx.beginPath();
          ctx.ellipse(9, 0, 7, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(148, 118, 54, 0.18)';
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Fine linen slub threads
    const rng = createRng(3091);
    for (let i = 0; i < 360; i++) {
      const y = rng() * h;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(245,232,196,0.06)' : 'rgba(104,80,34,0.06)';
      ctx.fillRect(0, y, w, 1);
    }

    return makeColorTexture(c, 1.6, 2.2);
  });
}

// 9. White & Red Reindeer Throw Pillow Texture (from photo 1!)
export function makeReindeerPillowTex() {
  return getCached('reindeer_pillow_tex', () => {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#e7e4de';
    ctx.fillRect(0, 0, size, size);

    // Subtle woven cotton grain & crimson bottom decorative band
    ctx.fillStyle = '#8e2420';
    ctx.beginPath();
    ctx.ellipse(size * 0.22, size * 0.96, 68, 34, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Stylized festive crimson deer silhouettes & tiny snowflakes
    const drawDeer = (dx, dy, sc) => {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.scale(sc, sc);
      ctx.fillStyle = '#992c24';
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 8, -0.15, 0, Math.PI * 2);
      ctx.fill();
      // Neck + head
      ctx.fillRect(10, -18, 5, 16);
      ctx.beginPath();
      ctx.ellipse(16, -20, 7, 4, 0.1, 0, Math.PI * 2);
      ctx.fill();
      // Legs & antlers
      ctx.strokeStyle = '#992c24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-12, 4); ctx.lineTo(-18, 22);
      ctx.moveTo(-6, 5); ctx.lineTo(-4, 22);
      ctx.moveTo(10, 4); ctx.lineTo(15, 22);
      ctx.moveTo(14, -22); ctx.lineTo(12, -32); ctx.lineTo(18, -36);
      ctx.stroke();
      ctx.restore();
    };
    drawDeer(96, 132, 1.15);
    drawDeer(174, 146, 0.92);

    // Scattered tiny snowflakes/stars
    const rng = createRng(1225);
    ctx.fillStyle = '#b43a30';
    for (let i = 0; i < 48; i++) {
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 1.4 + rng() * 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

// 10. Large-Format 60x60 cm Glossy Ivory-Cream Porcelain House Floor Tiles (Matched to all 4 room photos)
export function makeHousePorcelainFloorPBR(repX = 12, repY = 8) {
  return getCached(`house_porcelain_60x60|${repX}|${repY}`, () => {
    const size = 512;
    const rng = createRng(6060);
    const cDiff = document.createElement('canvas');
    cDiff.width = cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cH = document.createElement('canvas');
    cH.width = cH.height = size;
    const hCtx = cH.getContext('2d', { willReadFrequently: true });

    ctx.fillStyle = '#a8a399'; // thin crisp grout
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#505050';
    hCtx.fillRect(0, 0, size, size);

    const cells = 2;
    const cw = size / cells;
    for (let r = 0; r < cells; r++) {
      for (let col = 0; col < cells; col++) {
        const x = col * cw;
        const y = r * cw;
        const d = Math.round((rng() - 0.5) * 4);
        ctx.fillStyle = `rgb(${216 + d},${213 + d},${206 + d})`;
        ctx.fillRect(x + 2, y + 2, cw - 4, cw - 4);

        // Very gentle polished porcelain veining
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 2, y + 2, cw - 4, cw - 4);
        ctx.clip();
        for (let k = 0; k < 5; k++) {
          const gx = x + rng() * cw;
          const gy = y + rng() * cw;
          ctx.strokeStyle = k % 2 === 0 ? 'rgba(182,178,170,0.08)' : 'rgba(244,242,236,0.12)';
          ctx.lineWidth = 14 + rng() * 24;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(gx - 42, gy + 24);
          ctx.quadraticCurveTo(gx, gy - 12, gx + 48, gy - 32);
          ctx.stroke();
        }
        ctx.restore();

        hCtx.fillStyle = '#eaeaea';
        hCtx.fillRect(x + 3, y + 3, cw - 6, cw - 6);
      }
    }

    return {
      map: makeColorTexture(cDiff, repX, repY),
      normalMap: heightCanvasToNormalTexture(cH, 0.72, repX, repY)
    };
  });
}

// 11. Soft Feathered Contact-Shadow Ambient Occlusion Decal (Grounds furniture photorealistically!)
export function makeContactShadowTex() {
  return getCached('soft_contact_shadow_decal', () => {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.49);
    g.addColorStop(0, 'rgba(12, 10, 8, 0.62)');
    g.addColorStop(0.55, 'rgba(14, 12, 10, 0.34)');
    g.addColorStop(0.82, 'rgba(16, 14, 12, 0.10)');
    g.addColorStop(1, 'rgba(16, 14, 12, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

// 12. Crushed Black Velvet / Fleece Normal Map (organic tileable multi-octave plush billows, zero periodic stripes!)
export function makeVelvetFleeceNormalMap() {
  return getCached('velvet_fleece_normal', () => {
    const size = 256;
    const rng = createRng(9182);

    function makeTileNoise(gridN) {
      const g = new Float32Array(gridN * gridN);
      for (let i = 0; i < g.length; i++) g[i] = rng();
      return (u, v) => {
        const fx = u * gridN;
        const fy = v * gridN;
        const x0 = Math.floor(fx) % gridN;
        const y0 = Math.floor(fy) % gridN;
        const x1 = (x0 + 1) % gridN;
        const y1 = (y0 + 1) % gridN;
        const tx = fx - Math.floor(fx);
        const ty = fy - Math.floor(fy);
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const a = g[y0 * gridN + x0];
        const b = g[y0 * gridN + x1];
        const c = g[y1 * gridN + x0];
        const d = g[y1 * gridN + x1];
        return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
      };
    }

    const n4  = makeTileNoise(4);
    const n8  = makeTileNoise(8);
    const n16 = makeTileNoise(16);
    const n32 = makeTileNoise(32);

    const gray = new Float32Array(size * size);
    const inv = 1 / size;

    for (let y = 0; y < size; y++) {
      const row = y * size;
      const v = y * inv;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        // Domain-warped organic crushed velvet folds
        const wu = (u + (n4(u, v) - 0.5) * 0.14 + 1) % 1;
        const wv = (v + (n4((u + 0.37) % 1, (v + 0.61) % 1) - 0.5) * 0.14 + 1) % 1;
        const fbm =
          n4(wu, wv) * 0.42 +
          n8(wu, wv) * 0.28 +
          n16(wu, wv) * 0.18 +
          n32(u, v) * 0.08 +
          rng() * 0.04;
        gray[row + x] = clamp01(fbm);
      }
    }
    return grayBufferToNormalTexture(gray, size, size, 1.35, 1.5, 2.0);
  });
}

// 13. Black Microfiber Satin-Striped Pillowcase Texture (matches real bed pillows!)
export function makeBlackStripePillowMap() {
  return getCached('pillow_black_stripes', () => {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const rng = createRng(2149);

    ctx.fillStyle = '#15171d';
    ctx.fillRect(0, 0, size, size);

    // Classic hotel-style alternating satin & matte black vertical bands
    const stripeW = 24;
    for (let x = 0; x < size; x += stripeW * 2) {
      const grad = ctx.createLinearGradient(x, 0, x + stripeW, 0);
      grad.addColorStop(0.0, '#191c24');
      grad.addColorStop(0.25, '#262b36');
      grad.addColorStop(0.5, '#2d3340');
      grad.addColorStop(0.75, '#242934');
      grad.addColorStop(1.0, '#181b22');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, stripeW, size);

      // Subtle hairline stitch/weave transition
      ctx.fillStyle = 'rgba(8, 9, 12, 0.35)';
      ctx.fillRect(x, 0, 1.2, size);
      ctx.fillRect(x + stripeW, 0, 1.2, size);
    }

    // Subtle fabric crease clouding
    for (let i = 0; i < 28; i++) {
      const cx = rng() * size;
      const cy = rng() * size;
      const rad = 32 + rng() * 76;
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }

    return makeColorTexture(c, 1.6, 1.1);
  });
}

// 14. Spider-Man Throw Pillow Texture (crimson red, radial black web & halftone-mesh iconic eyes!)
export function makeSpidermanPillowTexture() {
  return getCached('spiderman_pillow_tex', () => {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const rng = createRng(616);

    // Rich Spider-Man crimson fabric base with gentle pillow-edge depth
    const bg = ctx.createRadialGradient(size * 0.5, size * 0.48, 30, size * 0.5, size * 0.5, size * 0.72);
    bg.addColorStop(0, '#e31e31');
    bg.addColorStop(0.72, '#cf1627');
    bg.addColorStop(1, '#a91020');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Subtle woven textile texture over crimson cloth
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,220,0.045)' : 'rgba(40,0,5,0.06)';
      ctx.fillRect(rng() * size, rng() * size, 3 + rng() * 14, 1.2);
    }

    const cx = size * 0.50;
    const cy = size * 0.53;

    // 1. Radial black spiderweb spokes emanating from nose bridge (cx, cy)
    ctx.strokeStyle = '#111318';
    ctx.lineCap = 'round';
    const spokeCount = 14;
    const spokeAngles = [];
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2 + 0.08;
      spokeAngles.push(a);
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * size * 0.82, cy + Math.sin(a) * size * 0.82);
      ctx.stroke();
    }

    // 2. Concave scalloped concentric web rings connecting adjacent spokes
    const ringRadii = [44, 88, 134, 184, 238, 296, 358];
    ctx.lineWidth = 3.6;
    for (let rIdx = 0; rIdx < ringRadii.length; rIdx++) {
      const r = ringRadii[rIdx];
      for (let i = 0; i < spokeAngles.length; i++) {
        const a0 = spokeAngles[i];
        const a1 = spokeAngles[(i + 1) % spokeAngles.length];
        let da = a1 - a0;
        if (da < 0) da += Math.PI * 2;
        const aMid = a0 + da * 0.5;
        const rMid = r * 0.87;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
        ctx.quadraticCurveTo(
          cx + Math.cos(aMid) * rMid,
          cy + Math.sin(aMid) * rMid,
          cx + Math.cos(a1) * r,
          cy + Math.sin(a1) * r
        );
        ctx.stroke();
      }
    }

    // 3. Helper to draw each iconic bold black-rimmed Spider-Man eye with white halftone/hex-mesh lens
    function drawSpideyEye(sign) {
      ctx.save();
      ctx.translate(cx, cy - 10);
      ctx.scale(sign, 1);

      // Outer bold black eye mask frame
      ctx.beginPath();
      ctx.moveTo(24, 34);
      ctx.bezierCurveTo(32, -8, 92, -62, 186, -86);
      ctx.bezierCurveTo(192, -10, 152, 68, 84, 72);
      ctx.bezierCurveTo(48, 74, 22, 58, 24, 34);
      ctx.closePath();
      ctx.fillStyle = '#0d0f14';
      ctx.fill();

      // Inner white eye lens path
      ctx.beginPath();
      ctx.moveTo(42, 28);
      ctx.bezierCurveTo(50, -4, 98, -42, 162, -60);
      ctx.bezierCurveTo(164, -4, 134, 48, 82, 52);
      ctx.bezierCurveTo(56, 54, 39, 44, 42, 28);
      ctx.closePath();

      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(20, -90, 180, 175);

      // Iconic black printed halftone dot-mesh inside the white eye lens (matches image.png!)
      ctx.fillStyle = '#181b22';
      const step = 11.5;
      for (let row = -8; row <= 8; row++) {
        const y = row * step;
        const offset = (row & 1) ? step * 0.5 : 0;
        for (let col = 2; col <= 18; col++) {
          const x = col * step + offset;
          ctx.beginPath();
          ctx.arc(x, y, 2.75, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle glossy inner lens edge shading
      const innerShadow = ctx.createRadialGradient(104, 0, 18, 104, 0, 88);
      innerShadow.addColorStop(0, 'rgba(255,255,255,0)');
      innerShadow.addColorStop(1, 'rgba(15,23,42,0.16)');
      ctx.fillStyle = innerShadow;
      ctx.fillRect(20, -90, 180, 175);
      ctx.restore();

      ctx.restore();
    }

    drawSpideyEye(-1); // Left eye
    drawSpideyEye(1);  // Right eye

    // Soft tailored perimeter shadow so pillow seam feels grounded
    const edgeGrad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.34, size * 0.5, size * 0.5, size * 0.68);
    edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
    edgeGrad.addColorStop(1, 'rgba(30,0,5,0.28)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });
}

// 15. Behringer U-Phoria Audio Interface Top Panel Texture (matches image_2.png & image_4.png)
export function makeBehringerTopTexture() {
  return getCached('behringer_top_tex', () => {
    const w = 256, h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Matte satin black anodized chassis top
    ctx.fillStyle = '#15181e';
    ctx.fillRect(0, 0, w, h);

    // Subtle brushed grain
    for (let y = 0; y < h; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.03)';
      ctx.fillRect(0, y, w, 1);
    }

    // Rear silver/white branding text ("behringer" & "U-PHORIA")
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 20px Inter, system-ui, sans-serif';
    ctx.fillText('behringer', 22, 42);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.fillText('U-PHORIA UM2', 22, 60);

    // Subtle yellow-orange Behringer emblem triangle
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.moveTo(212, 26);
    ctx.lineTo(230, 50);
    ctx.lineTo(194, 50);
    ctx.closePath();
    ctx.fill();

    // 3 rotary dial scale rings along the front-middle area
    const knobXs = [64, 128, 192];
    const knobLabels = ['MIC/LINE 1', 'INST 2', 'OUTPUT'];
    knobXs.forEach((kx, idx) => {
      const ky = 152;
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
      ctx.lineWidth = 1.6;
      for (let t = 0; t <= 10; t++) {
        const ang = (Math.PI * 0.75) + (t / 10) * (Math.PI * 1.5);
        ctx.beginPath();
        ctx.moveTo(kx + Math.cos(ang) * 21, ky + Math.sin(ang) * 21);
        ctx.lineTo(kx + Math.cos(ang) * 26, ky + Math.sin(ang) * 26);
        ctx.stroke();
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(knobLabels[idx], kx, 206);
    });
    ctx.textAlign = 'left';

    // Tiny status LED labels (SIG / CLIP / +48V)
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(54, 102, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(72, 102, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(128, 102, 3.2, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  });
}

// 16. Small Red "Sup" Keychain Disc Texture (hanging beside closet wire rack in image_4.png)
export function makeSupremeTagTexture() {
  return getCached('supreme_keychain_tex', () => {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#c81d25';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic bold 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Sup', size / 2, size / 2 + 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

// 17. Invicta Tactical Watch Case Lid Texture (on closet shelf in image_4.png)
export function makeInvictaLidTexture() {
  return getCached('invicta_lid_tex', () => {
    const w = 256, h = 192;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#181a20';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#252830';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#d4af37';
    ctx.font = 'bold 26px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('INVICTA', w / 2, h / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

// 18. Cerámica San Lorenzo Stacked-Stone Wall Tile (Fachaleta — Pasillo Lavandería & Patio walls)
//     Wide landscape ceramic tile (~48 x 30 cm) bordered by subtle pale grout, composed of rough-hewn
//     horizontal stone strips in travertine cream, sand beige, warm gray, rust brown & charcoal umber.
export function makeStoneFachaletaTilePBR(repX = 1, repY = 1) {
  return getCached(`stone_fachaleta_san_lorenzo_v1|${repX}|${repY}`, () => {
    const w = 512;
    const h = 320;
    const rng = createRng(9417);
    const cDiff = document.createElement('canvas');
    cDiff.width = w;
    cDiff.height = h;
    const ctx = cDiff.getContext('2d');

    const cH = document.createElement('canvas');
    cH.width = w;
    cH.height = h;
    const hCtx = cH.getContext('2d', { willReadFrequently: true });

    // Outer ceramic tile pale-cream grout seam
    ctx.fillStyle = '#ddd8ce';
    ctx.fillRect(0, 0, w, h);
    hCtx.fillStyle = '#242424';
    hCtx.fillRect(0, 0, w, h);

    // Inner stone-panel region inside the tile grout
    const pad = 4;
    const iw = w - pad * 2;
    const ih = h - pad * 2;
    ctx.fillStyle = '#5c554c';
    ctx.fillRect(pad, pad, iw, ih);
    hCtx.fillStyle = '#404040';
    hCtx.fillRect(pad, pad, iw, ih);

    // Authentic San Lorenzo stacked-stone palette (travertine cream, sand, warm gray, rust terracotta, dark umber)
    const palette = [
      { r: 208, g: 199, b: 183, h: 215 }, // travertine cream
      { r: 196, g: 183, b: 162, h: 195 }, // warm sand
      { r: 184, g: 178, b: 169, h: 205 }, // pale weathered stone gray
      { r: 146, g: 112, b: 84,  h: 170 }, // medium warm brown
      { r: 118, g: 79,  b: 51,  h: 160 }, // rich rust-terracotta stone
      { r: 88,  g: 82,  b: 72,  h: 145 }, // dark charcoal-umber slate
      { r: 214, g: 205, b: 190, h: 225 }  // bright limestone highlight
    ];

    // 6 uneven horizontal courses of split-stone blocks matching the reference composition
    const rowHeights = [36, 54, 48, 42, 62, ih - (36 + 54 + 48 + 42 + 62)];
    let curY = pad;
    for (let r = 0; r < rowHeights.length; r++) {
      const rh = rowHeights[r];
      let curX = pad;
      let segIdx = 0;
      while (curX < pad + iw - 4) {
        const remaining = pad + iw - curX;
        let sw = remaining < 120 ? remaining : Math.round(78 + rng() * 115);
        if (remaining - sw < 58) sw = remaining;

        // Deterministic accent accents so each tile has balanced dark, rust-brown & cream blocks
        let pIdx = Math.floor(rng() * palette.length);
        if (r === 2 && segIdx === 1) pIdx = 4; // iconic rust-brown center ledger
        if (r === 0 && segIdx === 1) pIdx = 5; // dark charcoal top strip
        if (r === 4 && segIdx === 0) pIdx = 3; // warm terracotta lower-left block
        const col = palette[pIdx];
        const j = Math.round((rng() - 0.5) * 14);
        const cr = Math.max(40, Math.min(240, col.r + j));
        const cg = Math.max(36, Math.min(236, col.g + j));
        const cb = Math.max(32, Math.min(228, col.b + j));

        // Base block with slight beveled shadow bottom & light top lip
        const bx = curX + 1;
        const by = curY + 1;
        const bw = Math.max(2, sw - 2);
        const bh = Math.max(2, rh - 2);

        const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
        grad.addColorStop(0, `rgb(${Math.min(245, cr + 18)},${Math.min(242, cg + 16)},${Math.min(235, cb + 14)})`);
        grad.addColorStop(0.55, `rgb(${cr},${cg},${cb})`);
        grad.addColorStop(1, `rgb(${Math.max(24, cr - 22)},${Math.max(20, cg - 20)},${Math.max(18, cb - 18)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(bx, by, bw, bh);

        // Chiseled rocky facets & mineral veins clipped inside each stone strip
        ctx.save();
        ctx.beginPath();
        ctx.rect(bx, by, bw, bh);
        ctx.clip();
        for (let k = 0; k < 5; k++) {
          const vx = bx + rng() * bw;
          const vy = by + rng() * bh;
          ctx.strokeStyle = k % 2 === 0 ? 'rgba(252,248,238,0.16)' : 'rgba(32,26,20,0.16)';
          ctx.lineWidth = 2 + rng() * 5;
          ctx.beginPath();
          ctx.moveTo(vx - 26, vy + (rng() - 0.5) * 10);
          ctx.lineTo(vx + 28, vy + (rng() - 0.5) * 10);
          ctx.stroke();
        }
        // Subtle fine mineral grain speckles
        for (let s = 0; s < 14; s++) {
          const sx = bx + rng() * bw;
          const sy = by + rng() * bh;
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,252,244,0.12)' : 'rgba(28,22,16,0.14)';
          ctx.fillRect(sx, sy, 2 + rng() * 4, 1.5 + rng() * 3);
        }
        ctx.restore();

        // Height relief per stone block for tactile 3D normal-map chiseled depth
        const hv = Math.max(95, Math.min(245, col.h + Math.round((rng() - 0.5) * 38)));
        hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.fillRect(bx + 1, by + 1, Math.max(1, bw - 2), Math.max(1, bh - 2));
        hCtx.fillStyle = `rgb(${Math.min(255, hv + 18)},${Math.min(255, hv + 18)},${Math.min(255, hv + 18)})`;
        hCtx.fillRect(bx + 2, by + 2, Math.max(1, bw - 4), Math.max(1, Math.floor(bh * 0.35)));

        curX += sw;
        segIdx++;
      }
      curY += rh;
    }

    // Crisp outer ceramic tile grout outline on top so tiles tile cleanly
    ctx.strokeStyle = '#e2ddd4';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    return {
      map: makeColorTexture(cDiff, repX, repY),
      normalMap: heightCanvasToNormalTexture(cH, 2.2, repX, repY)
    };
  });
}

// 19. Patio Square Beige Ceramic Floor Tiles (30 x 30 cm — warm matte/satin ceramic)
export function makePatioBeigeTilePBR(repX = 1, repY = 1) {
  return getCached(`patio_beige_30x30_v1|${repX}|${repY}`, () => {
    const w = 512;
    const h = 512;
    const rng = createRng(5241);
    const cDiff = document.createElement('canvas');
    cDiff.width = w;
    cDiff.height = h;
    const ctx = cDiff.getContext('2d');

    const cH = document.createElement('canvas');
    cH.width = w;
    cH.height = h;
    const hCtx = cH.getContext('2d', { willReadFrequently: true });

    // 2x2 square tiles per repeat -> 60 cm world repeat = exact 30 x 30 cm tiles!
    const cols = 2;
    const rows = 2;
    const tw = w / cols;
    const th = h / rows;

    ctx.fillStyle = '#9c9386'; // warm exterior grout
    ctx.fillRect(0, 0, w, h);
    hCtx.fillStyle = '#3a3a3a';
    hCtx.fillRect(0, 0, w, h);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tw;
        const y = r * th;
        const shift = Math.round((rng() - 0.5) * 9);
        const cr = 212 + shift;
        const cg = 197 + shift;
        const cb = 174 + shift;
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        ctx.fillRect(x + 4, y + 4, tw - 8, th - 8);

        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 4, y + 4, tw - 8, th - 8);
        ctx.clip();
        // Soft natural stone/ceramic clouding & fine anti-slip patio speckles
        for (let k = 0; k < 8; k++) {
          const sx = x + rng() * tw;
          const sy = y + rng() * th;
          const rad = 28 + rng() * 55;
          const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
          g.addColorStop(0, k % 2 === 0 ? 'rgba(176,158,134,0.14)' : 'rgba(238,228,210,0.14)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
        }
        for (let s = 0; s < 48; s++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(148,132,110,0.16)' : 'rgba(242,235,222,0.18)';
          ctx.fillRect(x + 6 + rng() * (tw - 12), y + 6 + rng() * (th - 12), 2.2, 2.2);
        }
        ctx.restore();

        hCtx.fillStyle = '#dfdfdf';
        hCtx.fillRect(x + 5, y + 5, tw - 10, th - 10);
      }
    }

    return {
      map: makeColorTexture(cDiff, repX, repY),
      normalMap: heightCanvasToNormalTexture(cH, 1.4, repX, repY)
    };
  });
}

// 20. Hollow Woven Lattice Laundry Basket PBR (Open rattan/mecedora-style weave with alpha cutouts!)
export function makeWovenBasketLatticePBR(baseHex = '#cfc8bc', repX = 10, repY = 5) {
  return getCached(`woven_basket_lattice_v1|${baseHex}|${repX}|${repY}`, () => {
    const size = 256;
    const cDiff = document.createElement('canvas');
    cDiff.width = size;
    cDiff.height = size;
    const ctx = cDiff.getContext('2d');

    const cAlpha = document.createElement('canvas');
    cAlpha.width = size;
    cAlpha.height = size;
    const aCtx = cAlpha.getContext('2d');

    const cH = document.createElement('canvas');
    cH.width = size;
    cH.height = size;
    const hCtx = cH.getContext('2d', { willReadFrequently: true });

    // Background = hollow cutout (alpha 0)
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    aCtx.fillStyle = '#000000';
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#000000';
    hCtx.fillRect(0, 0, size, size);

    const col = new THREE.Color(baseHex);
    const lightHex = '#' + col.clone().offsetHSL(0, 0, 0.08).getHexString();
    const midHex = baseHex;
    const darkHex = '#' + col.clone().offsetHSL(0, 0, -0.12).getHexString();

    // Diagonal criss-cross woven lattice strips (classic hollow cane / mecedora / plastic rattan weave!)
    const step = 64;
    const bandW = 20;

    function drawDiag(dir) {
      for (let off = -size; off <= size * 2; off += step) {
        const x0 = off;
        const y0 = 0;
        const x1 = off + dir * size;
        const y1 = size;

        // Alpha mask = opaque along woven strip
        aCtx.strokeStyle = '#ffffff';
        aCtx.lineWidth = bandW;
        aCtx.lineCap = 'square';
        aCtx.beginPath();
        aCtx.moveTo(x0, y0);
        aCtx.lineTo(x1, y1);
        aCtx.stroke();

        // Dark outer edge of strip
        ctx.strokeStyle = darkHex;
        ctx.lineWidth = bandW;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        // Mid woven fiber body
        ctx.strokeStyle = midHex;
        ctx.lineWidth = bandW - 4;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        // Center ridge highlight
        ctx.strokeStyle = lightHex;
        ctx.lineWidth = Math.max(4, bandW * 0.34);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        // Rounded height profile for crisp 3D weave normal map
        hCtx.strokeStyle = '#8a8a8a';
        hCtx.lineWidth = bandW;
        hCtx.beginPath();
        hCtx.moveTo(x0, y0);
        hCtx.lineTo(x1, y1);
        hCtx.stroke();

        hCtx.strokeStyle = '#ececec';
        hCtx.lineWidth = Math.max(5, bandW * 0.45);
        hCtx.beginPath();
        hCtx.moveTo(x0, y0);
        hCtx.lineTo(x1, y1);
        hCtx.stroke();
      }
    }

    drawDiag(1);
    drawDiag(-1);

    // Subtle horizontal thin stabilizing strand every 64px (authentic woven hamper rib)
    for (let y = 32; y < size; y += 64) {
      aCtx.fillStyle = '#ffffff';
      aCtx.fillRect(0, y - 4, size, 8);
      ctx.fillStyle = darkHex;
      ctx.fillRect(0, y - 4, size, 8);
      ctx.fillStyle = midHex;
      ctx.fillRect(0, y - 2.5, size, 5);
      hCtx.fillStyle = '#c8c8c8';
      hCtx.fillRect(0, y - 3, size, 6);
    }

    const alphaTex = new THREE.CanvasTexture(cAlpha);
    alphaTex.colorSpace = THREE.NoColorSpace;
    alphaTex.wrapS = THREE.RepeatWrapping;
    alphaTex.wrapT = THREE.RepeatWrapping;
    alphaTex.repeat.set(repX, repY);
    alphaTex.anisotropy = 4;

    return {
      map: makeColorTexture(cDiff, repX, repY),
      alphaMap: alphaTex,
      normalMap: heightCanvasToNormalTexture(cH, 2.0, repX, repY)
    };
  });
}

// 21. Liminal Overcast Late-Afternoon Sky Dome (Coastal muted blue-silver stratus clouds & hazy horizon)
export function makeOvercastLiminalSkyTex() {
  return getCached('overcast_liminal_sky_dome_v1', () => {
    const w = 1024;
    const h = 512;
    const rng = createRng(4099);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Vertical overcast gradient: muted slate-blue zenith -> silver stratus mid-sky -> pale warm-grey hazy horizon
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0.00, '#8ea1b8');
    skyGrad.addColorStop(0.22, '#aebccf');
    skyGrad.addColorStop(0.42, '#ccd4de');
    skyGrad.addColorStop(0.54, '#dce0e4');
    skyGrad.addColorStop(0.68, '#d5d4ce');
    skyGrad.addColorStop(1.00, '#c2c4c2');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // Layered soft stratus cloud banks across the upper hemisphere (y = 0..275)
    for (let i = 0; i < 65; i++) {
      const cx = rng() * w;
      const cy = 20 + rng() * 235;
      const rx = 65 + rng() * 190;
      const ry = 14 + rng() * 38;
      const isBright = rng() > 0.42;
      const alpha = 0.08 + rng() * 0.14;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      g.addColorStop(0, isBright ? `rgba(244,247,251,${alpha})` : `rgba(146,158,174,${alpha * 0.95})`);
      g.addColorStop(0.6, isBright ? `rgba(232,237,243,${alpha * 0.45})` : `rgba(154,166,180,${alpha * 0.4})`);
      g.addColorStop(1, 'rgba(200,210,220,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle diffuse sun-glow behind overcast veil in the late-afternoon west sky
    const sunG = ctx.createRadialGradient(w * 0.28, h * 0.36, 12, w * 0.28, h * 0.36, 220);
    sunG.addColorStop(0, 'rgba(255,248,234,0.34)');
    sunG.addColorStop(0.5, 'rgba(242,238,228,0.12)');
    sunG.addColorStop(1, 'rgba(220,224,228,0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  });
}





