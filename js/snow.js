/**
 * Continuous Viewport Snowfall Particle System
 *
 * Manages hundreds of pre-allocated snow particles independent of the 3D tree
 * rotation, featuring multi-depth parallax layers, varied sizes, sinusoidal
 * horizontal sway, and white dots / stars / snowflake ASCII glyphs.
 */

const SNOW_GLYPHS = ['.', '·', '*', '+', '✦', '❄'];

export class SnowSystem {
  constructor(maxParticles = 460) {
    this.maxParticles = maxParticles;
    this.activeCount = maxParticles;
    this.width = 1280;
    this.height = 720;

    // Pre-allocated Structure-of-Arrays for cache-friendly, GC-free animation
    this.x = new Float32Array(maxParticles);
    this.y = new Float32Array(maxParticles);
    this.speedY = new Float32Array(maxParticles);
    this.driftAmp = new Float32Array(maxParticles);
    this.driftFreq = new Float32Array(maxParticles);
    this.phase = new Float32Array(maxParticles);
    this.size = new Float32Array(maxParticles);
    this.alpha = new Float32Array(maxParticles);
    this.layer = new Uint8Array(maxParticles); // 0 = background, 1 = foreground
    this.kind = new Uint8Array(maxParticles);  // 0 = soft dot, 1..n = glyph index
    this.glyphIdx = new Uint8Array(maxParticles);

    this.fontCache = new Array(24);
    for (let s = 6; s < 24; s++) {
      this.fontCache[s] = `${s}px "JetBrains Mono", Consolas, monospace`;
    }

    this._initParticles();
  }

  _initParticles() {
    for (let i = 0; i < this.maxParticles; i++) {
      this._resetParticle(i, true);
    }
  }

  _resetParticle(i, randomY = false) {
    const isForeground = Math.random() > 0.62;
    const depth = isForeground ? 0.65 + Math.random() * 0.35 : 0.15 + Math.random() * 0.5;

    this.x[i] = Math.random() * this.width;
    this.y[i] = randomY ? Math.random() * this.height : -12 - Math.random() * 40;
    this.layer[i] = isForeground ? 1 : 0;

    // Varied falling speeds (px/s) proportional to depth
    this.speedY[i] = 24 + depth * 72 + Math.random() * 18;
    this.driftAmp[i] = 8 + depth * 22;
    this.driftFreq[i] = 0.45 + Math.random() * 1.1;
    this.phase[i] = Math.random() * Math.PI * 2;

    // Mix of delicate crisp dots and star/snowflake ASCII characters
    const r = Math.random();
    if (r < 0.48) {
      this.kind[i] = 0; // white dot
      this.size[i] = 1.1 + depth * 2.1;
    } else {
      this.kind[i] = 1; // ASCII glyph
      this.size[i] = Math.min(20, Math.max(8, Math.round(7 + depth * 8)));
      // Rare larger snowflake '❄' and '✦', frequent '*', '.', '+'
      const gPick = Math.random();
      if (gPick < 0.32) this.glyphIdx[i] = 0;
      else if (gPick < 0.56) this.glyphIdx[i] = 1;
      else if (gPick < 0.78) this.glyphIdx[i] = 2;
      else if (gPick < 0.90) this.glyphIdx[i] = 3;
      else if (gPick < 0.96) this.glyphIdx[i] = 4;
      else this.glyphIdx[i] = 5;
    }

    this.alpha[i] = 0.28 + depth * 0.68;
  }

  resize(width, height) {
    const prevW = this.width || width;
    const prevH = this.height || height;
    this.width = Math.max(320, width);
    this.height = Math.max(320, height);

    // Scale active particle density comfortably for mobile vs desktop
    const areaFactor = Math.min(1, (this.width * this.height) / (1280 * 720));
    this.activeCount = Math.max(190, Math.round(this.maxParticles * (0.45 + 0.55 * areaFactor)));

    const sx = this.width / prevW;
    const sy = this.height / prevH;
    for (let i = 0; i < this.maxParticles; i++) {
      this.x[i] *= sx;
      this.y[i] *= sy;
    }
  }

  update(dt, elapsed) {
    const count = this.activeCount;
    const w = this.width;
    const h = this.height;

    for (let i = 0; i < count; i++) {
      this.y[i] += this.speedY[i] * dt;
      this.x[i] += Math.sin(elapsed * this.driftFreq[i] + this.phase[i]) * this.driftAmp[i] * dt;

      // Wrap horizontally and recycle from bottom to top seamlessly
      if (this.x[i] < -16) this.x[i] = w + 14;
      else if (this.x[i] > w + 16) this.x[i] = -14;

      if (this.y[i] > h + 16) {
        this._resetParticle(i, false);
      }
    }
  }

  drawLayer(ctx, targetLayer, globalOpacity) {
    if (globalOpacity <= 0.01) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const count = this.activeCount;
    let lastFontSize = -1;

    // Pass 1: White circular snow dots
    ctx.fillStyle = '#eef7ff';
    for (let i = 0; i < count; i++) {
      if (this.layer[i] !== targetLayer || this.kind[i] !== 0) continue;
      // Draw individually when alpha differs meaningfully; batch by simple fill
      const a = this.alpha[i] * globalOpacity;
      if (a <= 0.02) continue;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(this.x[i], this.y[i], this.size[i], 0, Math.PI * 2);
      ctx.fill();
    }

    // Pass 2: Small stars & snowflake characters
    ctx.fillStyle = '#f5faff';
    for (let i = 0; i < count; i++) {
      if (this.layer[i] !== targetLayer || this.kind[i] !== 1) continue;
      const a = this.alpha[i] * globalOpacity;
      if (a <= 0.02) continue;

      const fs = this.size[i] | 0;
      if (fs !== lastFontSize) {
        ctx.font = this.fontCache[fs] || `${fs}px monospace`;
        lastFontSize = fs;
      }
      ctx.globalAlpha = a;
      ctx.fillText(SNOW_GLYPHS[this.glyphIdx[i]], this.x[i], this.y[i]);
    }

    ctx.restore();
  }
}
