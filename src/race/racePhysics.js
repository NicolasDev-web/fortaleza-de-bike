import { CLUBS, RIDER_NAMES, SKINS } from '../config/clubs.js';
import { createCollisionManager } from './raceCollisions.js';
import { CORRIDOR_MAX_LANE, CORRIDOR_MIN_LANE, buildCourseObstacleSpec } from './raceObstacles.js';

export const ROAD_HALF_WIDTH = 5.4;
// Ciclovia bidirecional da Nova Beira-Mar posicionada no LADO MAR (-right), junto ao calçadão!
export const PROTECTED_LANE_MIN = -4.95;
export const PROTECTED_LANE_MAX = -2.05;

function smoothstep01(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * Calcula os canais procedurais de animação de impacto para a bicicleta e o ciclista
 * a partir do estado físico ativo (`impactState`) e de raspagem contínua (`scrapingSide`).
 */
export function evaluateImpactPose(impactState, scrapingSide = 0, elapsed = 0) {
  const hasImpact = impactState && impactState.active;
  if (!hasImpact && scrapingSide === 0) return null;

  const out = {
    pitch: 0,
    frameRoll: 0,
    frameYaw: 0,
    barShimmy: 0,
    pelvisShiftX: 0,
    pelvisShiftY: 0,
    pelvisShiftZ: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    torsoYaw: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    elbowBrace: 0,
    kneeOutL: 0,
    kneeOutR: 0,
  };

  if (hasImpact) {
    const age = impactState.age;
    const dur = Math.max(0.15, impactState.duration);
    const u = Math.min(1, age / dur);
    const k = impactState.intensity;

    if (impactState.curbHop) {
      const hop = Math.sin(u * Math.PI);
      out.pitch = -0.048 * Math.sin(u * Math.PI * 2);
      out.pelvisShiftY = 0.032 * hop;
      out.elbowBrace = 0.34 * hop;
      out.barShimmy = (impactState.normalLane >= 0 ? -1 : 1) * 0.09 * (1 - u) * Math.sin(age * 30);
    } else if (impactState.severity === 'graze') {
      const latSign = Math.abs(impactState.normalLane) > 0.12 ? Math.sign(impactState.normalLane) : 1;
      const decay = (1 - u) * (1 - u);
      const pulse = Math.sin(u * Math.PI);
      // Raspão: contra-esterço curto no guidão, leve inclinação de escape da bike e olhar rápido
      out.barShimmy = -latSign * (0.24 + 0.18 * k) * decay * Math.sin(age * 28);
      out.frameRoll = latSign * (0.11 + 0.11 * k) * pulse * (1 - u * 0.35);
      out.frameYaw = -latSign * 0.055 * decay * Math.cos(age * 18);
      out.torsoRoll = -latSign * 0.08 * pulse;
      out.headYaw = -latSign * 0.20 * Math.sin(Math.min(1, u * 1.45) * Math.PI);
      out.elbowBrace = (0.30 + 0.26 * k) * pulse;
    } else {
      const isHeavy = impactState.severity === 'heavy';
      const frontAmt = Math.max(0, -impactState.normalS);
      const asymSign = Math.abs(impactState.normalLane) > 0.12 ? Math.sign(impactState.normalLane) : 1;
      const latWeight = Math.abs(impactState.normalLane) * 0.72 + 0.28;

      const attack = Math.sin(Math.min(1, u / 0.20) * Math.PI * 0.5);
      const joltEnv = attack * Math.pow(1 - u, 1.55);
      const osc =
        Math.exp(-age * (isHeavy ? 5.0 : 6.6)) *
        Math.sin(age * (isHeavy ? 23.0 : 26.5));

      // Bicicleta: mergulho/empinada dianteira em torno da roda frontal + shimmy do guidão + sacudida lateral
      out.pitch = frontAmt * (isHeavy ? 0.135 : 0.075) * k * joltEnv;
      out.barShimmy = -asymSign * (isHeavy ? 0.46 : 0.28) * k * osc;
      out.frameRoll = asymSign * (0.16 + 0.21 * k) * latWeight * joltEnv + asymSign * 0.065 * osc;
      out.frameYaw = -asymSign * (0.08 + 0.11 * k) * osc;

      // Ciclista: elevação do selim, chicote inercial do tronco/cabeça, cotovelos flexionados e joelho de equilíbrio
      out.pelvisShiftX = frontAmt * (0.045 + 0.045 * k) * joltEnv;
      out.pelvisShiftY = (0.036 + 0.048 * k) * joltEnv;
      out.pelvisShiftZ = asymSign * 0.028 * k * joltEnv;

      const forwardWhip = -0.24 * Math.exp(-age * 11.5) * Math.sin(age * 16.5);
      out.torsoPitch = frontAmt * (forwardWhip + 0.25 * joltEnv) * k;
      out.torsoRoll = -asymSign * (0.14 + 0.16 * k) * joltEnv;
      out.torsoYaw = asymSign * (0.12 + 0.14 * k) * joltEnv;

      out.headPitch = -0.28 * frontAmt * Math.exp(-age * 9.0) * Math.sin(age * 18.0) * k;
      out.headYaw = -asymSign * 0.25 * k * joltEnv;
      out.headRoll = -asymSign * 0.16 * k * joltEnv;

      out.elbowBrace = Math.min(1.15, (0.52 + 0.58 * k) * joltEnv);
      out.kneeOutL = (asymSign < 0 ? 0.065 + 0.065 * k : 0.022 * k) * joltEnv;
      out.kneeOutR = (asymSign > 0 ? 0.065 + 0.065 * k : 0.022 * k) * joltEnv;
    }
  }

  // Micro-resposta tátil contínua durante deslizamento lateral persistente (sem re-disparar choques!)
  if (scrapingSide !== 0) {
    out.barShimmy += scrapingSide * 0.026 * Math.sin(elapsed * 42.0);
    out.frameRoll += -scrapingSide * 0.055;
    out.torsoRoll += scrapingSide * 0.04;
    out.elbowBrace = Math.max(out.elbowBrace, 0.26);
  }

  return out;
}

export function createRaceSimulation(circuit, playerClubId) {
  const playerClub = CLUBS.find((c) => c.id === playerClubId) || CLUBS[0];
  const collisionManager = createCollisionManager(circuit);
  const fallbackStaticObstacles = buildCourseObstacleSpec(circuit);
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
        prevS: rowS,
        lane: laneOffsets[cIdx],
        targetLane: laneOffsets[cIdx],
        v: 0,
        vLane: 0,
        steer: 0,
        lean: 0,
        yawOffset: 0,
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
        scrapingSide: 0,
        impactPose: null,
        impactState: {
          active: false,
          age: 0,
          duration: 0.4,
          severity: 'graze',
          isFrontal: false,
          curbHop: false,
          normalS: 0,
          normalLane: 0,
          intensity: 0,
          relSpeed: 0,
          controlStunDuration: 0,
        },
      });
      slot++;
    }
  }

  const player = racers.find((r) => r.isPlayer);
  let elapsed = 0;
  let lastGapAlertS = -200;
  let impactCount = 0;

  function triggerPlayerImpact(ev) {
    const st = player.impactState;
    if (st.active) {
      const remainingStrength = st.intensity * (1 - st.age / Math.max(0.15, st.duration));
      if (ev.intensity < remainingStrength - 0.04) {
        return;
      }
    }

    st.active = true;
    st.age = 0;
    st.severity = ev.severity;
    st.isFrontal = Boolean(ev.isFrontal);
    st.curbHop = Boolean(ev.curbHop);
    st.normalS = ev.normalS ?? -1;
    st.normalLane = ev.normalLane ?? 0;
    st.intensity = ev.intensity ?? 0.4;
    st.relSpeed = ev.relSpeed ?? 0;

    if (st.curbHop) {
      st.duration = 0.26;
      st.controlStunDuration = 0;
    } else if (ev.severity === 'graze') {
      st.duration = 0.34;
      st.controlStunDuration = 0;
    } else if (ev.severity === 'medium') {
      st.duration = 0.56;
      st.controlStunDuration = 0.20;
    } else {
      st.duration = 0.82;
      st.controlStunDuration = 0.32;
    }

    if (!st.curbHop) {
      impactCount++;
    }
  }

  function step(dt, input, phase, worldColliders = {}) {
    if (phase === 'countdown') {
      racers.forEach((r) => {
        r.lean *= 0.9;
        r.yawOffset *= 0.9;
        r.impactPose = null;
      });
      return { event: null, impactEvent: null };
    }

    if (phase !== 'racing') return { event: null, impactEvent: null };

    elapsed += dt;
    let alertEvent = null;
    let frameImpactEvent = null;

    const staticObstacles = worldColliders.staticObstacles ?? fallbackStaticObstacles;
    const trafficColliders = worldColliders.trafficColliders ?? [];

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

    // 2. Atualizar rivais de IA PRIMEIRO (para que [prevS..s] possa ser interpolado nos subpassos do jogador)
    racers.forEach((r) => {
      if (r.isPlayer) return;
      r.prevS = r.s;
      if (r.finished) {
        r.v = Math.max(0, r.v - 5 * dt);
        r.vLane = 0;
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
        if (dsAhead > 0.4 && dsAhead < 6.5 && Math.abs(other.lane - desiredLane) < 1.0) {
          desiredLane += desiredLane < -3.3 ? 1.45 : -1.35;
          break;
        }
      }

      // IA também desvia elegantemente de cones e cavaletes fixos à frente
      for (let i = 0; i < staticObstacles.length; i++) {
        const obs = staticObstacles[i];
        const dsObs = obs.s - r.s;
        if (dsObs > -0.5 && dsObs < 11.0 && Math.abs(obs.lane - desiredLane) < obs.halfLane + 0.55) {
          desiredLane += obs.lane < -3.4 ? 1.25 : -1.25;
          break;
        }
      }

      desiredLane = Math.max(CORRIDOR_MIN_LANE + 0.45, Math.min(CORRIDOR_MAX_LANE - 0.55, desiredLane));
      const dl = desiredLane - r.lane;
      const moveLane = Math.max(-2.7, Math.min(2.7, dl * 1.85));
      r.vLane = moveLane;
      r.lane += moveLane * dt;
      r.steer = moveLane / 2.7;
      // CORREÇÃO FÍSICA: +r.steer inclina o ciclista PARA DENTRO da curva (em torno de +X local)!
      const speedLeanScale = Math.min(1, r.v / 6.0);
      r.lean += (r.steer * 0.22 * speedLeanScale - r.lean) * Math.min(1, dt * 6);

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

    // 3. Atualizar jogador com retomada progressiva de controles + subpassos anti-tunneling (CCD)
    player.prevS = player.s;
    if (!player.finished) {
      const st = player.impactState;
      let pedalAuthority = 1.0;
      let steerAuthority = 1.0;
      if (st.active && st.controlStunDuration > 0 && st.age < st.controlStunDuration) {
        const kRecover = smoothstep01(st.age / st.controlStunDuration);
        pedalAuthority = 0.25 + 0.75 * kRecover;
        // Mantém sempre >= 65% de autoridade imediata de direção para o jogador conseguir sair do obstáculo!
        steerAuthority = 0.65 + 0.35 * kRecover;
      }

      const sample = circuit.sampleAtS(player.s);
      const onProtectedLane =
        sample.infra !== 'none' &&
        player.lane >= PROTECTED_LANE_MIN - 0.3 &&
        player.lane <= PROTECTED_LANE_MAX + 0.35;

      const wantSprint =
        !!input.turbo && player.stamina > 6 && !!input.up && pedalAuthority > 0.72;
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
        const accel = (wantSprint ? 11.0 : 5.8) * pedalAuthority;
        player.v += (vmax - player.v) * Math.min(1, dt * (player.v < vmax ? accel * 0.36 : 2.3));
      } else if (input.down) {
        player.v = Math.max(0, player.v - 13.5 * dt);
      } else {
        player.v = Math.max(0, player.v - (2.4 + 0.04 * player.v * player.v) * dt);
      }

      // Mudança lateral de faixa (esquerda = lado mar/ciclovia, direita = lado avenida/edifícios)
      const steerInput = ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * steerAuthority;
      player.steer += (steerInput - player.steer) * Math.min(1, dt * (steerInput ? 9.5 : 11.5));
      const lateralSpeed = 5.5 * (0.45 + 0.55 * Math.min(1, player.v / 9));
      const steerDemandLaneV = player.steer * lateralSpeed;

      // Subpassos adaptativos garantem deslocamento relativo <= ~0.22m por avaliação (zero atravessamento a 80 km/h!)
      const estMaxRelSpeed = player.v + 14.0 + Math.abs(player.vLane) + Math.abs(steerDemandLaneV);
      const subSteps = Math.min(10, Math.max(1, Math.ceil((estMaxRelSpeed * dt) / 0.22)));
      const subDt = dt / subSteps;

      let stepScraping = 0;
      const sBeforeMove = player.s;

      for (let stepIdx = 1; stepIdx <= subSteps; stepIdx++) {
        const prevSubS = player.s;
        const prevSubLane = player.lane;
        const alpha = stepIdx / subSteps;

        player.s += player.v * subDt;
        player.lane += (steerDemandLaneV + player.vLane) * subDt;
        player.vLane *= Math.exp(-7.4 * subDt);
        if (Math.abs(player.vLane) < 0.01) player.vLane = 0;

        const subRes = collisionManager.resolvePlayerSubstep({
          player,
          prevS: prevSubS,
          prevLane: prevSubLane,
          steerDemandLaneV,
          subDt,
          alpha,
          now: elapsed,
          staticObstacles,
          trafficColliders,
          rivals: racers,
        });

        if (subRes.scrapingSide !== 0) {
          stepScraping = subRes.scrapingSide;
        }
        if (subRes.impactEvent) {
          if (!frameImpactEvent || subRes.impactEvent.intensity > frameImpactEvent.intensity) {
            frameImpactEvent = subRes.impactEvent;
          }
        }
      }

      collisionManager.pruneStaleContacts(
        elapsed,
        player.s,
        player.lane,
        staticObstacles,
        trafficColliders,
        racers
      );

      player.scrapingSide = stepScraping;
      if (frameImpactEvent) {
        triggerPlayerImpact(frameImpactEvent);
        if (frameImpactEvent.message) {
          alertEvent = frameImpactEvent.message;
        }
      }

      // Avança relógio da animação de impacto e computa canais visuais sincronizados
      if (st.active) {
        st.age += dt;
        if (st.age >= st.duration) {
          st.active = false;
          st.age = 0;
        }
      }
      player.impactPose = evaluateImpactPose(st, player.scrapingSide, elapsed);

      // CORREÇÃO FÍSICA: +player.steer inclina a bicicleta PARA DENTRO da curva (+X roll -> +Z direita)!
      const leanSpeedScale = Math.min(1, (player.v + 1.2) / 7.0);
      const targetLean = player.steer * 0.25 * leanSpeedScale + player.vLane * 0.035;
      player.lean += (targetLean - player.lean) * Math.min(1, dt * 8.5);

      const targetYawOff = -player.steer * 0.16 - player.vLane * 0.042;
      player.yawOffset += (targetYawOff - player.yawOffset) * Math.min(1, dt * 11.0);

      const netDs = Math.max(0, player.s - sBeforeMove);
      player.distTotal += netDs;
      if (onProtectedLane) player.distProtected += netDs;

      player.wheel += netDs / 0.34;
      const cadenceFreeze =
        st.active && st.severity === 'heavy' && st.age < 0.24 ? 0.18 : 1.0;
      player.crank +=
        ((input.up ? 2.4 * pedalAuthority : 0.35) + player.v * 0.55) *
        dt *
        (wantSprint ? 1.25 : 1) *
        cadenceFreeze;

      if (!alertEvent && sample.infra === 'none' && player.s - lastGapAlertS > 180) {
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
      player.vLane *= Math.exp(-8 * dt);
      player.sprinting = false;
      player.lean *= 0.92;
      player.yawOffset *= 0.92;
      player.scrapingSide = 0;
      player.impactState.active = false;
      player.impactPose = null;
    }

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

    return {
      event: alertEvent,
      impactEvent: frameImpactEvent,
      standings: sorted,
    };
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
    collisionManager,
    get elapsed() {
      return elapsed;
    },
    get impactCount() {
      return impactCount;
    },
    step,
    getStandings,
    getClubPoints,
  };
}
