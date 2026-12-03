import * as THREE from 'three';

const crestCache = new Map();
let sharedFabricMaps = null;

/**
 * Loads and caches an HTMLImageElement for a club's official SVG crest.
 */
export function loadClubCrestImage(club) {
  const key = club?.crestUrl || club?.id;
  if (!key) return Promise.reject(new Error('Club missing crestUrl'));
  if (crestCache.has(key)) return crestCache.get(key);

  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = (err) => {
      crestCache.delete(key);
      reject(err);
    };
    img.src = club.crestUrl;
  });

  crestCache.set(key, promise);
  return promise;
}

function getFabricMicroMaps() {
  if (sharedFabricMaps) return sharedFabricMaps;

  // 32x32 repeating dry-fit piqué micro-knit tile
  const tile = document.createElement('canvas');
  tile.width = 32;
  tile.height = 32;
  const tctx = tile.getContext('2d');
  tctx.fillStyle = '#808080';
  tctx.fillRect(0, 0, 32, 32);

  for (let y = 0; y < 32; y += 4) {
    for (let x = 0; x < 32; x += 4) {
      const offset = (y / 4) % 2 === 0 ? 0 : 2;
      tctx.fillStyle = '#9a9a9a';
      tctx.fillRect((x + offset) % 32, y, 2, 2);
      tctx.fillStyle = '#686868';
      tctx.fillRect((x + offset + 2) % 32, y + 1, 2, 2);
    }
  }

  // 1024x1024 bump map aligned 1:1 with jersey UVs
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 1024;
  bumpCanvas.height = 1024;
  const bctx = bumpCanvas.getContext('2d');
  const pat = bctx.createPattern(tile, 'repeat');
  bctx.fillStyle = pat;
  bctx.fillRect(0, 0, 1024, 1024);

  // Collar ridge, zipper track (u=0.25 -> x=256), side seams (u=0, 0.5), pocket tops
  bctx.fillStyle = '#b4b4b4';
  bctx.fillRect(0, 0, 1024, 58);
  bctx.fillStyle = '#505050';
  bctx.fillRect(0, 58, 1024, 5);
  // Zipper track
  bctx.fillStyle = '#c8c8c8';
  bctx.fillRect(253, 55, 6, 885);
  // Side seams
  bctx.fillStyle = '#626262';
  bctx.fillRect(0, 60, 4, 900);
  bctx.fillRect(1020, 60, 4, 900);
  bctx.fillRect(510, 60, 4, 900);
  // 3 rear pockets (centered at u=0.75 -> x=768)
  bctx.fillStyle = '#a8a8a8';
  bctx.fillRect(618, 636, 300, 14);
  bctx.fillStyle = '#585858';
  bctx.fillRect(618, 650, 300, 4);
  bctx.fillRect(716, 650, 4, 224);
  bctx.fillRect(816, 650, 4, 224);
  bctx.fillRect(618, 872, 300, 6);
  // Race bib subtle raised edge on mid-lower back (centered at x=768, y=462..614)
  bctx.strokeStyle = '#b8b8b8';
  bctx.lineWidth = 4;
  bctx.strokeRect(704, 462, 128, 152);
  // Elastic hem
  bctx.fillStyle = '#929292';
  bctx.fillRect(0, 944, 1024, 80);

  // 1024x1024 roughness map (dry-fit matte ~0.78, slightly smoother on zipper/hem/crest)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 1024;
  roughCanvas.height = 1024;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#c8c8c8'; // ~0.78 roughness
  rctx.fillRect(0, 0, 1024, 1024);
  // Subtle mesh side panels (slightly more matte)
  rctx.fillStyle = '#dadada';
  rctx.fillRect(0, 120, 26, 800);
  rctx.fillRect(998, 120, 26, 800);
  rctx.fillRect(486, 120, 52, 800);
  // Zipper metallic track (smoother)
  rctx.fillStyle = '#606060';
  rctx.fillRect(253, 55, 6, 885);
  // Laminated Tyvek race bib (semi-matte satin finish)
  rctx.fillStyle = '#8e8e8e';
  rctx.fillRect(704, 462, 128, 152);
  // Silicone hem
  rctx.fillStyle = '#888888';
  rctx.fillRect(0, 950, 1024, 74);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;

  sharedFabricMaps = { bumpMap, roughnessMap };
  return sharedFabricMaps;
}

function drawCrestWithHalo(ctx, img, cx, cy, drawW, drawH, shadowAlpha = 0.45) {
  ctx.save();
  // Soft contrast glow so dark/white crests pop cleanly on any stripe color
  ctx.shadowColor = `rgba(0, 0, 0, ${shadowAlpha})`;
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2;
  ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);

  // Second crisp pass for razor-sharp emblem edges
  ctx.shadowColor = 'rgba(255, 255, 255, 0.22)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 0;
  ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawCrestFallbackBadge(ctx, club, cx, cy, w, h) {
  ctx.save();
  ctx.fillStyle = club.primary;
  ctx.strokeStyle = club.accent || '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.44, cy - h * 0.42);
  ctx.lineTo(cx + w * 0.44, cy - h * 0.42);
  ctx.lineTo(cx + w * 0.44, cy + h * 0.04);
  ctx.lineTo(cx, cy + h * 0.48);
  ctx.lineTo(cx - w * 0.44, cy + h * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Archivo, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(club.sigla || club.nome.slice(0, 3).toUpperCase(), cx, cy - 4);
  ctx.restore();
}

function paintJerseyCanvas(canvas, club, crestImg) {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');

  // Base fill
  ctx.fillStyle = club.primary;
  ctx.fillRect(0, 0, W, H);

  // Club stripes in body zone (y = 70 .. 944)
  const bodyTop = 64;
  const bodyBot = 946;
  const bodyH = bodyBot - bodyTop;
  const bands = club.bands || [[club.primary, 1]];
  const totalWeight = bands.reduce((acc, b) => acc + b[1], 0);

  if (club.kind === 'v') {
    // Vertical stripes aligned symmetrically across front (x=256) and back (x=768)
    const numRepeats = 8;
    const period = W / numRepeats;
    let xCursor = 0;
    for (let r = 0; r < numRepeats; r++) {
      for (const [color, weight] of bands) {
        const bw = (weight / totalWeight) * period;
        ctx.fillStyle = color;
        ctx.fillRect(xCursor, bodyTop, bw + 0.6, bodyH);
        xCursor += bw;
      }
    }
  } else {
    // Horizontal bands repeating cleanly across torso height
    const numRepeats = club.id === 'fer' ? 3 : 2;
    const period = bodyH / numRepeats;
    let yCursor = bodyTop;
    for (let r = 0; r < numRepeats; r++) {
      for (const [color, weight] of bands) {
        const bh = (weight / totalWeight) * period;
        ctx.fillStyle = color;
        ctx.fillRect(0, yCursor, W, bh + 0.6);
        yCursor += bh;
      }
    }
  }

  // Subtle fabric shading gradient for depth across torso sides & lower waist
  const sideGrad = ctx.createLinearGradient(0, 0, W, 0);
  sideGrad.addColorStop(0.0, 'rgba(0,0,0,0.12)');
  sideGrad.addColorStop(0.06, 'rgba(0,0,0,0)');
  sideGrad.addColorStop(0.44, 'rgba(0,0,0,0)');
  sideGrad.addColorStop(0.50, 'rgba(0,0,0,0.12)');
  sideGrad.addColorStop(0.56, 'rgba(0,0,0,0)');
  sideGrad.addColorStop(0.94, 'rgba(0,0,0,0)');
  sideGrad.addColorStop(1.0, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, bodyTop, W, bodyH);

  // Breathable mesh side panels (along u=0/1 and u=0.5)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.fillRect(0, 110, 22, 825);
  ctx.fillRect(W - 22, 110, 22, 825);
  ctx.fillRect(490, 110, 44, 825);

  // Athletic collar & shoulder yoke (top y=0..68)
  ctx.fillStyle = club.secondary === '#ffffff' ? club.primary : club.secondary;
  ctx.fillRect(0, 0, W, 56);
  ctx.fillStyle = club.accent || '#ffffff';
  ctx.fillRect(0, 52, W, 10);
  // Subtle inner collar edge
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 62, W, 4);

  // Elastic silicone hem (bottom y=946..1024)
  ctx.fillStyle = club.shortsColor || '#161616';
  ctx.fillRect(0, 946, W, 78);
  ctx.fillStyle = club.accent || '#ffffff';
  ctx.fillRect(0, 944, W, 6);

  // Front full-length hidden zipper centered at u = 0.25 (x = 256)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fillRect(253, 56, 6, 890);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(255, 56, 2, 890);
  // Metallic zipper pull tab near collar
  ctx.fillStyle = '#d4dde3';
  ctx.fillRect(250, 66, 12, 18);
  ctx.fillStyle = '#7b8790';
  ctx.fillRect(252, 70, 8, 10);

  // Side seam stitch lines
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  for (const sx of [23, 490, 534, W - 23]) {
    ctx.beginPath();
    ctx.moveTo(sx, 72);
    ctx.lineTo(sx, 940);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 3 Cycling Back Pockets centered at u = 0.75 (x = 768)
  const pocketX = 618;
  const pocketW = 300;
  const pocketY = 640;
  const pocketH = 232;

  // Pocket shadow & fabric body
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fillRect(pocketX - 3, pocketY + 4, pocketW + 6, pocketH + 4);

  ctx.fillStyle = club.primary;
  ctx.fillRect(pocketX, pocketY + 14, pocketW, pocketH - 14);
  // Subtle darker tint to separate pockets visually
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.fillRect(pocketX, pocketY + 14, pocketW, pocketH - 14);

  // Pocket top elastic trim
  ctx.fillStyle = club.accent || '#ffffff';
  ctx.fillRect(pocketX, pocketY, pocketW, 14);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(pocketX, pocketY + 14, pocketW, 4);

  // 3 pocket vertical dividers + curved lip shadows
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(pocketX + 98, pocketY + 2, 4, pocketH - 2);
  ctx.fillRect(pocketX + 198, pocketY + 2, 4, pocketH - 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pocketX + 1, pocketY + 1, pocketW - 2, pocketH - 2);

  // Small safety reflective tab below center pocket
  ctx.fillStyle = '#e8f1f5';
  ctx.fillRect(768 - 22, pocketY + pocketH + 16, 44, 10);

  // Official competition race bib on mid-lower back (u=0.75 -> x=768, y=462..614)
  // High-contrast silhouette anchor for chase camera celebrating founding years (FEC 18, CSC 14, FAC 33)
  const bibW = 128;
  const bibH = 152;
  const bibX = 768 - bibW / 2;
  const bibY = 462;
  const bibNum = club.id === 'for' ? '18' : club.id === 'cea' ? '14' : '33';

  ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
  ctx.fillRect(bibX - 3, bibY + 4, bibW + 6, bibH + 4);
  ctx.fillStyle = '#f6f8fa';
  ctx.fillRect(bibX, bibY, bibW, bibH);
  ctx.fillStyle = club.primary;
  ctx.fillRect(bibX, bibY, bibW, 28);
  ctx.fillStyle = club.accent || '#ffffff';
  ctx.fillRect(bibX, bibY + 28, bibW, 5);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px "IBM Plex Mono", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GP BEIRA-MAR', 768, bibY + 15);

  ctx.save();
  ctx.translate(768, bibY + 95);
  ctx.scale(1, 1.42);
  ctx.fillStyle = '#14181d';
  ctx.font = '900 58px Archivo, Arial, sans-serif';
  ctx.fillText(bibNum, 0, 0);
  ctx.restore();

  // Safety pins at the 4 corners of the bib
  ctx.fillStyle = '#8a96a0';
  for (const [px, py] of [
    [bibX + 8, bibY + 8],
    [bibX + bibW - 14, bibY + 8],
    [bibX + 8, bibY + bibH - 12],
    [bibX + bibW - 14, bibY + bibH - 12],
  ]) {
    ctx.fillRect(px, py, 6, 4);
  }
  ctx.restore();

  // Torso UV aspect compensation (~1.84x vertical texel density vs circumferential)
  const uvAspectComp = 1.84;

  // LEFT CHEST CREST (u = 0.328 -> x = 336, y = 332)
  // Positioned clearly on the left pectoral (+X / -Z), unmirrored
  const chestX = 336;
  const chestY = 332;
  const chestW = 76;

  // UPPER BACK CREST (u = 0.75 -> x = 768, y = 305)
  const backX = 768;
  const backY = 305;
  const backW = 94;

  if (crestImg) {
    const natW = crestImg.naturalWidth || crestImg.width || 310;
    const natH = crestImg.naturalHeight || crestImg.height || 400;
    const ratio = natH / natW;
    const chestH = chestW * ratio * uvAspectComp;
    const backH = backW * ratio * uvAspectComp;

    drawCrestWithHalo(ctx, crestImg, chestX, chestY, chestW, chestH, 0.5);
    drawCrestWithHalo(ctx, crestImg, backX, backY, backW, backH, 0.5);
  } else {
    drawCrestFallbackBadge(ctx, club, chestX, chestY, chestW, chestW * 1.15 * uvAspectComp);
    drawCrestFallbackBadge(ctx, club, backX, backY, backW, backW * 1.15 * uvAspectComp);
  }

  // Subtle club sigla print at center-back collar nape
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = 'bold 20px Archivo, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(club.sigla || '', 768, 30);
  ctx.restore();
}

function paintHelmetCanvas(canvas, club, crestImg) {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');

  // Glossy shell base
  ctx.fillStyle = club.helmet;
  ctx.fillRect(0, 0, W, H);

  // Subtle aero highlight band & lower rim trim
  ctx.fillStyle = club.helmetAccent || club.accent;
  ctx.fillRect(0, H * 0.76, W, H * 0.08);
  ctx.fillStyle = club.accent || '#ffffff';
  ctx.fillRect(0, H * 0.84, W, H * 0.025);

  // Center racing stripe (front u=0.25 -> x=128, back u=0.75 -> x=384)
  ctx.fillStyle = club.helmetAccent || club.accent;
  ctx.fillRect(104, 0, 48, H * 0.78);
  ctx.fillRect(360, 0, 48, H * 0.78);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(100, 0, 4, H * 0.78);
  ctx.fillRect(152, 0, 4, H * 0.78);

  // Dark matte lower polycarbonate lip
  ctx.fillStyle = '#181c20';
  ctx.fillRect(0, H * 0.865, W, H * 0.135);

  // Mini official crests on front brow (x=128) & both sides (x=48, x=208)
  if (crestImg) {
    const natW = crestImg.naturalWidth || crestImg.width || 310;
    const natH = crestImg.naturalHeight || crestImg.height || 400;
    const ratio = natH / natW;
    const wFront = 34;
    const hFront = wFront * ratio * 1.45;
    drawCrestWithHalo(ctx, crestImg, 128, 330, wFront, hFront, 0.55);

    const wSide = 28;
    const hSide = wSide * ratio * 1.45;
    drawCrestWithHalo(ctx, crestImg, 214, 345, wSide, hSide, 0.5);
    drawCrestWithHalo(ctx, crestImg, 42, 345, wSide, hSide, 0.5);
  }
}

function paintSockCanvas(club) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = club.sockColor || club.primary;
  ctx.fillRect(0, 0, 256, 256);

  // Double athletic cuff bands at top of sock (canvasY = 16..64)
  ctx.fillStyle = club.accent || '#ffffff';
  ctx.fillRect(0, 18, 256, 16);
  ctx.fillStyle = club.secondary === club.sockColor ? club.accent : club.secondary;
  ctx.fillRect(0, 44, 256, 12);

  // Subtle vertical knit ribs
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  for (let x = 0; x < 256; x += 8) {
    ctx.fillRect(x, 0, 3, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates PBR cycling kit & frame materials for a club, automatically updating
 * textures once the club's official SVG crest finishes loading.
 */
export function createJerseyMaterials(club, { onReady } = {}) {
  const { bumpMap, roughnessMap } = getFabricMicroMaps();

  const jerseyCanvas = document.createElement('canvas');
  jerseyCanvas.width = 1024;
  jerseyCanvas.height = 1024;
  paintJerseyCanvas(jerseyCanvas, club, null);

  const jerseyTex = new THREE.CanvasTexture(jerseyCanvas);
  jerseyTex.colorSpace = THREE.SRGBColorSpace;
  jerseyTex.anisotropy = 8;

  const jerseyMat = new THREE.MeshStandardMaterial({
    map: jerseyTex,
    bumpMap,
    bumpScale: 0.0038,
    roughnessMap,
    roughness: 1.0,
    metalness: 0.04,
  });

  const helmetCanvas = document.createElement('canvas');
  helmetCanvas.width = 512;
  helmetCanvas.height = 512;
  paintHelmetCanvas(helmetCanvas, club, null);

  const helmetTex = new THREE.CanvasTexture(helmetCanvas);
  helmetTex.colorSpace = THREE.SRGBColorSpace;
  helmetTex.anisotropy = 8;

  const helmetMat = new THREE.MeshPhysicalMaterial({
    map: helmetTex,
    roughness: 0.22,
    metalness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });

  const shortsMat = new THREE.MeshStandardMaterial({
    color: club.shortsColor || '#15181c',
    roughness: 0.72,
    metalness: 0.04,
  });

  const sockTex = paintSockCanvas(club);
  const sockMat = new THREE.MeshStandardMaterial({
    map: sockTex,
    roughness: 0.82,
    metalness: 0.02,
  });

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: club.frameColor || club.primary,
    metalness: 0.58,
    roughness: 0.22,
    clearcoat: 0.92,
    clearcoatRoughness: 0.1,
  });

  const frameAccentMat = new THREE.MeshPhysicalMaterial({
    color: club.frameAccent || club.accent,
    metalness: 0.5,
    roughness: 0.26,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const ready = loadClubCrestImage(club)
    .then((img) => {
      paintJerseyCanvas(jerseyCanvas, club, img);
      jerseyTex.needsUpdate = true;

      paintHelmetCanvas(helmetCanvas, club, img);
      helmetTex.needsUpdate = true;

      onReady?.();
      return img;
    })
    .catch(() => {
      onReady?.();
      return null;
    });

  return {
    jerseyMat,
    helmetMat,
    shortsMat,
    sockMat,
    frameMat,
    frameAccentMat,
    ready,
  };
}

function paintBannerCanvas(canvas, club, crestImg) {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');

  // Rich club gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, club.primary);
  bg.addColorStop(1, club.secondary === '#ffffff' ? '#181b1f' : club.secondary);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Diagonal racing stripes accent on right
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = club.accent || '#ffffff';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    const x0 = 330 + i * 56;
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + 30, 0);
    ctx.lineTo(x0 - 45, H);
    ctx.lineTo(x0 - 75, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Crisp top & bottom border trim
  ctx.fillStyle = club.accent || '#ffffff';
  ctx.fillRect(0, 0, W, 10);
  ctx.fillRect(0, H - 10, W, 10);

  // Crest on left side
  const crestCx = 108;
  const crestCy = H / 2;
  if (crestImg) {
    const natW = crestImg.naturalWidth || crestImg.width || 310;
    const natH = crestImg.naturalHeight || crestImg.height || 400;
    const maxH = 174;
    const maxW = 148;
    const scale = Math.min(maxW / natW, maxH / natH);
    drawCrestWithHalo(ctx, crestImg, crestCx, crestCy, natW * scale, natH * scale, 0.55);
  } else {
    drawCrestFallbackBadge(ctx, club, crestCx, crestCy, 112, 132);
  }

  // Club typography on right (auto-fit within 286px so long names like FERROVIÁRIO never clip)
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  const titleText = club.nome.toUpperCase();
  let fontSize = 46;
  ctx.font = `800 ${fontSize}px Archivo, Arial, sans-serif`;
  while (fontSize > 30 && ctx.measureText(titleText).width > 284) {
    fontSize -= 2;
    ctx.font = `800 ${fontSize}px Archivo, Arial, sans-serif`;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleText, 200, 102, 288);

  ctx.fillStyle = club.accent === '#ffffff' ? '#e2ece8' : club.accent;
  ctx.font = '600 22px "IBM Plex Mono", monospace';
  ctx.fillText(`${club.sigla} · ${club.apelido}`, 202, 156, 286);
  ctx.restore();
}

/**
 * Creates a 512x256 banner CanvasTexture for race gates/portals with official club SVG crest.
 */
export function createCrestBannerTexture(club) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  paintBannerCanvas(canvas, club, null);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  loadClubCrestImage(club)
    .then((img) => {
      paintBannerCanvas(canvas, club, img);
      tex.needsUpdate = true;
    })
    .catch(() => {});

  return tex;
}
