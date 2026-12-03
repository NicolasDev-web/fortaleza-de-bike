import * as THREE from 'three';

export const OFFSHORE_Z = -650;
export const OFFSHORE_Y = 1.8;
export const TERRAIN_PLANE_WIDTH = 14000;

const SOUTH_WALK_WIDTH = 4.2;
const ESPLANADE_OFFSET = 135;

function offsetPoint(sample, offset) {
  return {
    x: sample.pos.x + sample.right.x * offset,
    z: sample.pos.z + sample.right.z * offset,
  };
}

export function makeStripGeometry(samples, leftEdge, rightEdge, yLeft, yRight, uvScale, condition) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (condition && !condition(a, b, i)) continue;

    const aL = leftEdge(a, i);
    const aR = rightEdge(a, i);
    const bL = leftEdge(b, i + 1);
    const bR = rightEdge(b, i + 1);
    const base = positions.length / 3;
    positions.push(aL.x, yLeft, aL.z, aR.x, yRight, aR.z, bL.x, yLeft, bL.z, bR.x, yRight, bR.z);
    uvs.push(0, a.s * uvScale, 1, a.s * uvScale, 0, b.s * uvScale, 1, b.s * uvScale);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeRibbonGeometry(samples, leftOffset, rightOffset, yLeft, yRight, uvScale, condition) {
  const getLeft = typeof leftOffset === 'function' ? leftOffset : () => leftOffset;
  const getRight = typeof rightOffset === 'function' ? rightOffset : () => rightOffset;
  return makeStripGeometry(
    samples,
    (sample) => offsetPoint(sample, getLeft(sample)),
    (sample) => offsetPoint(sample, getRight(sample)),
    yLeft,
    yRight,
    uvScale,
    condition
  );
}

export function createCorridorTerrain(samples, roadHalfWidth, centerX) {
  const southWalkEdge = samples.map((sample) => offsetPoint(sample, roadHalfWidth + SOUTH_WALK_WIDTH));
  // The outer edge briefly reverses in the tight Aterrinho bend. Share the smoothed
  // vertex with the sidewalk so neither ribbon folds or opens a gap at the join.
  for (let i = 1; i < southWalkEdge.length - 1; i++) {
    const prev = southWalkEdge[i - 1];
    const next = southWalkEdge[i + 1];
    if (southWalkEdge[i].x > prev.x || next.x <= prev.x) continue;
    southWalkEdge[i] = { x: (prev.x + next.x) * 0.5, z: (prev.z + next.z) * 0.5 };
  }

  // Extend the beach and sea past the playable track. The lobby camera looks
  // back along the route and the two horizon surfaces share the same far edge.
  const coast = samples.map((sample) => ({
    ...offsetPoint(sample, -(roadHalfWidth + sample.promenadeWidth)),
    s: sample.s,
    beachWidth: sample.beachWidth,
  }));
  const first = coast[0];
  const last = coast[coast.length - 1];
  const startX = centerX - TERRAIN_PLANE_WIDTH / 2;
  const endX = centerX + TERRAIN_PLANE_WIDTH / 2;
  coast.unshift({ ...first, x: startX, s: first.s + startX - first.x });
  coast.push({ ...last, x: endX, s: last.s + endX - last.x });

  return {
    southRoadEdge: (sample) => offsetPoint(sample, roadHalfWidth),
    southWalkEdge: (_, index) => southWalkEdge[index],
    esplanadeEdge: (_, index) => {
      const edge = southWalkEdge[index];
      return { x: edge.x, z: edge.z + ESPLANADE_OFFSET - roadHalfWidth - SOUTH_WALK_WIDTH };
    },
    coast,
    shoreEdge: (offset) => (section) => ({
      x: section.x,
      z: section.z - section.beachWidth + offset,
    }),
    offshoreEdge: (section) => ({ x: section.x, z: OFFSHORE_Z }),
  };
}
