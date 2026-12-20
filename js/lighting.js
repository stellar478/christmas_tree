import * as THREE from 'three';

/**
 * Primary foliage ASCII density ramp from brightest/densest (@)
 * to darkest/sparsest (:).
 */
export const ASCII_PALETTE = ['@', '#', '%', '&', 'W', 'M', 'B', '8', 'X', '*', '+', '.', ':'];
export const TRUNK_PALETTE = ['#', 'M', 'W', 'H', '|', ':', '.'];

const SHADE_STEPS = 64;

/**
 * Interpolates a multi-stop color gradient into a fixed-size lookup table
 * of CSS rgb() strings so zero strings are allocated during the 60 FPS loop.
 */
function buildPaletteLut(stops) {
  const lut = new Array(SHADE_STEPS);
  for (let i = 0; i < SHADE_STEPS; i++) {
    const t = i / (SHADE_STEPS - 1);
    let seg = 0;
    while (seg < stops.length - 2 && t > stops[seg + 1].pos) {
      seg++;
    }
    const a = stops[seg];
    const b = stops[seg + 1];
    const localT = (t - a.pos) / Math.max(0.0001, b.pos - a.pos);
    const r = Math.round(a.r + (b.r - a.r) * localT);
    const g = Math.round(a.g + (b.g - a.g) * localT);
    const bl = Math.round(a.b + (b.b - a.b) * localT);
    lut[i] = `rgb(${r},${g},${bl})`;
  }
  return lut;
}

// Rich pine -> emerald -> glowing mint highlight shades for the ASCII foliage
const FOLIAGE_LUTS = [
  buildPaletteLut([
    { pos: 0.0, r: 8, g: 36, b: 18 },
    { pos: 0.35, r: 16, g: 82, b: 38 },
    { pos: 0.72, r: 36, g: 158, b: 68 },
    { pos: 1.0, r: 122, g: 245, b: 148 },
  ]),
  buildPaletteLut([
    { pos: 0.0, r: 6, g: 32, b: 20 },
    { pos: 0.35, r: 14, g: 76, b: 44 },
    { pos: 0.72, r: 28, g: 145, b: 78 },
    { pos: 1.0, r: 102, g: 235, b: 156 },
  ]),
  buildPaletteLut([
    { pos: 0.0, r: 12, g: 38, b: 14 },
    { pos: 0.35, r: 24, g: 88, b: 32 },
    { pos: 0.72, r: 52, g: 168, b: 60 },
    { pos: 1.0, r: 148, g: 248, b: 132 },
  ]),
];

// Warm bark browns for the central trunk
const TRUNK_LUT = buildPaletteLut([
  { pos: 0.0, r: 38, g: 22, b: 12 },
  { pos: 0.45, r: 82, g: 48, b: 24 },
  { pos: 0.8, r: 124, g: 76, b: 38 },
  { pos: 1.0, r: 164, g: 108, b: 58 },
]);

/**
 * Lighting rig encapsulating directional key/rim lights, ambient fill,
 * top star illumination, and zero-allocation shading helpers.
 */
export class TreeLighting {
  constructor() {
    this.keyDir = new THREE.Vector3(0.54, 0.72, 0.44).normalize();
    this.fillDir = new THREE.Vector3(-0.62, 0.25, 0.74).normalize();
    this.rimDir = new THREE.Vector3(-0.42, 0.45, -0.78).normalize();
    this.starWorldPos = new THREE.Vector3(0, 4.45, 0);

    // Pre-allocated scratch normal vector for per-frame rotation
    this._normal = new THREE.Vector3();
    this._normalMatrix = new THREE.Matrix3();
  }

  /**
   * Prepares the normal matrix for the current tree world matrix.
   */
  beginFrame(worldMatrix) {
    this._normalMatrix.getNormalMatrix(worldMatrix);
  }

  /**
   * Computes scalar luminance [0..1] for a point in local space transformed
   * by the current world matrix.
   */
  computePointShade(nx, ny, nz, worldX, worldY, worldZ, radialDepth, lightsEnabled, starGlowFactor) {
    this._normal.set(nx, ny, nz).applyMatrix3(this._normalMatrix).normalize();

    const keyDot = Math.max(0, this._normal.dot(this.keyDir));
    const fillDot = Math.max(0, this._normal.dot(this.fillDir));
    const rimDot = Math.max(0, this._normal.dot(this.rimDir));

    // Distance from top golden star adds warm top-down spill
    const dx = worldX - this.starWorldPos.x;
    const dy = worldY - this.starWorldPos.y;
    const dz = worldZ - this.starWorldPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const starSpill = (0.48 * starGlowFactor) / (1.0 + distSq * 0.48);

    // Ambient light + depth occlusion (inner core darker, tips brighter)
    const ambient = 0.14 + 0.22 * radialDepth;
    const lightsBoost = lightsEnabled ? 0.08 : 0.0;

    const shade =
      ambient +
      keyDot * (0.42 + 0.16 * radialDepth) +
      fillDot * 0.16 +
      rimDot * 0.18 +
      starSpill +
      lightsBoost;

    return shade < 0 ? 0 : shade > 1 ? 1 : shade;
  }

  /**
   * Maps scalar shade [0..1] and botanical tone [0..1] to an ASCII character
   * and CSS color string without allocating objects.
   */
  getFoliageCharAndColor(shade, tone, kind) {
    const shadeIdx = Math.min(SHADE_STEPS - 1, Math.max(0, (shade * (SHADE_STEPS - 1)) | 0));

    if (kind === 1) {
      const charIdx = Math.min(
        TRUNK_PALETTE.length - 1,
        Math.max(0, ((1 - shade) * (TRUNK_PALETTE.length - 1)) | 0)
      );
      return {
        char: TRUNK_PALETTE[charIdx],
        color: TRUNK_LUT[shadeIdx],
      };
    }

    const palIdx = Math.min(
      ASCII_PALETTE.length - 1,
      Math.max(0, ((1 - shade) * (ASCII_PALETTE.length - 1)) | 0)
    );
    const lutIdx = tone < 0.33 ? 0 : tone < 0.66 ? 1 : 2;
    return {
      char: ASCII_PALETTE[palIdx],
      color: FOLIAGE_LUTS[lutIdx][shadeIdx],
    };
  }
}
