import { CLUBS, RIDER_NAMES, SKINS } from '../config/clubs.js';

export const ROAD_HALF_WIDTH = 5.4;
export const PROTECTED_LANE_MIN = 1.9;
export const PROTECTED_LANE_MAX = 4.5;

export function createRaceSimulation(circuit, playerClubId) {
  const playerClub = CLUBS.find((c) => c.id === playerClubId) || CLUBS[0];
  const racers = [];

  // 9 ciclistas: 3 por clube, formando o pelotão completo
  let slot = 0;
  for (let r = 0; r < 3; r++) {
    for (let cIdx = 0; cIdx < CLUBS.length; cIdx++) {
      const club = CLUBS[cIdx];
      const isPlayer = r === 0 && club.id === playerClub.id;
      const laneOffsets = [-2.6, 0.2, 3.0];
      const rowS = 36 - r * 5.2 - cIdx * 0.7;
      const baseTopSpeed = 12.6 + (r === 1 ? 0.5 : r === 2 ? -0.25 : 0.25) + (Math.random() - 0.5) * 0.45;
      racers.push({
        id: `${club.id}-${r}`,
        isPlayer,
        club,
        name: isPlayer ? `Você (${club.sigla})` : RIDER_NAMES[club.id][r],
        skinIdx: (slot * 2 + cIdx) % SKINS.length,
        s: rowS,
        lane: laneOffsets[cIdx],
        targetLane: laneOffsets[cIdx],
        v: 0,
        steer: 0,
        lean: 0,
        crank: slot * 1.3,
        wheel: 0,
        stamina: 100,
        sprinting: false,
        drafting: false,
        finished: false,
        finishTime: null,
        baseSpeed: baseTopSpeed,
        aiPhase: slot * 1.9,
        distProtected: 0,
        distTotal: 0,
        rank: slot + 1,
      });
      slot++;
    }
  }

  const player = racers.find((r) => r.isPlayer);
  let elapsed = 0;
  let lastGapAlertS = -200;

  function step(dt, input, phase) {
    if (phase === 'countdown') {
      // Pequena animação de preparação no grid
      racers.forEach((r) => {
        r.lean *= 0.9;
      });
      return { event: null };
    }

    if (phase !== 'racing') return { event: null };

    elapsed += dt;
    let alertEvent = null;

    // 1. Verificar vácuo (slipstream) para todos os ciclistas
    racers.forEach((r) => {
      if (r.finished) {
        r.drafting = false;
        return;
      }
      let hasDraft = false;
      for (const other of racers) {
        if (other === r || other.finished) continue;
        const ds = other.s - r.s;
        if (ds > 1.4 && ds < 9.5 && Math.abs(other.lane - r.lane) < 1.15) {
          hasDraft = true;
          break;
        }
      }
      r.drafting = hasDraft;
    });

    // 2. Atualizar jogador
    if (!player.finished) {
      const sample = circuit.sampleAtS(player.s);
      const onProtectedLane =
        sample.infra !== 'none' &&
        player.lane >= PROTECTED_LANE_MIN - 0.35 &&
        player.lane <= PROTECTED_LANE_MAX + 0.35;

      const wantSprint = !!input.turbo && player.stamina > 6 && input.up;
      player.sprinting = wantSprint;

      if (wantSprint) {
        const drain = player.drafting ? 18 : 26;
        player.stamina = Math.max(0, player.stamina - drain * dt);
      } else {
        const regen = input.up ? (player.drafting ? 17 : 11) : 20;
        player.stamina = Math.min(100, player.stamina + regen * dt);
      }

      // Velocidade alvo em m/s (~45–62 km/h em ritmo de prova arcade-sim)
      let vmax = 13.6; // ~49 km/h
      if (onProtectedLane && sample.infra === 'v') vmax = 14.8; // ciclovia livre
      else if (sample.infra === 'none') vmax = 12.1; // sem estrutura = mais resistência/tráfego

      if (player.drafting) vmax += 1.65;
      if (wantSprint) vmax += 4.2;

      if (input.up) {
        const accel = wantSprint ? 10.5 : 5.4;
        player.v += (vmax - player.v) * Math.min(1, dt * (player.v < vmax ? accel * 0.35 : 2.2));
      } else if (input.down) {
        player.v = Math.max(0, player.v - 13 * dt);
      } else {
        player.v = Math.max(0, player.v - (2.4 + 0.04 * player.v * player.v) * dt);
      }

      // Mudança lateral de faixa (esquerda = lane menor, direita = lane maior)
      const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      player.steer += (steerInput - player.steer) * Math.min(1, dt * (steerInput ? 9 : 11));
      const lateralSpeed = 5.4 * (0.45 + 0.55 * Math.min(1, player.v / 9));
      player.lane = Math.max(
        -ROAD_HALF_WIDTH + 0.75,
        Math.min(ROAD_HALF_WIDTH - 0.75, player.lane + player.steer * lateralSpeed * dt)
      );
      player.lean += (-player.steer * 0.24 - player.lean) * Math.min(1, dt * 8);

      const ds = player.v * dt;
      player.s += ds;
      player.distTotal += ds;
      if (sample.infra !== 'none') player.distProtected += ds;

      player.wheel += ds / 0.34;
      player.crank += ((input.up ? 2.4 : 0.4) + player.v * 0.55) * dt * (wantSprint ? 1.25 : 1);

      if (sample.infra === 'none' && player.s - lastGapAlertS > 180) {
        lastGapAlertS = player.s;
        alertEvent = 'Trecho sem estrutura cicloviária — atenção redobrada!';
      }

      if (player.s >= circuit.length) {
        player.s = circuit.length;
        player.finished = true;
        player.finishTime = elapsed;
      }
    } else {
      player.v = Math.max(0, player.v - 5.5 * dt);
      player.sprinting = false;
      player.lean *= 0.92;
    }

    // 3. Atualizar rivais de IA (pelotão competitivo e realista)
    racers.forEach((r) => {
      if (r.isPlayer) return;
      if (r.finished) {
        r.v = Math.max(0, r.v - 5 * dt);
        r.sprinting = false;
        r.lean *= 0.92;
        return;
      }

      const sample = circuit.sampleAtS(r.s);
      const wave = Math.sin(elapsed * 0.65 + r.aiPhase) * 0.65;
      // Rubber-banding sutil para manter pelotão vivo
      const gapToPlayer = player.s - r.s;
      const rubber = Math.max(-1.1, Math.min(1.8, gapToPlayer * 0.016));
      let targetV = r.baseSpeed + wave + rubber + (r.drafting ? 1.1 : 0);

      if (sample.infra === 'v' && r.lane > 1.5) targetV += 0.4;
      if (sample.infra === 'none') targetV -= 0.7;

      // Sprint no final da prova
      const remaining = circuit.length - r.s;
      r.sprinting = remaining < 320 && r.stamina > 12;
      if (r.sprinting) {
        targetV += 2.2;
        r.stamina = Math.max(0, r.stamina - 18 * dt);
      }

      r.v += (targetV - r.v) * Math.min(1, dt * 2.4);

      // Escolha de faixa inteligente (tenta usar ciclovia ou desviar de quem está na frente)
      let desiredLane = sample.infra !== 'none' ? 2.4 + Math.sin(r.aiPhase + elapsed * 0.25) * 1.4 : Math.sin(r.aiPhase + elapsed * 0.35) * 2.8;
      for (const other of racers) {
        if (other === r || other.finished) continue;
        const dsAhead = other.s - r.s;
        if (dsAhead > 0.5 && dsAhead < 6.5 && Math.abs(other.lane - desiredLane) < 1.1) {
          desiredLane += desiredLane > 0 ? -1.7 : 1.7;
          break;
        }
      }
      desiredLane = Math.max(-ROAD_HALF_WIDTH + 0.85, Math.min(ROAD_HALF_WIDTH - 0.85, desiredLane));
      const dl = desiredLane - r.lane;
      const moveLane = Math.max(-2.6, Math.min(2.6, dl * 1.8));
      r.lane += moveLane * dt;
      r.steer = moveLane / 2.6;
      r.lean += (-r.steer * 0.2 - r.lean) * Math.min(1, dt * 6);

      const ds = r.v * dt;
      r.s += ds;
      r.distTotal += ds;
      if (sample.infra !== 'none') r.distProtected += ds;

      r.wheel += ds / 0.34;
      r.crank += (1.2 + r.v * 0.52) * dt;

      if (r.s >= circuit.length) {
        r.s = circuit.length;
        r.finished = true;
        r.finishTime = elapsed;
      }
    });

    // 4. Classificação em tempo real
    const sorted = racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.s - a.s;
    });
    sorted.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    return { event: alertEvent, standings: sorted };
  }

  function getStandings() {
    return racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.s - a.s;
    });
  }

  function getClubPoints() {
    const pointsTable = [12, 9, 7, 5, 4, 3, 2, 1, 0];
    const totals = Object.fromEntries(CLUBS.map((c) => [c.id, 0]));
    getStandings().forEach((r, idx) => {
      totals[r.club.id] += pointsTable[idx] ?? 0;
    });
    return CLUBS.map((c) => ({ club: c, points: totals[c.id] })).sort((a, b) => b.points - a.points);
  }

  return {
    racers,
    player,
    get elapsed() {
      return elapsed;
    },
    step,
    getStandings,
    getClubPoints,
  };
}
