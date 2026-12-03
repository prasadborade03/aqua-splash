import * as THREE from 'three';
import { sampleSeabedHeight } from './ocean/SeabedModel.js';
import { toThreeColor } from '../utils/color.js';

/**
 * User-tunable underwater plant colors, quantity, and real-life reef group clustering.
 */
export const FLORA_TUNING = {
  // Real-life reef clustering & quantity
  patchesPerChunk: 3,         // Number of organic plant clusters per 10x10m seabed chunk
  plantsPerPatchMin: 2,       // Minimum plants in a single cluster
  plantsPerPatchMax: 8,       // Maximum plants in a single cluster
  patchSpreadRadius: 2.35,    // Max radius (meters) of each cluster (tighter = denser clumps)
  loneScatterSlots: 2,        // Extra isolated lone plants per chunk outside clusters
  densityMultiplier: 1.0,     // Global plant quantity multiplier (e.g. 0.5 = half, 1.5 = lush)
  minFloraY: -5.8,            // Deepest seabed elevation where plants grow
  maxFloraY: -1.10,           // Shallowest seabed elevation where plants grow
  scaleMin: 0.72,             // Minimum plant size multiplier
  scaleMax: 1.32,             // Maximum plant size multiplier

  // Quality presets (chunkRadius = visible range around boat, density = spawn probability)
  quality: {
    high: { chunkRadius: 8, density: 1.0 },
    medium: { chunkRadius: 4, density: 0.70 },
    low: { chunkRadius: 3, density: 0.45 },
  },

  // Underwater plant & submergence colors (edit any hex color freely)
  colors: {
    coral: '#229c09ff',           // Soft coral mounds & sea-fans
    lavender: '#12550aff',        // Muted reef lavender
    seafoam: '#7ED9C2',         // Bright seafoam kelp & fans
    ochre: '#25b80bff',           // Warm sand-ochre starfish & accents
    deepTeal: '#2d8a3bff',        // Deep teal kelp fronds
    submergeShallow: '#a685d1ff', // Shallow water tint blended into plants
    submergeDeep: '#9b652eff',    // Deep water tint blended into plants
  },
};

const TWO_PI = Math.PI * 2;
const CHUNK_SIZE = 10;
const MAX_SLOTS_PER_CHUNK =
  FLORA_TUNING.patchesPerChunk * FLORA_TUNING.plantsPerPatchMax +
  FLORA_TUNING.loneScatterSlots;

const ISLAND_X = 8.5;
const ISLAND_Z = -10.5;
const ISLAND_CLEAR_RADIUS_SQ = 3.6 * 3.6;

const QUALITY_CONFIG = FLORA_TUNING.quality;

const MAX_CHUNKS_SIDE = QUALITY_CONFIG.high.chunkRadius * 2 + 1;
const MAX_INSTANCES_PER_MESH =
  MAX_CHUNKS_SIDE * MAX_CHUNKS_SIDE * MAX_SLOTS_PER_CHUNK;

// Pre-converted linear colors from FLORA_TUNING.colors.
const PALETTE = [
  toThreeColor(FLORA_TUNING.colors.coral),
  toThreeColor(FLORA_TUNING.colors.lavender),
  toThreeColor(FLORA_TUNING.colors.seafoam),
  toThreeColor(FLORA_TUNING.colors.ochre),
  toThreeColor(FLORA_TUNING.colors.deepTeal),
];

const FLORA_VERTEX_SHADER = /* glsl */ `
  attribute float aPartIndex;
  attribute float aSwayWeight;
  attribute float aType;
  attribute float aPhase;
  attribute vec3 aColor;
  attribute float aSwayAmp;

  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vColor;
  varying float vViewDist;

  void main() {
    // Collapse inactive geometry part inside this dual-type InstancedMesh.
    float activeMask = 1.0 - step(0.5, abs(aType - aPartIndex));
    if (activeMask < 0.5) {
      vWorldPos = vec3(0.0);
      vWorldNormal = vec3(0.0, 1.0, 0.0);
      vColor = vec3(0.0);
      vViewDist = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec3 worldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);

    // Gentle quadratic underwater current sway anchored at root (aSwayWeight == 0).
    float bend = aSwayWeight * aSwayWeight * aSwayAmp;
    if (bend > 0.0001) {
      float rootX = instanceMatrix[3][0];
      float rootZ = instanceMatrix[3][2];
      float waveA = sin(uTime * 1.45 + aPhase + rootX * 0.24 + rootZ * 0.17);
      float waveB = cos(uTime * 1.12 + aPhase * 1.37 + rootZ * 0.26 - rootX * 0.11);
      worldPos.x += waveA * 0.18 * bend;
      worldPos.z += waveB * 0.14 * bend;
      worldPos.y -= (waveA * waveA + waveB * waveB) * 0.025 * bend;
    }

    vWorldPos = worldPos.xyz;
    vWorldNormal = worldNormal;
    vColor = aColor;
    vViewDist = length(cameraPosition - worldPos.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FLORA_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunColor;
  uniform vec3 uSunDirection;
  uniform vec3 uSubmergeShallowColor;
  uniform vec3 uSubmergeDeepColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vColor;
  varying float vViewDist;

  void main() {
    vec3 normal = normalize(vWorldNormal);
    if (!gl_FrontFacing) {
      normal = -normal;
    }

    vec3 lightDir = normalize(uSunDirection);
    float ndotl = dot(normal, lightDir);
    float wrapDiffuse = smoothstep(-0.45, 1.0, ndotl);

    // Subtle upward hemisphere boost keeps miniature flora crisp from 45-deg view.
    float hemi = normal.y * 0.5 + 0.5;
    vec3 litColor = vColor * mix(0.68, 1.14, wrapDiffuse * 0.72 + hemi * 0.28);
    litColor += uSunColor * 0.06 * max(ndotl, 0.0);

    // Subtle caustic shimmer across upper facets on shallow shelves.
    float depth = clamp(-vWorldPos.y, 0.0, 8.0);
    float shallowCaustic = smoothstep(4.5, 1.1, depth) * max(normal.y, 0.0);
    float shimmer = sin(vWorldPos.x * 1.6 + uTime * 1.3) * cos(vWorldPos.z * 1.5 - uTime * 1.1);
    litColor += vec3(0.14, 0.20, 0.18) * max(shimmer, 0.0) * shallowCaustic;

    // Depth-based Aqua Splash submergence tinting (#85CED1 -> #1B6E8C).
    float submergeT = smoothstep(1.1, 5.4, depth);
    vec3 submergeColor = mix(uSubmergeShallowColor, uSubmergeDeepColor, submergeT);
    float submergeFactor = smoothstep(0.9, 5.8, depth) * 0.52;
    litColor = mix(litColor, submergeColor, submergeFactor);

    // Seamless horizon fog matching scene.fog.
    float fogFactor = smoothstep(uFogNear, uFogFar, vViewDist);
    vec3 finalColor = mix(litColor, uFogColor, fogFactor);

    gl_FragColor = vec4(finalColor, 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Deterministic 32-bit integer hash returning a float in [0, 1).
 * @param {number} cx
 * @param {number} cz
 * @param {number} slot
 * @param {number} salt
 * @returns {number}
 */
function hash01(cx, cz, slot, salt) {
  let h =
    Math.imul(cx, 374761393) ^
    Math.imul(cz, 668265263) ^
    Math.imul(slot, 2147483647) ^
    Math.imul(salt, 1597334677);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/**
 * Helper used ONLY at startup to assemble merged non-indexed BufferGeometries
 * with `position`, `normal`, `aPartIndex`, and `aSwayWeight`.
 */
class FloraGeoBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.partIndices = [];
    this.swayWeights = [];
  }

  /**
   * Appends a single triangle with computed face normal.
   */
  addTri(ax, ay, az, bx, by, bz, cx, cy, cz, partIndex, swayA, swayB, swayC) {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    this.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.partIndices.push(partIndex, partIndex, partIndex);
    this.swayWeights.push(swayA, swayB, swayC);
  }

  /**
   * Appends a quad (a-b-c-d CCW) split into two triangles.
   */
  addQuad(
    ax,
    ay,
    az,
    bx,
    by,
    bz,
    cx,
    cy,
    cz,
    dx,
    dy,
    dz,
    partIndex,
    sa,
    sb,
    sc,
    sd
  ) {
    this.addTri(ax, ay, az, bx, by, bz, cx, cy, cz, partIndex, sa, sb, sc);
    this.addTri(ax, ay, az, cx, cy, cz, dx, dy, dz, partIndex, sa, sc, sd);
  }

  /**
   * Appends a transformed Three.js BufferGeometry (converted to non-indexed).
   */
  addGeometry(sourceGeo, matrix, partIndex, swayScale, maxHeight) {
    const geo = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
    geo.applyMatrix4(matrix);
    geo.computeVertexNormals();

    const posAttr = geo.getAttribute('position');
    const normAttr = geo.getAttribute('normal');

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);

      this.positions.push(x, y, z);
      this.normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      this.partIndices.push(partIndex);

      const hNorm = maxHeight > 0 ? Math.max(0, Math.min(1, y / maxHeight)) : 0;
      this.swayWeights.push(hNorm * swayScale);
    }

    geo.dispose();
  }

  toBufferGeometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3)
    );
    geometry.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(this.normals, 3)
    );
    geometry.setAttribute(
      'aPartIndex',
      new THREE.Float32BufferAttribute(this.partIndices, 1)
    );
    geometry.setAttribute(
      'aSwayWeight',
      new THREE.Float32BufferAttribute(this.swayWeights, 1)
    );
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/**
 * Builds Mesh 0 geometry:
 * - partIndex 0: Rounded Coral Mound (3 clustered low-poly domes)
 * - partIndex 1: Tiny 5-arm Starfish
 */
function buildCoralStarGeometry() {
  const builder = new FloraGeoBuilder();
  const baseSphere = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();

  // Part 0: Rounded coral mound cluster
  const lobes = [
    { px: 0, py: 0.08, pz: 0, sx: 0.34, sy: 0.25, sz: 0.34, ry: 0.2 },
    { px: 0.21, py: 0.05, pz: 0.12, sx: 0.22, sy: 0.19, sz: 0.21, ry: 1.1 },
    { px: -0.18, py: 0.04, pz: -0.13, sx: 0.19, sy: 0.17, sz: 0.2, ry: 2.3 },
  ];
  for (let i = 0; i < lobes.length; i++) {
    const l = lobes[i];
    pos.set(l.px, l.py, l.pz);
    quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.ry);
    scale.set(l.sx, l.sy, l.sz);
    mat.compose(pos, quat, scale);
    builder.addGeometry(baseSphere, mat, 0, 0.08, 0.35);
  }
  baseSphere.dispose();

  // Part 1: Tiny 5-armed low-poly starfish
  const arms = 5;
  const centerY = 0.075;
  const innerR = 0.095;
  const innerY = 0.028;
  const tipR = 0.3;
  const tipY = 0.005;
  const skirtY = -0.025;

  for (let i = 0; i < arms; i++) {
    const aTip = (i * TWO_PI) / arms;
    const aPrev = ((i - 0.5) * TWO_PI) / arms;
    const aNext = ((i + 0.5) * TWO_PI) / arms;

    const tx = Math.cos(aTip) * tipR;
    const tz = Math.sin(aTip) * tipR;
    const px = Math.cos(aPrev) * innerR;
    const pz = Math.sin(aPrev) * innerR;
    const nx = Math.cos(aNext) * innerR;
    const nz = Math.sin(aNext) * innerR;

    // Top facets of arm
    builder.addTri(0, centerY, 0, px, innerY, pz, tx, tipY, tz, 1, 0, 0, 0);
    builder.addTri(0, centerY, 0, tx, tipY, tz, nx, innerY, nz, 1, 0, 0, 0);

    // Side skirts grounding starfish cleanly on sloped sandbanks
    builder.addTri(
      px,
      innerY,
      pz,
      px,
      skirtY,
      pz,
      tx,
      skirtY,
      tz,
      1,
      0,
      0,
      0
    );
    builder.addTri(
      px,
      innerY,
      pz,
      tx,
      skirtY,
      tz,
      tx,
      tipY,
      tz,
      1,
      0,
      0,
      0
    );
    builder.addTri(
      tx,
      tipY,
      tz,
      tx,
      skirtY,
      tz,
      nx,
      skirtY,
      nz,
      1,
      0,
      0,
      0
    );
    builder.addTri(
      tx,
      tipY,
      tz,
      nx,
      skirtY,
      nz,
      nx,
      innerY,
      nz,
      1,
      0,
      0,
      0
    );
  }

  return builder.toBufferGeometry();
}

/**
 * Adds a segmented ribbon/blade with optional width profile to FloraGeoBuilder.
 */
function appendBlade(
  builder,
  partIndex,
  yaw,
  lean,
  offsetX,
  offsetZ,
  heights,
  widths,
  curveOffsets
) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const maxH = heights[heights.length - 1];

  const toWorld = (lx, ly, lz) => {
    const tiltedZ = lz + ly * lean;
    return [
      offsetX + lx * cosY - tiltedZ * sinY,
      ly,
      offsetZ + lx * sinY + tiltedZ * cosY,
    ];
  };

  for (let i = 0; i < heights.length - 1; i++) {
    const y0 = heights[i];
    const y1 = heights[i + 1];
    const w0 = widths[i] * 0.5;
    const w1 = widths[i + 1] * 0.5;
    const c0 = curveOffsets[i];
    const c1 = curveOffsets[i + 1];

    const s0 = Math.max(0, y0 / maxH);
    const s1 = Math.max(0, y1 / maxH);

    const [ax, ay, az] = toWorld(-w0, y0, c0);
    const [bx, by, bz] = toWorld(w0, y0, c0);

    if (w1 <= 0.0001) {
      const [tx, ty, tz] = toWorld(0, y1, c1);
      builder.addTri(ax, ay, az, bx, by, bz, tx, ty, tz, partIndex, s0, s0, s1);
    } else {
      const [cx, cy, cz] = toWorld(w1, y1, c1);
      const [dx, dy, dz] = toWorld(-w1, y1, c1);
      builder.addQuad(
        ax,
        ay,
        az,
        bx,
        by,
        bz,
        cx,
        cy,
        cz,
        dx,
        dy,
        dz,
        partIndex,
        s0,
        s0,
        s1,
        s1
      );
    }
  }
}

/**
 * Builds Mesh 1 geometry:
 * - partIndex 0: Small Sea-Fan Cluster (3 rounded overlapping sea-fan paddles)
 * - partIndex 1: Kelp Tuft (3 slender tapered wavy kelp fronds)
 */
function buildSwayingFloraGeometry() {
  const builder = new FloraGeoBuilder();

  // Part 0: Sea-fan cluster (3 paddles fanned outward)
  const fanHeights = [-0.04, 0.14, 0.34, 0.52, 0.62];
  const fanWidths = [0.055, 0.17, 0.3, 0.23, 0.0];
  const fanCurves = [0.0, 0.02, 0.04, 0.02, -0.01];

  appendBlade(builder, 0, -0.45, 0.14, -0.05, 0.02, fanHeights, fanWidths, fanCurves);
  appendBlade(
    builder,
    0,
    0.55,
    0.18,
    0.06,
    -0.03,
    [-0.04, 0.12, 0.29, 0.44, 0.52],
    [0.05, 0.15, 0.25, 0.18, 0.0],
    fanCurves
  );
  appendBlade(
    builder,
    0,
    2.05,
    0.16,
    0.0,
    0.05,
    [-0.04, 0.11, 0.25, 0.38, 0.45],
    [0.045, 0.13, 0.21, 0.15, 0.0],
    fanCurves
  );

  // Part 1: Kelp tuft (3 slender waving fronds)
  appendBlade(
    builder,
    1,
    0.2,
    0.12,
    0.0,
    0.0,
    [-0.04, 0.18, 0.42, 0.66, 0.86],
    [0.08, 0.11, 0.085, 0.045, 0.0],
    [0.0, 0.03, -0.02, 0.035, 0.01]
  );
  appendBlade(
    builder,
    1,
    2.25,
    0.18,
    -0.06,
    0.04,
    [-0.04, 0.15, 0.35, 0.54, 0.7],
    [0.075, 0.1, 0.075, 0.04, 0.0],
    [0.0, -0.025, 0.02, -0.025, 0.0]
  );
  appendBlade(
    builder,
    1,
    4.25,
    0.2,
    0.05,
    0.05,
    [-0.04, 0.12, 0.28, 0.44, 0.57],
    [0.07, 0.09, 0.065, 0.035, 0.0],
    [0.0, 0.02, -0.015, 0.02, 0.0]
  );

  return builder.toBufferGeometry();
}

/**
 * Stylized low-poly underwater flora & benthic reef accents.
 *
 * Uses 2 dual-type `InstancedMesh`es total (coral mounds + starfish, sea-fan
 * clusters + kelp tufts), chunk-recycled spatial placement around the boat
 * with pre-allocated typed arrays, and zero per-frame heap allocations.
 */
export default class UnderwaterFlora {
  /**
   * @param {import('../Experience.js').default} experience
   * @param {object} [options]
   * @param {THREE.Vector3} [options.sunDirection]
   */
  constructor(experience, options = {}) {
    this.experience = experience;
    this.scene = experience.scene;

    const initialQuality =
      typeof experience.getQuality === 'function'
        ? experience.getQuality()
        : 'high';
    this._qualityPreset = QUALITY_CONFIG[initialQuality] ? initialQuality : 'high';
    this._chunkRadius = QUALITY_CONFIG[this._qualityPreset].chunkRadius;
    this._densityThreshold = QUALITY_CONFIG[this._qualityPreset].density;

    this._lastChunkX = Number.NaN;
    this._lastChunkZ = Number.NaN;
    this._dirty = true;

    const fog = this.scene?.fog;
    const sunDirection =
      options.sunDirection ?? new THREE.Vector3(14, 24, 12).normalize();

    this._uniforms = {
      uTime: { value: 0 },
      uSunColor: { value: new THREE.Color('#FFF6E8') },
      uSunDirection: { value: sunDirection.clone().normalize() },
      uSubmergeShallowColor: { value: toThreeColor(FLORA_TUNING.colors.submergeShallow) },
      uSubmergeDeepColor: { value: toThreeColor(FLORA_TUNING.colors.submergeDeep) },
      uFogColor: { value: new THREE.Color(fog?.color ?? '#85CED1') },
      uFogNear: { value: fog?.near ?? 35 },
      uFogFar: { value: fog?.far ?? 110 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this._uniforms,
      vertexShader: FLORA_VERTEX_SHADER,
      fragmentShader: FLORA_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
    });

    // Pre-allocated scratch math objects (zero runtime GC churn).
    this._tmpMatrix = new THREE.Matrix4();
    this._tmpPos = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpTiltQuat = new THREE.Quaternion();
    this._tmpYawQuat = new THREE.Quaternion();
    this._tmpScale = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3(0, 1, 0);
    this._tmpNormal = new THREE.Vector3();

    this._coralStarGeo = buildCoralStarGeometry();
    this._coralStarBuffers = this._attachInstanceAttributes(
      this._coralStarGeo,
      MAX_INSTANCES_PER_MESH
    );
    this.coralStarMesh = new THREE.InstancedMesh(
      this._coralStarGeo,
      this.material,
      MAX_INSTANCES_PER_MESH
    );
    this.coralStarMesh.name = 'UnderwaterCoralAndStarfish';
    this.coralStarMesh.renderOrder = 0;
    this.coralStarMesh.frustumCulled = false;
    this.coralStarMesh.count = 0;

    this._swayingGeo = buildSwayingFloraGeometry();
    this._swayingBuffers = this._attachInstanceAttributes(
      this._swayingGeo,
      MAX_INSTANCES_PER_MESH
    );
    this.swayingFloraMesh = new THREE.InstancedMesh(
      this._swayingGeo,
      this.material,
      MAX_INSTANCES_PER_MESH
    );
    this.swayingFloraMesh.name = 'UnderwaterSeaFansAndKelp';
    this.swayingFloraMesh.renderOrder = 0;
    this.swayingFloraMesh.frustumCulled = false;
    this.swayingFloraMesh.count = 0;

    this.scene.add(this.coralStarMesh);
    this.scene.add(this.swayingFloraMesh);

    const boatPos = this.experience.world?.boat?.group?.position;
    const startX = boatPos ? Math.floor(boatPos.x / CHUNK_SIZE) : 0;
    const startZ = boatPos ? Math.floor(boatPos.z / CHUNK_SIZE) : 0;
    this._rebuildInstances(startX, startZ);
  }

  /**
   * Allocates reusable per-instance typed attribute arrays on a geometry.
   * @param {THREE.BufferGeometry} geometry
   * @param {number} maxCount
   */
  _attachInstanceAttributes(geometry, maxCount) {
    const typeArray = new Float32Array(maxCount);
    const phaseArray = new Float32Array(maxCount);
    const colorArray = new Float32Array(maxCount * 3);
    const swayAmpArray = new Float32Array(maxCount);

    const typeAttr = new THREE.InstancedBufferAttribute(typeArray, 1);
    const phaseAttr = new THREE.InstancedBufferAttribute(phaseArray, 1);
    const colorAttr = new THREE.InstancedBufferAttribute(colorArray, 3);
    const swayAmpAttr = new THREE.InstancedBufferAttribute(swayAmpArray, 1);

    typeAttr.setUsage(THREE.DynamicDrawUsage);
    phaseAttr.setUsage(THREE.DynamicDrawUsage);
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    swayAmpAttr.setUsage(THREE.DynamicDrawUsage);

    geometry.setAttribute('aType', typeAttr);
    geometry.setAttribute('aPhase', phaseAttr);
    geometry.setAttribute('aColor', colorAttr);
    geometry.setAttribute('aSwayAmp', swayAmpAttr);

    return {
      typeArray,
      phaseArray,
      colorArray,
      swayAmpArray,
      typeAttr,
      phaseAttr,
      colorAttr,
      swayAmpAttr,
    };
  }

  /**
   * Scales visible chunk radius and flora density for the active quality preset.
   * @param {'high' | 'medium' | 'low'} preset
   * @returns {'high' | 'medium' | 'low'}
   */
  setQuality(preset) {
    const normalized = QUALITY_CONFIG[preset] ? preset : 'high';
    if (normalized === this._qualityPreset && !this._dirty) {
      return this._qualityPreset;
    }

    this._qualityPreset = normalized;
    this._chunkRadius = QUALITY_CONFIG[normalized].chunkRadius;
    this._densityThreshold = QUALITY_CONFIG[normalized].density;
    this._dirty = true;

    const boatPos = this.experience.world?.boat?.group?.position;
    const cx = boatPos ? Math.floor(boatPos.x / CHUNK_SIZE) : 0;
    const cz = boatPos ? Math.floor(boatPos.z / CHUNK_SIZE) : 0;
    this._rebuildInstances(cx, cz);

    return this._qualityPreset;
  }

  /**
   * Places one flora instance into the coral/starfish or sea-fan/kelp instanced buffer
   * with seabed slope alignment, height capping, and organic color/scale variation.
   * @private
   */
  _placeFloraInstance(
    wx,
    wz,
    cx,
    cz,
    slotId,
    radialFalloff,
    dominantKind,
    dominantPalIdx,
    coralBuf,
    swayBuf,
    coralMatrices,
    swayMatrices,
    counts
  ) {
    // Keep Starter Island sandy shore footprint clear.
    const dIslandX = wx - ISLAND_X;
    const dIslandZ = wz - ISLAND_Z;
    if (dIslandX * dIslandX + dIslandZ * dIslandZ < ISLAND_CLEAR_RADIUS_SQ) {
      return;
    }

    const seabedY = sampleSeabedHeight(wx, wz);
    if (seabedY < FLORA_TUNING.minFloraY || seabedY > FLORA_TUNING.maxFloraY) {
      return;
    }

    // Estimate seabed normal via finite difference so flora seats naturally on slopes.
    const eps = 0.55;
    const hx = sampleSeabedHeight(wx + eps, wz);
    const hz = sampleSeabedHeight(wx, wz + eps);
    this._tmpNormal.set(seabedY - hx, eps, seabedY - hz).normalize();
    this._tmpNormal.lerp(this._tmpUp, 0.55).normalize();

    const rTypeRaw = hash01(cx, cz, slotId, 53);
    const rYaw = hash01(cx, cz, slotId, 71);
    const rScale = hash01(cx, cz, slotId, 89);
    const rColor = hash01(cx, cz, slotId, 103);
    const rShade = hash01(cx, cz, slotId, 127);

    // Bias species toward the reef patch's dominant kind (65%) while keeping natural biodiversity (35%).
    const rType =
      dominantKind >= 0 && hash01(cx, cz, slotId, 61) < 0.65
        ? dominantKind
        : rTypeRaw;

    this._tmpPos.set(wx, seabedY - 0.02, wz);
    this._tmpTiltQuat.setFromUnitVectors(this._tmpUp, this._tmpNormal);
    this._tmpYawQuat.setFromAxisAngle(this._tmpUp, rYaw * TWO_PI);
    this._tmpQuat.multiplyQuaternions(this._tmpTiltQuat, this._tmpYawQuat);

    // Cap vertical scale in ultra-shallow spots so flora never breaks water surface.
    const maxClearance = Math.max(0.35, -seabedY - 0.35);
    const heightCap = Math.min(1.0, maxClearance / 0.85);
    const shadeJitter = 0.88 + rShade * 0.22;
    const sizeBias = 1.0 - radialFalloff * 0.26;
    const scaleRange = FLORA_TUNING.scaleMax - FLORA_TUNING.scaleMin;
    const unitScale = (FLORA_TUNING.scaleMin + rScale * scaleRange) * sizeBias;

    if (rType < 0.48) {
      if (counts.coral >= MAX_INSTANCES_PER_MESH) return;
      // 0 = coral mound, 1 = tiny starfish (starfish tend to sit near outer patch edges)
      const isStarfish = rType >= 0.31 || (radialFalloff > 0.65 && rType >= 0.24);
      const partType = isStarfish ? 1.0 : 0.0;
      const s = isStarfish
        ? unitScale * 0.88
        : unitScale * 1.04 * Math.min(1.0, heightCap + 0.2);

      this._tmpScale.set(s, s * (isStarfish ? 1.0 : 0.9 + rScale * 0.25), s);
      this._tmpMatrix.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
      this._tmpMatrix.toArray(coralMatrices, counts.coral * 16);

      coralBuf.typeArray[counts.coral] = partType;
      coralBuf.phaseArray[counts.coral] = rYaw * TWO_PI;
      coralBuf.swayAmpArray[counts.coral] = isStarfish ? 0.0 : 0.35;

      const useDominant =
        dominantPalIdx >= 0 && hash01(cx, cz, slotId, 139) < 0.58;
      const palIdx = useDominant
        ? dominantPalIdx
        : isStarfish
          ? rColor < 0.45
            ? 0
            : rColor < 0.8
              ? 3
              : 1
          : rColor < 0.32
            ? 0
            : rColor < 0.58
              ? 1
              : rColor < 0.82
                ? 2
                : 3;
      const col = PALETTE[palIdx];
      const cOff = counts.coral * 3;
      coralBuf.colorArray[cOff] = col.r * shadeJitter;
      coralBuf.colorArray[cOff + 1] = col.g * shadeJitter;
      coralBuf.colorArray[cOff + 2] = col.b * shadeJitter;

      counts.coral++;
    } else {
      if (counts.sway >= MAX_INSTANCES_PER_MESH) return;
      // 0 = sea-fan cluster, 1 = kelp tuft
      const isKelp = rType >= 0.72;
      const partType = isKelp ? 1.0 : 0.0;
      const baseScale = unitScale * (isKelp ? 0.98 : 0.92);
      const sY = baseScale * heightCap;
      const sXZ = baseScale * (0.88 + rScale * 0.22);

      this._tmpScale.set(sXZ, sY, sXZ);
      this._tmpMatrix.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
      this._tmpMatrix.toArray(swayMatrices, counts.sway * 16);

      swayBuf.typeArray[counts.sway] = partType;
      swayBuf.phaseArray[counts.sway] = rYaw * TWO_PI;
      swayBuf.swayAmpArray[counts.sway] = isKelp ? 1.15 : 0.75;

      const useDominant =
        dominantPalIdx >= 0 && hash01(cx, cz, slotId, 149) < 0.62;
      const palIdx = useDominant
        ? dominantPalIdx
        : isKelp
          ? rColor < 0.46
            ? 2
            : rColor < 0.82
              ? 4
              : 3
          : rColor < 0.34
            ? 0
            : rColor < 0.64
              ? 1
              : rColor < 0.85
                ? 2
                : 4;
      const col = PALETTE[palIdx];
      const cOff = counts.sway * 3;
      swayBuf.colorArray[cOff] = col.r * shadeJitter;
      swayBuf.colorArray[cOff + 1] = col.g * shadeJitter;
      swayBuf.colorArray[cOff + 2] = col.b * shadeJitter;

      counts.sway++;
    }
  }

  /**
   * Rebuilds active chunk flora transforms into pre-allocated typed arrays using
   * natural reef cluster patches + lone scatter (like real benthic ecosystems).
   * Called only when the boat crosses a chunk boundary or quality changes.
   * @param {number} centerChunkX
   * @param {number} centerChunkZ
   */
  _rebuildInstances(centerChunkX, centerChunkZ) {
    this._lastChunkX = centerChunkX;
    this._lastChunkZ = centerChunkZ;
    this._dirty = false;

    const radius = this._chunkRadius;
    const density = Math.min(
      1.0,
      this._densityThreshold * FLORA_TUNING.densityMultiplier
    );

    const counts = { coral: 0, sway: 0 };

    const coralBuf = this._coralStarBuffers;
    const swayBuf = this._swayingBuffers;
    const coralMatrices = this.coralStarMesh.instanceMatrix.array;
    const swayMatrices = this.swayingFloraMesh.instanceMatrix.array;

    const minPerPatch = Math.max(1, FLORA_TUNING.plantsPerPatchMin);
    const maxPerPatch = Math.max(minPerPatch, FLORA_TUNING.plantsPerPatchMax);
    const patchSpan = maxPerPatch - minPerPatch + 1;

    for (let dz = -radius; dz <= radius; dz++) {
      const cz = centerChunkZ + dz;
      for (let dx = -radius; dx <= radius; dx++) {
        const cx = centerChunkX + dx;

        // 1. Real-life grouped reef patches with Gaussian-like radial spread & species affinity
        for (let p = 0; p < FLORA_TUNING.patchesPerChunk; p++) {
          const patchGate = hash01(cx, cz, p, 11);
          if (patchGate > density) {
            continue;
          }

          const patchCenterX = (cx + hash01(cx, cz, p, 23)) * CHUNK_SIZE;
          const patchCenterZ = (cz + hash01(cx, cz, p, 37)) * CHUNK_SIZE;
          const patchCount =
            minPerPatch + Math.floor(hash01(cx, cz, p, 41) * patchSpan);
          const dominantKind = hash01(cx, cz, p, 47);
          const dominantPalIdx = Math.floor(
            hash01(cx, cz, p, 59) * PALETTE.length
          );

          for (let m = 0; m < patchCount; m++) {
            const slotId = 100 + p * 16 + m;
            // Sum of two uniforms concentrates plants naturally toward the patch heart
            const rNorm =
              (hash01(cx, cz, slotId, 29) + hash01(cx, cz, slotId, 31)) * 0.5;
            const angle = hash01(cx, cz, slotId, 43) * TWO_PI;
            const dist = rNorm * FLORA_TUNING.patchSpreadRadius;
            const wx = patchCenterX + Math.cos(angle) * dist;
            const wz = patchCenterZ + Math.sin(angle) * dist;

            this._placeFloraInstance(
              wx,
              wz,
              cx,
              cz,
              slotId,
              rNorm,
              dominantKind,
              dominantPalIdx,
              coralBuf,
              swayBuf,
              coralMatrices,
              swayMatrices,
              counts
            );
          }
        }

        // 2. Occasional lone isolated plants in open sand between reef patches
        for (let s = 0; s < FLORA_TUNING.loneScatterSlots; s++) {
          const slotId = 500 + s;
          if (hash01(cx, cz, slotId, 11) > density * 0.72) {
            continue;
          }
          const wx = (cx + hash01(cx, cz, slotId, 23)) * CHUNK_SIZE;
          const wz = (cz + hash01(cx, cz, slotId, 37)) * CHUNK_SIZE;

          this._placeFloraInstance(
            wx,
            wz,
            cx,
            cz,
            slotId,
            0.35,
            -1,
            -1,
            coralBuf,
            swayBuf,
            coralMatrices,
            swayMatrices,
            counts
          );
        }
      }
    }

    this.coralStarMesh.count = counts.coral;
    this.coralStarMesh.instanceMatrix.needsUpdate = true;
    coralBuf.typeAttr.needsUpdate = true;
    coralBuf.phaseAttr.needsUpdate = true;
    coralBuf.colorAttr.needsUpdate = true;
    coralBuf.swayAmpAttr.needsUpdate = true;

    this.swayingFloraMesh.count = counts.sway;
    this.swayingFloraMesh.instanceMatrix.needsUpdate = true;
    swayBuf.typeAttr.needsUpdate = true;
    swayBuf.phaseAttr.needsUpdate = true;
    swayBuf.colorAttr.needsUpdate = true;
    swayBuf.swayAmpAttr.needsUpdate = true;
  }

  /**
   * Advances shader sway time and recycles flora chunks only when crossing a
   * chunk boundary. Zero per-frame heap allocations.
   *
   * @param {number} _delta
   * @param {number} elapsed
   */
  update(_delta, elapsed) {
    this._uniforms.uTime.value = elapsed;

    const boatPos = this.experience.world?.boat?.group?.position;
    if (!boatPos) {
      return;
    }

    const cx = Math.floor(boatPos.x / CHUNK_SIZE);
    const cz = Math.floor(boatPos.z / CHUNK_SIZE);
    if (cx !== this._lastChunkX || cz !== this._lastChunkZ || this._dirty) {
      this._rebuildInstances(cx, cz);
    }
  }

  /**
   * Removes both instanced meshes and disposes GPU geometries and shader material.
   */
  destroy() {
    this.scene.remove(this.coralStarMesh);
    this.scene.remove(this.swayingFloraMesh);
    this._coralStarGeo.dispose();
    this._swayingGeo.dispose();
    this.material.dispose();
  }
}
