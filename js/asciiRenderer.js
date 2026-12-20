import * as THREE from 'three';

/**
 * High-performance Canvas-based 3D ASCII Z-Buffer Renderer.
 *
 * Uses Three.js world & camera projection matrices to transform 3D points into
 * a responsive monospace cell grid, performs front-to-back depth occlusion via
 * pre-allocated typed arrays (zero per-frame heap allocations), and composites
 * an additive bloom pass for lights, star, and golden garlands.
 */
export class AsciiRenderer {
  constructor(canvas, lighting) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.lighting = lighting;

    // Offscreen low-res bloom buffer for smooth atmospheric glow
    this.glowCanvas = document.createElement('canvas');
    this.glowCtx = this.glowCanvas.getContext('2d', { alpha: true });

    this.width = 0;
    this.height = 0;
    this.dpr = 1;

    // Grid metrics
    this.cellW = 9;
    this.cellH = 14;
    this.fontSize = 13;
    this.cols = 0;
    this.rows = 0;
    this.gridLength = 0;

    // Pre-allocated grid buffers (resized only on viewport resize)
    this.zBuffer = new Float32Array(0);
    this.charBuffer = [];
    this.colorBuffer = [];
    this.glowBuffer = new Float32Array(0);
    this.alphaBuffer = new Float32Array(0);
    this.fontWeightBuffer = new Uint8Array(0); // 0 = normal, 1 = bold

    // Pre-allocated Three.js scratch math objects
    this._mvpMatrix = new THREE.Matrix4();
    this._mvMatrix = new THREE.Matrix4();
    this._worldPos = new THREE.Vector3();
    this._ndcPos = new THREE.Vector3();

    // Font strings updated on resize
    this.fontNormal = '400 13px "JetBrains Mono", Consolas, monospace';
    this.fontBold = '700 13px "JetBrains Mono", Consolas, monospace';
  }

  /**
   * Recomputes responsive cell dimensions, DPI scaling, and grid buffers
   * whenever the browser viewport changes size.
   */
  resize(viewportWidth, viewportHeight) {
    this.width = Math.max(320, viewportWidth);
    this.height = Math.max(320, viewportHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Responsive typography: crisp readable ASCII across mobile, tablet, laptop, 4K
    const minDim = Math.min(this.width, this.height);
    if (this.width < 520) {
      this.fontSize = 10;
      this.cellW = 6.6;
      this.cellH = 10.5;
    } else if (this.width < 900) {
      this.fontSize = 11.5;
      this.cellW = 7.6;
      this.cellH = 12.2;
    } else if (minDim > 950) {
      this.fontSize = 14;
      this.cellW = 9.0;
      this.cellH = 14.4;
    } else {
      this.fontSize = 12.5;
      this.cellW = 8.1;
      this.cellH = 13.0;
    }

    this.cols = Math.max(40, Math.floor(this.width / this.cellW));
    this.rows = Math.max(24, Math.floor(this.height / this.cellH));
    this.gridLength = this.cols * this.rows;

    this.fontNormal = `400 ${this.fontSize}px "JetBrains Mono", Consolas, monospace`;
    this.fontBold = `700 ${this.fontSize}px "JetBrains Mono", Consolas, monospace`;

    // Reallocate buffers only when capacity needs to grow
    if (this.zBuffer.length < this.gridLength) {
      this.zBuffer = new Float32Array(this.gridLength);
      this.glowBuffer = new Float32Array(this.gridLength);
      this.alphaBuffer = new Float32Array(this.gridLength);
      this.fontWeightBuffer = new Uint8Array(this.gridLength);
      this.charBuffer = new Array(this.gridLength).fill('');
      this.colorBuffer = new Array(this.gridLength).fill('');
    }

    // Quarter-resolution bloom buffer for fast hardware-accelerated glow blur
    this.glowCanvas.width = Math.max(120, Math.floor(this.width * 0.32));
    this.glowCanvas.height = Math.max(120, Math.floor(this.height * 0.32));
  }

  /**
   * Clears the ASCII raster buffers at the start of a frame.
   */
  beginFrame() {
    const len = this.gridLength;
    this.zBuffer.fill(Infinity, 0, len);
    this.glowBuffer.fill(0, 0, len);
    this.alphaBuffer.fill(0, 0, len);
    this.fontWeightBuffer.fill(0, 0, len);
    for (let i = 0; i < len; i++) {
      this.charBuffer[i] = '';
    }
  }

  /**
   * Helper to stamp a single 3D world-projected point into the Z-buffered grid.
   */
  _plotCell(col, row, depthZ, char, color, alpha, glow, isBold) {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return;
    const idx = row * this.cols + col;
    if (depthZ < this.zBuffer[idx]) {
      this.zBuffer[idx] = depthZ;
      this.charBuffer[idx] = char;
      this.colorBuffer[idx] = color;
      this.alphaBuffer[idx] = alpha;
      this.glowBuffer[idx] = glow;
      this.fontWeightBuffer[idx] = isBold ? 1 : 0;
    }
  }

  /**
   * Projects and shades the main 3D tree foliage + trunk points using Three.js matrices.
   */
  renderTreePoints(treeData, worldMatrix, camera, state) {
    const {
      count,
      positions,
      normals,
      heightNorms,
      depths,
      tones,
      kinds,
    } = treeData.points;

    this.lighting.beginFrame(worldMatrix);
    this._mvpMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._mvpMatrix.multiply(worldMatrix);
    this._mvMatrix.multiplyMatrices(camera.matrixWorldInverse, worldMatrix);
    const mv = this._mvMatrix.elements;

    const halfCols = this.cols * 0.5;
    const halfRows = this.rows * 0.5;
    const treeReveal = state.treeReveal; // [0..1] top-down intro reveal
    const lightsOn = state.lightsEnabled;
    const starFade = state.starReveal;

    for (let i = 0; i < count; i++) {
      const hNorm = heightNorms[i];
      if (hNorm > treeReveal) continue;

      // Soft progressive edge as characters materialize top-down
      const edgeDelta = treeReveal - hNorm;
      const revealAlpha = edgeDelta < 0.08 ? edgeDelta / 0.08 : 1.0;
      if (revealAlpha <= 0.05) continue;

      const i3 = i * 3;
      const lx = positions[i3];
      const ly = positions[i3 + 1];
      const lz = positions[i3 + 2];

      // Linear distance in front of camera for accurate 3D occlusion
      const linearDepth = -(mv[2] * lx + mv[6] * ly + mv[10] * lz + mv[14]);
      if (linearDepth <= camera.near || linearDepth >= camera.far) continue;

      this._ndcPos.set(lx, ly, lz).applyMatrix4(this._mvpMatrix);
      const ndcX = this._ndcPos.x;
      const ndcY = this._ndcPos.y;

      const col = Math.round((ndcX + 1) * halfCols);
      const row = Math.round((1 - ndcY) * halfRows);
      if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) continue;

      const idx = row * this.cols + col;
      // Early Z-reject before lighting computation
      if (linearDepth >= this.zBuffer[idx]) continue;

      // Transform to world space for star proximity & lighting
      this._worldPos.set(lx, ly, lz).applyMatrix4(worldMatrix);

      const shade = this.lighting.computePointShade(
        normals[i3],
        normals[i3 + 1],
        normals[i3 + 2],
        this._worldPos.x,
        this._worldPos.y,
        this._worldPos.z,
        depths[i],
        lightsOn,
        starFade
      );

      // Slight sparkle on the freshly forming front wave during intro
      const waveBoost = edgeDelta < 0.045 ? 0.25 : 0;
      const finalShade = Math.min(1, shade + waveBoost);
      const { char, color } = this.lighting.getFoliageCharAndColor(
        finalShade,
        tones[i],
        kinds[i]
      );

      this.zBuffer[idx] = linearDepth;
      this.charBuffer[idx] = char;
      this.colorBuffer[idx] = color;
      this.alphaBuffer[idx] = revealAlpha;
      this.glowBuffer[idx] = waveBoost > 0 ? 0.55 : finalShade > 0.78 ? 0.16 : 0;
      this.fontWeightBuffer[idx] = finalShade > 0.72 ? 1 : 0;
    }
  }

  /**
   * Projects and rasterizes 3D decoration points (star, ornaments, lights, garlands, gifts).
   */
  renderDecorationPoints(items, worldMatrix, camera, state, time) {
    this._mvpMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._mvpMatrix.multiply(worldMatrix);
    this._mvMatrix.multiplyMatrices(camera.matrixWorldInverse, worldMatrix);
    const mv = this._mvMatrix.elements;

    const halfCols = this.cols * 0.5;
    const halfRows = this.rows * 0.5;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item.visible) continue;

      const linearDepth = -(mv[2] * item.x + mv[6] * item.y + mv[10] * item.z + mv[14]);
      if (linearDepth <= camera.near || linearDepth >= camera.far) continue;

      this._ndcPos.set(item.x, item.y, item.z).applyMatrix4(this._mvpMatrix);
      const col = Math.round((this._ndcPos.x + 1) * halfCols);
      const row = Math.round((1 - this._ndcPos.y) * halfRows);
      if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) continue;

      // Slight world-unit Z bias forward for ornaments/lights attached to boughs
      const zBias = item.zBias || 0;
      const testZ = linearDepth - zBias;

      // Optional dynamic twinkle override passed by decoration evaluator
      const alpha = item.alpha !== undefined ? item.alpha : 1;
      if (alpha <= 0.04) continue;

      this._plotCell(
        col,
        row,
        testZ,
        item.char,
        item.color,
        alpha,
        item.glow || 0,
        item.bold || false
      );
    }
  }

  /**
   * Draws the final frame: background, distant snow, Z-buffered ASCII tree &
   * decorations, additive bloom glow, and foreground snow.
   */
  commitFrame(snowSystem, state) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    // 1. Deep night / black canvas backdrop with subtle atmospheric floor radial
    ctx.fillStyle = '#020305';
    ctx.fillRect(0, 0, w, h);

    // Subtle warm floor reflection beneath the tree once tree & gifts appear
    if (state.treeReveal > 0.25) {
      const floorGrad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.84,
        10,
        w * 0.5,
        h * 0.84,
        Math.min(w * 0.42, 380)
      );
      const glowAlpha = (state.lightsEnabled ? 0.14 : 0.06) * Math.min(1, state.treeReveal);
      floorGrad.addColorStop(0, `rgba(28, 92, 46, ${glowAlpha})`);
      floorGrad.addColorStop(0.55, `rgba(20, 42, 26, ${glowAlpha * 0.45})`);
      floorGrad.addColorStop(1, 'rgba(2, 3, 5, 0)');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, h * 0.55, w, h * 0.45);
    }

    // 2. Distant background snow layer (behind tree)
    if (snowSystem && state.snowOpacity > 0.01) {
      snowSystem.drawLayer(ctx, 0, state.snowOpacity);
    }

    // 3. Draw sharp ASCII characters onto main canvas and glowing cells onto bloom canvas
    const gCtx = this.glowCtx;
    const gw = this.glowCanvas.width;
    const gh = this.glowCanvas.height;
    const gScaleX = gw / w;
    const gScaleY = gh / h;

    gCtx.clearRect(0, 0, gw, gh);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const halfCellW = this.cellW * 0.5;
    const halfCellH = this.cellH * 0.5;
    let lastBold = -1;
    let lastColor = '';
    let lastAlpha = -1;

    const cols = this.cols;
    const rows = this.rows;

    for (let r = 0; r < rows; r++) {
      const py = r * this.cellH + halfCellH;
      const rowOffset = r * cols;

      for (let c = 0; c < cols; c++) {
        const idx = rowOffset + c;
        const ch = this.charBuffer[idx];
        if (!ch) continue;

        const px = c * this.cellW + halfCellW;
        const isBold = this.fontWeightBuffer[idx];
        const color = this.colorBuffer[idx];
        const alpha = this.alphaBuffer[idx];
        const glow = this.glowBuffer[idx];

        if (isBold !== lastBold) {
          ctx.font = isBold ? this.fontBold : this.fontNormal;
          lastBold = isBold;
        }
        if (color !== lastColor) {
          ctx.fillStyle = color;
          lastColor = color;
        }
        if (Math.abs(alpha - lastAlpha) > 0.02) {
          ctx.globalAlpha = alpha;
          lastAlpha = alpha;
        }

        ctx.fillText(ch, px, py);

        // Stamp glow spots onto offscreen bloom buffer
        if (glow > 0.05) {
          const gx = px * gScaleX;
          const gy = py * gScaleY;
          const rad = (2.2 + glow * 4.5) * Math.max(0.7, this.fontSize / 12);
          gCtx.globalAlpha = Math.min(0.85, glow * alpha * 0.72);
          gCtx.fillStyle = color;
          gCtx.beginPath();
          gCtx.arc(gx, gy, rad, 0, Math.PI * 2);
          gCtx.fill();
        }
      }
    }

    ctx.globalAlpha = 1;

    // 4. Composite soft atmospheric bloom over the ASCII characters
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(8px)';
    ctx.globalAlpha = 0.65;
    ctx.drawImage(this.glowCanvas, 0, 0, w, h);
    ctx.filter = 'blur(2px)';
    ctx.globalAlpha = 0.35;
    ctx.drawImage(this.glowCanvas, 0, 0, w, h);
    ctx.restore();

    // 5. Foreground crisp snow layer (in front of tree)
    if (snowSystem && state.snowOpacity > 0.01) {
      snowSystem.drawLayer(ctx, 1, state.snowOpacity);
    }
  }
}
