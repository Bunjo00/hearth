// Page-turn effects: "slide" (regular) and "book" (3D leaf turning on the spine),
// plus a soft synthesized paper sound.
import { el } from './util.js';

function snapshot(view) {
  const c = view.cloneNode(true);
  c.classList.add('turn-snap');
  const src = view.querySelectorAll('canvas'), dst = c.querySelectorAll('canvas');
  src.forEach((cv, i) => { try { dst[i].getContext('2d').drawImage(cv, 0, 0); } catch {} });
  c.querySelectorAll('.textLayer').forEach((t) => t.remove());
  return c;
}
function syncScroll(view, clone) {
  for (const sel of ['.pv-scroller', '.fv-clip']) {
    const a = view.querySelector(sel), b = clone.querySelector(sel);
    if (a && b) { b.scrollTop = a.scrollTop; b.scrollLeft = a.scrollLeft; }
  }
}

const anim = (node, frames, opts) => node.animate(frames, { fill: 'forwards', ...opts }).finished;

export async function turnPage(stage, view, dir, style, doStep, spread = false) {
  if (style === 'none' || !view || matchMedia('(prefers-reduced-motion: reduce)').matches) return doStep();
  const layer = el('div.turn-layer');
  const before = snapshot(view);
  layer.append(before); stage.append(layer); syncScroll(view, before);
  let moved;
  try { moved = await doStep(); } catch (e) { layer.remove(); throw e; }
  if (moved === false) { layer.remove(); return false; }
  const after = snapshot(view);

  if (style === 'slide') {
    view.style.visibility = 'hidden';
    layer.prepend(after); syncScroll(view, after);
    await Promise.all([
      anim(before, [{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${-dir * 35}%)`, opacity: 0 }], { duration: 340, easing: 'cubic-bezier(.3,.7,.3,1)' }),
      anim(after, [{ transform: `translateX(${dir * 12}%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.3,.7,.3,1)' }),
    ]);
    view.style.visibility = ''; layer.remove();
    return moved;
  }

  // ---- book style ----
  const shade = (leaf, from, to, dur, delay = 0) => {
    const s = el('div.leaf-shade'); leaf.append(s);
    return anim(s, [{ opacity: from }, { opacity: to }], { duration: dur, delay, easing: 'ease-in' });
  };
  const D = spread ? 380 : 620;
  if (!spread) {
    if (dir > 0) {
      // old page lifts off from the right and turns over the spine (left edge)
      before.style.transformOrigin = 'left center';
      before.classList.add('leaf');
      const under = el('div.under-shadow'); layer.prepend(under);
      await Promise.all([
        anim(before, [{ transform: 'perspective(2200px) rotateY(0deg)' }, { transform: 'perspective(2200px) rotateY(-28deg)', offset: 0.35 }, { transform: 'perspective(2200px) rotateY(-92deg)' }], { duration: D, easing: 'cubic-bezier(.45,.05,.55,.95)' }),
        shade(before, 0, 0.55, D),
        anim(under, [{ opacity: 0.5 }, { opacity: 0 }], { duration: D }),
      ]);
    } else {
      // previous page swings back down on top
      layer.append(after); syncScroll(view, after);
      after.style.transformOrigin = 'left center'; after.classList.add('leaf');
      await Promise.all([
        anim(after, [{ transform: 'perspective(2200px) rotateY(-92deg)' }, { transform: 'perspective(2200px) rotateY(-25deg)', offset: 0.7 }, { transform: 'perspective(2200px) rotateY(0deg)' }], { duration: D, easing: 'cubic-bezier(.45,.05,.55,.95)' }),
        shade(after, 0.55, 0, D),
      ]);
    }
    layer.remove();
    return moved;
  }

  // two-page spread: turn the leaf around the centre spine in two halves
  const half = (node, side) => { node.style.clipPath = side === 'left' ? 'inset(0 50% 0 0)' : 'inset(0 0 0 50%)'; node.style.transformOrigin = '50% 50%'; node.classList.add('leaf'); return node; };
  if (dir > 0) {
    const oldLeft = half(before.cloneNode(true), 'left'); oldLeft.classList.remove('leaf');
    copyCanvases(before, oldLeft);
    const oldRight = half(before, 'right');
    const newLeft = half(after, 'left');
    layer.replaceChildren(oldLeft, oldRight);
    syncScroll(view, oldLeft); syncScroll(view, oldRight);
    await Promise.all([anim(oldRight, [{ transform: 'perspective(2600px) rotateY(0deg)' }, { transform: 'perspective(2600px) rotateY(-90deg)' }], { duration: D, easing: 'ease-in' }), shade(oldRight, 0, 0.5, D)]);
    oldRight.remove(); layer.append(newLeft); syncScroll(view, newLeft);
    await Promise.all([anim(newLeft, [{ transform: 'perspective(2600px) rotateY(90deg)' }, { transform: 'perspective(2600px) rotateY(0deg)' }], { duration: D, easing: 'ease-out' }), shade(newLeft, 0.5, 0, D)]);
  } else {
    const oldRight = half(before.cloneNode(true), 'right'); oldRight.classList.remove('leaf'); copyCanvases(before, oldRight);
    const oldLeft = half(before, 'left');
    const newRight = half(after, 'right');
    layer.replaceChildren(oldRight, oldLeft);
    syncScroll(view, oldLeft); syncScroll(view, oldRight);
    await Promise.all([anim(oldLeft, [{ transform: 'perspective(2600px) rotateY(0deg)' }, { transform: 'perspective(2600px) rotateY(90deg)' }], { duration: D, easing: 'ease-in' }), shade(oldLeft, 0, 0.5, D)]);
    oldLeft.remove(); layer.append(newRight); syncScroll(view, newRight);
    await Promise.all([anim(newRight, [{ transform: 'perspective(2600px) rotateY(-90deg)' }, { transform: 'perspective(2600px) rotateY(0deg)' }], { duration: D, easing: 'ease-out' }), shade(newRight, 0.5, 0, D)]);
  }
  layer.remove();
  return moved;
}

function copyCanvases(from, to) {
  const a = from.querySelectorAll('canvas'), b = to.querySelectorAll('canvas');
  a.forEach((cv, i) => { try { b[i].getContext('2d').drawImage(cv, 0, 0); } catch {} });
}

// ---- paper sound ----
let actx;
export function pageSound(volume = 0.5) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const dur = 0.42, n = Math.floor(actx.sampleRate * dur);
    const buf = actx.createBuffer(1, n, actx.sampleRate); const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = last * (Math.random() < 0.002 ? 3 : 1); }
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(1200, actx.currentTime); bp.frequency.exponentialRampToValueAtTime(4200, actx.currentTime + dur * 0.6);
    const g = actx.createGain(); const t = actx.currentTime;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * volume, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(actx.destination); src.start();
  } catch {}
}
