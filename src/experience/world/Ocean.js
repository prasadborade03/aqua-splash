import * as THREE from 'three';

/**
 * Calm Aqua Splash (#85CED1) ocean surface.
 *
 * Modularized so the base PlaneGeometry + MeshStandardMaterial can be swapped
 * cleanly for `norio/three-stylized-water` (custom shader/animated ripples)
 * in a later phase without changing World, Boat, or Camera contracts.
 */
export default class Ocean {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;

    this.geometry = this._createGeometry();
    this.material = this._createMaterial();
    this.mesh = this._createMesh(this.geometry, this.material);

    this.scene.add(this.mesh);
  }

  /**
   * Creates the ocean plane geometry.
   * TODO(stylized-water): Increase segments or swap geometry when adding vertex waves.
   * @returns {THREE.PlaneGeometry}
   */
  _createGeometry() {
    return new THREE.PlaneGeometry(320, 320, 1, 1);
  }

  /**
   * Creates the Pantone 14-4812 Aqua Splash water material.
   * TODO(stylized-water): Replace with `norio/three-stylized-water` ShaderMaterial.
   * @returns {THREE.MeshStandardMaterial}
   */
  _createMaterial() {
    return new THREE.MeshStandardMaterial({
      color: 0x85ced1,
      roughness: 0.35,
      metalness: 0.05,
    });
  }

  /**
   * Builds and orients the horizontal ocean mesh at y = 0.
   * @param {THREE.BufferGeometry} geometry
   * @param {THREE.Material} material
   * @returns {THREE.Mesh}
   */
  _createMesh(geometry, material) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0;
    mesh.receiveShadow = true;
    mesh.name = 'OceanSurface';
    return mesh;
  }

  /**
   * Recenters the ocean plane beneath the boat so the player never sails off the edge.
   * @param {number} _delta - Frame delta in seconds.
   * @param {number} _elapsed - Total elapsed time in seconds.
   */
  update(_delta, _elapsed) {
    const boatPos = this.experience.world?.boat?.group?.position;
    if (boatPos) {
      this.mesh.position.x = boatPos.x;
      this.mesh.position.z = boatPos.z;
    }
  }

  /**
   * Removes the ocean mesh and releases GPU resources.
   */
  destroy() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
