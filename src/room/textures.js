import * as THREE from 'three';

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

// Convert a grayscale height canvas into a tangent-space NormalMap texture
export function heightCanvasToNormalTexture(heightCanvas, strength = 2.0, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x, y) => {
    const xx = ((x % w) + w) % w;
    const yy = ((y % h) + h) % h;
    return src[(yy * w + xx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

function makeLinearDataTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

function makeColorTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

// 1. White Satin-Porcelain Floor Tiles (55 x 55 cm)
export function makePorcelainTilePBR() {
  const size = 512;
  const rng = createRng(4021);
  const cDiff = document.createElement('canvas');
  cDiff.width = cDiff.height = size;
  const ctx = cDiff.getContext('2d');

  const cHeight = document.createElement('canvas');
  cHeight.width = cHeight.height = size;
  const hCtx = cHeight.getContext('2d');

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
  for (let i = 0; i < 85; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 24 + rng() * 90;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(218,220,214,0.18)');
    g.addColorStop(1, 'rgba(242,243,240,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const rg = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    rg.addColorStop(0, i % 2 === 0 ? 'rgba(84,84,84,0.22)' : 'rgba(54,54,54,0.2)');
    rg.addColorStop(1, 'rgba(69,69,69,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(0, 0, size, size);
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

  // Grout is matte (~0.90 -> #e4e4e4)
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
}

// 2. Matte Skim-Coat White Plaster Wall (#eef0f2)
export function makePlasterWallPBR(withSubtlePatches = false) {
  const size = 512;
  const rng = createRng(withSubtlePatches ? 901 : 501);
  const cDiff = document.createElement('canvas');
  cDiff.width = cDiff.height = size;
  const ctx = cDiff.getContext('2d');

  const cHeight = document.createElement('canvas');
  cHeight.width = cHeight.height = size;
  const hCtx = cHeight.getContext('2d');

  ctx.fillStyle = '#f4f5f6';
  ctx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  const count = withSubtlePatches ? 65 : 36;
  for (let i = 0; i < count; i++) {
    const x = rng() * size;
    const y = (withSubtlePatches ? 0.22 + rng() * 0.68 : rng()) * size;
    const rad = 28 + rng() * 95;
    const g = ctx.createRadialGradient(x, y, 4, x, y, rad);
    const darker = rng() > 0.45;
    g.addColorStop(0, darker ? 'rgba(226,230,235,0.16)' : 'rgba(255,255,255,0.24)');
    g.addColorStop(1, 'rgba(244,245,246,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Micro roller stipple in heightmap
  const imgData = hCtx.getImageData(0, 0, size, size);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = 124 + Math.floor(rng() * 9);
    d[i] = d[i + 1] = d[i + 2] = n;
  }
  hCtx.putImageData(imgData, 0, 0);

  // Very gentle plaster micro-shading near floor & ceiling (real N8AO adds crisp corners)
  const aoV = ctx.createLinearGradient(0, 0, 0, size);
  aoV.addColorStop(0, 'rgba(205,210,218,0.08)');
  aoV.addColorStop(0.08, 'rgba(244,245,246,0)');
  aoV.addColorStop(0.92, 'rgba(244,245,246,0)');
  aoV.addColorStop(1, 'rgba(200,205,214,0.09)');
  ctx.fillStyle = aoV;
  ctx.fillRect(0, 0, size, size);

  return {
    map: makeColorTexture(cDiff, 1, 1),
    normalMap: heightCanvasToNormalTexture(cHeight, 0.42, 3, 3)
  };
}

// 3. Travertine Ceramic Tile for Built-In Cement Closet
export function makeTravertinePBR() {
  const size = 512;
  const rng = createRng(7712);
  const cDiff = document.createElement('canvas');
  cDiff.width = cDiff.height = size;
  const ctx = cDiff.getContext('2d');

  const cHeight = document.createElement('canvas');
  cHeight.width = cHeight.height = size;
  const hCtx = cHeight.getContext('2d');

  const cRough = document.createElement('canvas');
  cRough.width = cRough.height = size;
  const rCtx = cRough.getContext('2d');

  ctx.fillStyle = '#dfd1bc';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#dcdcdc';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#474747';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 95; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 18 + rng() * 75;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(182,162,132,0.28)' : 'rgba(248,241,229,0.26)');
    g.addColorStop(1, 'rgba(223,209,188,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  ctx.strokeStyle = 'rgba(168,146,118,0.25)';
  ctx.lineWidth = 1.6;
  hCtx.strokeStyle = 'rgba(185,185,185,0.45)';
  hCtx.lineWidth = 1.4;
  for (let y = 14; y < size; y += 20) {
    ctx.beginPath();
    hCtx.beginPath();
    ctx.moveTo(0, y);
    hCtx.moveTo(0, y);
    for (let x = 24; x <= size; x += 24) {
      const yy = y + Math.sin(x * 0.045 + y) * 3.2;
      ctx.lineTo(x, yy);
      hCtx.lineTo(x, yy);
    }
    ctx.stroke();
    hCtx.stroke();
  }

  const drawTileJoints = (context, color, lw) => {
    context.strokeStyle = color;
    context.lineWidth = lw;
    context.strokeRect(2, 2, size / 2 - 4, size / 2 - 4);
    context.strokeRect(size / 2 + 2, 2, size / 2 - 4, size / 2 - 4);
    context.strokeRect(2, size / 2 + 2, size / 2 - 4, size / 2 - 4);
    context.strokeRect(size / 2 + 2, size / 2 + 2, size / 2 - 4, size / 2 - 4);
  };
  drawTileJoints(ctx, '#ad9c84', 2.6);
  drawTileJoints(hCtx, '#525252', 3.2);
  drawTileJoints(rCtx, '#d8d8d8', 3.4);

  return {
    map: makeColorTexture(cDiff, 2, 2),
    normalMap: heightCanvasToNormalTexture(cHeight, 1.8, 2, 2),
    roughnessMap: makeLinearDataTexture(cRough, 2, 2)
  };
}

// 4. Wood / Melamine PBR (WPC slats, shelves, oak, walnut, cream desk)
export function makeWoodGrainPBR(baseHex = '#b88b5a', contrast = 0.16, repeatX = 1, repeatY = 1) {
  const size = 512;
  const rng = createRng(8842);
  const cDiff = document.createElement('canvas');
  cDiff.width = cDiff.height = size;
  const ctx = cDiff.getContext('2d');

  const cHeight = document.createElement('canvas');
  cHeight.width = cHeight.height = size;
  const hCtx = cHeight.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 3) {
    const shade = (rng() - 0.5) * contrast;
    ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(25,14,5,${-shade})`;
    ctx.fillRect(x, 0, 2 + rng() * 3, size);

    const hVal = Math.round(128 + (rng() - 0.5) * 26);
    hCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
    hCtx.fillRect(x, 0, 2, size);
  }

  for (let i = 0; i < 24; i++) {
    const gx = rng() * size;
    ctx.strokeStyle = `rgba(30,15,5,${contrast * 0.65})`;
    ctx.lineWidth = 1.2 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    for (let y = 32; y <= size; y += 32) {
      ctx.lineTo(gx + Math.sin(y * 0.02 + i) * 4.5, y);
    }
    ctx.stroke();
  }

  return {
    map: makeColorTexture(cDiff, repeatX, repeatY),
    normalMap: heightCanvasToNormalTexture(cHeight, 0.9, repeatX, repeatY)
  };
}

// 5. Door Brushed Semi-Matte Black Texture
export function makeDoorPBR() {
  const size = 512;
  const rng = createRng(1919);
  const cDiff = document.createElement('canvas');
  cDiff.width = cDiff.height = size;
  const ctx = cDiff.getContext('2d');

  const cHeight = document.createElement('canvas');
  cHeight.width = cHeight.height = size;
  const hCtx = cHeight.getContext('2d');

  ctx.fillStyle = '#1b1d22';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 45; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 25 + rng() * 90;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(42,46,54,0.16)' : 'rgba(12,13,16,0.18)');
    g.addColorStop(1, 'rgba(27,29,34,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  for (let x = 0; x < size; x += 2) {
    const v = 124 + Math.floor(rng() * 10);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(x, 0, 1, size);
  }

  return {
    map: makeColorTexture(cDiff, 1, 1),
    normalMap: heightCanvasToNormalTexture(cHeight, 0.55, 1, 2)
  };
}

// 6. Bedsheet Designs + Cotton Weave Normal Map (1024px)
let cachedFabricNormal = null;
export function getFabricWeaveNormalMap() {
  if (cachedFabricNormal) return cachedFabricNormal;
  const size = 256;
  const cHeight = document.createElement('canvas');
  cHeight.width = cHeight.height = size;
  const bCtx = cHeight.getContext('2d');
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#9a9a9a';
  for (let y = 0; y < size; y += 2) {
    for (let x = (y % 4 === 0 ? 0 : 1); x < size; x += 2) {
      bCtx.fillRect(x, y, 1, 1);
    }
  }
  cachedFabricNormal = heightCanvasToNormalTexture(cHeight, 1.15, 14, 20);
  return cachedFabricNormal;
}

export function makeBedsheetMap(styleKey = 'floral', customHex = '#e8e4dc') {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(621);

  if (styleKey === 'floral') {
    ctx.fillStyle = '#f5f8ee';
    ctx.fillRect(0, 0, size, size);

    const palette = [
      { fill: '#b8dc24', accent: '#cbe64b', stroke: '#f7fae8' },
      { fill: '#b248a8', accent: '#c968bf', stroke: '#fdf2fc' },
      { fill: '#2259c4', accent: '#487ce0', stroke: '#edf4ff' },
      { fill: '#c2e135', accent: '#d8ef66', stroke: '#ffffff' }
    ];
    const grid = 5;
    const step = size / grid;
    for (let r = -1; r <= grid + 1; r++) {
      for (let c = -1; c <= grid + 1; c++) {
        const cx = c * step + ((r % 2) * step * 0.45);
        const cy = r * step + ((c % 2) * 24);
        const item = palette[Math.abs(r * 3 + c * 5) % palette.length];
        const radius = 84 + (Math.abs(r + c) % 3) * 14;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((r * 0.7 + c * 0.9));

        // Chartreuse botanical filler leaves around blooms (as in real photo)
        ctx.fillStyle = '#c5e23f';
        for (let l = 0; l < 5; l++) {
          ctx.save();
          ctx.rotate((l / 5) * Math.PI * 2 + 0.35);
          ctx.beginPath();
          ctx.ellipse(radius * 0.96, 0, radius * 0.42, radius * 0.22, 0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Bold scalloped bloom petals
        ctx.fillStyle = item.fill;
        for (let p = 0; p < 7; p++) {
          const ang = (p / 7) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * radius * 0.36, Math.sin(ang) * radius * 0.36, radius * 0.46, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = item.accent;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.40, 0, Math.PI * 2);
        ctx.fill();

        // Delicate white line-art veins inside bloom
        ctx.strokeStyle = item.stroke;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.30, 0, Math.PI * 2);
        ctx.stroke();
        for (let p = 0; p < 7; p++) {
          const ang = (p / 7) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * radius * 0.14, Math.sin(ang) * radius * 0.14);
          ctx.lineTo(Math.cos(ang) * radius * 0.62, Math.sin(ang) * radius * 0.62);
          ctx.stroke();
        }
        ctx.fillStyle = item.stroke;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 420; i++) {
      ctx.beginPath();
      const x = rng() * size;
      const y = rng() * size;
      ctx.moveTo(x, y);
      ctx.lineTo(x + 22, y + 6);
      ctx.stroke();
    }
    return makeColorTexture(canvas, 2.0, 2.8);
  }

  const solidColors = {
    linen_white: '#f2f1ec',
    sage: '#8ca189',
    charcoal: '#2d323c',
    sand: '#dfd4c3',
    terracotta: '#b96d54',
    navy: '#253549',
    solid: customHex
  };

  if (styleKey === 'stripes') {
    ctx.fillStyle = '#f4f2ec';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(51, 65, 85, 0.22)';
    for (let x = 0; x < size; x += 32) {
      ctx.fillRect(x, 0, 5, size);
      ctx.fillRect(x + 9, 0, 2, size);
    }
  } else if (styleKey === 'gingham') {
    ctx.fillStyle = '#f4f2ed';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(101, 118, 99, 0.18)';
    for (let x = 0; x < size; x += 64) ctx.fillRect(x, 0, 32, size);
    for (let y = 0; y < size; y += 64) ctx.fillRect(0, y, size, 32);
  } else {
    ctx.fillStyle = solidColors[styleKey] || '#f2f1ec';
    ctx.fillRect(0, 0, size, size);
  }

  // Subtle natural linen slub fibers
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, y, 8 + rng() * 24, 1.5);
  }
  return makeColorTexture(canvas, 2.0, 2.8);
}

// 7. Rug Textures (Bouclé Cream, Geometric, Jute, Slate)
export function makeRugPBR(styleKey = 'cream') {
  const size = 512;
  const rng = createRng(3310);
  const cDiff = document.createElement('canvas');
  cDiff.width = cDiff.height = size;
  const ctx = cDiff.getContext('2d');

  const cHeight = document.createElement('canvas');
  cHeight.width = cHeight.height = size;
  const hCtx = cHeight.getContext('2d');

  const baseMap = {
    cream: '#ebe6dc',
    geo: '#e7e3da',
    jute: '#c6ad86',
    slate: '#475569'
  };
  ctx.fillStyle = baseMap[styleKey] || '#ebe6dc';
  ctx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  if (styleKey === 'geo') {
    ctx.strokeStyle = 'rgba(55, 65, 81, 0.34)';
    ctx.lineWidth = 6;
    for (let i = 0; i < 4; i++) {
      ctx.strokeRect(48 + i * 52, 48 + i * 52, size - (48 + i * 52) * 2, size - (48 + i * 52) * 2);
    }
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.stroke();
  }

  for (let y = 0; y < size; y += 3) {
    for (let x = 0; x < size; x += 3) {
      const n = rng();
      if (n > 0.5) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x, y, 2, 2);
        hCtx.fillStyle = '#a8a8a8';
        hCtx.fillRect(x, y, 2, 2);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.05)';
        ctx.fillRect(x, y, 2, 2);
        hCtx.fillStyle = '#5c5c5c';
        hCtx.fillRect(x, y, 2, 2);
      }
    }
  }

  return {
    map: makeColorTexture(cDiff, 2, 2),
    normalMap: heightCanvasToNormalTexture(cHeight, 1.9, 2, 2)
  };
}

// 8. Framed Wall Art Styles
export function makeWallArtTexture(styleKey = 'bauhaus') {
  const w = 512, h = 700;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f7f4ed';
  ctx.fillRect(0, 0, w, h);

  if (styleKey === 'bauhaus') {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.36, 130, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c86d51';
    ctx.fillRect(w * 0.2, h * 0.54, w * 0.6, h * 0.24);
    ctx.fillStyle = '#d9a441';
    ctx.beginPath();
    ctx.arc(w * 0.65, h * 0.62, 64, 0, Math.PI * 2);
    ctx.fill();
  } else if (styleKey === 'botanical') {
    ctx.fillStyle = '#eef1ec';
    ctx.fillRect(42, 42, w - 84, h - 84);
    ctx.strokeStyle = '#2d4436';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.85);
    ctx.quadraticCurveTo(w * 0.45, h * 0.5, w * 0.54, h * 0.18);
    ctx.stroke();
    ctx.fillStyle = '#3b5d47';
    for (let i = 0; i < 6; i++) {
      const y = h * (0.28 + i * 0.085);
      const dir = i % 2 === 0 ? 1 : -1;
      ctx.save();
      ctx.translate(w * 0.5, y);
      ctx.rotate(dir * 0.55);
      ctx.beginPath();
      ctx.ellipse(dir * 52, 0, 56, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (styleKey === 'vinyl') {
    ctx.fillStyle = '#16181f';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(42, 42, w - 84, h * 0.42);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.66, 135, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    for (let r = 45; r < 130; r += 12) {
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.66, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.66, 28, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#dfd6c8';
    ctx.fillRect(44, 44, w - 88, h - 88);
    ctx.fillStyle = '#27272a';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.45, 118, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#8b5e3c';
    ctx.fillRect(w * 0.24, h * 0.48, w * 0.52, h * 0.28);
  }

  return makeColorTexture(c, 1, 1);
}

// 9. Realistic Monitor Screen Wallpaper
export function makeMonitorScreenTexture() {
  const w = 512, h = 288;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0f172a');
  g.addColorStop(0.55, '#1e293b');
  g.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle abstract wave wallpaper
  ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.beginPath();
  ctx.ellipse(w * 0.68, h * 0.42, 160, 88, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Minimal code window + clean taskbar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(36, 28, w - 130, h - 78);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  for (let r = 0; r < 8; r++) {
    ctx.fillRect(58, 52 + r * 18, 90 + ((r * 47) % 160), 6);
  }
  ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
  ctx.fillRect(0, h - 22, w, 22);

  return makeColorTexture(c, 1, 1);
}

// 10. Breathable Chair Mesh Texture
export function makeChairMeshTexture() {
  const size = 128;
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
}

// 11. Ceiling Light Soft Halo Gradient Texture
export function makeCeilingHaloTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 253, 244, 0.62)');
  g.addColorStop(0.28, 'rgba(255, 250, 236, 0.24)');
  g.addColorStop(0.65, 'rgba(255, 248, 230, 0.06)');
  g.addColorStop(1, 'rgba(255, 248, 230, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 12. Soft Floor Contact Shadow Texture
export function makeSoftContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(12,18,32,0.42)');
  g.addColorStop(0.6, 'rgba(12,18,32,0.14)');
  g.addColorStop(1, 'rgba(12,18,32,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

// 13. Mabe AC Front Panel Texture
export function makeMabeFrontTexture() {
  const w = 512, h = 160;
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
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, h * 0.72);
  ctx.lineTo(w - 16, h * 0.72);
  ctx.stroke();
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 21px Inter, sans-serif';
  ctx.fillText('mabe', 34, h * 0.62);
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(w - 42, h * 0.60, 6, 0, Math.PI * 2);
  ctx.fill();
  return makeColorTexture(canvas, 1, 1);
}

// 14. Piano Keys Texture
export function makePianoKeysTexture() {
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
}
