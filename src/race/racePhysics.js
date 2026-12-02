import { CLUBS, RIDER_NAMES, SKINS } from '../config/clubs.js';

export const ROAD_HALF_WIDTH = 5.4;
// Ciclovia bidirecional da Nova Beira-Mar posicionada no LADO MAR (-right), junto ao calçadão!
export const PROTECTED_LANE_MIN = -4.95;
export const PROTECTED_LANE_MAX = -2.05;

export function createRaceSimulation(circuit, playerClubId) {
  const playerClub = CLUBS.find((c) => c.id === playerClubId) || CLUBS[0];
  const racers = [];

  // 9 ciclistas: 3 por clube, alinhados junto à ciclovia costeira e bordo da avenida
  let slot = 0;
  for (let r = 0; r < 3; r++) {
    for (let cIdx = 0; cIdx < CLUBS.length; cIdx++) {
      const club = CLUBS[cIdx];
      const isPlayer = r === 0 && club.id === playerClub.id;
      const laneOffsets = [-4.15, -2.85, -1.05];
      const rowS = 35 - r * 5.0 - cIdx * 0.65;
      const baseTopSpeed = 13.8 + (r === 1 ? 0.5 : r === 2 ? -0.25 : 0.25) + (Math.random() - 0.5) * 0.45;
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
        player.lane >= PROTECTED_LANE_MIN - 0.3 &&
        player.lane <= PROTECTED_LANE_MAX + 0.35;

      const wantSprint = !!input.turbo && player.stamina > 6 && input.up;
      player.sprinting = wantSprint;

      if (wantSprint) {
        const drain = player.drafting ? 18 : 25;
        player.stamina = Math.max(0, player.stamina - drain * dt);
      } else {
        const regen = input.up ? (player.drafting ? 18 : 12) : 22;
        player.stamina = Math.min(100, player.stamina + regen * dt);
      }

      // Velocidade calibrada para vitrine dinâmica de ~1,83 km em ~70–80s
      let vmax = 14.5; // ~52 km/h na faixa de veículos
      if (onProtectedLane && sample.infra === 'v') vmax = 15.8; // ~57 km/h na ciclovia costeira livre
      else if (onProtectedLane && sample.infra === 'f') vmax = 15.2;
      else if (sample.infra === 'none') vmax = 13.0;

      if (player.drafting) vmax += 1.75;
      if (wantSprint) vmax += 4.35;

      if (input.up) {
        const accel = wantSprint ? 11.0 : 5.8;
        player.v += (vmax - player.v) * Math.min(1, dt * (player.v < vmax ? accel * 0.36 : 2.3));
      } else if (input.down) {
        player.v = Math.max(0, player.v - 13.5 * dt);
      } else {
        player.v = Math.max(0, player.v - (2.4 + 0.04 * player.v * player.v) * dt);
      }

      // Mudança lateral de faixa (esquerda = lado mar/ciclovia, direita = lado avenida/edifícios)
      const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      player.steer += (steerInput - player.steer) * Math.min(1, dt * (steerInput ? 9.5 : 11.5));
      const lateralSpeed = 5.5 * (0.45 + 0.55 * Math.min(1, player.v / 9));
      player.lane = Math.max(
        -ROAD_HALF_WIDTH + 0.55,
        Math.min(ROAD_HALF_WIDTH - 0.75, player.lane + player.steer * lateralSpeed * dt)
      );
      player.lean += (-player.steer * 0.24 - player.lean) * Math.min(1, dt * 8);

      const ds = player.v * dt;
      player.s += ds;
      player.distTotal += ds;
      if (onProtectedLane) player.distProtected += ds;

      player.wheel += ds / 0.34;
      player.crank += ((input.up ? 2.4 : 0.4) + player.v * 0.55) * dt * (wantSprint ? 1.25 : 1);

      if (sample.infra === 'none' && player.s - lastGapAlertS > 180) {
        lastGapAlertS = player.s;
        alertEvent = 'Trecho compartilhado — atenção redobrada!';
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

    // 3. Atualizar rivais de IA (priorizam a ciclovia costeira no lado mar)
    racers.forEach((r) => {
      if (r.isPlayer) return;
      if (r.finished) {
        r.v = Math.max(0, r.v - 5 * dt);
        r.sprinting = false;
        r.lean *= 0.92;
        return;
      }

      const sample = circuit.sampleAtS(r.s);
      const wave = Math.sin(elapsed * 0.68 + r.aiPhase) * 0.65;
      const gapToPlayer = player.s - r.s;
      const rubber = Math.max(-1.15, Math.min(1.85, gapToPlayer * 0.018));
      let targetV = r.baseSpeed + wave + rubber + (r.drafting ? 1.15 : 0);

      const aiProtected = r.lane <= PROTECTED_LANE_MAX + 0.35;
      if (sample.infra === 'v' && aiProtected) targetV += 0.5;
      if (sample.infra === 'none') targetV -= 0.6;

      // Sprint na reta final (após a Nova Feirinha rumo ao Jardim Japonês)
      const remaining = circuit.length - r.s;
      r.sprinting = remaining < 235 && r.stamina > 12;
      if (r.sprinting) {
        targetV += 2.3;
        r.stamina = Math.max(0, r.stamina - 18 * dt);
      }

      r.v += (targetV - r.v) * Math.min(1, dt * 2.5);

      let desiredLane =
        sample.infra !== 'none'
          ? -3.5 + Math.sin(r.aiPhase + elapsed * 0.28) * 1.15
          : -1.8 + Math.sin(r.aiPhase + elapsed * 0.35) * 2.1;

      for (const other of racers) {
        if (other === r || other.finished) continue;
        const dsAhead = other.s - r.s;
        if (dsAhead > 0.5 && dsAhead < 6.5 && Math.abs(other.lane - desiredLane) < 1.05) {
          desiredLane += desiredLane < -3.3 ? 1.55 : -1.45;
          break;
        }
      }
      desiredLane = Math.max(-ROAD_HALF_WIDTH + 0.65, Math.min(ROAD_HALF_WIDTH - 0.85, desiredLane));
      const dl = desiredLane - r.lane;
      const moveLane = Math.max(-2.7, Math.min(2.7, dl * 1.85));
      r.lane += moveLane * dt;
      r.steer = moveLane / 2.7;
      r.lean += (-r.steer * 0.2 - r.lean) * Math.min(1, dt * 6);

      const ds = r.v * dt;
      r.s += ds;
      r.distTotal += ds;
      if (r.lane <= PROTECTED_LANE_MAX + 0.35 && sample.infra !== 'none') {
        r.distProtected += ds;
      }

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
