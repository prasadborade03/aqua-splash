import * as THREE from 'three';

/**
 * High-angle ~45-degree diorama camera that smoothly tracks the player's boat.
 */
export default class Camera {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.sizes = experience.sizes;
    this.scene = experience.scene;

    this.followSpeed = 6;
    this.offset = new THREE.Vector3(0, 15, 15);
    this.targetOffsetY = 0.5;

    this.target = new THREE.Vector3(0, this.targetOffsetY, 0);
    this._desiredPosition = new THREE.Vector3();
    this._desiredTarget = new THREE.Vector3();

    this.instance = new THREE.PerspectiveCamera(
      40,
      this.sizes.width / Math.max(this.sizes.height, 1),
      0.1,
      250
    );
    this.instance.position.copy(this.offset);
    this.instance.lookAt(this.target);
    this.scene.add(this.instance);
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
    const boatGroup = this.experience.world?.boat?.group;
    if (!boatGroup) {
      this.instance.lookAt(this.target);
      return;
    }

    const damping = 1 - Math.exp(-this.followSpeed * delta);
    const boatPos = boatGroup.position;

    this._desiredTarget.set(boatPos.x, boatPos.y + this.targetOffsetY, boatPos.z);
    this.target.lerp(this._desiredTarget, damping);

    this._desiredPosition.copy(boatPos).add(this.offset);
    this.instance.position.lerp(this._desiredPosition, damping);

    this.instance.lookAt(this.target);
  }

  /**
   * Remove camera from the scene on teardown.
   */
  destroy() {
    this.scene.remove(this.instance);
  }
}
