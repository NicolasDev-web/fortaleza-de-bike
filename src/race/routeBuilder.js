import * as THREE from 'three';
import { mpx } from '../data/networkData.js';

export const LAT0 = -3.78;
export const LNG0 = -38.53;
export const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
export const KZ = 110540;

export function llToMeters(ll) {
  return [(ll[1] - LNG0) * KX, -(ll[0] - LAT0) * KZ];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function buildCleanMonotonicChain(rawLatLng, minGapMeters = 14) {
  const out = [];
  for (const pt of rawLatLng) {
    if (!out.length) {
      out.push(pt);
      continue;
    }
    const prev = out[out.length - 1];
    // Elimina regressões longitudinais espúrias (ex.: zigue-zague de 20m na junção seg[29]->seg[35] em Des. Moreira)
    if (pt[1] < prev[1] + 0.00003) continue;
    if (mpx(prev, pt) >= minGapMeters) {
      out.push(pt);
    }
  }
  return out;
}

function findNearestBairro(x, z, s, bairrosMeters) {
  // No Aterrinho da Praia de Iracema (oeste da Av. Rui Barbosa / primeiros 280m), preserva o topônimo histórico real
  if (s < 280) return 'Praia de Iracema';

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
  // Largura pavimentada do calçadão da Nova Beira-Mar (SEINF):
  // ~13.2m no Aterrinho, ~14.4m no Meireles, alargando suavemente para ~21.6m na esplanada da Nova Feirinha
  const feirinhaBulge =
    smoothstep(1470, 1535, s) * (1 - smoothstep(1665, 1725, s)) * 7.2;

  if (s < 320) {
    const t = smoothstep(180, 320, s);
    return {
      sector: 'aterrinho-iracema',
      beachWidth: 50 + t * 12,
      promenadeWidth: 13.2 + t * 1.2,
      riprap: false,
      infra: 'v',
      viaName: 'Av. Beira-Mar · Aterrinho & Espigão Rui Barbosa',
    };
  }
  if (s < 1380) {
    // Engorda oficial da Nova Beira-Mar (~70-80m de areia seca entre os espigões da Rui Barbosa e Des. Moreira)
    const arch = Math.sin(((s - 320) / 1060) * Math.PI);
    const isCrossing = s >= 1120 && s <= 1230;
    return {
      sector: 'nova-beira-mar-meireles',
      beachWidth: 62 + arch * 16,
      promenadeWidth: 14.4,
      riprap: false,
      infra: isCrossing ? 'f' : 'v',
      viaName: isCrossing
        ? 'Av. Beira-Mar · Travessia Elevada Meireles'
        : 'Av. Beira-Mar · Aterro do Meireles',
    };
  }
  if (s < 1695) {
    const postPierDrop = smoothstep(1460, 1545, s);
    return {
      sector: 'nautico-feirinha',
      beachWidth: 60 - postPierDrop * 16,
      promenadeWidth: 14.4 + feirinhaBulge,
      riprap: false,
      infra: 'v',
      viaName: s < 1515
        ? 'Av. Beira-Mar · Espigão do Náutico (Des. Moreira)'
        : 'Av. Beira-Mar · Nova Feirinha da Beira-Mar',
    };
  }
  const eastNarrow = smoothstep(1695, 1835, s);
  return {
    sector: 'landscape-jardim-japones',
    beachWidth: 44 - eastNarrow * 11,
    promenadeWidth: 14.6 + feirinhaBulge,
    riprap: s >= 1745,
    infra: 'v',
    viaName: 'Av. Beira-Mar · Landscape & Jardim Japonês',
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

  // Recorte georreferenciado oficial encurtado (~1,83 km):
  // Aterrinho / Rui Barbosa (seg 29) -> Espigão do Náutico / Nova Feirinha (seg 35, 37) -> Jardim Japonês (início seg 38)
  const orderedIds = [29, 35, 37];
  const rawLatLng = [];
  for (const id of orderedIds) {
    const seg = segs[id];
    if (!seg || !seg.ll?.length) continue;
    const pts = seg.ll[0][1] > seg.ll[seg.ll.length - 1][1] ? seg.ll.slice().reverse() : seg.ll.slice();
    rawLatLng.push(...pts);
  }

  // Estende ~55m após o Jardim Japonês (-3.72540, -38.49090) sobre o vetor real do seg[38] para chegada monumental
  const seg38 = segs[38];
  if (seg38?.ll?.length >= 2) {
    const pts38 = seg38.ll[0][1] > seg38.ll[seg38.ll.length - 1][1] ? seg38.ll.slice().reverse() : seg38.ll.slice();
    const a = pts38[0]; // (-3.72548, -38.49151)
    const b = pts38[1]; // (-3.72488, -38.49056)
    rawLatLng.push([a[0] + (b[0] - a[0]) * 0.56, a[1] + (b[1] - a[1]) * 0.56]);
    rawLatLng.push([a[0] + (b[0] - a[0]) * 0.84, a[1] + (b[1] - a[1]) * 0.84]);
  }

  const cleanLatLng = buildCleanMonotonicChain(rawLatLng, 14);
  const rawMeters = cleanLatLng.map(llToMeters);
  const origin = rawMeters[0];
  const localPts = rawMeters.map(([x, z]) => new THREE.Vector3(x - origin[0], 0, z - origin[1]));
  const curve = new THREE.CatmullRomCurve3(localPts, false, 'centripetal', 0.45);
  const rawLength = curve.getLength();

  const step = 3.5;
  const count = Math.max(200, Math.floor(rawLength / step));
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
    const bairro = findNearestBairro(wx, wz, s, bairrosMeters);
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
    for (let i = 0; i < samples.length; i += 2) {
      const p = samples[i].pos;
      const d = Math.hypot(lx - p.x, lz - p.z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestD < 90 && stations.every((st) => Math.abs(st.s - samples[bestIdx].s) > 130)) {
      const sm = samples[bestIdx];
      // Na Nova Beira-Mar, as estações costeiras do Bicicletar ficam integradas ao calçadão junto à ciclovia (-1) ou calçada sul (+1)
      const side = (lx - sm.pos.x) * sm.right.x + (lz - sm.pos.z) * sm.right.z >= 1.5 ? 1 : -1;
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

  // Coordenadas geográficas reais verificadas projetadas no sistema métrico local
  const geoRefs = {
    ponteIngleses: projectCoordOnCircuit(tempCircuit, -3.71848, -38.51696),
    iracemaGuardia: projectCoordOnCircuit(tempCircuit, -3.72304, -38.50639),
    espigaoRuiBarbosa: projectCoordOnCircuit(tempCircuit, -3.7232, -38.50617),
    hotelMareiro: projectCoordOnCircuit(tempCircuit, -3.72504, -38.49929),
    clubeNautico: projectCoordOnCircuit(tempCircuit, -3.7261, -38.4946),
    espigaoDesMoreira: projectCoordOnCircuit(tempCircuit, -3.72573, -38.49415),
    searaHotel: projectCoordOnCircuit(tempCircuit, -3.7261, -38.4931),
    feirinha: projectCoordOnCircuit(tempCircuit, -3.72585, -38.4932),
    landscapeBeiraMar: projectCoordOnCircuit(tempCircuit, -3.7266, -38.4912),
    jardimJapones: projectCoordOnCircuit(tempCircuit, -3.7254, -38.4909),
    iracemaMucuripe: projectCoordOnCircuit(tempCircuit, -3.7214, -38.4842),
    mercadoPeixes: projectCoordOnCircuit(tempCircuit, -3.7216, -38.47984),
    novoFarolMucuripe: projectCoordOnCircuit(tempCircuit, -3.72612, -38.472),
  };

  // Ruas transversais reais do Meireles que desembocam na Av. Beira-Mar
  const crossStreets = [
    { name: 'Av. Rui Barbosa', s: Math.max(58, geoRefs.espigaoRuiBarbosa.s + 18), width: 11.0 },
    { name: 'Rua João Cordeiro', s: projectCoordOnCircuit(tempCircuit, -3.72356, -38.50332).s, width: 9.5 },
    { name: 'Rua Ildefonso Albano', s: projectCoordOnCircuit(tempCircuit, -3.72456, -38.4998).s, width: 9.0 },
    { name: 'Rua Osvaldo Cruz', s: projectCoordOnCircuit(tempCircuit, -3.72558, -38.49706).s, width: 10.0 },
    { name: 'Av. Desembargador Moreira', s: geoRefs.espigaoDesMoreira.s, width: 14.0 },
    { name: 'Rua Júlio Ibiapina', s: projectCoordOnCircuit(tempCircuit, -3.72552, -38.49165).s, width: 9.5 },
  ];

  const milestones = [
    { s: 52, label: 'Aterrinho · Iracema Guardiã & Espigão Rui Barbosa' },
    { s: 520, label: 'Nova Beira-Mar · Engorda da Praia & Quiosques' },
    { s: Math.round(geoRefs.hotelMareiro.s), label: 'Meireles · Skyline Atlântico & Quadras de Areia' },
    { s: Math.round(geoRefs.espigaoDesMoreira.s), label: 'Espigão da Des. Moreira · Clube Náutico' },
    { s: Math.round(geoRefs.feirinha.s), label: 'Nova Feirinha da Beira-Mar' },
    { s: Math.min(rawLength - 45, Math.round(geoRefs.jardimJapones.s)), label: 'Landscape & Jardim Japonês Jusaku Fujita' },
  ].sort((a, b) => a.s - b.s);

  return {
    id: 'beira-mar',
    title: 'Grande Prêmio Orla Beira-Mar',
    subtitle: 'Aterrinho (Praia de Iracema) → Meireles → Nova Feirinha & Jardim Japonês',
    finishLabel: 'Jardim Japonês & Landscape (Meireles)',
    theme: 'coastal',
    badge: 'Vitrine Oficial Georreferenciada · 1,8 km',
    desc: 'Percurso curto e intenso pelos maiores cartões-postais da orla de Fortaleza: Estátua de Iracema Guardiã, Espigão da Rui Barbosa, engorda e quiosques da Nova Beira-Mar, skyline do Meireles, Espigão do Náutico, Nova Feirinha e chegada no Jardim Japonês com o Farol do Mucuripe ao fundo.',
    origin,
    length: rawLength,
    samples,
    stations,
    gaps,
    geoRefs,
    crossStreets,
    milestones,
    infraPct,
    bounds: { minX, maxX, minZ, maxZ },
    sampleAtS,
  };
}

export function buildRaceCircuits(data) {
  return [buildBeiraMarCircuit(data)];
}
