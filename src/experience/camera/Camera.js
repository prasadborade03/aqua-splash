import * as THREE from 'three';

const MAX_AZIMUTH_OFFSET = 0.55;
const MIN_ELEVATION_RAD = THREE.MathUtils.degToRad(35);
const MAX_ELEVATION_RAD = THREE.MathUtils.degToRad(58);
const DRAG_SENSITIVITY_X = 0.0045;
const DRAG_SENSITIVITY_Y = 0.0035;
const ORBIT_DAMP_SPEED = 10;
const ORBIT_RETURN_SPEED = 1.6;

/**
 * High-angle ~45-degree diorama camera that smoothly tracks the player's boat
 * with an optional, gently auto-returning mouse-drag orbit offset.
 */
export default class Camera {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.sizes = experience.sizes;
    this.scene = experience.scene;
    this.canvas = experience.canvas || null;

    this.followSpeed = 6;
    this.offset = new THREE.Vector3(0, 15, 15);
    this.targetOffsetY = 0.5;

    this.target = new THREE.Vector3(0, this.targetOffsetY, 0);
    this._desiredPosition = new THREE.Vector3();
    this._desiredTarget = new THREE.Vector3();
    this._orbitOffset = new THREE.Vector3().copy(this.offset);

    this._isDragging = false;
    this._activePointerId = null;
    this._lastPointerX = 0;
    this._lastPointerY = 0;
    this._targetAzimuth = 0;
    this._targetElevation = 0;
    this._currentAzimuth = 0;
    this._currentElevation = 0;

    this.instance = new THREE.PerspectiveCamera(
      40,
      this.sizes.width / Math.max(this.sizes.height, 1),
      0.1,
      250
    );
    this.instance.position.copy(this.offset);
    this.instance.lookAt(this.target);
    this.scene.add(this.instance);

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);

    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerup', this._onPointerUp);
      this.canvas.addEventListener('pointercancel', this._onPointerUp);
    }
  }

  /**
   * Begin tracking pointer drag for subtle diorama orbit.
   * @param {PointerEvent} event
   * @private
   */
  _handlePointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    this._isDragging = true;
    this._activePointerId = event.pointerId;
    this._lastPointerX = event.clientX;
    this._lastPointerY = event.clientY;

    if (this.canvas?.setPointerCapture) {
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failures on synthetic or unsupported events.
      }
    }
  }

  /**
   * Update target azimuth and elevation offsets during active pointer drag.
   * @param {PointerEvent} event
   * @private
   */
  _handlePointerMove(event) {
    if (!this._isDragging || event.pointerId !== this._activePointerId) {
      return;
    }

    const deltaX = event.clientX - this._lastPointerX;
    const deltaY = event.clientY - this._lastPointerY;
    this._lastPointerX = event.clientX;
    this._lastPointerY = event.clientY;

    this._targetAzimuth = THREE.MathUtils.clamp(
      this._targetAzimuth - deltaX * DRAG_SENSITIVITY_X,
      -MAX_AZIMUTH_OFFSET,
      MAX_AZIMUTH_OFFSET
    );

    const baseRadius = Math.max(this.offset.length(), 0.0001);
    const baseElevation = Math.asin(THREE.MathUtils.clamp(this.offset.y / baseRadius, -1, 1));
    const minOffset = MIN_ELEVATION_RAD - baseElevation;
    const maxOffset = MAX_ELEVATION_RAD - baseElevation;

    this._targetElevation = THREE.MathUtils.clamp(
      this._targetElevation + deltaY * DRAG_SENSITIVITY_Y,
      minOffset,
      maxOffset
    );
  }

  /**
   * End pointer drag so the orbit offset gently eases back to neutral.
   * @param {PointerEvent} event
   * @private
   */
  _handlePointerUp(event) {
    if (!this._isDragging || event.pointerId !== this._activePointerId) {
      return;
    }

    if (this.canvas?.releasePointerCapture) {
      try {
        if (this.canvas.hasPointerCapture?.(event.pointerId)) {
          this.canvas.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore capture release errors if pointer is already released.
      }
    }

    this._isDragging = false;
    this._activePointerId = null;
  }

  /**
   * Compute damped spherical orbit offset around the base diorama vector.
   * @param {number} delta
   * @private
   */
  _updateOrbitOffset(delta) {
    if (!this._isDragging) {
      const returnDecay = Math.exp(-ORBIT_RETURN_SPEED * delta);
      this._targetAzimuth *= returnDecay;
      this._targetElevation *= returnDecay;
    }

    const orbitDamp = 1 - Math.exp(-ORBIT_DAMP_SPEED * delta);
    this._currentAzimuth += (this._targetAzimuth - this._currentAzimuth) * orbitDamp;
    this._currentElevation += (this._targetElevation - this._currentElevation) * orbitDamp;

    const baseRadius = Math.max(this.offset.length(), 0.0001);
    const baseAzimuth = Math.atan2(this.offset.x, this.offset.z);
    const baseElevation = Math.asin(THREE.MathUtils.clamp(this.offset.y / baseRadius, -1, 1));

    const azimuth = baseAzimuth + this._currentAzimuth;
    const elevation = THREE.MathUtils.clamp(
      baseElevation + this._currentElevation,
      MIN_ELEVATION_RAD,
      MAX_ELEVATION_RAD
    );

    const horizontalRadius = baseRadius * Math.cos(elevation);
    this._orbitOffset.set(
      horizontalRadius * Math.sin(azimuth),
      baseRadius * Math.sin(elevation),
      horizontalRadius * Math.cos(azimuth)
    );
  }

  /**
   * Update camera aspect ratio and projection matrix on viewport resize.
   */
  resize() {
    this.instance.aspect = this.sizes.width / Math.max(this.sizes.height, 1);
    this.instance.updateProjectionMatrix();
  }

  /**
   * Smoothly follow the boat position using frame-rate-independent damping.
   * @param {number} delta - Elapsed frame time in seconds.
   */
  update(delta) {
    this._updateOrbitOffset(delta);

    const boatGroup = this.experience.world?.boat?.group;
    if (!boatGroup) {
      this.instance.lookAt(this.target);
      return;
    }

    const damping = 1 - Math.exp(-this.followSpeed * delta);
    const boatPos = boatGroup.position;

    this._desiredTarget.set(boatPos.x, boatPos.y + this.targetOffsetY, boatPos.z);
    this.target.lerp(this._desiredTarget, damping);

    this._desiredPosition.copy(boatPos).add(this._orbitOffset);
    this.instance.position.lerp(this._desiredPosition, damping);

    this.instance.lookAt(this.target);
  }

  /**
   * Clean up pointer event listeners and remove camera from the scene.
   */
  destroy() {
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointercancel', this._onPointerUp);
    }

    this._isDragging = false;
    this._activePointerId = null;
    this.scene.remove(this.instance);
  }
}
