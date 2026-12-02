import * as THREE from 'three';

const PROXIMITY_RADIUS_SQ = 4.2 * 4.2;
const HOVER_LIFT_HEIGHT = 0.24;
const HIGHLIGHT_SCALE = 1.08;
const CARD_BOUNDING_RADIUS = 1.65;

/**
 * Physical 3D gallery card floating on the Aqua Splash ocean.
 * Shares geometry and materials across the entire card pool for zero
 * per-card geometry allocation.
 */
export default class FloatingCard {
  /**
   * @param {object} shared
   * @param {THREE.BufferGeometry} shared.frameGeometry
   * @param {THREE.BufferGeometry} shared.photoGeometry
   * @param {THREE.BufferGeometry} shared.shadowGeometry
   * @param {THREE.Material} shared.frameMaterial
   * @param {THREE.Material} shared.shadowMaterial
   * @param {THREE.Material[]} shared.photoMaterials
   * @param {number} [poolIndex]
   */
  constructor(
    {
      frameGeometry,
      photoGeometry,
      shadowGeometry,
      frameMaterial,
      shadowMaterial,
      photoMaterials,
    },
    poolIndex = 0
  ) {
    this._photoMaterials = photoMaterials;
    this._phaseOffset = poolIndex * 0.73;

    this.group = new THREE.Group();
    this.group.name = `FloatingCard_${poolIndex}`;
    this.group.visible = false;

    // Inner body lifts and tilts with waves while the drop shadow tracks the water plane.
    this.cardBody = new THREE.Group();
    this.group.add(this.cardBody);

    this.frameMesh = new THREE.Mesh(frameGeometry, frameMaterial);
    this.frameMesh.castShadow = true;
    this.frameMesh.receiveShadow = true;
    this.frameMesh.userData.card = this;
    this.cardBody.add(this.frameMesh);

    this.photoMesh = new THREE.Mesh(photoGeometry, photoMaterials[0]);
    this.photoMesh.position.set(0, 0.092, 0);
    this.photoMesh.receiveShadow = true;
    this.cardBody.add(this.photoMesh);

    this.shadowMesh = new THREE.Mesh(shadowGeometry, shadowMaterial);
    this.shadowMesh.position.set(-0.14, 0.012, -0.12);
    this.group.add(this.shadowMesh);

    // Public pool, catalog, and spatial state
    this.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(),
      CARD_BOUNDING_RADIUS
    );
    this.sectorKey = null;
    this.catalogEntry = null;
    this.inspectionHidden = false;
    this.active = false;
    this.retiring = false;
    this.scale = 0;
    this.hovered = false;
    this.proximate = false;
    this.worldX = 0;
    this.worldZ = 0;

    this._baseYaw = 0;
    this._cosYaw = 1;
    this._sinYaw = 0;
    this._lift = 0;
    this._tiltX = 0;
    this._tiltZ = 0;

    // Pre-allocated CPU wave sampling buffer (zero per-frame allocations).
    this._surfaceSample = {
      height: 0,
      normal: new THREE.Vector3(0, 1, 0),
    };
  }

  /**
   * Assigns an image material to the card's front photo face.
   * @param {THREE.Material} material
   */
  setMaterial(material) {
    if (material) {
      this.photoMesh.material = material;
    }
  }

  /**
   * Hides or restores the floating water card during 3D-to-2D modal inspection
   * without retiring its pool slot or sector assignment.
   * @param {boolean} hidden
   */
  setInspectionHidden(hidden) {
    this.inspectionHidden = Boolean(hidden);
    if (this.inspectionHidden) {
      this.group.visible = false;
      this.hovered = false;
    }
  }

  /**
   * Activates this pooled card at a world XZ slot with smooth scale-in.
   * @param {number} x
   * @param {number} z
   * @param {number} yaw
   * @param {number} textureIndex
   * @param {number | string} sectorKey
   * @param {object | null} [catalogEntry]
   * @param {THREE.Material | null} [materialOverride]
   */
  activate(
    x,
    z,
    yaw,
    textureIndex,
    sectorKey,
    catalogEntry = null,
    materialOverride = null
  ) {
    this.worldX = x;
    this.worldZ = z;
    this._baseYaw = yaw;
    this._cosYaw = Math.cos(yaw);
    this._sinYaw = Math.sin(yaw);
    this.sectorKey = sectorKey;
    this.catalogEntry = catalogEntry;
    this.inspectionHidden = false;

    this.active = true;
    this.retiring = false;
    this.hovered = false;
    this.proximate = false;
    this.scale = 0.001;
    this._lift = 0;
    this._tiltX = 0;
    this._tiltZ = 0;

    const matIndex =
      ((textureIndex % this._photoMaterials.length) +
        this._photoMaterials.length) %
      this._photoMaterials.length;
    this.setMaterial(materialOverride ?? this._photoMaterials[matIndex]);

    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
    this.group.scale.setScalar(this.scale);
    this.cardBody.position.y = 0;
    this.cardBody.rotation.set(0, 0, 0);
    this.shadowMesh.scale.setScalar(1);
    this.group.visible = true;

    this.boundingSphere.center.set(x, 0.1, z);
    this.boundingSphere.radius = CARD_BOUNDING_RADIUS;
  }

  /**
   * Begins smooth scale-out before releasing this slot back to the pool.
   */
  retire() {
    if (!this.active) {
      return;
    }
    this.retiring = true;
    this.hovered = false;
  }

  /**
   * Immediately hides the card and clears its active sector assignment.
   */
  deactivate() {
    this.active = false;
    this.retiring = false;
    this.hovered = false;
    this.proximate = false;
    this.inspectionHidden = false;
    this.catalogEntry = null;
    this.sectorKey = null;
    this.scale = 0;
    this._lift = 0;
    this.group.visible = false;
  }

  /**
   * Updates scale transitions, proximity lift, frustum culling, and wave-coupled bobbing/tilt.
   * @param {number} delta
   * @param {number} elapsed
   * @param {import('../Ocean.js').default | null | undefined} ocean
   * @param {THREE.Frustum | null} frustum
   * @param {number} boatX
   * @param {number} boatZ
   * @returns {boolean} True when active, not hidden for inspection, and inside the camera frustum.
   */
  update(delta, elapsed, ocean, frustum, boatX, boatZ) {
    if (!this.active) {
      return false;
    }

    const scaleLerp = 1 - Math.exp(-8.5 * delta);

    if (this.retiring) {
      this.scale += (0 - this.scale) * scaleLerp;
      if (this.scale <= 0.015) {
        this.deactivate();
        return false;
      }
    } else {
      const dx = this.worldX - boatX;
      const dz = this.worldZ - boatZ;
      this.proximate = dx * dx + dz * dz <= PROXIMITY_RADIUS_SQ;

      const highlighted = this.hovered || this.proximate;
      const targetScale = highlighted ? HIGHLIGHT_SCALE : 1.0;
      this.scale += (targetScale - this.scale) * scaleLerp;

      const targetLift = highlighted ? HOVER_LIFT_HEIGHT : 0;
      this._lift += (targetLift - this._lift) * (1 - Math.exp(-10 * delta));
    }

    this.boundingSphere.center.set(
      this.worldX,
      0.1 + this._lift,
      this.worldZ
    );
    this.boundingSphere.radius =
      CARD_BOUNDING_RADIUS * (this.scale > 0.5 ? this.scale : 0.5);

    if (this.inspectionHidden) {
      this.group.visible = false;
      return false;
    }

    const visible = frustum ? frustum.intersectsSphere(this.boundingSphere) : true;
    this.group.visible = visible;
    if (!visible) {
      return false;
    }

    let waveY = 0;
    let targetTiltX = 0;
    let targetTiltZ = 0;

    if (ocean) {
      ocean.sampleSurface(
        this.worldX,
        this.worldZ,
        elapsed,
        this._surfaceSample
      );
      waveY = this._surfaceSample.height;

      const n = this._surfaceSample.normal;
      const localNx = n.x * this._cosYaw - n.z * this._sinYaw;
      const localNz = n.x * this._sinYaw + n.z * this._cosYaw;

      targetTiltX = Math.atan2(localNz, n.y) * 0.9;
      targetTiltZ = -Math.atan2(localNx, n.y) * 0.9;
    }

    const sway = Math.sin(elapsed * 1.35 + this._phaseOffset) * 0.022;
    const tiltLerp = 1 - Math.exp(-9 * delta);
    this._tiltX += (targetTiltX + sway - this._tiltX) * tiltLerp;
    this._tiltZ += (targetTiltZ - sway * 0.7 - this._tiltZ) * tiltLerp;

    this.group.position.set(this.worldX, waveY + 0.015, this.worldZ);
    this.group.scale.setScalar(this.scale);

    this.cardBody.position.y = this._lift;
    this.cardBody.rotation.set(this._tiltX, 0, this._tiltZ);

    this.shadowMesh.scale.setScalar(1 - this._lift * 0.28);
    return true;
  }
}
