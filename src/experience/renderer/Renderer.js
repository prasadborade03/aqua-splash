import * as THREE from 'three';

/**
 * Configures and manages the Three.js WebGLRenderer.
 */
export default class Renderer {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.canvas = experience.canvas;
    this.sizes = experience.sizes;
    this.scene = experience.scene;
    this.camera = experience.camera;

    this.instance = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });

    this.instance.toneMapping = THREE.ACESFilmicToneMapping;
    this.instance.toneMappingExposure = 1.05;
    this.instance.outputColorSpace = THREE.SRGBColorSpace;
    this.instance.shadowMap.enabled = true;
    this.instance.shadowMap.type = THREE.PCFShadowMap;

    this.resize();
  }

  /**
   * Compute clamped pixel ratio (`<= 1.5`, or `1.0` when `low` quality preset is active).
   * @returns {number}
   * @private
   */
  _getClampedPixelRatio() {
    const quality = this.experience.getQuality?.();
    if (quality === 'low') {
      return 1.0;
    }
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    return Math.min(this.sizes.pixelRatio, dpr, 1.5);
  }

  /**
   * Sync renderer dimensions and pixel ratio with current viewport sizes.
   */
  resize() {
    this.instance.setPixelRatio(this._getClampedPixelRatio());
    this.instance.setSize(this.sizes.width, this.sizes.height);
  }

  /**
   * Render the main scene from the active camera.
   */
  update() {
    this.instance.render(this.scene, this.camera.instance);
  }

  /**
   * Dispose WebGL resources.
   */
  destroy() {
    this.instance.dispose();
  }
}
