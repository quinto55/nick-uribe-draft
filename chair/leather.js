// Procedural upholstery: albedo and normal maps for each cushion, and every other chair material.
import * as THREE from '../vendor/three/three.module.js';

// Panel shapes in metres, shared with chair.js so seams follow the real outline. w0 is half the
// width at the bottom, w1 at the top; r0 and r1 are the corner radii there. The seat's h is the
// length over its top and down the front.
export const PANELS = {
  seat: { w0: 0.2625, w1: 0.2625, h: 0.8, r0: 0.02, r1: 0.02, px: 1024 },
  back: { w0: 0.225, w1: 0.232, h: 0.6, r0: 0.04, r1: 0.064, px: 1024 },
  headrest: { w0: 0.095, w1: 0.125, h: 0.12, r0: 0.03, r1: 0.04, px: 512 },
  armPad: { w0: 0.036, w1: 0.036, h: 0.3, r0: 0.012, r1: 0.03, px: 512 },
  sidePad: { w0: 0.075, w1: 0.075, h: 0.15, r0: 0.014, r1: 0.014, px: 512 },
  calfPad: { w0: 0.17, w1: 0.17, h: 0.16, r0: 0.018, r1: 0.018, px: 512 },
  footRoll: { w0: 0.205, w1: 0.205, h: 0.085, r0: 0.03, r1: 0.03, px: 512 },
};

/** Counter-clockwise outline, y from 0 to h, with points along the straight edges too. */
export function outline({ w0, w1, h, r0, r1 }, corner = 9, edge = 9) {
  const P = [[-w0, 0, r0], [w0, 0, r0], [w1, h, r1], [-w1, h, r1]].map(([x, y, r]) => ({ v: new THREE.Vector2(x, y), r }));
  const out = [];
  P.forEach(({ v, r }, i) => {
    const prev = P[(i + 3) % 4], next = P[(i + 1) % 4];
    const a = v.clone().add(prev.v.clone().sub(v).setLength(r));
    const b = v.clone().add(next.v.clone().sub(v).setLength(r));
    out.push(...new THREE.QuadraticBezierCurve(a, v, b).getPoints(corner));
    const c = next.v.clone().add(v.clone().sub(next.v).setLength(next.r));
    for (let k = 1; k < edge; k++) out.push(b.clone().lerp(c, k / edge));
  });
  return out;
}

/** Move a closed counter-clockwise outline inward by d. */
export function inset(points, d) {
  const n = points.length;
  return points.map((p, i) => {
    const t = points[(i + 1) % n].clone().sub(points[(i + n - 1) % n]).normalize();
    return new THREE.Vector2(p.x - t.y * d, p.y + t.x * d);
  });
}

const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Wrapped Worley cells: the borders between them are the fine creases of leather grain.
const GRAIN = 128;
function grainTile() {
  const rnd = random(11), n = 13, size = GRAIN / n;
  const cells = Array.from({ length: n * n }, () => [rnd(), rnd()]);
  const tile = new Float32Array(GRAIN * GRAIN);
  for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
    const cx = Math.floor(x / size), cy = Math.floor(y / size);
    let f1 = 9, f2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = cells[((cy + j + n) % n) * n + ((cx + i + n) % n)];
      const d = Math.hypot(cx + i + c[0] - x / size, cy + j + c[1] - y / size);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    tile[y * GRAIN + x] = Math.min(1, (f2 - f1) * 2.6) - 0.6;
  }
  return tile;
}

// One fold: a groove that swells, tapers and grows shallow at its ends, with a soft raised lip on both sides.
function fold(ctx, all, width, depth) {
  const ribbon = (scale, trim, color) => {
    const cut = Math.round(all.length * trim), points = all.slice(cut, all.length - cut), n = points.length;
    const a = [], b = [];
    points.forEach((p, i) => {
      const q = points[Math.min(n - 1, i + 1)], o = points[Math.max(0, i - 1)];
      const len = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
      const w = 0.5 * width * scale * Math.sin(Math.PI * (i + 0.5) / n) ** 0.9;
      const nx = -(q[1] - o[1]) / len * w, ny = (q[0] - o[0]) / len * w;
      a.push([p[0] + nx, p[1] + ny]);
      b.unshift([p[0] - nx, p[1] - ny]);
    });
    ctx.fillStyle = color;
    ctx.beginPath();
    [...a, ...b].forEach(p => ctx.lineTo(...p));
    ctx.fill();
  };
  for (let k = 0; k < 8; k++) ribbon(4.6 - 0.35 * k, 0.03 * k, `rgba(255,255,255,${depth * 0.028})`);
  for (let k = 0; k < 8; k++) ribbon(2.1 - 0.25 * k, 0.035 * k, `rgba(0,0,0,${depth * 0.1})`);
}

// A wavy line from a to b that bows sideways by `bow`.
function wander(rnd, a, b, bow, wobble) {
  const n = 28, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  const ph = rnd() * 6.3, f = 1.5 + rnd() * 2;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, s = bow * 4 * t * (1 - t) + wobble * Math.sin(ph + t * f * 6.3);
    return [a[0] + dx * t - dy / len * s, a[1] + dy * t + dx / len * s];
  });
}

// Creases where a body actually bends each cushion. Coordinates: x from the centre, y from the bottom.
function creases(kind, rnd, { w0: w, h }) {
  const out = [];
  const add = (a, b, bow, width, depth = 1, wobble = 0.003) => out.push([wander(rnd, a, b, bow, wobble), width, depth]);
  if (kind === 'seat') {
    // v runs from the rear edge (0) over the top to the front lip (h).
    for (const [y, x0, x1, bow, d] of [[0.13, -0.2, 0.17, 0.02, 1], [0.19, -0.13, 0.21, 0.03, 0.85], [0.255, -0.215, 0.09, 0.032, 1],
      [0.32, -0.08, 0.2, 0.026, 0.75], [0.385, -0.18, 0.14, 0.03, 0.65]]) add([x0, y - 0.01 + rnd() * 0.02], [x1, y + rnd() * 0.02], bow, 0.013 + rnd() * 0.006, d);
    add([-0.235, 0.62], [-0.11, 0.47], 0.014, 0.014, 0.9);
    add([0.235, 0.63], [0.09, 0.48], -0.014, 0.014, 0.9);
    add([-0.17, 0.555], [0.1, 0.565], 0.01, 0.012, 0.6);
    add([-0.09, 0.625], [0.19, 0.61], -0.012, 0.012, 0.5);
    add([-0.21, 0.72], [-0.06, 0.67], 0.008, 0.011, 0.5);
    add([0.2, 0.735], [0.05, 0.69], -0.008, 0.011, 0.45);
  } else if (kind === 'back') {
    for (const [y, x0, x1, bow, d] of [[0.075, -0.17, 0.19, -0.018, 1], [0.13, -0.2, 0.1, -0.024, 0.9], [0.175, -0.07, 0.195, -0.022, 0.8],
      [0.235, -0.18, 0.15, -0.026, 0.65]]) add([x0, y], [x1, y + rnd() * 0.02], bow, 0.013 + rnd() * 0.006, d);
    add([-0.205, 0.51], [-0.1, 0.36], 0.016, 0.014, 0.75);
    add([0.205, 0.5], [0.115, 0.34], -0.016, 0.014, 0.75);
  } else {
    const wide = w * 2 > h, n = kind === 'footRoll' ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5 + (rnd() - 0.5) * 0.5) / n;
      if (wide) add([(k * 2 - 1) * w * 0.9, h * 0.14], [(k * 2 - 1) * w * 0.9 + (rnd() - 0.5) * h * 0.5, h * 0.8], 0.006, 0.009, 0.6, 0.0015);
      else add([-w * 0.75, h * k], [w * 0.75, h * k + (rnd() - 0.5) * w * 0.5], 0.004, 0.009, 0.6, 0.0015);
    }
  }
  return out;
}

const SEAM = 0.012, STITCH = 0.019;

function paint(kind, grain, scale, seed) {
  const panel = PANELS[kind], rnd = random(seed), size = panel.px * scale;
  const canvas = () => Object.assign(document.createElement('canvas'), { width: size, height: size });
  const wide = 2 * Math.max(panel.w0, panel.w1);
  const contexts = [canvas().getContext('2d', { willReadFrequently: true }), canvas().getContext('2d')];
  const [height, albedo] = contexts;
  height.fillStyle = '#808080';
  albedo.fillStyle = '#09090b';
  for (const ctx of contexts) {
    ctx.fillRect(0, 0, size, size);
    ctx.setTransform(size / wide, 0, 0, -size / panel.h, size / 2, size);
    ctx.lineJoin = 'round';
  }
  const edge = outline(panel, 12, 24);
  const path = d => {
    const p = new Path2D();
    inset(edge, d).forEach(q => p.lineTo(q.x, q.y));
    p.closePath();
    return p;
  };
  const stroke = (ctx, d, width, color, dash = []) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.stroke(path(d));
  };

  const folds = creases(kind, rnd, panel);
  // Puckers: the leather gathers where the thread pulls it down.
  const line = inset(edge, SEAM + 0.002);
  const reach = Math.min(1, panel.h / 0.25, wide / 0.25);
  for (let i = 0, travelled = 0, next = 0.01; i < line.length; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    travelled += a.distanceTo(b);
    if (travelled < next) continue;
    next = travelled + 0.014 + rnd() * 0.018;
    const angle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2 + (rnd() - 0.5) * 0.7;
    const len = (0.014 + rnd() ** 2 * 0.036) * (0.45 + 0.55 * reach);
    folds.push([wander(rnd, [a.x, a.y], [a.x + Math.cos(angle) * len, a.y + Math.sin(angle) * len], (rnd() - 0.5) * 0.004, 0.0004), 0.005, (0.3 + rnd() * 0.4) * (0.5 + 0.5 * reach)]);
  }
  for (const [points, width, depth] of folds) fold(height, points, width, depth);
  // Wear: the raised leather beside a crease is rubbed slightly lighter.
  for (const [points, width, depth] of folds) {
    albedo.beginPath();
    points.forEach(q => albedo.lineTo(...q));
    albedo.lineWidth = width * 2.4;
    albedo.strokeStyle = `rgba(120,120,130,${0.05 * depth})`;
    albedo.stroke();
    albedo.lineWidth = width * 0.5;
    albedo.strokeStyle = `rgba(0,0,0,${0.5 * depth})`;
    albedo.stroke();
  }
  for (const [width, alpha] of [[0.009, 0.14], [0.006, 0.2], [0.003, 0.3]]) stroke(height, SEAM, width, `rgba(0,0,0,${alpha})`);
  stroke(albedo, SEAM, 0.0025, 'rgba(0,0,0,.8)');
  const dash = [0.0065, 0.0045];
  stroke(height, STITCH, 0.006, 'rgba(0,0,0,.16)');
  stroke(height, STITCH, 0.0026, 'rgba(255,255,255,.55)', dash);
  stroke(albedo, STITCH, 0.0026, '#54545b', dash);

  // Height to normals. One grey step is 31 micrometres.
  const px = height.getImageData(0, 0, size, size).data;
  let h = new Float32Array(size * size), tmp = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = px[i * 4];
  for (const step of [1, size]) {
    for (let i = 0; i < h.length; i++) tmp[i] = ((h[i - step] ?? h[i]) + 2 * h[i] + (h[i + step] ?? h[i])) / 4;
    [h, tmp] = [tmp, h];
  }
  const mx = wide / size, my = panel.h / size, cell = 0.0042 * 13 / GRAIN;
  const gx = new Int32Array(size), gy = new Int32Array(size);
  for (let i = 0; i < size; i++) {
    gx[i] = Math.floor(i * mx / cell) % GRAIN;
    gy[i] = (Math.floor(i * my / cell) % GRAIN) * GRAIN;
  }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) h[i] += 5 * grain[gy[y] + gx[x]];
  const data = new Uint8Array(size * size * 4), k = 0.000031, border = Math.ceil(size * 0.015);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    let nx = 0, ny = 0;
    // The outer rim stays flat: its texels are stretched over the side walls.
    if (x > border && y > border && x < size - border && y < size - border) {
      nx = -(h[i + 1] - h[i - 1]) * k / (2 * mx);
      ny = (h[i + size] - h[i - size]) * k / (2 * my);
    }
    const s = 127.5 / Math.sqrt(nx * nx + ny * ny + 1), o = i * 4;
    data[o] = 127.5 + nx * s;
    data[o + 1] = 127.5 + ny * s;
    data[o + 2] = 127.5 + s;
    data[o + 3] = 255;
  }
  const normal = new THREE.DataTexture(data, size, size);
  Object.assign(normal, { flipY: true, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  const map = new THREE.CanvasTexture(albedo.canvas);
  Object.assign(map, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
  return { map, normalMap: normal };
}

export function makeMaterials({ narrow }) {
  const started = performance.now();
  const leather = extra => Object.assign(new THREE.MeshPhysicalMaterial({
    roughness: 0.43, metalness: 0, specularIntensity: 0.7, sheen: 0.12, sheenRoughness: 0.5, sheenColor: '#7d8494', ...extra,
  }), { userData: { leather: true } });
  const grain = grainTile();
  const cushions = {};
  Object.keys(PANELS).forEach((kind, i) => {
    cushions[kind] = leather({ ...paint(kind, grain, narrow ? 0.5 : 1, 101 + i * 37), normalScale: new THREE.Vector2(1, 1) });
  });

  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.font = '900 190px "Big Shoulders Display", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // The dark outline keeps the letters readable when the chrome behind them flashes white.
  ctx.lineJoin = 'round';
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#15181f';
  ctx.strokeText('NU', 128, 136);
  ctx.fillText('NU', 128, 136);
  const nu = new THREE.CanvasTexture(c);
  Object.assign(nu, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });

  return {
    ...cushions,
    piping: leather({ color: '#131316', roughness: 0.38 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#e6e9ed', metalness: 1, roughness: 0.07 }),
    brushed: new THREE.MeshStandardMaterial({ color: '#c9cdd2', metalness: 1, roughness: 0.24 }),
    white: new THREE.MeshPhysicalMaterial({ color: '#e9e9e5', roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.12 }),
    rubber: new THREE.MeshStandardMaterial({ color: '#131315', roughness: 0.7 }),
    mark: new THREE.MeshBasicMaterial({ map: nu, transparent: true, color: '#f3f3f0' }),
    textureMs: performance.now() - started,
  };
}
