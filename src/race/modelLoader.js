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

// Apenas ativos compactos próximos à pista projetam sombras no shadow map 42m; torres distantes só recebem sombra
const CAST_SHADOW_KEYS = new Set(['quiosque', 'iracema', 'carro', 'feirinha']);

const COASTAL_MATERIALS = {
  PatinaIracema: { metalness: 0.82, normalStrength: 0.72 },
  PedestalGranito: { metalness: 0, normalStrength: 0.75 },
  PedestalConcreto: { metalness: 0, normalStrength: 0.7 },
  FachadaMeireles: { metalness: 0, normalStrength: 0.75 },
  ConcretoAparente: { metalness: 0, normalStrength: 0.7 },
  MadeiraBrise: { metalness: 0, normalStrength: 0.8 },
  ConcretoQuiosque: { metalness: 0, normalStrength: 0.75 },
  MadeiraQuiosque: { metalness: 0, normalStrength: 0.8 },
  VidroVaranda: { roughness: 0.19, metalness: 0 },
  JanelaApagada: { roughness: 0.22, metalness: 0 },
  CarPaint: { roughness: 0.27, metalness: 0.24 },
  CabinGlass: { roughness: 0.16, metalness: 0 },
  AlloyRim: { roughness: 0.31 },
};

let cachePromise = null;

/**
 * Gera uma assinatura rápida (8x8 pixels + metadados de espaço de cor) para deduplicar
 * imagens PNG PBR idênticas embutidas em múltiplos arquivos .glb (reduzindo 84 texturas para ~21).
 */
function deduplicateModelTextures(modelsMap) {
  const texPool = new Map();
  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = 8;
  probeCanvas.height = 8;
  const pctx = probeCanvas.getContext('2d', { willReadFrequently: true });

  const TEX_PROPS = ['map', 'roughnessMap', 'metalnessMap', 'aoMap', 'normalMap', 'emissiveMap'];

  function fingerprintTexture(tex) {
    const img = tex?.image;
    if (!img || !pctx) return null;
    try {
      const w = img.width || img.videoWidth || 0;
      const h = img.height || img.videoHeight || 0;
      if (!w || !h) return null;
      pctx.clearRect(0, 0, 8, 8);
      pctx.drawImage(img, 0, 0, 8, 8);
      const data = pctx.getImageData(0, 0, 8, 8).data;
      let hash = 2166136261;
      for (let i = 0; i < data.length; i += 2) {
        hash ^= data[i];
        hash = Math.imul(hash, 16777619);
      }
      return `${w}x${h}:${tex.colorSpace}:${tex.flipY}:${tex.wrapS}:${tex.wrapT}:${hash >>> 0}`;
    } catch {
      return null;
    }
  }

  for (const root of Object.values(modelsMap)) {
    if (!root) continue;
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        for (const prop of TEX_PROPS) {
          const tex = mat[prop];
          if (!tex) continue;
          const sig = fingerprintTexture(tex);
          if (!sig) continue;
          const existing = texPool.get(sig);
          if (existing && existing !== tex) {
            mat[prop] = existing;
            tex.dispose();
          } else if (!existing) {
            tex.anisotropy = 4;
            texPool.set(sig, tex);
          }
        }
      }
    });
  }
}

function prepareSceneGroup(root, castShadow = false) {
  const refined = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = true;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const material of materials) {
      if (!material || refined.has(material)) continue;
      refined.add(material);
      if (material.isMeshStandardMaterial && Object.prototype.hasOwnProperty.call(COASTAL_MATERIALS, material.name)) {
        const { normalStrength, ...properties } = COASTAL_MATERIALS[material.name];
        Object.assign(material, properties);
        if (normalStrength && material.normalMap) {
          material.normalScale.multiplyScalar(normalStrength);
        }
      }
      material.needsUpdate = true;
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
            (gltf) => resolve([key, prepareSceneGroup(gltf.scene, CAST_SHADOW_KEYS.has(key))]),
            undefined,
            (err) => {
              console.warn(`Modelo opcional ${url} não carregou:`, err);
              resolve([key, null]);
            }
          );
        })
    )
  ).then((entries) => {
    const map = Object.fromEntries(entries);
    deduplicateModelTextures(map);
    return map;
  });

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
 * Converte qualquer modelo/sub-modelo glTF multi-material em um conjunto enxuto de `THREE.InstancedMesh`
 * (1 draw call por primitiva de material para centenas de coqueiros, postes, bancos ou rochas!).
 */
export function createInstancedModelBatch(templateRoot, instanceTransforms, { castShadow = false, receiveShadow = true } = {}) {
  if (!templateRoot || !instanceTransforms?.length) return null;

  templateRoot.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(templateRoot.matrixWorld).invert();
  const primitives = [];

  templateRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const relMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    primitives.push({
      geometry: obj.geometry,
      material: obj.material,
      relMatrix,
    });
  });

  if (!primitives.length) return null;

  const batchGroup = new THREE.Group();
  const worldMat = new THREE.Matrix4();
  const finalMat = new THREE.Matrix4();

  for (const prim of primitives) {
    const inst = new THREE.InstancedMesh(prim.geometry, prim.material, instanceTransforms.length);
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    for (let i = 0; i < instanceTransforms.length; i++) {
      const t = instanceTransforms[i];
      worldMat.compose(t.position, t.quaternion, t.scale);
      finalMat.multiplyMatrices(worldMat, prim.relMatrix);
      inst.setMatrixAt(i, finalMat);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    batchGroup.add(inst);
  }

  return batchGroup;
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
