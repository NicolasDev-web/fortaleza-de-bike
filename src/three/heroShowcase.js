import * as THREE from 'three';
import { applyStudioEnvironment, createStudioLights } from './studioEnvironment.js';
import { createCyclistFactory } from './cyclistModel.js';

const BASE_YAW = -2.12; // 3/4 front-left angle showcasing bike, sculpted face, and left-chest crest

function createPedestalTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  // Asphalt base
  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  grad.addColorStop(0, '#3a4044');
  grad.addColorStop(0.78, '#2b3034');
  grad.addColorStop(1, '#1e2226');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle aggregate asphalt speckle
  for (let i = 0; i < 4500; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 24634.6345) % 1;
    const px = Math.abs(x) * size;
    const py = Math.abs(y) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Fortaleza green bike-lane band across the pedestal
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#0c7c5c';
  ctx.fillRect(-size * 0.6, -74, size * 1.2, 148);

  // Subtle weathered texture over green paint
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let i = -240; i < 240; i += 14) {
    ctx.fillRect(i, -74, 4, 148);
  }

  // Crisp white edge lines & dashed centerline
  ctx.fillStyle = 'rgba(245, 248, 246, 0.9)';
  ctx.fillRect(-size * 0.6, -74, size * 1.2, 6);
  ctx.fillRect(-size * 0.6, 68, size * 1.2, 6);

  ctx.setLineDash([28, 22]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-size * 0.55, 0);
  ctx.lineTo(size * 0.55, 0);
  ctx.stroke();
  ctx.restore();

  // Outer perimeter ring shadow
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.485, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Interactive 3D PBR hero showcase displaying the club cyclist on a bike-lane pedestal.
 */
export function createHeroShowcase({
  canvas,
  heroBox,
  crestEl,
  nameEl,
  nickEl,
  teamButtons = [],
  clubs = [],
  initialClubIndex = 0,
  reduceMotion = false,
  onClubChange,
}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const disposeEnv = applyStudioEnvironment(renderer, scene);
  const lights = createStudioLights(scene, { castShadows: true });
  lights.applyTheme(true, 1.48);
  lights.rim.position.set(-2.2, 2.85, -3.4);
  lights.rim.color.setHex(0x9fd8ff);
  lights.sun.position.set(3.0, 4.9, 3.6);

  const camera = new THREE.PerspectiveCamera(33, 1, 0.1, 30);
  const targetLook = new THREE.Vector3(0, 0.77, 0);
  camera.position.set(0.04, 1.25, 2.94);
  camera.lookAt(targetLook);

  // Pedestal group rotated together on drag
  const stageGroup = new THREE.Group();
  stageGroup.rotation.y = BASE_YAW;
  scene.add(stageGroup);

  const pedTex = createPedestalTexture();
  const pedTopMat = new THREE.MeshStandardMaterial({
    map: pedTex,
    roughness: 0.86,
    metalness: 0.05,
  });
  const pedSideMat = new THREE.MeshStandardMaterial({
    color: 0x1b2220,
    roughness: 0.7,
    metalness: 0.16,
  });

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.14, 0.065, 56),
    [pedSideMat, pedTopMat, pedSideMat]
  );
  pedestal.position.y = -0.0325;
  pedestal.receiveShadow = true;
  stageGroup.add(pedestal);

  // Dark brushed titanium trim ring around pedestal edge
  const trimRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.105, 0.009, 10, 64),
    new THREE.MeshStandardMaterial({ color: 0x5c6e68, roughness: 0.32, metalness: 0.78 })
  );
  trimRing.rotation.x = Math.PI / 2;
  trimRing.position.y = -0.004;
  stageGroup.add(trimRing);

  let dirty = true;
  const factory = createCyclistFactory(renderer, {
    onTextureReady: () => {
      dirty = true;
    },
  });
  factory.setTheme(true);

  let currentClubIdx = Math.max(0, Math.min(clubs.length - 1, initialClubIndex));
  const rider = factory.makeRider(clubs[currentClubIdx], currentClubIdx, { detail: 'high' });
  rider.shadow.visible = false; // Use real PCFSoftShadowMap on pedestal
  stageGroup.add(rider.root);

  let crank = 0.45;
  let wheel = 0;
  let idleTime = 0;
  let yawOffset = 0;
  let yawVel = 0;
  let dragging = false;
  let pointerId = null;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let totalMove = 0;

  function syncUI(club) {
    if (!club) return;
    if (crestEl) {
      crestEl.src = club.crestUrl;
      crestEl.alt = `Escudo do ${club.nome}`;
    }
    if (nameEl) nameEl.textContent = club.nome;
    if (nickEl) nickEl.textContent = club.apelido;

    teamButtons.forEach((btn, idx) => {
      const match = btn.dataset?.team ? btn.dataset.team === club.id : idx === currentClubIdx;
      btn.setAttribute('aria-pressed', String(match));
    });
  }

  function setClub(indexOrId) {
    if (!clubs.length) return;
    let idx = typeof indexOrId === 'number'
      ? ((indexOrId % clubs.length) + clubs.length) % clubs.length
      : clubs.findIndex((c) => c.id === indexOrId);
    if (idx < 0) idx = 0;

    currentClubIdx = idx;
    const club = clubs[idx];
    rider.setClub(club);
    rider.setSkin(idx);
    syncUI(club);
    dirty = true;
    onClubChange?.(club, idx);
  }

  syncUI(clubs[currentClubIdx]);

  // Team picker buttons
  const btnCleanups = [];
  teamButtons.forEach((btn, idx) => {
    const onClick = () => {
      const target = btn.dataset?.team || idx;
      setClub(target);
    };
    btn.addEventListener('click', onClick);
    btnCleanups.push(() => btn.removeEventListener('click', onClick));
  });

  // Pointer drag + quick tap to cycle club without fighting vertical scroll
  function onPointerDown(e) {
    if (e.target && e.target.closest('button')) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;

    pointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    totalMove = 0;
    dragging = true;
    yawVel = 0;
    heroBox?.classList.add('dragging');
    try {
      heroBox?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events without capture
    }
  }

  function onPointerMove(e) {
    if (!dragging || e.pointerId !== pointerId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - downY;
    lastX = e.clientX;
    totalMove = Math.hypot(e.clientX - downX, dy);

    const deltaYaw = dx * 0.011;
    yawOffset += deltaYaw;
    yawVel = deltaYaw * 48;
    stageGroup.rotation.y = BASE_YAW + yawOffset;
    dirty = true;
  }

  function onPointerUp(e) {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    pointerId = null;
    heroBox?.classList.remove('dragging');
    try {
      heroBox?.releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore
    }

    if (totalMove <= 6) {
      setClub((currentClubIdx + 1) % clubs.length);
    }
  }

  heroBox?.addEventListener('pointerdown', onPointerDown);
  heroBox?.addEventListener('pointermove', onPointerMove);
  heroBox?.addEventListener('pointerup', onPointerUp);
  heroBox?.addEventListener('pointercancel', onPointerUp);

  function resize() {
    const targetEl = heroBox || canvas;
    const w = Math.max(1, targetEl.clientWidth || 360);
    const h = Math.max(1, targetEl.clientHeight || 280);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Pull camera back gently on narrow viewports so full bike stays framed
    const dist = w / h < 1.15 ? 3.38 : 2.94;
    camera.position.set(0.04, 1.25, dist);
    camera.lookAt(targetLook);
    camera.updateProjectionMatrix();
    dirty = true;
  }

  resize();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  if (ro && (heroBox || canvas)) ro.observe(heroBox || canvas);
  window.addEventListener('resize', resize);

  function setTheme() {
    // Showcase locked in 100% dark studio lighting
    lights.applyTheme(true, 1.48);
    factory.setTheme(true);
    pedSideMat.color.setHex(0x1b2220);
    dirty = true;
  }

  function render() {
    renderer.render(scene, camera);
    dirty = false;
  }

  function tick(dt = 0.016, playing = true) {
    const safeDt = Math.min(0.1, Math.max(0, dt));

    if (!dragging && Math.abs(yawVel) > 0.0005) {
      yawOffset += yawVel * safeDt;
      yawVel *= Math.pow(0.04, safeDt);
      dirty = true;
    }

    if (playing && !reduceMotion) {
      crank += safeDt * 4.4;
      wheel += safeDt * 6.8;
      idleTime += safeDt;
      rider.pose(crank, wheel, { speed: 0.72, steer: Math.sin(idleTime * 0.9) * 0.08 });
      const gentleSway = dragging ? 0 : Math.sin(idleTime * 0.45) * 0.22;
      stageGroup.rotation.y = BASE_YAW + yawOffset + gentleSway;
      dirty = true;
    } else if (dirty) {
      stageGroup.rotation.y = BASE_YAW + yawOffset;
    }

    if (dirty) {
      render();
    }
  }

  // Initial draw
  rider.pose(crank, wheel, { speed: 0.5 });
  render();

  function dispose() {
    ro?.disconnect();
    window.removeEventListener('resize', resize);
    heroBox?.removeEventListener('pointerdown', onPointerDown);
    heroBox?.removeEventListener('pointermove', onPointerMove);
    heroBox?.removeEventListener('pointerup', onPointerUp);
    heroBox?.removeEventListener('pointercancel', onPointerUp);
    btnCleanups.forEach((fn) => fn());

    pedestal.geometry.dispose();
    pedTopMat.dispose();
    pedSideMat.dispose();
    pedTex.dispose();
    trimRing.geometry.dispose();
    trimRing.material.dispose();

    factory.dispose();
    disposeEnv();
    renderer.dispose();
  }

  return {
    tick,
    setClub,
    setTheme,
    getClub: () => clubs[currentClubIdx],
    render,
    dispose,
  };
}
