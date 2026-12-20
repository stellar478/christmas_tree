# Immersive 3D ASCII Christmas Tree

An interactive, full-viewport 3D ASCII Christmas Tree digital art installation built with HTML5, CSS3, Vanilla JavaScript (ES Modules), Three.js, and a custom Z-buffered Canvas 2D ASCII renderer.

## Architecture Overview

- `index.html` — Full-viewport canvas stage, greeting overlay (`MERRY CHRISTMAS!`), translucent floating control panel, and Three.js ES module import map.
- `style.css` — Deep black/night styling, subtle glow typography, glassmorphic floating controls, and responsive breakpoints for desktop, laptop, tablet, and mobile.
- `js/tree.js` — Mathematical 3D Christmas tree generator (`createChristmasTree`) producing thousands of volumetric foliage points across 9 radial drooping bough tiers, an inner shadow core, and a tapered bark trunk with 3D surface normals.
- `js/lighting.js` — Real-time directional key, fill, rim, and top-star lighting (`TreeLighting`) mapping scalar luminance and depth into the ASCII density ramp (`@ # % & W M B 8 X * + . :`) and precomputed multi-shade green/bark lookup tables.
- `js/asciiRenderer.js` — High-performance Z-buffered Canvas ASCII renderer (`AsciiRenderer`) projecting 3D Three.js world coordinates onto a responsive monospace grid with zero per-frame allocations and an offscreen additive bloom glow pass.
- `js/decorations.js` — 3D faceted golden star, Fibonacci-sampled spherical ornaments (red, yellow, blue, magenta), blinking lights, dual scalloped golden spiral garlands, and 6 wrapped 3D gift boxes with crossed ribbons and bows attached to the tree's coordinate space.
- `js/snow.js` — Independent multi-layer viewport snowfall particle system (`SnowSystem`) combining soft white dots, stars, and snowflake ASCII glyphs with parallax depth and sinusoidal drift.
- `js/animation.js` — 10-stage cinematic intro sequence, smooth 360-degree continuous rotation, greeting typing animation, and responsive Three.js camera framing (`AnimationController`).
- `js/controls.js` — Floating controls handler (Pause/Resume, Rotation Speed slider, Snow ON/OFF, Lights ON/OFF, Restart Intro, Fullscreen, plus `Space` and `R` keyboard shortcuts).
- `js/main.js` — Application bootstrap wiring all modules together.

## Running Locally

Because the app uses native ES Modules (`<script type="module">`), serve the `christmas-tree/` directory using any local HTTP development server:

### Option 1: Node.js (`npx serve`)
```bash
cd christmas-tree
npx serve .
```
Then open the printed `http://localhost:3000` URL in your browser.

### Option 2: VS Code Live Server
Open `christmas-tree/index.html` in VS Code and click **Go Live**.

### Option 3: Python 3
```bash
cd christmas-tree
python -m http.server 8080
```
Then open `http://localhost:8080`.
