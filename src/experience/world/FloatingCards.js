import * as THREE from 'three';

/**
 * Placeholder manager for Phase 2 floating interactive photo cards.
 *
 * TODO(Phase 2):
 * - Build rounded white gallery cards with curved/rounded-rectangle borders
 *   and curated imagery textures loaded from `public/textures/`.
 * - Arrange cards across the Aqua Splash ocean with gentle vertical bobbing
 *   and subtle sway animation.
 * - Support proximity / raycast hover & click inspection to showcase each
 *   visual discovery without cluttering the calm horizon.
 */
export default class FloatingCards {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;

    this.group = new THREE.Group();
    this.group.name = 'FloatingCards';
    this.scene.add(this.group);
  }

  /**
   * Updates floating card animations each frame.
   * @param {number} _delta - Frame delta in seconds.
   * @param {number} _elapsed - Total elapsed time in seconds.
   */
  update(_delta, _elapsed) {
    // Phase 2 implementation pending.
  }

  /**
   * Removes the floating cards container and disposes any child resources.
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
