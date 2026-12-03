import * as THREE from 'three';

const TEXTURE_WIDTH = 256;
const TEXTURE_HEIGHT = 192;
const TEXTURE_COUNT = 14;

/**
 * Curated Aqua Splash coastal miniature photography palettes.
 * Each entry defines sky, horizon, sea, sun/accent colors and motif type.
 */
const CARD_SCENES = [
  {
    motif: 'sailboat',
    skyTop: '#d9f4f5',
    skyBottom: '#f9efe3',
    seaTop: '#85ced1',
    seaBottom: '#4d9ba5',
    sun: '#fff6de',
    accent: '#f28b7d',
    sunX: 0.72,
    sunY: 0.34,
  },
  {
    motif: 'moonrise',
    skyTop: '#7ec4c8',
    skyBottom: '#ccebed',
    seaTop: '#6abcc1',
    seaBottom: '#3e848f',
    sun: '#fffaf0',
    accent: '#fdfaf3',
    sunX: 0.5,
    sunY: 0.36,
  },
  {
    motif: 'dunes',
    skyTop: '#e7f6f6',
    skyBottom: '#f6e7d8',
    seaTop: '#85ced1',
    seaBottom: '#65b5ba',
    sun: '#ffe8d6',
    accent: '#f0d7b4',
    sunX: 0.28,
    sunY: 0.32,
  },
  {
    motif: 'island',
    skyTop: '#cbeff0',
    skyBottom: '#f3f9f8',
    seaTop: '#85ced1',
    seaBottom: '#4f9ea8',
    sun: '#fff5d8',
    accent: '#8ec4a6',
    sunX: 0.76,
    sunY: 0.28,
  },
  {
    motif: 'ripples',
    skyTop: '#bde8ea',
    skyBottom: '#e7f7f7',
    seaTop: '#85ced1',
    seaBottom: '#58abb3',
    sun: '#ffffff',
    accent: '#d4f3f5',
    sunX: 0.5,
    sunY: 0.26,
  },
  {
    motif: 'lighthouse',
    skyTop: '#d2f0f1',
    skyBottom: '#fae8dc',
    seaTop: '#7cc6ca',
    seaBottom: '#48939d',
    sun: '#fff4dc',
    accent: '#f28b7d',
    sunX: 0.24,
    sunY: 0.34,
  },
  {
    motif: 'archipelago',
    skyTop: '#def4f5',
    skyBottom: '#f2faf9',
    seaTop: '#85ced1',
    seaBottom: '#5caeb6',
    sun: '#fff8e8',
    accent: '#9ad0b5',
    sunX: 0.64,
    sunY: 0.3,
  },
  {
    motif: 'coralHorizon',
    skyTop: '#cdeef0',
    skyBottom: '#f9dcd6',
    seaTop: '#85ced1',
    seaBottom: '#53a2ac',
    sun: '#fff3e4',
    accent: '#f29b8e',
    sunX: 0.48,
    sunY: 0.44,
  },
  {
    motif: 'twinSails',
    skyTop: '#c2eaec',
    skyBottom: '#edf8f8',
    seaTop: '#85ced1',
    seaBottom: '#4896a0',
    sun: '#fff9ec',
    accent: '#f28b7d',
    sunX: 0.8,
    sunY: 0.27,
  },
  {
    motif: 'pastelSun',
    skyTop: '#e4f6f6',
    skyBottom: '#fce9df',
    seaTop: '#8fd4d7',
    seaBottom: '#5daeb5',
    sun: '#f7b2a6',
    accent: '#fffaf2',
    sunX: 0.5,
    sunY: 0.42,
  },
  {
    motif: 'seaGlass',
    skyTop: '#b7e5e8',
    skyBottom: '#dff5f5',
    seaTop: '#85ced1',
    seaBottom: '#47919b',
    sun: '#effbfb',
    accent: '#a9e2e4',
    sunX: 0.35,
    sunY: 0.28,
  },
  {
    motif: 'sandbar',
    skyTop: '#d7f3f3',
    skyBottom: '#f7efe5',
    seaTop: '#85ced1',
    seaBottom: '#62b3b8',
    sun: '#fff6e1',
    accent: '#eed6b3',
    sunX: 0.68,
    sunY: 0.32,
  },
  {
    motif: 'beacon',
    skyTop: '#9ad4d7',
    skyBottom: '#d9f2f3',
    seaTop: '#75c2c6',
    seaBottom: '#3e848e',
    sun: '#fff9e6',
    accent: '#f28b7d',
    sunX: 0.3,
    sunY: 0.36,
  },
  {
    motif: 'paperHorizon',
    skyTop: '#eef9f9',
    skyBottom: '#d9f1f2',
    seaTop: '#85ced1',
    seaBottom: '#57a8b0',
    sun: '#ffffff',
    accent: '#c2eaec',
    sunX: 0.56,
    sunY: 0.35,
  },
];

/** @type {Map<string, string>} */
const highResDataUrlCache = new Map();

/**
 * Draws gentle stylized wave lines across the lower half of a card canvas.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {number} horizonY
 * @param {string} color
 */
function drawCalmWaves(ctx, w, h, horizonY, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.28;

  for (let row = 0; row < 4; row++) {
    const baseY = horizonY + 14 + row * ((h - horizonY - 22) / 4);
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = baseY + Math.sin(x * 0.045 + row * 1.4) * 2.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a tiny minimalist sailboat silhouette on the horizon.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @param {string} sailColor
 * @param {string} hullColor
 */
function drawMiniSailboat(ctx, x, y, scale, sailColor, hullColor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Hull
  ctx.fillStyle = hullColor;
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(16, 0);
  ctx.lineTo(11, 6);
  ctx.lineTo(-11, 6);
  ctx.closePath();
  ctx.fill();

  // Main sail
  ctx.fillStyle = sailColor;
  ctx.beginPath();
  ctx.moveTo(-1, -2);
  ctx.lineTo(-1, -28);
  ctx.lineTo(13, -3);
  ctx.closePath();
  ctx.fill();

  // Jib sail
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(-3, -2);
  ctx.lineTo(-3, -22);
  ctx.lineTo(-13, -3);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * Draws a procedural Aqua Splash scene onto a canvas, scaling cleanly
 * from the virtual 256x192 artwork coordinate space.
 * @param {HTMLCanvasElement} canvas
 * @param {object} sceneSpec
 * @param {number} index
 */
function renderSceneToCanvas(canvas, sceneSpec, index) {
  const ctx = canvas.getContext('2d');
  const w = TEXTURE_WIDTH;
  const h = TEXTURE_HEIGHT;
  const horizonY = Math.round(h * 0.56);

  ctx.save();
  ctx.scale(canvas.width / w, canvas.height / h);

  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0, sceneSpec.skyTop);
  skyGrad.addColorStop(1, sceneSpec.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizonY);

  // Soft sun or moon disc
  const sunX = w * sceneSpec.sunX;
  const sunY = h * sceneSpec.sunY;
  const sunRadius = 18 + (index % 3) * 4;
  const sunGlow = ctx.createRadialGradient(
    sunX,
    sunY,
    sunRadius * 0.2,
    sunX,
    sunY,
    sunRadius * 2.2
  );
  sunGlow.addColorStop(0, sceneSpec.sun);
  sunGlow.addColorStop(0.5, sceneSpec.sun + '88');
  sunGlow.addColorStop(1, sceneSpec.sun + '00');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunRadius * 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = sceneSpec.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
  ctx.fill();

  // Sea gradient
  const seaGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  seaGrad.addColorStop(0, sceneSpec.seaTop);
  seaGrad.addColorStop(1, sceneSpec.seaBottom);
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Soft sun reflection column on the water
  const reflGrad = ctx.createLinearGradient(sunX, horizonY, sunX, h);
  reflGrad.addColorStop(0, '#ffffff55');
  reflGrad.addColorStop(1, '#ffffff00');
  ctx.fillStyle = reflGrad;
  ctx.beginPath();
  ctx.moveTo(sunX - sunRadius * 0.85, horizonY);
  ctx.lineTo(sunX + sunRadius * 0.85, horizonY);
  ctx.lineTo(sunX + sunRadius * 1.9, h);
  ctx.lineTo(sunX - sunRadius * 1.9, h);
  ctx.closePath();
  ctx.fill();

  // Motif details
  switch (sceneSpec.motif) {
    case 'sailboat':
      drawMiniSailboat(ctx, w * 0.38, horizonY + 12, 1.0, '#fffdf9', sceneSpec.accent);
      break;
    case 'twinSails':
      drawMiniSailboat(ctx, w * 0.34, horizonY + 14, 0.9, '#fffdf9', sceneSpec.accent);
      drawMiniSailboat(ctx, w * 0.62, horizonY + 6, 0.62, '#fffaf2', '#528f96');
      break;
    case 'island':
    case 'archipelago':
      ctx.fillStyle = sceneSpec.accent;
      ctx.beginPath();
      ctx.ellipse(w * 0.34, horizonY + 4, 44, 15, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#f4e3c1';
      ctx.fillRect(w * 0.34 - 46, horizonY + 2, 92, 4);
      if (sceneSpec.motif === 'archipelago') {
        ctx.fillStyle = '#7bb998';
        ctx.beginPath();
        ctx.ellipse(w * 0.72, horizonY + 3, 28, 10, 0, Math.PI, 0);
        ctx.fill();
      }
      break;
    case 'dunes':
    case 'sandbar':
      ctx.fillStyle = sceneSpec.accent;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 28);
      ctx.quadraticCurveTo(w * 0.35, horizonY + 2, w * 0.72, horizonY + 24);
      ctx.lineTo(w, horizonY + 16);
      ctx.lineTo(w, horizonY + 34);
      ctx.lineTo(0, horizonY + 34);
      ctx.closePath();
      ctx.fill();
      break;
    case 'lighthouse':
    case 'beacon':
      ctx.fillStyle = '#e7d6ba';
      ctx.beginPath();
      ctx.ellipse(w * 0.72, horizonY + 4, 34, 10, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#fdfaf3';
      ctx.fillRect(w * 0.7 - 5, horizonY - 28, 10, 28);
      ctx.fillStyle = sceneSpec.accent;
      ctx.fillRect(w * 0.7 - 6, horizonY - 33, 12, 6);
      break;
    case 'ripples':
    case 'seaGlass':
      ctx.save();
      ctx.strokeStyle = sceneSpec.accent;
      ctx.lineWidth = 1.5;
      for (let r = 1; r <= 3; r++) {
        ctx.globalAlpha = 0.42 - r * 0.09;
        ctx.beginPath();
        ctx.ellipse(
          w * 0.5,
          horizonY + 28,
          24 * r,
          7 * r,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }
      ctx.restore();
      break;
    default:
      break;
  }

  drawCalmWaves(ctx, w, h, horizonY, '#ffffff');

  // Subtle matte paper-grain border vignette
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  ctx.restore();
}

/**
 * Renders one procedural Aqua Splash miniature artwork onto a 256x192 CanvasTexture.
 * @param {object} sceneSpec
 * @param {number} index
 * @returns {THREE.CanvasTexture}
 */
function createCanvasCardTexture(sceneSpec, index) {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;

  renderSceneToCanvas(canvas, sceneSpec, index);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Renders a crisp high-resolution data URL (768x576 by default) for the 2D modal
 * using an internal cache so local catalog cards require zero network fetches.
 *
 * @param {number} paletteIndex
 * @param {number} [width=768]
 * @param {number} [height=576]
 * @returns {string}
 */
export function renderHighResCardDataUrl(
  paletteIndex = 0,
  width = 768,
  height = 576
) {
  const safeIndex =
    ((Math.floor(paletteIndex) % CARD_SCENES.length) + CARD_SCENES.length) %
    CARD_SCENES.length;
  const cacheKey = `${safeIndex}:${width}x${height}`;

  const cached = highResDataUrlCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const sceneSpec = CARD_SCENES[safeIndex];
  if (typeof document === 'undefined') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="56%" fill="${sceneSpec.skyTop}"/><rect y="56%" width="100%" height="44%" fill="${sceneSpec.seaTop}"/></svg>`;
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    highResDataUrlCache.set(cacheKey, url);
    return url;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  renderSceneToCanvas(canvas, sceneSpec, safeIndex);

  const dataUrl = canvas.toDataURL('image/png');
  highResDataUrlCache.set(cacheKey, dataUrl);
  return dataUrl;
}

/**
 * Creates a soft radial drop-shadow texture for beneath floating cards.
 * @returns {THREE.CanvasTexture}
 */
function createShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.14,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  grad.addColorStop(0, 'rgba(24, 72, 82, 0.36)');
  grad.addColorStop(0.55, 'rgba(24, 72, 82, 0.16)');
  grad.addColorStop(1, 'rgba(24, 72, 82, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Fallback DataTexture for headless Node test environments without a DOM canvas.
 * @param {string} hex
 * @returns {THREE.DataTexture}
 */
function createHeadlessDataTexture(hex) {
  const c = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates the fixed palette of 14 procedural Aqua Splash photography textures
 * and shared MeshStandardMaterials once at startup.
 *
 * @returns {{
 *   textures: THREE.Texture[],
 *   materials: THREE.MeshStandardMaterial[],
 *   shadowTexture: THREE.Texture,
 *   dispose: () => void
 * }}
 */
export function createProceduralCardTextures() {
  const hasDomCanvas = typeof document !== 'undefined';

  const textures = CARD_SCENES.slice(0, TEXTURE_COUNT).map((spec, idx) =>
    hasDomCanvas
      ? createCanvasCardTexture(spec, idx)
      : createHeadlessDataTexture(spec.seaTop)
  );

  const materials = textures.map((texture) => {
    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.74,
      metalness: 0.02,
    });
    mat.userData.aspect = TEXTURE_WIDTH / TEXTURE_HEIGHT;
    return mat;
  });

  const shadowTexture = hasDomCanvas
    ? createShadowTexture()
    : createHeadlessDataTexture('#184852');

  return {
    textures,
    materials,
    shadowTexture,
    dispose() {
      for (const material of materials) {
        material.dispose();
      }
      for (const texture of textures) {
        texture.dispose();
      }
      shadowTexture.dispose();
    },
  };
}
