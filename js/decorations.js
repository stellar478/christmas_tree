import * as THREE from 'three';
import { createRng, getTreeContourRadius, TREE_METRICS } from './tree.js';

const ORNAMENT_PALETTES = [
  { name: 'red', core: '#ff4256', hi: '#ffb3bc', dim: '#941423' },
  { name: 'yellow', core: '#ffd838', hi: '#fff4a8', dim: '#9e740b' },
  { name: 'blue', core: '#3aa8ff', hi: '#b5e2ff', dim: '#114d8c' },
  { name: 'magenta', core: '#ff47d9', hi: '#ffb5f1', dim: '#8c1574' },
];

const LIGHT_COLORS = [
  { base: '#ff3b52', bright: '#ffd1d7' }, // Red
  { base: '#ffd93d', bright: '#fff7c2' }, // Yellow
  { base: '#3baeff', bright: '#cdeaff' }, // Blue
  { base: '#ff4fe0', bright: '#ffd1f8' }, // Magenta
];

const GIFT_PRESETS = [
  { w: 1.05, h: 0.72, d: 0.92, box: '#d92638', boxDim: '#7d121d', ribbon: '#ffd447' },
  { w: 0.88, h: 0.96, d: 0.85, box: '#2374d9', boxDim: '#123e78', ribbon: '#e8f3ff' },
  { w: 1.15, h: 0.62, d: 0.86, box: '#d938b0', boxDim: '#781760', ribbon: '#ffd95e' },
  { w: 0.82, h: 0.68, d: 0.82, box: '#e09f1f', boxDim: '#825708', ribbon: '#e62e45' },
  { w: 0.95, h: 0.82, d: 0.78, box: '#1b8f4c', boxDim: '#0d4f28', ribbon: '#ff4057' },
  { w: 0.76, h: 0.56, d: 0.74, box: '#7b3fe4', boxDim: '#431d87', ribbon: '#ffd859' },
];

/**
 * Generates all 3D Christmas decorations attached to the tree's coordinate space:
 * - Faceted golden 3D star at apex
 * - Spherical colorful ornaments on bough tips
 * - Animated blinking red/yellow/blue/magenta lights
 * - Dual golden spiral garlands wrapping the tree contour
 * - Multiple 3D gift boxes with crossed ribbons and bows under the tree
 */
export function createDecorations(treeGroup, seed = 20251225) {
  const rand = createRng(seed + 77);
  const { crownY, foliageBaseY, floorY } = TREE_METRICS;

  const starItems = [];
  const ornamentItems = [];
  const lightItems = [];
  const garlandItems = [];
  const giftItems = [];

  // Reusable flat render list populated each frame with zero allocation
  const activeRenderList = [];

  // -------------------------------------------------------------------------
  // 1. LARGE GLOWING 3D GOLDEN STAR (Crown apex)
  // -------------------------------------------------------------------------
  const starCenterY = crownY + 0.44;
  const starOuterR = 0.62;
  const starInnerR = 0.25;
  const starDepthZ = 0.16;

  // Build 10 perimeter points (5 outer tips, 5 inner valleys) + front/back apex
  const starTips = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? starOuterR : starInnerR;
    starTips.push(new THREE.Vector3(Math.cos(a) * rad, -Math.sin(a) * rad, 0));
  }
  const frontApex = new THREE.Vector3(0, 0, starDepthZ);
  const backApex = new THREE.Vector3(0, 0, -starDepthZ);
  const starCenter = new THREE.Vector3(0, 0, 0);

  // Sample triangular faces of the 3D faceted star
  const sampleStarTriangle = (a, b, c, samples, charSet) => {
    for (let s = 0; s < samples; s++) {
      let u = rand();
      let v = rand();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      const w = 1 - u - v;
      const px = a.x * u + b.x * v + c.x * w;
      const py = starCenterY + (a.y * u + b.y * v + c.y * w);
      const pz = a.z * u + b.z * v + c.z * w;
      const distFromCenter = Math.hypot(px, py - starCenterY);
      const isTip = distFromCenter > starOuterR * 0.66;

      starItems.push({
        x: px,
        y: py,
        z: pz,
        char: charSet[Math.floor(rand() * charSet.length)],
        color: isTip ? '#fff7bd' : '#ffd84d',
        baseColor: isTip ? '#fff7bd' : '#ffd84d',
        alpha: 1,
        glow: isTip ? 0.95 : 0.72,
        bold: true,
        zBias: 0.22,
        visible: true,
        phase: rand() * Math.PI * 2,
      });
    }
  };

  for (let i = 0; i < 10; i++) {
    const next = (i + 1) % 10;
    sampleStarTriangle(starTips[i], starTips[next], frontApex, 7, ['★', '*', '@', '+']);
    sampleStarTriangle(starTips[i], starTips[next], backApex, 7, ['★', '*', '#', '+']);
    sampleStarTriangle(starTips[i], starTips[next], starCenter, 3, ['*', '@']);
  }

  // Radiant star tip rays
  for (let i = 0; i < 5; i++) {
    const tip = starTips[i * 2];
    for (let r = 1; r <= 3; r++) {
      const scale = 1 + r * 0.14;
      starItems.push({
        x: tip.x * scale,
        y: starCenterY + tip.y * scale,
        z: 0,
        char: r === 1 ? '✦' : '*',
        color: '#fffbe0',
        baseColor: '#fffbe0',
        alpha: 1,
        glow: 0.95 - r * 0.18,
        bold: true,
        zBias: 0.24,
        visible: true,
        phase: i * 1.2,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 2. COLORFUL SPHERICAL ORNAMENTS
  // -------------------------------------------------------------------------
  const ornamentCount = 38;
  const sphereSamples = 18;
  const goldenRatio = (1 + Math.sqrt(5)) / 2;

  for (let o = 0; o < ornamentCount; o++) {
    const hNorm = 0.12 + (o / (ornamentCount - 1)) * 0.82;
    const y = crownY - 0.55 - hNorm * (crownY - foliageBaseY - 0.65);
    const theta = o * 2.399963 + (rand() - 0.5) * 0.3;
    const contourR = getTreeContourRadius(y, theta);
    const rCenter = contourR * (0.94 + 0.06 * rand());

    const cx = Math.cos(theta) * rCenter;
    const cz = Math.sin(theta) * rCenter;
    const cy = y - 0.08 * rand();
    const radius = 0.15 + 0.06 * hNorm;
    const palette = ORNAMENT_PALETTES[o % ORNAMENT_PALETTES.length];
    const phase = rand() * Math.PI * 2;

    for (let s = 0; s < sphereSamples; s++) {
      const fi = s + 0.5;
      const phi = Math.acos(1 - (2 * fi) / sphereSamples);
      const lam = (2 * Math.PI * fi) / goldenRatio;

      const nx = Math.sin(phi) * Math.cos(lam);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(lam);

      // Highlight top-front hemisphere of each mini sphere
      const isHighlight = ny > 0.35;
      const isShadow = ny < -0.35;

      ornamentItems.push({
        x: cx + nx * radius,
        y: cy + ny * radius,
        z: cz + nz * radius,
        char: isHighlight ? '@' : isShadow ? 'o' : 'O',
        color: isHighlight ? palette.hi : isShadow ? palette.dim : palette.core,
        baseColor: palette.core,
        hiColor: palette.hi,
        dimColor: palette.dim,
        alpha: 1,
        glow: isHighlight ? 0.55 : 0.25,
        bold: true,
        zBias: 0.16,
        visible: true,
        heightNorm: THREE.MathUtils.clamp((crownY + 0.45 - cy) / (crownY + 0.45 - floorY), 0, 1),
        phase,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. ANIMATED BLINKING CHRISTMAS LIGHTS (Red, Yellow, Blue, Magenta)
  // -------------------------------------------------------------------------
  const lightCount = 210;
  for (let i = 0; i < lightCount; i++) {
    const hNorm = 0.05 + Math.pow(rand(), 0.78) * 0.91;
    const y = crownY - 0.3 - hNorm * (crownY - foliageBaseY - 0.35);
    const theta = rand() * Math.PI * 2;
    const contourR = getTreeContourRadius(y, theta);
    const r = contourR * (0.86 + 0.17 * rand());

    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const colorDef = LIGHT_COLORS[i % LIGHT_COLORS.length];

    lightItems.push({
      x,
      y,
      z,
      char: '*',
      color: colorDef.base,
      baseColor: colorDef.base,
      brightColor: colorDef.bright,
      alpha: 1,
      glow: 0.85,
      bold: true,
      zBias: 0.20,
      visible: true,
      heightNorm: THREE.MathUtils.clamp((crownY + 0.45 - y) / (crownY + 0.45 - floorY), 0, 1),
      phase: rand() * Math.PI * 2,
      speed: 2.0 + rand() * 3.8,
    });
  }

  // -------------------------------------------------------------------------
  // 4. GOLDEN SPIRAL GARLANDS
  // -------------------------------------------------------------------------
  const garlandChars = ['~', '*', '+', '&', '%'];
  const strandCount = 2;
  const pointsPerStrand = 310;
  const turns = 5.2;

  for (let strand = 0; strand < strandCount; strand++) {
    const strandAngleOffset = strand * Math.PI;
    for (let i = 0; i < pointsPerStrand; i++) {
      const t = i / (pointsPerStrand - 1);
      const baseY = crownY - 0.48 - t * (crownY - foliageBaseY - 0.65);
      const theta = t * turns * Math.PI * 2 + strandAngleOffset;

      // Subtle catenary drape between boughs
      const drape = -0.14 * Math.abs(Math.sin(theta * 3.5));
      const y = baseY + drape;
      const r = getTreeContourRadius(baseY, theta) * 1.02;

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      // Twin bead thickness for a lush ribbon-like golden garland
      for (let bead = 0; bead < 2; bead++) {
        const yOff = bead === 0 ? 0 : -0.055;
        const rOff = bead === 0 ? 1.0 : 0.99;
        garlandItems.push({
          x: x * rOff,
          y: y + yOff,
          z: z * rOff,
          char: garlandChars[(i + bead) % garlandChars.length],
          color: bead === 0 ? '#ffe57f' : '#e6aa22',
          baseColor: bead === 0 ? '#ffe57f' : '#e6aa22',
          alpha: 1,
          glow: bead === 0 ? 0.48 : 0.25,
          bold: bead === 0,
          zBias: 0.14,
          visible: true,
          tNorm: t,
          phase: t * 14 + strand,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. CHRISTMAS GIFT BOXES WITH RIBBONS BELOW THE TREE
  // -------------------------------------------------------------------------
  const giftPlacements = [
    { angle: 0.35, dist: 1.95, yaw: 0.25 },
    { angle: 1.42, dist: 2.15, yaw: -0.4 },
    { angle: 2.48, dist: 1.85, yaw: 0.55 },
    { angle: 3.45, dist: 2.25, yaw: -0.2 },
    { angle: 4.52, dist: 1.92, yaw: 0.38 },
    { angle: 5.55, dist: 2.18, yaw: -0.52 },
  ];

  giftPlacements.forEach((place, idx) => {
    const preset = GIFT_PRESETS[idx % GIFT_PRESETS.length];
    const gx = Math.cos(place.angle) * place.dist;
    const gz = Math.sin(place.angle) * place.dist;
    const cosY = Math.cos(place.yaw);
    const sinY = Math.sin(place.yaw);

    const halfW = preset.w * 0.5;
    const halfD = preset.d * 0.5;
    const boxH = preset.h;
    const step = 0.14;

    const addGiftPoint = (lx, ly, lz, isRibbon, isTop, isBow = false) => {
      const wx = gx + lx * cosY - lz * sinY;
      const wz = gz + lx * sinY + lz * cosY;
      const wy = floorY + ly;

      let char = '#';
      if (isBow) char = '@';
      else if (isRibbon) char = '+';
      else if (isTop) char = '=';
      else char = (Math.abs(lx) + Math.abs(lz)) > (halfW + halfD) * 0.72 ? '%' : '#';

      giftItems.push({
        x: wx,
        y: wy,
        z: wz,
        char,
        color: isRibbon || isBow ? preset.ribbon : isTop ? preset.box : preset.boxDim,
        alpha: 1,
        glow: isBow ? 0.45 : isRibbon ? 0.26 : 0.08,
        bold: isRibbon || isBow,
        zBias: 0.10,
        visible: true,
        giftIndex: idx,
      });
    };

    // Sample all 4 vertical sides + top lid of the 3D gift box
    for (let y = 0; y <= boxH; y += step) {
      const isTopBand = y > boxH - 0.12;
      for (let x = -halfW; x <= halfW; x += step) {
        const isCenterRibbon = Math.abs(x) < 0.11;
        addGiftPoint(x, y, halfD, isCenterRibbon || isTopBand, false);
        addGiftPoint(x, y, -halfD, isCenterRibbon || isTopBand, false);
      }
      for (let z = -halfD; z <= halfD; z += step) {
        const isCenterRibbon = Math.abs(z) < 0.11;
        addGiftPoint(halfW, y, z, isCenterRibbon || isTopBand, false);
        addGiftPoint(-halfW, y, z, isCenterRibbon || isTopBand, false);
      }
    }

    // Sample top lid surface with crossed ribbon
    for (let x = -halfW; x <= halfW; x += step) {
      for (let z = -halfD; z <= halfD; z += step) {
        const isRibbon = Math.abs(x) < 0.11 || Math.abs(z) < 0.11;
        addGiftPoint(x, boxH, z, isRibbon, true);
      }
    }

    // Add 3D ribbon bow loops on top center
    for (let b = 0; b < 12; b++) {
      const ba = (b / 12) * Math.PI * 2;
      const loopR = 0.17 * Math.abs(Math.cos(ba * 2));
      addGiftPoint(
        Math.cos(ba) * loopR,
        boxH + 0.12 + 0.06 * Math.sin(ba * 2),
        Math.sin(ba) * loopR,
        true,
        true,
        true
      );
    }
  });

  // Register lightweight Three.js anchor group so scene graph reflects decorations
  const decoGroup = new THREE.Group();
  decoGroup.name = 'TreeDecorationsAnchor';
  treeGroup.add(decoGroup);

  /**
   * Updates animated twinkling, shimmer, and intro reveal visibility
   * and returns the flat list of currently active decoration points.
   */
  function updateAndCollect(time, state) {
    activeRenderList.length = 0;

    // 1. Star fade-in & radiant shimmer
    const starAlpha = state.starReveal;
    if (starAlpha > 0.01) {
      for (let i = 0; i < starItems.length; i++) {
        const s = starItems[i];
        const pulse = 0.8 + 0.2 * Math.sin(time * 3.4 + s.phase);
        s.visible = true;
        s.alpha = starAlpha;
        s.glow = 0.65 * pulse * starAlpha;
        s.color = pulse > 0.9 ? '#ffffff' : s.baseColor;
        activeRenderList.push(s);
      }
    }

    // 2. Ornaments appear top-down and sparkle gently
    const ornReveal = state.ornamentReveal;
    if (ornReveal > 0.01) {
      for (let i = 0; i < ornamentItems.length; i++) {
        const o = ornamentItems[i];
        if (o.heightNorm > ornReveal) continue;
        const fade = Math.min(1, (ornReveal - o.heightNorm) * 6);
        const glint = Math.sin(time * 2.2 + o.phase);
        o.visible = true;
        o.alpha = fade;
        if (state.lightsEnabled && glint > 0.72) {
          o.color = o.hiColor;
          o.glow = 0.65;
        } else {
          o.color = o.char === '@' ? o.hiColor : o.char === 'o' ? o.dimColor : o.baseColor;
          o.glow = state.lightsEnabled ? 0.26 : 0.08;
        }
        activeRenderList.push(o);
      }
    }

    // 3. Blinking / glowing Christmas lights (toggleable)
    if (state.lightsEnabled && ornReveal > 0.01) {
      for (let i = 0; i < lightItems.length; i++) {
        const l = lightItems[i];
        if (l.heightNorm > ornReveal) continue;
        const fade = Math.min(1, (ornReveal - l.heightNorm) * 6);
        const wave = 0.5 + 0.5 * Math.sin(time * l.speed + l.phase);
        const sparkle = wave > 0.86;
        l.visible = true;
        l.alpha = fade * (0.28 + 0.72 * wave);
        l.char = sparkle ? '✦' : wave > 0.5 ? '*' : 'o';
        l.color = sparkle ? l.brightColor : l.baseColor;
        l.glow = 0.25 + 0.75 * wave;
        activeRenderList.push(l);
      }
    }

    // 4. Golden garlands trace smoothly from top to bottom
    const garReveal = state.garlandReveal;
    if (garReveal > 0.01) {
      for (let i = 0; i < garlandItems.length; i++) {
        const g = garlandItems[i];
        if (g.tNorm > garReveal) continue;
        const shimmer = 0.5 + 0.5 * Math.sin(time * 2.8 + g.phase);
        g.visible = true;
        g.alpha = Math.min(1, (garReveal - g.tNorm) * 8);
        g.color = shimmer > 0.82 ? '#fff4b8' : g.baseColor;
        g.glow = 0.2 + 0.36 * shimmer;
        activeRenderList.push(g);
      }
    }

    // 5. Christmas presents appear underneath the tree
    const giftsAlpha = state.giftsReveal;
    if (giftsAlpha > 0.01) {
      for (let i = 0; i < giftItems.length; i++) {
        const gf = giftItems[i];
        // Stagger each gift box cleanly during intro
        const staggerStart = gf.giftIndex * 0.12;
        const localAlpha = THREE.MathUtils.clamp((giftsAlpha - staggerStart) / 0.28, 0, 1);
        if (localAlpha <= 0.02) continue;
        gf.visible = true;
        gf.alpha = localAlpha;
        activeRenderList.push(gf);
      }
    }

    return activeRenderList;
  }

  return {
    starCount: starItems.length,
    ornamentCount,
    lightCount,
    garlandCount: garlandItems.length,
    giftCount: giftPlacements.length,
    updateAndCollect,
  };
}
