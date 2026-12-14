import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split('='))
);
const mode = args.mode || 'lottie'; // 'lottie' | 'prototype'
const targetFile = path.resolve(args.file || 'motion-engine/output/animation.json');
const PORT = Number(args.port) || 4173;

const lottieStudioHTML = () => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Antigravity Motion Studio — Lottie Preview</title>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js"></script>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #0f1115; color: #f3f4f6; display: grid; grid-template-rows: 1fr auto; height: 100vh; }
    .stage {
      display: grid;
      place-items: center;
      background-color: #ffffff;
      background-image:
        linear-gradient(45deg, #eef2f6 25%, transparent 25%),
        linear-gradient(-45deg, #eef2f6 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #eef2f6 75%),
        linear-gradient(-45deg, transparent 75%, #eef2f6 75%);
      background-size: 24px 24px;
      background-position: 0 0, 0 12px, 12px -12px, -12px 0;
    }
    .stage.bg-white { background: #ffffff; }
    .stage.bg-dark { background: radial-gradient(#262a34 1px, transparent 1px) #0f1115; background-size: 20px 20px; }
    #canvas { width: min(760px, 92vw); height: min(460px, 75vh); background: transparent; border: none; }
    .controls { display: flex; gap: 10px; align-items: center; padding: 14px 20px; background: #161920; border-top: 1px solid #2b303c; flex-wrap: wrap; }
    button, select { background: #262b36; color: #fff; border: 1px solid #3a4152; padding: 8px 12px; border-radius: 8px; cursor: pointer; }
    input[type="range"] { flex: 1; min-width: 140px; }
    .primary { background: #3b82f6; border-color: #3b82f6; font-weight: 600; }
  </style>
</head>
<body>
  <div class="stage" id="stage"><div id="canvas"></div></div>
  <div class="controls">
    <button id="playBtn">Pause</button>
    <button id="loopBtn" class="primary">Loop: On</button>
    <input id="scrubber" type="range" min="0" max="100" value="0" />
    <select id="speed">
      <option value="0.25">0.25x</option>
      <option value="0.5">0.5x</option>
      <option value="1" selected>1x</option>
      <option value="1.5">1.5x</option>
    </select>
    <select id="backdrop" title="Preview backdrop (output stays transparent)">
      <option value="transparent" selected>Stage: Transparent</option>
      <option value="white">Stage: White</option>
      <option value="dark">Stage: Dark</option>
    </select>
    <a href="/asset.json" download="animation.json"><button class="primary">Export JSON</button></a>
    <a href="/export?format=gif"><button>Export GIF</button></a>
    <a href="/export?format=webp"><button>Export WebP</button></a>
  </div>
  <script>
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const anim = lottie.loadAnimation({
      container: document.getElementById('canvas'),
      renderer: 'svg',
      loop: !reducedMotion,
      autoplay: !reducedMotion,
      path: '/asset.json'
    });
    const scrubber = document.getElementById('scrubber');
    const playBtn = document.getElementById('playBtn');
    const loopBtn = document.getElementById('loopBtn');
    let playing = !reducedMotion;
    let looping = !reducedMotion;
    if (reducedMotion) {
      playBtn.textContent = 'Play';
      loopBtn.textContent = 'Loop: Off';
      loopBtn.classList.remove('primary');
    }

    anim.addEventListener('DOMLoaded', () => {
      scrubber.max = anim.totalFrames;
      if (reducedMotion) {
        const restingFrame = Math.round(anim.totalFrames * 0.65);
        anim.goToAndStop(restingFrame, true);
        scrubber.value = restingFrame;
      }
    });
    anim.addEventListener('enterFrame', (e) => { scrubber.value = Math.round(e.currentTime); });
    scrubber.addEventListener('input', (e) => { anim.goToAndStop(Number(e.target.value), true); playing = false; playBtn.textContent = 'Play'; });
    playBtn.addEventListener('click', () => { playing ? anim.pause() : anim.play(); playing = !playing; playBtn.textContent = playing ? 'Pause' : 'Play'; });
    loopBtn.addEventListener('click', () => {
      looping = !looping;
      anim.loop = looping;
      loopBtn.textContent = looping ? 'Loop: On' : 'Loop: Off';
      loopBtn.classList.toggle('primary', looping);
    });
    document.getElementById('speed').addEventListener('change', (e) => anim.setSpeed(Number(e.target.value)));
    document.getElementById('backdrop').addEventListener('change', (e) => {
      const stage = document.getElementById('stage');
      stage.classList.remove('bg-white', 'bg-dark');
      if (e.target.value === 'white') stage.classList.add('bg-white');
      if (e.target.value === 'dark') stage.classList.add('bg-dark');
    });
  </script>
</body>
</html>`;

http.createServer((req, res) => {
  if (req.url.startsWith('/export')) {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const format = url.searchParams.get('format') === 'gif' ? 'gif' : 'webp';

    try {
      execFileSync('node', [
        path.join(__dirname, 'export-media.mjs'),
        `--source=${targetFile}`,
        `--format=${format}`,
        `--fps=${format === 'gif' ? 24 : 30}`,
        '--transparent=true'
      ]);

      const outFile = targetFile.replace(/\.(json|html)$/, `.${format}`);
      res.writeHead(200, {
        'Content-Type': format === 'gif' ? 'image/gif' : 'image/webp',
        'Content-Disposition': `attachment; filename="motion-export.${format}"`
      });
      return fs.createReadStream(outFile).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      return res.end(`Export failed: ${err.stderr?.toString() || err.message}`);
    }
  }

  if (req.url === '/asset.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return fs.createReadStream(targetFile).pipe(res);
  }

  if (mode === 'prototype') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return fs.createReadStream(targetFile).pipe(res);
  }

  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(lottieStudioHTML());
}).listen(PORT, () => {
  console.log(`Preview Studio running at http://localhost:${PORT} (mode: ${mode})`);
});
