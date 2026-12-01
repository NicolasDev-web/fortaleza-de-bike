import { TN, TC, esc, fmt, fmt0 } from '../data/networkData.js';

export function hydrateStoryContent(data, mapController) {
  const { D, segs, bairros, tot, total, mainKm, est, estPorBairro, pairs } = data;
  const pct = (x) => fmt((100 * x) / total, 0) + '%';

  document.getElementById('bignums').innerHTML = [
    [fmt(total, 0) + ' km', 'de traçado cicloviário'],
    [pct(tot.v), 'é ciclovia com separação física'],
    [fmt0(est.length), 'estações do Bicicletar'],
    [fmt((100 * mainKm) / total, 0) + '%', 'da malha forma uma rede contínua'],
  ]
    .map(([b, s]) => `<div><b data-target="${esc(b)}">${b}</b><span>${s}</span></div>`)
    .join('');

  document.getElementById('tiposTxt').innerHTML =
    `São <b>${fmt(tot.f, 0)} km de ciclofaixa</b> (${pct(tot.f)}), ` +
    `<b>${fmt(tot.v, 0)} km de ciclovia</b> (${pct(tot.v)}) e ` +
    `<b>${fmt(tot.r, 0)} km de ciclorrota</b> (${pct(tot.r)}). Use os botões para ligar e desligar cada tipo no mapa.`;

  const tg = document.getElementById('typeToggles');
  tg.innerHTML = '';
  ['v', 'f', 'r'].forEach((t) => {
    const b = document.createElement('button');
    b.className = 'chipbtn';
    b.id = 'tg-' + t;
    b.setAttribute('aria-pressed', 'true');
    b.innerHTML =
      `<span class="sw" style="background:var(${TC[t]})"></span>${TN[t]} ` +
      `<span style="font-family:var(--f-mono);color:var(--muted)">${fmt(tot[t], 0)} km</span>`;
    b.onclick = () => {
      mapController.typeOn[t] = !mapController.typeOn[t];
      b.setAttribute('aria-pressed', String(mapController.typeOn[t]));
      mapController.styleSegs();
    };
    tg.appendChild(b);
  });

  document.getElementById('typeBar').innerHTML = ['v', 'f', 'r']
    .map((t) => `<i data-w="${(100 * tot[t]) / total}" style="width:${(100 * tot[t]) / total}%;background:var(${TC[t]})"></i>`)
    .join('');

  const nIlhas = D.comps - 1;
  document.getElementById('ilhasTxt').innerHTML =
    `Em verde escuro está a maior rede contínua: <b>${fmt(mainKm, 0)} km</b>, ou ${fmt((100 * mainKm) / total, 0)}% de tudo. ` +
    `O restante está espalhado em <b>${nIlhas} pedaços</b> que não encostam nela. Ficam fora da rede principal, por exemplo, a ciclovia da Av. Washington Soares, a da Av. Maestro Lisboa e as do Passaré e do Jangurussu.`;

  const near = D.dead.filter((d) => d[2] != null && d[2] < 150);
  const bridges = near.filter((d) => d[3] === 1);
  document.getElementById('pontasTxt').innerHTML =
    `Encontrei <b>${D.dead.length} pontas soltas</b>, lugares onde um trecho termina sem encostar em outro. ` +
    `<b>${near.length}</b> delas ficam a menos de 150 m de outro trecho. Em <b>${bridges.length}</b> desses casos, fechar a lacuna juntaria duas partes da rede que hoje estão separadas. São os pontos vermelhos, e os mais curtos estão na tabela.`;

  const gapRows = bridges
    .slice()
    .sort((a, b) => a[2] - b[2])
    .slice(0, 8);
  document.getElementById('gapTable').innerHTML =
    '<tr><th>Fim do trecho</th><th>Bairro</th><th style="text-align:right">Lacuna</th></tr>' +
    gapRows
      .map((d) => {
        const s = segs[d[4]];
        return `<tr data-ll="${d[0]},${d[1]}" style="cursor:pointer"><td>${esc(s.name)}</td><td>${esc(s.b[0] || '')}</td><td class="n">${fmt0(d[2])} m</td></tr>`;
      })
      .join('');
  document.querySelectorAll('#gapTable tr[data-ll]').forEach((tr) => {
    tr.onclick = () => {
      const [a, b] = tr.dataset.ll.split(',').map(Number);
      mapController.map.flyTo([a, b], 16, { duration: 0.7 });
    };
  });

  const semNada = bairros.filter((b) => b.km < 0.05).map((b) => b.nome);
  const pouco = bairros.filter((b) => b.km < 0.5);
  const topD = bairros
    .slice()
    .sort((a, b) => b.dens - a.dens)
    .slice(0, 3)
    .map((b) => b.nome);
  const topK = bairros
    .slice()
    .sort((a, b) => b.km - a.km)
    .slice(0, 3)
    .map((b) => `${b.nome} (${fmt(b.km, 1)} km)`);
  document.getElementById('bairrosTxt').innerHTML =
    `A cor mostra quilômetros de estrutura por km² de bairro. Em extensão absoluta lideram ${topK.join(', ')}. ` +
    `Em densidade, ${topD.join(', ')}. No outro extremo, <b>${pouco.length} bairros têm menos de 500 m</b>, e ${semNada.length} não têm nenhum trecho: ${semNada.join(', ')}. Clique num bairro para ver o detalhe.`;

  const okN = pairs.filter((p) => p.ok).length;
  const brN = pairs.filter((p) => !p.ok).length;
  document.getElementById('frontTxt').innerHTML =
    `Entre bairros vizinhos que têm estrutura dos dois lados, <b>${okN}</b> divisas são atravessadas por algum trecho e <b>${brN}</b> não são. ` +
    `Nesses ${brN} casos a pessoa chega na divisa e precisa seguir pela rua comum. Abaixo, as interrupções entre bairros com mais estrutura dos dois lados.`;

  document.getElementById('brkTable').innerHTML =
    '<tr><th>Bairros vizinhos</th><th style="text-align:right">km de cada lado</th></tr>' +
    D.brk
      .slice(0, 8)
      .map((r) => `<tr><td>${esc(r[0])} ↔ ${esc(r[1])}</td><td class="n">${fmt(r[2], 1)} · ${fmt(r[3], 1)}</td></tr>`)
      .join('');

  const nMini = est.filter((e) => e.mini).length;
  const vagas = est.reduce((a, e) => a + (e.vagas || 0), 0);
  const bb = Object.entries(estPorBairro).sort((a, b) => b[1] - a[1]);
  const top3 = est
    .filter((e) => e.uso)
    .sort((a, b) => b.uso - a.uso)
    .slice(0, 3)
    .map((e) => `${e.nome} (${fmt0(e.uso)})`);
  document.getElementById('bikeTxt').innerHTML =
    `São <b>${est.length} estações</b> (${nMini} delas Mini Bicicletar), com ${fmt0(vagas)} vagas, espalhadas por ${bb.length} dos 121 bairros. ` +
    `Centro (${estPorBairro.Centro || 0}), Aldeota (${estPorBairro.Aldeota || 0}) e Messejana (${estPorBairro.Messejana || 0}) concentram mais estações. ` +
    `As mais usadas em 2024 foram ${top3.join(', ')}. Há também ${D.integ.length} estações de Bicicleta Integrada junto aos terminais.`;

  document.getElementById('proxTxt').innerHTML =
    `A camada de próximas implantações tem <b>${D.prox.length} trechos</b>, em azul pontilhado. ` +
    `Ela não informa extensão nem prazo. Vale comparar esses trechos com as lacunas vermelhas da seção de interrupções para ver quais delas o plano já cobre.`;

  const rt = document.getElementById('routes');
  rt.innerHTML = '';
  D.lazer.forEach((r, i) => {
    const b = document.createElement('button');
    b.className = 'rbtn';
    b.id = 'rota-' + i;
    b.setAttribute('aria-pressed', 'false');
    const c = r.cov;
    const k = r.km;
    const seg = [
      ['Ciclovia', '--ciclovia'],
      ['Ciclofaixa', '--ciclofaixa'],
      ['Ciclorrota', '--ciclorrota'],
      ['Sem estrutura permanente', '--ilha'],
    ];
    b.innerHTML =
      `<div class="row"><h3>${esc(r.rota)}</h3><span class="km">${fmt(k, 1)} km</span></div>` +
      `<div class="bar">${seg.map(([n, v]) => `<i style="width:${(100 * (c[n] || 0)) / k}%;background:var(${v})" title="${n}"></i>`).join('')}</div>` +
      `<span class="small">${fmt((100 * ((c.Ciclovia || 0) + (c.Ciclofaixa || 0) + (c.Ciclorrota || 0))) / k, 0)}% sobre estrutura permanente · ${r.estacoes} estações a até 300 m · ${r.apoios} ${r.apoios > 1 ? 'pontos' : 'ponto'} de apoio</span>` +
      `<span class="small">Bairros: ${esc(r.bairros.join(', '))}</span>`;
    b.onclick = () => mapController.selRoute(i);
    rt.appendChild(b);
  });

  const M = D.meta;
  document.getElementById('fontes').innerHTML = [
    `Malha cicloviária (ciclovias, ciclofaixas, ciclorrotas e próximas implantações): ${esc(M.malha)}.`,
    `Ciclofaixa de Lazer: ${esc(M.lazer)}.`,
    `Estações: ${esc(M.bicicletar)}. Bicicleta Integrada: camada de 2022.`,
    `Bairros: ${esc(M.bairros)}.`,
    `Tudo baixado de <a href="https://mapas.fortaleza.ce.gov.br/" target="_blank" rel="noopener">Fortaleza em Mapas</a> em 27/11/2026.`,
  ]
    .map((x) => `<li>${x}</li>`)
    .join('');
}
