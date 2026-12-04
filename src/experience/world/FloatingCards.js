import * as THREE from 'three';
import FloatingCard from './cards/FloatingCard.js';
import CardFlipAnimator from './cards/CardFlipAnimator.js';
import CardWakeParticles from './cards/CardWakeParticles.js';
import FloatingTitleLetters from './FloatingTitleLetters.js';
import { BOAT_TUNING } from './Boat.js';
import { formatCategoryLabel } from '../../services/ImageCatalogService.js';
import {
  createProceduralCardTextures,
  renderHighResCardDataUrl,
} from './cards/ProceduralCardTextures.js';

const POOL_SIZE = 60;
const SECTOR_SIZE = 18;
const SLOTS_PER_SECTOR = 2;
const ACTIVE_RADIUS = 56;
const RECYCLE_RADIUS = 62;
const ACTIVE_RADIUS_SQ = ACTIVE_RADIUS * ACTIVE_RADIUS;
const RECYCLE_RADIUS_SQ = RECYCLE_RADIUS * RECYCLE_RADIUS;
const SPAWN_CLEAR_RADIUS_SQ = 4.6 * 4.6;
const ISLAND_CLEAR_MARGIN = 2.6;
const TITLE_KEEP_OUT_MARGIN = 4.8;
const TEXTURE_PALETTE_COUNT = 14;
const CLICK_MAX_TRAVEL_PX = 6;
const SOLVER_ITERATIONS = 3;
const CARD_MIN_SEPARATION = 2.65;
const CARD_MIN_SEPARATION_SQ = CARD_MIN_SEPARATION * CARD_MIN_SEPARATION;

/**
 * User-tunable 3D image card size, thickness (depth), border, and aspect limits.
 */
export const CARD_CONFIG = {
  cardScale: 2.5,        // Overall image card size multiplier (1.0 = original 2.2m, 1.40 = ~3.1m)
  basePhotoArea: 2.8,     // Base photo area (m^2) before cardScale; keeps all ratios visually balanced
  cardDepth: 0.2,        // Tunable 3D card thickness / extrusion depth (meters)
  bevelThickness: 0.1,  // Rounded 3D edge bevel depth
  bevelSize: 0.5,       // Rounded 3D edge bevel inset
  borderPadding: 0.05,    // White rounded frame border around each photo
  cornerRadius: 0.25,     // Rounded corner radius of the 3D frame
  minAspect: 0.52,        // Clamp extreme tall portraits (width / height)
  maxAspect: 2.15,        // Clamp extreme wide panoramas (width / height)
  hoverLiftHeight: 0.44,  // Vertical lift when hovering over a card
  hoverScale: 1.07,       // Subtle scale boost when hovering over a card
};

/**
 * User-tunable 3D floating Controls Card dimensions, position, depth, and bold typography.
 */
export const CONTROLS_CARD_CONFIG = {
  x: -6.4,
  z: -3.00,
  yaw: 0,
  width: 4.85,            // Wide rectangular card hugging the controls text
  height: 1.66,
  depth: 0.08,            // Tunable 3D card thickness (meters)
  bevelThickness: 0.018,
  bevelSize: 0.018,
  cornerRadius: 0.18,
  facePadding: 0.14,      // Tight white border padding around text surface
  line1FontPx: 102,       // Bold font size for 'WASD / Arrows to sail'
  line2FontPx: 76,        // Bold font size for 'Shift / Space to boost · Click any card'
};

/**
 * User-tunable card buoyancy & collision weight when bumped by the boat.
 */
export const CARD_PHYSICS_CONFIG = {
  invMass: 0.42,          // Lower = heavier card against boat impacts (was 1.0)
  invInertia: 0.55,       // Lower = heavier spin resistance when clipped on a corner
  restitution: 1.06,      // Bounce factor on impact
  separationShare: 0.56,  // Fraction of overlap pushed onto card vs. boat
  staticPush: 0.20,       // Gentle nudge when pressing steadily against a card
  linearWaterDrag: 3.4,   // Water resistance slowing card drift
  angularWaterDrag: 4.2,  // Water resistance slowing card spin
};

/**
 * Deterministic 32-bit integer hash returning [0, 1) for sector/slot placement.
 * @param {number} sx
 * @param {number} sz
 * @param {number} slot
 * @param {number} salt
 * @returns {number}
 */
function hashSector(sx, sz, slot, salt) {
  let h =
    (sx * 374761393 +
      sz * 668265263 +
      slot * 1442695041 +
      salt * 2246822519) |
    0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/**
 * Creates a centered rounded-rectangle THREE.Shape.
 * @param {number} width
 * @param {number} height
 * @param {number} radius
 * @returns {THREE.Shape}
 */
function createRoundedRectShape(width, height, radius) {
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw, hh);

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  return shape;
}

/**
 * Encodes `(sx, sz, slot)` into a unique safe integer key without string allocation.
 * @param {number} sx
 * @param {number} sz
 * @param {number} slot
 * @returns {number}
 */
function encodeSlotKey(sx, sz, slot) {
  return ((sx + 32768) * 65536 + (sz + 32768)) * SLOTS_PER_SECTOR + slot;
}

/**
 * Draws a rounded rectangle path on a 2D canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function traceRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Generates a crisp high-DPI canvas texture for the physical 3D Controls Card.
 * @param {THREE.WebGLRenderer | null | undefined} renderer
 * @returns {THREE.Texture}
 */
function createControlsCardTexture(renderer) {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 255, 255, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const width = 1440;
  const height = 420;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Clean white card face hugging the controls text tightly
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle rounded inner hairline matching the design system corner rounding
  traceRoundedRect(ctx, 14, 14, width - 28, height - 28, 36);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Extra-bold high-contrast black text tightly centered for effortless legibility
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = `800 ${CONTROLS_CARD_CONFIG.line1FontPx}px "Inter Tight", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.fillText('WASD / Arrows to sail', width * 0.5, height * 0.34);

  ctx.font = `800 ${CONTROLS_CARD_CONFIG.line2FontPx}px "Inter Tight", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.fillText('Shift / Space to boost  ·  Click any card', width * 0.5, height * 0.70);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 1;
  if (maxAniso > 1) {
    texture.anisotropy = Math.min(8, maxAniso);
  }
  texture.needsUpdate = true;
  return texture;
}

/**
 * Manages a fixed 60-card pool of physical 3D floating image cards with infinite
 * spatial sector recycling, frustum culling, pointer hover, proximity lift,
 * dynamic aspect-matched frames, catalog metadata binding, and live 3D card preview.
 */
export default class FloatingCards {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;
    this.canvas = experience.canvas || null;

    this.group = new THREE.Group();
    this.group.name = 'FloatingCards';
    this.scene.add(this.group);

    // Build shared textures, materials, and aspect-ratio geometry cache once at startup.
    this._textureBundle = createProceduralCardTextures();
    /** @type {Map<number, object>} */
    this._aspectBundles = new Map();

    const defaultBundle = this._getAspectBundle(4 / 3);
    this._frameGeometry = defaultBundle.frameGeometry;
    this._photoGeometry = defaultBundle.photoGeometry;
    this._shadowGeometry = defaultBundle.shadowGeometry;

    this._frameMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.02,
    });

    this._shadowMaterial = new THREE.MeshBasicMaterial({
      map: this._textureBundle.shadowTexture,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    // Reusable 3D flip animator & live 3D card preview.
    this._flipAnimator = new CardFlipAnimator({
      scene: this.scene,
      frameGeometry: this._frameGeometry,
      photoGeometry: this._photoGeometry,
      frameMaterial: this._frameMaterial,
      defaultPhotoMaterial: this._textureBundle.materials[0],
    });
    this._inspecting = false;

    // Pre-allocate fixed 60-card object pool.
    /** @type {FloatingCard[]} */
    this._pool = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      const card = new FloatingCard(
        {
          frameGeometry: defaultBundle.frameGeometry,
          photoGeometry: defaultBundle.photoGeometry,
          shadowGeometry: defaultBundle.shadowGeometry,
          frameMaterial: this._frameMaterial,
          shadowMaterial: this._shadowMaterial,
          photoMaterials: this._textureBundle.materials,
          halfWidth: defaultBundle.halfWidth,
          halfDepth: defaultBundle.halfDepth,
          boundingRadius: defaultBundle.boundingRadius,
        },
        i
      );
      card.hoverLiftHeight = CARD_CONFIG.hoverLiftHeight;
      card.hoverScale = CARD_CONFIG.hoverScale;
      card.linearDrag = CARD_PHYSICS_CONFIG.linearWaterDrag;
      card.angularDrag = CARD_PHYSICS_CONFIG.angularWaterDrag;
      card.applyAspectBundle(defaultBundle);
      this._pool.push(card);
      this.group.add(card.group);
    }

    // Dedicated rectangular text-hugging 3D floating Controls Card near spawn & boat.
    const cw = CONTROLS_CARD_CONFIG.width;
    const ch = CONTROLS_CARD_CONFIG.height;
    const pad = CONTROLS_CARD_CONFIG.facePadding;
    const cBevelT = CONTROLS_CARD_CONFIG.bevelThickness;
    const cBevelS = CONTROLS_CARD_CONFIG.bevelSize;
    const controlsShape = createRoundedRectShape(
      cw,
      ch,
      CONTROLS_CARD_CONFIG.cornerRadius
    );
    this._controlsFrameGeometry = new THREE.ExtrudeGeometry(controlsShape, {
      depth: CONTROLS_CARD_CONFIG.depth,
      bevelEnabled: true,
      bevelThickness: cBevelT,
      bevelSize: cBevelS,
      bevelSegments: 2,
    });
    this._controlsFrameGeometry.rotateX(-Math.PI / 2);
    this._controlsFrameGeometry.translate(0, cBevelT, 0);

    this._controlsFaceGeometry = new THREE.PlaneGeometry(cw - pad * 2, ch - pad * 2);
    this._controlsFaceGeometry.rotateX(-Math.PI / 2);

    this._controlsShadowGeometry = new THREE.PlaneGeometry(cw + 0.42, ch + 0.42);
    this._controlsShadowGeometry.rotateX(-Math.PI / 2);

    this._controlsTexture = createControlsCardTexture(
      this.experience.renderer?.instance
    );
    this._controlsMaterial = new THREE.MeshStandardMaterial({
      map: this._controlsTexture,
      roughness: 0.85,
      metalness: 0.0,
    });
    this._controlsCard = new FloatingCard(
      {
        frameGeometry: this._controlsFrameGeometry,
        photoGeometry: this._controlsFaceGeometry,
        shadowGeometry: this._controlsShadowGeometry,
        frameMaterial: this._frameMaterial,
        shadowMaterial: this._shadowMaterial,
        photoMaterials: this._textureBundle.materials,
        halfWidth: cw * 0.5 + cBevelS,
        halfDepth: ch * 0.5 + cBevelS,
        boundingRadius: Math.hypot(cw * 0.5 + cBevelS, ch * 0.5 + cBevelS) + 0.25,
      },
      -1
    );
    this._controlsCard.photoMesh.position.y =
      CONTROLS_CARD_CONFIG.depth + cBevelT * 2 + 0.004;
    this._controlsCard.hoverLiftHeight = CARD_CONFIG.hoverLiftHeight;
    this._controlsCard.hoverScale = CARD_CONFIG.hoverScale;
    this._controlsCard.linearDrag = CARD_PHYSICS_CONFIG.linearWaterDrag;
    this._controlsCard.angularDrag = CARD_PHYSICS_CONFIG.angularWaterDrag;
    this._controlsCard.isControlsCard = true;
    this._controlsCard.group.name = 'FloatingControlsCard';
    this._controlsCard.activate(
      CONTROLS_CARD_CONFIG.x,
      CONTROLS_CARD_CONFIG.z,
      CONTROLS_CARD_CONFIG.yaw,
      0,
      null,
      null,
      this._controlsMaterial
    );
    this._controlsCard.scale = 1.0;
    this._controlsCard.group.scale.setScalar(1.0);
    this.group.add(this._controlsCard.group);

    // Individual 3D extruded bold condensed floating letters for `AQUA SPLASH`.
    this._titleLetters = new FloatingTitleLetters(this.experience, {
      shadowMaterial: this._shadowMaterial,
      controlsHeight: CONTROLS_CARD_CONFIG.height,
    });
    this.group.add(this._titleLetters.group);

    // Unified list for physics, wave buoyancy, wake particles, and raycasting.
    /** @type {Array<FloatingCard | object>} */
    this._allCards = [
      ...this._pool,
      this._controlsCard,
      ...this._titleLetters.getLetters(),
    ];

    // Stylized anime foam & sparkle particles emitted around floating cards.
    this._cardWakeParticles = new CardWakeParticles(this.experience);

    // Track occupied sector slots and pre-computed radial sector scan order.
    /** @type {Set<number>} */
    this._occupiedKeys = new Set();
    this._sectorOffsets = this._buildSortedSectorOffsets(
      Math.ceil(ACTIVE_RADIUS / SECTOR_SIZE)
    );

    // Pre-allocated culling, raycasting, and click-tracking helpers (zero per-frame allocations).
    this._frustum = new THREE.Frustum();
    this._projScreenMatrix = new THREE.Matrix4();
    this._raycaster = new THREE.Raycaster();
    this._pointerNDC = new THREE.Vector2(99, 99);
    this._pointerActive = false;
    this._visibleMeshes = [];
    this._rayHits = [];
    this._visibleCount = 0;
    this._cursorIsPointer = false;

    this._activePointerId = null;
    this._pointerDownX = 0;
    this._pointerDownY = 0;

    // Pre-allocated collision result buffer (zero per-frame allocations).
    this._contactResult = {
      nx: 0,
      nz: 0,
      overlap: 0,
      contactX: 0,
      contactZ: 0,
    };

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onPointerCancel = this._handlePointerCancel.bind(this);
    this._onCatalogReady = this._backfillActiveCards.bind(this);
    this._onCatalogPurged = this._handleCatalogPurged.bind(this);

    this.experience.imageCatalog?.on?.('catalog:ready', this._onCatalogReady);
    this.experience.imageCatalog?.on?.('catalog:purged', this._onCatalogPurged);

    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerup', this._onPointerUp);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);
      this.canvas.addEventListener('pointercancel', this._onPointerCancel);
    }

    // Populate initial sectors immediately if island colliders are already available;
    // otherwise defer to the first update() once World finishes constructing Island.
    if (this.experience.world?.island) {
      this._populateSectors(BOAT_TUNING.initialX, BOAT_TUNING.initialZ);
    }

    if (this.experience.imageCatalog?.isCdnActive?.()) {
      this._backfillActiveCards();
    }
  }

  /**
   * Returns (and caches) shared frame, photo, and shadow geometries matching a quantized image aspect ratio.
   * Ensures every card matches its image's exact ratio with zero clipping or stretching.
   * @param {number} [rawAspect=4/3]
   * @returns {object}
   * @private
   */
  _getAspectBundle(rawAspect = 4 / 3) {
    const safeAspect = Number.isFinite(rawAspect) && rawAspect > 0 ? rawAspect : 4 / 3;
    const clamped = THREE.MathUtils.clamp(
      safeAspect,
      CARD_CONFIG.minAspect,
      CARD_CONFIG.maxAspect
    );
    const quantized = Math.round(clamped * 50) / 50;

    const existing = this._aspectBundles.get(quantized);
    if (existing) {
      return existing;
    }

    const scale = CARD_CONFIG.cardScale;
    const photoWidth = Math.sqrt(CARD_CONFIG.basePhotoArea * quantized) * scale;
    const photoHeight = Math.sqrt(CARD_CONFIG.basePhotoArea / quantized) * scale;
    const pad = CARD_CONFIG.borderPadding;
    const frameWidth = photoWidth + pad * 2;
    const frameHeight = photoHeight + pad * 2;
    const bevelT = CARD_CONFIG.bevelThickness;
    const bevelS = CARD_CONFIG.bevelSize;
    const outerWidth = frameWidth + bevelS * 2;
    const outerHeight = frameHeight + bevelS * 2;

    const frameShape = createRoundedRectShape(
      frameWidth,
      frameHeight,
      CARD_CONFIG.cornerRadius
    );
    const frameGeometry = new THREE.ExtrudeGeometry(frameShape, {
      depth: CARD_CONFIG.cardDepth,
      bevelEnabled: true,
      bevelThickness: bevelT,
      bevelSize: bevelS,
      bevelSegments: 2,
    });
    frameGeometry.rotateX(-Math.PI / 2);
    frameGeometry.translate(0, bevelT, 0);

    const photoGeometry = new THREE.PlaneGeometry(photoWidth, photoHeight);
    photoGeometry.rotateX(-Math.PI / 2);

    const shadowGeometry = new THREE.PlaneGeometry(
      outerWidth + 0.4,
      outerHeight + 0.4
    );
    shadowGeometry.rotateX(-Math.PI / 2);

    const photoTopY = CARD_CONFIG.cardDepth + bevelT * 2 + 0.004;
    const halfWidth = outerWidth * 0.5;
    const halfDepth = outerHeight * 0.5;
    const boundingRadius = Math.hypot(halfWidth, halfDepth) + 0.22;

    const bundle = {
      aspect: quantized,
      frameGeometry,
      photoGeometry,
      shadowGeometry,
      photoTopY,
      outerWidth,
      outerHeight,
      halfWidth,
      halfDepth,
      boundingRadius,
    };

    this._aspectBundles.set(quantized, bundle);
    return bundle;
  }

  /**
   * Applies a material and resizes the card's 3D frame/photo geometry to match the image's aspect ratio.
   * @param {FloatingCard} card
   * @param {THREE.Material} material
   * @private
   */
  _applyMaterialWithAspect(card, material) {
    if (!card || !material) {
      return;
    }
    card.setMaterial(material);
    const aspect = material.userData?.aspect;
    if (Number.isFinite(aspect) && aspect > 0 && !card.isControlsCard) {
      card.applyAspectBundle(this._getAspectBundle(aspect));
    }
    this._flipAnimator?.syncSourceMaterial?.(card);
  }

  /**
   * Replace any active floating cards whose catalog entry was purged by the Admin modal.
   * @param {{ deletedIds?: string[] }} [payload]
   * @private
   */
  _handleCatalogPurged({ deletedIds = [] } = {}) {
    const idSet = new Set(
      (Array.isArray(deletedIds) ? deletedIds : []).map((id) => String(id))
    );
    if (idSet.size === 0) {
      return;
    }

    let clearedAny = false;
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const card = this._pool[i];
      if (!card.active || card.retiring || card.isControlsCard) {
        continue;
      }
      if (card.catalogEntry && idSet.has(String(card.catalogEntry.id))) {
        card.catalogEntry = null;
        clearedAny = true;
      }
    }

    if (clearedAny) {
      this._backfillActiveCards();
    }
  }

  /**
   * Reassigns active fallback/procedural cards in the pool to real CDN entries
   * as soon as the remote sharded catalog finishes loading.
   * @private
   */
  _backfillActiveCards() {
    const catalog = this.experience.imageCatalog;
    if (!catalog) {
      return;
    }

    for (let i = 0; i < POOL_SIZE; i += 1) {
      const card = this._pool[i];
      if (!card.active || card.retiring || card.isControlsCard) {
        continue;
      }
      if (card.catalogEntry?.thumbUrl) {
        continue;
      }

      const nextEntry = catalog.getEntry(card.sectorKey ?? i);
      if (!nextEntry || !nextEntry.thumbUrl) {
        continue;
      }

      card.catalogEntry = nextEntry;
      const targetCard = card;
      const targetEntry = nextEntry;
      const materialOverride = catalog.getMaterialForEntry(
        nextEntry,
        this._textureBundle.materials,
        (loadedMaterial) => {
          if (targetCard.active && targetCard.catalogEntry === targetEntry) {
            this._applyMaterialWithAspect(targetCard, loadedMaterial);
          }
        }
      );

      if (materialOverride && materialOverride !== card.photoMesh.material) {
        this._applyMaterialWithAspect(card, materialOverride);
      }
    }
  }

  /**
   * Builds a sorted array of `(dsx, dsz)` sector offsets from center outward.
   * @param {number} range
   * @returns {Array<{ dsx: number, dsz: number }>}
   */
  _buildSortedSectorOffsets(range) {
    const offsets = [];
    for (let dsx = -range; dsx <= range; dsx++) {
      for (let dsz = -range; dsz <= range; dsz++) {
        offsets.push({ dsx, dsz, distSq: dsx * dsx + dsz * dsz });
      }
    }
    offsets.sort((a, b) => a.distSq - b.distSq);
    return offsets.map(({ dsx, dsz }) => ({ dsx, dsz }));
  }

  /**
   * Updates NDC pointer coordinates from a PointerEvent.
   * @param {PointerEvent} event
   * @returns {boolean}
   */
  _updatePointerNDC(event) {
    if (!this.canvas) {
      return false;
    }
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }
    this._pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this._pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    return true;
  }

  /**
   * @param {PointerEvent} event
   */
  _handlePointerDown(event) {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    this._activePointerId = event.pointerId;
    this._pointerDownX = event.clientX;
    this._pointerDownY = event.clientY;
  }

  /**
   * @param {PointerEvent} event
   */
  _handlePointerMove(event) {
    if (this._updatePointerNDC(event)) {
      this._pointerActive = true;
    }
  }

  /**
   * Selects a floating card when a clean tap/click (< 6px drag) hits it.
   * @param {PointerEvent} event
   */
  _handlePointerUp(event) {
    if (this._activePointerId !== event.pointerId) {
      return;
    }
    this._activePointerId = null;

    const travel = Math.hypot(
      event.clientX - this._pointerDownX,
      event.clientY - this._pointerDownY
    );
    const maxTravel =
      event.pointerType === 'touch' ? 14 : CLICK_MAX_TRAVEL_PX;
    if (travel >= maxTravel) {
      return;
    }

    const interactionPaused =
      this.experience.isInteractionPaused?.() ??
      (this.experience.isInspecting ||
        this.experience.isGalleryOpen ||
        this.experience.isAboutOpen ||
        this.experience.isPreloading ||
        this.experience.isStarted === false);
    if (
      this._inspecting ||
      this._flipAnimator.isActive() ||
      interactionPaused
    ) {
      return;
    }

    const camera = this.experience.camera?.instance;
    if (!camera || !this._updatePointerNDC(event) || this._visibleMeshes.length === 0) {
      return;
    }

    this._raycaster.setFromCamera(this._pointerNDC, camera);
    this._rayHits.length = 0;
    this._raycaster.intersectObjects(this._visibleMeshes, false, this._rayHits);

    if (this._rayHits.length > 0) {
      const hitCard = this._rayHits[0].object.userData?.card;
      if (hitCard && !hitCard.retiring && !hitCard.inspectionHidden) {
        if (hitCard.isControlsCard || hitCard.isTitleLetter) {
          hitCard.triggerClickPulse?.();
          this._cardWakeParticles?.emitCardBurst(
            hitCard,
            0.95,
            this._rayHits[0].point.x,
            this._rayHits[0].point.z,
            this.experience.time?.elapsed ?? 0
          );
        } else {
          this.experience.openCard?.(hitCard);
        }
      }
    }
  }

  _handlePointerLeave() {
    this._pointerActive = false;
    this._activePointerId = null;
    this._pointerNDC.set(99, 99);
    this._setCursorPointer(false);
  }

  /**
   * @param {PointerEvent} event
   */
  _handlePointerCancel(event) {
    if (this._activePointerId === event.pointerId) {
      this._activePointerId = null;
    }
  }

  /**
   * Updates canvas pointer cursor only when state transitions.
   * @param {boolean} isPointer
   */
  _setCursorPointer(isPointer) {
    if (this._cursorIsPointer === isPointer || !this.canvas) {
      return;
    }
    this._cursorIsPointer = isPointer;
    this.canvas.style.cursor = isPointer ? 'pointer' : '';
  }

  /**
   * Clears active pointer hover highlights and resets the canvas pointer cursor.
   */
  clearHover() {
    for (let i = 0; i < this._allCards.length; i++) {
      this._allCards[i].hovered = false;
    }
    this._setCursorPointer(false);
  }

  /**
   * Checks whether a world XZ position clears the spawn radius and island colliders.
   * @param {number} wx
   * @param {number} wz
   * @returns {boolean}
   */
  _isClearPosition(wx, wz) {
    const spawnDx = wx - BOAT_TUNING.initialX;
    const spawnDz = wz - BOAT_TUNING.initialZ;
    if (spawnDx * spawnDx + spawnDz * spawnDz < SPAWN_CLEAR_RADIUS_SQ) {
      return false;
    }

    // Keep pooled photo cards clear of the persistent Controls Card and AQUA SPLASH letters.
    if (
      Math.abs(wx - CONTROLS_CARD_CONFIG.x) <
        CONTROLS_CARD_CONFIG.width * 0.5 + TITLE_KEEP_OUT_MARGIN &&
      Math.abs(wz - CONTROLS_CARD_CONFIG.z) <
        CONTROLS_CARD_CONFIG.height * 0.5 + TITLE_KEEP_OUT_MARGIN
    ) {
      return false;
    }

    if (
      this._titleLetters &&
      wx > this._titleLetters.spanMinX - TITLE_KEEP_OUT_MARGIN &&
      wx < this._titleLetters.spanMaxX + TITLE_KEEP_OUT_MARGIN &&
      wz > this._titleLetters.spanMinZ - TITLE_KEEP_OUT_MARGIN &&
      wz < this._titleLetters.spanMaxZ + TITLE_KEEP_OUT_MARGIN
    ) {
      return false;
    }

    const colliders = this.experience.world?.island?.getColliders?.();
    if (colliders) {
      for (let i = 0; i < colliders.length; i++) {
        const col = colliders[i];
        const minR = col.radius + ISLAND_CLEAR_MARGIN;
        const dx = wx - col.x;
        const dz = wz - col.z;
        if (dx * dx + dz * dz < minR * minR) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Computes deterministic Poisson-disk-style jittered slot coordinates inside a sector.
   * Two disjoint sub-halves prevent intra-sector overlap while border margins prevent
   * inter-sector overlap.
   * @param {number} sx
   * @param {number} sz
   * @param {number} slot
   * @returns {{ x: number, z: number, yaw: number, texIdx: number, slotSeed: number }}
   */
  _computeSlotPlacement(sx, sz, slot) {
    const u = hashSector(sx, sz, slot, 1);
    const v = hashSector(sx, sz, slot, 2);
    const w = hashSector(sx, sz, slot, 3);
    const t = hashSector(sx, sz, slot, 4);

    const splitHorizontal = ((sx ^ sz) & 1) === 0;
    let localX;
    let localZ;

    if (splitHorizontal) {
      localX = slot === 0 ? 2.5 + u * 4.5 : 11.0 + u * 4.5;
      localZ = 2.5 + v * (SECTOR_SIZE - 5.0);
    } else {
      localX = 2.5 + u * (SECTOR_SIZE - 5.0);
      localZ = slot === 0 ? 2.5 + v * 4.5 : 11.0 + v * 4.5;
    }

    const slotSeed = Math.floor(t * 1000003);

    return {
      x: sx * SECTOR_SIZE + localX,
      z: sz * SECTOR_SIZE + localZ,
      yaw: (w - 0.5) * Math.PI * 0.72,
      texIdx: Math.floor(t * TEXTURE_PALETTE_COUNT),
      slotSeed,
    };
  }

  /**
   * Finds the next inactive card slot in the fixed pool.
   * @returns {FloatingCard | null}
   */
  _acquireFreeCard() {
    for (let i = 0; i < POOL_SIZE; i++) {
      if (!this._pool[i].active) {
        return this._pool[i];
      }
    }
    return null;
  }

  /**
   * Populates unoccupied nearby sectors within ACTIVE_RADIUS using free pool cards.
   * @param {number} boatX
   * @param {number} boatZ
   */
  _populateSectors(boatX, boatZ) {
    const centerSx = Math.floor(boatX / SECTOR_SIZE);
    const centerSz = Math.floor(boatZ / SECTOR_SIZE);

    let freeCard = this._acquireFreeCard();
    if (!freeCard) {
      return;
    }

    const catalog = this.experience.imageCatalog;

    for (let i = 0; i < this._sectorOffsets.length; i++) {
      const offset = this._sectorOffsets[i];
      const sx = centerSx + offset.dsx;
      const sz = centerSz + offset.dsz;

      for (let slot = 0; slot < SLOTS_PER_SECTOR; slot++) {
        const key = encodeSlotKey(sx, sz, slot);
        if (this._occupiedKeys.has(key)) {
          continue;
        }

        const { x, z, yaw, texIdx, slotSeed } = this._computeSlotPlacement(
          sx,
          sz,
          slot
        );
        const dx = x - boatX;
        const dz = z - boatZ;
        if (dx * dx + dz * dz > ACTIVE_RADIUS_SQ) {
          continue;
        }

        if (!this._isClearPosition(x, z)) {
          continue;
        }

        let catalogEntry = null;
        let resolvedTexIdx = texIdx;
        let materialOverride = null;

        if (catalog) {
          catalogEntry = catalog.getEntry(slotSeed);
          if (catalogEntry) {
            resolvedTexIdx = catalogEntry.paletteIndex ?? texIdx;
            const targetCard = freeCard;
            const targetEntry = catalogEntry;
            materialOverride = catalog.getMaterialForEntry(
              catalogEntry,
              this._textureBundle.materials,
              (loadedMaterial) => {
                if (
                  targetCard.active &&
                  targetCard.catalogEntry === targetEntry
                ) {
                  this._applyMaterialWithAspect(targetCard, loadedMaterial);
                }
              }
            );
          }
        }

        const initialMat =
          materialOverride ??
          this._textureBundle.materials[
          ((resolvedTexIdx % this._textureBundle.materials.length) +
            this._textureBundle.materials.length) %
          this._textureBundle.materials.length
          ];
        freeCard.applyAspectBundle(
          this._getAspectBundle(initialMat?.userData?.aspect ?? 4 / 3)
        );
        freeCard.activate(
          x,
          z,
          yaw,
          resolvedTexIdx,
          key,
          catalogEntry,
          materialOverride
        );
        this._occupiedKeys.add(key);

        freeCard = this._acquireFreeCard();
        if (!freeCard) {
          return;
        }
      }
    }
  }

  /**
   * Builds the 2D modal display payload for a selected card.
   * @param {FloatingCard} card
   * @returns {{ title: string, photographer: string, license: string, hueHex: string, imageSrc: string, thumbSrc: string }}
   */
  getModalPayload(card) {
    const entry = card?.catalogEntry;
    const paletteIndex = entry?.paletteIndex ?? 0;
    const catalog = this.experience.imageCatalog;

    let thumbSrc = '';
    let imageSrc = '';

    if (catalog?.getModalImageSources) {
      const sources = catalog.getModalImageSources(entry, renderHighResCardDataUrl);
      thumbSrc = sources.thumbSrc;
      imageSrc = sources.fullSrc;
    } else if (catalog?.getModalImageSrc) {
      imageSrc = catalog.getModalImageSrc(entry, renderHighResCardDataUrl);
      thumbSrc = entry?.thumbUrl || imageSrc;
    } else {
      imageSrc = renderHighResCardDataUrl(paletteIndex);
      thumbSrc = imageSrc;
    }

    return {
      title: entry?.title ?? 'Aqua Splash Horizon',
      photographer: entry?.photographer ?? 'Aqua Splash Archive',
      license: entry?.license ?? 'Curated Aqua Archive',
      source: entry?.source ?? 'local',
      sourceUrl: entry?.sourceUrl ?? '',
      category: entry?.categoryLabel || formatCategoryLabel(entry?.category || ''),
      hueHex: entry?.hueHex ?? '#85CED1',
      imageSrc,
      thumbSrc,
      aspect: card?.aspect || 4 / 3,
      is3DPreview: true,
    };
  }

  /**
   * Begins the 3D flip animation from the ocean up to camera center so the 3D card
   * itself serves as the live preview, and upgrades its texture to `fullUrl` when available.
   * @param {FloatingCard} card
   * @param {(payload: object) => void} [onArrived]
   * @returns {object}
   */
  beginInspect(card, onArrived) {
    const catalog = this.experience.imageCatalog;
    if (card?.catalogEntry?.thumbUrl && catalog?.getCachedMaterial) {
      const cachedMat = catalog.getCachedMaterial(card.catalogEntry.thumbUrl);
      if (cachedMat) {
        this._applyMaterialWithAspect(card, cachedMat);
      }
    }

    const payload = this.getModalPayload(card);
    const camera = this.experience.camera?.instance;

    this._inspecting = true;
    this._setCursorPointer(false);

    if (!camera || !card) {
      this._inspecting = false;
      payload.is3DPreview = false;
      onArrived?.(payload);
      return payload;
    }

    // Upgrade the 3D preview card directly to high-res `fullUrl` once fetched.
    const fullUrl = card.catalogEntry?.fullUrl;
    if (fullUrl && fullUrl !== card.catalogEntry?.thumbUrl && catalog?.loadUrlMaterial) {
      const targetCard = card;
      const fullMat = catalog.loadUrlMaterial(fullUrl, (loadedFullMat) => {
        if (this._inspecting && this._flipAnimator._sourceCard === targetCard) {
          this._applyMaterialWithAspect(targetCard, loadedFullMat);
          this._flipAnimator.setPreviewMaterial(loadedFullMat);
        }
      });
      if (fullMat) {
        this._applyMaterialWithAspect(card, fullMat);
      }
    }

    this._flipAnimator.beginFlipToCamera(card, camera, () => {
      onArrived?.(payload);
    });
    return payload;
  }

  /**
   * Reverses the 3D flip animation back onto the ocean surface.
   * @param {() => void} [onReturned]
   */
  endInspect(onReturned) {
    this._flipAnimator.beginFlipToWater(() => {
      this._inspecting = false;
      onReturned?.();
    });
  }

  /**
   * Returns true while a card is being flipped or viewed in modal inspection.
   * @returns {boolean}
   */
  isInspecting() {
    return this._inspecting || this._flipAnimator.isActive();
  }

  /**
   * Returns the number of currently active cards in the pool.
   * @returns {number}
   */
  getActiveCount() {
    let count = 0;
    for (let i = 0; i < POOL_SIZE; i++) {
      if (this._pool[i].active) {
        count++;
      }
    }
    return count;
  }

  /**
   * Returns the fixed object pool capacity (60).
   * @returns {number}
   */
  getPoolSize() {
    return POOL_SIZE;
  }

  /**
   * Returns the count of active cards inside the camera frustum last frame.
   * @returns {number}
   */
  getVisibleCount() {
    return this._visibleCount;
  }

  /**
   * Tests a world-space circle against a floating card's oriented XZ rectangle.
   * Populates `out` with unit normal (card -> circle), overlap depth, and world contact point.
   * @param {number} cx
   * @param {number} cz
   * @param {number} radius
   * @param {FloatingCard} card
   * @param {{ nx: number, nz: number, overlap: number, contactX: number, contactZ: number }} out
   * @returns {boolean}
   */
  _testCircleVsCardOBB(cx, cz, radius, card, out) {
    const s = Math.max(card.scale, 0.5);
    const hw = card.halfWidth * s;
    const hd = card.halfDepth * s;

    const dx = cx - card.worldX;
    const dz = cz - card.worldZ;
    const cosY = card._cosYaw;
    const sinY = card._sinYaw;

    // World -> card local XZ
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;

    let qx = THREE.MathUtils.clamp(lx, -hw, hw);
    let qz = THREE.MathUtils.clamp(lz, -hd, hd);

    const ox = lx - qx;
    const oz = lz - qz;
    const distSq = ox * ox + oz * oz;

    if (distSq >= radius * radius) {
      return false;
    }

    let nlx;
    let nlz;
    let overlap;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      nlx = ox / dist;
      nlz = oz / dist;
      overlap = radius - dist;
    } else {
      // Circle center lies inside the rectangle: push out toward nearest edge.
      const penX = hw - Math.abs(lx);
      const penZ = hd - Math.abs(lz);
      if (penX < penZ) {
        nlx = lx >= 0 ? 1 : -1;
        nlz = 0;
        overlap = radius + penX;
        qx = nlx * hw;
      } else {
        nlx = 0;
        nlz = lz >= 0 ? 1 : -1;
        overlap = radius + penZ;
        qz = nlz * hd;
      }
    }

    // Card local -> world
    out.nx = nlx * cosY + nlz * sinY;
    out.nz = -nlx * sinY + nlz * cosY;
    out.overlap = overlap;
    out.contactX = card.worldX + qx * cosY + qz * sinY;
    out.contactZ = card.worldZ - qx * sinY + qz * cosY;
    return true;
  }

  /**
   * 2D SAT overlap test between two oriented XZ rectangles (e.g. letter vs. letter or card).
   * Populates `out` with unit normal (bodyA -> bodyB), overlap depth, and midpoint contact.
   * @param {object} bodyA
   * @param {object} bodyB
   * @param {{ nx: number, nz: number, overlap: number, contactX: number, contactZ: number }} out
   * @returns {boolean}
   */
  _testOBBVsOBB(bodyA, bodyB, out) {
    const sA = Math.max(bodyA.scale, 0.5);
    const hwA = bodyA.halfWidth * sA;
    const hdA = bodyA.halfDepth * sA;
    const cosA = bodyA._cosYaw;
    const sinA = bodyA._sinYaw;

    const sB = Math.max(bodyB.scale, 0.5);
    const hwB = bodyB.halfWidth * sB;
    const hdB = bodyB.halfDepth * sB;
    const cosB = bodyB._cosYaw;
    const sinB = bodyB._sinYaw;

    const dx = bodyB.worldX - bodyA.worldX;
    const dz = bodyB.worldZ - bodyA.worldZ;

    const absDotSame = Math.abs(cosA * cosB + sinA * sinB);
    const absDotCross = Math.abs(cosA * sinB - sinA * cosB);

    // Axis 1: bodyA local X (cosA, -sinA)
    let proj = dx * cosA - dz * sinA;
    let pen = hwA + (hwB * absDotSame + hdB * absDotCross) - Math.abs(proj);
    if (pen <= 0) {
      return false;
    }
    let minPen = pen;
    let sign = proj >= 0 ? 1 : -1;
    let bestNx = sign * cosA;
    let bestNz = -sign * sinA;

    // Axis 2: bodyA local Z (sinA, cosA)
    proj = dx * sinA + dz * cosA;
    pen = hdA + (hwB * absDotCross + hdB * absDotSame) - Math.abs(proj);
    if (pen <= 0) {
      return false;
    }
    if (pen < minPen) {
      minPen = pen;
      sign = proj >= 0 ? 1 : -1;
      bestNx = sign * sinA;
      bestNz = sign * cosA;
    }

    // Axis 3: bodyB local X (cosB, -sinB)
    proj = dx * cosB - dz * sinB;
    pen = (hwA * absDotSame + hdA * absDotCross) + hwB - Math.abs(proj);
    if (pen <= 0) {
      return false;
    }
    if (pen < minPen) {
      minPen = pen;
      sign = proj >= 0 ? 1 : -1;
      bestNx = sign * cosB;
      bestNz = -sign * sinB;
    }

    // Axis 4: bodyB local Z (sinB, cosB)
    proj = dx * sinB + dz * cosB;
    pen = (hwA * absDotCross + hdA * absDotSame) + hdB - Math.abs(proj);
    if (pen <= 0) {
      return false;
    }
    if (pen < minPen) {
      minPen = pen;
      sign = proj >= 0 ? 1 : -1;
      bestNx = sign * sinB;
      bestNz = sign * cosB;
    }

    out.nx = bestNx;
    out.nz = bestNz;
    out.overlap = minPen;
    out.contactX = (bodyA.worldX + bodyB.worldX) * 0.5;
    out.contactZ = (bodyA.worldZ + bodyB.worldZ) * 0.5;
    return true;
  }

  /**
   * Resolves dynamic card drift, boat-hull-to-card collisions (non-penetration +
   * push/spin impulse), card-to-card bumps, and card-to-island shoreline bounds.
   * @param {number} delta
   * @param {number} [elapsed=0]
   */
  _resolvePhysics(delta, elapsed = 0) {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    const boat = this.experience.world?.boat;
    const colliders = this.experience.world?.island?.getColliders?.();
    const cards = this._allCards;
    const cardCount = cards.length;

    // 1. Integrate card velocity, spin, and water drag.
    for (let i = 0; i < cardCount; i++) {
      cards[i].integratePhysics(dt);
    }

    const hullCircles = boat?.getHullCircles?.() || null;
    const contact = this._contactResult;

    for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
      // 2a. Boat hull (2 circles) vs. card oriented boxes.
      if (boat && hullCircles) {
        const boatX = boat.group.position.x;
        const boatZ = boat.group.position.z;
        const forwardX = -Math.sin(boat.yaw);
        const forwardZ = -Math.cos(boat.yaw);
        const boatVx = forwardX * boat.speed;
        const boatVz = forwardZ * boat.speed;

        for (let i = 0; i < cardCount; i++) {
          const card = cards[i];
          if (
            !card.active ||
            card.retiring ||
            card.inspectionHidden ||
            card.scale < 0.25
          ) {
            continue;
          }

          const bdx = boatX - card.worldX;
          const bdz = boatZ - card.worldZ;
          const broadR = card.boundingRadius + 1.8;
          if (bdx * bdx + bdz * bdz > broadR * broadR) {
            continue;
          }

          for (let c = 0; c < hullCircles.length; c++) {
            const circle = hullCircles[c];
            if (
              !this._testCircleVsCardOBB(
                circle.x,
                circle.z,
                circle.radius,
                card,
                contact
              )
            ) {
              continue;
            }

            // Check if card is pressed right up against an island collider.
            let pinnedToIsland = false;
            if (colliders) {
              for (let k = 0; k < colliders.length; k++) {
                const col = colliders[k];
                const idx = card.worldX - col.x;
                const idz = card.worldZ - col.z;
                const pinR = col.radius + 1.25;
                if (idx * idx + idz * idz <= pinR * pinR) {
                  pinnedToIsland = true;
                  break;
                }
              }
            }

            const bodySepShare =
              card.separationShare ?? CARD_PHYSICS_CONFIG.separationShare;
            const wCard = pinnedToIsland ? 0.0 : bodySepShare;
            const wBoat = 1.0 - wCard;

            // Immediate 100% overlap separation so the boat never enters a card or letter.
            if (wCard > 0) {
              card.worldX -= contact.nx * contact.overlap * wCard;
              card.worldZ -= contact.nz * contact.overlap * wCard;
            }

            let pushBoatX = contact.nx * contact.overlap * wBoat;
            let pushBoatZ = contact.nz * contact.overlap * wBoat;
            let boatImpVx = 0;
            let boatImpVz = 0;
            let boatYawImp = 0;

            if (iter === 0) {
              const bOffX = circle.x - boatX;
              const bOffZ = circle.z - boatZ;
              const boatContactVx = boatVx + boat.angularVelocity * bOffZ;
              const boatContactVz = boatVz - boat.angularVelocity * bOffX;

              const cRx = contact.contactX - card.worldX;
              const cRz = contact.contactZ - card.worldZ;
              const cardContactVx = card.vx + card.angularVelocity * cRz;
              const cardContactVz = card.vz - card.angularVelocity * cRx;

              const relVn =
                (boatContactVx - cardContactVx) * contact.nx +
                (boatContactVz - cardContactVz) * contact.nz;

              if (relVn < 0) {
                const invMBoat = pinnedToIsland ? 0.25 : 0.16;
                const invMCard = pinnedToIsland
                  ? 0.0
                  : card.invMass ?? CARD_PHYSICS_CONFIG.invMass;
                const invICard = pinnedToIsland
                  ? 0.0
                  : card.invInertia ?? CARD_PHYSICS_CONFIG.invInertia;
                const restitution =
                  card.restitution ?? CARD_PHYSICS_CONFIG.restitution;
                const rCrossN = cRz * contact.nx - cRx * contact.nz;
                const denom =
                  invMBoat + invMCard + rCrossN * rCrossN * invICard;
                const jMag =
                  (-restitution * relVn) / Math.max(denom, 0.0001);

                if (!pinnedToIsland) {
                  card.applyImpulse(
                    -jMag * invMCard * contact.nx,
                    -jMag * invMCard * contact.nz,
                    contact.contactX,
                    contact.contactZ
                  );
                }

                if (relVn < -0.35 && card._bumpBurstCooldown <= 0) {
                  card._bumpBurstCooldown = 0.22;
                  this._cardWakeParticles?.emitCardBurst(
                    card,
                    THREE.MathUtils.clamp(-relVn / 5.5, 0.45, 1.3),
                    contact.contactX,
                    contact.contactZ,
                    elapsed
                  );
                }

                boatImpVx = jMag * invMBoat * contact.nx;
                boatImpVz = jMag * invMBoat * contact.nz;
                boatYawImp =
                  (bOffZ * boatImpVx - bOffX * boatImpVz) * 0.22;
              } else if (!pinnedToIsland) {
                // Gentle push nudge even on slow static contact.
                const staticPush =
                  card.staticPush ?? CARD_PHYSICS_CONFIG.staticPush;
                card.applyImpulse(
                  -contact.nx * staticPush,
                  -contact.nz * staticPush,
                  contact.contactX,
                  contact.contactZ
                );
              }
            }

            if (pushBoatX !== 0 || pushBoatZ !== 0 || boatImpVx !== 0 || boatImpVz !== 0) {
              boat.applyCardCollision(
                pushBoatX,
                pushBoatZ,
                boatImpVx,
                boatImpVz,
                boatYawImp
              );
              // Refresh hull circles after moving boat.
              boat.getHullCircles();
            }
          }
        }
      }

      // 2b. Card/Letter vs. Card/Letter collisions so pushed items bump and spin neighbors.
      for (let i = 0; i < cardCount; i++) {
        const cardA = cards[i];
        if (!cardA.active || cardA.retiring || cardA.inspectionHidden || cardA.scale < 0.25) {
          continue;
        }

        for (let j = i + 1; j < cardCount; j++) {
          const cardB = cards[j];
          if (!cardB.active || cardB.retiring || cardB.inspectionHidden || cardB.scale < 0.25) {
            continue;
          }

          const dx = cardB.worldX - cardA.worldX;
          const dz = cardB.worldZ - cardA.worldZ;
          const usesTightOBB = Boolean(
            cardA.isTitleLetter ||
            cardB.isTitleLetter ||
            cardA.isControlsCard ||
            cardB.isControlsCard
          );

          let nx;
          let nz;
          let overlap;
          let midX;
          let midZ;

          if (usesTightOBB) {
            const broadR = cardA.boundingRadius + cardB.boundingRadius;
            if (Math.abs(dx) > broadR || Math.abs(dz) > broadR) {
              continue;
            }
            if (dx * dx + dz * dz >= broadR * broadR) {
              continue;
            }
            if (!this._testOBBVsOBB(cardA, cardB, contact)) {
              continue;
            }
            nx = contact.nx;
            nz = contact.nz;
            overlap = contact.overlap * 0.5;
            midX = contact.contactX;
            midZ = contact.contactZ;
          } else {
            const minSep = Math.max(
              CARD_MIN_SEPARATION,
              cardA.boundingRadius + cardB.boundingRadius - 0.72
            );
            if (Math.abs(dx) > minSep || Math.abs(dz) > minSep) {
              continue;
            }

            const distSq = dx * dx + dz * dz;
            if (distSq >= minSep * minSep) {
              continue;
            }

            const dist = Math.sqrt(distSq);
            nx = dist > 1e-5 ? dx / dist : 1;
            nz = dist > 1e-5 ? dz / dist : 0;
            overlap = (minSep - dist) * 0.5;
            midX = (cardA.worldX + cardB.worldX) * 0.5;
            midZ = (cardA.worldZ + cardB.worldZ) * 0.5;
          }

          cardA.worldX -= nx * overlap;
          cardA.worldZ -= nz * overlap;
          cardB.worldX += nx * overlap;
          cardB.worldZ += nz * overlap;

          if (iter === 0) {
            const relVn = (cardB.vx - cardA.vx) * nx + (cardB.vz - cardA.vz) * nz;
            if (relVn < 0) {
              const jMag = -0.65 * relVn;
              cardA.applyImpulse(-jMag * nx, -jMag * nz, midX, midZ);
              cardB.applyImpulse(jMag * nx, jMag * nz, midX, midZ);

              if (relVn < -0.35) {
                const intensity = THREE.MathUtils.clamp(-relVn / 4.5, 0.35, 1.1);
                if (cardA._bumpBurstCooldown <= 0) {
                  cardA._bumpBurstCooldown = 0.24;
                  this._cardWakeParticles?.emitCardBurst(cardA, intensity, midX, midZ, elapsed);
                }
                if (cardB._bumpBurstCooldown <= 0) {
                  cardB._bumpBurstCooldown = 0.24;
                  this._cardWakeParticles?.emitCardBurst(cardB, intensity * 0.8, midX, midZ, elapsed);
                }
              }
            }
          }
        }
      }

      // 2c. Card vs. Island shoreline colliders.
      if (colliders && colliders.length > 0) {
        for (let i = 0; i < cardCount; i++) {
          const card = cards[i];
          if (!card.active || card.retiring || card.inspectionHidden || card.scale < 0.25) {
            continue;
          }

          for (let k = 0; k < colliders.length; k++) {
            const col = colliders[k];
            const dx = card.worldX - col.x;
            const dz = card.worldZ - col.z;
            const maxR = col.radius + 1.8;
            if (dx * dx + dz * dz > maxR * maxR) {
              continue;
            }

            if (
              !this._testCircleVsCardOBB(
                col.x,
                col.z,
                col.radius + 0.15,
                card,
                contact
              )
            ) {
              continue;
            }

            // contact.nx/nz points from card -> island; push card away from island.
            card.worldX -= contact.nx * contact.overlap;
            card.worldZ -= contact.nz * contact.overlap;

            if (iter === 0) {
              const vn = card.vx * contact.nx + card.vz * contact.nz;
              if (vn > 0) {
                const bounceJ = -1.35 * vn;
                card.applyImpulse(
                  bounceJ * contact.nx,
                  bounceJ * contact.nz,
                  contact.contactX,
                  contact.contactZ
                );
                if (vn > 0.5 && card._bumpBurstCooldown <= 0) {
                  card._bumpBurstCooldown = 0.24;
                  this._cardWakeParticles?.emitCardBurst(
                    card,
                    THREE.MathUtils.clamp(vn / 4.5, 0.35, 0.9),
                    contact.contactX,
                    contact.contactZ,
                    elapsed
                  );
                }
              }
            }
          }
        }
      }
    }

    // Ensure boat cannot be pushed into the island by a card.
    boat?.resolveIslandCollisions?.(dt);
  }

  /**
   * Updates card recycling, dynamic physics, frustum culling, flip animation, pointer hover, and wave buoyancy.
   * @param {number} delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  update(delta, elapsed) {
    const boatPos = this.experience.world?.boat?.group?.position;
    let boatX = boatPos ? boatPos.x : 0;
    let boatZ = boatPos ? boatPos.z : 0;
    const ocean = this.experience.world?.ocean;
    const camera = this.experience.camera?.instance;

    // 1. Retire pool cards beyond RECYCLE_RADIUS (never retire the persistent Controls Card or inspected card).
    for (let i = 0; i < POOL_SIZE; i++) {
      const card = this._pool[i];
      if (!card.active || card.retiring || card.inspectionHidden) {
        continue;
      }
      const dx = card.worldX - boatX;
      const dz = card.worldZ - boatZ;
      if (dx * dx + dz * dz > RECYCLE_RADIUS_SQ) {
        card.retire();
      }
    }

    // 2. Fill newly entered nearby sectors from available pool cards.
    this._populateSectors(boatX, boatZ);

    // 3. Step real-world boat-to-card, card-to-card, and card-to-island physics.
    this._resolvePhysics(delta, elapsed);
    if (boatPos) {
      boatX = boatPos.x;
      boatZ = boatPos.z;
    }

    // 4. Build camera frustum once per frame.
    if (camera) {
      this._projScreenMatrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse
      );
      this._frustum.setFromProjectionMatrix(this._projScreenMatrix);
    }

    // 5. Update all cards (pool + controls card) and collect frustum-visible frame meshes for raycasting.
    this._visibleMeshes.length = 0;
    const cards = this._allCards;
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const prevKey = card.sectorKey;
      card.hovered = false;

      const isVisible = card.update(
        delta,
        elapsed,
        ocean,
        camera ? this._frustum : null,
        boatX,
        boatZ
      );

      // Release occupied sector key once a retiring card finishes scaling out.
      if (!card.active && prevKey !== null) {
        this._occupiedKeys.delete(prevKey);
      }

      if (isVisible) {
        this._visibleMeshes.push(card.frameMesh);
      }
    }

    this._visibleCount = this._visibleMeshes.length;

    // 6. Advance any active 3D-to-2D flip transition.
    this._flipAnimator.update(delta, elapsed, camera, ocean);

    // 7. Emit & step minimal anime-style foam & sparkles from visible/nearby floating cards.
    this._cardWakeParticles?.update(delta, elapsed, cards, boatX, boatZ);

    // 8. Raycast against visible cards when not inspecting or browsing a modal overlay.
    const interactionPaused =
      this.experience.isInteractionPaused?.() ??
      (this.experience.isGalleryOpen ||
        this.experience.isAboutOpen ||
        this.experience.isPreloading ||
        this.experience.isInspecting ||
        this.experience.isStarted === false);
    let hoveredAny = false;
    if (
      !this._inspecting &&
      !this._flipAnimator.isActive() &&
      !interactionPaused &&
      this._pointerActive &&
      camera &&
      this._visibleMeshes.length > 0
    ) {
      this._raycaster.setFromCamera(this._pointerNDC, camera);
      this._rayHits.length = 0;
      this._raycaster.intersectObjects(this._visibleMeshes, false, this._rayHits);

      if (this._rayHits.length > 0) {
        const hitCard = this._rayHits[0].object.userData?.card;
        if (hitCard && !hitCard.retiring && !hitCard.inspectionHidden) {
          hitCard.hovered = true;
          hoveredAny = true;
        }
      }
    }

    this._setCursorPointer(hoveredAny);
  }

  /**
   * Removes event listeners and disposes all shared geometries, materials, and textures.
   */
  destroy() {
    this.experience.imageCatalog?.off?.('catalog:ready', this._onCatalogReady);
    this.experience.imageCatalog?.off?.('catalog:purged', this._onCatalogPurged);

    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
      this.canvas.removeEventListener('pointercancel', this._onPointerCancel);
    }
    this._setCursorPointer(false);

    this._flipAnimator.destroy();
    this._cardWakeParticles?.destroy();

    for (let i = 0; i < this._allCards.length; i++) {
      this._allCards[i].deactivate();
    }
    this._allCards.length = 0;
    this._pool.length = 0;
    this._occupiedKeys.clear();
    this._visibleMeshes.length = 0;
    this._rayHits.length = 0;

    this._controlsMaterial?.dispose();
    this._controlsTexture?.dispose();
    this._controlsFrameGeometry?.dispose();
    this._controlsFaceGeometry?.dispose();
    this._controlsShadowGeometry?.dispose();

    this._titleLetters?.destroy();

    for (const bundle of this._aspectBundles.values()) {
      bundle.frameGeometry.dispose();
      bundle.photoGeometry.dispose();
      bundle.shadowGeometry.dispose();
    }
    this._aspectBundles.clear();
    this._frameMaterial.dispose();
    this._shadowMaterial.dispose();
    this._textureBundle.dispose();

    this.group.clear();
    this.scene.remove(this.group);
  }
}
