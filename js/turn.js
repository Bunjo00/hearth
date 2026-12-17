// Page-turn effects.
//  - "book": a real-feeling paper leaf. The page is cut into thin vertical strips that
//    bend progressively (so the paper curls), it shows the next page on its back,
//    casts a moving shadow, and can be dragged with a finger or mouse.
//  - "slide": a gentle sideways glide.
import { el, clamp } from './util.js';

// ---------------------------------------------------------------- snapshots
function cloneView(view) {
  const c = view.cloneNode(true);
  c.classList.add('turn-snap');
  c.querySelectorAll('.textLayer').forEach((t) => t.remove());
  c.querySelectorAll('canvas').forEach((cv) => cv.remove());
  return c;
}
function syncScroll(view, clone) {
  for (const sel of ['.pv-scroller', '.fv-clip']) {
    const a = view.querySelector(sel), b = clone.querySelector(sel);
    if (a && b) { b.scrollTop = a.scrollTop; b.scrollLeft = a.scrollLeft; }
  }
}

/** Captures what one state of the page looks like, so slices of it can be drawn later. */
function captureSide(host, view, isPdf) {
  const hr = host.getBoundingClientRect();
  if (isPdf) {
    const pages = [...view.querySelectorAll('.pdf-page')].map((p) => {
      const cv = p.querySelector('canvas'); const r = p.getBoundingClientRect();
      return { canvas: cv, x: r.left - hr.left, y: r.top - hr.top, w: r.width, h: r.height, filter: getComputedStyle(cv).filter, bg: getComputedStyle(p).backgroundColor };
    });
    return { isPdf, pages, bg: pages[0]?.bg || '#fff' };
  }
  const clone = cloneView(view);
  return { isPdf, clone, view, bg: getComputedStyle(view).backgroundColor, hostW: hr.width, hostH: hr.height };
}

/** A rectangular slice [sx, sx+sw] x [sy, sy+sh] (host coordinates) of a captured side. */
function sliceOf(side, sx, sy, sw, sh) {
  if (side.isPdf) {
    const d = Math.min(devicePixelRatio || 1, 2);
    const c = el('canvas.flip-slice'); c.width = Math.max(1, Math.ceil(sw * d)); c.height = Math.max(1, Math.ceil(sh * d));
    const g = c.getContext('2d'); g.fillStyle = side.bg; g.fillRect(0, 0, c.width, c.height);
    for (const p of side.pages) {
      const x0 = Math.max(sx, p.x), x1 = Math.min(sx + sw, p.x + p.w), y0 = Math.max(sy, p.y), y1 = Math.min(sy + sh, p.y + p.h);
      if (x1 <= x0 || y1 <= y0 || !p.canvas.width) continue;
      const kx = p.canvas.width / p.w, ky = p.canvas.height / p.h;
      g.drawImage(p.canvas, (x0 - p.x) * kx, (y0 - p.y) * ky, (x1 - x0) * kx, (y1 - y0) * ky, (x0 - sx) * d, (y0 - sy) * d, (x1 - x0) * d, (y1 - y0) * d);
    }
    if (side.pages[0]?.filter && side.pages[0].filter !== 'none') c.style.filter = side.pages[0].filter;
    return c;
  }
  const wrap = el('div.flip-canvas', { style: { left: -sx + 'px', top: -sy + 'px', width: side.hostW + 'px', height: side.hostH + 'px' } });
  const c = side.clone.cloneNode(true); wrap.append(c);
  requestAnimationFrame(() => syncScroll(side.view, c));
  return wrap;
}

// ---------------------------------------------------------------- the book flip
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // ease-in-out cubic

/**
 * Prepare a page turn: captures the current page, moves the engine one page (doStep),
 * captures the new page, and builds the 3D leaf. Returns a controller, or null if
 * there is no page to turn to.
 */
export async function prepareFlip({ host, getView, dir, doStep, spread, isPdf }) {
  const view0 = getView();
  const hr = host.getBoundingClientRect();
  // region = the paper area (page card for text, page bitmaps for PDF)
  let region;
  if (isPdf) {
    const rs = [...view0.querySelectorAll('.pdf-page')].map((p) => p.getBoundingClientRect());
    if (!rs.length) return null;
    const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top)), r_ = Math.max(...rs.map((r) => r.right)), b = Math.max(...rs.map((r) => r.bottom));
    region = { x: Math.max(0, l - hr.left), y: Math.max(0, t - hr.top), w: Math.min(hr.width, r_ - l), h: Math.min(hr.height, b - t) };
  } else region = { x: 0, y: 0, w: hr.width, h: hr.height };

  const before = captureSide(host, view0, isPdf);
  // freeze the old picture on screen while the engine moves
  const layer = el('div.flip-layer');
  const cover = el('div.flip-piece', { style: { left: region.x + 'px', top: region.y + 'px', width: region.w + 'px', height: region.h + 'px' } }, sliceOf(before, region.x, region.y, region.w, region.h));
  layer.append(cover); host.append(layer);
  let moved;
  try { moved = await doStep(dir); } catch (e) { layer.remove(); throw e; }
  if (moved === false) { layer.remove(); return null; }
  await new Promise((r) => requestAnimationFrame(r));
  const after = captureSide(host, getView(), isPdf);

  // geometry
  // side 'right' = leaf hinged on its left edge, turning leftwards (forward)
  // side 'left'  = leaf hinged on its right edge, turning rightwards (backward in a spread)
  const fwd = dir > 0;
  let side, hinge, leafW, front, back, staticPiece = null, thetaOf;
  if (spread) {
    hinge = region.x + region.w / 2; leafW = region.w / 2;
    if (fwd) { side = 'right'; front = before; back = after; staticPiece = [region.x, leafW]; thetaOf = (p) => -180 * p; }
    else { side = 'left'; front = before; back = after; staticPiece = [hinge, leafW]; thetaOf = (p) => 180 * p; }
  } else {
    hinge = region.x; leafW = region.w; side = 'right';
    if (fwd) { front = before; back = null; thetaOf = (p) => -180 * p; }
    else { front = after; back = null; staticPiece = [region.x, region.w]; thetaOf = (p) => -180 * (1 - p); }
  }
  const motion = side === 'right' ? (fwd || spread ? -1 : 1) : 1; // sign of dθ/dp
  const [lo, hi] = side === 'right' ? [-180, 0] : [0, 180];

  layer.replaceChildren();
  layer.style.perspective = 'none'; // flat projection: the page never swells or 'zooms' toward you, and strip edges line up exactly
  layer.style.perspectiveOrigin = `${hinge}px ${region.y + region.h / 2}px`;
  if (staticPiece) {
    const [sx, sw] = staticPiece;
    layer.append(el('div.flip-piece', { style: { left: sx + 'px', top: region.y + 'px', width: sw + 'px', height: region.h + 'px' } }, sliceOf(before, sx, region.y, sw, region.h)));
  }
  const cast = el('div.flip-cast', { style: { top: region.y + 'px', height: region.h + 'px' } });
  layer.append(cast);

  // strips
  const heavy = !isPdf && (before.clone.getElementsByTagName('*').length > 2500);
  const N = heavy ? 5 : 7;
  const OV = 1.5; // each strip overlaps the next a little so no gaps or hairlines show between them
  const sw = leafW / N;
  const strips = [];
  for (let i = 0; i < N; i++) {
    // every strip sits directly in one shared 3D space (no nesting), positioned and
    // rotated absolutely each frame — keeps edges continuous with no steps or jumps
    const s = el('div.flip-strip');
    Object.assign(s.style, {
      width: sw + OV + 'px', height: region.h + 'px', top: region.y + 'px',
      left: (side === 'right' ? hinge : hinge - sw) + 'px',
      transformOrigin: side === 'right' ? '0px 50%' : `${sw}px 50%`,
    });
    const fx = side === 'right' ? hinge + i * sw : hinge - (i + 1) * sw;
    const bx = side === 'right' ? hinge - (i + 1) * sw : hinge + i * sw;
    const fFace = el('div.flip-face', sliceOf(front, fx, region.y, sw + OV, region.h));
    // one page on screen: the back of the leaf is paper, with the printed side faintly showing through
    const bFace = el('div.flip-face.back', back ? sliceOf(back, bx - OV, region.y, sw + OV, region.h)
      : [el('div.flip-paper', { style: { background: front.bg } }), el('div.flip-ghost', sliceOf(front, fx, region.y, sw + OV, region.h))]);
    const fShade = el('div.flip-shade'), bShade = el('div.flip-shade');
    fFace.append(fShade); bFace.append(bShade);
    s.append(fFace, bFace);
    layer.append(s);
    strips.push({ s, fShade, bShade });
  }
  // gloss along the curl on the front of the outer strips
  const rad = Math.PI / 180;
  let p = 0;

  function set(pr) {
    p = clamp(pr, 0, 1);
    const theta = thetaOf(p);
    const B = 62 * Math.pow(Math.sin(Math.PI * p), 0.85); // how much the paper bends
    let X = 0, Z = 0, x = hinge;
    const sgn = side === 'right' ? 1 : -1;
    const shades = [];
    for (let i = 0; i < N; i++) {
      const f = Math.pow(i / (N - 1), 1.35);
      const a = clamp(theta + motion * B * (f - 0.3), lo, hi);
      strips[i].s.style.transform = `translate3d(${X.toFixed(2)}px,0,${Z.toFixed(2)}px) rotateY(${a.toFixed(2)}deg)`;
      X += sgn * sw * Math.cos(a * rad); Z += -sgn * sw * Math.sin(a * rad);
      const t = Math.abs(a) / 180; // 0 flat, 0.5 upright, 1 landed
      shades.push([0.5 * Math.pow(Math.sin(t * Math.PI / 2), 1.3), (back ? 0.42 : 0.18) * Math.cos(t * Math.PI / 2)]);
    }
    x = hinge + X;
    // one page on screen: the turned leaf lifts away and fades instead of piling up beside the book
    if (!spread) layer.style.setProperty('--leaf-o',  fwd ? (p > 0.5 ? Math.max(0, 1 - (p - 0.5) / 0.42) : 1) : (p < 0.5 ? Math.min(1, p / 0.42) : 1));
    for (let i = 0; i < N; i++) {
      const [f0, b0] = shades[i], [f1, b1] = shades[Math.min(N - 1, i + 1)];
      const towardsEdge = side === 'right' ? 'to right' : 'to left';
      const backDir = side === 'right' ? 'to left' : 'to right';
      strips[i].fShade.style.background = `linear-gradient(${towardsEdge}, rgba(0,0,0,${f0.toFixed(3)}), rgba(0,0,0,${f1.toFixed(3)}))`;
      strips[i].bShade.style.background = `linear-gradient(${backDir}, rgba(0,0,0,${b0.toFixed(3)}), rgba(0,0,0,${b1.toFixed(3)}))`;
    }
    // soft shadow the lifted page casts beyond its edge
    const k = Math.sin(Math.PI * p);
    const w = 20 + 110 * k;
    const outward = x >= hinge ? 1 : -1;
    const left = outward > 0 ? x : x - w;
    cast.style.left = clamp(left, region.x, region.x + region.w) + 'px';
    cast.style.width = Math.max(0, Math.min(w, outward > 0 ? region.x + region.w - x : x - region.x)) + 'px';
    cast.style.background = `linear-gradient(${outward > 0 ? 'to right' : 'to left'}, rgba(0,0,0,${(0.38 * k).toFixed(3)}), rgba(0,0,0,0))`;
  }

  let raf = 0;
  function animate(target, { duration } = {}) {
    cancelAnimationFrame(raf);
    const from = p, dist = Math.abs(target - from);
    const D = duration ?? (spread ? 760 : 860) * Math.max(0.35, dist);
    return new Promise((res) => {
      const t0 = performance.now();
      const step = (now) => {
        const t = clamp((now - t0) / D, 0, 1);
        set(from + (target - from) * ease(t));
        if (t < 1) raf = requestAnimationFrame(step); else res();
      };
      raf = requestAnimationFrame(step);
    });
  }
  set(0);
  return {
    set, animate, get progress() { return p; },
    destroy() { cancelAnimationFrame(raf); layer.remove(); },
  };
}

// ---------------------------------------------------------------- simple turns
const anim = (node, frames, opts) => node.animate(frames, { fill: 'forwards', ...opts }).finished;

export async function turnPage({ host, getView, dir, style, doStep, spread, isPdf }) {
  if (style === 'none') return doStep(dir);
  if (style === 'book') {
    const f = await prepareFlip({ host, getView, dir, doStep, spread, isPdf });
    if (!f) return false;
    await f.animate(1); f.destroy();
    return true;
  }
  // slide
  const view = getView();
  const layer = el('div.flip-layer');
  const before = cloneView(view);
  if (isPdf) copyCanvases(view, before);
  layer.append(before); host.append(layer); syncScroll(view, before);
  const moved = await doStep(dir);
  if (moved === false) { layer.remove(); return false; }
  const v2 = getView();
  const after = cloneView(v2); if (isPdf) copyCanvases(v2, after);
  v2.style.visibility = 'hidden'; layer.prepend(after); syncScroll(v2, after);
  await Promise.all([
    anim(before, [{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${-dir * 30}%)`, opacity: 0 }], { duration: 380, easing: 'cubic-bezier(.3,.7,.3,1)' }),
    anim(after, [{ transform: `translateX(${dir * 10}%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.3,.7,.3,1)' }),
  ]);
  v2.style.visibility = ''; layer.remove();
  return true;
}
function copyCanvases(from, to) {
  const a = from.querySelectorAll('.pdf-page'), b = to.querySelectorAll('.pdf-page');
  a.forEach((pg, i) => { const src = pg.querySelector('canvas'); if (!src || !b[i]) return; const c = src.cloneNode(); c.getContext('2d').drawImage(src, 0, 0); b[i].prepend(c); });
}

// ---------------------------------------------------------------- paper sound
let actx;
export function pageSound(volume = 0.5) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const dur = 0.5, n = Math.floor(actx.sampleRate * dur);
    const buf = actx.createBuffer(1, n, actx.sampleRate); const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = last * 0.55 + w * 0.45; d[i] = last * (Math.random() < 0.0025 ? 3 : 1); }
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.6;
    bp.frequency.setValueAtTime(900, actx.currentTime); bp.frequency.exponentialRampToValueAtTime(3800, actx.currentTime + dur * 0.55);
    const g = actx.createGain(); const t = actx.currentTime;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14 * volume, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(actx.destination); src.start();
  } catch {}
}
