import * as THREE from 'three';
import { ROAD_HALF_WIDTH } from './racePhysics.js';
import { cloneModelWithTint, extractSubModel } from './modelLoader.js';

const SAIL_COLORS = ['#f4f5f7', '#d83a34', '#1d66c2', '#e8a828', '#22a38a', '#e66c32'];

export function isClearOfTrack(circuit, x, z, minDist = 7.0) {
  const minD2 = minDist * minDist;
  const samples = circuit.samples;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i].pos;
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < minD2) return false;
  }
  return true;
}

function makePlaceTransform(circuit, s, lateralOffset, y = 0) {
  const sm = circuit.sampleAtS(s);
  const pos = new THREE.Vector3(
    sm.pos.x + sm.right.x * lateralOffset,
    y,
    sm.pos.z + sm.right.z * lateralOffset
  );
  const yaw = Math.atan2(sm.tangent.x, sm.tangent.z);
  return { sm, pos, yaw };
}

function makeRoadSignTexture(title, subtitle = '') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0d6e45';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#edf2ee';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 38px system-ui, sans-serif';
  ctx.fillText(title, 256, subtitle ? 76 : 96, 460);
  if (subtitle) {
    ctx.fillStyle = '#dcece3';
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText(subtitle, 256, 128, 460);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildEspigao(group, track, circuit, sCenter, length, labelTitle, labelSub, rockTemplate) {
  const { sm, pos, yaw } = makePlaceTransform(circuit, sCenter, -(ROAD_HALF_WIDTH + 6.4), 0);
  if (!isClearOfTrack(circuit, pos.x, pos.z, 8.8)) return;

  const pier = new THREE.Group();
  pier.position.copy(pos);
  pier.rotation.y = yaw;
  // Eixo local +X = mar (-right) porque quando rot.y = atan2(tx, tz), local +X = (-rz, 0, rx) = -right?
  // Vamos validar: rot.y = yaw -> local +X = (cos(yaw), 0, -sin(yaw)) = (tz, 0, -tx) = -right!
  const rockMat = track(new THREE.MeshStandardMaterial({ color: '#474643', roughness: 0.92 }));
  const deckMat = track(new THREE.MeshStandardMaterial({ color: '#8a867e', roughness: 0.84 }));
  const railMat = track(new THREE.MeshStandardMaterial({ color: '#394047', roughness: 0.5, metalness: 0.6 }));
  const lampMat = track(
    new THREE.MeshStandardMaterial({ color: '#ffe3ad', emissive: '#f5b04c', emissiveIntensity: 1.25 })
  );

  // Base em enrocamento de pedra avançando sobre o mar
  const base = new THREE.Mesh(track(new THREE.BoxGeometry(length, 1.4, 7.6)), rockMat);
  base.position.set(length * 0.5, 0.35, 0);
  base.receiveShadow = true;
  const deck = new THREE.Mesh(track(new THREE.BoxGeometry(length, 0.28, 4.4)), deckMat);
  deck.position.set(length * 0.5, 1.15, 0);
  deck.receiveShadow = true;
  const tip = new THREE.Mesh(track(new THREE.CylinderGeometry(5.2, 6.2, 1.5, 12)), deckMat);
  tip.position.set(length + 3.2, 0.52, 0);
  pier.add(base, deck, tip);

  // Blocos de granito orgânicos ao redor da base do espigão
  if (rockTemplate) {
    for (let x = 4; x < length; x += 6.5) {
      for (const z of [-4.1, 4.1]) {
        const rClone = rockTemplate.clone(true);
        rClone.position.set(x, 0.05, z);
        rClone.rotation.y = (x + z) * 0.7;
        rClone.scale.setScalar(1.2 + ((x * 13) % 5) * 0.22);
        pier.add(rClone);
      }
    }
  }

  // Guarda-corpo e postes baixos do píer
  const postGeo = track(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6));
  const bulbGeo = track(new THREE.SphereGeometry(0.18, 8, 6));
  for (let x = 8; x <= length; x += 12) {
    for (const z of [-1.95, 1.95]) {
      const p = new THREE.Mesh(postGeo, railMat);
      p.position.set(x, 2.3, z);
      const b = new THREE.Mesh(bulbGeo, lampMat);
      b.position.set(x, 3.45, z);
      pier.add(p, b);
    }
  }
  const railL = new THREE.Mesh(track(new THREE.BoxGeometry(length, 0.08, 0.08)), railMat);
  railL.position.set(length * 0.5, 2.25, -1.95);
  const railR = railL.clone();
  railR.position.z = 1.95;
  pier.add(railL, railR);

  group.add(pier);

  // Placa discreta de referência
  if (labelTitle) {
    const signGroup = new THREE.Group();
    const sPos = makePlaceTransform(circuit, Math.max(20, sCenter - 18), -7.4, 0);
    if (isClearOfTrack(circuit, sPos.pos.x, sPos.pos.z, 7.0)) {
      signGroup.position.copy(sPos.pos);
      signGroup.rotation.y = sPos.yaw;
      const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.06, 2.7, 6)), railMat);
      pole.position.y = 1.35;
      const board = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.08, 0.85, 2.1)),
        track(new THREE.MeshBasicMaterial({ map: track(makeRoadSignTexture(labelTitle, labelSub)) }))
      );
      board.position.y = 2.45;
      board.rotation.y = -Math.PI * 0.35;
      signGroup.add(pole, board);
      group.add(signGroup);
    }
  }
}

function buildJardimJapones(group, track, circuit, sCenter, coqueiroTpl) {
  const { pos, yaw } = makePlaceTransform(circuit, sCenter, -8.2, 0);
  if (!isClearOfTrack(circuit, pos.x, pos.z, 7.2)) return;

  const jj = new THREE.Group();
  jj.position.copy(pos);
  jj.rotation.y = yaw;

  const gravelMat = track(new THREE.MeshStandardMaterial({ color: '#c4bfb3', roughness: 0.92 }));
  const woodMat = track(new THREE.MeshStandardMaterial({ color: '#6b3b24', roughness: 0.78 }));
  const redMat = track(new THREE.MeshStandardMaterial({ color: '#a82c24', roughness: 0.65 }));

  const pad = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.16, 22)), gravelMat);
  pad.position.set(3.2, 0.08, 0);
  pad.receiveShadow = true;
  jj.add(pad);

  // Portal estilo torii / pergolado do Jardim Japonês da Volta da Jurema
  const colGeo = track(new THREE.CylinderGeometry(0.16, 0.2, 3.6, 8));
  const cL = new THREE.Mesh(colGeo, redMat);
  cL.position.set(1.6, 1.8, -2.2);
  const cR = new THREE.Mesh(colGeo, redMat);
  cR.position.set(1.6, 1.8, 2.2);
  const beam1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.28, 6.2)), redMat);
  beam1.position.set(1.6, 3.55, 0);
  const beam2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.18, 5.2)), woodMat);
  beam2.position.set(1.6, 2.85, 0);
  jj.add(cL, cR, beam1, beam2);

  if (coqueiroTpl) {
    for (const z of [-8, 8]) {
      const p = coqueiroTpl.clone(true);
      p.position.set(4.6, 0.1, z);
      p.scale.setScalar(0.85);
      jj.add(p);
    }
  }

  group.add(jj);
}

/**
 * Constrói toda a arquitetura, monumentos, mobiliário urbano, vegetação e marcos
 * georreferenciados da Orla Beira-Mar com chunking espacial para 60 FPS.
 */
export function buildFortalezaLandmarks({ group, circuit, models, track }) {
  const registerToChunk = group.userData.registerToChunk || ((_s, obj) => group.add(obj));
  const geo = circuit.geoRefs;

  const propPoste = extractSubModel(models?.mobiliario, 'Prop_PosteOrla');
  const propBanco = extractSubModel(models?.mobiliario, 'Prop_BancoOrla');
  const propAcademia = extractSubModel(models?.mobiliario, 'Prop_Academia');
  const propRocha = extractSubModel(models?.mobiliario, 'Prop_RochaEspigao');
  const propIracemaMucuripe = extractSubModel(models?.mobiliario, 'Prop_EstatuaMucuripe');

  // 1) Skyline Real do Meireles / Volta da Jurema / Mucuripe (3 variações Blender GLB alternadas)
  const buildingPool = [models?.edificio, models?.edificioVar2, models?.hotel].filter(Boolean);
  if (buildingPool.length) {
    for (let s = 55; s < circuit.length - 75; s += 30) {
      const latOff = s > 2650 ? 25.0 : 21.8 + ((Math.floor(s) % 3) * 1.4);
      const { pos, yaw } = makePlaceTransform(circuit, s, latOff, 0);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 15.5)) continue;

      const idx = Math.floor(s / 30);
      // Hotéis concentrados no Meireles / Volta da Jurema
      let tpl;
      if (s > 500 && s < 2200 && idx % 3 === 1 && models?.hotel) {
        tpl = models.hotel;
      } else if (idx % 2 === 0 && models?.edificio) {
        tpl = models.edificio;
      } else {
        tpl = models?.edificioVar2 || buildingPool[idx % buildingPool.length];
      }

      const bldg = tpl.clone(true);
      const scXZ = 0.92 + ((idx * 17) % 5) * 0.04;
      const scY = s > 2700 ? 0.72 : 0.90 + ((idx * 13) % 5) * 0.05; // edifícios mais baixos no Mucuripe
      bldg.position.copy(pos);
      bldg.rotation.y = yaw - Math.PI / 2; // +Y no Blender -> -Z no Three.js -> apontado para -right (avenida/mar)
      bldg.scale.set(scXZ, scY, scXZ);
      registerToChunk(s, bldg);
    }
  }

  // 2) Coqueiros Cearenses (.glb) com balanço individual ao vento
  const animatedPalms = [];
  if (models?.coqueiro) {
    for (let s = 42; s < circuit.length - 36; s += 18) {
      // Evita sobrepor monumentos, espigões e Feirinha
      if (Math.abs(s - geo.espigaoRuiBarbosa.s) < 18) continue;
      if (Math.abs(s - geo.espigaoDesMoreira.s) < 20) continue;
      if (s >= geo.feirinha.s - 65 && s <= geo.feirinha.s + 115) continue;

      const sm = circuit.sampleAtS(s);
      const offSea = -(ROAD_HALF_WIDTH + sm.promenadeWidth + 1.4);
      const { pos: pSea, yaw: ySea } = makePlaceTransform(circuit, s, offSea, 0);
      if (isClearOfTrack(circuit, pSea.x, pSea.z, 8.2)) {
        const palm = models.coqueiro.clone(true);
        const sc = 0.88 + ((Math.floor(s) * 7) % 6) * 0.045;
        palm.position.copy(pSea);
        palm.rotation.y = ySea + ((s * 0.13) % 1.2) - 0.6;
        palm.scale.setScalar(sc);
        registerToChunk(s, palm);
        animatedPalms.push({ mesh: palm, baseRotZ: palm.rotation.z, phase: s * 0.07 });
      }

      if (Math.floor(s) % 36 === 0) {
        const { pos: pLand, yaw: yLand } = makePlaceTransform(circuit, s + 6, 11.4, 0);
        if (isClearOfTrack(circuit, pLand.x, pLand.z, 8.5)) {
          const palmL = models.coqueiro.clone(true);
          palmL.position.copy(pLand);
          palmL.rotation.y = yLand + Math.PI + ((s * 0.19) % 0.8) - 0.4;
          palmL.scale.setScalar(0.92 + ((Math.floor(s) * 11) % 4) * 0.04);
          registerToChunk(s + 6, palmL);
          animatedPalms.push({ mesh: palmL, baseRotZ: palmL.rotation.z, phase: s * 0.11 + 1.5 });
        }
      }
    }
  }

  // 3) Quiosques Padronizados da Nova Beira-Mar + Bancos + Academias ao Ar Livre
  if (models?.quiosque) {
    const kioskSlots = [260, 560, 880, 1180, 1410, 1880, 2180, 2500, 2780];
    for (const s of kioskSlots) {
      const sm = circuit.sampleAtS(s);
      const lat = -(ROAD_HALF_WIDTH + sm.promenadeWidth + 3.2);
      const { pos, yaw } = makePlaceTransform(circuit, s, lat, 0);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 9.8)) continue;
      const q = models.quiosque.clone(true);
      q.position.copy(pos);
      q.rotation.y = yaw - Math.PI / 2; // Frente voltada para o calçadão (+right)
      registerToChunk(s, q);
    }
  }

  if (propBanco) {
    for (let s = 120; s < circuit.length - 80; s += 85) {
      const { pos, yaw } = makePlaceTransform(circuit, s, -9.2, 0.06);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 7.2)) continue;
      const b = propBanco.clone(true);
      b.position.copy(pos);
      b.rotation.y = yaw + Math.PI / 2;
      registerToChunk(s, b);
    }
  }

  if (propAcademia) {
    for (const s of [420, 1060, 1980]) {
      const { pos, yaw } = makePlaceTransform(circuit, s, -11.8, 0.04);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 8.8)) continue;
      const ac = propAcademia.clone(true);
      ac.position.copy(pos);
      ac.rotation.y = yaw;
      registerToChunk(s, ac);
    }
  }

  // 4) Postes Modernos da Nova Beira-Mar (fiação embutida, sem cabos aéreos)
  if (propPoste) {
    for (let s = 30; s < circuit.length - 30; s += 28) {
      const { pos, yaw } = makePlaceTransform(circuit, s, ROAD_HALF_WIDTH + 1.5, 0);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 6.6)) continue;
      const po = propPoste.clone(true);
      po.position.copy(pos);
      po.rotation.y = yaw + Math.PI / 2;
      registerToChunk(s, po);
    }
  }

  // 5) Enrocamento de Rocha Granítica na Volta da Jurema (s = 1920..2640m)
  if (propRocha) {
    for (let s = 1935; s < 2620; s += 9) {
      const sm = circuit.sampleAtS(s);
      const lat = -(ROAD_HALF_WIDTH + sm.promenadeWidth + 2.2);
      const { pos, yaw } = makePlaceTransform(circuit, s, lat, -0.15);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 7.6)) continue;
      const r = propRocha.clone(true);
      r.position.copy(pos);
      r.rotation.y = yaw + s * 0.4;
      r.scale.set(1.3 + (s % 4) * 0.25, 0.95 + (s % 3) * 0.2, 1.3);
      registerToChunk(s, r);
    }
  }

  // 6) Marcos Georreferenciados Reais da Orla
  // 6a. Silhueta distante da Ponte dos Ingleses (posição real a oeste: -3.71848, -38.51696)
  {
    const px = geo.ponteIngleses.x;
    const pz = geo.ponteIngleses.z;
    const ponte = new THREE.Group();
    ponte.position.set(px, 0, pz);
    const deckMat = track(new THREE.MeshStandardMaterial({ color: '#594a3b', roughness: 0.85 }));
    const lampMat = track(new THREE.MeshStandardMaterial({ color: '#ffd894', emissive: '#ffab40', emissiveIntensity: 1.4 }));
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 0.6, 75)), deckMat);
    deck.position.set(0, 1.4, -35);
    ponte.add(deck);
    for (let z = -10; z >= -70; z -= 15) {
      const l = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 6, 6)), lampMat);
      l.position.set(0, 3.8, z);
      ponte.add(l);
    }
    group.add(ponte);
  }

  // 6b. Espigão da Av. Rui Barbosa + Estátua de Iracema Guardiã (Zenon Barreto)
  buildEspigao(
    group,
    track,
    circuit,
    Math.max(52, geo.espigaoRuiBarbosa.s + 12),
    42,
    'ESPIGÃO RUI BARBOSA',
    'Praia de Iracema',
    propRocha
  );

  if (models?.iracema) {
    const sIracema = Math.max(70, geo.iracemaGuardia.s + 26);
    const { pos, yaw } = makePlaceTransform(circuit, sIracema, -9.8, 0.04);
    if (isClearOfTrack(circuit, pos.x, pos.z, 8.2)) {
      const stat = models.iracema.clone(true);
      stat.position.copy(pos);
      stat.rotation.y = yaw; // Arco apontando para +X local = mar (-right)
      group.add(stat);

      const spot = new THREE.PointLight('#ffd699', 20, 36, 1.4);
      spot.position.set(pos.x, 6.2, pos.z);
      group.add(spot);
    }
  }

  // 6c. Espigão da Av. Des. Moreira (Píer Náutico) + Nova Feirinha da Beira-Mar (velas tensionadas)
  buildEspigao(
    group,
    track,
    circuit,
    geo.espigaoDesMoreira.s,
    56,
    'ESPIGÃO DES. MOREIRA',
    'Píer Náutico · Meireles',
    propRocha
  );

  if (models?.feirinha) {
    const feirinhaBaseS = geo.feirinha.s;
    for (let k = 0; k < 4; k++) {
      const fs = feirinhaBaseS + k * 24;
      const { pos, yaw } = makePlaceTransform(circuit, fs, -13.5, 0.02);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 9.8)) continue;
      const pav = models.feirinha.clone(true);
      pav.position.copy(pos);
      pav.rotation.y = yaw - Math.PI / 2;
      registerToChunk(fs, pav);
    }
  }

  // 6d. Jardim Japonês + Iracema do Mucuripe (1965) na Volta da Jurema / Riacho Maceió
  buildJardimJapones(group, track, circuit, 2040, models?.coqueiro);

  if (propIracemaMucuripe) {
    const sMuc = geo.iracemaMucuripe.s;
    const { pos, yaw } = makePlaceTransform(circuit, sMuc, -9.2, 0.04);
    if (isClearOfTrack(circuit, pos.x, pos.z, 7.8)) {
      const im = propIracemaMucuripe.clone(true);
      im.position.copy(pos);
      im.rotation.y = yaw;
      registerToChunk(sMuc, im);
    }
  }

  // 6e. Mercado dos Peixes do Mucuripe (coordenada real)
  if (models?.mercado) {
    const sMkt = Math.min(circuit.length - 90, geo.mercadoPeixes.s);
    for (let k = 0; k < 2; k++) {
      const ms = sMkt - 18 + k * 24;
      const { pos, yaw } = makePlaceTransform(circuit, ms, -14.2, 0.02);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 10.5)) continue;
      const mkt = models.mercado.clone(true);
      mkt.position.copy(pos);
      mkt.rotation.y = yaw - Math.PI / 2;
      registerToChunk(ms, mkt);
    }
  }

  // 6f. Novo Farol do Mucuripe (71,1m, torre cilíndrica branca) no Morro Santa Terezinha + Guindastes do Porto
  if (models?.farol) {
    const fx = geo.novoFarolMucuripe.x;
    const fz = geo.novoFarolMucuripe.z;
    const hillMat = track(new THREE.MeshStandardMaterial({ color: '#1b2720', roughness: 0.94 }));
    const hill = new THREE.Mesh(track(new THREE.ConeGeometry(85, 34, 14)), hillMat);
    hill.position.set(fx, 15, fz);
    group.add(hill);

    const farol = models.farol.clone(true);
    farol.position.set(fx, 31, fz);
    group.add(farol);

    // Feixe luminoso sutil no topo do Novo Farol (31 + 70 = 101m)
    const beaconPivot = new THREE.Group();
    beaconPivot.position.set(fx, 100.5, fz);
    const beamGeo = track(new THREE.ConeGeometry(7.5, 160, 14, 1, true));
    beamGeo.translate(0, -80, 0);
    const beamMat = track(
      new THREE.MeshBasicMaterial({
        color: '#fff2c2',
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const bA = new THREE.Mesh(beamGeo, beamMat);
    bA.rotation.z = Math.PI / 2;
    beaconPivot.add(bA);
    group.add(beaconPivot);
    group.userData.beaconPivot = beaconPivot;
  }

  // 7) Jangadas Cearenses (.glb) na Enseada do Mucuripe e Praia de Iracema
  const animatedJangadas = [];
  if (models?.jangada) {
    const jangadaSpots = [
      { s: 340, lat: -46, water: true },
      { s: 680, lat: -58, water: true },
      { s: 1120, lat: -52, water: true },
      { s: 1840, lat: -48, water: true },
      { s: 2740, lat: -26, water: false }, // encalhada na areia da enseada do Mucuripe
      { s: 2880, lat: -38, water: true },
      { s: 2990, lat: -44, water: true },
      { s: 3120, lat: -36, water: true },
    ];
    jangadaSpots.forEach((sp, idx) => {
      const { pos, yaw } = makePlaceTransform(circuit, sp.s, sp.lat, sp.water ? -0.18 : 0.04);
      if (!isClearOfTrack(circuit, pos.x, pos.z, 15)) return;
      const jg = cloneModelWithTint(models.jangada, SAIL_COLORS[idx % SAIL_COLORS.length], 'Sail');
      jg.position.copy(pos);
      jg.rotation.y = yaw + 0.35 + (idx % 3) * 0.18;
      group.add(jg);
      if (sp.water) {
        animatedJangadas.push({ mesh: jg, baseY: pos.y, phase: idx * 1.35 });
      }
    });
  }

  let clock = 0;
  return {
    update(dt) {
      clock += dt;
      if (group.userData.beaconPivot) {
        group.userData.beaconPivot.rotation.y += dt * 0.55;
      }
      for (const j of animatedJangadas) {
        // Movimento suave nas ondas sem afundar as toras de piúba
        j.mesh.position.y = j.baseY + Math.sin(clock * 1.45 + j.phase) * 0.09;
        j.mesh.rotation.z = Math.sin(clock * 1.15 + j.phase) * 0.04;
        j.mesh.rotation.x = Math.cos(clock * 0.95 + j.phase) * 0.03;
      }
      for (const p of animatedPalms) {
        // Balanço dessincronizado da brisa marítima nos coqueiros
        p.mesh.rotation.z = p.baseRotZ + Math.sin(clock * 1.35 + p.phase) * 0.022;
      }
    },
  };
}
