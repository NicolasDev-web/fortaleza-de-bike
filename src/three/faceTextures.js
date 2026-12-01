import * as THREE from 'three';

const faceMaterialCache = new Map();

function parseHex(hex) {
  const clean = String(hex || '#b87d56').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

function rgba({ r, g, b }, a = 1) {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

function mixRgb(a, b, t) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

const IRIS_PALETTES = [
  { outer: '#2c190e', inner: '#663c20', rim: '#160b05' },
  { outer: '#3a2412', inner: '#8a592b', rim: '#1d1108' },
  { outer: '#1d1410', inner: '#473022', rim: '#0d0806' },
  { outer: '#2a2216', inner: '#6e5c35', rim: '#14100a' },
];

function drawEye(ctx, cx, cy, side, skinBase, irisPalette, lashColor) {
  ctx.save();

  // Orbital socket soft shading
  const socketGrad = ctx.createRadialGradient(cx, cy - 2, 3, cx, cy, 24);
  socketGrad.addColorStop(0, rgba(mixRgb(skinBase, { r: 28, g: 14, b: 10 }, 0.36), 0.5));
  socketGrad.addColorStop(1, rgba(skinBase, 0));
  ctx.fillStyle = socketGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 1, 22, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Almond eye clipping shape
  const eyeW = 11.5;
  const eyeH = 5.4;
  ctx.beginPath();
  ctx.moveTo(cx - eyeW, cy + 0.5);
  ctx.quadraticCurveTo(cx, cy - eyeH * 1.45, cx + eyeW, cy + 0.5);
  ctx.quadraticCurveTo(cx, cy + eyeH * 1.15, cx - eyeW, cy + 0.5);
  ctx.closePath();

  ctx.save();
  ctx.clip();

  // Warm natural sclera
  const scleraGrad = ctx.createLinearGradient(cx, cy - eyeH, cx, cy + eyeH);
  scleraGrad.addColorStop(0, '#cfc2bc');
  scleraGrad.addColorStop(0.32, '#f1eae5');
  scleraGrad.addColorStop(1, '#e4dad4');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(cx - eyeW - 2, cy - eyeH - 2, eyeW * 2 + 4, eyeH * 2 + 4);

  // Subtle inner/outer corner warmth
  const cornerWarm = rgba(mixRgb(skinBase, { r: 165, g: 68, b: 60 }, 0.55), 0.35);
  ctx.fillStyle = cornerWarm;
  ctx.beginPath();
  ctx.arc(cx - side * (eyeW - 1), cy + 0.5, 3, 0, Math.PI * 2);
  ctx.fill();

  // Iris with radial gradient & dark limbal ring
  const irisR = 4.6;
  const irisX = cx;
  const irisY = cy - 0.2;
  const irisGrad = ctx.createRadialGradient(irisX, irisY + 0.8, 1.0, irisX, irisY, irisR);
  irisGrad.addColorStop(0, irisPalette.inner);
  irisGrad.addColorStop(0.72, irisPalette.outer);
  irisGrad.addColorStop(1, irisPalette.rim);
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(irisX, irisY, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Pupil
  ctx.fillStyle = '#0c0b0b';
  ctx.beginPath();
  ctx.arc(irisX, irisY, 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Upper eyelid drop shadow over sclera & iris
  ctx.fillStyle = 'rgba(18, 10, 8, 0.28)';
  ctx.fillRect(cx - eyeW - 2, cy - eyeH - 2, eyeW * 2 + 4, eyeH * 0.72);

  // Crisp studio catchlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.arc(irisX - 1.4, irisY - 1.4, 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.arc(irisX + 1.3, irisY + 1.1, 0.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // end eye clip

  // Upper lash line & eyelid crease
  ctx.strokeStyle = lashColor;
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - eyeW - 0.5, cy + 0.5);
  ctx.quadraticCurveTo(cx, cy - eyeH * 1.45, cx + eyeW + 0.5, cy + 0.5);
  ctx.stroke();

  // Upper lid crease
  ctx.strokeStyle = rgba(mixRgb(skinBase, { r: 22, g: 12, b: 10 }, 0.48), 0.55);
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(cx - eyeW + 1, cy - 3.0);
  ctx.quadraticCurveTo(cx, cy - eyeH * 2.05, cx + eyeW - 1, cy - 2.6);
  ctx.stroke();

  // Subtle lower eyelid contour
  ctx.strokeStyle = rgba(mixRgb(skinBase, { r: 40, g: 20, b: 16 }, 0.42), 0.42);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - eyeW + 2, cy + 1.2);
  ctx.quadraticCurveTo(cx, cy + eyeH * 1.2, cx + eyeW - 2, cy + 1.2);
  ctx.stroke();

  ctx.restore();
}

function drawEyebrow(ctx, cx, cy, side, browColor) {
  ctx.save();
  ctx.strokeStyle = browColor;
  ctx.lineCap = 'round';

  // Inner brow -> arch -> outer tail
  const x0 = cx - side * 12;
  const xMid = cx + side * 3;
  const x1 = cx + side * 14.5;

  ctx.lineWidth = 4.2;
  ctx.globalAlpha = 0.86;
  ctx.beginPath();
  ctx.moveTo(x0, cy + 2.2);
  ctx.quadraticCurveTo(xMid, cy - 4.2, x1, cy + 1.4);
  ctx.stroke();

  // Fine brow hairs for natural texture
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.55;
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const bx = x0 + (x1 - x0) * t;
    const by = cy + 2 - Math.sin(t * Math.PI) * 3.8;
    ctx.beginPath();
    ctx.moveTo(bx, by + 1.5);
    ctx.lineTo(bx + side * 2.2, by - 2.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFacialHair(ctx, skinBase, hairRgb, style) {
  if (style === 0) return;

  ctx.save();
  const stubbleAlpha = style === 1 ? 0.36 : 0.22;
  const beardGrad = ctx.createRadialGradient(256, 368, 12, 256, 368, 76);
  beardGrad.addColorStop(0, rgba(hairRgb, stubbleAlpha));
  beardGrad.addColorStop(0.75, rgba(hairRgb, stubbleAlpha * 0.72));
  beardGrad.addColorStop(1, rgba(hairRgb, 0));

  // Jaw & chin beard shadow
  ctx.fillStyle = beardGrad;
  ctx.beginPath();
  ctx.moveTo(192, 308);
  ctx.quadraticCurveTo(202, 385, 256, 412);
  ctx.quadraticCurveTo(310, 385, 320, 308);
  ctx.quadraticCurveTo(298, 350, 256, 355);
  ctx.quadraticCurveTo(214, 350, 192, 308);
  ctx.closePath();
  ctx.fill();

  // Athletic mustache & soul patch
  if (style === 1) {
    ctx.fillStyle = rgba(hairRgb, 0.42);
    ctx.beginPath();
    ctx.moveTo(230, 333);
    ctx.quadraticCurveTo(256, 325, 282, 333);
    ctx.quadraticCurveTo(286, 340, 276, 341);
    ctx.quadraticCurveTo(256, 335, 236, 341);
    ctx.quadraticCurveTo(226, 340, 230, 333);
    ctx.fill();

    // Fine stubble dots across jaw
    ctx.fillStyle = rgba(mixRgb(skinBase, hairRgb, 0.75), 0.35);
    for (let i = 0; i < 420; i++) {
      const rx = ((Math.sin(i * 19.31) * 43758.5) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 73.17) * 29431.7) % 1 + 1) % 1;
      const px = 200 + rx * 112;
      const py = 330 + ry * 72;
      const dx = (px - 256) / 56;
      const dy = (py - 365) / 38;
      if (dx * dx + dy * dy < 0.95 && !(Math.abs(px - 256) < 22 && py > 340 && py < 358)) {
        ctx.fillRect(px, py, 1.3, 1.3);
      }
    }
  }
  ctx.restore();
}

function paintFaceColorCanvas(skinHex, variantIdx) {
  const W = 512;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const skin = parseHex(skinHex);
  const skinShadow = mixRgb(skin, { r: 28, g: 12, b: 8 }, 0.38);
  const skinDeep = mixRgb(skin, { r: 18, g: 8, b: 6 }, 0.56);
  const skinHighlight = mixRgb(skin, { r: 255, g: 238, b: 224 }, 0.22);
  const cheekWarmth = mixRgb(skin, { r: 210, g: 82, b: 64 }, 0.34);
  const hairRgb = { r: 24, g: 19, b: 17 };
  const irisPalette = IRIS_PALETTES[variantIdx % IRIS_PALETTES.length];

  // Base skin fill
  ctx.fillStyle = rgba(skin, 1);
  ctx.fillRect(0, 0, W, H);

  // Subtle under-chin / neck shading & back cranium hair tone
  const vertGrad = ctx.createLinearGradient(0, 0, 0, H);
  vertGrad.addColorStop(0.0, rgba(hairRgb, 0.85));
  vertGrad.addColorStop(0.24, rgba(skin, 0));
  vertGrad.addColorStop(0.78, rgba(skin, 0));
  vertGrad.addColorStop(1.0, rgba(skinShadow, 0.52));
  ctx.fillStyle = vertGrad;
  ctx.fillRect(0, 0, W, H);

  // Back of head / sideburns hairline (u < 0.28 and u > 0.72)
  ctx.fillStyle = rgba(hairRgb, 0.94);
  ctx.fillRect(0, 0, 148, 360);
  ctx.fillRect(364, 0, 148, 360);
  // Soft forehead hairline arch
  const hairGrad = ctx.createLinearGradient(0, 85, 0, 185);
  hairGrad.addColorStop(0, rgba(hairRgb, 0.96));
  hairGrad.addColorStop(0.65, rgba(hairRgb, 0.55));
  hairGrad.addColorStop(1, rgba(hairRgb, 0));
  ctx.fillStyle = hairGrad;
  ctx.fillRect(130, 80, 252, 105);

  // Forehead & cheekbone luminance
  const foreheadGlow = ctx.createRadialGradient(256, 188, 10, 256, 188, 66);
  foreheadGlow.addColorStop(0, rgba(skinHighlight, 0.45));
  foreheadGlow.addColorStop(1, rgba(skin, 0));
  ctx.fillStyle = foreheadGlow;
  ctx.fillRect(175, 130, 162, 110);

  // Healthy athletic cheek warmth (zygomatic arches)
  for (const cx of [208, 304]) {
    const cg = ctx.createRadialGradient(cx, 282, 4, cx, 282, 36);
    cg.addColorStop(0, rgba(cheekWarmth, 0.42));
    cg.addColorStop(1, rgba(skin, 0));
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx, 282, 36, 0, Math.PI * 2);
    ctx.fill();
  }

  // Facial hair / stubble variation (variant 0: clean, 1: short athletic beard, 2: light 5-o'clock, 3: clean)
  const hairStyle = variantIdx % 4 === 1 ? 1 : variantIdx % 4 === 2 ? 2 : 0;
  drawFacialHair(ctx, skin, hairRgb, hairStyle);

  // Nose bridge highlight & anatomical sidewall/nostril shading (x=256, y=242..306)
  const noseSideGrad = ctx.createLinearGradient(236, 0, 276, 0);
  noseSideGrad.addColorStop(0, rgba(skinShadow, 0));
  noseSideGrad.addColorStop(0.26, rgba(skinShadow, 0.42));
  noseSideGrad.addColorStop(0.5, rgba(skinHighlight, 0.42));
  noseSideGrad.addColorStop(0.74, rgba(skinShadow, 0.42));
  noseSideGrad.addColorStop(1, rgba(skinShadow, 0));
  ctx.fillStyle = noseSideGrad;
  ctx.fillRect(236, 240, 40, 62);

  // Nose tip highlight & soft nostrils
  const noseTip = ctx.createRadialGradient(256, 297, 2, 256, 297, 13);
  noseTip.addColorStop(0, rgba(skinHighlight, 0.48));
  noseTip.addColorStop(1, rgba(skin, 0));
  ctx.fillStyle = noseTip;
  ctx.beginPath();
  ctx.arc(256, 297, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = rgba(skinDeep, 0.62);
  ctx.beginPath();
  ctx.ellipse(247, 303, 4.2, 2.3, 0.25, 0, Math.PI * 2);
  ctx.ellipse(265, 303, 4.2, 2.3, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Underside nose shadow + subtle philtrum
  ctx.fillStyle = rgba(skinShadow, 0.45);
  ctx.beginPath();
  ctx.ellipse(256, 307, 10, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = rgba(skinShadow, 0.35);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(252, 314);
  ctx.lineTo(253, 336);
  ctx.moveTo(260, 314);
  ctx.lineTo(259, 336);
  ctx.stroke();

  // Confident athletic lips (x=256, y=346)
  const upperLipCol = mixRgb(skin, { r: 146, g: 58, b: 56 }, 0.48);
  const lowerLipCol = mixRgb(skin, { r: 176, g: 82, b: 78 }, 0.42);
  const lipLineCol = mixRgb(skin, { r: 44, g: 16, b: 16 }, 0.68);

  // Upper lip with cupid's bow
  ctx.fillStyle = rgba(upperLipCol, 0.92);
  ctx.beginPath();
  ctx.moveTo(236, 348);
  ctx.quadraticCurveTo(246, 340, 252, 342);
  ctx.lineTo(256, 344);
  ctx.lineTo(260, 342);
  ctx.quadraticCurveTo(266, 340, 276, 348);
  ctx.quadraticCurveTo(256, 350, 236, 348);
  ctx.closePath();
  ctx.fill();

  // Lower lip + soft highlight
  ctx.fillStyle = rgba(lowerLipCol, 0.92);
  ctx.beginPath();
  ctx.moveTo(237, 348);
  ctx.quadraticCurveTo(256, 360, 275, 348);
  ctx.quadraticCurveTo(256, 350, 237, 348);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rgba(skinHighlight, 0.36);
  ctx.beginPath();
  ctx.ellipse(256, 352, 9, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mouth parting line with subtle confident corners
  ctx.strokeStyle = rgba(lipLineCol, 0.85);
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(235, 347.5);
  ctx.quadraticCurveTo(256, 350.2, 277, 347.5);
  ctx.stroke();

  // Chin cleft / shadow under lower lip
  const underLip = ctx.createRadialGradient(256, 363, 2, 256, 363, 14);
  underLip.addColorStop(0, rgba(skinShadow, 0.38));
  underLip.addColorStop(1, rgba(skin, 0));
  ctx.fillStyle = underLip;
  ctx.beginPath();
  ctx.ellipse(256, 363, 15, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (u = 0.5 ± 0.068 -> x = 221 and 291, y = 246)
  const lashCol = rgba(hairRgb, 0.92);
  drawEye(ctx, 221, 246, -1, skin, irisPalette, lashCol);
  drawEye(ctx, 291, 246, 1, skin, irisPalette, lashCol);

  // Expressive eyebrows along supraorbital arch (y = 220)
  const browCol = rgba(hairRgb, 0.9);
  drawEyebrow(ctx, 221, 220, -1, browCol);
  drawEyebrow(ctx, 291, 220, 1, browCol);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function paintFaceRoughnessCanvas(variantIdx) {
  const W = 512;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Base matte skin (~0.66 roughness)
  ctx.fillStyle = '#a8a8a8';
  ctx.fillRect(0, 0, W, H);

  // Hair / stubble slightly rougher (~0.88)
  ctx.fillStyle = '#e0e0e0';
  ctx.fillRect(0, 0, 148, 350);
  ctx.fillRect(364, 0, 148, 350);
  if (variantIdx % 4 === 1) {
    ctx.beginPath();
    ctx.ellipse(256, 372, 56, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Satin T-zone & cheekbones (~0.42 roughness)
  const satin = ctx.createRadialGradient(256, 250, 14, 256, 250, 90);
  satin.addColorStop(0, '#6e6e6e');
  satin.addColorStop(1, 'rgba(168, 168, 168, 0)');
  ctx.fillStyle = satin;
  ctx.fillRect(160, 155, 192, 200);

  // Glossy eyeballs (~0.14 roughness)
  ctx.fillStyle = '#242424';
  ctx.beginPath();
  ctx.ellipse(221, 246, 11, 5.5, 0, 0, Math.PI * 2);
  ctx.ellipse(291, 246, 11, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const roughnessMap = new THREE.CanvasTexture(canvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;
  return roughnessMap;
}

/**
 * Creates and caches PBR facial materials (512x512 sRGB color map + roughnessMap)
 * for a given skin hex color and peloton variant index.
 */
export function createFaceMaterials(skinHex, variantIdx = 0) {
  const key = `${skinHex}_${variantIdx}`;
  if (faceMaterialCache.has(key)) {
    return faceMaterialCache.get(key);
  }

  const map = paintFaceColorCanvas(skinHex, variantIdx);
  const roughnessMap = paintFaceRoughnessCanvas(variantIdx);

  const headMat = new THREE.MeshStandardMaterial({
    map,
    roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
  });

  const result = {
    headMat,
    map,
    roughnessMap,
    dispose() {
      map.dispose();
      roughnessMap.dispose();
      headMat.dispose();
      faceMaterialCache.delete(key);
    },
  };

  faceMaterialCache.set(key, result);
  return result;
}
