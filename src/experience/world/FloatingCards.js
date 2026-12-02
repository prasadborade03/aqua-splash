import * as THREE from 'three';
import FloatingCard from './cards/FloatingCard.js';
import { createProceduralCardTextures } from './cards/ProceduralCardTextures.js';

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

/**
 * Deterministic 32-bit integer hash returning [0, 1) for sector/slot placement.
 * @param {number} sx
 * @param {number} sz
 * @param {number} slot
 * @param {number} salt
 * @returns {number}
 */
function hashSector(sx, sz, slot, salt) {
  let h = (sx * 374761393 + sz * 668265263 + slot * 1442695041 + salt * 2246822519) | 0;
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
 * Manages a fixed 60-card pool of physical 3D floating image cards with infinite
 * spatial sector recycling, frustum culling, pointer hover, and proximity lift.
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

    // Track occupied sector slots and pre-computed radial sector scan order.
    /** @type {Set<number>} */
    this._occupiedKeys = new Set();
    this._sectorOffsets = this._buildSortedSectorOffsets(
      Math.ceil(ACTIVE_RADIUS / SECTOR_SIZE)
    );

    // Pre-allocated culling & raycasting helpers (zero per-frame allocations).
    this._frustum = new THREE.Frustum();
    this._projScreenMatrix = new THREE.Matrix4();
    this._raycaster = new THREE.Raycaster();
    this._pointerNDC = new THREE.Vector2(99, 99);
    this._pointerActive = false;
    this._visibleMeshes = [];
    this._rayHits = [];
    this._visibleCount = 0;
    this._cursorIsPointer = false;

    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    if (this.canvas) {
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);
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
   * @param {PointerEvent} event
   */
  _handlePointerMove(event) {
    if (!this.canvas) {
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    this._pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this._pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this._pointerActive = true;
  }

  _handlePointerLeave() {
    this._pointerActive = false;
    this._pointerNDC.set(99, 99);
    this._setCursorPointer(false);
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
   * @returns {{ x: number, z: number, yaw: number, texIdx: number }}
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
      // Half A: x in [2.5 .. 7.0], Half B: x in [11.0 .. 15.5]
      localX = slot === 0 ? 2.5 + u * 4.5 : 11.0 + u * 4.5;
      localZ = 2.5 + v * (SECTOR_SIZE - 5.0);
    } else {
      // Half A: z in [2.5 .. 7.0], Half B: z in [11.0 .. 15.5]
      localX = 2.5 + u * (SECTOR_SIZE - 5.0);
      localZ = slot === 0 ? 2.5 + v * 4.5 : 11.0 + v * 4.5;
    }

    return {
      x: sx * SECTOR_SIZE + localX,
      z: sz * SECTOR_SIZE + localZ,
      yaw: (w - 0.5) * Math.PI * 0.72,
      texIdx: Math.floor(t * TEXTURE_PALETTE_COUNT),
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

    for (let i = 0; i < this._sectorOffsets.length; i++) {
      const offset = this._sectorOffsets[i];
      const sx = centerSx + offset.dsx;
      const sz = centerSz + offset.dsz;

      for (let slot = 0; slot < SLOTS_PER_SECTOR; slot++) {
        const key = encodeSlotKey(sx, sz, slot);
        if (this._occupiedKeys.has(key)) {
          continue;
        }

        const { x, z, yaw, texIdx } = this._computeSlotPlacement(sx, sz, slot);
        const dx = x - boatX;
        const dz = z - boatZ;
        if (dx * dx + dz * dz > ACTIVE_RADIUS_SQ) {
          continue;
        }

        if (!this._isClearPosition(x, z)) {
          continue;
        }

        freeCard.activate(x, z, yaw, texIdx, key);
        this._occupiedKeys.add(key);

        freeCard = this._acquireFreeCard();
        if (!freeCard) {
          return;
        }
      }
    }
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
   * Updates card recycling, frustum culling, pointer raycast hover, and wave buoyancy.
   * @param {number} delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  update(delta, elapsed) {
    const boatPos = this.experience.world?.boat?.group?.position;
    const boatX = boatPos ? boatPos.x : 0;
    const boatZ = boatPos ? boatPos.z : 0;
    const ocean = this.experience.world?.ocean;
    const camera = this.experience.camera?.instance;

    // 1. Retire cards beyond RECYCLE_RADIUS so slots recycle into forward sectors.
    for (let i = 0; i < POOL_SIZE; i++) {
      const card = this._pool[i];
      if (!card.active || card.retiring) {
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

    // 3. Build camera frustum once per frame.
    if (camera) {
      this._projScreenMatrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse
      );
      this._frustum.setFromProjectionMatrix(this._projScreenMatrix);
    }

    // 4. Update all pool cards and collect frustum-visible frame meshes for raycasting.
    this._visibleMeshes.length = 0;
    for (let i = 0; i < POOL_SIZE; i++) {
      const card = this._pool[i];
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

    // 5. Raycast against visible cards for hover highlight and pointer cursor.
    let hoveredAny = false;
    if (this._pointerActive && camera && this._visibleMeshes.length > 0) {
      this._raycaster.setFromCamera(this._pointerNDC, camera);
      this._rayHits.length = 0;
      this._raycaster.intersectObjects(this._visibleMeshes, false, this._rayHits);

      if (this._rayHits.length > 0) {
        const hitCard = this._rayHits[0].object.userData?.card;
        if (hitCard && !hitCard.retiring) {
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
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    }
    this._setCursorPointer(false);

    for (let i = 0; i < POOL_SIZE; i++) {
      this._pool[i].deactivate();
    }
    this._pool.length = 0;
    this._occupiedKeys.clear();
    this._visibleMeshes.length = 0;
    this._rayHits.length = 0;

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
