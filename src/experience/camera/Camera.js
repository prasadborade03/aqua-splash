import * as THREE from 'three';
import { BOAT_TUNING } from '../world/Boat.js';

const CAMERA_FOV = 36;
const MOBILE_CAMERA_FOV = 45;
const MOBILE_OFFSET_Y = 18.5;
const MOBILE_OFFSET_Z = 19.5;
const PORTRAIT_MOBILE_MAX_WIDTH = 768;
const SPAWN_FRAME_BIAS_X = 5.6;
const SPAWN_FRAME_BIAS_Z = -3.8;
const SPAWN_BIAS_FADE_START = 2.0;
const SPAWN_BIAS_FADE_END = 8.0;
const MAX_AZIMUTH_OFFSET = 0.55;
const MIN_ELEVATION_RAD = THREE.MathUtils.degToRad(35);
const MAX_ELEVATION_RAD = THREE.MathUtils.degToRad(58);
const DRAG_SENSITIVITY_X = 0.0045;
const DRAG_SENSITIVITY_Y = 0.0035;
const ORBIT_DAMP_SPEED = 10;
const ORBIT_RETURN_SPEED = 1.6;
const MIN_FOCAL_SCREEN_Y = 0.2;
const MAX_FOCAL_SCREEN_Y = 0.8;

/**
 * 45mm f/2.8 diorama camera (36-deg FOV, ~44.1-deg high angle) with smooth damped
 * spring following, dynamic focal-plane projection, and subtle pointer-drag orbit.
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

    const isPortraitMobile = this._isPortraitMobile();
    this.offset = isPortraitMobile
      ? new THREE.Vector3(0, MOBILE_OFFSET_Y, MOBILE_OFFSET_Z)
      : new THREE.Vector3(0, 16, 16.5);
    this._spawnFrameBiasX = this._computeSpawnFrameBiasX();
    this.targetOffsetY = 0.5;

    const initialFocusX = BOAT_TUNING.initialX + this._spawnFrameBiasX;
    const initialFocusZ = BOAT_TUNING.initialZ + SPAWN_FRAME_BIAS_Z;
    this.target = new THREE.Vector3(initialFocusX, this.targetOffsetY, initialFocusZ);
    this._desiredPosition = new THREE.Vector3();
    this._desiredTarget = new THREE.Vector3();
    this._orbitOffset = new THREE.Vector3().copy(this.offset);
    this._positionVelocity = new THREE.Vector3();
    this._targetVelocity = new THREE.Vector3();
    this._projVec = new THREE.Vector3();

    this._focalScreenY = 0.5;
    this._focalDistance = this.offset.length();

    this._isDragging = false;
    this._activePointerId = null;
    this._lastPointerX = 0;
    this._lastPointerY = 0;
    this._targetAzimuth = 0;
    this._targetElevation = 0;
    this._currentAzimuth = 0;
    this._currentElevation = 0;

    this.instance = new THREE.PerspectiveCamera(
      isPortraitMobile ? MOBILE_CAMERA_FOV : CAMERA_FOV,
      this.sizes.width / Math.max(this.sizes.height, 1),
      0.1,
      250
    );
    this.instance.position.set(
      initialFocusX + this.offset.x,
      this.offset.y,
      initialFocusZ + this.offset.z
    );
    this.instance.lookAt(this.target);
    this.instance.updateMatrixWorld();
    this.scene.add(this.instance);

    this._updateFocalMetrics();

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
   * Whether the viewport is a narrow portrait phone (<= 768px and taller than wide).
   * @returns {boolean}
   */
  _isPortraitMobile() {
    return (
      this.sizes.width <= PORTRAIT_MOBILE_MAX_WIDTH &&
      this.sizes.width < this.sizes.height
    );
  }

  /**
   * Scale the spawn framing push so the boat stays inside the narrower mobile frame.
   * @returns {number}
   */
  _computeSpawnFrameBiasX() {
    if (!this._isPortraitMobile()) {
      return SPAWN_FRAME_BIAS_X;
    }
    const aspect = this.sizes.width / Math.max(this.sizes.height, 1);
    return (
      SPAWN_FRAME_BIAS_X * THREE.MathUtils.clamp(aspect * 1.25, 0.35, 1)
    );
  }

  /**
   * Return the projected vertical focal-plane coordinate in UV space [0.2, 0.8].
   * @returns {number}
   */
  getFocalScreenY() {
    return this._focalScreenY;
  }

  /**
   * Return the world-space distance between camera and focal target.
   * @returns {number}
   */
  getFocalDistance() {
    return this._focalDistance;
  }

  /**
   * Project the active focal target into screen UV Y and compute focal distance.
   * @private
   */
  _updateFocalMetrics() {
    this.instance.updateMatrixWorld();
    this._projVec.copy(this.target).project(this.instance);
    const uvY = (this._projVec.y + 1) * 0.5;
    this._focalScreenY = THREE.MathUtils.clamp(uvY, MIN_FOCAL_SCREEN_Y, MAX_FOCAL_SCREEN_Y);
    this._focalDistance = this.instance.position.distanceTo(this.target);
  }

  /**
   * Step a critically damped spring on a Vector3 in-place with zero allocations.
   * @param {THREE.Vector3} current
   * @param {THREE.Vector3} goal
   * @param {THREE.Vector3} velocity
   * @param {number} omega
   * @param {number} delta
   * @private
   */
  _stepSpring(current, goal, velocity, omega, delta) {
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const exp = Math.exp(-omega * dt);

    const cx = current.x - goal.x;
    const cy = current.y - goal.y;
    const cz = current.z - goal.z;

    const tx = (velocity.x + omega * cx) * dt;
    const ty = (velocity.y + omega * cy) * dt;
    const tz = (velocity.z + omega * cz) * dt;

    velocity.x = (velocity.x - omega * tx) * exp;
    velocity.y = (velocity.y - omega * ty) * exp;
    velocity.z = (velocity.z - omega * tz) * exp;

    current.x = goal.x + (cx + tx) * exp;
    current.y = goal.y + (cy + ty) * exp;
    current.z = goal.z + (cz + tz) * exp;
  }

  /**
   * Cancel any active pointer-drag orbit state cleanly when modals open.
   */
  cancelDrag() {
    if (this._isDragging && this.canvas?.releasePointerCapture && this._activePointerId !== null) {
      try {
        if (this.canvas.hasPointerCapture?.(this._activePointerId)) {
          this.canvas.releasePointerCapture(this._activePointerId);
        }
      } catch {
        // Ignore capture release errors
      }
    }
    this._isDragging = false;
    this._activePointerId = null;
  }

  /**
   * Begin tracking pointer drag for subtle diorama orbit.
   * @param {PointerEvent} event
   * @private
   */
  _handlePointerDown(event) {
    const isPaused =
      this.experience.isInteractionPaused?.() ??
      (this.experience.isGalleryOpen ||
        this.experience.isInspecting ||
        this.experience.isAboutOpen ||
        this.experience.isPreloading);
    if (isPaused) {
      return;
    }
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
    const isPortraitMobile = this._isPortraitMobile();
    this.instance.aspect = this.sizes.width / Math.max(this.sizes.height, 1);
    this.instance.fov = isPortraitMobile ? MOBILE_CAMERA_FOV : CAMERA_FOV;
    if (isPortraitMobile) {
      this.offset.set(0, MOBILE_OFFSET_Y, MOBILE_OFFSET_Z);
    } else {
      this.offset.set(0, 16, 16.5);
    }
    this._spawnFrameBiasX = this._computeSpawnFrameBiasX();
    this.instance.updateProjectionMatrix();
    this._updateFocalMetrics();
  }

  /**
   * Computes smoothstep spawn-framing bias weight [0, 1] around the boat's initial
   * spawn so the opening view frames Starter Island upper-right and the Boat/Title/Controls
   * cluster in the lower-left dark-water trench, easing smoothly to 0 as the boat sails away.
   * @param {THREE.Vector3} boatPos
   * @returns {number}
   * @private
   */
  _getSpawnFrameWeight(boatPos) {
    const distFromSpawn = Math.hypot(
      boatPos.x - BOAT_TUNING.initialX,
      boatPos.z - BOAT_TUNING.initialZ
    );
    const t = THREE.MathUtils.clamp(
      (distFromSpawn - SPAWN_BIAS_FADE_START) /
        (SPAWN_BIAS_FADE_END - SPAWN_BIAS_FADE_START),
      0,
      1
    );
    return 1 - t * t * (3 - 2 * t);
  }

  /**
   * Smoothly follow the boat position using critically damped spring interpolation
   * and update the projected boat focal plane coordinate.
   * @param {number} delta - Elapsed frame time in seconds.
   */
  update(delta) {
    this._updateOrbitOffset(delta);

    const boatGroup = this.experience.world?.boat?.group;
    if (!boatGroup) {
      this.instance.lookAt(this.target);
      this._updateFocalMetrics();
      return;
    }

    const boatPos = boatGroup.position;
    const omega = this.followSpeed * 1.4;
    const biasWeight = this._getSpawnFrameWeight(boatPos);
    const focusX = boatPos.x + this._spawnFrameBiasX * biasWeight;
    const focusZ = boatPos.z + SPAWN_FRAME_BIAS_Z * biasWeight;

    this._desiredTarget.set(focusX, boatPos.y + this.targetOffsetY, focusZ);
    this._stepSpring(this.target, this._desiredTarget, this._targetVelocity, omega, delta);

    this._desiredPosition.set(focusX, boatPos.y, focusZ).add(this._orbitOffset);
    this._stepSpring(
      this.instance.position,
      this._desiredPosition,
      this._positionVelocity,
      omega,
      delta
    );

    this.instance.lookAt(this.target);
    this._updateFocalMetrics();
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
