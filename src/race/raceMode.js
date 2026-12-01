import * as THREE from 'three';
import { CLUBS } from '../config/clubs.js';
import { applyStudioEnvironment, createStudioLights } from '../three/studioEnvironment.js';
import { createCrestBannerTexture } from '../three/crestTextures.js';
import { createCyclistFactory } from '../three/cyclistModel.js';
import { openRaceOverlay, closeRaceOverlay } from '../transitions/modalTransition.js';
import { buildBeiraMarCircuit } from './routeBuilder.js';
import { preloadFortalezaModels } from './modelLoader.js';
import { buildCorridorWorld } from './corridorWorld.js';
import { createRaceSimulation } from './racePhysics.js';
import { createRaceOverlayDom, createRaceHudController } from './raceHud.js';

const CAM_MODES = [
  { id: 'chase', label: 'perseguição' },
  { id: 'low', label: 'pelotão' },
  { id: 'fp', label: '1ª pessoa' },
];

export function createRaceMode({
  data,
  triggerEl,
  getCss,
  isDark,
  reduceMotion,
  getSelectedClub,
  onClubSync,
  onActiveChange,
}) {
  const circuit = buildBeiraMarCircuit(data);
  const ov = createRaceOverlayDom(circuit);
  const hud = createRaceHudController(ov, getCss);
  const cv = ov.querySelector('.r-cv');

  const touch =
    window.matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
  if (touch) ov.classList.add('touch');

  let renderer = null;
  let scene = null;
  let cam = null;
  let lights = null;
  let factory = null;
  let world = null;
  let loadedModels = null;
  let riderMeshes = [];
  let sim = null;
  let envDispose = null;

  let selectedClubId = (getSelectedClub?.() || CLUBS[0]).id;
  let phase = 'closed'; // closed | lobby | countdown | racing | podium
  let camIdx = 0;
  let countdownTimer = 0;
  let raf = 0;
  let lastT = 0;
  let hudClock = 0;
  let announcedMilestones = new Set();

  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const keys = { up: 0, down: 0, left: 0, right: 0, turbo: 0 };

  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    envDispose = applyStudioEnvironment(renderer, scene);
    cam = new THREE.PerspectiveCamera(62, 1, 0.2, 3200);
    lights = createStudioLights(scene, { castShadows: true });
    lights.sun.shadow.camera.left = -42;
    lights.sun.shadow.camera.right = 42;
    lights.sun.shadow.camera.top = 42;
    lights.sun.shadow.camera.bottom = -42;
    lights.sun.shadow.camera.near = 2;
    lights.sun.shadow.camera.far = 160;

    factory = createCyclistFactory(renderer);
  }

  function setupMatch(startPhase) {
    ensureRenderer();
    if (world) world.dispose();
    world = buildCorridorWorld({
      scene,
      circuit,
      isDark: isDark(),
      createCrestBannerTexture,
      models: loadedModels,
    });

    // Iluminação realista de Hora Azul costeira (sem superexposição, sombras suaves)
    lights.applyTheme(true, 1.35);
    lights.hemi.intensity = 1.05;
    lights.sun.intensity = 1.75;
    lights.fill.intensity = 0.65;
    renderer.toneMappingExposure = 1.06;
    if (scene.environmentIntensity !== undefined) {
      scene.environmentIntensity = 0.72;
    }
    factory.setTheme(true);

    riderMeshes.forEach((m) => scene.remove(m.root));
    sim = createRaceSimulation(circuit, selectedClubId);
    riderMeshes = sim.racers.map((r) => {
      const m = factory.makeRider(r.club, r.skinIdx, { detail: 'high' });
      scene.add(m.root);
      return m;
    });

    announcedMilestones = new Set();

    const pSm = circuit.sampleAtS(sim.player.s);
    const startPos = pSm.pos.clone().addScaledVector(pSm.right, sim.player.lane);
    camPos.copy(startPos).addScaledVector(pSm.tangent, -8).add(new THREE.Vector3(0, 3.8, 0));
    camLook.copy(startPos).addScaledVector(pSm.tangent, 12).add(new THREE.Vector3(0, 1.1, 0));

    phase = startPhase;
    countdownTimer = 3.2;
    hud.setPhase(phase, touch);
    updateCamBtn();
    resize();

    if (startPhase === 'racing' || startPhase === 'countdown') {
      hud.showHint(
        touch
          ? 'Segure Pedala, use ◀ ▶ para mudar de faixa e Turbo para arrancar.'
          : 'W/↑ pedala · A/D ou ←/→ desvia · Shift ou Espaço Turbo · C troca câmera · Esc sai'
      );
    }
  }

  function updateCamBtn() {
    const btn = hud.$('rCam');
    if (btn) {
      btn.innerHTML = `Câmera: ${CAM_MODES[camIdx].label} <kbd>C</kbd>`;
    }
  }

  function syncClubButtons() {
    ov.querySelectorAll('.r-club-opt').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.club === selectedClubId));
    });
  }

  function resize() {
    if (!renderer) return;
    const w = ov.clientWidth || window.innerWidth;
    const h = ov.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }

  function syncRidersToScene() {
    sim.racers.forEach((r, idx) => {
      const m = riderMeshes[idx];
      if (!m) return;
      const sm = circuit.sampleAtS(r.s);
      const wx = sm.pos.x + sm.right.x * r.lane;
      const wz = sm.pos.z + sm.right.z * r.lane;
      const yaw = Math.atan2(-sm.tangent.z, sm.tangent.x) - r.steer * 0.16;

      m.root.position.set(wx, 0.02, wz);
      m.root.rotation.y = yaw;
      m.lean.rotation.x = r.lean;
      m.pose(r.crank, r.wheel, {
        sprint: r.sprinting ? 1 : 0,
        steer: -r.steer * 0.3,
        speed: r.v,
      });

      const hideFirstPerson = r.isPlayer && CAM_MODES[camIdx].id === 'fp' && phase === 'racing';
      m.head.visible = !hideFirstPerson;
      m.helmet.visible = !hideFirstPerson;
      m.torso.visible = !hideFirstPerson;
    });
  }

  function updateCamera(dt) {
    const p = sim.player;
    const sm = circuit.sampleAtS(p.s);
    const pPos = sm.pos.clone().addScaledVector(sm.right, p.lane);

    lights.sun.position.set(pPos.x - 22, 34, pPos.z + 18);
    lights.sun.target.position.copy(pPos);
    lights.sun.target.updateMatrixWorld();

    if (phase === 'lobby' || phase === 'podium') {
      const ang = performance.now() * 0.00035;
      desiredPos.set(
        pPos.x + Math.cos(ang) * 7.6,
        pPos.y + 2.55,
        pPos.z + Math.sin(ang) * 7.6
      );
      desiredLook.copy(pPos).add(new THREE.Vector3(0, 1.05, 0));
      camPos.lerp(desiredPos, Math.min(1, dt * 4));
      camLook.lerp(desiredLook, Math.min(1, dt * 5));
      cam.fov = 52;
    } else {
      const mode = CAM_MODES[camIdx].id;
      if (mode === 'fp') {
        const bob = reduceMotion ? 0 : Math.sin(p.crank * 2) * 0.015 * Math.min(1, p.v / 5);
        desiredPos.copy(pPos).add(new THREE.Vector3(0, 1.54 + bob, 0)).addScaledVector(sm.tangent, 0.08);
        desiredLook.copy(pPos).addScaledVector(sm.tangent, 18).add(new THREE.Vector3(0, 1.15, 0));
        camPos.copy(desiredPos);
        camLook.copy(desiredLook);
        cam.fov = p.sprinting ? 79 : 72;
      } else if (mode === 'low') {
        desiredPos
          .copy(pPos)
          .addScaledVector(sm.tangent, -4.4)
          .addScaledVector(sm.right, -0.7)
          .add(new THREE.Vector3(0, 1.55, 0));
        desiredLook.copy(pPos).addScaledVector(sm.tangent, 12).add(new THREE.Vector3(0, 1.0, 0));
        camPos.lerp(desiredPos, 1 - Math.exp(-dt * 8));
        camLook.lerp(desiredLook, 1 - Math.exp(-dt * 10));
        cam.fov = p.sprinting ? 68 : 60;
      } else {
        const back = 6.2 + Math.min(2.2, p.v * 0.12);
        const up = 2.65 + Math.min(0.8, p.v * 0.05);
        desiredPos
          .copy(pPos)
          .addScaledVector(sm.tangent, -back)
          .add(new THREE.Vector3(0, up, 0));
        desiredLook.copy(pPos).addScaledVector(sm.tangent, 11).add(new THREE.Vector3(0, 1.1, 0));
        camPos.lerp(desiredPos, 1 - Math.exp(-dt * (reduceMotion ? 16 : 6.5)));
        camLook.lerp(desiredLook, 1 - Math.exp(-dt * (reduceMotion ? 16 : 9)));
        cam.fov = p.sprinting ? 69 : 61;
      }
    }

    cam.position.copy(camPos);
    cam.lookAt(camLook);
    cam.updateProjectionMatrix();
  }

  function loop(now) {
    if (phase === 'closed') return;
    raf = requestAnimationFrame(loop);
    if (document.hidden) {
      lastT = now;
      return;
    }
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;

    if (phase === 'countdown') {
      countdownTimer -= dt;
      if (countdownTimer > 2.1) hud.setCountdown('3');
      else if (countdownTimer > 1.1) hud.setCountdown('2');
      else if (countdownTimer > 0.15) hud.setCountdown('1');
      else {
        phase = 'racing';
        hud.setPhase('racing', touch);
        hud.toast('LARGADA! Vamos pela Orla Beira-Mar!', 'info');
      }
    }

    const res = sim.step(dt, keys, phase);
    if (res.event) hud.toast(res.event, 'warn');

    if (phase === 'racing') {
      // Interação viva com carros da avenida e anúncio dos marcos de Fortaleza
      const trafficHit = world.checkTraffic?.(sim.player.s, sim.player.lane);
      if (trafficHit) {
        sim.player.lane = Math.min(4.6, sim.player.lane + trafficHit.pushLane);
        hud.toast(trafficHit.message, 'warn');
      }

      if (circuit.milestones) {
        for (const ms of circuit.milestones) {
          if (!announcedMilestones.has(ms.s) && sim.player.s >= ms.s - 25) {
            announcedMilestones.add(ms.s);
            hud.toast(`📍 ${ms.label}`, 'info');
          }
        }
      }

      if (sim.player.finished) {
        phase = 'podium';
        hud.setPhase('podium', touch);
        hud.showPodium(sim, circuit);
      }
    }

    syncRidersToScene();
    updateCamera(dt);
    world.update(dt, cam.position, {
      playerS: sim.player.s,
      playerV: sim.player.v,
      isSprinting: sim.player.sprinting,
      camLook,
    });
    renderer.render(scene, cam);

    if ((phase === 'racing' || phase === 'countdown') && now - hudClock > 85) {
      hudClock = now;
      hud.updateLiveHud(sim, circuit);
    }
  }

  async function open() {
    if (phase !== 'closed') return;
    selectedClubId = (getSelectedClub?.() || CLUBS[0]).id;
    syncClubButtons();
    onActiveChange?.(true);

    const startBtn = hud.$('rStartBtn');
    if (!loadedModels) {
      if (startBtn) {
        startBtn.disabled = true;
        startBtn.textContent = 'Carregando cenário 3D...';
      }
      try {
        loadedModels = await preloadFortalezaModels();
      } catch (err) {
        console.warn('Modelos GLB não carregaram completamente:', err);
      } finally {
        if (startBtn) {
          startBtn.disabled = false;
          startBtn.textContent = 'Largar na Beira-Mar';
        }
      }
    }

    setupMatch('lobby');

    openRaceOverlay(
      ov,
      triggerEl,
      () => {
        resize();
        lastT = performance.now();
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      },
      reduceMotion
    );
  }

  function close() {
    if (phase === 'closed') return;
    phase = 'closed';
    cancelAnimationFrame(raf);
    Object.keys(keys).forEach((k) => {
      keys[k] = 0;
    });
    closeRaceOverlay(
      ov,
      triggerEl,
      () => {
        onActiveChange?.(false);
      },
      reduceMotion
    );
  }

  ov.querySelectorAll('.r-club-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedClubId = btn.dataset.club;
      syncClubButtons();
      onClubSync?.(selectedClubId);
      if (phase === 'lobby') setupMatch('lobby');
    });
  });

  hud.$('rStartBtn').addEventListener('click', () => setupMatch('countdown'));
  hud.$('rRetryBtn').addEventListener('click', () => setupMatch('countdown'));
  hud.$('rBackMapBtn').addEventListener('click', close);
  hud.$('rExit').addEventListener('click', close);
  hud.$('rCam').addEventListener('click', () => {
    camIdx = (camIdx + 1) % CAM_MODES.length;
    updateCamBtn();
  });

  const KEY_MAP = {
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ShiftLeft: 'turbo',
    ShiftRight: 'turbo',
    Space: 'turbo',
  };

  window.addEventListener('keydown', (e) => {
    if (phase === 'closed') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.code === 'KeyC' && !e.repeat) {
      camIdx = (camIdx + 1) % CAM_MODES.length;
      updateCamBtn();
      return;
    }
    const k = KEY_MAP[e.code];
    if (k) {
      keys[k] = 1;
      if (phase === 'racing') e.preventDefault();
    }
  });

  window.addEventListener('keyup', (e) => {
    const k = KEY_MAP[e.code];
    if (k) keys[k] = 0;
  });

  window.addEventListener('blur', () => {
    Object.keys(keys).forEach((k) => {
      keys[k] = 0;
    });
  });

  window.addEventListener('resize', () => {
    if (phase !== 'closed') resize();
  });

  ov.querySelectorAll('.r-pad button').forEach((b) => {
    const k = b.dataset.k;
    const on = (e) => {
      e.preventDefault();
      keys[k] = 1;
      b.classList.add('down');
      try {
        b.setPointerCapture(e.pointerId);
      } catch {}
    };
    const off = () => {
      keys[k] = 0;
      b.classList.remove('down');
    };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  if (triggerEl) triggerEl.addEventListener('click', open);

  return {
    open,
    close,
    dispose() {
      envDispose?.();
      world?.dispose();
      factory?.dispose();
      renderer?.dispose();
    },
  };
}
