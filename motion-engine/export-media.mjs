import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Usage:
 *   node motion-engine/export-media.mjs \
 *     --source=motion-engine/output/animation.json \
 *     --format=gif,webp \
 *     --fps=30 \
 *     --transparent=true \
 *     --scale=2 \
 *     --lossless=true \
 *     --width=480 --height=480
 */
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('='))
);

const sourcePath = path.resolve(args.source);
const formats = (args.format || 'webp').split(',').map((f) => f.trim().toLowerCase());
const fps = Number(args.fps) || 30;
const width = Number(args.width) || 480;
const height = Number(args.height) || 480;
const transparent = args.transparent !== 'false';
const scale = Number(args.scale) || 1; // 1 = standard, 2 = Retina 2x
const lossless = args.lossless === 'true';
const durationSec = Number(args.duration) || 2.0; // Used for HTML prototypes
const outDir = path.dirname(sourcePath);
const baseName = path.basename(sourcePath, path.extname(sourcePath));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-motion-'));
const isLottie = sourcePath.endsWith('.json');
const capturedRGBA = [];

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function decodePngRGBA(buf) {
  let pos = 8, w = 0, h = 0;
  const idats = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); }
    else if (type === 'IDAT') idats.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = w * 4;
  const px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= 4 ? px[y * stride + x - 4] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = (x >= 4 && y > 0) ? px[(y - 1) * stride + x - 4] : 0;
      let out = v;
      if (f === 1) out = (v + a) & 255;
      else if (f === 2) out = (v + b) & 255;
      else if (f === 3) out = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        out = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      px[y * stride + x] = out;
    }
  }
  return px;
}

const needFallbackGif = !hasFfmpeg() && formats.includes('gif');

async function captureFrames() {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale
  });

  if (isLottie) {
    const lottieData = fs.readFileSync(sourcePath, 'utf8');
    await page.setContent(`
      <!doctype html>
      <html>
        <head>
          <script src="https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js"></script>
          <style>
            html, body, #stage { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: ${transparent ? 'transparent' : '#ffffff'}; }
          </style>
        </head>
        <body>
          <div id="stage"></div>
          <script>
            window.__anim = lottie.loadAnimation({
              container: document.getElementById('stage'),
              renderer: 'svg',
              loop: false,
              autoplay: false,
              animationData: ${lottieData}
            });
          </script>
        </body>
      </html>
    `);

    const totalLottieFrames = await page.evaluate(() => window.__anim.totalFrames);
    const lottieFps = await page.evaluate(() => window.__anim.frameRate || 60);
    const totalOutFrames = Math.max(1, Math.round((totalLottieFrames / lottieFps) * fps));

    for (let i = 0; i < totalOutFrames; i++) {
      const targetFrame = (i / totalOutFrames) * totalLottieFrames;
      await page.evaluate((f) => window.__anim.goToAndStop(f, true), targetFrame);
      const pngBuf = await page.screenshot({
        path: path.join(tmpDir, `frame_${String(i).padStart(4, '0')}.png`),
        omitBackground: transparent
      });
      if (needFallbackGif) capturedRGBA.push(decodePngRGBA(pngBuf));
    }
  } else {
    await page.goto(`file://${sourcePath}`, { waitUntil: 'networkidle' });
    const totalFrames = Math.round(durationSec * fps);
    const intervalMs = 1000 / fps;

    await page.evaluate(() => window.__playDemo?.());

    for (let i = 0; i < totalFrames; i++) {
      await page.screenshot({
        path: path.join(tmpDir, `frame_${String(i).padStart(4, '0')}.png`),
        omitBackground: transparent
      });
      await page.waitForTimeout(intervalMs);
    }
  }

  await browser.close();
}

function encodeGifFallback(gifOut) {
  const pw = width * scale;
  const ph = height * scale;
  const delayCs = Math.max(2, Math.round(100 / fps));

  // Build compact global 256-color palette (index 0 = transparent, 1..255 = sampled/6-6-6 cube)
  const palette = new Uint8Array(256 * 3);
  const colorMap = new Map();
  let nextIdx = 1;
  // Seed with exact dominant colors from frames first
  for (const frame of capturedRGBA) {
    for (let i = 0; i < frame.length; i += 4) {
      if (frame[i + 3] < 128) continue;
      // Quantize mildly (step 4) so anti-aliased edges stay smooth while fitting 255 colors
      const r = frame[i] & 0xfc;
      const g = frame[i + 1] & 0xfc;
      const b = frame[i + 2] & 0xfc;
      const key = (r << 16) | (g << 8) | b;
      if (!colorMap.has(key) && nextIdx < 256) {
        colorMap.set(key, nextIdx);
        palette[nextIdx * 3] = frame[i];
        palette[nextIdx * 3 + 1] = frame[i + 1];
        palette[nextIdx * 3 + 2] = frame[i + 2];
        nextIdx++;
      }
    }
  }
  const nearestColor = (r, g, b) => {
    const key = ((r & 0xfc) << 16) | ((g & 0xfc) << 8) | (b & 0xfc);
    const exact = colorMap.get(key);
    if (exact !== undefined) return exact;
    let best = 1;
    let bestDist = Infinity;
    for (let idx = 1; idx < nextIdx; idx++) {
      const dr = r - palette[idx * 3];
      const dg = g - palette[idx * 3 + 1];
      const db = b - palette[idx * 3 + 2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDist) { bestDist = d; best = idx; }
    }
    return best;
  };

  const lzwEncode = (indices) => {
    const minCodeSize = 8;
    const clearCode = 256;
    const eoiCode = 257;
    const out = [minCodeSize];
    const bytes = [];
    let curByte = 0;
    let curBits = 0;
    const writeBits = (code, len) => {
      curByte |= code << curBits;
      curBits += len;
      while (curBits >= 8) {
        bytes.push(curByte & 0xff);
        curByte >>= 8;
        curBits -= 8;
      }
    };
    let codeSize = 9;
    let nextCode = 258;
    let dict = new Map();
    const reset = () => {
      dict = new Map();
      codeSize = 9;
      nextCode = 258;
    };
    writeBits(clearCode, codeSize);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const c = indices[i];
      const key = (prefix << 8) | c;
      if (dict.has(key)) {
        prefix = dict.get(key);
      } else {
        writeBits(prefix, codeSize);
        if (nextCode < 4096) {
          dict.set(key, nextCode++);
          if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
        } else {
          writeBits(clearCode, codeSize);
          reset();
        }
        prefix = c;
      }
    }
    writeBits(prefix, codeSize);
    writeBits(eoiCode, codeSize);
    if (curBits > 0) bytes.push(curByte & 0xff);

    for (let i = 0; i < bytes.length; i += 255) {
      const chunk = bytes.slice(i, i + 255);
      out.push(chunk.length, ...chunk);
    }
    out.push(0);
    return Buffer.from(out);
  };

  const chunks = [];
  const hdr = Buffer.alloc(13);
  hdr.write('GIF89a', 0, 'ascii');
  hdr.writeUInt16LE(pw, 6);
  hdr.writeUInt16LE(ph, 8);
  hdr[10] = 0xf7; // global color table, 256 colors
  hdr[11] = 0;
  hdr[12] = 0;
  chunks.push(hdr, Buffer.from(palette));

  // Netscape 2.0 infinite loop extension
  chunks.push(Buffer.from([0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 0x03, 0x01, 0x00, 0x00, 0x00]));

  for (const frame of capturedRGBA) {
    // Graphic Control Extension: disposal=2 (restore bg), transparent flag=1, index=0
    const gce = Buffer.from([0x21, 0xf9, 0x04, transparent ? 0x09 : 0x08, delayCs & 0xff, (delayCs >> 8) & 0xff, 0x00, 0x00]);
    const imgDesc = Buffer.alloc(10);
    imgDesc[0] = 0x2c;
    imgDesc.writeUInt16LE(0, 1);
    imgDesc.writeUInt16LE(0, 3);
    imgDesc.writeUInt16LE(pw, 5);
    imgDesc.writeUInt16LE(ph, 7);
    imgDesc[9] = 0x00;

    const indices = new Uint8Array(pw * ph);
    for (let p = 0; p < pw * ph; p++) {
      const i = p * 4;
      indices[p] = (transparent && frame[i + 3] < 128) ? 0 : nearestColor(frame[i], frame[i + 1], frame[i + 2]);
    }
    chunks.push(gce, imgDesc, lzwEncode(indices));
  }
  chunks.push(Buffer.from([0x3b]));
  fs.writeFileSync(gifOut, Buffer.concat(chunks));
  console.log(`Exported transparent GIF (built-in encoder) -> ${gifOut} (scale=${scale}x)`);
}

function encodeMedia() {
  const inputPattern = path.join(tmpDir, 'frame_%04d.png');
  const ffmpegAvailable = hasFfmpeg();

  if (formats.includes('gif')) {
    const gifOut = path.join(outDir, `${baseName}.gif`);
    if (!ffmpegAvailable) {
      encodeGifFallback(gifOut);
    } else {
      const palettePath = path.join(tmpDir, 'palette.png');
      execFileSync('ffmpeg', [
        '-y', '-framerate', String(fps), '-i', inputPattern,
        '-vf', `palettegen=stats_mode=diff:reserve_transparent=${transparent ? 1 : 0}`,
        palettePath
      ]);
      execFileSync('ffmpeg', [
        '-y', '-framerate', String(fps), '-i', inputPattern, '-i', palettePath,
        '-lavfi', 'paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
        '-loop', '0',
        gifOut
      ]);
      console.log(`Exported GIF  -> ${gifOut} (scale=${scale}x)`);
    }
  }

  if (formats.includes('webp')) {
    if (!ffmpegAvailable) {
      throw new Error('ffmpeg is required for Animated WebP export (install via: brew install ffmpeg)');
    }
    const webpOut = path.join(outDir, `${baseName}.webp`);

    execFileSync('ffmpeg', [
      '-y', '-framerate', String(fps), '-i', inputPattern,
      '-c:v', 'libwebp',
      '-pix_fmt', 'yuva420p',
      '-lossless', lossless ? '1' : '0',
      ...(lossless ? ['-q:v', '100'] : ['-q:v', '85']),
      '-compression_level', '6',
      '-loop', '0',
      webpOut
    ]);
    console.log(`Exported WebP -> ${webpOut} (scale=${scale}x, lossless=${lossless})`);
  }
}

try {
  await captureFrames();
  encodeMedia();
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
