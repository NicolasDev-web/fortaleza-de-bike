import * as THREE from 'three';
import { SKINS } from '../config/clubs.js';
import { createJerseyMaterials } from './crestTextures.js';
import { createFaceMaterials } from './faceTextures.js';

const UP_VEC = new THREE.Vector3(0, 1, 0);
const Z_VEC = new THREE.Vector3(0, 0, 1);

const R_WHEEL = 0.34;
const REAR_X = -0.50;
const FRONT_X = 0.52;
const BB_X = -0.06;
const BB_Y = 0.275;
const CRANK_LEN = 0.172;
const STEER_PIVOT_X = 0.3525;
const STEER_PIVOT_Y = 0.7575;
const HEAD_ANGLE_Z = Math.atan2(0.375 - 0.33, 0.835 - 0.68); // exact coaxial head-tube tilt (~73.8 deg)

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();

/**
 * Solves 2-bone inverse kinematics in the XY plane.
 * Returns joint position [jx, jy].
 */
function solveIK2D(ax, ay, bx, by, l1, l2, bendDir) {
  const dx = bx - ax;
  const dy = by - ay;
  const minD = Math.abs(l1 - l2) + 0.002;
  const maxD = l1 + l2 - 0.002;
  const d = Math.max(minD, Math.min(maxD, Math.hypot(dx, dy)));
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const base = Math.atan2(dy, dx);
  const ang = base + bendDir * Math.acos(cosA);
  return [ax + l1 * Math.cos(ang), ay + l1 * Math.sin(ang)];
}

/**
 * Orients a group placed at pBot so its local +Y axis points to pTop and +X faces forward.
 */
function aimLimbFromBottom(group, pBot, pTop) {
  group.position.copy(pBot);
  _yAxis.subVectors(pTop, pBot).normalize();
  _xAxis.crossVectors(_yAxis, Z_VEC);
  if (_xAxis.lengthSq() < 1e-6) {
    _xAxis.set(1, 0, 0);
  } else {
    _xAxis.normalize();
  }
  _zAxis.crossVectors(_xAxis, _yAxis).normalize();
  _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
  group.quaternion.setFromRotationMatrix(_mat4);
}

/**
 * Places and aims a symmetric or aero-foiled tube mesh between two 3D points.
 * When aspectX !== 1 or aspectZ !== 1, cross-section is shaped in the XY bike plane vs Z width.
 */
function makeTubeBetween(p1, p2, rTop, rBot, segs, mat, aspectX = 1, aspectZ = 1) {
  _v1.copy(p1);
  _v2.copy(p2);
  const len = _v1.distanceTo(_v2);
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
  if (aspectX !== 1 || aspectZ !== 1) {
    geo.scale(aspectX, 1, aspectZ);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.addVectors(_v1, _v2).multiplyScalar(0.5);
  _yAxis.subVectors(_v2, _v1).normalize();
  if (aspectX !== 1 || aspectZ !== 1) {
    _xAxis.crossVectors(_yAxis, Z_VEC);
    if (_xAxis.lengthSq() < 1e-6) {
      _xAxis.set(1, 0, 0);
    } else {
      _xAxis.normalize();
    }
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();
    _mat4.makeBasis(_xAxis, _yAxis, _zAxis);
    mesh.quaternion.setFromRotationMatrix(_mat4);
  } else {
    mesh.quaternion.setFromUnitVectors(UP_VEC, _yAxis);
  }
  return mesh;
}

/**
 * Builds an anatomical lofted torso geometry facing +X with exact cylindrical UVs:
 * u=0/1 right side (+Z), u=0.25 front chest (+X), u=0.33 left chest (-Z), u=0.75 back (-X).
 */
function createTorsoGeometry(radialSegs = 28, heightSegs = 16) {
  const height = 0.49;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= heightSegs; i++) {
    const v = i / heightSegs;
    const y = v * height;

    // Anatomical width (Z) and depth (X) envelope from waist to collar
    let rx;
    let rz;
    if (v < 0.35) {
      const k = v / 0.35;
      rx = 0.094 + 0.018 * k;
      rz = 0.126 + 0.022 * k;
    } else if (v < 0.72) {
      const k = (v - 0.35) / 0.37;
      rx = 0.112 + 0.018 * Math.sin(k * Math.PI * 0.65);
      rz = 0.148 + 0.026 * k;
    } else if (v < 0.90) {
      const k = (v - 0.72) / 0.18;
      rx = 0.128 - 0.024 * k;
      rz = 0.174 + 0.012 * Math.sin(k * Math.PI);
    } else {
      const k = (v - 0.90) / 0.10;
      rx = 0.104 - 0.042 * k;
      rz = 0.174 - 0.106 * k;
    }

    for (let j = 0; j <= radialSegs; j++) {
      const t = j / radialSegs;
      const ang = -Math.PI * 0.5 + t * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = -Math.sin(ang);

      // Subtle chest/pectoral fullness on +X and spinal hollow on -X
      const chestBulge = Math.max(0, cosA) * 0.016 * Math.sin(Math.min(1, v / 0.85) * Math.PI);
      const spineDip = Math.pow(Math.max(0, -cosA), 4) * 0.008 * Math.sin(v * Math.PI);

      const x = (rx + chestBulge - spineDip) * cosA;
      const z = rz * sinA;

      positions.push(x, y, z);
      uvs.push(t, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < heightSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j + 1;
      const d = (i + 1) * stride + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an aerodynamic cycling helmet shell with elongated tail (-X) and matching UV layout.
 */
function createHelmetGeometry(radialSegs = 28, heightSegs = 12) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= heightSegs; i++) {
    const v = i / heightSegs;
    const phi = v * Math.PI * 0.52;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let j = 0; j <= radialSegs; j++) {
      const t = j / radialSegs;
      const ang = -Math.PI * 0.5 + t * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = -Math.sin(ang);

      // Elongated aero tail in -X, sleek brow in +X
      const tailStretch = Math.max(0, -cosA) * 0.055 * (1 - v * 0.65);
      const browLip = Math.max(0, cosA) * 0.015 * (1 - v);

      const rx = 0.118 * cosP + tailStretch + browLip;
      const rz = 0.098 * cosP;
      const y = 0.108 * sinP - 0.012 * (1 - v);

      positions.push(rx * cosA, y, rz * sinA);
      uvs.push(t, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < heightSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j + 1;
      const d = (i + 1) * stride + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function gauss(val, center, sigma) {
  const d = (val - center) / sigma;
  return Math.exp(-d * d);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Builds a continuous sculpted craniofacial head mesh facing +X with exact cylindrical UVs:
 * u=0/1 back (-X), u=0.25 right (+Z), u=0.50 center face (+X), u=0.75 left (-Z).
 */
function createSculptedHeadGeometry(radialSegs = 48, heightSegs = 36) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= heightSegs; i++) {
    const v = i / heightSegs;
    const thetaV = v * Math.PI;
    const sinV = Math.sin(thetaV);
    const cosV = Math.cos(thetaV);
    const yBase = -0.092 * cosV + 0.015;

    // Athletic jaw taper below cheekbone equator
    const jawTaper = 0.80 + 0.20 * smoothstep(0.14, 0.50, v);

    for (let j = 0; j <= radialSegs; j++) {
      const t = j / radialSegs;
      const ang = -Math.PI + t * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = -Math.sin(ang);

      let rx = 0.092 * sinV;
      let rz = 0.078 * sinV * jawTaper;

      // Fuller occipital skull in -X
      rx += Math.max(0, -cosA) * 0.010 * gauss(v, 0.56, 0.24) * sinV;

      // Facial anatomical relief aligned 1:1 with faceTextures.js (512x512)
      const brow = 0.0055 * gauss(v, 0.575, 0.045) * gauss(t, 0.50, 0.12);
      const orbitHollow =
        -0.0065 *
        gauss(v, 0.520, 0.036) *
        (gauss(t, 0.432, 0.034) + gauss(t, 0.568, 0.034));
      const eyeBulge =
        0.0022 *
        gauss(v, 0.520, 0.016) *
        (gauss(t, 0.432, 0.016) + gauss(t, 0.568, 0.016));

      const noseBridge =
        0.011 *
        gauss(t, 0.50, 0.022) *
        smoothstep(0.56, 0.44, v) *
        smoothstep(0.37, 0.42, v);
      const noseTip = 0.012 * gauss(v, 0.422, 0.026) * gauss(t, 0.50, 0.024);
      const nostrils =
        0.004 *
        gauss(v, 0.408, 0.018) *
        (gauss(t, 0.472, 0.014) + gauss(t, 0.528, 0.014));

      const cheeks =
        0.0065 *
        gauss(v, 0.448, 0.045) *
        (gauss(t, 0.405, 0.045) + gauss(t, 0.595, 0.045));

      const lips =
        0.0052 * gauss(v, 0.322, 0.022) * gauss(t, 0.50, 0.046) -
        0.002 * gauss(v, 0.320, 0.007) * gauss(t, 0.50, 0.034);

      const chin = 0.0115 * gauss(v, 0.215, 0.045) * gauss(t, 0.50, 0.055);
      const jawAngles =
        0.005 *
        gauss(v, 0.27, 0.045) *
        (gauss(t, 0.36, 0.04) + gauss(t, 0.64, 0.04));

      const relief =
        brow +
        orbitHollow +
        eyeBulge +
        noseBridge +
        noseTip +
        nostrils +
        cheeks +
        lips +
        chin +
        jawAngles;

      const x = (rx + relief * Math.max(0, cosA)) * cosA;
      const z = (rz + relief * 0.45) * sinA;
      const y = yBase - 0.004 * gauss(v, 0.415, 0.024) * gauss(t, 0.50, 0.024);

      positions.push(x, y, z);
      uvs.push(t, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < heightSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j + 1;
      const d = (i + 1) * stride + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an anatomical sculpted calf + cycling sock profile (y=0 at ankle to y=0.39 at knee).
 */
function createCalfGeometry(segR = 14) {
  const pts = [
    new THREE.Vector2(0.026, 0.0),
    new THREE.Vector2(0.032, 0.06),
    new THREE.Vector2(0.038, 0.15),
    new THREE.Vector2(0.052, 0.25),
    new THREE.Vector2(0.049, 0.32),
    new THREE.Vector2(0.042, 0.39),
  ];
  const geo = new THREE.LatheGeometry(pts, segR);
  // Subtle gastrocnemius backward shift in -X on upper calf
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0.14 && y < 0.35) {
      const bulge = Math.sin(((y - 0.14) / 0.21) * Math.PI) * 0.008;
      pos.setX(i, pos.getX(i) - bulge);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function createShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 32, 6, 64, 32, 60);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a shared factory for high-detail and map-detail 3D cyclists & road bikes.
 */
export function createCyclistFactory(renderer, { onTextureReady } = {}) {
  const clubBundleCache = new Map();
  const sharedGeos = [];
  const sharedMats = [];

  const trackGeo = (g) => {
    sharedGeos.push(g);
    return g;
  };
  const trackMat = (m) => {
    sharedMats.push(m);
    return m;
  };

  function getClubBundle(club) {
    const key = club.id;
    if (clubBundleCache.has(key)) return clubBundleCache.get(key);

    const mats = createJerseyMaterials(club, { onReady: onTextureReady });
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: club.primary,
      roughness: 0.78,
      metalness: 0.04,
    });
    const sleeveCuffMat = new THREE.MeshStandardMaterial({
      color: club.accent || '#ffffff',
      roughness: 0.72,
      metalness: 0.05,
    });
    const bottleMat = new THREE.MeshPhysicalMaterial({
      color: club.accent === '#ffffff' ? club.primary : club.accent,
      roughness: 0.35,
      metalness: 0.08,
      clearcoat: 0.4,
    });

    const bundle = { ...mats, sleeveMat, sleeveCuffMat, bottleMat };
    clubBundleCache.set(key, bundle);
    return bundle;
  }

  // Shared bike & gear materials
  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.86, metalness: 0.05 })
  );
  const tireSidewallMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9b7248, roughness: 0.72, metalness: 0.04 })
  );
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.26, metalness: 0.48 })
  );
  const gpsScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x153542,
      emissive: 0x38c6e6,
      emissiveIntensity: 0.85,
      roughness: 0.18,
    })
  );
  const alloyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc2cbd2, roughness: 0.25, metalness: 0.88 })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x262a30, roughness: 0.36, metalness: 0.75 })
  );
  const barTapeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.85, metalness: 0.05 })
  );
  const saddleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.58, metalness: 0.08 })
  );
  const shoeUpperMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf1f4f7,
      roughness: 0.28,
      metalness: 0.1,
      clearcoat: 0.5,
    })
  );
  const shoeSoleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.45, metalness: 0.25 })
  );
  const gloveMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.78, metalness: 0.05 })
  );
  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b1715, roughness: 0.9, metalness: 0.02 })
  );
  const glassesFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x12161a,
      roughness: 0.22,
      metalness: 0.42,
      side: THREE.DoubleSide,
    })
  );
  const glassesLensMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x162430,
      transparent: true,
      opacity: 0.44,
      roughness: 0.08,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xeaf6ff,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    })
  );
  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2638,
      emissive: 0xff1e2d,
      emissiveIntensity: 2.1,
      roughness: 0.16,
    })
  );

  const shadowTex = createShadowTexture();
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    })
  );

  // Shared base geometries
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.55, 0.56));
  const torsoGeoHigh = trackGeo(createTorsoGeometry(28, 16));
  const torsoGeoMap = trackGeo(createTorsoGeometry(16, 8));
  const headGeoHigh = trackGeo(createSculptedHeadGeometry(48, 36));
  const headGeoMap = trackGeo(createSculptedHeadGeometry(24, 18));
  const helmetGeoHigh = trackGeo(createHelmetGeometry(28, 12));
  const helmetGeoMap = trackGeo(createHelmetGeometry(16, 6));
  const calfGeoHigh = trackGeo(createCalfGeometry(14));
  const calfGeoMap = trackGeo(createCalfGeometry(8));

  function buildWheel(detail, bundle) {
    const isHigh = detail === 'high';
    const segT = isHigh ? 36 : 20;
    const segR = isHigh ? 12 : 8;
    const spokeCount = isHigh ? 12 : 6;

    const wheelGroup = new THREE.Group();

    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(R_WHEEL - 0.026, 0.026, segR, segT),
      tireMat
    );
    wheelGroup.add(tire);

    // Classic performance tan-wall casing band on high-detail wheels for crisp silhouette against dark asphalt
    if (isHigh) {
      for (const side of [-1, 1]) {
        const sidewall = new THREE.Mesh(
          new THREE.TorusGeometry(R_WHEEL - 0.034, 0.0065, 6, segT),
          tireSidewallMat
        );
        sidewall.position.z = side * 0.019;
        wheelGroup.add(sidewall);
      }
    }

    // Deep-section 46mm aero carbon rim
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(R_WHEEL - 0.058, 0.021, segR, segT),
      rimMat
    );
    rim.scale.set(1, 1, 0.66);
    wheelGroup.add(rim);

    // Crisp club accent ring + rotating valve/decal tick so spin is unmistakable
    const accentRim = new THREE.Mesh(
      new THREE.TorusGeometry(R_WHEEL - 0.068, 0.0048, 6, segT),
      bundle.frameAccentMat
    );
    wheelGroup.add(accentRim);

    if (isHigh) {
      const valveStem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0024, 0.0024, 0.032, 6),
        alloyMat
      );
      valveStem.position.set(0, -(R_WHEEL - 0.088), 0);
      wheelGroup.add(valveStem);
    }

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.092, 12), alloyMat);
    hub.rotation.x = Math.PI / 2;
    wheelGroup.add(hub);

    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.004, 18), alloyMat);
    rotor.rotation.x = Math.PI / 2;
    rotor.position.z = -0.029;
    wheelGroup.add(rotor);

    const spokeGeo = new THREE.CylinderGeometry(0.0018, 0.0018, (R_WHEEL - 0.072) * 2, 4);
    for (let i = 0; i < spokeCount; i++) {
      const sp = new THREE.Mesh(spokeGeo, alloyMat);
      sp.rotation.z = (i / spokeCount) * Math.PI;
      sp.position.z = i % 2 === 0 ? 0.009 : -0.009;
      wheelGroup.add(sp);
    }

    return { wheelGroup, accentRim };
  }

  function buildDropHandlebar(isHigh) {
    const barGroup = new THREE.Group();

    // Straight top bar across stem clamp
    const topBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.38, isHigh ? 12 : 8),
      darkMetalMat
    );
    topBar.rotation.x = Math.PI / 2;
    barGroup.add(topBar);

    for (const side of [-1, 1]) {
      const z = side * 0.195;
      const dropCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.0, 0.0, z),
        new THREE.Vector3(0.075, -0.005, z * 1.02),
        new THREE.Vector3(0.088, -0.065, z * 1.04),
        new THREE.Vector3(0.045, -0.118, z * 1.03),
        new THREE.Vector3(-0.03, -0.12, z * 1.01),
      ]);
      const dropGeo = new THREE.TubeGeometry(dropCurve, isHigh ? 16 : 10, 0.013, isHigh ? 10 : 6, false);
      barGroup.add(new THREE.Mesh(dropGeo, barTapeMat));

      // Brake/shift STI hood + lever
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.042, 0.026), barTapeMat);
      hood.position.set(0.085, 0.022, z * 1.02);
      hood.rotation.z = -0.25;
      barGroup.add(hood);

      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.085, 0.012), darkMetalMat);
      lever.position.set(0.105, -0.032, z * 1.02);
      lever.rotation.z = 0.18;
      barGroup.add(lever);
    }

    return barGroup;
  }

  function makeRider(club, skinIdx = 0, { detail = 'high' } = {}) {
    let activeClub = club;
    let bundle = getClubBundle(club);
    const isHigh = detail === 'high';
    const tubeSegs = isHigh ? 12 : 8;
    const initialSkinIdx = ((skinIdx % SKINS.length) + SKINS.length) % SKINS.length;

    const skinMat = new THREE.MeshStandardMaterial({
      color: SKINS[initialSkinIdx],
      roughness: 0.62,
      metalness: 0.02,
    });
    const faceBundle = createFaceMaterials(SKINS[initialSkinIdx], initialSkinIdx);

    const root = new THREE.Group();

    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0.01, 0.004, 0);
    root.add(shadow);

    const lean = new THREE.Group();
    root.add(lean);

    const body = new THREE.Group();
    lean.add(body);

    // ---------- BICYCLE FRAME & DRIVETRAIN ----------
    const frameMeshes = [];
    const frameAccentMeshes = [];
    const registerFrame = (m, accent = false) => {
      (accent ? frameAccentMeshes : frameMeshes).push(m);
      return m;
    };

    const pBB = new THREE.Vector3(BB_X, BB_Y, 0);
    const pSeatCluster = new THREE.Vector3(-0.205, 0.775, 0);
    const pHeadTop = new THREE.Vector3(0.33, 0.835, 0);
    const pHeadBot = new THREE.Vector3(0.375, 0.68, 0);
    const pRearDropL = new THREE.Vector3(REAR_X, R_WHEEL, -0.056);
    const pRearDropR = new THREE.Vector3(REAR_X, R_WHEEL, 0.056);

    // Main aero diamond tubes (sculpted airfoil profile in XY plane, slim in Z)
    body.add(
      registerFrame(makeTubeBetween(pBB, pSeatCluster, 0.022, 0.024, tubeSegs, bundle.frameMat, 1.34, 0.76))
    );
    body.add(
      registerFrame(makeTubeBetween(pSeatCluster, pHeadTop, 0.021, 0.023, tubeSegs, bundle.frameMat, 1.18, 0.84))
    );
    body.add(
      registerFrame(makeTubeBetween(pBB, pHeadBot, 0.026, 0.030, tubeSegs, bundle.frameMat, 1.42, 0.74))
    );
    body.add(
      registerFrame(makeTubeBetween(pHeadBot, pHeadTop, 0.025, 0.025, tubeSegs, bundle.frameMat, 1.24, 0.84))
    );

    // Twin chainstays & dropped aero seatstays in V
    body.add(
      registerFrame(
        makeTubeBetween(new THREE.Vector3(BB_X, BB_Y, -0.02), pRearDropL, 0.013, 0.018, tubeSegs, bundle.frameMat, 1.28, 0.75)
      )
    );
    body.add(
      registerFrame(
        makeTubeBetween(new THREE.Vector3(BB_X, BB_Y, 0.02), pRearDropR, 0.013, 0.018, tubeSegs, bundle.frameMat, 1.28, 0.75)
      )
    );
    body.add(
      registerFrame(
        makeTubeBetween(new THREE.Vector3(-0.188, 0.715, -0.018), pRearDropL, 0.010, 0.012, tubeSegs, bundle.frameMat, 1.22, 0.78),
        true
      )
    );
    body.add(
      registerFrame(
        makeTubeBetween(new THREE.Vector3(-0.188, 0.715, 0.018), pRearDropR, 0.010, 0.012, tubeSegs, bundle.frameMat, 1.22, 0.78),
        true
      )
    );

    // Water bottle & cage on down tube
    const bottleGroup = new THREE.Group();
    const bottleDir = new THREE.Vector3().subVectors(pHeadBot, pBB).normalize();
    bottleGroup.position.copy(pBB).lerp(pHeadBot, 0.43);
    bottleGroup.position.y += 0.048;
    bottleGroup.position.x -= 0.025;
    bottleGroup.quaternion.setFromUnitVectors(UP_VEC, bottleDir);
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.14, 10, 1, true), darkMetalMat);
    bottleGroup.add(cage);
    const bottleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.031, 0.18, 12), bundle.bottleMat);
    bottleMesh.position.y = 0.015;
    bottleGroup.add(bottleMesh);
    const bottleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.029, 0.032, 10), darkMetalMat);
    bottleCap.position.y = 0.115;
    bottleGroup.add(bottleCap);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.018, 8), shoeUpperMat);
    nozzle.position.y = 0.136;
    bottleGroup.add(nozzle);
    body.add(bottleGroup);

    // Aero bladed seatpost & sculpted saddle + high-visibility LED taillight
    const pSaddleTop = new THREE.Vector3(-0.245, 0.925, 0);
    body.add(makeTubeBetween(pSeatCluster, pSaddleTop, 0.016, 0.016, tubeSegs, darkMetalMat, 1.45, 0.66));

    const saddleGroup = new THREE.Group();
    saddleGroup.position.set(-0.245, 0.935, 0);
    const saddleRear = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 8), saddleMat);
    saddleRear.scale.set(1.4, 0.34, 1.15);
    saddleRear.position.set(-0.04, 0, 0);
    saddleGroup.add(saddleRear);
    const saddleNose = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.036, 0.16, 10), saddleMat);
    saddleNose.rotation.z = -Math.PI / 2;
    saddleNose.scale.set(1, 1, 0.45);
    saddleNose.position.set(0.05, 0.002, 0);
    saddleGroup.add(saddleNose);
    body.add(saddleGroup);

    const taillightHousing = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.042, 0.026), darkMetalMat);
    taillightHousing.position.set(-0.238, 0.868, 0);
    taillightHousing.rotation.z = 0.25;
    body.add(taillightHousing);

    const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.036, 0.022), taillightMat);
    taillight.position.set(-0.246, 0.868, 0);
    taillight.rotation.z = 0.25;
    body.add(taillight);

    // Rear wheel, cassette & compact rear derailleur
    const rearW = buildWheel(detail, bundle);
    rearW.wheelGroup.position.set(REAR_X, R_WHEEL, 0);
    body.add(rearW.wheelGroup);
    frameAccentMeshes.push(rearW.accentRim);

    const cassette = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.054, 0.026, 14), alloyMat);
    cassette.rotation.x = Math.PI / 2;
    cassette.position.set(REAR_X, R_WHEEL, 0.032);
    body.add(cassette);

    if (isHigh) {
      const derailleurCage = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.068, 0.014), darkMetalMat);
      derailleurCage.position.set(REAR_X - 0.008, R_WHEEL - 0.054, 0.044);
      derailleurCage.rotation.z = -0.22;
      body.add(derailleurCage);

      const rearCaliper = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.028, 0.026), darkMetalMat);
      rearCaliper.position.set(REAR_X + 0.054, R_WHEEL + 0.038, -0.032);
      rearCaliper.rotation.z = -0.45;
      body.add(rearCaliper);
    }

    // Crankset, chainring & pedals
    const crankGroup = new THREE.Group();
    crankGroup.position.set(BB_X, BB_Y, 0);
    body.add(crankGroup);

    const chainring = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.007, 24), darkMetalMat);
    chainring.rotation.x = Math.PI / 2;
    chainring.position.z = 0.042;
    crankGroup.add(chainring);

    const crankArmGeo = new THREE.BoxGeometry(0.022, CRANK_LEN, 0.012);
    const crankArmR = new THREE.Mesh(crankArmGeo, darkMetalMat);
    crankArmR.position.set(0, CRANK_LEN * 0.5, 0.062);
    crankGroup.add(crankArmR);

    const crankArmL = new THREE.Mesh(crankArmGeo, darkMetalMat);
    crankArmL.position.set(0, -CRANK_LEN * 0.5, -0.062);
    crankGroup.add(crankArmL);

    // Visual chain upper & lower runs
    body.add(
      makeTubeBetween(
        new THREE.Vector3(BB_X, BB_Y + 0.082, 0.042),
        new THREE.Vector3(REAR_X, R_WHEEL + 0.046, 0.036),
        0.0045,
        0.0045,
        6,
        darkMetalMat
      )
    );
    body.add(
      makeTubeBetween(
        new THREE.Vector3(BB_X, BB_Y - 0.082, 0.042),
        new THREE.Vector3(REAR_X, R_WHEEL - 0.046, 0.036),
        0.0045,
        0.0045,
        6,
        darkMetalMat
      )
    );

    // ---------- FRONT STEERING ASSEMBLY (FORK + WHEEL + DROP BARS + GPS + HEADLIGHT) ----------
    const steerPivot = new THREE.Group();
    steerPivot.position.set(STEER_PIVOT_X, STEER_PIVOT_Y, 0);
    steerPivot.rotation.z = HEAD_ANGLE_Z;
    body.add(steerPivot);

    const steerTurn = new THREE.Group();
    steerPivot.add(steerTurn);

    const steerUnTilt = new THREE.Group();
    steerUnTilt.rotation.z = -HEAD_ANGLE_Z;
    steerTurn.add(steerUnTilt);

    // Exact coaxial points along head-tube axis so large steer/shimmy angles have zero eccentric wobble
    const sinH = Math.sin(HEAD_ANGLE_Z);
    const cosH = Math.cos(HEAD_ANGLE_Z);
    const relHeadTop = new THREE.Vector3(-sinH * 0.081, cosH * 0.081, 0);
    const relForkCrown = new THREE.Vector3(sinH * 0.085, -cosH * 0.085, 0);
    const relStemTop = new THREE.Vector3(-sinH * 0.143, cosH * 0.143, 0);
    const relFrontAxleL = new THREE.Vector3(FRONT_X - STEER_PIVOT_X, R_WHEEL - STEER_PIVOT_Y, -0.052);
    const relFrontAxleR = new THREE.Vector3(FRONT_X - STEER_PIVOT_X, R_WHEEL - STEER_PIVOT_Y, 0.052);
    const relBarCenter = new THREE.Vector3(relStemTop.x + 0.102, relStemTop.y + 0.010, 0);

    steerUnTilt.add(
      registerFrame(
        makeTubeBetween(relForkCrown, relFrontAxleL, 0.016, 0.011, tubeSegs, bundle.frameMat, 1.48, 0.62)
      )
    );
    steerUnTilt.add(
      registerFrame(
        makeTubeBetween(relForkCrown, relFrontAxleR, 0.016, 0.011, tubeSegs, bundle.frameMat, 1.48, 0.62)
      )
    );
    steerUnTilt.add(makeTubeBetween(relHeadTop, relStemTop, 0.015, 0.015, tubeSegs, darkMetalMat));
    steerUnTilt.add(makeTubeBetween(relStemTop, relBarCenter, 0.018, 0.016, tubeSegs, darkMetalMat, 1.15, 0.9));

    const dropBar = buildDropHandlebar(isHigh);
    dropBar.position.copy(relBarCenter);
    steerUnTilt.add(dropBar);

    if (isHigh) {
      // Out-front cycling GPS head unit (highly readable in 1st-person & showcase views)
      const gpsMount = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.008, 0.016), darkMetalMat);
      gpsMount.position.set(relBarCenter.x + 0.032, relBarCenter.y + 0.002, 0);
      steerUnTilt.add(gpsMount);

      const gpsBody = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.012, 0.034), darkMetalMat);
      gpsBody.position.set(relBarCenter.x + 0.056, relBarCenter.y + 0.011, 0);
      gpsBody.rotation.z = 0.18;
      steerUnTilt.add(gpsBody);

      const gpsScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.040, 0.028), gpsScreenMat);
      gpsScreen.position.set(relBarCenter.x + 0.057, relBarCenter.y + 0.018, 0);
      gpsScreen.rotation.order = 'ZYX';
      gpsScreen.rotation.x = -Math.PI / 2;
      gpsScreen.rotation.z = 0;
      gpsScreen.rotation.y = -0.18;
      steerUnTilt.add(gpsScreen);

      const frontCaliper = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.030, 0.024), darkMetalMat);
      frontCaliper.position.set(relFrontAxleL.x - 0.048, relFrontAxleL.y + 0.052, -0.034);
      frontCaliper.rotation.z = 0.35;
      steerUnTilt.add(frontCaliper);
    }

    const headlight = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.048, 10), darkMetalMat);
    headlight.rotation.z = Math.PI / 2;
    headlight.position.set(relBarCenter.x + 0.015, relBarCenter.y - 0.025, 0);
    steerUnTilt.add(headlight);

    const headlightLens = new THREE.Mesh(new THREE.CircleGeometry(0.015, 10), headlightMat);
    headlightLens.rotation.y = Math.PI / 2;
    headlightLens.position.set(relBarCenter.x + 0.04, relBarCenter.y - 0.025, 0);
    steerUnTilt.add(headlightLens);

    const frontW = buildWheel(detail, bundle);
    frontW.wheelGroup.position.set(FRONT_X - STEER_PIVOT_X, R_WHEEL - STEER_PIVOT_Y, 0);
    steerUnTilt.add(frontW.wheelGroup);
    frameAccentMeshes.push(frontW.accentRim);

    // Local hood anchor points inside steerUnTilt for exact arm IK tracking
    const hoodLocalL = new THREE.Vector3(relBarCenter.x + 0.085, relBarCenter.y + 0.024, -0.198);
    const hoodLocalR = new THREE.Vector3(relBarCenter.x + 0.085, relBarCenter.y + 0.024, 0.198);

    // ---------- CYCLIST ANATOMY ----------
    const pelvisGroup = new THREE.Group();
    pelvisGroup.position.set(-0.225, 0.965, 0);
    body.add(pelvisGroup);

    const pelvisMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, isHigh ? 16 : 10, 12), bundle.shortsMat);
    pelvisMesh.scale.set(0.95, 0.78, 1.24);
    pelvisGroup.add(pelvisMesh);

    // Torso pivot tilted forward toward handlebars
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0.015, 0.035, 0);
    torsoPivot.rotation.z = -0.76; // lean forward (+X)
    pelvisGroup.add(torsoPivot);

    const torso = new THREE.Mesh(isHigh ? torsoGeoHigh : torsoGeoMap, bundle.jerseyMat);
    torsoPivot.add(torso);

    // Neck & trapezius
    const neckGroup = new THREE.Group();
    neckGroup.position.set(0.005, 0.485, 0);
    neckGroup.rotation.z = 0.28;
    torsoPivot.add(neckGroup);

    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 0.095, 12), skinMat);
    neckMesh.position.y = 0.04;
    neckGroup.add(neckMesh);

    // Sculpted craniofacial head + ears + molded hair + translucent sunglasses + aero helmet
    const head = new THREE.Group();
    head.position.set(0.01, 0.11, 0);
    head.rotation.z = 0.46; // keep eyes looking straight forward (+X)
    neckGroup.add(head);

    const headMesh = new THREE.Mesh(isHigh ? headGeoHigh : headGeoMap, faceBundle.headMat);
    head.add(headMesh);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), skinMat);
      ear.scale.set(0.65, 1.18, 0.42);
      ear.position.set(-0.008, 0.012, side * 0.078);
      head.add(ear);
    }

    // Molded hair at occipital nape & temples under helmet
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.081, 14, 10), hairMat);
    hair.scale.set(0.96, 0.82, 0.88);
    hair.position.set(-0.022, 0.032, 0);
    head.add(hair);

    // Translucent sport cycling wrap-around sunglasses (eyes & brows visible behind shield)
    const glasses = new THREE.Group();
    glasses.position.set(0.014, 0.020, 0);
    head.add(glasses);

    const visorLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.091, 0.091, 0.032, 20, 1, true, Math.PI * 0.15, Math.PI * 0.70),
      glassesLensMat
    );
    visorLens.renderOrder = 2;
    glasses.add(visorLens);

    const browBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0925, 0.0925, 0.0055, 20, 1, true, Math.PI * 0.13, Math.PI * 0.74),
      glassesFrameMat
    );
    browBar.position.y = 0.017;
    glasses.add(browBar);

    const noseBridgeClip = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.014, 0.012), glassesFrameMat);
    noseBridgeClip.position.set(0.088, -0.005, 0);
    glasses.add(noseBridgeClip);

    for (const side of [-1, 1]) {
      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.0055, 0.0045), glassesFrameMat);
      temple.position.set(-0.015, 0.014, side * 0.081);
      glasses.add(temple);
    }

    // Aerodynamic Helmet
    const helmet = new THREE.Group();
    helmet.position.set(-0.004, 0.055, 0);
    helmet.rotation.z = 0.05;
    head.add(helmet);

    const helmetShell = new THREE.Mesh(isHigh ? helmetGeoHigh : helmetGeoMap, bundle.helmetMat);
    helmet.add(helmetShell);

    // Recessed dark vent slots on brow & crown
    for (const side of [-1, 0, 1]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.012, 0.018), darkMetalMat);
      vent.position.set(0.082, 0.052, side * 0.034);
      vent.rotation.z = -0.5;
      helmet.add(vent);
    }

    // Y-shaped chin straps hugging face
    for (const side of [-1, 1]) {
      const strapF = makeTubeBetween(
        new THREE.Vector3(0.025, 0.0, side * 0.084),
        new THREE.Vector3(0.022, -0.095, side * 0.042),
        0.004,
        0.004,
        6,
        darkMetalMat
      );
      helmet.add(strapF);
      const strapR = makeTubeBetween(
        new THREE.Vector3(-0.038, -0.004, side * 0.082),
        new THREE.Vector3(0.022, -0.095, side * 0.042),
        0.004,
        0.004,
        6,
        darkMetalMat
      );
      helmet.add(strapR);
    }
    const chinStrap = makeTubeBetween(
      new THREE.Vector3(0.022, -0.095, -0.042),
      new THREE.Vector3(0.022, -0.095, 0.042),
      0.0045,
      0.0045,
      6,
      darkMetalMat
    );
    helmet.add(chinStrap);

    // ---------- ARMS (2-BONE IK TO HANDLEBAR HOODS) ----------
    const L_UPPER_ARM = 0.295;
    const L_FOREARM = 0.275;

    function buildArm(side) {
      const shoulderLocal = new THREE.Vector3(0.015, 0.435, side * 0.178);

      const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), bundle.sleeveMat);
      shoulderCap.position.copy(shoulderLocal);
      torsoPivot.add(shoulderCap);

      const upperGroup = new THREE.Group();
      body.add(upperGroup);
      // Built along 0..L_UPPER_ARM from elbow (y=0) to shoulder (y=L_UPPER_ARM)
      const sleeveLen = L_UPPER_ARM * 0.56;
      const sleeveMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.046, 0.039, sleeveLen, isHigh ? 12 : 8),
        bundle.sleeveMat
      );
      sleeveMesh.position.y = L_UPPER_ARM - sleeveLen * 0.5;
      upperGroup.add(sleeveMesh);

      const cuffMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0395, 0.0395, 0.016, isHigh ? 12 : 8),
        bundle.sleeveCuffMat
      );
      cuffMesh.position.y = L_UPPER_ARM - sleeveLen;
      upperGroup.add(cuffMesh);

      const bicepSkin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.030, L_UPPER_ARM - sleeveLen + 0.01, isHigh ? 12 : 8),
        skinMat
      );
      bicepSkin.position.y = (L_UPPER_ARM - sleeveLen) * 0.5;
      upperGroup.add(bicepSkin);

      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.031, 8, 8), skinMat);
      upperGroup.add(elbow);

      const foreGroup = new THREE.Group();
      body.add(foreGroup);
      const forearmMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.030, 0.023, L_FOREARM - 0.035, isHigh ? 12 : 8),
        skinMat
      );
      forearmMesh.position.y = 0.035 + (L_FOREARM - 0.035) * 0.5;
      foreGroup.add(forearmMesh);

      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.062, 0.032), gloveMat);
      glove.position.set(0.004, 0.015, 0);
      foreGroup.add(glove);

      return { side, shoulderLocal, shoulderCap, sleeveMesh, cuffMesh, upperGroup, foreGroup };
    }

    const armL = buildArm(-1);
    const armR = buildArm(1);

    // ---------- LEGS (2-BONE IK + ANKLING TO PEDALS) ----------
    const L_THIGH = 0.405;
    const L_CALF = 0.395;

    function buildLeg(side) {
      const hipLocal = new THREE.Vector3(0.0, -0.025, side * 0.095);

      // Thigh group oriented from knee (y=0) to hip (y=L_THIGH)
      const thighGroup = new THREE.Group();
      body.add(thighGroup);

      const shortsLen = L_THIGH * 0.66;
      const thighShorts = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.056, shortsLen, isHigh ? 14 : 10),
        bundle.shortsMat
      );
      thighShorts.position.y = L_THIGH - shortsLen * 0.5;
      thighGroup.add(thighShorts);

      const gripperBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.057, 0.055, 0.022, isHigh ? 14 : 10),
        bundle.sleeveCuffMat
      );
      gripperBand.position.y = L_THIGH - shortsLen;
      thighGroup.add(gripperBand);

      const thighSkin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.043, L_THIGH - shortsLen + 0.01, isHigh ? 12 : 8),
        skinMat
      );
      thighSkin.position.y = (L_THIGH - shortsLen) * 0.5;
      thighGroup.add(thighSkin);

      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), skinMat);
      thighGroup.add(knee);

      // Calf group oriented from ankle (y=0) to knee (y=L_CALF)
      const calfGroup = new THREE.Group();
      body.add(calfGroup);

      const calfSkin = new THREE.Mesh(isHigh ? calfGeoHigh : calfGeoMap, skinMat);
      calfGroup.add(calfSkin);

      // Mid-calf cycling sock sleeve over lower 50% of calf
      const sockMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.029, 0.20, isHigh ? 14 : 8),
        bundle.sockMat
      );
      sockMesh.position.y = 0.105;
      calfGroup.add(sockMesh);

      // Road cycling shoe + sole at pedal
      const shoeGroup = new THREE.Group();
      body.add(shoeGroup);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.016, 0.076), shoeSoleMat);
      sole.position.set(0.032, -0.026, 0);
      shoeGroup.add(sole);

      const upper = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 8), shoeUpperMat);
      upper.scale.set(2.25, 0.62, 0.82);
      upper.position.set(0.035, -0.004, 0);
      shoeGroup.add(upper);

      const heelCup = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), bundle.frameAccentMat);
      heelCup.scale.set(0.95, 0.95, 0.92);
      heelCup.position.set(-0.052, 0.002, 0);
      shoeGroup.add(heelCup);

      const pedalBody = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.014, 0.068), darkMetalMat);
      pedalBody.position.set(0.0, -0.038, 0);
      shoeGroup.add(pedalBody);

      return { side, hipLocal, thighShorts, gripperBand, sockMesh, heelCup, thighGroup, calfGroup, shoeGroup };
    }

    const legL = buildLeg(-1);
    const legR = buildLeg(1);

    // Enable cast/receive shadows selectively (skip sub-2cm micro-parts like 1.8mm spokes/straps to save ~380 mobile shadow draw calls!)
    if (isHigh) {
      lean.traverse((obj) => {
        if (obj.isMesh && obj !== shadow) {
          if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
          const r = obj.geometry.boundingSphere?.radius ?? 0.1;
          obj.castShadow = r >= 0.032;
          obj.receiveShadow = r >= 0.025;
        }
      });
    }

    // Reusable temporary vectors for zero-allocation pose()
    const _hipW = new THREE.Vector3();
    const _kneeW = new THREE.Vector3();
    const _ankleW = new THREE.Vector3();
    const _shW = new THREE.Vector3();
    const _elW = new THREE.Vector3();
    const _hoodW = new THREE.Vector3();

    function updateLeg(leg, phase, sprintAmt, kneeOutAmt = 0) {
      // Pedal orbits BB clockwise (toward +X at top)
      const pedX = BB_X + CRANK_LEN * Math.sin(phase);
      const pedY = BB_Y + CRANK_LEN * Math.cos(phase);
      const pedZ = leg.side * 0.088;

      // Natural road ankling: heel drops slightly over top, toes point down through bottom
      const ankleAngle = -0.18 + 0.16 * Math.sin(phase + 0.4) - 0.12 * sprintAmt;
      const ankleX = pedX - 0.048 * Math.cos(ankleAngle);
      const ankleY = pedY + 0.038 + 0.032 * Math.sin(ankleAngle);

      _hipW.copy(leg.hipLocal).add(pelvisGroup.position);
      const [kx, ky] = solveIK2D(_hipW.x, _hipW.y, ankleX, ankleY, L_THIGH, L_CALF, 1);

      _kneeW.set(kx, ky, leg.side * (0.094 + kneeOutAmt));
      _ankleW.set(ankleX, ankleY, pedZ);

      aimLimbFromBottom(leg.thighGroup, _kneeW, _hipW);
      aimLimbFromBottom(leg.calfGroup, _ankleW, _kneeW);

      leg.shoeGroup.position.set(pedX, pedY + 0.038, pedZ);
      leg.shoeGroup.rotation.z = ankleAngle;
    }

    function updateArm(arm, hoodLocal, braceAmt = 0) {
      // World-in-body coordinates for shoulder and handlebar hood
      _shW.copy(arm.shoulderLocal).applyMatrix4(torsoPivot.matrix);
      _shW.add(pelvisGroup.position);

      _hoodW.copy(hoodLocal);
      steerUnTilt.updateMatrix();
      steerTurn.updateMatrix();
      steerPivot.updateMatrix();
      _hoodW.applyMatrix4(steerUnTilt.matrix).applyMatrix4(steerTurn.matrix).applyMatrix4(steerPivot.matrix);

      const [ex, ey] = solveIK2D(_shW.x, _shW.y, _hoodW.x, _hoodW.y, L_UPPER_ARM, L_FOREARM, -1);
      // Athletic road-cycling elbow flare + shock-absorption bend during impacts
      const elbowFlare = arm.side * (0.034 + 0.058 * braceAmt);
      _elW.set(ex - 0.018 * braceAmt, ey - 0.016 * braceAmt, (_shW.z + _hoodW.z) * 0.52 + elbowFlare);

      aimLimbFromBottom(arm.upperGroup, _elW, _shW);
      aimLimbFromBottom(arm.foreGroup, _hoodW, _elW);
    }

    function pose(crank, wheel, { sprint = 0, steer = 0, speed = 0, impact = null } = {}) {
      const s = Math.max(0, Math.min(1, sprint));
      // Normalize m/s race speeds (> 2.0) and normalized showcase/map speeds (0..1.5) uniformly
      const spd = speed > 2.0 ? Math.min(1.4, speed / 11.5) : Math.max(0, Math.min(1.4, speed));

      // Rotate wheels & crankset
      frontW.wheelGroup.rotation.z = -wheel;
      rearW.wheelGroup.rotation.z = -wheel;
      crankGroup.rotation.z = -crank;

      // Impact channels default cleanly to 0 when not colliding
      const pitchJolt = impact ? impact.pitch || 0 : 0;
      const frameRoll = impact ? impact.frameRoll || 0 : 0;
      const frameYaw = impact ? impact.frameYaw || 0 : 0;
      const barShimmy = impact ? impact.barShimmy || 0 : 0;
      const pelvisShiftX = impact ? impact.pelvisShiftX || 0 : 0;
      const pelvisShiftY = impact ? impact.pelvisShiftY || 0 : 0;
      const pelvisShiftZ = impact ? impact.pelvisShiftZ || 0 : 0;
      const torsoPitch = impact ? impact.torsoPitch || 0 : 0;
      const torsoRoll = impact ? impact.torsoRoll || 0 : 0;
      const torsoYaw = impact ? impact.torsoYaw || 0 : 0;
      const headPitch = impact ? impact.headPitch || 0 : 0;
      const headYaw = impact ? impact.headYaw || 0 : 0;
      const headRoll = impact ? impact.headRoll || 0 : 0;
      const elbowBrace = impact ? Math.max(0, Math.min(1.2, impact.elbowBrace || 0)) : 0;
      const kneeOutL = impact ? Math.max(0, impact.kneeOutL || 0) : 0;
      const kneeOutR = impact ? Math.max(0, impact.kneeOutR || 0) : 0;

      // Steer front fork/bars cleanly around coaxial head-tube axis + impact handlebar shimmy
      steerTurn.rotation.y = Math.max(-0.78, Math.min(0.78, steer * 0.48 + barShimmy));

      // Standing sprint posture + subtle cadence rhythm
      const bob = Math.sin(crank * 2) * (0.008 * spd + 0.018 * s);
      const sway = Math.sin(crank) * (0.018 * spd + 0.055 * s);

      // Pitch/yaw/roll chassis around the front tire contact patch (FRONT_X, 0, 0) so front wheel stays 100% planted
      if (Math.abs(pitchJolt) > 1e-4 || Math.abs(frameYaw) > 1e-4) {
        body.rotation.set(sway * 0.7 + frameRoll, frameYaw, -pitchJolt);
        _v1.set(FRONT_X, 0, 0).applyEuler(body.rotation);
        body.position.set(FRONT_X - _v1.x, -_v1.y, -_v1.z);
      } else {
        body.position.set(0, 0, 0);
        body.rotation.set(sway * 0.7 + frameRoll, 0, 0);
      }

      pelvisGroup.position.set(
        -0.225 + 0.085 * s + pelvisShiftX,
        0.965 + 0.078 * s + bob + pelvisShiftY,
        pelvisShiftZ
      );

      torsoPivot.rotation.set(
        torsoRoll,
        -sway * 0.65 + torsoYaw,
        -0.76 - 0.14 * s + Math.sin(crank * 2) * 0.025 * spd + torsoPitch
      );
      neckGroup.rotation.set(headRoll * 0.45, headYaw * 0.45, 0.28 + headPitch * 0.4);
      head.rotation.set(headRoll * 0.55, headYaw * 0.55, 0.46 + 0.12 * s + headPitch * 0.6);

      torsoPivot.updateMatrix();

      updateLeg(legR, crank, s, kneeOutR);
      updateLeg(legL, crank + Math.PI, s, kneeOutL);
      updateArm(armL, hoodLocalL, elbowBrace);
      updateArm(armR, hoodLocalR, elbowBrace);
    }

    function setClub(nextClub) {
      if (!nextClub || nextClub === activeClub) return;
      activeClub = nextClub;
      bundle = getClubBundle(nextClub);

      torso.material = bundle.jerseyMat;
      helmetShell.material = bundle.helmetMat;
      pelvisMesh.material = bundle.shortsMat;
      bottleMesh.material = bundle.bottleMat;

      frameMeshes.forEach((m) => {
        m.material = bundle.frameMat;
      });
      frameAccentMeshes.forEach((m) => {
        m.material = bundle.frameAccentMat;
      });
      for (const arm of [armL, armR]) {
        arm.shoulderCap.material = bundle.sleeveMat;
        arm.sleeveMesh.material = bundle.sleeveMat;
        arm.cuffMesh.material = bundle.sleeveCuffMat;
      }
      for (const leg of [legL, legR]) {
        leg.thighShorts.material = bundle.shortsMat;
        leg.gripperBand.material = bundle.sleeveCuffMat;
        leg.sockMesh.material = bundle.sockMat;
        leg.heelCup.material = bundle.frameAccentMat;
      }
    }

    function setSkin(idx) {
      const resolved = ((idx % SKINS.length) + SKINS.length) % SKINS.length;
      skinMat.color.set(SKINS[resolved]);
      headMesh.material = createFaceMaterials(SKINS[resolved], resolved).headMat;
    }

    // Initial neutral pose
    pose(0.4, 0, { sprint: 0, steer: 0, speed: 0 });

    return {
      root,
      lean,
      body,
      shadow,
      head,
      helmet,
      torso,
      pose,
      setClub,
      setSkin,
      get club() {
        return activeClub;
      },
    };
  }

  function setTheme(isDark) {
    shadowMat.opacity = isDark ? 0.62 : 0.85;
  }

  function dispose() {
    for (const geo of sharedGeos) geo.dispose();
    for (const mat of sharedMats) {
      mat.map?.dispose?.();
      mat.dispose();
    }
    for (const bundle of clubBundleCache.values()) {
      for (const key of [
        'jerseyMat',
        'helmetMat',
        'shortsMat',
        'sockMat',
        'frameMat',
        'frameAccentMat',
        'sleeveMat',
        'sleeveCuffMat',
        'bottleMat',
      ]) {
        const m = bundle[key];
        if (!m) continue;
        m.map?.dispose?.();
        m.dispose?.();
      }
    }
    clubBundleCache.clear();
  }

  void renderer;
  return { makeRider, setTheme, shadowMat, dispose };
}
