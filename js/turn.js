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

// The text page is turned into ONE picture (an SVG image of the page), so the turning leaf
// is just slices of that picture moved by the graphics card — smooth even on phones.
let cssText = null;
async function appCss() {
  if (cssText == null) { try { cssText = await (await fetch(new URL('../css/app.css', import.meta.url))).text(); } catch { cssText = ''; } }
  return cssText;
}
const dataUrlCache = new Map();
async function toDataUrl(src) {
  if (dataUrlCache.has(src)) return dataUrlCache.get(src);
  try {
    const blob = await (await fetch(src)).blob();
    const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
    dataUrlCache.set(src, url); return url;
  } catch { return ''; }
}
async function pictureOf(view, w, h) {
  const clone = cloneView(view);
  for (const img of clone.querySelectorAll('img')) { const s = img.getAttribute('src') || ''; if (s.startsWith('blob:')) img.setAttribute('src', await toDataUrl(s)); }
  for (const im of clone.querySelectorAll('image')) { const s = im.getAttribute('href') || ''; if (s.startsWith('blob:')) im.setAttribute('href', await toDataUrl(s)); }
  const reader = view.closest('.reader');
  const vars = (document.documentElement.getAttribute('style') || '') + ';' + (reader?.getAttribute('style') || '');
  const attrs = reader ? [...reader.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}="${a.value.replace(/"/g, '&quot;')}"`).join(' ') : '';
  const cls = (reader?.className || 'reader') + (document.documentElement.classList.contains('dark') ? ' is-dark' : '');
  const body = new XMLSerializer().serializeToString(clone);
  const css = (await appCss()).replace(/<\/style/gi, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" class="${cls}" ${attrs} style="${vars.replace(/"/g, "'")};position:relative;inset:auto;width:${w}px;height:${h}px;overflow:hidden;background:transparent;">` +
    `<style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${body}</div></foreignObject></svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const img = new Image(); img.src = url;
  await Promise.race([img.decode(), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 900))]);
  return url;
}

/** Captures what one state of the page looks like, so slices of it can be drawn later. */
async function captureSide(host, view, isPdf) {
  const hr = host.getBoundingClientRect();
  if (isPdf) {
    const pages = [...view.querySelectorAll('.pdf-page')].map((p) => {
      const cv = p.querySelector('canvas'); const r = p.getBoundingClientRect();
      return { canvas: cv, x: r.left - hr.left, y: r.top - hr.top, w: r.width, h: r.height, filter: getComputedStyle(cv).filter, bg: getComputedStyle(p).backgroundColor };
    });
    return { isPdf, pages, bg: pages[0]?.bg || '#fff' };
  }
  const side = { isPdf, view, bg: getComputedStyle(view).backgroundColor, hostW: hr.width, hostH: hr.height };
  try { side.pic = await pictureOf(view, hr.width, hr.height); }
  catch { side.clone = cloneView(view); } // fall back to a live copy if the picture can't be made
  return side;
}
function releaseSide(side) { if (side?.pic) setTimeout(() => URL.revokeObjectURL(side.pic), 2000); }

/** A rectangular slice [sx, sx+sw] x [sy, sy+sh] (host coordinates) of a captured side. */
function sliceOf(side, sx, sy, sw, sh) {
  if (side.isPdf) {
    const d = Math.min(devicePixelRatio || 1, 2);
    const c = el('canvas.flip-slice'); c.width = Math.max(1, Math.ceil(sw * d)); c.height = Math.max(1, Math.ceil(sh * d));
    const g = c.getContext('2d'); g.fillStyle = side.bg; g.fillRect(0, 0, c.width, c.height);
    const f = side.pages[0]?.filter; if (f && f !== 'none') g.filter = f; // bake "dark pages" in, so nothing is filtered per frame
    for (const p of side.pages) {
      const x0 = Math.max(sx, p.x), x1 = Math.min(sx + sw, p.x + p.w), y0 = Math.max(sy, p.y), y1 = Math.min(sy + sh, p.y + p.h);
      if (x1 <= x0 || y1 <= y0 || !p.canvas.width) continue;
      const kx = p.canvas.width / p.w, ky = p.canvas.height / p.h;
      g.drawImage(p.canvas, (x0 - p.x) * kx, (y0 - p.y) * ky, (x1 - x0) * kx, (y1 - y0) * ky, (x0 - sx) * d, (y0 - sy) * d, (x1 - x0) * d, (y1 - y0) * d);
    }
    return c;
  }
  if (side.pic) {
    return el('div.flip-pic', { style: { backgroundImage: `url("${side.pic}")`, backgroundSize: `${side.hostW}px ${side.hostH}px`, backgroundPosition: `${-sx}px ${-sy}px` } });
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

  const before = await captureSide(host, view0, isPdf);
  // freeze the old picture on screen while the engine moves
  const layer = el('div.flip-layer');
  layer.append(el('div.flip-piece', { style: { left: region.x + 'px', top: region.y + 'px', width: region.w + 'px', height: region.h + 'px' } }, sliceOf(before, region.x, region.y, region.w, region.h)));
  host.append(layer);
  let moved;
  try { moved = await doStep(dir); } catch (e) { layer.remove(); releaseSide(before); throw e; }
  if (moved === false) { layer.remove(); releaseSide(before); return null; }
  await new Promise((r) => requestAnimationFrame(r));
  const after = await captureSide(host, getView(), isPdf);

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
  const sgn = side === 'right' ? 1 : -1;

  const frag = document.createDocumentFragment();
  if (staticPiece) {
    const [sx, sw] = staticPiece;
    frag.append(el('div.flip-piece', { style: { left: sx + 'px', top: region.y + 'px', width: sw + 'px', height: region.h + 'px' } }, sliceOf(before, sx, region.y, sw, region.h)));
  }
  // the soft shadow the lifted page casts: a fixed gradient, only moved/scaled/faded per frame
  const cast = el('div.flip-cast', { style: { top: region.y + 'px', height: region.h + 'px', left: '0px', width: '140px' } });
  frag.append(cast);

  const N = 8, OV = 1.5;
  const sw = leafW / N;
  const strips = [];
  for (let i = 0; i < N; i++) {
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
    // shading = a fixed gradient whose opacity changes (cheap for the graphics card, no repaint)
    const fShade = el('div.flip-shade' + (side === 'right' ? '.to-r' : '.to-l')), bShade = el('div.flip-shade' + (side === 'right' ? '.to-l' : '.to-r'));
    fFace.append(fShade); bFace.append(bShade);
    s.append(fFace, bFace);
    frag.append(s);
    strips.push({ s, fShade, bShade });
  }
  layer.replaceChildren(frag);
  layer.style.perspective = 'none';
  const rad = Math.PI / 180;
  let p = 0;

  function set(pr) {
    p = clamp(pr, 0, 1);
    const theta = thetaOf(p);
    const B = 62 * Math.pow(Math.sin(Math.PI * p), 0.85); // how much the paper bends
    let X = 0, Z = 0;
    for (let i = 0; i < N; i++) {
      const f = Math.pow(i / (N - 1), 1.35);
      const a = clamp(theta + motion * B * (f - 0.3), lo, hi);
      const st = strips[i];
      st.s.style.transform = `translate3d(${X.toFixed(2)}px,0,${Z.toFixed(2)}px) rotateY(${a.toFixed(2)}deg)`;
      const t = Math.abs(a) / 180; // 0 flat, 0.5 upright, 1 landed
      st.fShade.style.opacity = (0.55 * Math.pow(Math.sin(t * Math.PI / 2), 1.3)).toFixed(3);
      st.bShade.style.opacity = ((back ? 0.45 : 0.2) * Math.cos(t * Math.PI / 2)).toFixed(3);
      X += sgn * sw * Math.cos(a * rad); Z += -sgn * sw * Math.sin(a * rad);
    }
    // one page on screen: the turned leaf lifts away and fades instead of piling up beside the book
    if (!spread) layer.style.setProperty('--leaf-o', fwd ? (p > 0.5 ? Math.max(0, 1 - (p - 0.5) / 0.42) : 1) : (p < 0.5 ? Math.min(1, p / 0.42) : 1));
    const x = hinge + X;
    const k = Math.sin(Math.PI * p);
    const outward = x >= hinge ? 1 : -1;
    cast.style.transform = `translateX(${x.toFixed(1)}px) scaleX(${(outward * (0.25 + 0.75 * k)).toFixed(3)})`;
    cast.style.opacity = (0.9 * k).toFixed(3);
  }

  let raf = 0;
  function animate(target, { duration } = {}) {
    cancelAnimationFrame(raf);
    const from = p, dist = Math.abs(target - from);
    const D = duration ?? (spread ? 780 : 880) * Math.max(0.35, dist);
    return new Promise((res) => {
      let t0 = null;
      const step = (now) => {
        if (t0 == null) t0 = now; // start the clock on the first painted frame, so there is no jump
        const t = clamp((now - t0) / D, 0, 1);
        set(from + (target - from) * ease(t));
        if (t < 1) raf = requestAnimationFrame(step); else res();
      };
      raf = requestAnimationFrame(step);
    });
  }
  set(0);
  // let the browser prepare the layers before moving anything
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return {
    set, animate, get progress() { return p; },
    destroy() { cancelAnimationFrame(raf); layer.remove(); releaseSide(before); releaseSide(after); },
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
