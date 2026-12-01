import * as THREE from 'three';
import { CLUBS } from '../config/clubs.js';
import { cloneModelWithTint, extractSubModel } from './modelLoader.js';
import { ROAD_HALF_WIDTH } from './racePhysics.js';

const CAR_COLORS = ['#d8dde3', '#c8232c', '#1c5eb8', '#252b31', '#f0f3f5', '#157d62', '#cf7722'];
const SHIRT_PALETTE = ['#e8ecee', '#2c689c', '#d87638', '#3c8c68', '#c84b58', '#d4ad38', '#525b63'];
const SKIN_PALETTE = ['#7c4c30', '#a66d48', '#c98e64', '#dfb18d'];

function makeFlagTexture(club) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 80;
  const ctx = c.getContext('2d');
  if (club.kind === 'v') {
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = club.bands[i % 2][0];
      ctx.fillRect((i * 128) / 6, 0, 128 / 6 + 1, 80);
    }
  } else {
    const tot = club.bands.reduce((a, b) => a + b[1], 0);
    let y = 0;
    const u = 80 / (tot * 1.5);
    for (let k = 0; y < 80; k++) {
      const b = club.bands[k % club.bands.length];
      ctx.fillStyle = b[0];
      ctx.fillRect(0, y, 128, b[1] * u + 1);
      y += b[1] * u;
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(38, 22, 52, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(club.sigla, 64, 41);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Vida urbana realista da Orla Beira-Mar:
 * - Frota variada (Sedan, Hatch, SUV, Moto) com rodas girando sincronizadas ao deslocamento
 * - Pedestres, corredores na pista de cooper, frequentadores de quiosques e torcedores dessincronizados
 * - Fragatas (Fregata magnificens) planando alto e garças/gaivotas costeiras nos espigões
 */
export function createRaceLife({ group, circuit, models, track }) {
  const lifeGroup = new THREE.Group();
  group.add(lifeGroup);

  const L = circuit.length;

  // 1) Trânsito Brasileiro Variado (Sedan, Hatch, SUV, Moto) com rodas girando em sincronia real
  const vehicleKeys = ['Vehicle_Sedan', 'Vehicle_Hatch', 'Vehicle_SUV', 'Vehicle_Moto'];
  const vehicleTemplates = vehicleKeys
    .map((name) => ({ name, tpl: extractSubModel(models?.carro, name) }))
    .filter((v) => v.tpl);

  const cars = [];
  if (vehicleTemplates.length) {
    const totalVehicles = 14;
    for (let i = 0; i < totalVehicles; i++) {
      const pick = vehicleTemplates[i % vehicleTemplates.length];
      const oncoming = i % 2 === 0;
      const lane = oncoming ? -3.7 : -1.25;
      const isMoto = pick.name === 'Vehicle_Moto';
      const speed = (oncoming ? -1 : 1) * (isMoto ? 12.8 : 9.4 + (i % 4) * 1.15);
      const s = (i / totalVehicles) * (L - 120) + 55;

      const mesh = cloneModelWithTint(pick.tpl, CAR_COLORS[i % CAR_COLORS.length], 'CarBody');
      const wheels = [];
      mesh.traverse((child) => {
        if (child.isObject3D && child.name.startsWith('Wheel_') && !child.parent?.name?.startsWith('Wheel_')) {
          wheels.push(child);
        }
      });

      lifeGroup.add(mesh);
      cars.push({
        mesh,
        wheels,
        wheelRadius: isMoto ? 0.30 : 0.34,
        s,
        lane,
        speed,
        oncoming,
      });
    }
  }

  // 2) Pessoas Diversas e Dessincronizadas no Calçadão / Cooper / Quiosques
  const people = [];
  const headGeo = track(new THREE.SphereGeometry(0.135, 8, 6));
  const torsoGeo = track(new THREE.CylinderGeometry(0.15, 0.12, 0.56, 8));
  const legGeo = track(new THREE.CylinderGeometry(0.055, 0.048, 0.52, 6));
  const armGeo = track(new THREE.CylinderGeometry(0.045, 0.038, 0.46, 6));
  const poleGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 1.4, 5));
  const flagGeo = track(new THREE.PlaneGeometry(0.65, 0.4, 4, 1));

  const skinMats = SKIN_PALETTE.map((c) => track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.74 })));
  const shortsMat = track(new THREE.MeshStandardMaterial({ color: '#1b2026', roughness: 0.85 }));
  const jeansMat = track(new THREE.MeshStandardMaterial({ color: '#283c54', roughness: 0.88 }));
  const shirtMats = SHIRT_PALETTE.map((c) => track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 })));
  const clubShirtMats = CLUBS.map((c) => track(new THREE.MeshStandardMaterial({ color: c.primary, roughness: 0.72 })));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: '#cfd5d8', metalness: 0.5, roughness: 0.4 }));
  const flagMats = CLUBS.map((c) => track(new THREE.MeshStandardMaterial({ map: makeFlagTexture(c), side: THREE.DoubleSide, roughness: 0.55 })));

  const fanSpots = [65, 95, 130, 1480, 1690, 3100, 3145, 3175];
  for (let i = 0; i < 42; i++) {
    let role = 'walker';
    let s;
    if (i < fanSpots.length) {
      role = 'fan';
      s = fanSpots[i];
    } else if (i % 3 === 0) {
      role = 'jogger';
      s = 80 + ((i * 151) % Math.max(400, L - 160));
    } else {
      role = 'walker';
      s = 90 + ((i * 179) % Math.max(400, L - 180));
    }

    const clubIdx = i % 3;
    const sm = circuit.sampleAtS(s);
    // Jogger usa a pista de cooper no calçadão; walker anda no intertravado; fan fica perto da pista
    const sideOff =
      role === 'fan'
        ? i % 2 === 0
          ? -6.6
          : 6.4
        : role === 'jogger'
          ? -(ROAD_HALF_WIDTH + sm.promenadeWidth - 0.75)
          : -(ROAD_HALF_WIDTH + 1.8 + (i % 3) * 0.6);

    const p = new THREE.Group();
    const heightScale = 0.92 + ((i * 13) % 7) * 0.028;
    p.scale.setScalar(heightScale);
    p.position.set(sm.pos.x + sm.right.x * sideOff, 0.08, sm.pos.z + sm.right.z * sideOff);

    const legMat = role === 'walker' && i % 2 === 0 ? jeansMat : shortsMat;
    const bodyMat = role === 'fan' ? clubShirtMats[clubIdx] : shirtMats[i % shirtMats.length];
    const sMat = skinMats[i % skinMats.length];

    const legL = new THREE.Mesh(legGeo, legMat);
    legL.position.set(-0.08, 0.26, 0);
    const legR = new THREE.Mesh(legGeo, legMat);
    legR.position.set(0.08, 0.26, 0);
    const torso = new THREE.Mesh(torsoGeo, bodyMat);
    torso.position.y = 0.8;
    const head = new THREE.Mesh(headGeo, sMat);
    head.position.y = 1.22;

    const armPivot = new THREE.Group();
    armPivot.position.set(0.18, 1.02, 0);
    const arm = new THREE.Mesh(armGeo, sMat);
    arm.position.y = -0.2;
    armPivot.add(arm);

    let flag = null;
    if (role === 'fan' && i % 2 === 0) {
      arm.position.y = 0.2;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(0.02, 0.72, 0.05);
      flag = new THREE.Mesh(flagGeo, flagMats[clubIdx]);
      flag.position.set(0.35, 1.2, 0.05);
      armPivot.add(pole, flag);
    }

    p.add(legL, legR, torso, head, armPivot);
    lifeGroup.add(p);

    people.push({
      group: p,
      legL,
      legR,
      armPivot,
      flag,
      role,
      s,
      dir: i % 2 === 0 ? 1 : -1,
      sideOff,
      speed: role === 'fan' ? 0 : role === 'jogger' ? 2.8 + (i % 4) * 0.35 : 1.15 + (i % 3) * 0.2,
      strideFreq: role === 'jogger' ? 7.6 + (i % 5) * 0.7 : 4.2 + (i % 4) * 0.45,
      phase: i * 1.73,
    });
  }

  // 3) Aves Costeiras Autênticas de Fortaleza:
  //    - Fragatas (tesourões escuros de grande envergadura planando alto sobre a enseada)
  //    - Garças/gaivotas brancas próximas aos espigões e jangadas
  const birds = [];
  const frigateWingGeo = track(new THREE.BoxGeometry(0.95, 0.03, 0.22));
  frigateWingGeo.translate(0.47, 0, 0);
  const frigateMat = track(new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.7 }));

  const gullWingGeo = track(new THREE.BoxGeometry(0.48, 0.03, 0.16));
  gullWingGeo.translate(0.24, 0, 0);
  const gullMat = track(new THREE.MeshStandardMaterial({ color: '#eef3f6', roughness: 0.6 }));

  for (let i = 0; i < 22; i++) {
    const isFrigate = i < 10;
    const bird = new THREE.Group();
    const wGeo = isFrigate ? frigateWingGeo : gullWingGeo;
    const bMat = isFrigate ? frigateMat : gullMat;
    const wL = new THREE.Mesh(wGeo, bMat);
    wL.scale.x = -1;
    const wR = new THREE.Mesh(wGeo, bMat);
    bird.add(wL, wR);
    lifeGroup.add(bird);

    const anchorS = 140 + ((i * 145) % Math.max(400, L - 220));
    const sm = circuit.sampleAtS(anchorS);
    birds.push({
      group: bird,
      wL,
      wR,
      isFrigate,
      cx: sm.pos.x - sm.right.x * (isFrigate ? 38 + (i % 4) * 14 : 22 + (i % 4) * 8),
      cz: sm.pos.z - sm.right.z * (isFrigate ? 38 + (i % 4) * 14 : 22 + (i % 4) * 8),
      cy: isFrigate ? 22 + (i % 4) * 4.5 : 8.5 + (i % 3) * 2.5,
      radius: isFrigate ? 24 + (i % 4) * 7 : 10 + (i % 4) * 4,
      speed: isFrigate ? 0.28 + (i % 3) * 0.06 : 0.45 + (i % 3) * 0.12,
      phase: i * 1.41,
    });
  }

  let clock = 0;
  let lastTrafficAlert = -10;

  function update(dt, playerS) {
    clock += dt;

    // Trânsito com rotação física exata das rodas
    for (const c of cars) {
      const ds = c.speed * dt;
      c.s += ds;
      if (c.s > L - 40) c.s = 50;
      if (c.s < 40) c.s = L - 50;

      const sm = circuit.sampleAtS(c.s);
      c.mesh.position.set(sm.pos.x + sm.right.x * c.lane, 0.01, sm.pos.z + sm.right.z * c.lane);
      c.mesh.rotation.y = Math.atan2(-sm.tangent.z, sm.tangent.x) + (c.oncoming ? Math.PI : 0);

      // Roda gira no eixo local Z (frente do veículo em +X): rotação negativa = rolagem para frente
      const wheelDelta = -Math.abs(ds) / c.wheelRadius;
      for (const w of c.wheels) {
        w.rotation.z += wheelDelta;
      }
    }

    // Pedestres, corredores e torcedores dessincronizados
    for (const p of people) {
      if (p.role !== 'fan') {
        p.s += p.dir * p.speed * dt;
        if (p.s > L - 45) p.s = 60;
        if (p.s < 55) p.s = L - 50;
        const sm = circuit.sampleAtS(p.s);
        p.group.position.set(sm.pos.x + sm.right.x * p.sideOff, 0.08, sm.pos.z + sm.right.z * p.sideOff);
        p.group.rotation.y = Math.atan2(sm.tangent.x, sm.tangent.z) + (p.dir < 0 ? Math.PI : 0);

        const amp = p.role === 'jogger' ? 0.65 : 0.34;
        const sw = Math.sin(clock * p.strideFreq + p.phase) * amp;
        p.legL.rotation.x = sw;
        p.legR.rotation.x = -sw;
        p.armPivot.rotation.x = -sw * 0.75;
      } else {
        const dist = Math.abs(p.s - playerS);
        const excitement = dist < 55 ? 1.0 : 0.32;
        const wave = Math.sin(clock * (6.2 + (p.phase % 2.1)) + p.phase);
        p.armPivot.rotation.z = -0.35 + wave * 0.42 * excitement;
        p.group.position.y = 0.08 + Math.max(0, wave) * 0.12 * excitement;
        if (p.flag) {
          p.flag.rotation.y = Math.sin(clock * 8.5 + p.phase) * 0.25;
        }
      }
    }

    // Fragatas planando alto & garças/gaivotas batendo asas perto dos espigões
    for (const b of birds) {
      const ang = clock * b.speed + b.phase;
      b.group.position.set(
        b.cx + Math.cos(ang) * b.radius,
        b.cy + Math.sin(clock * 1.4 + b.phase) * (b.isFrigate ? 0.4 : 0.7),
        b.cz + Math.sin(ang) * b.radius
      );
      b.group.rotation.y = -ang;
      if (b.isFrigate) {
        // Fragatas planam em correntes térmicas com inclinação suave das asas
        const glide = 0.12 + Math.sin(clock * 1.1 + b.phase) * 0.08;
        b.wL.rotation.z = -glide;
        b.wR.rotation.z = glide;
        b.group.rotation.x = Math.sin(clock * 0.7 + b.phase) * 0.14;
      } else {
        const flap = Math.sin(clock * 8.5 + b.phase) * 0.5;
        b.wL.rotation.z = -flap;
        b.wR.rotation.z = flap;
      }
    }
  }

  function checkTrafficInteraction(playerS, playerLane) {
    if (playerLane >= ROAD_HALF_WIDTH * 0.25) return null;
    if (clock - lastTrafficAlert < 3.5) return null;
    for (const c of cars) {
      if (Math.abs(c.s - playerS) < 5.5 && Math.abs(c.lane - playerLane) < 1.7) {
        lastTrafficAlert = clock;
        return {
          message: 'Atenção! Volte para a ciclovia verde fora do fluxo de carros!',
          pushLane: 0.9,
        };
      }
    }
    return null;
  }

  return {
    update,
    checkTrafficInteraction,
  };
}
