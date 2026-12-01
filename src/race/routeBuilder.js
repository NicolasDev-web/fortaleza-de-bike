import * as THREE from 'three';
import { mpx } from '../data/networkData.js';

export const LAT0 = -3.78;
export const LNG0 = -38.53;
export const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
export const KZ = 110540;

export function llToMeters(ll) {
  return [(ll[1] - LNG0) * KX, -(ll[0] - LAT0) * KZ];
}

function dedupeNearby(ptsMeters, minGap = 14) {
  const out = [];
  for (const p of ptsMeters) {
    if (!out.length) {
      out.push(p);
      continue;
    }
    const prev = out[out.length - 1];
    if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) >= minGap) {
      out.push(p);
    }
  }
  return out;
}

function findNearestBairro(x, z, bairrosMeters) {
  for (const b of bairrosMeters) {
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    let ins = false;
    for (const r of b.rings) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[i];
        const c = r[j];
        if ((a[1] > z) !== (c[1] > z) && x < ((c[0] - a[0]) * (z - a[1])) / (c[1] - a[1]) + a[0]) {
          ins = !ins;
        }
      }
    }
    if (ins) return b.nome;
  }
  return 'Meireles';
}

function getSectorProfile(s) {
  // Perfil morfológico não-uniforme fiel à geografia real dos 4 trechos da Beira-Mar
  if (s < 320) {
    return {
      sector: 'aterrinho-rui-barbosa',
      beachWidth: 38,
      promenadeWidth: 5.0,
      riprap: false,
      infra: 'v',
      viaName: 'Av. Beira-Mar · Aterrinho / Rui Barbosa',
    };
  }
  if (s < 1460) {
    // Engorda da Nova Beira-Mar entre os espigões da Rui Barbosa e Des. Moreira
    const t = Math.sin(((s - 320) / 1140) * Math.PI);
    return {
      sector: 'nova-beira-mar-meireles',
      beachWidth: 46 + t * 14,
      promenadeWidth: 5.4,
      riprap: false,
      infra: s >= 1210 && s <= 1360 ? 'f' : 'v',
      viaName: s >= 1210 && s <= 1360 ? 'Av. Beira-Mar · Ciclofaixa Meireles' : 'Av. Beira-Mar · Meireles',
    };
  }
  if (s < 1920) {
    return {
      sector: 'nautico-feirinha',
      beachWidth: 40,
      promenadeWidth: 5.8,
      riprap: false,
      infra: 'v',
      viaName: 'Av. Beira-Mar · Náutico / Feirinha',
    };
  }
  if (s < 2640) {
    // Estreitamento real na Volta da Jurema com enrocamento de pedras e transição próxima ao Riacho Maceió
    return {
      sector: 'volta-jurema-maceio',
      beachWidth: 14,
      promenadeWidth: 4.5,
      riprap: true,
      infra: s >= 2320 && s <= 2490 ? 'none' : 'v',
      viaName: s >= 2320 && s <= 2490 ? 'Av. Beira-Mar · Travessia Riacho Maceió' : 'Av. Beira-Mar · Volta da Jurema',
    };
  }
  return {
    sector: 'enseada-mucuripe',
    beachWidth: 26,
    promenadeWidth: 4.8,
    riprap: false,
    infra: 'v',
    viaName: 'Av. Beira-Mar · Enseada do Mucuripe',
  };
}

/**
 * Projeta uma coordenada geográfica real (lat, lng) no sistema cartesiano local
 * da rota e encontra o ponto correspondente na spline (s e deslocamento lateral).
 */
export function projectCoordOnCircuit(circuit, lat, lng) {
  const [wx, wz] = llToMeters([lat, lng]);
  const lx = wx - circuit.origin[0];
  const lz = wz - circuit.origin[1];

  let bestIdx = 0;
  let bestD2 = Infinity;
  const samples = circuit.samples;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i].pos;
    const dx = lx - p.x;
    const dz = lz - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  const sm = samples[bestIdx];
  const dx = lx - sm.pos.x;
  const dz = lz - sm.pos.z;
  const lateralOffset = dx * sm.right.x + dz * sm.right.z;
  const forwardOffset = dx * sm.tangent.x + dz * sm.tangent.z;
  return {
    x: lx,
    z: lz,
    s: Math.max(0, Math.min(circuit.length, sm.s + forwardOffset)),
    lateralOffset,
    distFromAxis: Math.sqrt(bestD2),
    sample: sm,
  };
}

export function buildBeiraMarCircuit(data) {
  const { segs, bairros, est } = data;

  const bairrosMeters = bairros.map((b) => {
    const rings = b.rings.map((r) => r.map(llToMeters));
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    rings.forEach((r) =>
      r.forEach(([x, z]) => {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      })
    );
    return { nome: b.nome, rings, x0, x1, z0, z1 };
  });
  const estMeters = est.map((e) => llToMeters(e.ll));

  // Cadeia geográfica real contínua:
  // 29 (Aterrinho/Rui Barbosa -> Des. Moreira) -> 35 -> 38 -> 26 (Mucuripe / Mercado dos Peixes)
  const orderedIds = [29, 35, 38, 26];
  const rawLatLng = [];
  for (const id of orderedIds) {
    const seg = segs[id];
    if (!seg || !seg.ll?.length) continue;
    // Garante sentido oeste -> leste (longitude crescente de -38.506 para -38.478)
    const pts = seg.ll[0][1] > seg.ll[seg.ll.length - 1][1] ? seg.ll.slice().reverse() : seg.ll.slice();
    rawLatLng.push(...pts);
  }

  const rawMeters = dedupeNearby(rawLatLng.map(llToMeters), 16);
  const origin = rawMeters[0];
  const localPts = rawMeters.map(([x, z]) => new THREE.Vector3(x - origin[0], 0, z - origin[1]));
  const curve = new THREE.CatmullRomCurve3(localPts, false, 'centripetal', 0.45);
  const rawLength = curve.getLength();

  const step = 4;
  const count = Math.max(240, Math.floor(rawLength / step));
  const samples = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const s = u * rawLength;
    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).setY(0).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const wx = pos.x + origin[0];
    const wz = pos.z + origin[1];
    const bairro = findNearestBairro(wx, wz, bairrosMeters);
    const prof = getSectorProfile(s);
    samples.push({
      s,
      u,
      pos,
      tangent,
      right,
      infra: prof.infra,
      viaName: prof.viaName,
      sector: prof.sector,
      beachWidth: prof.beachWidth,
      promenadeWidth: prof.promenadeWidth,
      riprap: prof.riprap,
      bairro,
    });
  }

  const stations = [];
  for (let ei = 0; ei < estMeters.length; ei++) {
    const [ex, ez] = estMeters[ei];
    const lx = ex - origin[0];
    const lz = ez - origin[1];
    let bestIdx = -1;
    let bestD = 1e9;
    for (let i = 0; i < samples.length; i += 3) {
      const p = samples[i].pos;
      const d = Math.hypot(lx - p.x, lz - p.z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestD < 85 && stations.every((st) => Math.abs(st.s - samples[bestIdx].s) > 150)) {
      const sm = samples[bestIdx];
      const side = (lx - sm.pos.x) * sm.right.x + (lz - sm.pos.z) * sm.right.z >= 0 ? 1 : -1;
      stations.push({
        nome: est[ei].nome,
        s: sm.s,
        pos: sm.pos.clone(),
        tangent: sm.tangent.clone(),
        right: sm.right.clone(),
        side,
      });
    }
  }

  const gaps = [];
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].infra === 'none' && samples[i - 1].infra !== 'none') {
      gaps.push({ s: samples[i].s, pos: samples[i].pos.clone() });
    }
  }

  const protectedCount = samples.filter((s) => s.infra !== 'none').length;
  const infraPct = Math.round((100 * protectedCount) / samples.length);

  let minX = 1e9;
  let maxX = -1e9;
  let minZ = 1e9;
  let maxZ = -1e9;
  samples.forEach((sm) => {
    minX = Math.min(minX, sm.pos.x);
    maxX = Math.max(maxX, sm.pos.x);
    minZ = Math.min(minZ, sm.pos.z);
    maxZ = Math.max(maxZ, sm.pos.z);
  });

  function sampleAtS(s) {
    const clamped = Math.max(0, Math.min(rawLength, s));
    const f = (clamped / rawLength) * count;
    const i0 = Math.min(count - 1, Math.floor(f));
    const i1 = Math.min(count, i0 + 1);
    const t = f - i0;
    const a = samples[i0];
    const b = samples[i1];
    const pos = new THREE.Vector3().lerpVectors(a.pos, b.pos, t);
    const tangent = new THREE.Vector3().lerpVectors(a.tangent, b.tangent, t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    return {
      s: clamped,
      pos,
      tangent,
      right,
      infra: a.infra,
      viaName: a.viaName,
      sector: a.sector,
      beachWidth: a.beachWidth + (b.beachWidth - a.beachWidth) * t,
      promenadeWidth: a.promenadeWidth + (b.promenadeWidth - a.promenadeWidth) * t,
      riprap: a.riprap,
      bairro: a.bairro,
    };
  }

  const tempCircuit = { origin, length: rawLength, samples, sampleAtS };

  // Coordenadas geográficas reais projetadas na spline
  const geoRefs = {
    ponteIngleses: projectCoordOnCircuit(tempCircuit, -3.71848, -38.51696),
    iracemaGuardia: projectCoordOnCircuit(tempCircuit, -3.72304, -38.50639),
    espigaoRuiBarbosa: projectCoordOnCircuit(tempCircuit, -3.7232, -38.50617),
    espigaoDesMoreira: projectCoordOnCircuit(tempCircuit, -3.72573, -38.49415),
    feirinha: projectCoordOnCircuit(tempCircuit, -3.72585, -38.4932),
    iracemaMucuripe: projectCoordOnCircuit(tempCircuit, -3.7214, -38.4842),
    mercadoPeixes: projectCoordOnCircuit(tempCircuit, -3.7216, -38.47984),
    novoFarolMucuripe: projectCoordOnCircuit(tempCircuit, -3.72612, -38.472),
  };

  const milestones = [
    { s: Math.max(45, geoRefs.iracemaGuardia.s + 20), label: 'Aterrinho · Iracema Guardiã & Espigão Rui Barbosa' },
    { s: 720, label: 'Nova Beira-Mar · Quiosques e Aterro do Meireles' },
    { s: geoRefs.espigaoDesMoreira.s, label: 'Espigão da Des. Moreira · Píer Náutico' },
    { s: geoRefs.feirinha.s, label: 'Nova Feirinha da Beira-Mar' },
    { s: 2050, label: 'Volta da Jurema · Jardim Japonês' },
    { s: geoRefs.iracemaMucuripe.s, label: 'Riacho Maceió · Estátua de Iracema do Mucuripe' },
    { s: Math.min(rawLength - 80, geoRefs.mercadoPeixes.s), label: 'Enseada do Mucuripe · Mercado dos Peixes' },
  ].sort((a, b) => a.s - b.s);

  return {
    id: 'beira-mar',
    title: 'Grande Prêmio Orla Beira-Mar',
    subtitle: 'Aterrinho (Rui Barbosa) → Meireles → Mercado dos Peixes (Mucuripe)',
    theme: 'coastal',
    badge: 'Traçado georreferenciado oficial · Blender PBR',
    desc: 'Reconstrução geográfica fiel da Nova Beira-Mar: Espigão da Rui Barbosa, Iracema Guardiã, quiosques padronizados, Espigão do Náutico, Nova Feirinha, Volta da Jurema, Iracema do Mucuripe e Mercado dos Peixes com o Novo Farol ao fundo.',
    origin,
    length: rawLength,
    samples,
    stations,
    gaps,
    geoRefs,
    milestones,
    infraPct,
    bounds: { minX, maxX, minZ, maxZ },
    sampleAtS,
  };
}

export function buildRaceCircuits(data) {
  return [buildBeiraMarCircuit(data)];
}
