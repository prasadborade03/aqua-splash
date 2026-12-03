import * as THREE from 'three';
import FloatingCard from './cards/FloatingCard.js';
import CardFlipAnimator from './cards/CardFlipAnimator.js';
import CardWakeParticles from './cards/CardWakeParticles.js';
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
const SPAWN_CLEAR_RADIUS_SQ = 4.0 * 4.0;
const ISLAND_CLEAR_MARGIN = 2.6;
const TEXTURE_PALETTE_COUNT = 14;
const CLICK_MAX_TRAVEL_PX = 6;
const SOLVER_ITERATIONS = 3;
const CARD_MIN_SEPARATION = 1.92;
const CARD_MIN_SEPARATION_SQ = CARD_MIN_SEPARATION * CARD_MIN_SEPARATION;
const CONTROLS_CARD_X = -2.35;
const CONTROLS_CARD_Z = -2.75;
const CONTROLS_CARD_YAW = 0.12;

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

  const width = 1024;
  const height = 760;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Clean white card face matching the white rounded frame
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle rounded inner border matching the design system corner rounding
  traceRoundedRect(ctx, 22, 22, width - 44, height - 44, 42);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Header label
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font =
    '800 32px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('CONTROLS', width * 0.5, 130);

  // Clean divider rule
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(220, 182);
  ctx.lineTo(width - 220, 182);
  ctx.stroke();

  // Crisp black control instructions
  ctx.fillStyle = '#000000';
  ctx.font =
    '700 60px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('WASD / Arrows to sail', width * 0.5, 300);
  ctx.fillText('Shift to boost', width * 0.5, 444);
  ctx.fillText('Click any card', width * 0.5, 588);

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
 * catalog metadata binding, and 3D-to-2D flip inspection.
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

    // Build shared textures, geometries, and materials once at startup.
    this._textureBundle = createProceduralCardTextures();

    const frameShape = createRoundedRectShape(2.2, 1.7, 0.14);
    this._frameGeometry = new THREE.ExtrudeGeometry(frameShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    this._frameGeometry.rotateX(-Math.PI / 2);
    this._frameGeometry.translate(0, 0.015, 0);

    this._photoGeometry = new THREE.PlaneGeometry(1.94, 1.44);
    this._photoGeometry.rotateX(-Math.PI / 2);

    this._shadowGeometry = new THREE.PlaneGeometry(2.55, 2.05);
    this._shadowGeometry.rotateX(-Math.PI / 2);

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

    // Reusable 3D-to-2D flip animator for card modal inspection.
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
          frameGeometry: this._frameGeometry,
          photoGeometry: this._photoGeometry,
          shadowGeometry: this._shadowGeometry,
          frameMaterial: this._frameMaterial,
          shadowMaterial: this._shadowMaterial,
          photoMaterials: this._textureBundle.materials,
        },
        i
      );
      this._pool.push(card);
      this.group.add(card.group);
    }

    // Dedicated reactive 3D floating Controls Card near spawn & boat.
    this._controlsTexture = createControlsCardTexture(
      this.experience.renderer?.instance
    );
    this._controlsMaterial = new THREE.MeshStandardMaterial({
      map: this._controlsTexture,
      roughness: 0.55,
      metalness: 0.02,
    });
    this._controlsCard = new FloatingCard(
      {
        frameGeometry: this._frameGeometry,
        photoGeometry: this._photoGeometry,
        shadowGeometry: this._shadowGeometry,
        frameMaterial: this._frameMaterial,
        shadowMaterial: this._shadowMaterial,
        photoMaterials: this._textureBundle.materials,
      },
      -1
    );
    this._controlsCard.isControlsCard = true;
    this._controlsCard.group.name = 'FloatingControlsCard';
    this._controlsCard.activate(
      CONTROLS_CARD_X,
      CONTROLS_CARD_Z,
      CONTROLS_CARD_YAW,
      0,
      null,
      null,
      this._controlsMaterial
    );
    this._controlsCard.scale = 1.0;
    this._controlsCard.group.scale.setScalar(1.0);
    this.group.add(this._controlsCard.group);

    // Unified card list for physics, wave buoyancy, wake particles, and raycasting.
    /** @type {FloatingCard[]} */
    this._allCards = [...this._pool, this._controlsCard];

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
      this._populateSectors(0, 0);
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
    if (travel >= CLICK_MAX_TRAVEL_PX) {
      return;
    }

    if (
      this._inspecting ||
      this._flipAnimator.isActive() ||
      this.experience.isInspecting ||
      this.experience.isStarted === false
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
        if (hitCard.isControlsCard) {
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
   * Checks whether a world XZ position clears the spawn radius and island colliders.
   * @param {number} wx
   * @param {number} wz
   * @returns {boolean}
   */
  _isClearPosition(wx, wz) {
    if (wx * wx + wz * wz < SPAWN_CLEAR_RADIUS_SQ) {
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
                  targetCard.setMaterial(loadedMaterial);
                }
              }
            );
          }
        }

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
   * @returns {{ title: string, photographer: string, license: string, hueHex: string, imageSrc: string }}
   */
  getModalPayload(card) {
    const entry = card?.catalogEntry;
    const paletteIndex = entry?.paletteIndex ?? 0;
    const catalog = this.experience.imageCatalog;

    const imageSrc = catalog?.getModalImageSrc
      ? catalog.getModalImageSrc(entry, renderHighResCardDataUrl)
      : renderHighResCardDataUrl(paletteIndex);

    return {
      title: entry?.title ?? 'Aqua Splash Horizon',
      photographer: entry?.photographer ?? 'Aqua Splash Archive',
      license: entry?.license ?? 'Curated Aqua Archive',
      hueHex: entry?.hueHex ?? '#85CED1',
      imageSrc,
    };
  }

  /**
   * Begins the 3D-to-2D inspection flip from the ocean up to camera center.
   * @param {FloatingCard} card
   * @param {(payload: object) => void} [onArrived]
   * @returns {object}
   */
  beginInspect(card, onArrived) {
    const payload = this.getModalPayload(card);
    const camera = this.experience.camera?.instance;

    this._inspecting = true;
    this._setCursorPointer(false);

    if (!camera || !card) {
      this._inspecting = false;
      onArrived?.(payload);
      return payload;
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
          if (bdx * bdx + bdz * bdz > 13.5) {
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

            const wCard = pinnedToIsland ? 0.0 : 0.78;
            const wBoat = 1.0 - wCard;

            // Immediate 100% overlap separation so the boat never enters a card.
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
                const invMCard = pinnedToIsland ? 0.0 : 1.0;
                const invICard = pinnedToIsland ? 0.0 : 1.45;
                const rCrossN = cRz * contact.nx - cRx * contact.nz;
                const denom =
                  invMBoat + invMCard + rCrossN * rCrossN * invICard;
                const jMag = (-1.28 * relVn) / Math.max(denom, 0.0001);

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
                card.applyImpulse(
                  -contact.nx * 0.45,
                  -contact.nz * 0.45,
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

      // 2b. Card vs. Card collisions so pushed cards bump and spin neighbors.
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
          if (Math.abs(dx) > CARD_MIN_SEPARATION || Math.abs(dz) > CARD_MIN_SEPARATION) {
            continue;
          }

          const distSq = dx * dx + dz * dz;
          if (distSq >= CARD_MIN_SEPARATION_SQ) {
            continue;
          }

          const dist = Math.sqrt(distSq);
          const nx = dist > 1e-5 ? dx / dist : 1;
          const nz = dist > 1e-5 ? dz / dist : 0;
          const overlap = (CARD_MIN_SEPARATION - dist) * 0.5;

          cardA.worldX -= nx * overlap;
          cardA.worldZ -= nz * overlap;
          cardB.worldX += nx * overlap;
          cardB.worldZ += nz * overlap;

          if (iter === 0) {
            const relVn = (cardB.vx - cardA.vx) * nx + (cardB.vz - cardA.vz) * nz;
            if (relVn < 0) {
              const jMag = -0.65 * relVn;
              const midX = (cardA.worldX + cardB.worldX) * 0.5;
              const midZ = (cardA.worldZ + cardB.worldZ) * 0.5;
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

    // 8. Raycast against visible cards when not inspecting.
    let hoveredAny = false;
    if (
      !this._inspecting &&
      !this._flipAnimator.isActive() &&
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

    this._frameGeometry.dispose();
    this._photoGeometry.dispose();
    this._shadowGeometry.dispose();
    this._frameMaterial.dispose();
    this._shadowMaterial.dispose();
    this._textureBundle.dispose();

    this.group.clear();
    this.scene.remove(this.group);
  }
}
