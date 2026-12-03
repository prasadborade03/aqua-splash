const SEABED_MIN_Y = -9.0;
const SEABED_MAX_Y = -1.15;
const SEABED_RANGE_Y = SEABED_MAX_Y - SEABED_MIN_Y;

const ISLAND_X = 8.5;
const ISLAND_Z = -10.5;

/**
 * Shared GLSL seabed heightfield snippet injected into both the Seabed vertex
 * shader and the Ocean surface optical-depth fragment shader.
 *
 * Exposes:
 * - `float sampleSeabedTerrace(vec2 xz)` returning normalized terrace elevation in [0.0, 1.0]
 * - `float sampleSeabedHeight(vec2 xz)` returning world Y in [-9.0, -1.15]
 */
export const SEABED_GLSL = /* glsl */ `
float sampleSeabedTerrace(vec2 xz) {
  float x = xz.x;
  float z = xz.y;

  // Smooth domain warp creates winding channels and organic coral plateaus.
  float wx = x + 6.4 * sin(0.036 * z + 0.45) + 3.1 * cos(0.059 * x - 0.041 * z + 1.15);
  float wz = z + 6.4 * cos(0.032 * x - 0.65) + 3.1 * sin(0.051 * x + 0.046 * z - 0.55);

  // Multi-scale non-harmonic wave sum (identical CPU/GPU trig math).
  float w1 = sin(0.054 * wx + 0.039 * wz + 0.85);
  float w2 = cos(0.043 * wx - 0.068 * wz + 1.75);
  float w3 = sin(0.106 * wx + 0.087 * wz - 1.05);
  float w4 = cos(-0.138 * wx + 0.119 * wz + 2.35);

  float n = 0.42 * w1 + 0.28 * w2 + 0.18 * w3 + 0.12 * w4;
  float base01 = clamp(0.54 + 0.52 * n, 0.0, 1.0);

  // Elongated winding trench channels carved between sandbanks.
  float ridge = abs(sin(0.045 * wx - 0.032 * wz + 0.22));
  float channelMask = smoothstep(0.07, 0.54, ridge);
  float raw = clamp(base01 * (0.36 + 0.64 * channelMask) + 0.10 * channelMask, 0.0, 1.0);

  // Local reef-to-trench showcase drop-off near boat spawn (0, 0).
  float dSpawnTrench = length(xz - vec2(-8.0, 3.0));
  float spawnTrench = 1.0 - smoothstep(2.5, 11.5, dSpawnTrench);
  raw = mix(raw, raw * 0.22, spawnTrench * 0.82);

  float dSpawnShelf = length(xz - vec2(2.8, -2.2));
  float spawnShelf = 1.0 - smoothstep(2.2, 8.5, dSpawnShelf);
  raw = mix(raw, max(raw, 0.78), spawnShelf * 0.72);

  // Shallow sandy/reef plateau cradling Starter Island at (8.5, -10.5).
  float dIsland = length(xz - vec2(8.5, -10.5));
  float islandPlateau = 1.0 - smoothstep(3.1, 12.2, dIsland);
  raw = mix(raw, 1.0, islandPlateau);

  // Gentle organic terrace modulation (low blend avoids hard depth contour lines on ocean).
  float levels = 6.0;
  float scaled = clamp(raw, 0.0, 1.0) * levels;
  float idx = floor(scaled);
  float fracPart = scaled - idx;
  float stepBlend = smoothstep(0.18, 0.82, fracPart);
  float terraced = clamp((idx + stepBlend) / levels, 0.0, 1.0);

  return mix(raw, terraced, 0.20);
}

float sampleSeabedHeight(vec2 xz) {
  float terrace = sampleSeabedTerrace(xz);
  return -9.0 + 7.85 * terrace;
}
`;

function clamp(v, minVal, maxVal) {
  return v < minVal ? minVal : v > maxVal ? maxVal : v;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Exact 1:1 CPU mirror of GLSL `sampleSeabedTerrace(vec2 xz)`.
 * Returns normalized terrace elevation in [0.0, 1.0].
 *
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function sampleSeabedTerrace(x, z) {
  const wx =
    x +
    6.4 * Math.sin(0.036 * z + 0.45) +
    3.1 * Math.cos(0.059 * x - 0.041 * z + 1.15);
  const wz =
    z +
    6.4 * Math.cos(0.032 * x - 0.65) +
    3.1 * Math.sin(0.051 * x + 0.046 * z - 0.55);

  const w1 = Math.sin(0.054 * wx + 0.039 * wz + 0.85);
  const w2 = Math.cos(0.043 * wx - 0.068 * wz + 1.75);
  const w3 = Math.sin(0.106 * wx + 0.087 * wz - 1.05);
  const w4 = Math.cos(-0.138 * wx + 0.119 * wz + 2.35);

  const n = 0.42 * w1 + 0.28 * w2 + 0.18 * w3 + 0.12 * w4;
  const base01 = clamp(0.54 + 0.52 * n, 0.0, 1.0);

  const ridge = Math.abs(Math.sin(0.045 * wx - 0.032 * wz + 0.22));
  const channelMask = smoothstep(0.07, 0.54, ridge);
  let raw = clamp(base01 * (0.36 + 0.64 * channelMask) + 0.10 * channelMask, 0.0, 1.0);

  const dSpawnTrench = Math.hypot(x + 8.0, z - 3.0);
  const spawnTrench = 1.0 - smoothstep(2.5, 11.5, dSpawnTrench);
  raw = mix(raw, raw * 0.22, spawnTrench * 0.82);

  const dSpawnShelf = Math.hypot(x - 2.8, z + 2.2);
  const spawnShelf = 1.0 - smoothstep(2.2, 8.5, dSpawnShelf);
  raw = mix(raw, Math.max(raw, 0.78), spawnShelf * 0.72);

  const dIsland = Math.hypot(x - ISLAND_X, z - ISLAND_Z);
  const islandPlateau = 1.0 - smoothstep(3.1, 12.2, dIsland);
  raw = mix(raw, 1.0, islandPlateau);

  const levels = 6.0;
  const scaled = clamp(raw, 0.0, 1.0) * levels;
  const idx = Math.floor(scaled);
  const fracPart = scaled - idx;
  const stepBlend = smoothstep(0.18, 0.82, fracPart);
  const terraced = clamp((idx + stepBlend) / levels, 0.0, 1.0);

  return mix(raw, terraced, 0.20);
}

/**
 * Exact 1:1 CPU mirror of GLSL `sampleSeabedHeight(vec2 xz)`.
 * Returns seabed world elevation `y` in [-9.0, -1.15].
 *
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function sampleSeabedHeight(x, z) {
  const terrace = sampleSeabedTerrace(x, z);
  return SEABED_MIN_Y + SEABED_RANGE_Y * terrace;
}
