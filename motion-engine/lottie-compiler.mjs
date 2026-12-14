import fs from 'node:fs';
import path from 'node:path';

/**
 * Usage: node lottie-compiler.mjs <input.svg> <motion-spec.json> <output.json>
 */
const [, , _svgPath, specPath, outPath] = process.argv;
if (!specPath || !outPath) {
  console.error('Usage: node lottie-compiler.mjs <input.svg> <motion-spec.json> <output.json>');
  process.exit(1);
}

const spec = JSON.parse(fs.readFileSync(path.resolve(specPath), 'utf8'));
const fps = spec.fps || 60;
const totalFrames = Math.round((spec.durationSec || 1.5) * fps);

const toLottieKeyframes = (frames = [], fallback, isScalar = false) => {
  if (!frames.length) return { a: 0, k: fallback };
  if (frames.length === 1) {
    const v = frames[0].v;
    return { a: 0, k: isScalar && Array.isArray(v) ? v[0] : v };
  }
  return {
    a: 1,
    k: frames.map((kf, i) => {
      const next = frames[i + 1];
      const base = { t: Math.round(kf.t * fps), s: kf.v };
      if (!next) return base;
      if (kf.hold) return { ...base, h: 1 };
      return {
        ...base,
        o: kf.o || { x: [0.167], y: [0.167] },
        i: kf.i || { x: [0.833], y: [0.833] }
      };
    })
  };
};

const compileLayers = (layers = []) =>
  layers.map((layer, idx) => {
    const out = {
      ddd: 0,
      ind: layer.ind ?? idx + 1,
      ty: layer.ty ?? 4,
      nm: layer.name || `layer_${idx + 1}`,
      sr: 1,
      ks: {
        o: toLottieKeyframes(layer.keyframes?.opacity, 100, true),
        r: toLottieKeyframes(layer.keyframes?.rotate, 0, true),
        p: toLottieKeyframes(layer.keyframes?.position, [...(layer.anchor || [200, 200]), 0]),
        a: { a: 0, k: [...(layer.anchor || [0, 0]), 0] },
        s: toLottieKeyframes(layer.keyframes?.scale, [100, 100, 100])
      },
      ip: layer.ip ?? 0,
      op: layer.op ?? totalFrames,
      st: 0
    };
    if (layer.parent != null) out.parent = layer.parent;
    if (layer.td != null) out.td = layer.td;
    if (layer.tt != null) out.tt = layer.tt;
    if (layer.refId != null) out.refId = layer.refId;
    if (layer.w != null) out.w = layer.w;
    if (layer.h != null) out.h = layer.h;
    if (layer.ty == null || layer.ty === 4) out.shapes = layer.shapes || [];
    if (layer.masksProperties) out.masksProperties = layer.masksProperties;
    return out;
  });

const lottie = {
  v: '5.12.2',
  fr: fps,
  ip: 0,
  op: totalFrames,
  w: spec.width || 400,
  h: spec.height || 400,
  nm: spec.name || 'Antigravity UX Motion',
  ddd: 0,
  assets: (spec.assets || []).map((asset) => ({
    ...asset,
    layers: asset.layers ? compileLayers(asset.layers) : undefined
  })),
  layers: compileLayers(spec.layers || [])
};

fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(path.resolve(outPath), JSON.stringify(lottie, null, 2));
console.log(`Compiled Lottie JSON -> ${outPath} (${totalFrames} frames @ ${fps}fps)`);
