import * as THREE from 'three';

const FLIP_TO_CAMERA_DURATION = 0.48;
const FLIP_TO_WATER_DURATION = 0.42;
const CAMERA_HOLD_DISTANCE = 4.2;
const CAMERA_HOLD_SCALE = 1.45;

/**
 * Generates the cream/aqua-stamped card back texture once for the flip animator.
 * @returns {THREE.Texture}
 */
function createBackFaceTexture() {
  if (typeof document === 'undefined') {
    const c = new THREE.Color('#f6fbfb');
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

  const w = 256;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fbfdfd';
  ctx.fillRect(0, 0, w, h);

  // Subtle Aqua Splash double border
  ctx.strokeStyle = '#85ced1';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  ctx.strokeStyle = 'rgba(133, 206, 209, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Minimalist wave emblem & Pantone stamp
  ctx.fillStyle = '#85ced1';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.43, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.5 - 11, h * 0.44);
  ctx.quadraticCurveTo(w * 0.5 - 5, h * 0.39, w * 0.5, h * 0.44);
  ctx.quadraticCurveTo(w * 0.5 + 5, h * 0.49, w * 0.5 + 11, h * 0.44);
  ctx.stroke();

  ctx.fillStyle = '#4d9ba5';
  ctx.font = '600 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PANTONE 14-4812', w * 0.5, h * 0.65);

  ctx.fillStyle = '#7bb8bc';
  ctx.font = '500 9px sans-serif';
  ctx.fillText('AQUA SPLASH • 2027', w * 0.5, h * 0.75);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Animates a single reusable 3D inspection card between the ocean surface
 * and camera center with a smooth 180-degree physical flip.
 */
export default class CardFlipAnimator {
  /**
   * @param {object} options
   * @param {THREE.Scene} options.scene
   * @param {THREE.BufferGeometry} options.frameGeometry
   * @param {THREE.BufferGeometry} options.photoGeometry
   * @param {THREE.Material} options.frameMaterial
   * @param {THREE.Material} options.defaultPhotoMaterial
   */
  constructor({
    scene,
    frameGeometry,
    photoGeometry,
    frameMaterial,
    defaultPhotoMaterial,
  }) {
    this.scene = scene;

    this.group = new THREE.Group();
    this.group.name = 'CardFlipInspector';
    this.group.visible = false;

    this.frameMesh = new THREE.Mesh(frameGeometry, frameMaterial);
    this.frameMesh.castShadow = false;
    this.frameMesh.receiveShadow = false;
    this.group.add(this.frameMesh);

    this.frontPhotoMesh = new THREE.Mesh(photoGeometry, defaultPhotoMaterial);
    this.frontPhotoMesh.position.set(0, 0.092, 0);
    this.group.add(this.frontPhotoMesh);

    // Cream/aqua-stamped back face oriented along -Y so a 180deg Z-flip reveals it right-side up.
    this._backGeometry = new THREE.PlaneGeometry(1.94, 1.44);
    this._backGeometry.rotateX(Math.PI / 2);
    this._backGeometry.rotateY(Math.PI);

    this._backTexture = createBackFaceTexture();
    this._backMaterial = new THREE.MeshBasicMaterial({
      map: this._backTexture,
    });
    this.backFaceMesh = new THREE.Mesh(this._backGeometry, this._backMaterial);
    this.backFaceMesh.position.set(0, -0.005, 0);
    this.group.add(this.backFaceMesh);

    this.scene.add(this.group);

    this._mode = 'idle'; // 'idle' | 'toCamera' | 'toWater'
    this._elapsed = 0;
    this._duration = FLIP_TO_CAMERA_DURATION;
    this._sourceCard = null;
    this._onComplete = null;

    // Pre-allocated animation & camera-pose math helpers (zero per-frame allocations).
    this._startPos = new THREE.Vector3();
    this._endPos = new THREE.Vector3();
    this._startQuat = new THREE.Quaternion();
    this._endQuat = new THREE.Quaternion();
    this._cameraFacingQuat = new THREE.Quaternion();
    this._flipQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      Math.PI
    );
    this._startScale = 1;
    this._endScale = CAMERA_HOLD_SCALE;

    this._camForward = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._negCamForward = new THREE.Vector3();
    this._negCamUp = new THREE.Vector3();
    this._basisMatrix = new THREE.Matrix4();

    this._waterQuat = new THREE.Quaternion();
    this._waterEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._surfaceSample = {
      height: 0,
      normal: new THREE.Vector3(0, 1, 0),
    };
  }

  /**
   * Returns true while a flip-to-camera or flip-to-water transition is playing.
   * @returns {boolean}
   */
  isActive() {
    return this._mode !== 'idle';
  }

  /**
   * Computes the camera-center target position and 180-degree flipped quaternion.
   * @param {THREE.Camera} camera
   * @param {THREE.Vector3} outPos
   * @param {THREE.Quaternion} outQuat
   */
  _computeCameraTargetPose(camera, outPos, outQuat) {
    camera.updateMatrixWorld();
    camera.getWorldDirection(this._camForward);
    this._camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    this._camRight
      .crossVectors(this._camForward, this._camUp)
      .normalize();
    this._camUp.crossVectors(this._camRight, this._camForward).normalize();

    outPos
      .copy(camera.position)
      .addScaledVector(this._camForward, CAMERA_HOLD_DISTANCE);

    // Upright front-facing basis: +X = camRight, +Y = -camForward, +Z = -camUp (so -Z = camUp)
    this._negCamForward.copy(this._camForward).negate();
    this._negCamUp.copy(this._camUp).negate();
    this._basisMatrix.makeBasis(
      this._camRight,
      this._negCamForward,
      this._negCamUp
    );
    this._cameraFacingQuat.setFromRotationMatrix(this._basisMatrix);

    // Apply physical 180deg flip around card's vertical axis (local Z).
    outQuat.multiplyQuaternions(this._cameraFacingQuat, this._flipQuat);
  }

  /**
   * Captures the source card's live wave position and orientation on the water.
   * @param {import('./FloatingCard.js').default} card
   * @param {import('../Ocean.js').default | null | undefined} ocean
   * @param {number} elapsed
   * @param {THREE.Vector3} outPos
   * @param {THREE.Quaternion} outQuat
   */
  _computeWaterPose(card, ocean, elapsed, outPos, outQuat) {
    let waveY = 0;
    let tiltX = 0;
    let tiltZ = 0;

    if (ocean) {
      ocean.sampleSurface(card.worldX, card.worldZ, elapsed, this._surfaceSample);
      waveY = this._surfaceSample.height;

      const n = this._surfaceSample.normal;
      const localNx = n.x * card._cosYaw - n.z * card._sinYaw;
      const localNz = n.x * card._sinYaw + n.z * card._cosYaw;
      tiltX = Math.atan2(localNz, n.y) * 0.9;
      tiltZ = -Math.atan2(localNx, n.y) * 0.9;
    }

    outPos.set(card.worldX, waveY + 0.015 + card._lift, card.worldZ);
    this._waterEuler.set(tiltX, card._baseYaw, tiltZ, 'YXZ');
    outQuat.setFromEuler(this._waterEuler);
  }

  /**
   * Flies the selected card from the water up to camera center with a 180deg flip.
   * @param {import('./FloatingCard.js').default} sourceCard
   * @param {THREE.Camera} camera
   * @param {() => void} [onComplete]
   */
  beginFlipToCamera(sourceCard, camera, onComplete) {
    this._sourceCard = sourceCard;
    this._onComplete = onComplete || null;

    sourceCard.setInspectionHidden(true);
    this.frontPhotoMesh.material = sourceCard.photoMesh.material;

    sourceCard.group.updateMatrixWorld(true);
    sourceCard.cardBody.getWorldPosition(this._startPos);
    sourceCard.cardBody.getWorldQuaternion(this._startQuat);
    this._startScale = Math.max(sourceCard.scale, 0.5);
    this._endScale = CAMERA_HOLD_SCALE;

    this._computeCameraTargetPose(camera, this._endPos, this._endQuat);

    this.group.position.copy(this._startPos);
    this.group.quaternion.copy(this._startQuat);
    this.group.scale.setScalar(this._startScale);
    this.group.visible = true;

    this._mode = 'toCamera';
    this._elapsed = 0;
    this._duration = FLIP_TO_CAMERA_DURATION;
  }

  /**
   * Reverses the flight and 180deg flip back down onto the ocean surface.
   * @param {() => void} [onComplete]
   */
  beginFlipToWater(onComplete) {
    if (!this._sourceCard) {
      this._mode = 'idle';
      this.group.visible = false;
      onComplete?.();
      return;
    }

    this._onComplete = onComplete || null;
    this._startScale = CAMERA_HOLD_SCALE;
    this._endScale = 1.0;

    this.group.visible = true;
    this._mode = 'toWater';
    this._elapsed = 0;
    this._duration = FLIP_TO_WATER_DURATION;
  }

  /**
   * Advances any active 3D flip animation with zero heap allocations.
   * @param {number} delta
   * @param {number} elapsed
   * @param {THREE.Camera | null | undefined} camera
   * @param {import('../Ocean.js').default | null | undefined} ocean
   */
  update(delta, elapsed, camera, ocean) {
    if (this._mode === 'idle') {
      return;
    }

    this._elapsed += delta;
    const rawT = Math.min(this._elapsed / this._duration, 1);
    const easeOut = 1 - Math.pow(1 - rawT, 3);
    const easeInOut =
      rawT < 0.5
        ? 4 * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

    if (this._mode === 'toCamera') {
      if (camera) {
        this._computeCameraTargetPose(camera, this._endPos, this._endQuat);
      }
      this.group.position.lerpVectors(this._startPos, this._endPos, easeOut);
      // Slight gentle arc lift during flight
      this.group.position.y += Math.sin(rawT * Math.PI) * 0.55;
      this.group.quaternion.slerpQuaternions(
        this._startQuat,
        this._endQuat,
        easeInOut
      );
      const scale =
        this._startScale + (this._endScale - this._startScale) * easeOut;
      this.group.scale.setScalar(scale);

      if (rawT >= 1) {
        this._mode = 'idle';
        this.group.visible = false;
        const cb = this._onComplete;
        this._onComplete = null;
        cb?.();
      }
      return;
    }

    if (this._mode === 'toWater') {
      if (camera) {
        this._computeCameraTargetPose(camera, this._startPos, this._startQuat);
      }
      if (this._sourceCard) {
        this._computeWaterPose(
          this._sourceCard,
          ocean,
          elapsed,
          this._endPos,
          this._waterQuat
        );
      }

      this.group.position.lerpVectors(this._startPos, this._endPos, easeOut);
      this.group.position.y += Math.sin(rawT * Math.PI) * 0.45;
      this.group.quaternion.slerpQuaternions(
        this._startQuat,
        this._waterQuat,
        easeInOut
      );
      const scale =
        this._startScale + (this._endScale - this._startScale) * easeOut;
      this.group.scale.setScalar(scale);

      if (rawT >= 1) {
        this._mode = 'idle';
        this.group.visible = false;
        if (this._sourceCard) {
          this._sourceCard.setInspectionHidden(false);
          this._sourceCard = null;
        }
        const cb = this._onComplete;
        this._onComplete = null;
        cb?.();
      }
    }
  }

  /**
   * Releases animation geometry, back-face texture/material, and scene node.
   */
  destroy() {
    this._mode = 'idle';
    this._sourceCard = null;
    this._onComplete = null;
    this.scene.remove(this.group);
    this._backGeometry.dispose();
    this._backMaterial.dispose();
    this._backTexture.dispose();
  }
}
