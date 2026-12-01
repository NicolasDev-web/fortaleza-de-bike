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
 * Creates a balanced 3-point + hemisphere studio lighting rig with optional soft shadows
 * and a theme helper for light/dark page modes.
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
    sun.shadow.radius = 2.5;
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
