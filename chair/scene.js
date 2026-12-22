// Renderer, shop reflections, lights and the camera that keeps every piece inside its frame.
import * as THREE from '../vendor/three/three.module.js';
import { buildChair } from './chair.js';
import { makeMaterials } from './leather.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ss = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const lerp = (a, b, k) => a + (b - a) * k;

// What the chrome sees: the shop itself, its ceiling panels, a dark floor and two tall lights behind.
function shopEnvironment(renderer, shopImage) {
  const world = new THREE.Scene(), junk = [];
  const add = (geometry, options) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, ...options }));
    junk.push(geometry, m.material);
    world.add(m);
    return m;
  };
  const glow = (v, blue = 1) => new THREE.Color(v, v, v * blue);
  // Muted, or the red walls make bare chrome look painted.
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 256 }), ctx = c.getContext('2d');
  ctx.drawImage(shopImage, 0, 0, 512, 256);
  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = 'rgba(128,128,128,.92)';
  ctx.fillRect(0, 0, 512, 256);
  const photo = new THREE.CanvasTexture(c);
  Object.assign(photo, { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.MirroredRepeatWrapping });
  photo.repeat.x = 2;
  add(new THREE.SphereGeometry(10, 48, 32), { map: photo, color: glow(1.7) });
  // Polished concrete: dark underfoot, catching the lights in patches farther out.
  const slab = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), brush = slab.getContext('2d');
  const pool = (x, y, r, inner, outer) => {
    const g = brush.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    brush.fillStyle = g;
    brush.fillRect(0, 0, 256, 256);
  };
  pool(128, 128, 128, '#1b1c1f', '#85888e');
  for (const [x, y] of [[50, 70], [206, 70], [128, 220]]) pool(x, y, 62, 'rgba(225,228,235,.9)', 'rgba(225,228,235,0)');
  const slabMap = new THREE.CanvasTexture(slab);
  slabMap.colorSpace = THREE.SRGBColorSpace;
  junk.push(slabMap);
  const floor = add(new THREE.CircleGeometry(9.5, 40), { map: slabMap });
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.6;
  for (const [x, z, v] of [[-3, 2, 8], [3, 2, 8], [-3, -3, 5], [3, -3, 5]]) {
    const m = add(new THREE.PlaneGeometry(1.6, 3), { color: glow(v) });
    m.position.set(x, 5.5, z);
    m.rotation.x = Math.PI / 2;
  }
  // Tall lights sit above the horizon: they edge the leather but never fill a flat plate with white.
  for (const [x, z, v] of [[-6, -4, 5], [6, -4, 5], [-6, 4, 2.6]]) {
    const m = add(new THREE.PlaneGeometry(1.2, 4), { color: glow(v, 1.05) });
    m.position.set(x, 3.4, z);
    m.lookAt(0, 0, 0);
  }
  // Upright plates mirror this band, so it runs from dark to light and back like a real room.
  const strip = Object.assign(document.createElement('canvas'), { width: 1024, height: 4 }), pen = strip.getContext('2d');
  const tones = pen.createLinearGradient(0, 0, 1024, 0);
  for (const [at, v] of [[0, 60], [0.29, 125], [0.4, 240], [0.5, 25], [0.62, 210], [0.7, 20], [0.82, 195], [1, 60]]) tones.addColorStop(at, `rgb(${v},${v},${v + 4})`);
  pen.fillStyle = tones;
  pen.fillRect(0, 0, 1024, 4);
  const bandMap = new THREE.CanvasTexture(strip);
  bandMap.colorSpace = THREE.SRGBColorSpace;
  junk.push(bandMap);
  const band = add(new THREE.CylinderGeometry(8, 8, 3, 64, 1, true), { map: bandMap, transparent: true, opacity: 0.75 });
  band.position.y = -0.6;
  // A broad soft light above the camera: it shapes the black leather without mirror highlights.
  const soft = add(new THREE.PlaneGeometry(5, 2.2), { color: glow(1.3) });
  soft.position.set(-1.5, 4.6, 5.5);
  soft.lookAt(0, 0, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(world, 0, 0.1, 40, { size: 512 }).texture;
  pmrem.dispose();
  photo.dispose();
  junk.forEach(j => j.dispose());
  return texture;
}

function shadowOnFloor() {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(128, 128, 20, 128, 128, 128);
  g.addColorStop(0, 'rgba(0,0,0,.85)');
  g.addColorStop(0.6, 'rgba(0,0,0,.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0.02, -0.001, 0.12);
  return m;
}

export async function createScene({ canvas, shopImage, narrow }) {
  await Promise.all([
    shopImage.decode(),
    document.fonts.load('900 190px "Big Shoulders Display"').catch(() => {}),
  ]);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  scene.environment = shopEnvironment(renderer, shopImage);
  const materials = makeMaterials({ narrow });
  const { root, parts } = buildChair(materials);
  const shadow = shadowOnFloor();
  root.add(shadow);
  scene.add(root);
  const key = new THREE.DirectionalLight('#fff');
  const rims = [-1, 1].map(() => new THREE.DirectionalLight('#dde5ff'));
  for (const light of [key, ...rims]) scene.add(light, light.target);

  const tanFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const F = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), c = new THREE.Vector3();
  const corners = Array.from({ length: parts.length * 8 }, () => new THREE.Vector3());
  let W = 0, H = 0;

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3.2e6 / (w * h)));
    if (w === W && h === H && ratio === renderer.getPixelRatio()) return;
    [W, H] = [w, h];
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
  }

  // Apart by 0.6, held, then back together while the services fade in.
  const rebuilt = p => ss(0.7, 0.88, p);

  function pose(p, frame) {
    const ex = Math.min(clamp((p - 0.08) / 0.52), 1 - clamp((p - 0.7) / 0.18)), a = frame.w / frame.h;
    const spreadX = clamp(a, 0.48, 1.3), spreadY = clamp(1 / a, 0.75, 1.5);
    for (const { group, home, dir, start, end, spin } of parts) {
      const k = ss(start, end, ex);
      group.position.set(home.x + dir.x * spreadX * k, home.y + dir.y * spreadY * k, home.z + dir.z * k);
      group.rotation.set(0, spin * k * 0.6, spin * k * 0.35);
    }
    root.rotation.y = lerp(-0.62 + p * 1.05, -0.5, rebuilt(p));
    root.updateMatrixWorld(true);
    shadow.material.opacity = Math.max(1 - ss(0.1, 0.35, p), ss(0.82, 0.88, p));
    shadow.visible = shadow.material.opacity > 0;
    parts.forEach(({ group, box }, i) => {
      for (let k = 0; k < 8; k++) {
        corners[i * 8 + k].set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(group.matrixWorld);
      }
    });
  }

  // Back the camera off until the farthest corner of every piece is inside the frame.
  function fit(p, frame) {
    const pitch = THREE.MathUtils.degToRad(lerp(6, 10, ss(0.1, 0.6, p)));
    F.set(0, -Math.sin(pitch), -Math.cos(pitch));
    R.set(1, 0, 0);
    U.crossVectors(R, F);
    const depth = corners.reduce((sum, q) => sum + q.dot(F), 0) / corners.length;
    const th = tanFov * frame.h / H, tw = th * frame.w / frame.h;
    let cx = 0, cy = 0, d = 8;
    // Near pieces look larger, so centre what the camera sees, not the pieces themselves.
    for (let pass = 0; pass < 5; pass++) {
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
      for (const q of corners) {
        const near = d + q.dot(F) - depth, x = (q.dot(R) - cx) / near, y = (q.dot(U) - cy) / near;
        l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y);
      }
      cx += (l + r) / 2 * d;
      cy += (b + t) / 2 * d;
      d = 0;
      for (const q of corners) d = Math.max(d, depth - q.dot(F) + Math.max(Math.abs(q.dot(R) - cx) / tw, Math.abs(q.dot(U) - cy) / th));
      d /= 0.94;
    }
    c.set(0, 0, 0).addScaledVector(R, cx).addScaledVector(U, cy).addScaledVector(F, depth);
    camera.position.copy(c).addScaledVector(F, -d);
    camera.up.copy(U);
    camera.lookAt(c);
    camera.setViewOffset(W, H, W / 2 - (frame.x + frame.w / 2), H / 2 - (frame.y + frame.h / 2), W, H);
    camera.updateMatrixWorld();
  }

  function light(p) {
    const dim = ss(0.06, 0.36, p);
    scene.environmentIntensity = lerp(0.9, 0.75, dim);
    const aim = (l, f, r, u, intensity) => {
      l.position.copy(c).addScaledVector(F, f).addScaledVector(R, r).addScaledVector(U, u);
      l.target.position.copy(c);
      l.intensity = intensity;
    };
    // The key follows the turning chair so its front cushions stay lit.
    aim(key, -3, lerp(lerp(-1.5, 1.4, p), -1.5, rebuilt(p)), 3, lerp(2.6, 2.2, dim));
    rims.forEach((l, i) => aim(l, 3, i ? 2.6 : -2.6, 1.4, lerp(0.6, 2.8, dim)));
  }

  function render(p, frame) {
    resize();
    pose(p, frame);
    fit(p, frame);
    light(p);
    renderer.render(scene, camera);
  }

  const measureParts = (box = canvas.getBoundingClientRect()) => {
    const v = new THREE.Vector3();
    return parts.map(({ name }, i) => {
      const r = { name, l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
      for (let k = 0; k < 8; k++) {
        v.copy(corners[i * 8 + k]).project(camera);
        const x = box.left + (v.x + 1) / 2 * W, y = box.top + (1 - v.y) / 2 * H;
        r.l = Math.min(r.l, x); r.r = Math.max(r.r, x); r.t = Math.min(r.t, y); r.b = Math.max(r.b, y);
      }
      return r;
    });
  };

  return {
    render,
    measureParts,
    // The whole chair on the canvas.
    bounds: () => measureParts({ left: 0, top: 0 }).reduce((a, q) => ({ l: Math.min(a.l, q.l), t: Math.min(a.t, q.t), r: Math.max(a.r, q.r), b: Math.max(a.b, q.b) })),
    // Brightness of the leather alone at p, then put the picture back.
    look(p, frame, backP, backFrame) {
      const hidden = [];
      root.traverse(o => { if (o.isMesh && !o.material.userData.leather) { hidden.push(o); o.layers.disable(0); } });
      render(p, frame);
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      hidden.forEach(o => o.layers.enable(0));
      render(backP, backFrame);
      const luma = [];
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) luma.push((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255);
      luma.sort((a, b) => a - b);
      return { lit: luma.filter(v => v >= 0.3).length / luma.length, median: luma[luma.length >> 1] };
    },
    info() {
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      const { triangles, calls } = renderer.info.render;
      return { triangles, calls, textureMs: materials.textureMs, renderer: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
    },
  };
}
