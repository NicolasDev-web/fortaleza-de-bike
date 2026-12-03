import * as THREE from 'three';
import { CLUBS } from '../config/clubs.js';
import { createCoastalEnvironmentManager, createStudioLights } from '../three/studioEnvironment.js';
import { createCrestBannerTexture } from '../three/crestTextures.js';
import { createCyclistFactory } from '../three/cyclistModel.js';
import { openRaceOverlay, closeRaceOverlay } from '../transitions/modalTransition.js';
import { buildBeiraMarCircuit } from './routeBuilder.js';
import { preloadFortalezaModels } from './modelLoader.js';
import { buildCorridorWorld, TIME_OF_DAY_PRESETS } from './corridorWorld.js';
import { createRaceSimulation } from './racePhysics.js';
import { createRaceOverlayDom, createRaceHudController } from './raceHud.js';

const CAM_MODES = [
  { id: 'chase', label: 'perseguição' },
  { id: 'low', label: 'pelotão' },
  { id: 'fp', label: '1ª pessoa' },
];

const TIME_ORDER = ['sunset', 'day', 'twilight'];

export function createRaceMode({
  data,
  triggerEl,
  getCss,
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
  let envManager = null;

  let selectedClubId = (getSelectedClub?.() || CLUBS[0]).id;
  let timeOfDayId = 'sunset';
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
  const camShakeOffset = new THREE.Vector3();
  const keys = { up: 0, down: 0, left: 0, right: 0, turbo: 0 };
  let camTrauma = 0;
  let camTraumaClock = 0;
  let camTraumaDirLane = 0;
  let camTraumaDirS = 0;
  let lastImpactInfo = null;

  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: !touch,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    envManager = createCoastalEnvironmentManager(renderer, scene);
    cam = new THREE.PerspectiveCamera(62, 1, 0.2, 3400);
    lights = createStudioLights(scene, { castShadows: true });
    lights.sun.shadow.camera.left = -44;
    lights.sun.shadow.camera.right = 44;
    lights.sun.shadow.camera.top = 44;
    lights.sun.shadow.camera.bottom = -44;
    lights.sun.shadow.camera.near = 2;
    lights.sun.shadow.camera.far = 175;

    factory = createCyclistFactory(renderer);
  }

  function applyTimeOfDay(nextId) {
    timeOfDayId = TIME_OF_DAY_PRESETS[nextId] ? nextId : 'sunset';
    const p = TIME_OF_DAY_PRESETS[timeOfDayId];

    if (world) world.setTimeOfDay(timeOfDayId);
    if (envManager) envManager.applyPreset(timeOfDayId);
    if (lights) {
      lights.hemi.color.setHex(p.hemiSky);
      lights.hemi.groundColor.setHex(p.hemiGround);
      lights.hemi.intensity = p.hemiIntensity;

      lights.sun.color.setHex(p.sunColor);
      lights.sun.intensity = p.sunIntensity;

      lights.fill.color.setHex(p.fillColor);
      lights.fill.intensity = p.fillIntensity;

      lights.rim.color.setHex(p.rimColor);
      lights.rim.intensity = p.rimIntensity;
    }
    if (renderer) {
      renderer.toneMappingExposure = p.exposure;
    }
    if (factory) {
      factory.setTheme(timeOfDayId === 'twilight');
    }

    syncTimeButtons();
  }

  function setupMatch(startPhase) {
    ensureRenderer();
    if (world) world.dispose();
    world = buildCorridorWorld({
      scene,
      circuit,
      createCrestBannerTexture,
      models: loadedModels,
      initialTimeOfDay: timeOfDayId,
    });

    applyTimeOfDay(timeOfDayId);

    riderMeshes.forEach((m) => scene.remove(m.root));
    sim = createRaceSimulation(circuit, selectedClubId);
    riderMeshes = sim.racers.map((r) => {
      const m = factory.makeRider(r.club, r.skinIdx, { detail: 'high' });
      scene.add(m.root);
      return m;
    });

    announcedMilestones = new Set();
    camTrauma = 0;
    lastImpactInfo = null;

    const pSm = circuit.sampleAtS(sim.player.s);
    const startPos = pSm.pos.clone().addScaledVector(pSm.right, sim.player.lane);
    camPos.copy(startPos).addScaledVector(pSm.tangent, -8).add(new THREE.Vector3(0, 3.6, 0));
    camLook.copy(startPos).addScaledVector(pSm.tangent, 14).add(new THREE.Vector3(0, 1.2, 0));

    phase = startPhase;
    countdownTimer = 3.2;
    hud.setPhase(phase, touch);
    updateCamBtn();
    syncTimeButtons();
    resize();

    if (startPhase === 'racing' || startPhase === 'countdown') {
      hud.showHint(
        touch
          ? 'Segure Pedala, use ◀ ▶ na ciclovia junto ao mar e Turbo para arrancar.'
          : 'W/↑ pedala · A/D ou ←/→ desvia · Shift/Espaço Turbo · C câmera · L horário · Esc sai'
      );
    }

    // Hook diagnóstico somente-leitura/inspeção para validação automatizada de WebGL e fidelidade geográfica
    window.__fortalezaRaceDebug = {
      circuit,
      getPerfInfo: () => ({
        calls: renderer?.info?.render?.calls ?? 0,
        triangles: renderer?.info?.render?.triangles ?? 0,
        geometries: renderer?.info?.memory?.geometries ?? 0,
        textures: renderer?.info?.memory?.textures ?? 0,
        chunks: world?.getStats?.() ?? null,
        playerS: sim?.player?.s ?? 0,
        playerLane: sim?.player?.lane ?? 0,
        playerV: sim?.player?.v ?? 0,
        playerVLane: sim?.player?.vLane ?? 0,
        impactCount: sim?.impactCount ?? 0,
        activeContacts: sim?.collisionManager?.getActiveContactCount?.() ?? 0,
        impactState: sim?.player?.impactState ? { ...sim.player.impactState } : null,
        lastImpact: lastImpactInfo,
        timeOfDay: timeOfDayId,
      }),
      getSim: () => sim,
      getWorld: () => world,
      setInputKey: (key, val) => {
        if (key in keys) keys[key] = val ? 1 : 0;
      },
      setTimeOfDay: (id) => applyTimeOfDay(id),
      skipCountdown: () => {
        if (phase === 'countdown') {
          countdownTimer = 0;
          phase = 'racing';
          hud.setPhase('racing', touch);
        }
      },
      teleportPlayer: (s, lane = -3.5, v = null) => {
        if (!sim) return;
        sim.player.s = Math.max(10, Math.min(circuit.length - 12, s));
        sim.player.prevS = sim.player.s;
        sim.player.lane = lane;
        sim.player.vLane = 0;
        if (typeof v === 'number') sim.player.v = v;
        sim.collisionManager?.reset?.();
        const sm = circuit.sampleAtS(sim.player.s);
        const pPos = sm.pos.clone().addScaledVector(sm.right, sim.player.lane);
        camPos.copy(pPos).addScaledVector(sm.tangent, -6.6).add(new THREE.Vector3(0, 2.8, 0));
        camLook.copy(pPos).addScaledVector(sm.tangent, 14).addScaledVector(sm.right, -0.5).add(new THREE.Vector3(0, 1.2, 0));
      },
    };
  }

  function updateCamBtn() {
    const btn = hud.$('rCam');
    if (btn) {
      btn.innerHTML = `Câmera: ${CAM_MODES[camIdx].label} <kbd>C</kbd>`;
    }
  }

  function syncTimeButtons() {
    const p = TIME_OF_DAY_PRESETS[timeOfDayId] || TIME_OF_DAY_PRESETS.sunset;
    const topBtn = hud.$('rTime');
    if (topBtn) {
      topBtn.innerHTML = `Luz: ${p.shortLabel} <kbd>L</kbd>`;
    }
    ov.querySelectorAll('.r-time-opt').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.time === timeOfDayId));
    });
  }

  function cycleTimeOfDay() {
    const idx = TIME_ORDER.indexOf(timeOfDayId);
    const next = TIME_ORDER[(idx + 1) % TIME_ORDER.length];
    applyTimeOfDay(next);
    if (phase === 'racing' || phase === 'countdown') {
      hud.toast(`☀️ Iluminação: ${TIME_OF_DAY_PRESETS[next].label}`, 'info');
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
      const yawOff = r.isPlayer ? r.yawOffset : -r.steer * 0.16;
      const yaw = Math.atan2(-sm.tangent.z, sm.tangent.x) + yawOff;

      m.root.position.set(wx, 0.02, wz);
      m.root.rotation.y = yaw;
      m.lean.rotation.x = r.lean;
      m.pose(r.crank, r.wheel, {
        sprint: r.sprinting ? 1 : 0,
        steer: -r.steer * 0.42,
        speed: r.v,
        impact: r.impactPose,
      });

      const hideFirstPerson = r.isPlayer && CAM_MODES[camIdx].id === 'fp' && phase === 'racing';
      // Oculta neckGroup (neckMesh + head + helmet) e torso em 1ª pessoa para zero artefato na lente!
      if (m.head.parent) m.head.parent.visible = !hideFirstPerson;
      m.head.visible = !hideFirstPerson;
      m.helmet.visible = !hideFirstPerson;
      m.torso.visible = !hideFirstPerson;
    });
  }

  function updateCamera(dt) {
    const p = sim.player;
    const sm = circuit.sampleAtS(p.s);
    const pPos = sm.pos.clone().addScaledVector(sm.right, p.lane);

    const sunOff = (TIME_OF_DAY_PRESETS[timeOfDayId] || TIME_OF_DAY_PRESETS.sunset).sunDirOffset;
    lights.sun.position.set(pPos.x + sunOff[0], pPos.y + sunOff[1], pPos.z + sunOff[2]);
    lights.sun.target.position.copy(pPos);
    lights.sun.target.updateMatrixWorld();

    if (phase === 'lobby' || phase === 'podium') {
      const ang = performance.now() * 0.00032;
      desiredPos.set(
        pPos.x + Math.cos(ang) * 8.4,
        pPos.y + 2.8,
        pPos.z + Math.sin(ang) * 8.4
      );
      desiredLook.copy(pPos).add(new THREE.Vector3(0, 1.15, 0));
      camPos.lerp(desiredPos, Math.min(1, dt * 4));
      camLook.lerp(desiredLook, Math.min(1, dt * 5));
      cam.fov = 54;
    } else {
      const mode = CAM_MODES[camIdx].id;
      if (mode === 'fp') {
        const bob = reduceMotion ? 0 : Math.sin(p.crank * 2) * 0.014 * Math.min(1, p.v / 5);
        desiredPos.copy(pPos).add(new THREE.Vector3(0, 1.56 + bob, 0)).addScaledVector(sm.tangent, 0.18);
        desiredLook.copy(pPos).addScaledVector(sm.tangent, 19).add(new THREE.Vector3(0, 1.2, 0));
        camPos.copy(desiredPos);
        camLook.copy(desiredLook);
        cam.fov = p.sprinting ? 78 : 71;
      } else if (mode === 'low') {
        desiredPos
          .copy(pPos)
          .addScaledVector(sm.tangent, -4.6)
          .addScaledVector(sm.right, 0.55)
          .add(new THREE.Vector3(0, 1.62, 0));
        desiredLook
          .copy(pPos)
          .addScaledVector(sm.tangent, 13)
          .addScaledVector(sm.right, -0.55)
          .add(new THREE.Vector3(0, 1.08, 0));
        camPos.lerp(desiredPos, 1 - Math.exp(-dt * 8));
        camLook.lerp(desiredLook, 1 - Math.exp(-dt * 10));
        cam.fov = p.sprinting ? 68 : 60;
      } else {
        const back = 6.4 + Math.min(2.1, p.v * 0.11);
        const up = 2.75 + Math.min(0.75, p.v * 0.045);
        desiredPos
          .copy(pPos)
          .addScaledVector(sm.tangent, -back)
          .addScaledVector(sm.right, 0.45)
          .add(new THREE.Vector3(0, up, 0));
        // Enquadra simultaneamente o mar/espigões à esquerda e o skyline do Meireles à direita
        desiredLook
          .copy(pPos)
          .addScaledVector(sm.tangent, 12.5)
          .addScaledVector(sm.right, -0.35)
          .add(new THREE.Vector3(0, 1.18, 0));
        camPos.lerp(desiredPos, 1 - Math.exp(-dt * (reduceMotion ? 16 : 6.5)));
        camLook.lerp(desiredLook, 1 - Math.exp(-dt * (reduceMotion ? 16 : 9)));
        cam.fov = p.sprinting ? 69 : 61;
      }
    }

    camShakeOffset.set(0, 0, 0);
    if (camTrauma > 0.001 && !reduceMotion && phase === 'racing') {
      camTraumaClock += dt;
      const shakeMag = camTrauma * camTrauma;
      const latPulse =
        Math.sin(camTraumaClock * 36.0) * 0.22 * shakeMag +
        camTraumaDirLane * 0.14 * shakeMag;
      const vertPulse = Math.cos(camTraumaClock * 44.0) * 0.12 * shakeMag;
      const fwdPulse = camTraumaDirS * 0.18 * shakeMag;
      camShakeOffset
        .addScaledVector(sm.right, latPulse)
        .addScaledVector(sm.tangent, fwdPulse);
      camShakeOffset.y += vertPulse;
      camTrauma = Math.max(0, camTrauma - dt * 2.35);
    } else {
      camTrauma = 0;
    }

    cam.position.copy(camPos).add(camShakeOffset);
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
        hud.toast('LARGADA! Pela Orla de Fortaleza até o Jardim Japonês!', 'info');
      }
    }

    if (phase === 'racing' && world) {
      world.stepTraffic(dt, sim.player.s);
    }

    const res = sim.step(
      dt,
      keys,
      phase,
      world
        ? {
            staticObstacles: world.getStaticObstacles(),
            trafficColliders: world.getTrafficColliders(),
          }
        : undefined
    );
    if (res.event) hud.toast(res.event, 'warn');
    if (res.impactEvent) {
      lastImpactInfo = { ...res.impactEvent, time: sim.elapsed };
      world?.notifyCollisionVisual?.(res.impactEvent);
      if (!res.impactEvent.curbHop) {
        const addTrauma =
          res.impactEvent.severity === 'heavy'
            ? 0.92
            : res.impactEvent.severity === 'medium'
              ? 0.56
              : 0.28;
        camTrauma = Math.min(1.0, Math.max(camTrauma, addTrauma));
        camTraumaClock = 0;
        camTraumaDirLane = res.impactEvent.normalLane ?? 0;
        camTraumaDirS = res.impactEvent.normalS ?? 0;
      }
    }

    if (phase === 'racing') {
      if (circuit.milestones) {
        for (const ms of circuit.milestones) {
          if (!announcedMilestones.has(ms.s) && sim.player.s >= ms.s - 22) {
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
    syncTimeButtons();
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

  ov.querySelectorAll('.r-time-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTimeOfDay(btn.dataset.time);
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
  hud.$('rTime')?.addEventListener('click', cycleTimeOfDay);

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
    if (e.code === 'KeyL' && !e.repeat) {
      cycleTimeOfDay();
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
      envManager?.dispose();
      world?.dispose();
      factory?.dispose();
      renderer?.dispose();
    },
  };
}
