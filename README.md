# Antigravity Motion Skills & Engine (Non-IDE)

Two single-responsibility Antigravity Agent Skills + a lightweight local Motion Engine for compiling Lottie JSON, previewing animations in a transparent studio, and exporting GIF/Animated WebP assets.

---

## 1. Prerequisites

- **Node.js** (v18+ or v20+ LTS) and `npm`
- **Antigravity** (Non-IDE / App or CLI)
- **Optional — `ffmpeg`** (required for **Animated WebP** export; **GIF** export works either with `ffmpeg` or via the built-in Node GIF encoder):
  - **macOS:** `brew install ffmpeg`
  - **Windows:** `winget install Gyan.FFmpeg` *(restart your terminal afterward so `ffmpeg` is on `PATH`)*
  - **Linux (Debian/Ubuntu):** `sudo apt update && sudo apt install -y ffmpeg`

---

## 2. First-Time Installation in Antigravity

### Step 1: Get the Engine & Skills
Unzip `UX-animation-engine-agy.zip` (or clone the repository) to a folder on your machine, e.g. `UX-animation-engine-agy/`.

### Step 2: Connect the Skills to Antigravity
Choose **one** of the following:

- **Option A — Open Folder as Workspace (Recommended):**
  Select/open the `UX-animation-engine-agy/` folder as your active workspace in Antigravity (Non-IDE). Antigravity automatically discovers workspace skills in `.agents/skills/`:
  - `.agents/skills/ux-svg-animator`
  - `.agents/skills/ui-interaction-architect`

- **Option B — Install Globally (Available in Any Project):**
  Copy both skill folders into your user skills directory (`~/.gemini/antigravity/skills/` on macOS/Linux or `%USERPROFILE%\.gemini\antigravity\skills\` on Windows), and keep `motion-engine/` in the project where you run previews/exports.

### Step 3: Install Motion Engine Dependencies (Per Device / OS)
`node_modules/` is intentionally excluded from Git/zip packages because Playwright's Chromium binary is OS- and architecture-specific. Always install on the target machine:

```bash
cd motion-engine
npm install
npx playwright install chromium
```

> **Note:** Compiling Lottie JSON (`lottie-compiler.mjs`) and running the Preview Studio (`preview-server.mjs`) use Node.js built-ins only. Playwright Chromium is required for **Export GIF** and **Export WebP**.

---

## 3. Verify Your Setup

1. Compile or point to any Lottie JSON in `motion-engine/output/` and start the Preview Studio:
   ```bash
   node motion-engine/preview-server.mjs --mode=lottie --file=motion-engine/output/animation.json
   ```
   *(If port `4173` is already in use, pass `--port=4174`.)*
2. Open `http://localhost:4173` in your browser to inspect the animation on a transparent stage with Play/Pause, Loop toggle, speed selector (`0.25x–1.5x`), Stage backdrop switcher, **Export JSON**, **Export GIF**, and **Export WebP**.

---

## 4. Workflows in Antigravity

1. **UX SVG Motion (SVG / Icon -> Animation + Lottie JSON)**
   Drop an `.svg` (or icon image) into Antigravity and prompt:
   > `@[.agents/skills/ux-svg-animator] Animate this as a gentle empty-state loop with anticipation and subtle follow-through.`

2. **UI Interaction Design (UI Frame -> Interactive Prototype + Code)**
   Drop a UI screenshot or Figma SVG and prompt:
   > `@[.agents/skills/ui-interaction-architect] Morph the CTA button into a loading pill, then expand the card into a success state with staggered items.`

3. **Optional Raster Exports (GIF / WebP)**
   Add `"export as transparent WebP (2x)"` or `"also give me a GIF"` to any prompt, click **Export GIF** / **Export WebP** in the Preview Studio (`http://localhost:4173`), or run directly:
   ```bash
   node motion-engine/export-media.mjs --source=motion-engine/output/animation.json --format=gif --fps=24 --transparent=true
   ```
