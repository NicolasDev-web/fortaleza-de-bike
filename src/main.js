import 'leaflet/dist/leaflet.css';
import './styles/tokens.css';
import './styles/layout.css';
import './styles/hero3d.css';
import './styles/transitions.css';
import './styles/race.css';

import { CLUBS } from './config/clubs.js';
import { loadNetworkData } from './data/networkData.js';
import { createMapController, getCss } from './map/mapController.js';
import { hydrateStoryContent } from './map/storyContent.js';
import { createMapRidersOverlay } from './map/mapRidersOverlay.js';
import { createHeroShowcase } from './three/heroShowcase.js';
import { initSectionTransitions } from './transitions/transitionEngine.js';
import { createRaceMode } from './race/raceMode.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isDark = () => true;

async function bootstrap() {
  document.documentElement.setAttribute('data-theme', 'dark');

  let data;
  try {
    data = await loadNetworkData();
  } catch (err) {
    console.error(err);
    const leg = document.getElementById('legend');
    if (leg) leg.textContent = 'Não consegui carregar os dados do mapa. Recarregue a página.';
    return;
  }

  const mapController = createMapController(data, { isDark });
  hydrateStoryContent(data, mapController);

  const ridersOverlay = createMapRidersOverlay({
    map: mapController.map,
    NET: data.NET,
    ST: data.ST,
    getCss,
    isDark,
    reduceMotion,
  });

  let hero = null;
  const heroCanvas = document.getElementById('heroCv');
  const heroBox = document.getElementById('hero3d');

  if (ridersOverlay.webglAvailable && heroCanvas && heroBox) {
    try {
      hero = createHeroShowcase({
        canvas: heroCanvas,
        heroBox,
        crestEl: document.getElementById('heroCrest'),
        nameEl: document.getElementById('heroName'),
        nickEl: document.getElementById('heroNick'),
        teamButtons: [...document.querySelectorAll('.teambtn')],
        clubs: CLUBS,
        initialClubIndex: 0,
        reduceMotion,
      });
      ridersOverlay.setHeroTicker((dt, playing) => hero.tick(dt, playing));
    } catch (e) {
      console.warn('Vitrine 3D indisponível:', e);
      heroBox.classList.add('nogl');
    }
  } else if (heroBox) {
    heroBox.classList.add('nogl');
  }

  const topRaceBtn = document.getElementById('topRaceBtn');
  let raceMode = null;
  if (ridersOverlay.webglAvailable) {
    raceMode = createRaceMode({
      data,
      triggerEl: document.getElementById('rideBtn'),
      getCss,
      isDark,
      reduceMotion,
      getSelectedClub: () => (hero ? hero.getClub() : CLUBS[0]),
      onClubSync: (clubId) => {
        if (!hero) return;
        const idx = CLUBS.findIndex((c) => c.id === clubId);
        if (idx >= 0) hero.setClub(idx);
      },
      onActiveChange: (active) => {
        ridersOverlay.setRaceActive(active);
      },
    });

    if (topRaceBtn) {
      topRaceBtn.addEventListener('click', () => raceMode.open());
    }
  } else if (topRaceBtn) {
    topRaceBtn.hidden = true;
  }

  initSectionTransitions({
    mapController,
    legendEl: document.getElementById('legend'),
    railEl: document.getElementById('chapterRail'),
    progressEl: document.getElementById('readProgress'),
    bannerEl: document.getElementById('chapterBanner'),
    auraEl: document.getElementById('mapAura'),
    steps: [...document.querySelectorAll('.step')],
    reduceMotion,
    onStateChange: (state) => {
      ridersOverlay.setSection(state);
    },
  });

  setTimeout(() => mapController.map.invalidateSize(), 200);
}

bootstrap();
