(function () {
  const $ = id => document.getElementById(id);
  const ALIGN = JSON.parse($('align').textContent), SCRIPT = JSON.parse($('script').textContent);
  if (!window.THREE) { $('msg').textContent = 'three.js could not load (embedded copy missing). Rebuild with scripts/build.py.'; return; }
  const THREE = window.THREE, glc = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .9;
  renderer.outputEncoding = THREE.sRGBEncoding; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const S = createScene({ THREE, ALIGN, makeCanvas, renderer });
  const out = $('out'), ctx = out.getContext('2d'), audio = $('voice');
  let post = true; const grain = makeCanvas(128, 128); { const g = grain.getContext('2d'), im = g.createImageData(128, 128); for (let i = 0; i < 128 * 128; i++) { const v = 90 + ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 165 | 0; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); }
  let W = 720, H = 1280, t = 0, playing = false, speed = 1, last = 0, tags = true, rec = null;
  const FONT = '"Noto Sans Telugu","Nirmala UI","Gautami","Vani",sans-serif', COL = { g: '#3ddc84', r: '#ff4d4d', o: '#ffa534' };
  function setQ(q) { const m = { hi: [1080, 1920], md: [720, 1280], lo: [540, 960] }[q]; W = m[0]; H = m[1]; out.width = W; out.height = H; renderer.setSize(W, H, false); }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fit(text, px, maxW) { ctx.font = '600 ' + px + 'px ' + FONT; const w = ctx.measureText(text).width; return w > maxW ? px * maxW / w : px; }
  function draw(tt) {
    const d = S.update(tt, W / H, H); renderer.render(S.scene, S.camera); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(glc, 0, 0);
    if (post) { ctx.save(); ctx.filter = 'brightness(.75) contrast(2.4) blur(' + (W / 90) + 'px)'; ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .2; ctx.drawImage(glc, 0, 0); ctx.restore(); ctx.filter = 'none';
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, H * .72); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = .05; ctx.drawImage(grain, (Math.floor(tt * 24) * 97) % 200 - 200, (Math.floor(tt * 24) * 61) % 200 - 200, W + 400, H + 400); ctx.globalAlpha = 1; }
    const s = W / 1080; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (d.flash > .01) { ctx.fillStyle = 'rgba(190,225,255,' + Math.min(.9, d.flash) + ')'; ctx.fillRect(0, 0, W, H); }
    if (tags) {
      d.labels.forEach(l => { const x = Math.min(W * .9, Math.max(W * .1, (l.x + 1) / 2 * W)), y = Math.min(H * .86, Math.max(H * .14, (1 - l.y) / 2 * H)), px = fit(l.text, 34 * s, W * .5);
        ctx.globalAlpha = l.a; ctx.font = '600 ' + px + 'px ' + FONT; ctx.lineWidth = 7 * s; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(l.text, x, y); ctx.fillStyle = '#fff'; ctx.fillText(l.text, x, y);
        ctx.fillStyle = COL[l.c]; ctx.beginPath(); ctx.arc(x, y + px, 6 * s, 0, 7); ctx.fill(); });
      d.pills.forEach((p, i) => { const px = fit(p.text, 46 * s, W * .84), pad = 34 * s; ctx.font = '600 ' + px + 'px ' + FONT; const w = ctx.measureText(p.text).width + pad * 2 + 30 * s, h = px * 1.9, x = W / 2 - w / 2, y = H * .075 + i * (h + 10 * s);
        ctx.globalAlpha = p.a; ctx.fillStyle = 'rgba(10,14,22,.8)'; rr(x, y, w, h, h / 2); ctx.fill(); ctx.fillStyle = COL[p.c]; ctx.beginPath(); ctx.arc(x + pad * .8, y + h / 2, 9 * s, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(p.text, x + pad * .8 + 22 * s, y + h / 2 + 2 * s); ctx.textAlign = 'center'; });
      ctx.globalAlpha = 1;
    }
    if (d.end > .01) { ctx.fillStyle = 'rgba(0,0,0,' + d.end * .5 + ')'; ctx.fillRect(0, 0, W, H); endCard(d.endT, d.end, s); }
    if (d.fade > .005) { ctx.fillStyle = 'rgba(0,0,0,' + d.fade + ')'; ctx.fillRect(0, 0, W, H); }
  }
  // ---- end card: animated Subscribe button + bell (no text in Telugu)
  const easeOutBack = k => { k = Math.max(0, Math.min(1, k)); const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  function bell(cx, cy, sz, ang, col) {
    ctx.save(); ctx.translate(cx, cy - sz * .5); ctx.rotate(ang); ctx.translate(0, sz * .5); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-.38 * sz, -.1 * sz); ctx.arc(0, -.1 * sz, .38 * sz, Math.PI, 0); ctx.lineTo(.38 * sz, .15 * sz);
    ctx.quadraticCurveTo(.38 * sz, .3 * sz, .55 * sz, .36 * sz); ctx.lineTo(-.55 * sz, .36 * sz); ctx.quadraticCurveTo(-.38 * sz, .3 * sz, -.38 * sz, .15 * sz); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -.5 * sz, .07 * sz, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(0, .47 * sz, .12 * sz, 0, 7); ctx.fill(); ctx.restore();
  }
  function endCard(u, a, s) {
    const cx = W / 2, cy = H * .5, bw = 440 * s, bh = 140 * s, gap = 36 * s, cd = 140 * s, tot = bw + gap + cd, x0 = cx - tot / 2;
    const pop = easeOutBack(u / .6), tap = u > 1.7 && u < 1.9 ? .93 : 1, done = u > 1.75, ring = Math.max(0, u - 1.9), sc = Math.max(.01, pop) * tap;
    ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.1); ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 24 * s;
    ctx.fillStyle = done ? '#3a3a3a' : '#ff0000'; rr(x0, cy - bh / 2, bw, bh, bh / 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 ' + (done ? 52 : 58) * s + 'px Arial, Helvetica, sans-serif'; ctx.fillText(done ? 'Subscribed' : 'SUBSCRIBE', x0 + bw / 2, cy + 3 * s);
    const bx = x0 + bw + gap + cd / 2; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 24 * s; ctx.fillStyle = done ? '#fff' : 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.arc(bx, cy, cd / 2, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    const swing = ring > 0 ? Math.sin(ring * 14) * .5 * Math.exp(-ring * .9) : 0; bell(bx, cy + 6 * s, 62 * s, swing, done ? '#202020' : '#ffffff');
    if (ring > 0 && ring < 1.4) { ctx.strokeStyle = 'rgba(255,255,255,' + (1 - ring / 1.4) * .8 + ')'; ctx.lineWidth = 6 * s; [1, -1].forEach(d2 => { ctx.beginPath(); ctx.arc(bx, cy - 4 * s, (cd / 2 + 14 * s) + ring * 22 * s, d2 > 0 ? -.75 : Math.PI - .35 + 0, d2 > 0 ? -.2 : Math.PI + .2); ctx.stroke(); }); }
    ctx.restore();
    if (u > .9 && u < 2.6) { const k = Math.min(1, (u - .9) / .8), e = k * k * (3 - 2 * k), px = lerp2(x0 + bw * .95, x0 + bw * .62, e), py = lerp2(cy + 230 * s, cy + 18 * s, e), al = u < 2.2 ? 1 : 1 - (u - 2.2) / .4, z = s * (u > 1.7 && u < 1.9 ? .9 : 1);
      ctx.save(); ctx.globalAlpha = Math.max(0, al); ctx.translate(px, py); ctx.scale(z, z); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); [[0, 0], [0, 40], [10, 31], [17, 46], [25, 43], [18, 29], [31, 29]].forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
  }
  const lerp2 = (a, b, k) => a + (b - a) * k;
  function cur() { let c = -1; S.S.forEach((q, i) => { if (t >= q.a) c = i; }); return c; }
  let shown = -2;
  function ui() { $('scrub').value = t / S.T_END * 1000; $('time').textContent = t.toFixed(1) + ' / ' + S.T_END.toFixed(1) + ' s'; const c = cur(); if (c !== shown) { shown = c; document.querySelectorAll('#panel p').forEach((p, i) => p.className = i === c ? 'on' : ''); const el = document.querySelector('#panel p.on'); if (el) el.scrollIntoView({ block: 'nearest' }); } }
  function seek(x) { t = Math.max(0, Math.min(S.T_END, x)); const a = t - S.INTRO; if (a >= 0 && a < (audio.duration || 1e9)) audio.currentTime = a; else { audio.pause(); audio.currentTime = 0; } draw(t); ui(); }
  function loop(now) {
    requestAnimationFrame(loop);
    if (playing) { const dt = (now - last) / 1000 * speed; last = now; const a = t - S.INTRO;
      if (a >= 0 && a < (audio.duration || 0)) { if (audio.paused) { audio.currentTime = a; audio.playbackRate = speed; audio.play().catch(() => { }); } else t = audio.currentTime + S.INTRO; if (!audio.paused && Math.abs(audio.currentTime - a) > .3) audio.currentTime = a; } else { if (!audio.paused) audio.pause(); t += dt; }
      if (t >= S.T_END) { t = S.T_END; playing = false; audio.pause(); $('play').textContent = '▶'; if (rec) stopRec(); } draw(t); ui(); } else last = now;
  }
  function play() { if (t >= S.T_END - .05) seek(0); playing = !playing; $('play').textContent = playing ? '❚❚' : '▶'; if (!playing) audio.pause(); last = performance.now(); }
  let ac = null, dest = null;
  function startRec() { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); const s = ac.createMediaElementSource(audio); dest = ac.createMediaStreamDestination(); s.connect(dest); s.connect(ac.destination); }
    const stream = out.captureStream(30); dest.stream.getAudioTracks().forEach(x => stream.addTrack(x)); const ch = []; rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 12e6 });
    rec.ondataavailable = e => ch.push(e.data); rec.onstop = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(ch, { type: 'video/webm' })); a.download = 'nuclear_power_plant.webm'; a.click(); rec = null; }; seek(0); speed = 1; $('speed').value = 1; rec.start(); playing = true; last = performance.now(); $('play').textContent = '❚❚'; }
  function stopRec() { if (rec && rec.state !== 'inactive') rec.stop(); }
  $('play').onclick = play; $('scrub').oninput = e => seek(e.target.value / 1000 * S.T_END); $('speed').onchange = e => { speed = +e.target.value; audio.playbackRate = speed; };
  $('q').onchange = e => { setQ(e.target.value); draw(t); }; $('tags').onchange = e => { tags = e.target.checked; draw(t); };
  $('rec').onclick = () => rec ? stopRec() : startRec(); $('fs').onclick = () => out.requestFullscreen && out.requestFullscreen();
  $('png').onclick = () => out.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'frame_' + t.toFixed(2) + '.png'; a.click(); });
  $('frames').onclick = async () => { const a = parseFloat(prompt('Start seconds', '0')), b = parseFloat(prompt('End seconds', '5')); if (isNaN(a) || isNaN(b)) return; for (let x = a, n = 0; x <= b && n < 600; x += 1 / 30, n++) { draw(x); await new Promise(r => out.toBlob(bl => { const l = document.createElement('a'); l.href = URL.createObjectURL(bl); l.download = 'f' + String(n).padStart(5, '0') + '.png'; l.click(); setTimeout(r, 60); })); } seek(t); };
  $('scr').onclick = () => $('panel').classList.toggle('hide');
  $('dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([SCRIPT.join('\n\n')], { type: 'text/plain' })); a.download = 'voiceover_script_te.txt'; a.click(); };
  $('file').onchange = e => { if (e.target.files[0]) { audio.src = URL.createObjectURL(e.target.files[0]); alert('Voice replaced. Sentence timing still uses the embedded alignment; re-run scripts/align_voice.py for a new recording.'); } };
  document.addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); play(); } else if (e.code === 'ArrowRight') seek(t + 2); else if (e.code === 'ArrowLeft') seek(t - 2); });
  $('panel').innerHTML = SCRIPT.map((l, i) => '<p onclick="window.__seek(' + (S.S[i].a) + ')">' + l + '</p>').join(''); window.__seek = seek; window.__setPost = v => { post = v; };
  setQ('md'); requestAnimationFrame(loop);
  (document.fonts && document.fonts.load ? document.fonts.load('600 40px "Noto Sans Telugu"', 'తెలుగు') : Promise.resolve()).catch(() => { }).then(() => seek(0));
})();
