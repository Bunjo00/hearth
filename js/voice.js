// Voice notes: record with the microphone, play back inline.
import { el, icon, modal, toast } from './util.js';
import { getAudio } from './state.js';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function recordVoice(context) {
  return new Promise(async (resolve) => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { toast('Recording is not supported in this browser'); return resolve(null); }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { toast('Microphone permission was not given', { ms: 4000 }); return resolve(null); }
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
    const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const actx = new AudioContext(); const an = actx.createAnalyser(); an.fftSize = 256;
    actx.createMediaStreamSource(stream).connect(an);
    const cv = el('canvas.rec-wave', { width: 360, height: 70 });
    const time = el('div.rec-time', '0:00');
    const btn = el('button.rec-btn', { title: 'Start recording', html: icon('mic', 30) });
    let t0 = 0, timer, raf, result = null, finished = false;
    const draw = () => {
      const g = cv.getContext('2d'), d = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(d);
      g.clearRect(0, 0, cv.width, cv.height); const color = getComputedStyle(cv).color;
      g.fillStyle = color; const bars = 40;
      for (let i = 0; i < bars; i++) { const v = d[Math.floor(i * d.length / bars / 1.6)] / 255; const h = 4 + v * 60; g.globalAlpha = 0.35 + v * 0.65; g.beginPath(); g.roundRect(i * 9, (70 - h) / 2, 5, h, 3); g.fill(); }
      raf = requestAnimationFrame(draw);
    };
    draw();
    const cleanup = () => { cancelAnimationFrame(raf); clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); actx.close(); };
    btn.onclick = () => {
      if (rec.state === 'inactive' && !t0) {
        rec.start(250); t0 = Date.now(); btn.classList.add('live'); btn.innerHTML = icon('stop', 28); btn.title = 'Stop';
        timer = setInterval(() => (time.textContent = fmt((Date.now() - t0) / 1000)), 250);
      } else if (rec.state === 'recording') {
        rec.onstop = () => { result = { blob: new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), duration: (Date.now() - t0) / 1000 }; finished = true; m.close(); };
        rec.stop();
      }
    };
    const m = modal({
      title: 'Voice note',
      body: el('div.recorder', context ? el('p.muted.quote-sm', context) : null, cv, time, btn, el('p.muted.small', 'Tap to start, tap again to save.')),
      onClose: () => { if (rec.state === 'recording' && !finished) { rec.onstop = null; rec.stop(); } cleanup(); resolve(result); },
    });
  });
}

export function voicePlayer(audioId, duration, annot) {
  const wrap = el('div.voice');
  const btn = el('button.icon-btn.small', { title: 'Play voice note', html: icon('play', 16) });
  const bar = el('div.voice-bar', el('div.voice-fill'));
  const label = el('span.muted.small', duration ? fmt(duration) : 'voice');
  let audio;
  btn.onclick = async (e) => {
    e.stopPropagation();
    if (!audio) {
      const blob = await getAudio(audioId, annot); if (!blob) return toast('Recording not available offline');
      audio = new Audio(URL.createObjectURL(blob));
      audio.ontimeupdate = () => { const d = isFinite(audio.duration) ? audio.duration : duration || 1; bar.firstChild.style.width = (audio.currentTime / d) * 100 + '%'; label.textContent = fmt(audio.currentTime); };
      audio.onended = () => { btn.innerHTML = icon('play', 16); bar.firstChild.style.width = '0'; label.textContent = duration ? fmt(duration) : 'voice'; };
    }
    if (audio.paused) { audio.play(); btn.innerHTML = icon('pause', 16); } else { audio.pause(); btn.innerHTML = icon('play', 16); }
  };
  bar.onclick = (e) => { e.stopPropagation(); if (!audio) return; const r = bar.getBoundingClientRect(); const d = isFinite(audio.duration) ? audio.duration : duration; audio.currentTime = ((e.clientX - r.left) / r.width) * d; };
  wrap.append(el('span.voice-ico', { html: icon('mic', 14) }), btn, bar, label);
  return wrap;
}
