// Drives the opening from the scroll position and loads the 3D chair. No three.js here.
const root = document.documentElement;
const $ = id => document.getElementById(id);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ss = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };

function start() {
  const opening = $('opening'), stage = $('stage'), shop = $('shop'), shopDim = $('shop-dim');
  const still = $('chair-still'), canvas = $('chair-canvas'), hero = $('hero'), panel = $('services-panel'), client = $('client');
  const header = document.querySelector('.site-header'), book = document.querySelector('.book');
  const narrowQuery = matchMedia('(max-width: 699px)');
  const styled = [shop, shopDim, still, canvas, client, hero, panel];
  let scene, frames, p = 0, lastT = 0, lastRange = 0, past = 0, lastTime = 0, raf = 0, rendered = 0;
  let visible = true, stopped = false, dirty = true, resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });

  const range = () => opening.offsetHeight - stage.offsetHeight;
  const trackTop = () => opening.getBoundingClientRect().top + scrollY - header.offsetHeight;
  const scrollToProgress = t => scrollTo({ top: trackTop() + t * range(), behavior: 'instant' });

  function target() {
    if (stopped) return lastT;
    const r = range();
    // A rotated or resized screen changes the track length: keep the place in the sequence.
    if (lastRange && Math.abs(r - lastRange) > 1 && lastT > 0 && past < stage.offsetHeight / 2) scrollToProgress(lastT);
    lastRange = r;
    past = scrollY - trackTop() - r; // how far the visitor is beyond the end
    return lastT = clamp((scrollY - trackTop()) / r);
  }

  function layout() {
    const w = stage.offsetWidth, h = stage.offsetHeight, narrow = narrowQuery.matches;
    const bar = getComputedStyle(book).position === 'fixed' ? book.offsetHeight : 0;
    const safe = { x: 0, y: 0, w, h: h - bar };
    const m = Math.max(12, 0.03 * Math.min(safe.w, safe.h));
    const open = { x: m, y: m, w: safe.w - 2 * m, h: safe.h - 2 * m };
    const rightOf = el => {
      const x = el.offsetLeft + el.offsetWidth + 2 * m;
      return { ...open, x, w: safe.w - m - x };
    };
    // The client's head rises above the chair, so the chair gets the lower part of its space.
    const seat = f => {
      const k = Math.min(f.w / 0.79, f.h / 1.19), cw = 0.79 * k, ch = 1.19 * k;
      return { x: f.x + (f.w - cw) / 2, y: f.y + (f.h - ch) / 2 + 0.19 * k, w: cw, h: k };
    };
    const above = { ...open, h: panel.offsetTop - 2 * m };
    // Too little space above the list on a very short phone: the chair fades behind it instead.
    const clear = !narrow || above.h >= 130;
    frames = {
      safe, open, clear,
      start: narrow ? { ...open, h: hero.offsetTop - 2 * m } : rightOf(hero),
      end: seat(!narrow ? rightOf(panel) : clear ? above : open),
    };
    // Short windows and very large text: the static page scrolls, this one would clip.
    if (frames.start.h < 120 || panel.offsetHeight > safe.h) return fail('no room');
    // The still was rendered in an 846 x 966 frame inside 900 x 1200, so this lands it on the 3D chair.
    const s = frames.start, k = Math.min(s.w / 846, s.h / 966);
    Object.assign(still.style, {
      left: s.x + s.w / 2 - 450 * k + 'px', top: s.y + s.h / 2 - 600 * k + 'px', width: 900 * k + 'px', height: 1200 * k + 'px',
    });
  }

  const blend = (a, b, k) => ({
    x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k,
  });
  const frameAt = v => blend(blend(frames.start, frames.open, ss(0.12, 0.32, v)), frames.end, ss(0.58, 0.8, v));

  function draw() {
    if (stopped) return;
    const heroOpacity = 1 - ss(0.04, 0.12, p), services = ss(0.8, 0.92, p);
    const move = `translateY(${-3 * p}%) scale(${1 + 0.12 * p})`;
    shop.style.transform = shopDim.style.transform = move;
    shopDim.style.opacity = ss(0.06, 0.36, p);
    hero.style.opacity = heroOpacity;
    hero.style.visibility = heroOpacity ? 'visible' : 'hidden'; // its links must not catch taps or focus
    const shown = scene ? 1 - (frames.clear ? 0 : 0.86 * ss(0.7, 0.84, p)) : 0;
    canvas.style.opacity = shown;
    client.style.opacity = shown * ss(0.88, 0.94, p);
    still.style.opacity = rendered ? 0 : heroOpacity;
    panel.style.opacity = services;
    panel.style.transform = `translateY(calc(${narrowQuery.matches ? 0 : -50}% + ${16 * (1 - services)}px))`;
    panel.style.pointerEvents = services < 0.5 ? 'none' : 'auto';
    if (scene) {
      scene.render(p, frameAt(p));
      if (p > 0.86) {
        // Where the picture sits on the chair, in chair heights. Measured from the render it was made from.
        const b = scene.bounds(), h = b.b - b.t;
        Object.assign(client.style, {
          left: b.l + 0.0258 * h + 'px', top: b.t - 0.1732 * h + 'px', width: 0.738 * h + 'px', height: 1.0994 * h + 'px',
        });
      }
      if (!rendered++) {
        still.style.transition = 'opacity .3s';
        still.style.opacity = 0;
        canvas.animate([{ opacity: 0 }, {}], 300);
        resolveReady();
      }
    }
  }

  function tick(now) {
    raf = 0;
    if (stopped) return;
    const t = target();
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    // Until the chair is on screen there is nothing to ease, so a restored position shows at once.
    p = rendered ? p + (t - p) * (1 - Math.exp(-10 * dt)) : t;
    if (Math.abs(t - p) <= 0.0005) p = t;
    if (dirty) layout();
    dirty = false;
    draw();
    // Not request(): it resets the clock, which slows the easing on busy devices.
    if (p !== t && visible && !stopped) raf = requestAnimationFrame(tick);
  }
  function request() {
    if (raf || stopped || !visible) return;
    lastTime = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function fail(error) {
    if (stopped) return;
    stopped = true;
    if (error) console.warn('Chair sequence off:', error);
    cancelAnimationFrame(raf);
    observer.disconnect();
    const y = scrollY, tall = opening.offsetHeight;
    styled.forEach(el => el.removeAttribute('style'));
    root.classList.remove('chair-live');
    // The opening just got shorter: keep the visitor in the same section.
    if (lastT > 0) scrollTo({ top: y - (tall - opening.offsetHeight), behavior: 'instant' });
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) return request();
    cancelAnimationFrame(raf);
    raf = 0;
    p = target();
  }, { rootMargin: '100px' });

  layout();
  p = target();
  draw();
  if (stopped) return;
  observer.observe(opening);
  addEventListener('scroll', request, { passive: true });
  const relayout = () => { dirty = true; request(); };
  addEventListener('resize', relayout);
  // Late fonts change the width of the name, and with it the space left for the chair.
  document.fonts.addEventListener('loadingdone', relayout);
  panel.addEventListener('focusin', () => { if (!stopped && target() < 1) scrollToProgress(1); });
  $('see-prices').addEventListener('click', e => {
    if (stopped) return;
    e.preventDefault();
    scrollTo({ top: trackTop() + range(), behavior: 'smooth' });
  });
  canvas.addEventListener('webglcontextlost', () => fail('context lost'));

  import('./scene.js')
    .then(({ createScene }) => createScene({ canvas, shopImage: shop, narrow: narrowQuery.matches }))
    .then(made => {
      if (stopped) return;
      scene = made;
      layout();
      p = target();
      draw();
    })
    .catch(fail);

  const rectOf = el => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, opacity: Number(getComputedStyle(el).opacity) };
  };
  window.__chair = {
    ready,
    get p() { return p; },
    get frames() { return rendered; },
    set(v) {
      cancelAnimationFrame(raf);
      raf = 0;
      layout();
      dirty = false;
      p = v;
      draw();
    },
    measure() {
      const s = stage.getBoundingClientRect();
      const toView = f => ({ l: s.left + f.x, t: s.top + f.y, r: s.left + f.x + f.w, b: s.top + f.y + f.h });
      return {
        safe: toView(frames.safe), frame: toView(frameAt(p)), parts: scene.measureParts(),
        hero: rectOf(hero), services: rectOf(panel), client: rectOf(client), canvasOpacity: Number(canvas.style.opacity),
      };
    },
    look: v => scene.look(v, frameAt(v), p, frameAt(p)),
    info: () => scene.info(),
  };
}

if (root.classList.contains('chair-live')) {
  try { start(); } catch (error) {
    console.warn('Chair sequence off:', error);
    root.classList.remove('chair-live');
  }
}
