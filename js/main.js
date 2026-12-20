import * as THREE from 'three';
import { createChristmasTree } from './tree.js';
import { createDecorations } from './decorations.js';
import { TreeLighting } from './lighting.js';
import { AsciiRenderer } from './asciiRenderer.js';
import { SnowSystem } from './snow.js';
import { AnimationController } from './animation.js';
import { initControls } from './controls.js';

/**
 * Application entry point.
 * Sets up the Three.js scene, perspective camera, 3D tree geometry,
 * decorations, lighting, ASCII Z-buffer renderer, snow particle system,
 * cinematic intro animation, responsive resize handling, and controls.
 */
function bootstrap() {
  const canvas = document.getElementById('ascii-canvas');
  const greetingOverlay = document.getElementById('greeting-overlay');
  const greetingTextEl = document.getElementById('greeting-text');
  const greetingCursorEl = document.getElementById('greeting-cursor');

  // 1. Three.js Scene & Perspective Camera
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 2.0, 50.0);

  // 2. Build 3D Christmas Tree Geometry (scaled comfortably by viewport)
  const isCompactDevice = window.innerWidth < 640;
  const treeData = createChristmasTree({
    foliageTargetCount: isCompactDevice ? 5200 : 7200,
    trunkTargetCount: isCompactDevice ? 460 : 640,
  });
  scene.add(treeData.group);

  // 3. Attach 3D Star, Ornaments, Lights, Garlands, and Gift Boxes
  const decorations = createDecorations(treeData.group);

  // 4. Lighting & Custom Canvas ASCII Renderer
  const lighting = new TreeLighting();
  const asciiRenderer = new AsciiRenderer(canvas, lighting);

  // 5. Independent Viewport Snowfall Particle System
  const snowSystem = new SnowSystem(isCompactDevice ? 300 : 460);

  // 6. Cinematic Animation Controller
  const animationController = new AnimationController({
    scene,
    camera,
    treeData,
    decorations,
    renderer: asciiRenderer,
    snowSystem,
    greetingOverlay,
    greetingTextEl,
    greetingCursorEl,
  });

  // 7. Responsive Resize Handling
  const handleResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    asciiRenderer.resize(w, h);
    snowSystem.resize(w, h);
    animationController.updateCameraFraming(w, h);
  };

  window.addEventListener('resize', handleResize);
  handleResize();

  // 8. Wire Interactive Controls & Start 60 FPS Loop
  initControls(animationController);
  animationController.start();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
