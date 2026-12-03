import sharp from 'sharp';

const AQUA_SPLASH_RGB = Object.freeze([133, 206, 209]); // Pantone 14-4812 Aqua Splash (#85CED1)
const AQUA_ALT_RGB = Object.freeze([131, 207, 210]); // #83CFD2

const DEFAULT_HARMONY_DELTA_E_THRESHOLD = 28;
const DEFAULT_HARMONY_MIN_CHROMA = 13;
const DEFAULT_HARMONY_MIN_MATCH_SCORE = 0.22;
const DEFAULT_COLOR_POP_DELTA_E_THRESHOLD = 25;
const DEFAULT_COLOR_POP_MIN_CHROMA = 18;
const DEFAULT_COLOR_POP_MIN_MATCH_SCORE = 0.05;
const DEFAULT_COLOR_POP_MAX_NON_AQUA_CHROMA = 26;
const DEFAULT_MIN_LUMA_STD_DEV = 8;
const DEFAULT_MAX_FLAT_RATIO = 0.82;
const DEFAULT_MAX_HASH_DISTANCE = 6;

const D65_XN = 0.95047;
const D65_YN = 1.00000;
const D65_ZN = 1.08883;
const LAB_EPSILON = 216 / 24389;
const LAB_KAPPA = 24389 / 27;
const POW_25_7 = 25 ** 7;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const HEX_HASH_REGEX = /^[0-9a-f]{16}$/i;

/**
 * Clamp and round a channel value to `[0, 255]`.
 * @param {number} value
 * @returns {number}
 */
function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/**
 * Format RGB channels into an uppercase `#RRGGBB` hex string.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {string}
 */
function rgbToHex(r, g, b) {
  const toHex = (c) => clampByte(c).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Linearize an 8-bit sRGB channel `[0, 255]` into `[0, 1]`.
 * @param {number} channel
 * @returns {number}
 */
function linearizeSrgb(channel) {
  const c = Math.max(0, Math.min(255, channel)) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * CIELAB nonlinear transfer helper.
 * @param {number} t
 * @returns {number}
 */
function labTransfer(t) {
  return t > LAB_EPSILON ? Math.cbrt(t) : (LAB_KAPPA * t + 16) / 116;
}

/**
 * Assert that a non-empty binary image buffer was provided.
 * @param {Buffer | Uint8Array} imageBuffer
 */
function assertImageBuffer(imageBuffer) {
  if (!Buffer.isBuffer(imageBuffer) && !(imageBuffer instanceof Uint8Array)) {
    throw new TypeError('Expected imageBuffer to be a Buffer or Uint8Array.');
  }
  if (imageBuffer.byteLength === 0) {
    throw new RangeError('Expected imageBuffer to be non-empty.');
  }
}

/**
 * Convert an sRGB color (`0..255` per channel) into D65 CIELAB `{ L, a, b }`.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {{ L: number, a: number, b: number }}
 */
export function rgbToLab(r, g, b) {
  const rl = linearizeSrgb(r);
  const gl = linearizeSrgb(g);
  const bl = linearizeSrgb(b);

  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / D65_XN;
  const y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750) / D65_YN;
  const z = (rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041) / D65_ZN;

  const fx = labTransfer(x);
  const fy = labTransfer(y);
  const fz = labTransfer(z);

  return {
    L: Math.max(0, Math.min(100, 116 * fy - 16)),
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

const AQUA_TARGET_LABS = Object.freeze([
  Object.freeze(rgbToLab(...AQUA_SPLASH_RGB)),
  Object.freeze(rgbToLab(...AQUA_ALT_RGB)),
]);

/**
 * Compute CIE76 Euclidean distance between two CIELAB colors.
 * @param {{ L: number, a: number, b: number }} lab1
 * @param {{ L: number, a: number, b: number }} lab2
 * @returns {number}
 */
export function deltaE76(lab1, lab2) {
  return Math.hypot(lab1.L - lab2.L, lab1.a - lab2.a, lab1.b - lab2.b);
}

/**
 * Compute CIEDE2000 perceptual color difference (`kL = kC = kH = 1`).
 * @param {{ L: number, a: number, b: number }} lab1
 * @param {{ L: number, a: number, b: number }} lab2
 * @returns {number}
 */
export function deltaE2000(lab1, lab2) {
  const C1 = Math.hypot(lab1.a, lab1.b);
  const C2 = Math.hypot(lab2.a, lab2.b);
  const Cbar = (C1 + C2) * 0.5;
  const Cbar7 = Cbar ** 7;
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + POW_25_7)));

  const a1p = (1 + G) * lab1.a;
  const a2p = (1 + G) * lab2.a;
  const C1p = Math.hypot(a1p, lab1.b);
  const C2p = Math.hypot(a2p, lab2.b);

  const h1p = C1p === 0 ? 0 : (Math.atan2(lab1.b, a1p) * RAD_TO_DEG + 360) % 360;
  const h2p = C2p === 0 ? 0 : (Math.atan2(lab2.b, a2p) * RAD_TO_DEG + 360) % 360;

  const dLp = lab2.L - lab1.L;
  const dCp = C2p - C1p;
  const cProd = C1p * C2p;

  let dhp = 0;
  if (cProd !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) {
      dhp = diff;
    } else if (diff > 180) {
      dhp = diff - 360;
    } else {
      dhp = diff + 360;
    }
  }

  const dHp = 2 * Math.sqrt(cProd) * Math.sin(dhp * 0.5 * DEG_TO_RAD);
  const Lbarp = (lab1.L + lab2.L) * 0.5;
  const Cbarp = (C1p + C2p) * 0.5;

  let hbarp = h1p + h2p;
  if (cProd !== 0) {
    if (Math.abs(h1p - h2p) <= 180) {
      hbarp = (h1p + h2p) * 0.5;
    } else if (h1p + h2p < 360) {
      hbarp = (h1p + h2p + 360) * 0.5;
    } else {
      hbarp = (h1p + h2p - 360) * 0.5;
    }
  }

  const T =
    1 -
    0.17 * Math.cos((hbarp - 30) * DEG_TO_RAD) +
    0.24 * Math.cos(2 * hbarp * DEG_TO_RAD) +
    0.32 * Math.cos((3 * hbarp + 6) * DEG_TO_RAD) -
    0.20 * Math.cos((4 * hbarp - 63) * DEG_TO_RAD);

  const dTheta = 30 * Math.exp(-(((hbarp - 275) / 25) ** 2));
  const Cbarp7 = Cbarp ** 7;
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + POW_25_7));

  const l50Sq = (Lbarp - 50) ** 2;
  const SL = 1 + (0.015 * l50Sq) / Math.sqrt(20 + l50Sq);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * DEG_TO_RAD) * RC;

  const termL = dLp / SL;
  const termC = dCp / SC;
  const termH = dHp / SH;

  return Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH);
}

/**
 * Accumulate an RGB pixel into a 4-bit/channel quantized bucket map.
 * @param {Map<number, { count: number, r: number, g: number, b: number }>} buckets
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
function addPixelToBucket(buckets, r, g, b) {
  const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
  const bucket = buckets.get(key);
  if (bucket) {
    bucket.count += 1;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
  } else {
    buckets.set(key, { count: 1, r, g, b });
  }
}

/**
 * Compute the average `#RRGGBB` hex color from the largest quantized bucket.
 * @param {Map<number, { count: number, r: number, g: number, b: number }>} buckets
 * @returns {string}
 */
function pickDominantBucketHex(buckets) {
  let bestBucket = null;
  for (const bucket of buckets.values()) {
    if (!bestBucket || bucket.count > bestBucket.count) {
      bestBucket = bucket;
    }
  }
  return rgbToHex(
    bestBucket.r / bestBucket.count,
    bestBucket.g / bestBucket.count,
    bestBucket.b / bestBucket.count,
  );
}

/**
 * Analyze an image buffer against the Pantone 14-4812 Aqua Splash (`#85CED1` / `#83CFD2`) palette
 * using dual-mode matching: full-palette `harmony` or selective `color-pop` on neutral/dark scenes,
 * while rejecting blank/solid cards.
 * @param {Buffer | Uint8Array} imageBuffer
 * @param {object} [options]
 * @param {number} [options.threshold]
 * @param {number} [options.minChroma]
 * @param {number} [options.minMatchScore]
 * @param {number} [options.harmonyThreshold=28]
 * @param {number} [options.harmonyMinChroma=13]
 * @param {number} [options.harmonyMinMatchScore=0.22]
 * @param {number} [options.colorPopThreshold=25]
 * @param {number} [options.colorPopMinChroma=18]
 * @param {number} [options.colorPopMinMatchScore=0.05]
 * @param {number} [options.maxNonAquaChroma=26]
 * @param {number} [options.minLumaStdDev=8]
 * @param {number} [options.maxFlatRatio=0.82]
 * @param {'deltaE76' | 'deltaE2000'} [options.metric='deltaE76']
 * @returns {Promise<{
 *   accepted: boolean,
 *   mode: 'harmony' | 'color-pop' | null,
 *   matchScore: number,
 *   dominantHex: string,
 *   avgLightness: number,
 *   lumaStdDev: number,
 *   maxFlatRatio: number,
 *   avgNonAquaChroma: number,
 *   rejectReason: string | null,
 * }>}
 */
export async function analyzeImagePalette(
  imageBuffer,
  {
    threshold,
    minChroma,
    minMatchScore,
    harmonyThreshold = threshold ?? DEFAULT_HARMONY_DELTA_E_THRESHOLD,
    harmonyMinChroma = minChroma ?? DEFAULT_HARMONY_MIN_CHROMA,
    harmonyMinMatchScore = minMatchScore ?? DEFAULT_HARMONY_MIN_MATCH_SCORE,
    colorPopThreshold = DEFAULT_COLOR_POP_DELTA_E_THRESHOLD,
    colorPopMinChroma = DEFAULT_COLOR_POP_MIN_CHROMA,
    colorPopMinMatchScore = DEFAULT_COLOR_POP_MIN_MATCH_SCORE,
    maxNonAquaChroma = DEFAULT_COLOR_POP_MAX_NON_AQUA_CHROMA,
    minLumaStdDev = DEFAULT_MIN_LUMA_STD_DEV,
    maxFlatRatio = DEFAULT_MAX_FLAT_RATIO,
    metric = 'deltaE76',
  } = {},
) {
  assertImageBuffer(imageBuffer);
  const distanceFn = metric === 'deltaE2000' ? deltaE2000 : deltaE76;

  const { data, info } = await sharp(imageBuffer)
    .rotate()
    .resize(32, 32, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const channels = info.channels;
  const pixelCount = info.width * info.height;
  if (pixelCount === 0 || channels < 3) {
    throw new Error(`Unexpected raw pixel format (${info.width}x${info.height}, ${channels} channels).`);
  }

  let harmonyMatchCount = 0;
  let colorPopMatchCount = 0;
  let nonAquaCount = 0;
  let nonAquaChromaSum = 0;
  let sumL = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;
  let sumLumaSq = 0;
  let maxColorCount = 0;

  // Quantize matching pixels into 4-bit/channel buckets per mode to find the dominant Aqua tone.
  /** @type {Map<number, { count: number, r: number, g: number, b: number }>} */
  const harmonyBuckets = new Map();
  /** @type {Map<number, { count: number, r: number, g: number, b: number }>} */
  const colorPopBuckets = new Map();
  // Exact 24-bit RGB histogram to reject blank/solid cards.
  /** @type {Map<number, number>} */
  const exactColors = new Map();

  for (let i = 0; i < pixelCount; i += 1) {
    const offset = i * channels;
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];

    sumR += r;
    sumG += g;
    sumB += b;

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sumLuma += luma;
    sumLumaSq += luma * luma;

    const rgbKey = (r << 16) | (g << 8) | b;
    const colorCount = (exactColors.get(rgbKey) || 0) + 1;
    exactColors.set(rgbKey, colorCount);
    if (colorCount > maxColorCount) {
      maxColorCount = colorCount;
    }

    const lab = rgbToLab(r, g, b);
    sumL += lab.L;
    const chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);

    const dist = Math.min(
      distanceFn(lab, AQUA_TARGET_LABS[0]),
      distanceFn(lab, AQUA_TARGET_LABS[1]),
    );

    if (dist < harmonyThreshold && chroma >= harmonyMinChroma) {
      harmonyMatchCount += 1;
      addPixelToBucket(harmonyBuckets, r, g, b);
    }

    if (dist < colorPopThreshold && chroma >= colorPopMinChroma) {
      colorPopMatchCount += 1;
      addPixelToBucket(colorPopBuckets, r, g, b);
    } else {
      nonAquaChromaSum += chroma;
      nonAquaCount += 1;
    }
  }

  const harmonyMatchScore = harmonyMatchCount / pixelCount;
  const colorPopMatchScore = colorPopMatchCount / pixelCount;
  const avgLightness = sumL / pixelCount;
  const meanLuma = sumLuma / pixelCount;
  const variance = Math.max(0, sumLumaSq / pixelCount - meanLuma * meanLuma);
  const lumaStdDev = Math.sqrt(variance);
  const maxFlatRatioSeen = maxColorCount / pixelCount;
  const avgNonAquaChroma = nonAquaCount > 0 ? nonAquaChromaSum / nonAquaCount : 0;

  let mode = null;
  let rejectReason = null;
  if (lumaStdDev < minLumaStdDev || maxFlatRatioSeen > maxFlatRatio) {
    rejectReason = 'solid-blank';
  } else if (harmonyMatchScore >= harmonyMinMatchScore) {
    mode = 'harmony';
  } else if (
    colorPopMatchScore >= colorPopMinMatchScore &&
    colorPopMatchScore < harmonyMinMatchScore &&
    avgNonAquaChroma <= maxNonAquaChroma
  ) {
    mode = 'color-pop';
  } else if (
    colorPopMatchScore >= colorPopMinMatchScore &&
    avgNonAquaChroma > maxNonAquaChroma
  ) {
    rejectReason = 'high-non-aqua-chroma';
  } else {
    rejectReason = 'low-aqua-match';
  }

  let matchScore = harmonyMatchScore;
  let dominantHex;
  if (mode === 'harmony') {
    matchScore = harmonyMatchScore;
    dominantHex = pickDominantBucketHex(harmonyBuckets);
  } else if (mode === 'color-pop') {
    matchScore = colorPopMatchScore;
    dominantHex = pickDominantBucketHex(colorPopBuckets);
  } else {
    dominantHex = rgbToHex(sumR / pixelCount, sumG / pixelCount, sumB / pixelCount);
  }

  return {
    accepted: mode !== null,
    mode,
    matchScore,
    dominantHex,
    avgLightness,
    lumaStdDev,
    maxFlatRatio: maxFlatRatioSeen,
    avgNonAquaChroma,
    rejectReason,
  };
}

/**
 * Compute a 64-bit horizontal difference hash (dHash) from a 9x8 grayscale downsample.
 * @param {Buffer | Uint8Array} imageBuffer
 * @returns {Promise<string>} 16-character lowercase hexadecimal hash
 */
export async function computeDHash(imageBuffer) {
  assertImageBuffer(imageBuffer);

  const { data, info } = await sharp(imageBuffer)
    .rotate()
    .removeAlpha()
    .resize(9, 8, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const channels = info.channels;
  if (info.width !== 9 || info.height !== 8) {
    throw new Error(`Expected 9x8 dHash sample, got ${info.width}x${info.height}.`);
  }

  let bits = 0n;
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const left = data[(y * 9 + x) * channels];
      const right = data[(y * 9 + x + 1) * channels];
      bits = (bits << 1n) | (left > right ? 1n : 0n);
    }
  }

  return bits.toString(16).padStart(16, '0');
}

/**
 * Compute the Hamming distance (differing bit count) between two 16-char hex dHashes.
 * @param {string} hashA
 * @param {string} hashB
 * @returns {number}
 */
export function hammingDistance(hashA, hashB) {
  if (typeof hashA !== 'string' || typeof hashB !== 'string') {
    throw new TypeError('Expected hashA and hashB to be 16-character hex strings.');
  }
  if (!HEX_HASH_REGEX.test(hashA) || !HEX_HASH_REGEX.test(hashB)) {
    throw new RangeError('Invalid dHash format: expected 16-character hexadecimal string.');
  }

  let xor = BigInt(`0x${hashA}`) ^ BigInt(`0x${hashB}`);
  let distance = 0;
  while (xor > 0n) {
    xor &= xor - 1n;
    distance += 1;
  }
  return distance;
}

/**
 * Determine whether two 64-bit dHashes represent perceptual duplicates (`distance <= maxDistance`).
 * @param {string | null | undefined} hashA
 * @param {string | null | undefined} hashB
 * @param {number} [maxDistance=6]
 * @returns {boolean}
 */
export function isDuplicateHash(hashA, hashB, maxDistance = DEFAULT_MAX_HASH_DISTANCE) {
  if (!hashA || !hashB) {
    return false;
  }
  return hammingDistance(hashA, hashB) <= maxDistance;
}
