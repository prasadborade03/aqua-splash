import * as THREE from 'three';

/**
 * Placeholder manager for future stylized island landmarks in Aqua Splash.
 *
 * TODO(Future Phase):
 * - Load or procedurally construct low-poly stylized island geometry and props.
 * - Integrate shoreline foam / stylized water interaction once `Ocean.js`
 *   upgrades to `norio/three-stylized-water`.
 */
export default class Island {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;

    this.group = new THREE.Group();
    this.group.name = 'Islands';
    this.scene.add(this.group);
  }

  /**
   * Updates island animations or ambient props each frame.
   * @param {number} _delta - Frame delta in seconds.
   * @param {number} _elapsed - Total elapsed time in seconds.
   */
  update(_delta, _elapsed) {
    // Future phase implementation pending.
  }

  /**
   * Removes the island container and disposes any child resources.
   */
  destroy() {
    this.group.traverse((child) => {
      if (child.isMesh) {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((mat) => mat?.dispose());
        } else {
          child.material?.dispose();
        }
      }
    });
    this.scene.remove(this.group);
  }
}
