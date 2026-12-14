# Antigravity Motion Skills & Engine (Non-IDE)

Two single-responsibility Agent Skills + one lightweight local Motion Engine for Antigravity (App or CLI).

## Setup

```bash
cd motion-engine
npm install
npx playwright install chromium
```

Ensure `ffmpeg` is installed and available on your `PATH` if you plan to export GIF or Animated WebP files.

## Workflows

1. **UX Motion (SVG -> Animation + Lottie JSON)**
   Drop an `.svg` file into Antigravity and prompt:
   > `/ux-svg-animator Animate this as a gentle empty-state loop with anticipation and subtle follow-through.`

2. **Interaction Design (UI Frame -> Interactive Prototype + Code)**
   Drop a UI screenshot or Figma SVG and prompt:
   > `/ui-interaction-architect Morph the CTA button into a loading pill, then expand the card into a success state with staggered items.`

3. **Optional Raster Exports (GIF / WebP)**
   Add "export as transparent WebP (2x)" or "also give me a GIF" to any prompt, or click the **Export GIF** / **Export WebP** buttons in the local Preview Studio (`http://localhost:4173`).
