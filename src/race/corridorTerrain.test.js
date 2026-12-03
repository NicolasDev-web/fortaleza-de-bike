import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Vector3 } from 'three';
import { dec } from '../data/networkData.js';
import { OFFSHORE_Y, OFFSHORE_Z, createCorridorTerrain, makeStripGeometry } from './corridorTerrain.js';
import { ROAD_HALF_WIDTH } from './racePhysics.js';
import { buildBeiraMarCircuit } from './routeBuilder.js';

const data = JSON.parse(readFileSync(new URL('../../public/data/dados.json', import.meta.url), 'utf8'));
const circuit = buildBeiraMarCircuit({
  segs: data.seg.map((segment) => ({ ll: dec(segment[1]) })),
  bairros: [],
  est: [],
});
const { samples } = circuit;
const centerX = circuit.sampleAtS(circuit.length / 2).pos.x;
const terrain = createCorridorTerrain(samples, ROAD_HALF_WIDTH, centerX);

function assertIncreasingX(edge) {
  for (let i = 1; i < edge.length; i++) {
    assert.ok(edge[i].x > edge[i - 1].x, `edge reverses at sample ${i}`);
  }
}

function assertUpwardTriangles(geometry) {
  const positions = geometry.getAttribute('position');
  const { array: indices } = geometry.getIndex();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    a.fromBufferAttribute(positions, indices[i]);
    b.fromBufferAttribute(positions, indices[i + 1]).sub(a);
    c.fromBufferAttribute(positions, indices[i + 2]).sub(a);
    assert.ok(b.cross(c).y > 0, `triangle ${i / 3} folds or degenerates`);
  }
  geometry.dispose();
}

function zAtX(edge, x) {
  const i = edge.findIndex((point) => point.x >= x);
  if (edge[i].x === x) return edge[i].z;
  const a = edge[i - 1];
  const b = edge[i];
  return a.z + (b.z - a.z) * (x - a.x) / (b.x - a.x);
}

test('the Beira-Mar esplanade stays outside the road through the Aterrinho bend', () => {
  const roadEdge = samples.map(terrain.southRoadEdge);
  const walkEdge = samples.map(terrain.southWalkEdge);
  assertIncreasingX(roadEdge);
  assertIncreasingX(walkEdge);
  const startX = Math.max(roadEdge[0].x, walkEdge[0].x);
  const endX = Math.min(roadEdge.at(-1).x, walkEdge.at(-1).x);
  for (const { x } of [...roadEdge, ...walkEdge]) {
    if (x < startX || x > endX) continue;
    assert.ok(zAtX(walkEdge, x) > zAtX(roadEdge, x), `south surface crosses the road at x=${x}`);
  }
  assertUpwardTriangles(makeStripGeometry(samples, terrain.southRoadEdge, terrain.southWalkEdge, 0.09, 0.09, 0.18));
  assertUpwardTriangles(makeStripGeometry(samples, terrain.southWalkEdge, terrain.esplanadeEdge, 0.02, 0.02, 0.03));
});

test('the coastal strips face upward and extend past both ends of the track', () => {
  const { coast, offshoreEdge, shoreEdge } = terrain;
  assertIncreasingX(coast);
  assert.ok(coast[0].x < circuit.bounds.minX);
  assert.ok(coast.at(-1).x > circuit.bounds.maxX);
  const sea = shoreEdge(1.4);
  const wetSand = shoreEdge(7.25);
  assertUpwardTriangles(makeStripGeometry(coast, offshoreEdge, sea, OFFSHORE_Y, -0.18, 0.014));
  assertUpwardTriangles(makeStripGeometry(coast, sea, wetSand, -0.18, -0.03, 0.04));
  assertUpwardTriangles(makeStripGeometry(coast, wetSand, (section) => section, -0.03, 0.05, 0.045));
  assert.equal(offshoreEdge(coast[0]).z, OFFSHORE_Z);
  assert.equal(offshoreEdge(coast.at(-1)).z, OFFSHORE_Z);
});
