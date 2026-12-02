import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Configures ACES Filmic tone mapping, sRGB output, and a procedural PMREM
 * studio environment map for realistic reflections on helmets, lenses, and bike frames.
 */
export function applyStudioEnvironment(renderer, scene) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose?.();

  scene.environment = envTarget.texture;
  if ('environmentIntensity' in scene) {
    scene.environmentIntensity = 0.7;
  }

  return function dispose() {
    if (scene.environment === envTarget.texture) {
      scene.environment = null;
    }
    envTarget.dispose();
    pmrem.dispose();
  };
}

/**
 * Generates an outdoor coastal PMREM environment map tailored to Fortaleza's
 * Beira-Mar (tropical sky dome, western sun glow, emerald sea bounce, warm sand bounce)
 * so glass balconies, ocean water, car paint, and helmets reflect natural coastal light.
 */
export function createCoastalEnvironmentManager(renderer, scene) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const cache = new Map();

  const PALETTES = {
    sunset: {
      zenith: '#165082',
      horizon: '#f3a35c',
      sun: '#ffe39e',
      sea: '#0e7476',
      sand: '#dec598',
      sunPos: [-18, 6.5, -6],
    },
    day: {
      zenith: '#1570b8',
      horizon: '#9adbf7',
      sun: '#fffdf2',
      sea: '#0e8d8b',
      sand: '#ebd7b2',
      sunPos: [-8, 16, -9],
    },
    twilight: {
      zenith: '#0d2344',
      horizon: '#cf7046',
      sun: '#ffb978',
      sea: '#0c485c',
      sand: '#8a7c66',
      sunPos: [-19, 2.8, -6],
    },
  };

  function buildTarget(presetId) {
    const p = PALETTES[presetId] || PALETTES.sunset;
    const envScene = new THREE.Scene();

    const domeGeo = new THREE.SphereGeometry(40, 24, 16);
    const pos = domeGeo.attributes.position;
    const cols = [];
    const cZen = new THREE.Color(p.zenith);
    const cHor = new THREE.Color(p.horizon);
    const cSea = new THREE.Color(p.sea);
    const cSand = new THREE.Color(p.sand);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 40;
      const z = pos.getZ(i) / 40;
      if (y >= 0) {
        tmp.copy(cHor).lerp(cZen, Math.pow(y, 0.58));
      } else {
        // Norte (-Z) reflete o verde-esmeralda do Atlântico; Sul (+Z) reflete areia/cidade cálida
        const landMix = Math.max(0, Math.min(1, z * 0.5 + 0.5));
        tmp.copy(cSea).lerp(cSand, landMix * 0.65).multiplyScalar(0.85);
      }
      cols.push(tmp.r, tmp.g, tmp.b);
    }
    domeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const sunGeo = new THREE.SphereGeometry(3.4, 12, 10);
    const sunMat = new THREE.MeshBasicMaterial({ color: p.sun });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.set(...p.sunPos);
    envScene.add(sunMesh);

    const target = pmrem.fromScene(envScene, 0.035);
    domeGeo.dispose();
    domeMat.dispose();
    sunGeo.dispose();
    sunMat.dispose();
    return target;
  }

  function applyPreset(presetId = 'sunset') {
    if (!cache.has(presetId)) {
      cache.set(presetId, buildTarget(presetId));
    }
    const target = cache.get(presetId);
    scene.environment = target.texture;
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = presetId === 'day' ? 0.92 : presetId === 'sunset' ? 0.86 : 0.65;
    }
  }

  applyPreset('sunset');

  return {
    applyPreset,
    dispose() {
      scene.environment = null;
      for (const t of cache.values()) t.dispose();
      cache.clear();
      pmrem.dispose();
    },
  };
}

/**
 * Creates a balanced 3-point + hemisphere lighting rig with optional soft shadows
 * and theme/coastal presets.
 */
export function createStudioLights(scene, { castShadows = true } = {}) {
  const hemi = new THREE.HemisphereLight(0xf4f8fb, 0x2b3634, 0.96);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff8ed, 2.25);
  sun.position.set(3.4, 5.2, 3.8);
  if (castShadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 16;
    sun.shadow.camera.left = -2.2;
    sun.shadow.camera.right = 2.2;
    sun.shadow.camera.top = 2.4;
    sun.shadow.camera.bottom = -1.6;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 2.2;
  }
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xcbe2ff, 0.78);
  fill.position.set(-3.8, 2.4, 2.6);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xf0f7ff, 1.15);
  rim.position.set(-2.5, 3.1, -3.7);
  scene.add(rim);

  function applyTheme(isDark, rimBoost = 1.3) {
    if (isDark) {
      hemi.color.setHex(0x8bb6da);
      hemi.groundColor.setHex(0x101816);
      hemi.intensity = 0.75;

      sun.color.setHex(0xffe9cf);
      sun.intensity = 1.98;

      fill.color.setHex(0x6fa6e8);
      fill.intensity = 0.68;

      rim.color.setHex(0xa8dcff);
      rim.intensity = 1.2 * rimBoost;
    } else {
      hemi.color.setHex(0xf4f8fb);
      hemi.groundColor.setHex(0x2b3634);
      hemi.intensity = 0.96;

      sun.color.setHex(0xfff8ed);
      sun.intensity = 2.25;

      fill.color.setHex(0xcbe2ff);
      fill.intensity = 0.78;

      rim.color.setHex(0xf0f7ff);
      rim.intensity = 1.02 * rimBoost;
    }
  }

  return { hemi, sun, fill, rim, applyTheme };
}
