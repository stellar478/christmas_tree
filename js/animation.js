import * as THREE from 'three';

const GREETING_MESSAGE = 'MERRY CHRISTMAS!';

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Orchestrates the 10-stage cinematic intro, continuous 360-degree Three.js
 * Y-axis rotation, greeting typing animation, snow/lights transitions, and
 * 60 FPS animation loop.
 */
export class AnimationController {
  constructor({
    scene,
    camera,
    treeData,
    decorations,
    renderer,
    snowSystem,
    greetingOverlay,
    greetingTextEl,
    greetingCursorEl,
  }) {
    this.scene = scene;
    this.camera = camera;
    this.treeData = treeData;
    this.decorations = decorations;
    this.renderer = renderer;
    this.snowSystem = snowSystem;
    this.greetingOverlay = greetingOverlay;
    this.greetingTextEl = greetingTextEl;
    this.greetingCursorEl = greetingCursorEl;

    this.isPaused = false;
    this.rotationSpeed = 0.65; // radians per second multiplier
    this.snowEnabled = true;
    this.lightsEnabled = true;

    this.introTime = 0;
    this.globalTime = 0;
    this.lastTimestamp = 0;
    this.rafId = null;

    // Shared frame state passed to renderer & decorations (zero per-frame alloc)
    this.state = {
      snowOpacity: 0,
      starReveal: 0,
      treeReveal: 0,
      ornamentReveal: 0,
      garlandReveal: 0,
      giftsReveal: 0,
      lightsEnabled: true,
    };

    this._lastTypedCount = -1;
    this._boundTick = this._tick.bind(this);
  }

  /**
   * Starts or resumes the RequestAnimationFrame loop.
   */
  start() {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this._boundTick);
  }

  setPaused(paused) {
    this.isPaused = paused;
  }

  setRotationSpeed(speed) {
    this.rotationSpeed = speed;
  }

  setSnowEnabled(enabled) {
    this.snowEnabled = enabled;
  }

  setLightsEnabled(enabled) {
    this.lightsEnabled = enabled;
    this.state.lightsEnabled = enabled;
  }

  /**
   * Resets the cinematic intro timeline back to pure black (stage 1)
   * and replays the full 10-step startup choreography.
   */
  restartIntro() {
    this.introTime = 0;
    this.treeData.group.rotation.y = 0;
    this._lastTypedCount = -1;
    this.greetingTextEl.textContent = '';
    this.greetingOverlay.classList.remove('visible');
    this.greetingCursorEl.classList.remove('done');
    this.state.snowOpacity = 0;
    this.state.starReveal = 0;
    this.state.treeReveal = 0;
    this.state.ornamentReveal = 0;
    this.state.garlandReveal = 0;
    this.state.giftsReveal = 0;

    if (this.isPaused) {
      this._renderSingleFrame();
    }
  }

  /**
   * Updates responsive Three.js camera framing so the entire tree + star + gifts
   * stay comfortably centered on desktop, laptop, tablet, and mobile screens.
   */
  updateCameraFraming(width, height) {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;

    // Pull camera back gently on narrow portrait viewports so full tree width fits
    const baseDist = 16.2;
    const narrowBoost = aspect < 0.85 ? (0.85 - aspect) * 12.0 : 0;
    const wideTrim = aspect > 1.8 ? -0.6 : 0;

    this.camera.position.set(0, 0.65, baseDist + narrowBoost + wideTrim);
    this.camera.lookAt(0, 0.48, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  _evaluateCinematicTimeline(dt) {
    this.introTime += dt;
    const t = this.introTime;

    // 1. Pure black screen (0.0s - 0.55s)
    // 2. Small snow particles gradually appear (0.55s - 1.95s)
    const introSnow = smoothstep(0.55, 1.95, t);
    const targetSnow = this.snowEnabled ? introSnow : 0;
    this.state.snowOpacity += (targetSnow - this.state.snowOpacity) * Math.min(1, dt * 6);

    // 3. Golden star fades into view (1.55s - 2.75s)
    this.state.starReveal = smoothstep(1.55, 2.75, t);

    // 4 & 5. Christmas tree forms from the top down with ASCII characters (2.4s - 6.1s)
    this.state.treeReveal = smoothstep(2.4, 6.1, t);

    // 6. Colorful ornaments & lights appear (4.9s - 6.7s)
    this.state.ornamentReveal = smoothstep(4.9, 6.7, t);

    // 7. Golden garlands become visible (5.8s - 7.35s)
    this.state.garlandReveal = smoothstep(5.8, 7.35, t);

    // 8. Christmas presents appear underneath (6.85s - 8.15s)
    this.state.giftsReveal = smoothstep(6.85, 8.15, t);

    // 9. Continuous 360-degree rotation ramps smoothly after tree forms
    const spinRamp = smoothstep(3.6, 8.1, t);
    this.treeData.group.rotation.y += dt * this.rotationSpeed * (0.25 + 0.75 * spinRamp);
    // Keep angle wrapped cleanly in [0, 2*PI) without jumps
    if (this.treeData.group.rotation.y >= Math.PI * 2) {
      this.treeData.group.rotation.y -= Math.PI * 2;
    }

    // 10. Display "MERRY CHRISTMAS!" with elegant typing animation (8.1s - 9.7s)
    if (t >= 8.05) {
      this.greetingOverlay.classList.add('visible');
      const typingProgress = THREE.MathUtils.clamp((t - 8.1) / 1.5, 0, 1);
      const charCount = Math.floor(typingProgress * GREETING_MESSAGE.length);
      if (charCount !== this._lastTypedCount) {
        this._lastTypedCount = charCount;
        this.greetingTextEl.textContent = GREETING_MESSAGE.slice(0, charCount);
        if (charCount >= GREETING_MESSAGE.length) {
          this.greetingCursorEl.classList.add('done');
        }
      }
    }
  }

  _renderSingleFrame() {
    this.treeData.group.updateMatrixWorld(true);
    const worldMatrix = this.treeData.group.matrixWorld;

    this.renderer.beginFrame();
    this.renderer.renderTreePoints(this.treeData, worldMatrix, this.camera, this.state);

    const activeDecorations = this.decorations.updateAndCollect(this.globalTime, this.state);
    this.renderer.renderDecorationPoints(
      activeDecorations,
      worldMatrix,
      this.camera,
      this.state,
      this.globalTime
    );

    this.renderer.commitFrame(this.snowSystem, this.state);
  }

  _tick(now) {
    this.rafId = requestAnimationFrame(this._boundTick);

    const rawDt = (now - this.lastTimestamp) * 0.001;
    this.lastTimestamp = now;
    // Clamp delta time so tab switches never cause jumps
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (!this.isPaused) {
      this.globalTime += dt;
      this._evaluateCinematicTimeline(dt);
      if (this.state.snowOpacity > 0.01) {
        this.snowSystem.update(dt, this.globalTime);
      }
    } else {
      // Allow snow toggle fade even while paused
      const targetSnow = this.snowEnabled ? smoothstep(0.55, 1.95, this.introTime) : 0;
      this.state.snowOpacity += (targetSnow - this.state.snowOpacity) * Math.min(1, dt * 8);
    }

    this._renderSingleFrame();
  }
}
