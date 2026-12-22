// The barber chair: 42 separate pieces, in metres, y up, facing +z.
import * as THREE from '../vendor/three/three.module.js';
import { RoundedBoxGeometry } from '../vendor/three/addons/geometries/RoundedBoxGeometry.js';
import { PANELS, outline, inset } from './leather.js';

const V = (...a) => new THREE.Vector3(...a);
const HALF = Math.PI / 2;

// Pressed metal is never dead flat. Leaning the normals out a little lets reflections sweep across a plate.
function domed(g) {
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(V()), size = g.boundingBox.getSize(V()), { position: p, normal: n } = g.attributes, v = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c).divide(size).multiplyScalar(0.32).add(V().fromBufferAttribute(n, i)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

const box = (w, h, d, r = 0.008) => domed(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)));

function tube(points, r = 0.009, curved = false) {
  let curve;
  if (curved) curve = new THREE.CatmullRomCurve3(points.map(p => V(...p)));
  else {
    curve = new THREE.CurvePath();
    for (let i = 1; i < points.length; i++) curve.add(new THREE.LineCurve3(V(...points[i - 1]), V(...points[i])));
  }
  return new THREE.TubeGeometry(curve, curved ? 40 : points.length * 12, r, 18, false);
}

// Side silhouette drawn as (z, y), extruded across x and centred.
function side(draw, w, bevel) {
  const s = new THREE.Shape();
  draw(s);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: w - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 24,
  });
  g.translate(0, 0, bevel - w / 2);
  g.rotateY(-HALF);
  return domed(g);
}

function indexed(position, uv, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * A stuffed cushion over a panel's outline, facing +z from z = 0 to `depth`, y from 0 to h.
 * The front rises about `puff` above its sewn edge, a little more in the middle; `r` is how round the edge is.
 */
function cushion(panel, depth, r, puff) {
  const edge = outline(panel), n = edge.length, rings = [];
  const top = depth - puff, centre = V(0, panel.h / 2, 0), inner = inset(edge, r);
  const at = (points, z) => points.map(p => V(p.x, p.y, z));
  const cos = k => 1 - Math.cos(k * HALF), sin = k => Math.sin(k * HALF);
  rings.push(edge.map(() => centre.clone()), at(inset(edge, r * 0.6), 0));
  for (let i = 1; i <= 3; i++) rings.push(at(inset(edge, r * 0.6 * (1 - sin(i / 3))), r * 0.6 * cos(i / 3)));
  for (let i = 0; i <= 7; i++) rings.push(at(inset(edge, r * cos(i / 7)), top - r + r * sin(i / 7)));
  for (let i = 1; i <= 20; i++) {
    const t = 1 - (i / 20) ** 1.4;
    rings.push(inner.map(p => {
      const q = V(p.x * t, centre.y + (p.y - centre.y) * t, 0);
      let d = 1;
      for (let k = 0; k < n; k++) d = Math.min(d, Math.hypot(inner[k].x - q.x, inner[k].y - q.y));
      const sag = 0.12 * Math.sin(q.x * 31 + 1) * Math.sin(q.y * 23 + 2);
      const crown = 0.8 * (1 - (q.x / panel.w1) ** 2) * (1 - (2 * q.y / panel.h - 1) ** 2);
      q.z = top + puff * ((1 - Math.exp(-d / (puff * 3.2))) * (1 + sag) + Math.max(0, crown));
      return q;
    }));
  }
  const w = 2 * Math.max(panel.w0, panel.w1), position = [], uv = [], index = [];
  rings.flat().forEach(p => { position.push(p.x, p.y, p.z); uv.push(p.x / w + 0.5, p.y / panel.h); });
  for (let j = 0; j < rings.length - 1; j++) for (let k = 0; k < n; k++) {
    const a = j * n + k, b = j * n + (k + 1) % n;
    index.push(a, b, a + n, b, b + n, a + n);
  }
  return indexed(position, uv, index);
}

// Welt cord lying on a cushion's edge.
function piping(panel, depth, r, puff, radius) {
  const points = inset(outline(panel), r * 0.29).map(p => V(p.x, p.y, depth - puff - r * 0.29 + radius * 0.35));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.2), 200, radius, 8, true);
}

/** The seat: its side profile swept across x, rounded and sewn at both sides, folding down the front. */
function seatGeometry(w, r, puff) {
  const s = new THREE.Shape();
  s.moveTo(-0.25, 0.5);
  s.lineTo(-0.25, 0.575);
  s.quadraticCurveTo(-0.24, 0.6, -0.2, 0.6);
  for (let i = 1; i <= 14; i++) s.lineTo(-0.2 + 0.43 * i / 14, 0.6 + 0.015 * i / 14);
  s.quadraticCurveTo(0.355, 0.62, 0.35, 0.5);
  s.quadraticCurveTo(0.345, 0.43, 0.3, 0.43);
  s.lineTo(0.27, 0.5);
  const profile = s.getPoints(14).filter((p, i, all) => !i || p.distanceTo(all[i - 1]) > 1e-6);
  const n = profile.length;
  const normals = profile.map((p, i) => {
    const t = profile[(i + 1) % n].clone().sub(profile[(i + n - 1) % n]).normalize();
    return new THREE.Vector2(-t.y, t.x);
  });
  const along = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + profile[i].distanceTo(profile[i - 1]));
  const covered = along[n - 2], round = 7, inner = 26, columns = [];
  for (let i = 0; i <= round; i++) columns.push([-w / 2 + r * (1 - Math.cos(i / round * HALF)), r * (1 - Math.sin(i / round * HALF))]);
  for (let i = 1; i < inner; i++) columns.push([-(w / 2 - r) * Math.cos(Math.PI * i / inner), 0]);
  for (let i = round; i >= 0; i--) columns.push([w / 2 - r * (1 - Math.cos(i / round * HALF)), r * (1 - Math.sin(i / round * HALF))]);

  const point = (i, [x, drop]) => {
    const d = w / 2 - r - Math.abs(x), v = along[i] / covered;
    const rise = d > 0 && v < 1 ? puff * (1 - Math.exp(-d / 0.035) + 0.8 * (1 - (2 * x / w) ** 2)) * Math.min(1, v * 6, (1 - v) * 6) : 0;
    const dip = d > 0 ? 0.007 * Math.exp(-(((v - 0.4) / 0.17) ** 2)) * Math.exp(-(((Math.abs(x) - 0.09) / 0.08) ** 2)) : 0;
    const o = rise - dip - drop;
    return V(x, profile[i].y + normals[i].y * o, profile[i].x + normals[i].x * o);
  };
  const position = [], uv = [], index = [], m = columns.length;
  for (let i = 0; i <= n; i++) for (const c of columns) {
    position.push(...point(i % n, c));
    uv.push(c[0] / w + 0.5, i === n ? 1.2 : along[i] / covered);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) {
    const a = i * m + j;
    index.push(a, a + m, a + 1, a + m, a + m + 1, a + 1);
  }
  for (const c of [columns[0], columns[m - 1]]) {
    const first = position.length / 3, ring = profile.map((_, i) => point(i, c));
    ring.forEach(p => { position.push(...p); uv.push((p.z + 0.35) / 0.8, (p.y + 0.11) / 0.8); });
    const flat = ring.map(p => new THREE.Vector2(p.z, p.y));
    const cw = THREE.ShapeUtils.isClockWise(flat);
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(flat, [])) {
      index.push(first + a, ...((c[0] > 0) !== cw ? [first + b, first + d] : [first + d, first + b]));
    }
  }
  const cord = x => {
    const points = profile.slice(0, n - 1).map((p, i) => {
      const o = -r * 0.29 + 0.0015;
      return V(x * (w / 2 - r * 0.29), p.y + normals[i].y * o, p.x + normals[i].x * o);
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.2), 110, 0.004, 8, false);
  };
  return { body: indexed(position, uv, index), cords: [cord(-1), cord(1)] };
}

export function buildChair(M) {
  const root = new THREE.Group(), parts = [];
  const mesh = (geometry, material, position, rotation) => {
    const o = new THREE.Mesh(geometry, material);
    if (position) o.position.set(...position);
    if (rotation) o.rotation.set(...rotation);
    return o;
  };
  // Each part turns and travels about its own centre.
  const add = (name, meshes, dir, start, end, spin = 0) => {
    const group = new THREE.Group(), box = new THREE.Box3();
    for (const m of meshes) {
      m.updateMatrix();
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrix));
    }
    const home = box.getCenter(V());
    for (const m of meshes) { m.position.sub(home); group.add(m); }
    box.translate(home.clone().negate());
    group.position.copy(home);
    root.add(group);
    parts.push({ name, group, home, dir: V(...dir), start, end, spin, box });
  };
  const bolt = (x, y, z) => mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 16), M.brushed, [x, y, z], [0, 0, HALF]);
  const lathe = points => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), 72);
  const sides = [['l', -1], ['r', 1]];

  // Base
  add('base', [mesh(lathe([[0, 0.018], [0.345, 0.018], [0.352, 0.026], [0.33, 0.034], [0.27, 0.043], [0.262, 0.056], [0.2, 0.07], [0.192, 0.085], [0.13, 0.104], [0.122, 0.12], [0.075, 0.135], [0, 0.135]]), M.chrome)], [0, -0.64, 0], 0.5, 1);
  add('base-ring', [mesh(new THREE.TorusGeometry(0.352, 0.017, 14, 80), M.rubber, [0, 0.018, 0], [HALF, 0, 0])], [0, -0.8, 0], 0.55, 1);
  add('column', [mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.24, 40), M.chrome, [0, 0.25, 0]), mesh(new THREE.CylinderGeometry(0.066, 0.07, 0.03, 40), M.brushed, [0, 0.145, 0])], [0, -0.4, 0], 0.45, 0.95);
  add('piston', [mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.12, 40), M.brushed, [0, 0.41, 0])], [0, -0.13, 0], 0.42, 0.9);
  add('pedal', [mesh(tube([[0.04, 0.3, 0], [0.12, 0.31, -0.01], [0.2, 0.335, -0.03], [0.23, 0.335, -0.03]], 0.009, true), M.chrome), mesh(new THREE.CapsuleGeometry(0.014, 0.11, 6, 14), M.rubber, [0.235, 0.335, 0.02], [HALF, 0, 0])], [0.5, -0.12, 0.1], 0.35, 0.85, 0.5);

  // Seat shell: white sides with a chrome edge that wraps under the front
  const shell = s => {
    s.moveTo(-0.29, 0.5);
    s.lineTo(0.29, 0.545);
    s.quadraticCurveTo(0.345, 0.47, 0.27, 0.41);
    s.lineTo(-0.24, 0.395);
    s.quadraticCurveTo(-0.29, 0.4, -0.29, 0.5);
  };
  const edge = new THREE.Shape();
  shell(edge);
  const rim = edge.getPoints(16).map(q => [0, q.y, q.x]);
  for (const [s, x] of sides) {
    add(`shell-${s}`, [mesh(side(shell, 0.03, 0.006), M.white, [x * 0.275, 0, 0])], [x * 0.38, -0.02, 0], 0.34, 0.8, x * 0.5);
    add(`rim-${s}`, [mesh(tube(rim, 0.0105), M.chrome, [x * 0.29, 0, 0])], [x * 0.58, -0.04, 0.05], 0.32, 0.8, x * 0.5);
  }
  add('seat-pan', [mesh(side(s => { s.moveTo(-0.26, 0.42); s.lineTo(0.27, 0.425); s.lineTo(0.27, 0.41); s.lineTo(-0.24, 0.395); }, 0.53, 0.004), M.brushed), mesh(box(0.545, 0.02, 0.03), M.chrome, [0, 0.425, 0.29])], [0, -0.05, 0], 0.4, 0.85);

  // Cushions
  const seat = seatGeometry(0.525, 0.02, 0.012);
  add('seat', [mesh(seat.body, M.seat), ...seat.cords.map(g => mesh(g, M.piping))], [0, 0.16, 0.1], 0.2, 0.65, 0.12);
  const tilt = -0.19;
  const onBack = (y, z) => [0, 0.61 + y * Math.cos(tilt) - z * Math.sin(tilt), -0.27 + y * Math.sin(tilt) + z * Math.cos(tilt)];
  const back = [PANELS.back, 0.092, 0.022, 0.018];
  add('back', [mesh(cushion(...back), M.back, onBack(0, 0), [tilt, 0, 0]), mesh(piping(...back, 0.004), M.piping, onBack(0, 0), [tilt, 0, 0])], [0, 0.34, -0.12], 0.06, 0.45, -0.2);
  const rear = [{ ...PANELS.back, w0: 0.215, w1: 0.222, h: 0.57 }, 0.036, 0.014, 0.008];
  add('back-shell', [mesh(cushion(...rear), M.back, onBack(0.015, 0), [tilt, Math.PI, 0])], [0, 0.3, -0.55], 0.1, 0.5, -0.2);
  const head = [PANELS.headrest, 0.05, 0.014, 0.012];
  add('headrest', [mesh(cushion(...head), M.headrest, onBack(0.475, 0.072), [tilt, 0, 0]), mesh(piping(...head, 0.0035), M.piping, onBack(0.475, 0.072), [tilt, 0, 0])], [0, 0.52, 0.12], 0, 0.36, 0.3);
  add('back-bar', [mesh(box(0.44, 0.03, 0.03), M.chrome, [0, 0.585, -0.26])], [0, 0.08, -0.4], 0.15, 0.6);

  // Arms
  const arm = [PANELS.armPad, 0.052, 0.012, 0.006];
  const pad = [PANELS.sidePad, 0.028, 0.008, 0.006];
  for (const [s, x] of sides) {
    const X = x * 0.29;
    add(`arm-pad-${s}`, [mesh(cushion(...arm), M.armPad, [X, 0.79, 0.09], [-HALF, 0, 0]), mesh(piping(...arm, 0.003), M.piping, [X, 0.79, 0.09], [-HALF, 0, 0])], [x * 0.34, 0.2, 0], 0.12, 0.55, x * 0.4);
    add(`arm-cap-${s}`, [mesh(box(0.07, 0.045, 0.13, 0.006), M.chrome, [X, 0.812, 0.155])], [x * 0.42, 0.22, 0.24], 0.1, 0.5, x * 0.7);
    add(`towel-loop-${s}`, [mesh(tube([[X - 0.022, 0.79, 0.19], [X - 0.022, 0.757, 0.19], [X + 0.022, 0.757, 0.19], [X + 0.022, 0.79, 0.19]], 0.003), M.chrome)], [x * 0.46, 0.1, 0.42], 0.1, 0.5, x);
    add(`arm-bracket-${s}`, [mesh(side(b => { b.moveTo(-0.25, 0.53); b.lineTo(-0.03, 0.545); b.lineTo(0, 0.79); b.lineTo(-0.035, 0.79); b.lineTo(-0.06, 0.7); b.lineTo(-0.22, 0.7); b.lineTo(-0.22, 0.79); b.lineTo(-0.25, 0.79); }, 0.016, 0.003), M.chrome, [X, 0, 0]), mesh(new THREE.PlaneGeometry(0.12, 0.12), M.mark, [X + x * 0.0095, 0.625, -0.14], [0, x * HALF, 0])], [x * 0.5, 0.02, -0.02], 0.2, 0.65, x * 0.45);
    add(`side-pad-${s}`, [mesh(cushion(...pad), M.sidePad, [x * 0.281, 0.55, -0.14], [0, -x * HALF, 0]), mesh(piping(...pad, 0.0028), M.piping, [x * 0.281, 0.55, -0.14], [0, -x * HALF, 0])], [x * 0.2, 0.06, -0.1], 0.26, 0.7, x * 0.3);
    add(`arm-bolts-${s}`, [bolt(x * 0.3, 0.745, -0.235), bolt(x * 0.3, 0.745, -0.02), bolt(x * 0.3, 0.555, -0.235)], [x * 0.72, 0.05, -0.1], 0.24, 0.7);
  }
  add('recline-lever', [mesh(tube([[0.315, 0.7, 0], [0.325, 0.62, -0.03], [0.33, 0.52, -0.03], [0.33, 0.36, -0.05]], 0.0085, true), M.chrome), mesh(new THREE.CapsuleGeometry(0.013, 0.09, 6, 14), M.chrome, [0.313, 0.72, 0.008], [0.25, 0, 0])], [0.82, 0.02, 0.12], 0.22, 0.7, 0.5);

  // Leg rest
  const top = [0.41, 0.25], bottom = [0.13, 0.4];
  const lean = -Math.atan2(bottom[1] - top[1], top[0] - bottom[0]);
  for (const [s, x] of sides) add(`rail-${s}`, [mesh(tube([[x * 0.19, ...top], [x * 0.19, ...bottom]], 0.012), M.chrome), bolt(x * 0.205, 0.36, 0.277), bolt(x * 0.205, 0.17, 0.378)], [x * 0.3, -0.1, 0.32], 0.4, 0.85, x * 0.35);
  const calf = [PANELS.calfPad, 0.036, 0.01, 0.008];
  // Hang the pad from its lower edge so it lies between the rails.
  const low = [0.304 - 0.08 * Math.cos(lean) + 0.018 * Math.sin(lean), 0.3175 - 0.08 * Math.sin(lean) - 0.018 * Math.cos(lean)];
  add('calf-pad', [mesh(cushion(...calf), M.calfPad, [0, ...low], [lean, 0, 0]), mesh(piping(...calf, 0.0035), M.piping, [0, ...low], [lean, 0, 0])], [0, -0.02, 0.5], 0.36, 0.8, 0.2);
  add('calf-bar', [mesh(box(0.36, 0.05, 0.012, 0.004), M.chrome, [0, 0.175, 0.388], [lean, 0, 0])], [0, -0.12, 0.36], 0.4, 0.85);
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * 0.045;
    add(`slat-${i + 1}`, [mesh(box(0.034, 0.01, 0.3, 0.004), M.chrome, [x, 0.137, 0.545], [-0.1, 0, 0])], [x * 1.5, -0.2 - 0.012 * Math.abs(i - 3.5), 0.42], 0.42 + i * 0.02, 0.86 + i * 0.015);
  }
  add('cross-bars', [mesh(box(0.4, 0.012, 0.03, 0.004), M.chrome, [0, 0.158, 0.7]), mesh(box(0.4, 0.012, 0.03, 0.004), M.chrome, [0, 0.126, 0.405])], [0, -0.24, 0.55], 0.45, 0.95);
  const foot = [PANELS.footRoll, 0.062, 0.026, 0.006];
  add('foot-roll', [mesh(cushion(...foot), M.footRoll, [0, 0.094, 0.735], [-0.75, 0, 0]), mesh(box(0.41, 0.012, 0.05, 0.004), M.chrome, [0, 0.177, 0.71], [-0.2, 0, 0])], [0, -0.16, 0.72], 0.45, 0.95, 0.2);
  return { root, parts };
}
