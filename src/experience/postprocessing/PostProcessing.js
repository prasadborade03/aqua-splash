/**
 * Modular post-processing pipeline placeholder.
 * Intended for future tilt-shift / shallow depth-of-field (`EffectComposer`) passes.
 */
export default class PostProcessing {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.enabled = false;
    this.composer = null;
  }

  /**
   * Resize post-processing render targets when active.
   */
  resize() {
    if (this.composer) {
      const { width, height, pixelRatio } = this.experience.sizes;
      this.composer.setSize(width, height);
      this.composer.setPixelRatio(pixelRatio);
    }
  }

  /**
   * Render via EffectComposer when enabled, otherwise pass through to Renderer.
   */
  render() {
    if (this.enabled && this.composer) {
      this.composer.render();
      return;
    }

    this.experience.renderer.instance.render(
      this.experience.scene,
      this.experience.camera.instance
    );
  }

  /**
   * Dispose post-processing resources when present.
   */
  destroy() {
    if (this.composer?.dispose) {
      this.composer.dispose();
    }
    this.composer = null;
  }
}
