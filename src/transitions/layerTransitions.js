import { TC } from '../data/networkData.js';

/**
 * Enquadramentos de câmera dedicados para cada capítulo da narrativa.
 * Mantém identidade visual própria por seção com padding e duração calibrados.
 */
export const SECTION_VIEWS = {
  rede: {
    bounds: [
      [-3.895, -38.64],
      [-3.69, -38.4],
    ],
    padding: [16, 16],
    duration: 1.05,
  },
  tipos: {
    bounds: [
      [-3.835, -38.615],
      [-3.705, -38.445],
    ],
    padding: [20, 20],
    duration: 0.95,
  },
  ilhas: {
    bounds: [
      [-3.875, -38.61],
      [-3.715, -38.43],
    ],
    padding: [18, 18],
    duration: 1.05,
  },
  pontas: {
    bounds: [
      [-3.825, -38.6],
      [-3.71, -38.46],
    ],
    padding: [24, 24],
    duration: 0.95,
  },
  bairros: {
    bounds: [
      [-3.892, -38.638],
      [-3.692, -38.402],
    ],
    padding: [14, 14],
    duration: 1.05,
  },
  fronteiras: {
    bounds: [
      [-3.855, -38.62],
      [-3.708, -38.44],
    ],
    padding: [20, 20],
    duration: 0.95,
  },
  lazer: {
    bounds: [
      [-3.83, -38.6],
      [-3.705, -38.445],
    ],
    padding: [26, 26],
    duration: 1.0,
  },
  bicicletar: {
    bounds: [
      [-3.845, -38.605],
      [-3.708, -38.45],
    ],
    padding: [22, 22],
    duration: 0.95,
  },
  futuro: {
    bounds: [
      [-3.87, -38.625],
      [-3.7, -38.42],
    ],
    padding: [18, 18],
    duration: 1.05,
  },
};

const activeRafs = new WeakMap();
const legendState = new WeakMap();
const markerDefaults = new WeakMap();
const marchingState = new WeakMap();

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function cancelTrackedRaf(key) {
  const id = activeRafs.get(key);
  if (id != null) {
    cancelAnimationFrame(id);
    activeRafs.delete(key);
  }
}

function parseColor(value) {
  const raw = String(value || '').trim();
  if (raw.startsWith('rgb')) {
    const parts = raw.match(/[\d.]+/g);
    if (parts && parts.length >= 3) {
      return [Number(parts[0]), Number(parts[1]), Number(parts[2])];
    }
  }
  let hex = raw.replace('#', '');
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (hex.length >= 6) {
    return [
      parseInt(hex.slice(0, 2), 16) || 0,
      parseInt(hex.slice(2, 4), 16) || 0,
      parseInt(hex.slice(4, 6), 16) || 0,
    ];
  }
  return [0, 0, 0];
}

function lerpRgb(rgbA, rgbB, t) {
  const r = Math.round(rgbA[0] + (rgbB[0] - rgbA[0]) * t);
  const g = Math.round(rgbA[1] + (rgbB[1] - rgbA[1]) * t);
  const b = Math.round(rgbA[2] + (rgbB[2] - rgbA[2]) * t);
  return `rgb(${r},${g},${b})`;
}

/**
 * Habilita suporte a `layer.options.dashOffset` no renderer L.Canvas do Leaflet.
 */
function ensureCanvasDashOffset(renderer) {
  if (!renderer || renderer._hasDashOffsetPatch || typeof renderer._fillStroke !== 'function') {
    return;
  }
  const origFillStroke = renderer._fillStroke;
  renderer._fillStroke = function patchedFillStroke(ctx, layer) {
    const prevOffset = ctx.lineDashOffset;
    if (layer?.options?.dashOffset != null) {
      ctx.lineDashOffset = Number(layer.options.dashOffset) || 0;
    }
    origFillStroke.call(this, ctx, layer);
    ctx.lineDashOffset = prevOffset;
  };
  renderer._hasDashOffsetPatch = true;
}

/**
 * Inicia animação "marching ants" nas linhas tracejadas de uma camada (frontLayer / proxLayer).
 */
export function startMarchingAnts(layerGroup, speedPxPerSec = 22) {
  if (!layerGroup) return;
  stopMarchingAnts(layerGroup);

  const dashed = layerGroup.getLayers().filter((l) => Boolean(l.options?.dashArray));
  if (!dashed.length) return;

  const renderers = new Set();
  dashed.forEach((l) => {
    if (l._renderer) {
      ensureCanvasDashOffset(l._renderer);
      renderers.add(l._renderer);
    }
  });

  const t0 = performance.now();
  const state = { raf: null, dashed };

  const tick = (now) => {
    const offset = -(((now - t0) / 1000) * speedPxPerSec) % 64;
    for (let i = 0; i < dashed.length; i++) {
      dashed[i].options.dashOffset = offset;
      if (!dashed[i]._renderer && typeof dashed[i].setStyle === 'function') {
        dashed[i].setStyle({ dashOffset: String(offset) });
      }
    }
    renderers.forEach((r) => r._redraw?.());
    state.raf = requestAnimationFrame(tick);
  };

  state.raf = requestAnimationFrame(tick);
  marchingState.set(layerGroup, state);
}

/**
 * Interrompe a animação marching ants de uma camada e restaura o dashOffset.
 */
export function stopMarchingAnts(layerGroup) {
  if (!layerGroup) return;
  const state = marchingState.get(layerGroup);
  if (!state) return;
  if (state.raf != null) {
    cancelAnimationFrame(state.raf);
  }
  const renderers = new Set();
  state.dashed.forEach((l) => {
    l.options.dashOffset = 0;
    if (l._renderer) renderers.add(l._renderer);
  });
  renderers.forEach((r) => r._redraw?.());
  marchingState.delete(layerGroup);
}

/**
 * Pop-in escalonado com overshoot suave nos marcadores circulares (deadLayer / estLayer).
 */
export function animateMarkersPopIn(layerGroup, durationMs = 560) {
  if (!layerGroup) return;
  cancelTrackedRaf(layerGroup);

  const markers = layerGroup.getLayers().filter((m) => typeof m.setRadius === 'function');
  if (!markers.length) return;

  const specs = markers.map((m) => {
    let base = markerDefaults.get(m);
    if (!base) {
      base = {
        radius: m.options.radius ?? 4,
        opacity: m.options.opacity ?? 1,
        fillOpacity: m.options.fillOpacity ?? 0.9,
      };
      markerDefaults.set(m, base);
    }
    return { marker: m, base };
  });

  if (durationMs <= 0) {
    specs.forEach(({ marker, base }) => {
      marker.setRadius(base.radius);
      marker.setStyle({ opacity: base.opacity, fillOpacity: base.fillOpacity });
    });
    return;
  }

  const totalStagger = Math.min(280, specs.length * 4);
  const popDur = Math.max(240, durationMs - totalStagger);

  specs.forEach(({ marker }) => {
    marker.setRadius(0);
    marker.setStyle({ opacity: 0, fillOpacity: 0 });
  });

  const t0 = performance.now();
  const tick = (now) => {
    const elapsed = now - t0;
    let allDone = true;

    for (let i = 0; i < specs.length; i++) {
      const { marker, base } = specs[i];
      const delay = specs.length > 1 ? (i / (specs.length - 1)) * totalStagger : 0;
      const localT = (elapsed - delay) / popDur;

      if (localT <= 0) {
        allDone = false;
        continue;
      }

      if (localT >= 1) {
        marker.setRadius(base.radius);
        marker.setStyle({ opacity: base.opacity, fillOpacity: base.fillOpacity });
      } else {
        allDone = false;
        const scale = Math.max(0, easeOutBack(localT));
        const fade = easeOutCubic(Math.min(1, localT * 1.8));
        marker.setRadius(base.radius * scale);
        marker.setStyle({
          opacity: base.opacity * fade,
          fillOpacity: base.fillOpacity * fade,
        });
      }
    }

    if (!allDone) {
      activeRafs.set(layerGroup, requestAnimationFrame(tick));
    } else {
      activeRafs.delete(layerGroup);
    }
  };

  activeRafs.set(layerGroup, requestAnimationFrame(tick));
}

/**
 * Cancela animações de camadas em curso (útil ao destruir engine ou trocar capítulo rápido).
 */
export function cancelLayerAnimations(bPolys, segLines, extraGroups = []) {
  if (bPolys) cancelTrackedRaf(bPolys);
  if (segLines) cancelTrackedRaf(segLines);
  extraGroups.forEach((group) => {
    if (!group) return;
    cancelTrackedRaf(group);
    stopMarchingAnts(group);
  });
}

/**
 * Move a câmera do mapa suavemente para os bounds da seção, cancelando voos anteriores.
 */
export function flyToSectionView(map, viewOrBounds, options = {}) {
  if (!map || !viewOrBounds) return;
  const { reduceMotion = false, padding: padOverride, duration: durOverride } = options;

  const isConfig = !Array.isArray(viewOrBounds) && typeof viewOrBounds.getSouthWest !== 'function';
  const bounds = isConfig ? viewOrBounds.bounds : viewOrBounds;
  if (!bounds) return;

  const padding = padOverride || (isConfig && viewOrBounds.padding) || [18, 18];
  const duration = durOverride ?? (isConfig && viewOrBounds.duration) ?? 1.0;

  map.stop();

  if (reduceMotion) {
    map.fitBounds(bounds, { padding, animate: false });
    return;
  }

  map.flyToBounds(bounds, {
    padding,
    duration,
    easeLinearity: 0.22,
  });
}

/**
 * Interpola suavemente a cor de preenchimento dos polígonos de bairro.
 */
export function animateChoropleth(bPolys, bairros, toChoro, maxD, getCss, mixHex, durationMs = 480) {
  if (!bPolys?.length) return;
  cancelTrackedRaf(bPolys);

  const land = getCss('--land');
  const ciclovia = getCss('--ciclovia');
  const landline = getCss('--landline');
  const safeMaxD = maxD || 1;

  const targets = bairros.map((b) => {
    if (!toChoro || b.km < 0.05) return land;
    return mixHex(land, ciclovia, 0.15 + 0.85 * Math.sqrt(b.dens / safeMaxD));
  });

  if (durationMs <= 0) {
    bPolys.forEach((p, i) => {
      p.setStyle({ fillColor: targets[i] ?? land, color: landline });
    });
    return;
  }

  const starts = bPolys.map((p) => p.options.fillColor || land);
  const changed = [];
  for (let i = 0; i < bPolys.length; i++) {
    if (starts[i] !== targets[i]) {
      changed.push(i);
    } else {
      bPolys[i].setStyle({ color: landline });
    }
  }

  if (!changed.length) return;

  const t0 = performance.now();
  const step = (now) => {
    const raw = Math.min(1, (now - t0) / durationMs);
    const eased = easeOutCubic(raw);

    for (let k = 0; k < changed.length; k++) {
      const idx = changed[k];
      const fillColor = raw >= 1 ? targets[idx] : mixHex(starts[idx], targets[idx], eased);
      bPolys[idx].setStyle({ fillColor, color: landline });
    }

    if (raw < 1) {
      activeRafs.set(bPolys, requestAnimationFrame(step));
    } else {
      activeRafs.delete(bPolys);
    }
  };

  activeRafs.set(bPolys, requestAnimationFrame(step));
}

/**
 * Transiciona suavemente cor, opacidade e espessura dos trechos da malha cicloviária.
 */
export function animateSegments(segLines, segs, segMode, typeOn, getCss, durationMs = 360) {
  if (!segLines?.length) return;
  cancelTrackedRaf(segLines);

  const cCiclovia = getCss('--ciclovia');
  const cCiclofaixa = getCss('--ciclofaixa');
  const cInk = getCss('--ink');
  const typeColors = {
    v: getCss(TC.v),
    f: getCss(TC.f),
    r: getCss(TC.r),
  };

  const targets = segs.map((s) => {
    if (segMode === 'ilhas') {
      return {
        color: s.main ? cCiclovia : cCiclofaixa,
        opacity: 1,
        weight: s.main ? 2.2 : 3.2,
      };
    }
    if (segMode === 'fundo') {
      return { color: cInk, opacity: 0.28, weight: 1.6 };
    }
    if (segMode === 'fraco') {
      return { color: cInk, opacity: 0.5, weight: 1.8 };
    }
    return {
      color: typeColors[s.t] || getCss(TC[s.t]),
      opacity: typeOn[s.t] ? 1 : 0,
      weight: 2.6,
    };
  });

  if (durationMs <= 0) {
    segLines.forEach((l, i) => {
      l.setStyle(targets[i]);
    });
    return;
  }

  const starts = segLines.map((l, i) => ({
    rgb: parseColor(l.options.color || targets[i].color),
    opacity: l.options.opacity ?? 1,
    weight: l.options.weight ?? 2.6,
  }));

  const targetRgbs = targets.map((tg) => parseColor(tg.color));
  const changed = [];

  for (let i = 0; i < segLines.length; i++) {
    const st = starts[i];
    const tg = targets[i];
    const tr = targetRgbs[i];
    const sameColor = st.rgb[0] === tr[0] && st.rgb[1] === tr[1] && st.rgb[2] === tr[2];
    const sameOpacity = Math.abs(st.opacity - tg.opacity) < 0.005;
    const sameWeight = Math.abs(st.weight - tg.weight) < 0.01;
    if (!sameColor || !sameOpacity || !sameWeight) {
      changed.push(i);
    }
  }

  if (!changed.length) return;

  const t0 = performance.now();
  const step = (now) => {
    const raw = Math.min(1, (now - t0) / durationMs);
    const eased = easeOutCubic(raw);

    for (let k = 0; k < changed.length; k++) {
      const idx = changed[k];
      const st = starts[idx];
      const tg = targets[idx];
      if (raw >= 1) {
        segLines[idx].setStyle(tg);
      } else {
        segLines[idx].setStyle({
          color: lerpRgb(st.rgb, targetRgbs[idx], eased),
          opacity: st.opacity + (tg.opacity - st.opacity) * eased,
          weight: st.weight + (tg.weight - st.weight) * eased,
        });
      }
    }

    if (raw < 1) {
      activeRafs.set(segLines, requestAnimationFrame(step));
    } else {
      activeRafs.delete(segLines);
    }
  };

  activeRafs.set(segLines, requestAnimationFrame(step));
}

/**
 * Faz crossfade suave com leve deslocamento vertical na legenda do mapa.
 */
export function crossfadeLegend(legendEl, html, reduceMotion = false) {
  if (!legendEl) return;

  const prev = legendState.get(legendEl);
  if (prev?.timer != null) clearTimeout(prev.timer);
  if (prev?.raf != null) cancelAnimationFrame(prev.raf);

  if (legendEl.dataset.legendHtml === html) return;

  const applyImmediate = () => {
    legendEl.classList.remove('is-fading-out', 'is-fading-in');
    legendEl.innerHTML = html;
    legendEl.dataset.legendHtml = html;
    legendState.set(legendEl, {});
  };

  if (reduceMotion || !legendEl.innerHTML.trim()) {
    applyImmediate();
    return;
  }

  legendEl.classList.remove('is-fading-in');
  legendEl.classList.add('is-fading-out');

  const timer = setTimeout(() => {
    legendEl.innerHTML = html;
    legendEl.dataset.legendHtml = html;
    legendEl.classList.remove('is-fading-out');
    legendEl.classList.add('is-fading-in');

    void legendEl.offsetWidth;

    const raf = requestAnimationFrame(() => {
      legendEl.classList.remove('is-fading-in');
      legendState.set(legendEl, {});
    });
    legendState.set(legendEl, { raf });
  }, 130);

  legendState.set(legendEl, { timer });
}
