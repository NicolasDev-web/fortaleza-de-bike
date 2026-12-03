import * as THREE from 'three';
import { CLUBS, SKINS } from '../config/clubs.js';
import { at, mpx } from '../data/networkData.js';
import { createStudioLights } from '../three/studioEnvironment.js';
import { createCyclistFactory } from '../three/cyclistModel.js';

const SPEED = { v: 1, f: 0.8, r: 0.6 };
const S35 = Math.sin((35 * Math.PI) / 180);
const BASEPX = 26;

function bounce(t) {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}

export function createMapRidersOverlay({ map, NET, ST, getCss, isDark, reduceMotion }) {
  const box = map.getContainer();
  const cv = document.createElement('canvas');
  cv.className = 'riders';
  cv.setAttribute('aria-hidden', 'true');
  box.appendChild(cv);

  let clock = 0;
  let riderNet = 'rede';
  let riders = [];
  let pulses = [];
  let dragging = false;
  let playing = !reduceMotion;
  let raceActive = false;
  let currentSection = 'rede';
  let dirty = true;

  function populate(net, immediately = false) {
    const n = NET[net];
    riders = n.pick.map((i, k) => {
      const p = n.paths[i];
      return {
        net,
        i,
        d: p.len * (0.2 + 0.6 * (((k * 37) % 10) / 10)),
        dir: k % 2 ? 1 : -1,
        club: CLUBS[k % 3],
        skinIdx: (k * 2 + Math.floor(k / 3)) % SKINS.length,
        ph: k * 1.7,
        v: 0,
        yaw: null,
        lean: 0,
        crank: k,
        wheel: 0,
        state: 'ride',
        timer: 0,
        lastStop: -99,
        born: immediately ? clock - 1 : clock + 0.15 + k * 0.12,
        turn0: 0,
        _dt: 0.033,
      };
    });
  }

  populate('rede', true);

  function mppNow() {
    const c = map.getCenter();
    const p = map.latLngToContainerPoint(c);
    const q = map.containerPointToLatLng([p.x + 100, p.y]);
    return mpx([c.lat, c.lng], [q.lat, q.lng]) / 100 || 10;
  }

  function stepRider(r, dt, mpp) {
    const n = NET[r.net];
    const p = n.paths[r.i];
    if (clock < r.born) return;
    let target = r.net === 'lazer' ? 1 : SPEED[p.t] || 1;
    if (p.t === 'r' && r.net !== 'lazer') {
      target *= 1 - 0.55 * Math.pow(Math.max(0, Math.sin(clock * 1.4 + r.ph)), 8);
    }
    if (r.state === 'stop') {
      r.timer -= dt;
      target = 0;
      if (r.timer <= 0) r.state = 'ride';
    } else if (r.state === 'turn') {
      r.timer -= dt;
      target = 0;
      if (r.timer <= 0) {
        r.state = 'ride';
        r.yaw = r.turn0 + Math.PI;
      }
    } else {
      const rem = r.dir > 0 ? p.len - r.d : r.d;
      const opts = n.nb[r.i * 2 + (r.dir > 0 ? 1 : 0)];
      if (!opts.length) {
        const bd = 34 * mpp;
        if (rem < bd) target *= Math.max(0.18, rem / bd);
      }
    }

    r.v += (target - r.v) * Math.min(1, dt * (target < r.v ? 7 : 2.5));
    const mv = r.v * BASEPX * mpp * dt;
    r.d += r.dir * mv;
    r.crank += r.v * dt * 8.5;
    r.wheel += r.v * dt * 12;

    if (r.d < 0 || r.d > p.len) {
      const e = r.d < 0 ? 0 : 1;
      const opts = n.nb[r.i * 2 + e];
      if (opts.length) {
        const o = opts[Math.floor(Math.random() * opts.length)];
        const q = n.paths[o.i];
        const over = Math.abs(r.d < 0 ? r.d : r.d - p.len);
        r.i = o.i;
        r.dir = o.e === 0 ? 1 : -1;
        r.d = o.e === 0 ? Math.min(over, q.len) : Math.max(0, q.len - over);
      } else {
        r.d = Math.max(0, Math.min(p.len, r.d));
        r.state = 'turn';
        r.timer = 1.25;
        r.turn0 = r.yaw || 0;
        r.dir *= -1;
        r.v = 0;
        pulses.push({ ll: at(p, r.d), t0: clock });
      }
    }

    if (r.state === 'ride' && r.net === 'rede' && clock - r.lastStop > 20) {
      const pos = at(p, r.d);
      const lim = Math.max(30, mv * 0.6);
      for (const s of ST) {
        if (Math.abs(s[0] - pos[0]) > 0.002 || Math.abs(s[1] - pos[1]) > 0.002) continue;
        if (mpx(s, pos) < lim) {
          r.state = 'stop';
          r.timer = 2;
          r.lastStop = clock;
          break;
        }
      }
    }
  }

  function sizePx() {
    const z = map.getZoom();
    let h =
      z <= 11.5
        ? 30
        : z <= 13.5
          ? 30 + (z - 11.5) * 5
          : z < 15
            ? 40 + (z - 13.5) * 4
            : 46;
    if (box.clientWidth < 520) h *= 0.85;
    return Math.min(46, h);
  }

  const fadeNow = () =>
    dragging || currentSection === 'bairros' || currentSection === 'fronteiras' || currentSection === 'bicicletar'
      ? 0.4
      : 1;

  let webglAvailable = false;
  try {
    const t = document.createElement('canvas');
    webglAvailable = !!(t.getContext('webgl2') || t.getContext('webgl'));
  } catch {
    webglAvailable = false;
  }

  let glOverlay = null;
  if (webglAvailable) {
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas: cv,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.setClearColor(0, 0);

      const scene = new THREE.Scene();
      const cam = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 9000);
      const DIST = 4500;
      const th = (35 * Math.PI) / 180;
      cam.position.set(0, DIST * Math.sin(th), DIST * Math.cos(th));
      cam.up.set(0, 1, 0);
      cam.lookAt(0, 0, 0);

      const lights = createStudioLights(scene, { castShadows: false });
      const factory = createCyclistFactory(renderer, {
        onTextureReady: () => {
          dirty = true;
        },
      });
      const objs = CLUBS.flatMap(() => [0, 1, 2]).map((_, k) => {
        const o = factory.makeRider(CLUBS[k % 3], k % SKINS.length, { detail: 'map' });
        scene.add(o.root);
        o.root.visible = false;
        return o;
      });

      const pulseMat = () =>
        new THREE.MeshBasicMaterial({
          color: getCss('--gap'),
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
      const rings = [0, 1, 2, 3].map(() => {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 40), pulseMat());
        m.rotation.x = -Math.PI / 2;
        m.visible = false;
        scene.add(m);
        return m;
      });

      function resize() {
        const w = box.clientWidth;
        const h = box.clientHeight;
        renderer.setSize(w, h, true);
        cam.left = 0;
        cam.right = w;
        cam.top = 0;
        cam.bottom = -h;
        cam.updateProjectionMatrix();
      }
      resize();

      function applyTheme() {
        const d = isDark();
        lights.applyTheme(d, 1.4);
        factory.setTheme(d);
        rings.forEach((r) => r.material.color.set(getCss('--gap')));
        dirty = true;
      }
      applyTheme();

      function render() {
        const w = box.clientWidth;
        const h = box.clientHeight;
        const hp = sizePx();
        const S = hp / 1.62;
        const mpp = mppNow();
        riders.forEach((r, k) => {
          const o = objs[k];
          if (!o) return;
          if (o.club !== r.club) o.setClub(r.club);
          o.setSkin(r.skinIdx);
          const p = NET[r.net].paths[r.i];
          const pt = map.latLngToContainerPoint(at(p, r.d));
          if (clock < r.born || pt.x < -80 || pt.y < -80 || pt.x > w + 80 || pt.y > h + 120) {
            o.root.visible = false;
            return;
          }
          o.root.visible = true;
          const ah = map.latLngToContainerPoint(at(p, r.d + r.dir * Math.max(4, 14 * mpp)));
          const dx = ah.x - pt.x;
          const dz = (ah.y - pt.y) / S35;
          const want = dx || dz ? Math.atan2(-dz, dx) : r.yaw || 0;
          if (r.yaw == null) r.yaw = want;
          if (r.state === 'turn') {
            const k2 = 1 - Math.max(0, r.timer) / 1.25;
            const e = k2 < 0.5 ? 2 * k2 * k2 : 1 - Math.pow(-2 * k2 + 2, 2) / 2;
            r.yaw = r.turn0 + Math.PI * e;
            r.lean = -0.18 * Math.sin(Math.PI * k2);
          } else {
            let df = want - r.yaw;
            df = Math.atan2(Math.sin(df), Math.cos(df));
            const rate = df * Math.min(1, r._dt * 7);
            r.yaw += rate;
            const tl = Math.max(-0.38, Math.min(0.38, -(rate / (r._dt || 0.033)) * 0.09 * Math.max(0.3, r.v)));
            r.lean += (tl - r.lean) * Math.min(1, r._dt * 5);
          }

          const age = clock - r.born;
          let by = 0;
          let sq = 1;
          if (age < 0.9) {
            const t = age / 0.9;
            by = (1 - bounce(t)) * 70;
            sq = t > 0.6 ? 1 - 0.08 * Math.sin(((t - 0.6) / 0.4) * Math.PI) : 1;
          }
          o.root.position.set(pt.x, by, pt.y / S35);
          o.root.rotation.y = r.yaw;
          o.root.scale.set(S, S * sq, S);
          o.lean.rotation.x = r.lean;
          o.pose(r.crank, r.wheel, { speed: r.v });
        });
        objs.forEach((o, k) => {
          if (k >= riders.length) o.root.visible = false;
        });
        rings.forEach((m) => {
          m.visible = false;
        });
        pulses = pulses.filter((q) => clock - q.t0 < 1.4);
        pulses.slice(-4).forEach((q, k) => {
          const m = rings[k];
          const t = (clock - q.t0) / 1.4;
          const pt = map.latLngToContainerPoint(q.ll);
          m.visible = true;
          m.position.set(pt.x, 1, pt.y / S35);
          const s = hp * (0.2 + 0.7 * t);
          m.scale.set(s, s, s);
          m.material.opacity = 0.85 * (1 - t);
        });
        renderer.render(scene, cam);
      }

      glOverlay = { render, resize, applyTheme };
    } catch (e) {
      console.warn('Overlay 3D indisponível, usando fallback 2D.', e);
      glOverlay = null;
    }
  }

  const fb = glOverlay ? null : cv.getContext('2d');
  function resize2d() {
    if (!fb) return;
    const dpr = window.devicePixelRatio || 1;
    const w = box.clientWidth;
    const h = box.clientHeight;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    fb.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function render2d() {
    if (!fb) return;
    const w = box.clientWidth;
    const h = box.clientHeight;
    fb.clearRect(0, 0, w, h);
    riders.forEach((r) => {
      if (clock < r.born) return;
      const p = NET[r.net].paths[r.i];
      const pt = map.latLngToContainerPoint(at(p, r.d));
      fb.beginPath();
      fb.arc(pt.x, pt.y, 7, 0, 6.3);
      fb.fillStyle = r.club.dot;
      fb.fill();
      fb.lineWidth = 2.5;
      fb.strokeStyle = r.club.id === 'cea' ? '#ffffff' : r.club.helmet;
      fb.stroke();
    });
    pulses = pulses.filter((q) => clock - q.t0 < 1.4);
    pulses.forEach((q) => {
      const t = (clock - q.t0) / 1.4;
      const pt = map.latLngToContainerPoint(q.ll);
      fb.globalAlpha = 1 - t;
      fb.strokeStyle = getCss('--gap');
      fb.lineWidth = 2;
      fb.beginPath();
      fb.arc(pt.x, pt.y, 6 + 24 * t, 0, 6.3);
      fb.stroke();
      fb.globalAlpha = 1;
    });
  }

  if (!glOverlay) resize2d();
  const doSize = () => {
    if (glOverlay) glOverlay.resize();
    else resize2d();
    dirty = true;
  };
  window.addEventListener('resize', doSize);
  map.on('resize', doSize);
  map.on('movestart', () => {
    dragging = true;
    cv.style.opacity = fadeNow();
  });
  map.on('moveend', () => {
    dragging = false;
    cv.style.opacity = fadeNow();
  });
  map.on('move zoom', () => {
    dirty = true;
  });

  const playBtn = document.getElementById('playBtn');
  const setBtn = () => {
    if (!playBtn) return;
    playBtn.setAttribute('aria-pressed', String(playing));
    playBtn.textContent = playing ? 'Pausar ciclistas' : 'Soltar ciclistas';
  };
  if (playBtn) {
    playBtn.onclick = () => {
      playing = !playing;
      setBtn();
      dirty = true;
    };
    setBtn();
  }

  let heroTick = null;
  let last = performance.now();
  let lastDraw = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || raceActive) {
      last = now;
      return;
    }
    if (now - lastDraw < 32) return;
    lastDraw = now;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    const want = currentSection === 'lazer' ? 'lazer' : 'rede';
    if (want !== riderNet) {
      riderNet = want;
      populate(want);
      dirty = true;
    }
    cv.style.opacity = fadeNow();

    if (playing) {
      clock += dt;
      const mpp = mppNow();
      riders.forEach((r) => {
        r._dt = dt;
        stepRider(r, dt, mpp);
      });
      dirty = true;
    } else {
      riders.forEach((r) => {
        r._dt = dt;
        if (clock - r.born < 0.9) r.born = clock - 1;
      });
    }

    if (heroTick) heroTick(dt, playing);
    if (dirty) {
      dirty = false;
      if (glOverlay) glOverlay.render();
      else render2d();
    }
  }
  requestAnimationFrame(frame);

  return {
    webglAvailable: !!glOverlay,
    setSection(s) {
      currentSection = s;
      dirty = true;
    },
    setRaceActive(v) {
      raceActive = v;
      if (!v) dirty = true;
    },
    setHeroTicker(fn) {
      heroTick = fn;
    },
    applyTheme() {
      if (glOverlay) glOverlay.applyTheme();
      dirty = true;
    },
  };
}
