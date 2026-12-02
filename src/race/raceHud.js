import { CLUBS } from '../config/clubs.js';
import { esc } from '../data/networkData.js';

const INFRA_META = {
  v: { label: 'Ciclovia costeira protegida', token: '--ciclovia' },
  f: { label: 'Travessia / Ciclofaixa', token: '--ciclofaixa' },
  r: { label: 'Ciclorrota', token: '--ciclorrota' },
  none: { label: 'Trecho sem estrutura', token: '--gap' },
};

export function createRaceOverlayDom(circuit) {
  const ov = document.createElement('div');
  ov.className = 'ride';
  ov.id = 'ride';
  ov.hidden = true;
  ov.tabIndex = -1;
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Grande Prêmio Orla Beira-Mar — Corrida 3D em Fortaleza');

  const milestonesHtml = (circuit.milestones || [])
    .map((m) => `<span class="r-mstone">${esc(m.label.split(' · ')[0])}</span>`)
    .join('');

  const kmLabel = (circuit.length / 1000).toFixed(2).replace('.', ',');

  ov.innerHTML = `
    <canvas class="r-cv" aria-hidden="true"></canvas>

    <div class="r-top">
      <button type="button" class="r-btn" id="rTime">Luz: Pôr do Sol <kbd>L</kbd></button>
      <button type="button" class="r-btn" id="rCam">Câmera: perseguição <kbd>C</kbd></button>
      <button type="button" class="r-btn" id="rExit">Sair <kbd>Esc</kbd></button>
    </div>

    <div class="r-hud" id="rHud" hidden>
      <div class="r-rank-row">
        <img id="rClubCrest" class="r-crest" src="${CLUBS[0].crestUrl}" alt="">
        <div class="r-rank"><b id="rPos">1º</b><span>/ 9</span></div>
        <div class="r-spd"><b id="rSpd">0</b><span>km/h</span></div>
      </div>
      <div class="r-stamina-wrap">
        <div class="r-stamina-head">
          <span>Turbo / Estamina</span>
          <span id="rDraftBadge" class="r-draft" hidden>VÁCUO!</span>
        </div>
        <div class="r-stamina-bar"><i id="rStaminaFill"></i></div>
      </div>
      <div class="r-where">
        <span class="r-type" id="rType"><span class="dot" id="rDot"></span><span id="rTypeT">Ciclovia</span></span>
        <span class="r-bairro" id="rBairro">Praia de Iracema</span>
      </div>
      <div class="r-progress-row">
        <div class="r-prog-bar"><i id="rProgFill"></i></div>
        <span class="r-dist" id="rDist">0,00 / ${kmLabel} km</span>
      </div>
    </div>

    <canvas class="r-mini" id="rMini" hidden aria-hidden="true"></canvas>
    <div class="r-countdown" id="rCountdown" hidden>3</div>
    <div class="r-toast" id="rToast" role="status" aria-live="polite"></div>
    <div class="r-hint" id="rHint"></div>

    <div class="r-pad" id="rPad" hidden>
      <div class="r-steer">
        <button type="button" data-k="left" aria-label="Desviar à esquerda">◀</button>
        <button type="button" data-k="right" aria-label="Desviar à direita">▶</button>
      </div>
      <div class="r-go">
        <button type="button" data-k="turbo" class="r-turbo" aria-label="Turbo">Turbo</button>
        <button type="button" data-k="down" class="r-brake" aria-label="Frear">Freia</button>
        <button type="button" data-k="up" class="r-ped" aria-label="Pedalar">Pedala</button>
      </div>
    </div>

    <div class="r-lobby" id="rLobby">
      <div class="r-lobby-card">
        <span class="eyebrow">Vitrine Georreferenciada · Praia de Iracema ao Meireles</span>
        <h2>${esc(circuit.title)}</h2>
        <p class="small">Pedale pelo cartão-postal de Fortaleza na ciclovia costeira junto ao calçadão: saia de Iracema Guardiã e do Espigão da Rui Barbosa, atravesse o aterro do Meireles e a Nova Feirinha até o Jardim Japonês.</p>

        <div class="r-lobby-block">
          <span class="r-label">Escolha seu clube</span>
          <div class="r-club-grid" id="rClubPick">
            ${CLUBS.map(
              (c, idx) => `
              <button type="button" class="r-club-opt" data-club="${c.id}" aria-pressed="${idx === 0 ? 'true' : 'false'}">
                <img src="${c.crestUrl}" alt="Escudo ${esc(c.nome)}">
                <div>
                  <strong>${esc(c.nome)}</strong>
                  <span>${esc(c.apelido)}</span>
                </div>
              </button>`
            ).join('')}
          </div>
        </div>

        <div class="r-lobby-block">
          <span class="r-label">Luz e atmosfera de Fortaleza</span>
          <div class="r-time-grid" role="group" aria-label="Horário e iluminação da orla">
            <button type="button" class="r-time-opt" data-time="sunset" aria-pressed="true">
              <strong>Pôr do Sol · 16h50</strong>
              <span>Dourado no Espigão</span>
            </button>
            <button type="button" class="r-time-opt" data-time="day" aria-pressed="false">
              <strong>Terra da Luz · 10h30</strong>
              <span>Mar verde-esmeralda</span>
            </button>
            <button type="button" class="r-time-opt" data-time="twilight" aria-pressed="false">
              <strong>Entardecer · 18h05</strong>
              <span>Orla iluminada</span>
            </button>
          </div>
        </div>

        <div class="r-route-spotlight">
          <div class="r-circuit-top">
            <strong>${esc(circuit.subtitle)}</strong>
            <span class="r-pill">${kmLabel} km · ~1 min · ${circuit.infraPct}% ciclovia</span>
          </div>
          <p class="r-circuit-desc">${esc(circuit.desc)}</p>
          <div class="r-mstones">${milestonesHtml}</div>
        </div>

        <div class="r-lobby-actions">
          <button type="button" class="r-start-btn" id="rStartBtn">Largar na Beira-Mar</button>
          <span class="r-controls-note">W/↑ pedala · A/D ou ←/→ faixa · Shift/Espaço turbo · C câmera · L luz</span>
        </div>
      </div>
    </div>

    <div class="r-podium" id="rPodium" hidden>
      <div class="r-podium-card">
        <span class="eyebrow">Linha de chegada · ${esc(circuit.finishLabel || 'Jardim Japonês (Meireles)')}</span>
        <h2 id="rPodiumTitle">Você terminou em 1º lugar!</h2>
        <p class="small" id="rPodiumSub"></p>
        <div class="r-podium-cols">
          <div>
            <h3>Classificação da prova</h3>
            <ol class="r-standings" id="rStandings"></ol>
          </div>
          <div>
            <h3>Placar dos clubes</h3>
            <div class="r-club-scores" id="rClubScores"></div>
          </div>
        </div>
        <div class="r-podium-actions">
          <button type="button" class="r-start-btn" id="rRetryBtn">Correr novamente</button>
          <button type="button" class="r-btn" id="rBackMapBtn">Voltar ao mapa</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(ov);
  return ov;
}

export function createRaceHudController(ov, getCss) {
  const $ = (id) => ov.querySelector('#' + id);

  const hudEl = $('rHud');
  const miniEl = $('rMini');
  const padEl = $('rPad');
  const lobbyEl = $('rLobby');
  const podiumEl = $('rPodium');
  const countdownEl = $('rCountdown');
  const toastEl = $('rToast');
  const hintEl = $('rHint');

  let toastTimer = 0;
  function toast(msg, kind = 'warn') {
    toastEl.textContent = msg;
    toastEl.dataset.kind = kind;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2600);
  }

  function setPhase(phase, touchMode) {
    lobbyEl.hidden = phase !== 'lobby';
    podiumEl.hidden = phase !== 'podium';
    const live = phase === 'countdown' || phase === 'racing';
    hudEl.hidden = !live;
    miniEl.hidden = !live;
    padEl.hidden = !(live && touchMode);
    countdownEl.hidden = phase !== 'countdown';
  }

  function setCountdown(text) {
    countdownEl.textContent = text;
    countdownEl.classList.remove('pop');
    void countdownEl.offsetWidth;
    countdownEl.classList.add('pop');
  }

  function updateLiveHud(sim, circuit) {
    const p = sim.player;
    const sample = circuit.sampleAtS(p.s);
    const meta = INFRA_META[sample.infra] || INFRA_META.none;

    $('rClubCrest').src = p.club.crestUrl;
    $('rPos').textContent = `${p.rank}º`;
    $('rSpd').textContent = String(Math.round(p.v * 3.6));

    const stam = $('rStaminaFill');
    stam.style.width = `${Math.round(p.stamina)}%`;
    stam.classList.toggle('low', p.stamina < 22);
    $('rDraftBadge').hidden = !p.drafting;

    $('rTypeT').textContent = meta.label;
    $('rDot').style.background = `var(${meta.token})`;
    $('rType').style.color = `var(${meta.token})`;
    $('rBairro').textContent = `${sample.bairro} · ${sample.viaName}`;

    const pct = Math.min(100, (p.s / circuit.length) * 100);
    $('rProgFill').style.width = `${pct.toFixed(1)}%`;
    $('rDist').textContent = `${(p.s / 1000).toFixed(2).replace('.', ',')} / ${(circuit.length / 1000).toFixed(2).replace('.', ',')} km`;

    drawMinimap(miniEl, sim, circuit, getCss);
  }

  function showPodium(sim, circuit) {
    const standings = sim.getStandings();
    const clubs = sim.getClubPoints();
    const p = sim.player;
    const safePct = p.distTotal > 1 ? Math.round((100 * p.distProtected) / p.distTotal) : 100;

    $('rPodiumTitle').textContent = `Você terminou em ${p.rank}º lugar (${p.club.nome})!`;
    $('rPodiumSub').textContent = `${circuit.title} · Tempo: ${(p.finishTime ?? sim.elapsed).toFixed(1).replace('.', ',')} s · ${safePct}% pedalado na ciclovia costeira`;

    $('rStandings').innerHTML = standings
      .map(
        (r, i) => `
        <li class="${r.isPlayer ? 'me' : ''}">
          <span class="pos">${i + 1}º</span>
          <img src="${r.club.crestUrl}" alt="">
          <span class="name">${esc(r.name)}</span>
          <span class="time">${r.finished ? r.finishTime.toFixed(1).replace('.', ',') + ' s' : 'Na pista'}</span>
        </li>`
      )
      .join('');

    $('rClubScores').innerHTML = clubs
      .map(
        (c, i) => `
        <div class="r-cscore ${i === 0 ? 'lead' : ''}">
          <img src="${c.club.crestUrl}" alt="">
          <span>${esc(c.club.nome)}</span>
          <b>${c.points} pts</b>
        </div>`
      )
      .join('');
  }

  function showHint(text) {
    hintEl.textContent = text;
    hintEl.classList.add('on');
    setTimeout(() => hintEl.classList.remove('on'), 6500);
  }

  return {
    $,
    setPhase,
    setCountdown,
    updateLiveHud,
    showPodium,
    toast,
    showHint,
  };
}

function drawMinimap(canvas, sim, circuit, getCss) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssSize = canvas.clientWidth || 144;
  const target = Math.round(cssSize * dpr);
  if (canvas.width !== target || canvas.height !== target) {
    canvas.width = target;
    canvas.height = target;
  }

  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, W);

  ctx.fillStyle = getCss('--panel');
  ctx.fillRect(0, 0, W, W);

  const { minX, maxX, minZ, maxZ } = circuit.bounds;
  const span = Math.max(maxX - minX, maxZ - minZ, 200);
  const pad = W * 0.14;
  const scale = (W - pad * 2) / span;
  const ox = (W - (maxX - minX) * scale) / 2 - minX * scale;
  const oz = (W - (maxZ - minZ) * scale) / 2 - minZ * scale;

  const px = (x) => x * scale + ox;
  const pz = (z) => z * scale + oz;

  ctx.lineWidth = 4 * dpr;
  ctx.lineCap = 'round';
  for (let i = 0; i < circuit.samples.length - 1; i += 2) {
    const a = circuit.samples[i];
    const b = circuit.samples[Math.min(circuit.samples.length - 1, i + 2)];
    ctx.strokeStyle =
      a.infra === 'v'
        ? getCss('--ciclovia')
        : a.infra === 'f'
          ? getCss('--ciclofaixa')
          : a.infra === 'r'
            ? getCss('--ciclorrota')
            : getCss('--gap');
    ctx.beginPath();
    ctx.moveTo(px(a.pos.x), pz(a.pos.z));
    ctx.lineTo(px(b.pos.x), pz(b.pos.z));
    ctx.stroke();
  }

  sim.racers.forEach((r) => {
    const sm = circuit.sampleAtS(r.s);
    const rx = px(sm.pos.x);
    const rz = pz(sm.pos.z);
    ctx.beginPath();
    ctx.arc(rx, rz, (r.isPlayer ? 5.2 : 3.4) * dpr, 0, Math.PI * 2);
    ctx.fillStyle = r.isPlayer ? '#ffffff' : r.club.dot;
    ctx.fill();
    ctx.lineWidth = (r.isPlayer ? 2.4 : 1.3) * dpr;
    ctx.strokeStyle = r.isPlayer ? r.club.dot : '#ffffff';
    ctx.stroke();
  });
}
