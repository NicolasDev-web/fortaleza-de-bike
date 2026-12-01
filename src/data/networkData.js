export const TN = {
  v: 'Ciclovia',
  f: 'Ciclofaixa',
  r: 'Ciclorrota',
};

export const TC = {
  v: '--ciclovia',
  f: '--ciclofaixa',
  r: '--ciclorrota',
};

export const fmt = (x, d = 1) =>
  Number(x).toLocaleString('pt-BR', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });

export const fmt0 = (x) => Number(x).toLocaleString('pt-BR');

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
  }[c]));

export function dec(s) {
  let i = 0;
  let lat = 0;
  let lng = 0;
  const o = [];
  while (i < s.length) {
    let b;
    let sh = 0;
    let r = 0;
    do {
      b = s.charCodeAt(i++) - 63;
      r |= (b & 31) << sh;
      sh += 5;
    } while (b >= 32);
    lat += r & 1 ? ~(r >> 1) : r >> 1;
    sh = 0;
    r = 0;
    do {
      b = s.charCodeAt(i++) - 63;
      r |= (b & 31) << sh;
      sh += 5;
    } while (b >= 32);
    lng += r & 1 ? ~(r >> 1) : r >> 1;
    o.push([lat / 1e5, lng / 1e5]);
  }
  return o;
}

export function mpx(a, b) {
  const k = Math.cos((a[0] * Math.PI) / 180);
  const dx = (b[1] - a[1]) * 111320 * k;
  const dy = (b[0] - a[0]) * 110540;
  return Math.hypot(dx, dy);
}

export function mkPath(ll, t) {
  const cum = [0];
  for (let i = 1; i < ll.length; i++) {
    cum.push(cum[i - 1] + mpx(ll[i - 1], ll[i]));
  }
  return { ll, t, cum, len: cum[cum.length - 1] };
}

export function at(p, d) {
  const clamped = Math.max(0, Math.min(p.len, d));
  let lo = 0;
  let hi = p.cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (p.cum[m] <= clamped) lo = m;
    else hi = m;
  }
  const sg = p.cum[hi] - p.cum[lo] || 1;
  const t = (clamped - p.cum[lo]) / sg;
  const a = p.ll[lo];
  const b = p.ll[hi];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function mkNet(lines) {
  const paths = lines
    .filter((l) => l.ll.length > 1)
    .map((l) => mkPath(l.ll, l.t))
    .filter((p) => p.len > 20);
  const ends = [];
  paths.forEach((p, i) => {
    ends.push({ i, e: 0, pt: p.ll[0] });
    ends.push({ i, e: 1, pt: p.ll[p.ll.length - 1] });
  });
  const nb = ends.map((a) =>
    ends.filter(
      (b) =>
        b.i !== a.i &&
        Math.abs(a.pt[0] - b.pt[0]) < 0.0006 &&
        Math.abs(a.pt[1] - b.pt[1]) < 0.0006 &&
        mpx(a.pt, b.pt) < 45
    )
  );
  const order = paths.map((_, i) => i).sort((a, b) => paths[b].len - paths[a].len);
  const pick = [];
  for (const minD of [2500, 1200, 0]) {
    for (const i of order) {
      if (pick.length >= 9) break;
      if (pick.includes(i)) continue;
      const m = at(paths[i], paths[i].len / 2);
      if (pick.every((j) => mpx(m, at(paths[j], paths[j].len / 2)) > minD)) {
        pick.push(i);
      }
    }
  }
  return { paths, nb, pick };
}

export async function loadNetworkData() {
  const res = await fetch('./data/dados.json');
  if (!res.ok) {
    throw new Error(`Falha ao carregar dados.json (${res.status})`);
  }
  const D = await res.json();

  const segs = D.seg.map((s) => ({
    t: s[0],
    ll: dec(s[1]),
    name: s[2],
    trecho: s[3],
    pav: s[4],
    sent: s[5],
    sep: s[6],
    ano: s[7],
    km: s[8],
    main: s[9],
    b: s[10] ? s[10].split('|') : [],
  }));

  const bairros = D.bairro.map((b) => {
    const rings = b[3].map(dec);
    let la = 0;
    let ln = 0;
    let n = 0;
    rings.forEach((r) =>
      r.forEach((p) => {
        la += p[0];
        ln += p[1];
        n++;
      })
    );
    const cv = b[4];
    const cf = b[5];
    const cr = b[6];
    const km = cv + cf + cr;
    const ha = b[2];
    return {
      nome: b[0],
      sr: b[1],
      ha,
      rings,
      cv,
      cf,
      cr,
      km,
      dens: ha ? km / (ha / 100) : 0,
      c: [la / n, ln / n],
    };
  });

  const BI = Object.fromEntries(bairros.map((b, i) => [b.nome, i]));
  const tot = { v: 0, f: 0, r: 0 };
  segs.forEach((s) => {
    tot[s.t] += s.km;
  });
  const total = tot.v + tot.f + tot.r;
  const mainKm = segs.filter((s) => s.main).reduce((a, s) => a + s.km, 0);

  const est = D.est.map((e) => ({
    nome: e[0],
    bairro: e[1],
    mini: e[2],
    vagas: e[3],
    ll: [e[4], e[5]],
    ano: e[6],
    uso: e[7],
  }));

  const estPorBairro = {};
  est.forEach((e) => {
    estPorBairro[e.bairro] = (estPorBairro[e.bairro] || 0) + 1;
  });

  const pairs = [];
  D.brk.forEach((r) => pairs.push({ a: r[0], b: r[1], ok: false }));
  D.conn.forEach((r) => pairs.push({ a: r[0], b: r[1], ok: true }));

  const maxD = Math.max(...bairros.map((b) => b.dens));

  const NET = {
    rede: mkNet(segs.map((s) => ({ ll: s.ll, t: s.t }))),
    lazer: mkNet(D.lazer.flatMap((r) => r.linhas.map((l) => ({ ll: dec(l), t: 'v' })))),
  };

  const ST = est.map((e) => e.ll);

  return {
    D,
    segs,
    bairros,
    BI,
    tot,
    total,
    mainKm,
    est,
    estPorBairro,
    pairs,
    maxD,
    NET,
    ST,
  };
}
