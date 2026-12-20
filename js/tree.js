import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so tree foliage distribution is rich,
 * organic, and identical across reloads and restarts.
 */
export function createRng(seed = 20251225) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Shared tree dimensional constants in Three.js world units.
 * Decorations, garlands, star, and gift boxes reference this contour
 * so every element attaches accurately to the 3D tree surface.
 */
export const TREE_METRICS = {
  crownY: 4.08,
  foliageBaseY: -2.95,
  floorY: -4.05,
  maxRadius: 3.18,
  tierCount: 9,
};

/**
 * Evaluates the scalloped outer radius of the layered evergreen silhouette
 * at a given world height `y` and azimuth angle `theta`.
 * Used both for foliage shaping and for attaching garlands/ornaments cleanly.
 */
export function getTreeContourRadius(y, theta = 0) {
  const { crownY, foliageBaseY, maxRadius, tierCount } = TREE_METRICS;
  const hNorm = THREE.MathUtils.clamp((crownY - y) / (crownY - foliageBaseY), 0, 1);

  // Subtle bell/fir flare rather than a rigid straight cone
  const baseProfile = Math.pow(hNorm, 0.86) * maxRadius;

  // Tiered bough shelf modulation (each tier flares out then tucks under)
  const tierPos = hNorm * tierCount;
  const tierFrac = tierPos - Math.floor(tierPos);
  const tierShelf = 0.82 + 0.24 * Math.pow(tierFrac, 0.65);

  // Radial bough lobing around azimuth
  const boughCount = 6 + Math.floor(hNorm * 7);
  const angularLobe = 0.91 + 0.11 * Math.cos(theta * boughCount + Math.floor(tierPos) * 1.15);

  return Math.max(0.08, baseProfile * tierShelf * angularLobe);
}

/**
 * Builds the 3D Christmas tree geometry (layered boughs, needle clusters,
 * inner shadow core, and central trunk) inside a Three.js Group.
 *
 * Returns both Three.js objects (`group`, `foliageGeometry`, `trunkGeometry`)
 * and pre-packed typed arrays (`points`) for zero-allocation ASCII rendering.
 */
export function createChristmasTree(options = {}) {
  const {
    foliageTargetCount = 6800,
    trunkTargetCount = 620,
    seed = 20251225,
  } = options;

  const rand = createRng(seed);
  const group = new THREE.Group();
  group.name = 'ChristmasTreeGroup';

  const { crownY, foliageBaseY, floorY, maxRadius, tierCount } = TREE_METRICS;
  const totalFoliageHeight = crownY - foliageBaseY;

  const tempPos = [];
  const tempNorm = [];
  const tempHeightNorm = []; // 0 at top -> 1 at floor (used for top-down intro)
  const tempDepth = [];      // 0 inner core -> 1 outer needle tip
  const tempTone = [];       // subtle botanical hue variation [0..1]
  const tempKind = [];       // 0 = foliage, 1 = trunk

  const pushPoint = (x, y, z, nx, ny, nz, depth, tone, kind) => {
    // Normalize normal defensively
    const len = Math.hypot(nx, ny, nz) || 1;
    tempPos.push(x, y, z);
    tempNorm.push(nx / len, ny / len, nz / len);
    const hNorm = THREE.MathUtils.clamp((crownY + 0.45 - y) / (crownY + 0.45 - floorY), 0, 1);
    tempHeightNorm.push(hNorm);
    tempDepth.push(THREE.MathUtils.clamp(depth, 0, 1));
    tempTone.push(tone);
    tempKind.push(kind);
  };

  // -------------------------------------------------------------------------
  // 1. CROWN SPIRE (Top delicate needle cluster leading up to the star)
  // -------------------------------------------------------------------------
  const spireCount = Math.floor(foliageTargetCount * 0.05);
  for (let i = 0; i < spireCount; i++) {
    const t = Math.pow(rand(), 0.72);
    const y = crownY - t * 0.85;
    const angle = rand() * Math.PI * 2;
    const r = (0.04 + t * 0.38) * (0.5 + 0.5 * rand());
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    pushPoint(
      x,
      y,
      z,
      Math.cos(angle) * 0.8,
      0.55,
      Math.sin(angle) * 0.8,
      0.55 + 0.45 * (r / 0.42),
      rand(),
      0
    );
  }

  // -------------------------------------------------------------------------
  // 2. MULTI-TIERED RADIAL BOUGHS & FEATHERED NEEDLE CLUSTERS
  // -------------------------------------------------------------------------
  const boughPointsBudget = Math.floor(foliageTargetCount * 0.78);
  const pointsPerTier = [];
  let weightSum = 0;
  for (let tier = 0; tier < tierCount; tier++) {
    const tierRatio = (tier + 1) / tierCount;
    const w = 0.35 + tierRatio * 1.45;
    pointsPerTier.push(w);
    weightSum += w;
  }

  for (let tier = 0; tier < tierCount; tier++) {
    const tierFrac = tier / (tierCount - 1); // 0 top tier -> 1 bottom tier
    const tierCenterY = crownY - 0.55 - tierFrac * (totalFoliageHeight - 0.75);
    const tierRadius = (0.58 + tierFrac * (maxRadius - 0.52)) * (0.96 + 0.08 * rand());
    const branchCount = 6 + Math.floor(tierFrac * 8);
    const whorlPhase = tier * 2.399963; // golden-angle stagger between tiers
    const tierPoints = Math.floor((pointsPerTier[tier] / weightSum) * boughPointsBudget);

    for (let i = 0; i < tierPoints; i++) {
      const bIdx = i % branchCount;
      const baseAngle = whorlPhase + (bIdx / branchCount) * Math.PI * 2 + (rand() - 0.5) * 0.16;

      // Distance along the bough from trunk to outer tip
      const radialU = Math.pow(rand(), 0.62);
      const dist = radialU * tierRadius;

      // Sub-branchlet lateral spread (wider near the middle/outer third)
      const lateralEnvelope = Math.sin(radialU * Math.PI * 0.92) * (0.28 + 0.45 * tierFrac);
      const lateralOffset = (rand() - 0.5) * 2.0 * lateralEnvelope;
      const needleSpread = (rand() - 0.5) * (0.16 + 0.24 * radialU);

      // Parabolic droop with slight upward tip curl
      const droop = -0.34 * Math.pow(radialU, 1.55) * (0.5 + 0.75 * tierFrac);
      const tipCurl = 0.11 * Math.pow(Math.max(0, radialU - 0.7), 2) * 8.0;
      const verticalThickness = (rand() - 0.5) * (0.34 * (1 - 0.45 * radialU) + 0.14);

      const cosA = Math.cos(baseAngle);
      const sinA = Math.sin(baseAngle);

      const x = cosA * dist - sinA * (lateralOffset + needleSpread);
      const z = sinA * dist + cosA * (lateralOffset + needleSpread);
      const y = tierCenterY + droop + tipCurl + verticalThickness;

      // Surface normal tilts outward and upward on upper bough faces, downward underneath
      const ny = verticalThickness >= 0 ? 0.38 + 0.28 * rand() : -0.24;
      const nx = cosA * (0.85 + 0.2 * radialU) - sinA * lateralOffset * 0.4;
      const nz = sinA * (0.85 + 0.2 * radialU) + cosA * lateralOffset * 0.4;

      const depth = 0.22 + 0.78 * radialU;
      pushPoint(x, y, z, nx, ny, nz, depth, rand(), 0);
    }
  }

  // -------------------------------------------------------------------------
  // 3. INNER EVERGREEN VOLUME (Gives dense body & prevents see-through holes)
  // -------------------------------------------------------------------------
  const coreCount = foliageTargetCount - spireCount - Math.floor(boughPointsBudget * 0.98);
  for (let i = 0; i < Math.max(300, coreCount); i++) {
    const h = Math.pow(rand(), 0.85);
    const y = crownY - 0.35 - h * (totalFoliageHeight - 0.45);
    const angle = rand() * Math.PI * 2;
    const contourR = getTreeContourRadius(y, angle);
    // Concentrated inside 25%..78% of contour radius
    const r = contourR * (0.2 + 0.62 * Math.sqrt(rand()));
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;

    pushPoint(
      x,
      y,
      z,
      Math.cos(angle),
      0.22,
      Math.sin(angle),
      0.08 + 0.5 * (r / Math.max(0.2, contourR)),
      rand(),
      0
    );
  }

  // -------------------------------------------------------------------------
  // 4. CENTRAL WOODEN TRUNK (Tapered cylinder with bark texture ridges)
  // -------------------------------------------------------------------------
  const trunkTopY = foliageBaseY + 1.1;
  const trunkBottomY = floorY;
  for (let i = 0; i < trunkTargetCount; i++) {
    const u = rand();
    const y = trunkBottomY + u * (trunkTopY - trunkBottomY);
    const angle = rand() * Math.PI * 2;
    const baseTrunkR = 0.46 - 0.14 * u;
    const barkRidge = 1.0 + 0.08 * Math.sin(angle * 9 + y * 2.5);
    const r = baseTrunkR * barkRidge * (0.84 + 0.16 * rand());

    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    pushPoint(
      x,
      y,
      z,
      Math.cos(angle),
      0.06,
      Math.sin(angle),
      0.45 + 0.4 * rand(),
      rand(),
      1
    );
  }

  const count = tempPos.length / 3;
  const positions = new Float32Array(tempPos);
  const normals = new Float32Array(tempNorm);
  const heightNorms = new Float32Array(tempHeightNorm);
  const depths = new Float32Array(tempDepth);
  const tones = new Float32Array(tempTone);
  const kinds = new Uint8Array(tempKind);

  // Build genuine Three.js BufferGeometry for scene graph completeness & inspection
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));

  const proxyMaterial = new THREE.PointsMaterial({
    size: 0.05,
    vertexColors: false,
    visible: false, // Visualized strictly through the ASCII renderer
  });
  const pointsObject = new THREE.Points(geometry, proxyMaterial);
  pointsObject.name = 'TreeFoliageAndTrunkPoints';
  group.add(pointsObject);

  return {
    group,
    geometry,
    points: {
      count,
      positions,
      normals,
      heightNorms,
      depths,
      tones,
      kinds,
    },
  };
}
