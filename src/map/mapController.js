import L from 'leaflet';
import { TN, TC, dec, esc, fmt, fmt0 } from '../data/networkData.js';

export const VIEW = [
  [-3.895, -38.64],
  [-3.69, -38.4],
];

export const getCss = (name) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function hexToRgb(h) {
  let clean = h.trim();
  if (clean.startsWith('rgb')) {
    const m = clean.match(/\d+/g);
    return m ? m.slice(0, 3).map(Number) : [0, 0, 0];
  }
  clean = clean.replace('#', '');
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) || 0);
}

export function mixHex(a, b, t) {
  const pa = hexToRgb(a);
  const pb = hexToRgb(b);
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
}

export function createMapController(data, { isDark }) {
  const { D, segs, bairros, BI, est, estPorBairro, pairs, maxD, mainKm } = data;

  const map = L.map('map', {
    preferCanvas: true,
    zoomControl: true,
    attributionControl: true,
    zoomSnap: 0.25,
    minZoom: 10,
    maxZoom: 18,
  });

  map.attributionControl
    .setPrefix(false)
    .addAttribution('Dados: Prefeitura de Fortaleza (SCSP, AMC, IPLANFOR)');

  const renderer = L.canvas({ padding: 0.3, tolerance: 6 });
  map.fitBounds(VIEW);

  let curState = null;
  let routeSel = -1;
  const typeOn = { v: true, f: true, r: true };
  let segMode = 'tipo';

  const bairroLayer = L.layerGroup().addTo(map);
  const bPolys = bairros.map((b, i) => {
    const p = L.polygon(b.rings, {
      renderer,
      weight: 1,
      color: getCss('--landline'),
      fillColor: getCss('--land'),
      fillOpacity: 1,
      interactive: true,
    });
    p.on('click', () => {
      if (curState === 'bairros' || curState === 'fronteiras') showBairro(i);
    });
    p.bindTooltip(b.nome, { sticky: true, direction: 'top', opacity: 0.9 });
    p.addTo(bairroLayer);
    return p;
  });

  const segLayer = L.layerGroup().addTo(map);
  const segLines = segs.map((s) => {
    const l = L.polyline(s.ll, {
      renderer,
      weight: 2.6,
      color: getCss(TC[s.t]),
      opacity: 1,
      lineCap: 'round',
    });
    l.bindPopup(
      () =>
        `<b>${esc(s.name)}</b><br>${TN[s.t]} · ${fmt(s.km, 2)} km<br>${esc(s.trecho)}<br>` +
        `<span style="color:var(--muted)">Pavimento: ${esc(s.pav) || '—'} · Sentido: ${esc(s.sent) || '—'}<br>` +
        `Separação: ${esc(s.sep) || '—'} · Implantação: ${esc(s.ano) || '—'}<br>` +
        `Bairros: ${esc(s.b.join(', ')) || '—'}</span>`
    );
    l.addTo(segLayer);
    return l;
  });

  const deadLayer = L.layerGroup();
  D.dead.forEach((d) => {
    const bridge = d[3] === 1 && d[2] != null && d[2] < 150;
    const near = d[2] != null && d[2] < 150;
    const c = L.circleMarker([d[0], d[1]], {
      renderer,
      radius: bridge ? 6 : near ? 4.5 : 3.5,
      weight: bridge ? 2 : 1,
      color: getCss('--panel'),
      fillColor: getCss(bridge ? '--gap' : near ? '--ciclofaixa' : '--ilha'),
      fillOpacity: 1,
    });
    const s = segs[d[4]];
    c.bindPopup(
      `<b>Ponta solta</b><br>Fim de: ${esc(s.name)} (${TN[s.t]})<br>` +
        `${d[2] == null ? 'Nenhum outro trecho a menos de 600 m' : 'Trecho mais próximo a ' + fmt0(d[2]) + ' m'}` +
        `${bridge ? '<br><b style="color:var(--gap);font-size:.85rem">Ligaria duas partes separadas da rede</b>' : ''}`
    );
    c.addTo(deadLayer);
  });

  const frontLayer = L.layerGroup();
  pairs.forEach((p) => {
    const A = bairros[BI[p.a]];
    const B = bairros[BI[p.b]];
    if (!A || !B) return;
    L.polyline([A.c, B.c], {
      renderer,
      weight: p.ok ? 2 : 2.4,
      color: getCss(p.ok ? '--ok' : '--gap'),
      opacity: p.ok ? 0.55 : 0.95,
      dashArray: p.ok ? null : '5 5',
    })
      .bindTooltip(
        `${p.a} ↔ ${p.b}: ${p.ok ? 'rede atravessa a divisa' : 'sem trecho atravessando'}`,
        { sticky: true }
      )
      .addTo(frontLayer);
  });

  const nodeLayer = L.layerGroup();
  bairros.forEach((b) => {
    if (b.km > 0.3) {
      L.circleMarker(b.c, {
        renderer,
        radius: 2.5,
        weight: 0,
        fillColor: getCss('--ink'),
        fillOpacity: 0.7,
        interactive: false,
      }).addTo(nodeLayer);
    }
  });

  const lazerLayer = L.layerGroup();
  const lazerLines = D.lazer.map((r) => {
    const g = L.layerGroup();
    r.linhas.forEach((s) =>
      L.polyline(dec(s), {
        renderer,
        weight: 5,
        color: getCss('--lazer'),
        opacity: 0.9,
        lineCap: 'round',
      })
        .bindPopup(`<b>${esc(r.rota)}</b><br>Ciclofaixa de Lazer · ${fmt(r.km, 1)} km<br>Camada AMC ${r.ano}`)
        .addTo(g)
    );
    g.addTo(lazerLayer);
    return g;
  });

  const estLayer = L.layerGroup();
  const maxUso = Math.max(...est.map((e) => e.uso || 0));
  est.forEach((e) => {
    const r = e.uso ? 3 + 9 * Math.sqrt(e.uso / maxUso) : 3;
    L.circleMarker(e.ll, {
      renderer,
      radius: r,
      weight: 1,
      color: getCss('--panel'),
      fillColor: getCss(e.mini ? '--lazer' : '--estacao'),
      fillOpacity: 0.85,
    })
      .bindPopup(
        `<b>${esc(e.nome)}</b><br>${e.mini ? 'Mini Bicicletar' : 'Bicicletar'} · ${esc(e.bairro)}<br>` +
          `${e.vagas ?? '—'} vagas · desde ${esc(e.ano) || '—'}` +
          `${e.uso ? '<br>Uso mensal (2024): ' + fmt0(e.uso) : ''}`
      )
      .addTo(estLayer);
  });
  D.integ.forEach((g) =>
    L.circleMarker([g[2], g[3]], {
      renderer,
      radius: 7,
      weight: 2,
      color: getCss('--panel'),
      fillColor: getCss('--ciclorrota'),
      fillOpacity: 1,
    })
      .bindPopup(`<b>${esc(g[0])}</b><br>Bicicleta Integrada · ${g[1]} vagas`)
      .addTo(estLayer)
  );

  const proxLayer = L.layerGroup();
  D.prox.forEach((p) =>
    p[1].forEach((s) =>
      L.polyline(dec(s), {
        renderer,
        weight: 4,
        color: getCss('--ciclorrota'),
        dashArray: '2 7',
        lineCap: 'round',
      })
        .bindPopup(`<b>${esc(p[0])}</b><br>Próxima implantação (SCSP 2026)`)
        .addTo(proxLayer)
    )
  );

  // Camada suave de ruas reais (Esri, sem chave)
  let streetsLayer = null;
  let streetsStyle = null;
  const streetsPane = map.createPane('ruas');
  streetsPane.classList.add('ruas-pane');
  streetsPane.style.zIndex = 420;
  const streetsAtt =
    'Mapa: Esri, HERE, Garmin, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  const streetsUrl = (st) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${st}/MapServer/tile/{z}/{y}/{x}`;

  function applyStreets() {
    const want = 'World_Dark_Gray_Base';
    if (want === streetsStyle) return;
    streetsStyle = want;
    streetsPane.style.mixBlendMode = 'screen';
    streetsPane.style.opacity = '0.52';
    if (streetsLayer) map.removeLayer(streetsLayer);
    streetsLayer = L.tileLayer(streetsUrl(want), {
      pane: 'ruas',
      attribution: streetsAtt,
      maxNativeZoom: 16,
      maxZoom: 19,
    }).addTo(map);
  }

  const probe = new Image();
  probe.onload = () => applyStreets();
  probe.src =
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/12/2090/1609';

  function showBairro(i) {
    const b = bairros[i];
    const card = document.getElementById('bairroCard');
    if (!card) return;
    card.hidden = false;
    const viz = pairs.filter((p) => p.a === b.nome || p.b === b.nome);
    const ok = viz.filter((p) => p.ok).map((p) => (p.a === b.nome ? p.b : p.a));
    const no = viz.filter((p) => !p.ok).map((p) => (p.a === b.nome ? p.b : p.a));
    card.innerHTML =
      `<h3>${esc(b.nome)}</h3><span class="small">${esc(b.sr)} · ${fmt(b.ha / 100, 2)} km²</span>` +
      `<div class="kv"><span>Ciclovia</span><span>${fmt(b.cv, 1)} km</span>` +
      `<span>Ciclofaixa</span><span>${fmt(b.cf, 1)} km</span>` +
      `<span>Ciclorrota</span><span>${fmt(b.cr, 1)} km</span>` +
      `<span>Densidade</span><span>${fmt(b.dens, 1)} km/km²</span>` +
      `<span>Estações Bicicletar</span><span>${estPorBairro[b.nome] || 0}</span></div>` +
      `${ok.length ? `<span class="small"><b style="color:var(--ok)">Liga com:</b> ${esc(ok.join(', '))}</span>` : ''}` +
      `${no.length ? `<span class="small"><b style="color:var(--gap)">Interrompe com:</b> ${esc(no.join(', '))}</span>` : ''}`;
    if (curState === 'fronteiras') {
      card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function placeCard(state) {
    const card = document.getElementById('bairroCard');
    const host = document.querySelector(`.step[data-state="${state}"]`);
    if (card && host && card.parentElement !== host) {
      host.appendChild(card);
    }
  }

  function styleBairros(mode) {
    bPolys.forEach((p, i) => {
      const b = bairros[i];
      let fill = getCss('--land');
      if (mode === 'choro') {
        fill =
          b.km < 0.05
            ? getCss('--land')
            : mixHex(getCss('--land'), getCss('--ciclovia'), 0.15 + 0.85 * Math.sqrt(b.dens / maxD));
      }
      p.setStyle({ fillColor: fill, color: getCss('--landline') });
    });
  }

  function styleSegs(mode = segMode) {
    segMode = mode;
    segLines.forEach((l, i) => {
      const s = segs[i];
      let col = getCss(TC[s.t]);
      let op = typeOn[s.t] ? 1 : 0;
      let w = 2.6;
      if (segMode === 'ilhas') {
        col = s.main ? getCss('--ciclovia') : getCss('--ciclofaixa');
        op = 1;
        w = s.main ? 2.2 : 3.2;
      } else if (segMode === 'fundo') {
        col = getCss('--ink');
        op = 0.28;
        w = 1.6;
      } else if (segMode === 'fraco') {
        col = getCss('--ink');
        op = 0.5;
        w = 1.8;
      }
      l.setStyle({ color: col, opacity: op, weight: w });
    });
  }

  function selRoute(i) {
    routeSel = routeSel === i ? -1 : i;
    document
      .querySelectorAll('.rbtn')
      .forEach((b, j) => b.setAttribute('aria-pressed', String(j === routeSel)));
    lazerLines.forEach((g, j) =>
      g.eachLayer((l) => l.setStyle({ opacity: routeSel < 0 || j === routeSel ? 0.9 : 0.15 }))
    );
    if (routeSel >= 0) {
      const bs = L.featureGroup(lazerLines[routeSel].getLayers());
      map.flyToBounds(bs.getBounds(), { padding: [40, 40], duration: 0.8 });
    }
  }

  const LEG = {
    rede: () =>
      `<span class="t">Malha cicloviária 2026</span>${['v', 'f', 'r']
        .map((t) => `<span><span class="sw" style="background:var(${TC[t]})"></span>${TN[t]}</span>`)
        .join('')}`,
    tipos: () => LEG.rede(),
    ilhas: () =>
      `<span class="t">Conexão</span><span><span class="sw" style="background:var(--ciclovia)"></span>Rede principal (${fmt(mainKm, 0)} km)</span><span><span class="sw" style="background:var(--ciclofaixa)"></span>Partes separadas</span>`,
    pontas: () =>
      `<span class="t">Pontas soltas</span><span><span class="dot" style="background:var(--gap)"></span>Lacuna &lt;150 m que une partes</span><span><span class="dot" style="background:var(--ciclofaixa)"></span>Outro trecho a &lt;150 m</span><span><span class="dot" style="background:var(--ilha)"></span>Mais longe</span>`,
    bairros: () =>
      `<span class="t">km de estrutura por km²</span><div class="ramp"></div><span style="display:flex;justify-content:space-between"><span>0</span><span>${fmt(maxD, 1)}</span></span>`,
    fronteiras: () =>
      `<span class="t">Divisas entre bairros</span><span><span class="sw" style="background:var(--ok)"></span>Rede atravessa</span><span><span class="sw" style="background:var(--gap)"></span>Não atravessa</span>`,
    lazer: () =>
      `<span class="t">Domingo</span><span><span class="sw" style="background:var(--lazer)"></span>Ciclofaixa de Lazer (2024)</span><span><span class="sw" style="background:var(--ink);opacity:.5"></span>Malha permanente</span>`,
    bicicletar: () =>
      `<span class="t">Estações</span><span><span class="dot" style="background:var(--estacao)"></span>Bicicletar</span><span><span class="dot" style="background:var(--lazer)"></span>Mini</span><span><span class="dot" style="background:var(--ciclorrota)"></span>Integrada</span>`,
    futuro: () =>
      `<span class="t">Planejado</span><span><span class="sw" style="background:var(--ciclorrota)"></span>Próxima implantação</span><span><span class="sw" style="background:var(--ink);opacity:.5"></span>Malha existente</span>`,
  };

  function getSegModeForState(state) {
    return {
      rede: 'tipo',
      tipos: 'tipo',
      ilhas: 'ilhas',
      pontas: 'fraco',
      bairros: 'fundo',
      fronteiras: 'fundo',
      lazer: 'fraco',
      bicicletar: 'fundo',
      futuro: 'fraco',
    }[state] || 'tipo';
  }

  function setOverlayLayersForState(state) {
    [deadLayer, frontLayer, nodeLayer, lazerLayer, estLayer, proxLayer].forEach((l) =>
      map.removeLayer(l)
    );
    if (state === 'pontas') deadLayer.addTo(map);
    if (state === 'fronteiras') {
      frontLayer.addTo(map);
      nodeLayer.addTo(map);
    }
    if (state === 'lazer') lazerLayer.addTo(map);
    if (state === 'bicicletar') estLayer.addTo(map);
    if (state === 'futuro') proxLayer.addTo(map);
    if (state === 'bairros' || state === 'fronteiras') placeCard(state);
    curState = state;
  }

  function refreshTheme() {
    if (streetsStyle) applyStreets();
    deadLayer.eachLayer((c) => c.setStyle({ color: getCss('--panel') }));
    styleSegs(getSegModeForState(curState || 'rede'));
    styleBairros(curState === 'bairros' ? 'choro' : 'plain');
  }

  return {
    map,
    VIEW,
    bPolys,
    segLines,
    lazerLines,
    segs,
    bairros,
    maxD,
    typeOn,
    LEG,
    layers: {
      deadLayer,
      frontLayer,
      nodeLayer,
      lazerLayer,
      estLayer,
      proxLayer,
    },
    get curState() {
      return curState;
    },
    get routeSel() {
      return routeSel;
    },
    setCurState(s) {
      curState = s;
    },
    getSegModeForState,
    setOverlayLayersForState,
    styleSegs,
    styleBairros,
    selRoute,
    placeCard,
    refreshTheme,
    getCss,
    mixHex,
  };
}
