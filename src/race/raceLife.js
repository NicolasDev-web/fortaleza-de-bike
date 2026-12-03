import * as THREE from 'three';
import { CLUBS } from '../config/clubs.js';
import { cloneModelWithTint, extractSubModel } from './modelLoader.js';
import { ROAD_HALF_WIDTH } from './racePhysics.js';

const CAR_COLORS = ['#eef2f5', '#c8232c', '#1c5eb8', '#2b323a', '#d8dde3', '#157d62', '#d47c24'];
const SHIRT_PALETTE = ['#f5f7f8', '#2972ad', '#e67a35', '#27966e', '#d64958', '#e6b832', '#4a5560'];
const SKIN_PALETTE = ['#7c4c30', '#a66d48', '#c98e64', '#dfb18d'];

export const VEHICLE_SPECS = {
  Vehicle_Sedan: {
    halfS: 2.22,
    halfLane: 0.91,
    cornerRadius: 0.24,
    wheelRadius: 0.33,
    shadowLen: 4.66,
    shadowWid: 2.04,
    label: 'sedan',
  },
  Vehicle_Hatch: {
    halfS: 1.95,
    halfLane: 0.88,
    cornerRadius: 0.22,
    wheelRadius: 0.32,
    shadowLen: 4.12,
    shadowWid: 1.96,
    label: 'hatch',
  },
  Vehicle_SUV: {
    halfS: 2.29,
    halfLane: 0.97,
    cornerRadius: 0.26,
    wheelRadius: 0.37,
    shadowLen: 4.82,
    shadowWid: 2.14,
    label: 'SUV',
  },
  Vehicle_Moto: {
    halfS: 1.06,
    halfLane: 0.38,
    cornerRadius: 0.20,
    wheelRadius: 0.32,
    shadowLen: 2.28,
    shadowWid: 0.84,
    label: 'moto',
  },
};

function makeVehicleShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 32, 10, 64, 32, 60);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
  g.addColorStop(0.62, 'rgba(0, 0, 0, 0.28)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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
 * Vida urbana costeira autêntica da Nova Beira-Mar (~1,83 km):
 * - Frota nas duas faixas motorizadas do LADO SUL (+0.10m e +3.35m, longe da ciclovia costeira)
 * - Corredores na pista de cooper, frequentadores do calçadão/Feirinha, jogadores nas quadras de areia e torcedores
 * - Fragatas planando alto e garças/gaivotas costeiras junto aos espigões
 */
export function createRaceLife({ group, circuit, models, track }) {
  const lifeGroup = new THREE.Group();
  group.add(lifeGroup);

  const L = circuit.length;

  // 1) Trânsito nas duas faixas motorizadas da Av. Beira-Mar (lado sul: +0.10m e +3.35m)
  const vehicleKeys = ['Vehicle_Sedan', 'Vehicle_Hatch', 'Vehicle_SUV', 'Vehicle_Moto'];
  const vehicleTemplates = vehicleKeys
    .map((name) => ({ name, tpl: extractSubModel(models?.carro, name) }))
    .filter((v) => v.tpl);

  const cars = [];
  if (vehicleTemplates.length) {
    const vehShadowGeo = track(new THREE.PlaneGeometry(1, 1));
    const vehShadowMat = track(
      new THREE.MeshBasicMaterial({
        map: track(makeVehicleShadowTexture()),
        transparent: true,
        depthWrite: false,
        opacity: 0.88,
      })
    );

    const totalVehicles = 10;
    for (let i = 0; i < totalVehicles; i++) {
      const pick = vehicleTemplates[i % vehicleTemplates.length];
      const spec = VEHICLE_SPECS[pick.name] || VEHICLE_SPECS.Vehicle_Sedan;
      const oncoming = i % 2 === 1;
      // Faixa +0.12m segue oeste->leste; faixa +3.35m segue leste->oeste (via paisagística)
      const lane = oncoming ? 3.35 : 0.12;
      const isMoto = pick.name === 'Vehicle_Moto';
      const speed = (oncoming ? -1 : 1) * (isMoto ? 12.2 : 8.8 + (i % 4) * 1.05);
      const s = (i / totalVehicles) * (L - 150) + 95;

      const mesh = cloneModelWithTint(pick.tpl, CAR_COLORS[i % CAR_COLORS.length], 'CarBody');
      const shadowQuad = new THREE.Mesh(vehShadowGeo, vehShadowMat);
      shadowQuad.rotation.x = -Math.PI / 2;
      shadowQuad.scale.set(spec.shadowLen, spec.shadowWid, 1);
      shadowQuad.position.set(0, 0.005, 0);
      mesh.add(shadowQuad);

      const wheels = [];
      mesh.traverse((child) => {
        if (child.isObject3D && child.name.startsWith('Wheel_') && !child.parent?.name?.startsWith('Wheel_')) {
          wheels.push(child);
        }
      });

      lifeGroup.add(mesh);
      cars.push({
        id: `car_${i}`,
        type: 'vehicle',
        subType: pick.name,
        label: spec.label,
        mesh,
        wheels,
        wheelRadius: spec.wheelRadius,
        halfS: spec.halfS,
        halfLane: spec.halfLane,
        cornerRadius: spec.cornerRadius,
        s,
        prevS: s,
        lane,
        vS: speed,
        vLane: 0,
        speed,
        oncoming,
        hitTimer: -1,
        hitRollSign: 1,
        hitAmp: 0,
      });
    }
  }

  // 2) Corredores (pista de cooper), pedestres (calçadão/Feirinha), atletas de praia e torcedores
  const people = [];
  const headGeo = track(new THREE.SphereGeometry(0.135, 8, 6));
  const torsoGeo = track(new THREE.CylinderGeometry(0.15, 0.12, 0.56, 8));
  const legGeo = track(new THREE.CylinderGeometry(0.055, 0.048, 0.52, 6));
  const armGeo = track(new THREE.CylinderGeometry(0.045, 0.038, 0.46, 6));
  const poleGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 1.4, 5));
  const flagGeo = track(new THREE.PlaneGeometry(0.65, 0.4, 4, 1));

  const skinMats = SKIN_PALETTE.map((c) => track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.74 })));
  const shortsMat = track(new THREE.MeshStandardMaterial({ color: '#1b2026', roughness: 0.85 }));
  const jeansMat = track(new THREE.MeshStandardMaterial({ color: '#2b4766', roughness: 0.88 }));
  const shirtMats = SHIRT_PALETTE.map((c) => track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.76 })));
  const clubShirtMats = CLUBS.map((c) => track(new THREE.MeshStandardMaterial({ color: c.primary, roughness: 0.72 })));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: '#cfd5d8', metalness: 0.5, roughness: 0.4 }));
  const flagMats = CLUBS.map((c) =>
    track(new THREE.MeshStandardMaterial({ map: makeFlagTexture(c), side: THREE.DoubleSide, roughness: 0.55 }))
  );

  const fanSpots = [52, 74, 110, 1475, 1595, L - 58, L - 34, L - 18];
  const beachCourtSpots = [427, 433, 647, 653, 867, 873, 1077, 1083];

  for (let i = 0; i < 36; i++) {
    let role = 'walker';
    let s;
    if (i < fanSpots.length) {
      role = 'fan';
      s = fanSpots[i];
    } else if (i < fanSpots.length + beachCourtSpots.length) {
      role = 'beach';
      s = beachCourtSpots[i - fanSpots.length];
    } else if (i % 2 === 0) {
      role = 'jogger';
      s = 65 + ((i * 97) % Math.max(300, L - 140));
    } else {
      role = 'walker';
      s = 75 + ((i * 113) % Math.max(300, L - 150));
    }

    const clubIdx = i % 3;
    const sm = circuit.sampleAtS(s);
    // Pista de cooper fica a ~-7.6m (logo ao lado da ciclovia costeira!); passeio intertravado a ~-10.5..-13m
    const sideOff =
      role === 'fan'
        ? i % 2 === 0
          ? -(ROAD_HALF_WIDTH + 1.35)
          : ROAD_HALF_WIDTH + 1.25
        : role === 'beach'
          ? -(ROAD_HALF_WIDTH + sm.promenadeWidth + 14.2 + (i % 2) * 2.8)
          : role === 'jogger'
            ? -(ROAD_HALF_WIDTH + 2.35)
            : -(ROAD_HALF_WIDTH + 5.2 + (i % 3) * 1.4);

    const p = new THREE.Group();
    const heightScale = 0.92 + ((i * 13) % 7) * 0.028;
    p.scale.setScalar(heightScale);
    const yBase = role === 'beach' ? 0.03 : 0.09;
    p.position.set(sm.pos.x + sm.right.x * sideOff, yBase, sm.pos.z + sm.right.z * sideOff);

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
      yBase,
      dir: i % 2 === 0 ? 1 : -1,
      sideOff,
      speed: role === 'fan' || role === 'beach' ? 0 : role === 'jogger' ? 2.9 + (i % 4) * 0.35 : 1.15 + (i % 3) * 0.2,
      strideFreq: role === 'jogger' ? 7.6 + (i % 5) * 0.7 : 4.2 + (i % 4) * 0.45,
      phase: i * 1.73,
    });
  }

  // 3) Fragatas e garças/gaivotas costeiras sobre os espigões e enseada
  const birds = [];
  const frigateWingGeo = track(new THREE.BoxGeometry(0.95, 0.03, 0.22));
  frigateWingGeo.translate(0.47, 0, 0);
  const frigateMat = track(new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.7 }));

  const gullWingGeo = track(new THREE.BoxGeometry(0.48, 0.03, 0.16));
  gullWingGeo.translate(0.24, 0, 0);
  const gullMat = track(new THREE.MeshStandardMaterial({ color: '#f5f8fa', roughness: 0.55 }));

  for (let i = 0; i < 18; i++) {
    const isFrigate = i < 8;
    const bird = new THREE.Group();
    const wGeo = isFrigate ? frigateWingGeo : gullWingGeo;
    const bMat = isFrigate ? frigateMat : gullMat;
    const wL = new THREE.Mesh(wGeo, bMat);
    wL.scale.x = -1;
    const wR = new THREE.Mesh(wGeo, bMat);
    bird.add(wL, wR);
    lifeGroup.add(bird);

    const anchorS = 80 + ((i * 105) % Math.max(300, L - 140));
    const sm = circuit.sampleAtS(anchorS);
    birds.push({
      group: bird,
      wL,
      wR,
      isFrigate,
      cx: sm.pos.x - sm.right.x * (isFrigate ? 65 + (i % 4) * 18 : 38 + (i % 4) * 14),
      cz: sm.pos.z - sm.right.z * (isFrigate ? 65 + (i % 4) * 18 : 38 + (i % 4) * 14),
      cy: isFrigate ? 25 + (i % 4) * 4.5 : 9.5 + (i % 3) * 2.5,
      radius: isFrigate ? 26 + (i % 4) * 7 : 12 + (i % 4) * 4,
      speed: isFrigate ? 0.28 + (i % 3) * 0.06 : 0.45 + (i % 3) * 0.12,
      phase: i * 1.41,
    });
  }

  let clock = 0;

  function update(dt, playerS) {
    clock += dt;

    for (const c of cars) {
      c.prevS = c.s;
      const ds = c.speed * dt;
      c.s += ds;
      c.vS = c.speed;
      if (c.s > L - 35) {
        c.s = 55;
        c.prevS = c.s;
      }
      if (c.s < 50) {
        c.s = L - 40;
        c.prevS = c.s;
      }

      const sm = circuit.sampleAtS(c.s);
      c.mesh.position.set(sm.pos.x + sm.right.x * c.lane, 0.02, sm.pos.z + sm.right.z * c.lane);
      const baseYaw = Math.atan2(-sm.tangent.z, sm.tangent.x) + (c.oncoming ? Math.PI : 0);

      let hitRoll = 0;
      if (c.hitTimer >= 0) {
        c.hitTimer += dt;
        if (c.hitTimer > 0.55) {
          c.hitTimer = -1;
        } else {
          hitRoll = Math.exp(-c.hitTimer * 8.5) * Math.sin(c.hitTimer * 24) * 0.065 * c.hitAmp * c.hitRollSign;
        }
      }
      c.mesh.rotation.set(hitRoll, baseYaw, 0);

      const wheelDelta = -Math.abs(ds) / c.wheelRadius;
      for (const w of c.wheels) {
        w.rotation.z += wheelDelta;
      }
    }

    for (const p of people) {
      if (p.role === 'jogger' || p.role === 'walker') {
        p.s += p.dir * p.speed * dt;
        if (p.s > L - 40) p.s = 55;
        if (p.s < 50) p.s = L - 45;
        const sm = circuit.sampleAtS(p.s);
        p.group.position.set(sm.pos.x + sm.right.x * p.sideOff, p.yBase, sm.pos.z + sm.right.z * p.sideOff);
        p.group.rotation.y = Math.atan2(sm.tangent.x, sm.tangent.z) + (p.dir < 0 ? Math.PI : 0);

        const amp = p.role === 'jogger' ? 0.65 : 0.34;
        const sw = Math.sin(clock * p.strideFreq + p.phase) * amp;
        p.legL.rotation.x = sw;
        p.legR.rotation.x = -sw;
        p.armPivot.rotation.x = -sw * 0.75;
      } else {
        const dist = Math.abs(p.s - playerS);
        const excitement = p.role === 'beach' ? 0.85 : dist < 55 ? 1.0 : 0.35;
        const wave = Math.sin(clock * (5.8 + (p.phase % 2.1)) + p.phase);
        p.armPivot.rotation.z = -0.35 + wave * 0.48 * excitement;
        p.group.position.y = p.yBase + Math.max(0, wave) * 0.14 * excitement;
        if (p.flag) {
          p.flag.rotation.y = Math.sin(clock * 8.5 + p.phase) * 0.25;
        }
      }
    }

    for (const b of birds) {
      const ang = clock * b.speed + b.phase;
      b.group.position.set(
        b.cx + Math.cos(ang) * b.radius,
        b.cy + Math.sin(clock * 1.4 + b.phase) * (b.isFrigate ? 0.4 : 0.7),
        b.cz + Math.sin(ang) * b.radius
      );
      b.group.rotation.y = -ang;
      if (b.isFrigate) {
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

  function notifyVehicleHit(carId, _normalS = 0, normalLane = 0, intensity = 0.5) {
    const car = cars.find((c) => c.id === carId);
    if (!car) return;
    car.hitTimer = 0;
    car.hitAmp = Math.min(1, 0.3 + intensity * 0.7);
    const localSign = car.oncoming ? 1 : -1;
    car.hitRollSign = (normalLane >= 0 ? 1 : -1) * localSign;
  }

  function getTrafficColliders() {
    return cars;
  }

  return {
    update,
    getTrafficColliders,
    notifyVehicleHit,
  };
}
