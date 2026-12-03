import * as THREE from 'three';

const PROXIMITY_RADIUS_SQ = 4.2 * 4.2;
const HOVER_LIFT_HEIGHT = 0.22;
const HOVER_SCALE = 1.08;
const CARD_BOUNDING_RADIUS = 1.65;
const CARD_HALF_WIDTH = 1.08;
const CARD_HALF_DEPTH = 0.83;
const LINEAR_WATER_DRAG = 2.6;
const ANGULAR_WATER_DRAG = 3.2;
const MAX_DRIFT_SPEED = 32;
const MAX_SPIN_SPEED = 6.5;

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
      halfWidth = CARD_HALF_WIDTH,
      halfDepth = CARD_HALF_DEPTH,
      boundingRadius = CARD_BOUNDING_RADIUS,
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
    this.shadowMesh.renderOrder = 2;
    this.group.add(this.shadowMesh);

    // Public pool, catalog, and spatial state
    this.halfWidth = halfWidth;
    this.halfDepth = halfDepth;
    this.boundingRadius = boundingRadius;
    this.outerWidth = halfWidth * 2;
    this.outerHeight = halfDepth * 2;
    this.aspect = halfWidth / Math.max(halfDepth, 0.001);
    this.hoverLiftHeight = HOVER_LIFT_HEIGHT;
    this.hoverScale = HOVER_SCALE;
    this.linearDrag = LINEAR_WATER_DRAG;
    this.angularDrag = ANGULAR_WATER_DRAG;
    this.isTitleCard = false;
    this.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(),
      boundingRadius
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
    this.vx = 0;
    this.vz = 0;
    this.angularVelocity = 0;
    this.isControlsCard = false;

    this._baseYaw = 0;
    this._cosYaw = 1;
    this._sinYaw = 0;
    this._lift = 0;
    this._heaveY = 0;
    this._heaveInitialized = false;
    this._heaveSpeed = 0;
    this._bobY = 0;
    this._bobVel = 0;
    this._tiltX = 0;
    this._tiltZ = 0;
    this._impactPitch = 0;
    this._impactRoll = 0;
    this._wakeAccum = (Math.abs(poolIndex) * 0.37) % 1;
    this._bumpBurstCooldown = 0;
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
   * Applies an aspect-matched geometry bundle so the 3D card matches its image's
   * natural aspect ratio without clipping or stretching.
   * @param {object} bundle
   */
  applyAspectBundle(bundle) {
    if (!bundle) {
      return;
    }
    if (bundle.frameGeometry && this.frameMesh.geometry !== bundle.frameGeometry) {
      this.frameMesh.geometry = bundle.frameGeometry;
    }
    if (bundle.photoGeometry && this.photoMesh.geometry !== bundle.photoGeometry) {
      this.photoMesh.geometry = bundle.photoGeometry;
    }
    if (bundle.shadowGeometry && this.shadowMesh.geometry !== bundle.shadowGeometry) {
      this.shadowMesh.geometry = bundle.shadowGeometry;
    }
    if (Number.isFinite(bundle.photoTopY)) {
      this.photoMesh.position.y = bundle.photoTopY;
    }
    if (Number.isFinite(bundle.halfWidth)) {
      this.halfWidth = bundle.halfWidth;
    }
    if (Number.isFinite(bundle.halfDepth)) {
      this.halfDepth = bundle.halfDepth;
    }
    if (Number.isFinite(bundle.boundingRadius)) {
      this.boundingRadius = bundle.boundingRadius;
    }
    if (Number.isFinite(bundle.outerWidth)) {
      this.outerWidth = bundle.outerWidth;
    }
    if (Number.isFinite(bundle.outerHeight)) {
      this.outerHeight = bundle.outerHeight;
    }
    if (Number.isFinite(bundle.aspect)) {
      this.aspect = bundle.aspect;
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
    this.vx = 0;
    this.vz = 0;
    this.angularVelocity = 0;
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
    this._heaveY = 0;
    this._heaveInitialized = false;
    this._heaveSpeed = 0;
    this._bobY = 0;
    this._bobVel = 0;
    this._tiltX = 0;
    this._tiltZ = 0;
    this._impactPitch = 0;
    this._impactRoll = 0;
    this._bumpBurstCooldown = 0;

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
    this.boundingSphere.radius = this.boundingRadius;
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
    this.vx = 0;
    this.vz = 0;
    this.angularVelocity = 0;
    this._lift = 0;
    this._heaveY = 0;
    this._heaveInitialized = false;
    this._heaveSpeed = 0;
    this._bobY = 0;
    this._bobVel = 0;
    this._impactPitch = 0;
    this._impactRoll = 0;
    this._bumpBurstCooldown = 0;
    this.group.visible = false;
  }

  /**
   * Synchronizes cached trig values after external position/yaw collision updates.
   */
  syncTransformCache() {
    this._cosYaw = Math.cos(this._baseYaw);
    this._sinYaw = Math.sin(this._baseYaw);
  }

  /**
   * Integrates linear water drift, yaw spin, and water drag for dynamic cards.
   * @param {number} delta
   */
  integratePhysics(delta) {
    if (!this.active || this.retiring || this.inspectionHidden) {
      return;
    }

    if (this._bumpBurstCooldown > 0) {
      this._bumpBurstCooldown = Math.max(0, this._bumpBurstCooldown - delta);
    }

    if (this.vx !== 0 || this.vz !== 0) {
      this.worldX += this.vx * delta;
      this.worldZ += this.vz * delta;

      const linearDrag = Math.exp(-this.linearDrag * delta);
      this.vx *= linearDrag;
      this.vz *= linearDrag;

      if (this.vx * this.vx + this.vz * this.vz < 1e-6) {
        this.vx = 0;
        this.vz = 0;
      }
    }

    if (this.angularVelocity !== 0) {
      this._baseYaw += this.angularVelocity * delta;
      this.syncTransformCache();

      const angularDrag = Math.exp(-this.angularDrag * delta);
      this.angularVelocity *= angularDrag;
      if (Math.abs(this.angularVelocity) < 1e-4) {
        this.angularVelocity = 0;
      }
    }

    const tiltDecay = Math.exp(-6.5 * delta);
    this._impactPitch *= tiltDecay;
    this._impactRoll *= tiltDecay;
  }

  /**
   * Applies a physical water-surface impulse and off-center torque at a world contact point.
   * @param {number} jx
   * @param {number} jz
   * @param {number} contactX
   * @param {number} contactZ
   */
  applyImpulse(jx, jz, contactX, contactZ) {
    this.vx = THREE.MathUtils.clamp(this.vx + jx, -MAX_DRIFT_SPEED, MAX_DRIFT_SPEED);
    this.vz = THREE.MathUtils.clamp(this.vz + jz, -MAX_DRIFT_SPEED, MAX_DRIFT_SPEED);

    const rx = contactX - this.worldX;
    const rz = contactZ - this.worldZ;
    const torqueY = rz * jx - rx * jz;
    this.angularVelocity = THREE.MathUtils.clamp(
      this.angularVelocity + torqueY * 1.45,
      -MAX_SPIN_SPEED,
      MAX_SPIN_SPEED
    );

    // Subtle physical rocking impulse on the water along the impact direction.
    const localJx = jx * this._cosYaw - jz * this._sinYaw;
    const localJz = jx * this._sinYaw + jz * this._cosYaw;
    this._impactPitch = THREE.MathUtils.clamp(
      this._impactPitch + localJz * 0.045,
      -0.28,
      0.28
    );
    this._impactRoll = THREE.MathUtils.clamp(
      this._impactRoll - localJx * 0.045,
      -0.28,
      0.28
    );

    const impMag = Math.hypot(jx, jz);
    if (impMag > 0.15) {
      this._bobVel = THREE.MathUtils.clamp(
        this._bobVel - Math.min(impMag * 0.14, 0.72),
        -1.1,
        1.1
      );
    }
  }

  /**
   * Triggers a playful water-bounce & rock impulse when non-modal cards (e.g. Controls Card) are clicked.
   */
  triggerClickPulse() {
    this._bobVel = -0.85;
    this._impactPitch = THREE.MathUtils.clamp(this._impactPitch + 0.14, -0.28, 0.28);
    this._impactRoll = THREE.MathUtils.clamp(this._impactRoll - 0.10, -0.28, 0.28);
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

    const dt = Math.min(Math.max(delta, 0), 0.05);
    const scaleLerp = 1 - Math.exp(-8.5 * dt);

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

      const targetScale = this.hovered ? this.hoverScale : 1.0;
      this.scale += (targetScale - this.scale) * scaleLerp;

      const targetLift = this.hovered ? this.hoverLiftHeight : 0;
      this._lift += (targetLift - this._lift) * (1 - Math.exp(-10 * dt));
    }

    this.boundingSphere.center.set(
      this.worldX,
      0.1 + this._lift + this._bobY,
      this.worldZ
    );
    this.boundingSphere.radius =
      this.boundingRadius * (this.scale > 0.5 ? this.scale : 0.5);

    if (this.inspectionHidden) {
      this.group.visible = false;
      this._heaveInitialized = false;
      return false;
    }

    const visible = frustum ? frustum.intersectsSphere(this.boundingSphere) : true;
    this.group.visible = visible;
    if (!visible) {
      this._heaveInitialized = false;
      return false;
    }

    // 4-point wave buoyancy sampling in world XZ (bow, stern, port, starboard edges).
    let targetHeave = 0;
    let wavePitch = 0;
    let waveRoll = 0;

    if (ocean) {
      const s = Math.max(this.scale, 0.5);
      const sampleW = this.halfWidth * 0.88 * s;
      const sampleD = this.halfDepth * 0.88 * s;

      const bowH = ocean.sampleHeight(
        this.worldX - sampleD * this._sinYaw,
        this.worldZ - sampleD * this._cosYaw,
        elapsed
      );
      const sternH = ocean.sampleHeight(
        this.worldX + sampleD * this._sinYaw,
        this.worldZ + sampleD * this._cosYaw,
        elapsed
      );
      const portH = ocean.sampleHeight(
        this.worldX - sampleW * this._cosYaw,
        this.worldZ + sampleW * this._sinYaw,
        elapsed
      );
      const starboardH = ocean.sampleHeight(
        this.worldX + sampleW * this._cosYaw,
        this.worldZ - sampleW * this._sinYaw,
        elapsed
      );

      targetHeave = (bowH + sternH + portH + starboardH) * 0.25;
      wavePitch = Math.atan2(bowH - sternH, sampleD * 2) * 1.15;
      waveRoll = -Math.atan2(portH - starboardH, sampleW * 2) * 1.15;
    } else {
      targetHeave = Math.sin(elapsed * 2.0 + this._phaseOffset) * 0.05;
    }

    const prevHeave = this._heaveY;
    if (!this._heaveInitialized) {
      this._heaveY = targetHeave;
      this._heaveInitialized = true;
      this._heaveSpeed = 0;
    } else {
      const heaveLerp = 1 - Math.exp(-9.5 * dt);
      this._heaveY += (targetHeave - this._heaveY) * heaveLerp;
      this._heaveSpeed = dt > 1e-4 ? Math.abs(this._heaveY - prevHeave) / dt : 0;
    }

    // Damped buoyant spring for bump/click vertical bounce response.
    if (this._bobY !== 0 || this._bobVel !== 0) {
      const bobAccel = -42.0 * this._bobY - 5.5 * this._bobVel;
      this._bobVel += bobAccel * dt;
      this._bobY = THREE.MathUtils.clamp(this._bobY + this._bobVel * dt, -0.14, 0.24);
      if (Math.abs(this._bobY) < 1e-4 && Math.abs(this._bobVel) < 1e-4) {
        this._bobY = 0;
        this._bobVel = 0;
      }
    }

    // Subtle planing pitch/roll while drifting across the water surface.
    const localVx = this.vx * this._cosYaw - this.vz * this._sinYaw;
    const localVz = this.vx * this._sinYaw + this.vz * this._cosYaw;
    const driftPitch = THREE.MathUtils.clamp(-localVz * 0.012, -0.09, 0.09);
    const driftRoll = THREE.MathUtils.clamp(localVx * 0.012, -0.09, 0.09);

    const sway = Math.sin(elapsed * 1.35 + this._phaseOffset) * 0.022;
    const tiltLerp = 1 - Math.exp(-9 * dt);
    const targetPitch = wavePitch + sway + this._impactPitch + driftPitch;
    const targetRoll = waveRoll - sway * 0.7 + this._impactRoll + driftRoll;

    this._tiltX += (targetPitch - this._tiltX) * tiltLerp;
    this._tiltZ += (targetRoll - this._tiltZ) * tiltLerp;

    this.group.position.set(this.worldX, this._heaveY + 0.015, this.worldZ);
    this.group.rotation.y = this._baseYaw;
    this.group.scale.setScalar(this.scale);

    this.cardBody.position.y = this._lift + this._bobY;
    this.cardBody.rotation.set(this._tiltX, 0, this._tiltZ);

    this.shadowMesh.scale.setScalar(
      THREE.MathUtils.clamp(1 - (this._lift + Math.max(0, this._bobY)) * 0.28, 0.72, 1.12)
    );
    return true;
  }
}
