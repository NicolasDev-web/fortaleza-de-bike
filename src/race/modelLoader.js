import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MODEL_FILES = {
  edificio: './assets/models/edificio_orla_luxo.glb',
  edificioVar2: './assets/models/edificio_orla_var2.glb',
  hotel: './assets/models/hotel_beira_mar.glb',
  quiosque: './assets/models/quiosque_orla.glb',
  iracema: './assets/models/estatua_iracema.glb',
  jangada: './assets/models/jangada_cearense.glb',
  coqueiro: './assets/models/coqueiro_fortaleza.glb',
  farol: './assets/models/farol_mucuripe.glb',
  carro: './assets/models/veiculo_urbano.glb',
  feirinha: './assets/models/feirinha_pavilhao.glb',
  mercado: './assets/models/mercado_peixes.glb',
  mobiliario: './assets/models/mobiliario_urbano.glb',
};

let cachePromise = null;

function prepareSceneGroup(root) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.material) {
        obj.material.needsUpdate = true;
      }
    }
  });
  return root;
}

export function preloadFortalezaModels() {
  if (cachePromise) return cachePromise;
  const loader = new GLTFLoader();

  cachePromise = Promise.all(
    Object.entries(MODEL_FILES).map(
      ([key, url]) =>
        new Promise((resolve) => {
          loader.load(
            url,
            (gltf) => resolve([key, prepareSceneGroup(gltf.scene)]),
            undefined,
            (err) => {
              console.warn(`Modelo opcional ${url} não carregou:`, err);
              resolve([key, null]);
            }
          );
        })
    )
  ).then((entries) => Object.fromEntries(entries));

  return cachePromise;
}

/**
 * Extrai uma sub-hierarquia nomeada de um GLB multi-asset (ex.: `Vehicle_Sedan` ou `Prop_PosteOrla`)
 * reposicionando sua raiz para `(0, 0, 0)` para instanciação limpa.
 */
export function extractSubModel(rootGroup, nodeName) {
  if (!rootGroup) return null;
  const target = rootGroup.getObjectByName(nodeName);
  if (!target) return null;
  const clone = target.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);
  return clone;
}

/**
 * Clona um modelo (ou sub-nó) e tinge o material cujo nome de objeto/nó comece com `prefix`
 * (ex.: `CarBody` ou `Sail`), preservando as rodas e demais detalhes PBR.
 */
export function cloneModelWithTint(templateGroup, hexColor, targetPrefix = null) {
  const clone = templateGroup.clone(true);
  if (!hexColor) return clone;
  const tint = new THREE.Color(hexColor);
  clone.traverse((obj) => {
    if (!obj.isMesh) return;
    const match =
      !targetPrefix ||
      obj.name === targetPrefix ||
      obj.name.startsWith(targetPrefix) ||
      obj.parent?.name === targetPrefix ||
      obj.parent?.name?.startsWith(targetPrefix);
    if (match && obj.material) {
      obj.material = obj.material.clone();
      obj.material.color.copy(tint);
      if (obj.material.emissive && obj.material.emissive.getHex() > 0) {
        obj.material.emissive.copy(tint).multiplyScalar(0.12);
      }
    }
  });
  return clone;
}
