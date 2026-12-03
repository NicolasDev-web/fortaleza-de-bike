import {
  CORRIDOR_MAX_LANE,
  CORRIDOR_MIN_LANE,
  SEPARATOR_HALF_WIDTH,
  SEPARATOR_LANE,
  hasBikeLaneSeparatorAt,
} from './raceObstacles.js';

// Dimensões físicas reais do conjunto bicicleta + ciclista alinhadas a `cyclistModel.js`:
// Roda traseira (-0.50 - 0.34 = -0.84m) até roda dianteira (+0.52 + 0.34 = +0.86m) -> 1.70m (halfS = 0.85m)
// Guidão/ombros/cotovelos (~0.52m) -> halfLane = 0.26m
export const RIDER_COLLIDER = {
  halfS: 0.85,
  halfLane: 0.26,
  radius: 0.26,
};

const CONTACT_SKIN = 0.015;
const HYSTERESIS_DIST = 0.09;
const HYSTERESIS_TIME = 0.16;
const EVENT_COOLDOWN = 0.52;

/**
 * Avalia interseção suave entre a cápsula do ciclista `(s, lane)` e um obstáculo retangular
 * com cantos arredondados `(obsS, obsLane, halfS, halfLane, cornerRadius)`.
 *
 * Retorna `null` se não houver contato (ou dentro da margem `extraMargin`), ou `{ penetration, nS, nLane, ds, dl }`,
 * onde `(nS, nLane)` aponta DO obstáculo PARA o ciclista.
 */
export function testRiderVsRoundedBox(
  riderS,
  riderLane,
  prevRiderS,
  prevRiderLane,
  obsS,
  obsLane,
  prevObsS,
  obsHalfS,
  obsHalfLane,
  obsCornerRadius = 0.2,
  extraMargin = 0
) {
  const rP = RIDER_COLLIDER.radius;
  const segHalfP = Math.max(0, RIDER_COLLIDER.halfS - rP);

  const rO = Math.min(obsHalfS, obsHalfLane, Math.max(0.05, obsCornerRadius));
  const coreS = segHalfP + Math.max(0, obsHalfS - rO);
  const coreL = Math.max(0, obsHalfLane - rO);
  const R = rP + rO + extraMargin;

  const ds = riderS - obsS;
  const dl = riderLane - obsLane;

  // Rejeição rápida por AABB expandida
  if (Math.abs(ds) >= coreS + R || Math.abs(dl) >= coreL + R) {
    return null;
  }

  const clampedS = Math.max(-coreS, Math.min(coreS, ds));
  const clampedL = Math.max(-coreL, Math.min(coreL, dl));
  const diffS = ds - clampedS;
  const diffL = dl - clampedL;
  const distSq = diffS * diffS + diffL * diffL;

  if (distSq >= R * R) return null;

  if (distSq > 1e-7) {
    const dist = Math.sqrt(distSq);
    return {
      penetration: R - dist,
      nS: diffS / dist,
      nLane: diffL / dist,
      ds,
      dl,
    };
  }

  // Sobreposição profunda no núcleo interno: usa o vetor de aproximação do subpasso anterior
  // para impedir que o ciclista seja empurrado para o lado errado (zero tunneling!)
  const approachS = prevRiderS - prevObsS;
  const approachL = prevRiderLane - obsLane;
  const penS = coreS + R - Math.abs(ds);
  const penL = coreL + R - Math.abs(dl);

  if (penS <= penL) {
    const signS = Math.abs(approachS) > 1e-4 ? Math.sign(approachS) : ds >= 0 ? 1 : -1;
    return {
      penetration: penS,
      nS: signS,
      nLane: 0,
      ds,
      dl,
    };
  }
  const signL = Math.abs(approachL) > 1e-4 ? Math.sign(approachL) : dl >= 0 ? 1 : -1;
  return {
    penetration: penL,
    nS: 0,
    nLane: signL,
    ds,
    dl,
  };
}

/**
 * Escolhe o sentido lateral mais livre (-1 = esquerda/mar, +1 = direita/avenida) para desviar
 * de um bloqueio frontal sem jogar o ciclista contra as paredes externas do corredor.
 */
function chooseEscapeLaneSign(riderLane, obsLane, obsHalfLane) {
  const roomLeft = obsLane - obsHalfLane - (CORRIDOR_MIN_LANE + RIDER_COLLIDER.halfLane);
  const roomRight = CORRIDOR_MAX_LANE - RIDER_COLLIDER.halfLane - (obsLane + obsHalfLane);
  const dl = riderLane - obsLane;

  if (Math.abs(dl) > 0.08) {
    const preferred = dl >= 0 ? 1 : -1;
    if (preferred < 0 && roomLeft > 0.45) return -1;
    if (preferred > 0 && roomRight > 0.45) return 1;
  }
  return roomLeft >= roomRight ? -1 : 1;
}

function classifySeverity(closingSpeed, relVs, isFrontal, obsType, playerV) {
  if (obsType === 'cone') {
    return isFrontal && Math.abs(relVs) >= 11.0 ? 'medium' : 'graze';
  }
  if (!isFrontal) {
    if (obsType === 'vehicle' && relVs > 16.0) {
      // Raspão/pancada lateral contra veículo no contrafluxo
      return closingSpeed >= 3.4 ? 'heavy' : 'medium';
    }
    if (obsType === 'cyclist' || obsType === 'wall') {
      if (closingSpeed < 3.85 || (playerV < 8.2 && closingSpeed < 4.6)) {
        return 'graze';
      }
      return 'medium';
    }
    // Veículo no mesmo sentido ou barreira estática
    if (closingSpeed < 3.4 || (playerV < 7.5 && closingSpeed < 4.2)) {
      return 'graze';
    }
    return closingSpeed >= 6.2 ? 'heavy' : 'medium';
  }

  // Impacto frontal
  const frontSpeed = Math.max(closingSpeed, Math.abs(relVs));
  if (frontSpeed < 2.4) return 'graze';
  if (frontSpeed >= 7.4) return 'heavy';
  return 'medium';
}

function buildImpactMessage(severity, isFrontal, obsType, label) {
  if (obsType === 'wall') {
    return severity === 'graze'
      ? 'Raspão na borda da pista — alinhe o guidão!'
      : 'Impacto na grade lateral! Retome o centro da faixa.';
  }
  if (obsType === 'vehicle') {
    if (severity === 'heavy') {
      return 'Colisão forte com veículo! Mantenha-se na ciclovia junto ao mar!';
    }
    return isFrontal
      ? 'Toque no tráfego à frente — desvie e recupere o embalo!'
      : 'Raspão lateral em veículo! Volte à esquerda para a ciclovia.';
  }
  if (obsType === 'cyclist') {
    return severity === 'graze'
      ? 'Toque de guidão no pelotão!'
      : 'Contato com ciclista rival — segure firme e desvie!';
  }
  if (obsType === 'cone') {
    return 'Raspão no balizador de sinalização!';
  }
  if (obsType === 'curb') {
    return null;
  }
  return severity === 'heavy'
    ? `Impacto forte em ${label || 'obstáculo'}! Retome a pedalada!`
    : `Contato em ${label || 'sinalização'} — corrija a trajetória!`;
}

/**
 * Cria o gerenciador stateful de colisões e contatos persistentes da partida.
 */
export function createCollisionManager(circuit) {
  // activeContacts: id -> { firstTime, lastSeenTime, lastEmitTime }
  const activeContacts = new Map();
  let lastCurbHopTime = -10;

  function pruneStaleContacts(now, riderS, riderLane, staticObstacles, trafficColliders, rivals) {
    for (const [id, st] of activeContacts.entries()) {
      if (now - st.lastSeenTime <= HYSTERESIS_TIME) continue;

      let stillNear = false;
      if (id === 'wall_left') {
        stillNear = riderLane - RIDER_COLLIDER.halfLane <= CORRIDOR_MIN_LANE + HYSTERESIS_DIST;
      } else if (id === 'wall_right') {
        stillNear = riderLane + RIDER_COLLIDER.halfLane >= CORRIDOR_MAX_LANE - HYSTERESIS_DIST;
      } else {
        const all = [
          ...(staticObstacles || []),
          ...(trafficColliders || []),
          ...(rivals || []),
        ];
        const match = all.find((o) => o.id === id);
        if (match) {
          const hit = testRiderVsRoundedBox(
            riderS,
            riderLane,
            riderS,
            riderLane,
            match.s,
            match.lane,
            match.s,
            match.halfS ?? RIDER_COLLIDER.halfS,
            match.halfLane ?? RIDER_COLLIDER.halfLane,
            match.cornerRadius ?? RIDER_COLLIDER.radius,
            HYSTERESIS_DIST
          );
          stillNear = Boolean(hit);
        }
      }

      if (stillNear) {
        st.lastSeenTime = now;
      } else {
        activeContacts.delete(id);
      }
    }
  }

  function registerOrUpdateContact(id, now, impactMetric, minEmitMetric = 0.55) {
    const existing = activeContacts.get(id);
    if (existing) {
      existing.lastSeenTime = now;
      return { isFreshImpact: false, state: existing };
    }
    const created = {
      firstTime: now,
      lastSeenTime: now,
      lastEmitTime: impactMetric >= minEmitMetric ? now : -10,
    };
    activeContacts.set(id, created);
    const shouldEmit = impactMetric >= minEmitMetric;
    return { isFreshImpact: shouldEmit, state: created };
  }

  /**
   * Resolve um subpasso de colisão do jogador contra bordas, separador, obstáculos fixos,
   * veículos interpolados no subpasso e ciclistas rivais.
   */
  function resolvePlayerSubstep({
    player,
    prevS,
    prevLane,
    steerDemandLaneV,
    subDt,
    alpha,
    now,
    staticObstacles,
    trafficColliders,
    rivals,
  }) {
    let strongestEvent = null;
    let scrapingSide = 0;

    const recordEvent = (ev) => {
      if (!ev) return;
      if (!strongestEvent || ev.intensity > strongestEvent.intensity) {
        strongestEvent = ev;
      }
    };

    // 1. Limites laterais contínuos do corredor (Calçadão a -4.92m e Calçada Sul a +4.82m)
    const minCenter = CORRIDOR_MIN_LANE + RIDER_COLLIDER.halfLane;
    const maxCenter = CORRIDOR_MAX_LANE - RIDER_COLLIDER.halfLane;

    if (player.lane < minCenter) {
      const totalVlane = player.vLane + steerDemandLaneV;
      const vIntoWall = Math.max(0, -totalVlane);
      player.lane = minCenter;
      scrapingSide = -1;

      const { isFreshImpact } = registerOrUpdateContact('wall_left', now, vIntoWall, 0.85);
      if (isFreshImpact) {
        const sev = vIntoWall >= 3.6 ? 'medium' : 'graze';
        const intensity = Math.min(0.75, 0.2 + vIntoWall * 0.12);
        player.v *= sev === 'medium' ? 0.86 : 0.96;
        player.vLane = Math.min(2.2, 0.65 + vIntoWall * 0.35);
        recordEvent({
          obstacleId: 'wall_left',
          obstacleType: 'wall',
          severity: sev,
          isFrontal: false,
          normalS: 0,
          normalLane: 1,
          relSpeed: vIntoWall,
          intensity,
          message: buildImpactMessage(sev, false, 'wall'),
        });
      } else {
        // Contato contínuo contra a borda: deslizamento puro sem bounce nem vibração!
        if (player.vLane < 0) player.vLane = 0;
        player.v = Math.max(0, player.v - 1.35 * subDt);
      }
    } else if (player.lane > maxCenter) {
      const totalVlane = player.vLane + steerDemandLaneV;
      const vIntoWall = Math.max(0, totalVlane);
      player.lane = maxCenter;
      scrapingSide = 1;

      const { isFreshImpact } = registerOrUpdateContact('wall_right', now, vIntoWall, 0.85);
      if (isFreshImpact) {
        const sev = vIntoWall >= 3.6 ? 'medium' : 'graze';
        const intensity = Math.min(0.75, 0.2 + vIntoWall * 0.12);
        player.v *= sev === 'medium' ? 0.86 : 0.96;
        player.vLane = -Math.min(2.2, 0.65 + vIntoWall * 0.35);
        recordEvent({
          obstacleId: 'wall_right',
          obstacleType: 'wall',
          severity: sev,
          isFrontal: false,
          normalS: 0,
          normalLane: -1,
          relSpeed: vIntoWall,
          intensity,
          message: buildImpactMessage(sev, false, 'wall'),
        });
      } else {
        if (player.vLane > 0) player.vLane = 0;
        player.v = Math.max(0, player.v - 1.35 * subDt);
      }
    }

    // 2. Meio-fio chanfrado separador da ciclovia (-1.90m):
    // Guia suavemente em raspões rasos, mas permite transposição intencional com pequeno salto físico!
    if (hasBikeLaneSeparatorAt(circuit, player.s)) {
      const curbHalf = SEPARATOR_HALF_WIDTH + RIDER_COLLIDER.halfLane;
      const dCurb = player.lane - SEPARATOR_LANE;
      if (Math.abs(dCurb) < curbHalf) {
        const totalVlane = player.vLane + steerDemandLaneV;
        const prevDCurb = prevLane - SEPARATOR_LANE;
        const sideSign = Math.abs(prevDCurb) > 1e-4 ? Math.sign(prevDCurb) : dCurb >= 0 ? 1 : -1;
        const vTowardCurb = -totalVlane * sideSign;

        // Se o jogador esterça intencionalmente com velocidade lateral franca, transpõe o chanfro de 11cm
        const deliberateCross = Math.abs(steerDemandLaneV) > 1.35 || vTowardCurb > 1.55;
        if (deliberateCross) {
          if (now - lastCurbHopTime > 0.65) {
            lastCurbHopTime = now;
            player.v *= 0.97;
            recordEvent({
              obstacleId: 'bike_curb',
              obstacleType: 'curb',
              severity: 'graze',
              isFrontal: false,
              normalS: -0.25,
              normalLane: sideSign * 0.35,
              relSpeed: Math.abs(totalVlane),
              intensity: 0.22,
              curbHop: true,
              message: null,
            });
          }
        } else {
          // Raspão raso ao longo do meio-fio: mantém na faixa sem travar nem vibrar
          player.lane = SEPARATOR_LANE + sideSign * (curbHalf + 0.005);
          scrapingSide = -sideSign;
          if (player.vLane * sideSign < 0) player.vLane = 0;
          player.v = Math.max(0, player.v - 0.65 * subDt);
        }
      }
    }

    // Helper unificado para resolver colisão contra qualquer obstáculo discreto (estático, veículo ou ciclista)
    const solveDiscreteCollider = (obs, obsS, prevObsS, obsVs, obsVlane, obsType) => {
      const hit = testRiderVsRoundedBox(
        player.s,
        player.lane,
        prevS,
        prevLane,
        obsS,
        obs.lane,
        prevObsS,
        obs.halfS,
        obs.halfLane,
        obs.cornerRadius ?? 0.22,
        0
      );
      if (!hit) return;

      const { penetration, nS, nLane } = hit;
      const totalPlayerVlane = player.vLane + steerDemandLaneV;
      const relVs = player.v - obsVs;
      const relVlane = totalPlayerVlane - obsVlane;
      const vIntoNormal = -(relVs * nS + relVlane * nLane);

      // Separação posicional imediata sem atravessamento
      const pushDist = penetration + CONTACT_SKIN;
      player.s += nS * pushDist;
      player.lane = Math.max(
        minCenter,
        Math.min(maxCenter, player.lane + nLane * pushDist)
      );

      const isFrontal = nS < -0.52;
      const isRearPush = nS > 0.58; // veículo rápido encostando por trás
      const closingSpeed = Math.max(0, vIntoNormal);
      const tangentialSpeed = Math.abs(relVs * nLane - relVlane * nS);
      const impactMetric = isFrontal
        ? Math.max(closingSpeed, Math.abs(relVs) * 0.85)
        : closingSpeed + Math.min(1.4, tangentialSpeed * 0.12);

      const { isFreshImpact, state } = registerOrUpdateContact(obs.id, now, impactMetric, 0.45);
      const canReEmit = !isFreshImpact && closingSpeed > 4.5 && now - state.lastEmitTime > EVENT_COOLDOWN;

      if (isFreshImpact || canReEmit) {
        state.lastEmitTime = now;
        const severity = classifySeverity(closingSpeed, relVs, isFrontal, obsType, player.v);
        const normIntensity = Math.max(
          0.18,
          Math.min(1.0, (impactMetric - 0.4) / (obsType === 'vehicle' ? 14.5 : 11.5))
        );

        if (isRearPush) {
          // Empurrão por trás (ex.: carro mais rápido na mesma faixa): acelera levemente e desvia para o lado seguro!
          const esc = chooseEscapeLaneSign(player.lane, obs.lane, obs.halfLane);
          player.v = Math.max(player.v, Math.abs(obsVs) + 1.2);
          player.vLane = esc * 3.1;
        } else if (isFrontal) {
          // Impacto frontal: desaceleração clara proporcional ao tipo/velocidade + deflexão lateral anti-travamento
          const esc = chooseEscapeLaneSign(player.lane, obs.lane, obs.halfLane);
          if (obsType === 'cone') {
            player.v *= 0.88;
            player.vLane += esc * 1.45;
          } else if (obsType === 'cyclist') {
            // Iguala/reduz em relação ao ciclista à frente e abre de lado no pelotão
            const capV = Math.max(2.5, obsVs - 1.1);
            player.v = Math.min(player.v * 0.78, capV);
            player.vLane = esc * (1.85 + normIntensity * 1.1);
            if (obs.racerRef) {
              obs.racerRef.v = Math.min(obs.racerRef.baseSpeed + 2.2, obs.racerRef.v + 0.65);
            }
          } else if (obsType === 'vehicle' && obsVs < 0) {
            // Colisão frontal contra veículo em sentido contrário: forte perda de velocidade + saída imediata da linha do carro!
            player.v = Math.max(1.6, player.v * 0.28);
            player.sprinting = false;
            player.vLane = esc * (3.8 + normIntensity * 1.4);
          } else {
            // Impacto frontal contra cavalete estático ou traseira de veículo no mesmo sentido
            const retain = severity === 'heavy' ? 0.34 : severity === 'medium' ? 0.54 : 0.78;
            const targetCap = obsVs > 0 ? Math.max(1.8, obsVs - 1.6) : player.v * retain;
            player.v = Math.max(1.4, Math.min(player.v * retain, targetCap));
            if (severity !== 'graze') player.sprinting = false;
            player.vLane = esc * (2.35 + normIntensity * 1.35);
          }
        } else {
          // Impacto lateral ou raspão oblíquo
          const latSign = Math.abs(nLane) > 0.15 ? Math.sign(nLane) : chooseEscapeLaneSign(player.lane, obs.lane, obs.halfLane);
          const speedLoss =
            severity === 'heavy' ? 0.68 : severity === 'medium' ? 0.84 : 0.95;
          player.v *= speedLoss;
          const bounceMag =
            severity === 'heavy'
              ? 3.2
              : severity === 'medium'
                ? 2.25
                : Math.max(1.15, Math.min(1.9, closingSpeed * 0.55 + 0.85));
          player.vLane = latSign * bounceMag;

          if (obsType === 'cyclist' && obs.racerRef) {
            obs.racerRef.lane = Math.max(
              minCenter,
              Math.min(maxCenter, obs.racerRef.lane - latSign * 0.18)
            );
          }
        }

        recordEvent({
          obstacleId: obs.id,
          obstacleType: obsType,
          severity,
          isFrontal,
          normalS: nS,
          normalLane: nLane,
          relSpeed: impactMetric,
          intensity: severity === 'graze' ? Math.min(0.4, normIntensity) : normIntensity,
          message: buildImpactMessage(severity, isFrontal, obsType, obs.label),
        });
      } else {
        // Contato persistente: projeta a velocidade na tangente (sem quique/jitter) e desliza suavemente!
        if (Math.abs(nLane) >= Math.abs(nS)) {
          scrapingSide = -Math.sign(nLane);
          if (player.vLane * nLane < 0) player.vLane = 0;
          player.v = Math.max(0, player.v - 1.4 * subDt);
        } else if (nS < -0.5) {
          // Se o jogador continuar segurando acelerador colado atrás de obstáculo fixo/lento,
          // escorrega suavemente para a faixa aberta para nunca ficar travado!
          const esc = chooseEscapeLaneSign(player.lane, obs.lane, obs.halfLane);
          if (obsVs >= 0) {
            player.v = Math.min(player.v, Math.max(1.8, obsVs));
          } else {
            player.v = Math.min(player.v, 1.8);
          }
          player.vLane += esc * 6.5 * subDt;
        }
      }
    };

    // 3. Obstáculos estáticos da pista (cones/balizadores e cavaletes AMC próximos em `s`)
    if (staticObstacles?.length) {
      for (let i = 0; i < staticObstacles.length; i++) {
        const obs = staticObstacles[i];
        if (Math.abs(obs.s - player.s) > 5.0) continue;
        solveDiscreteCollider(obs, obs.s, obs.s, 0, 0, obs.type);
      }
    }

    // 4. Veículos dinâmicos da Av. Beira-Mar (com posição interpolada no subpasso `alpha`)
    if (trafficColliders?.length) {
      for (let i = 0; i < trafficColliders.length; i++) {
        const car = trafficColliders[i];
        const prevCarS = car.prevS ?? car.s;
        const interpS = prevCarS + (car.s - prevCarS) * alpha;
        const prevSubCarS = prevCarS + (car.s - prevCarS) * Math.max(0, alpha - 0.25);
        if (Math.abs(interpS - player.s) > 6.5) continue;
        solveDiscreteCollider(car, interpS, prevSubCarS, car.vS ?? car.speed ?? 0, 0, 'vehicle');
      }
    }

    // 5. Ciclistas rivais do pelotão (8 oponentes)
    if (rivals?.length) {
      for (let i = 0; i < rivals.length; i++) {
        const r = rivals[i];
        if (r.isPlayer || r.finished) continue;
        const prevRivalS = r.prevS ?? r.s;
        const interpS = prevRivalS + (r.s - prevRivalS) * alpha;
        const prevSubS = prevRivalS + (r.s - prevRivalS) * Math.max(0, alpha - 0.25);
        if (Math.abs(interpS - player.s) > 3.2) continue;
        solveDiscreteCollider(
          {
            id: `rival_${r.id}`,
            label: r.name,
            lane: r.lane,
            halfS: RIDER_COLLIDER.halfS,
            halfLane: RIDER_COLLIDER.halfLane,
            cornerRadius: RIDER_COLLIDER.radius,
            racerRef: r,
          },
          interpS,
          prevSubS,
          r.v,
          r.vLane ?? 0,
          'cyclist'
        );
      }
    }

    return { impactEvent: strongestEvent, scrapingSide };
  }

  return {
    resolvePlayerSubstep,
    pruneStaleContacts,
    getActiveContactCount: () => activeContacts.size,
    reset: () => {
      activeContacts.clear();
      lastCurbHopTime = -10;
    },
  };
}
