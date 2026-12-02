import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  TiltShiftHorizontalShader,
  TiltShiftVerticalShader,
  TiltShiftFastShader,
} from './TiltShiftShader.js';

const QUALITY_PRESETS = {
  high: {
    dprCap: 2,
    samples: 4,
    bloom: true,
    mode: 'separable',
    halfTaps: 5,
    focusBand: 0.165,
    blurFalloff: 0.38,
    maxBlur: 11.5,
    grainAmount: 0.018,
  },
  medium: {
    dprCap: 1.25,
    samples: 0,
    bloom: false,
    mode: 'separable',
    halfTaps: 3,
    focusBand: 0.165,
    blurFalloff: 0.38,
    maxBlur: 9.0,
    grainAmount: 0.012,
  },
  low: {
    dprCap: 1.0,
    samples: 0,
    bloom: false,
    mode: 'fast',
    halfTaps: 0,
    focusBand: 0.165,
    blurFalloff: 0.38,
    maxBlur: 7.5,
    grainAmount: 0.0,
  },
};

/**
 * Post-processing pipeline delivering a 45mm f/2.8 diorama tilt-shift look,
 * subtle bloom (on High), Aqua Splash color grading, and quality presets.
 */
export default class PostProcessing {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.enabled = true;
    this.quality = 'high';

    this.composer = null;
    this.passes = [];
    this._tiltShiftPasses = [];
    this._verticalPass = null;
    this._resolution = new THREE.Vector2();

    this._buildPipeline();
  }

  /**
   * Return the active quality preset (`'high' | 'medium' | 'low'`).
   * @returns {'high' | 'medium' | 'low'}
   */
  getQuality() {
    return this.quality;
  }

  /**
   * Switch post-processing & DPR quality preset and rebuild the pass chain.
   * @param {'high' | 'medium' | 'low'} preset
   * @returns {'high' | 'medium' | 'low'}
   */
  setQuality(preset) {
    if (!(preset in QUALITY_PRESETS)) {
      return this.quality;
    }

    if (preset === this.quality && this.composer) {
      return this.quality;
    }

    this.quality = preset;
    this._disposePipeline();
    this._buildPipeline();
    return this.quality;
  }

  /**
   * Compute effective DPR clamped by the active quality preset.
   * @returns {number}
   * @private
   */
  _getEffectivePixelRatio() {
    const config = QUALITY_PRESETS[this.quality];
    const nativeDpr = window.devicePixelRatio || 1;
    return Math.min(nativeDpr, this.experience.sizes.pixelRatio, config.dprCap);
  }

  /**
   * Construct EffectComposer and passes for the active quality preset.
   * @private
   */
  _buildPipeline() {
    const renderer = this.experience.renderer.instance;
    const { width, height } = this.experience.sizes;
    const config = QUALITY_PRESETS[this.quality];
    const effectiveDpr = this._getEffectivePixelRatio();

    const maxSamples = renderer.capabilities?.maxSamples ?? 4;
    const samples = config.samples > 0 ? Math.min(config.samples, maxSamples) : 0;

    const rtWidth = Math.max(1, Math.round(width * effectiveDpr));
    const rtHeight = Math.max(1, Math.round(height * effectiveDpr));
    this._resolution.set(rtWidth, rtHeight);

    const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples,
    });

    const composer = new EffectComposer(renderer, renderTarget);
    const renderPass = new RenderPass(this.experience.scene, this.experience.camera.instance);
    composer.addPass(renderPass);
    this.passes.push(renderPass);

    if (config.bloom) {
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.round(rtWidth * 0.5)), Math.max(1, Math.round(rtHeight * 0.5))),
        0.15,
        0.45,
        0.88
      );
      composer.addPass(bloomPass);
      this.passes.push(bloomPass);
    }

    if (config.mode === 'separable') {
      const hPass = new ShaderPass(TiltShiftHorizontalShader);
      hPass.uniforms.uHalfTaps.value = config.halfTaps;
      hPass.uniforms.uFocusBand.value = config.focusBand;
      hPass.uniforms.uBlurFalloff.value = config.blurFalloff;
      hPass.uniforms.uMaxBlur.value = config.maxBlur;
      hPass.uniforms.uResolution.value.copy(this._resolution);

      const vPass = new ShaderPass(TiltShiftVerticalShader);
      vPass.uniforms.uHalfTaps.value = config.halfTaps;
      vPass.uniforms.uFocusBand.value = config.focusBand;
      vPass.uniforms.uBlurFalloff.value = config.blurFalloff;
      vPass.uniforms.uMaxBlur.value = config.maxBlur;
      vPass.uniforms.uGrainAmount.value = config.grainAmount;
      vPass.uniforms.uResolution.value.copy(this._resolution);

      composer.addPass(hPass);
      composer.addPass(vPass);
      this.passes.push(hPass, vPass);
      this._tiltShiftPasses.push(hPass, vPass);
      this._verticalPass = vPass;
    } else {
      const fastPass = new ShaderPass(TiltShiftFastShader);
      fastPass.uniforms.uFocusBand.value = config.focusBand;
      fastPass.uniforms.uBlurFalloff.value = config.blurFalloff;
      fastPass.uniforms.uMaxBlur.value = config.maxBlur;
      fastPass.uniforms.uResolution.value.copy(this._resolution);

      composer.addPass(fastPass);
      this.passes.push(fastPass);
      this._tiltShiftPasses.push(fastPass);
      this._verticalPass = null;
    }

    const outputPass = new OutputPass();
    composer.addPass(outputPass);
    this.passes.push(outputPass);

    this.composer = composer;
    this.resize();
  }

  /**
   * Sync per-frame uniforms (boat focal screen Y, time, resolution) without allocations.
   * @param {number} _delta
   * @param {number} elapsed
   */
  update(_delta, elapsed) {
    if (!this.enabled || !this.composer) {
      return;
    }

    const focusY = this.experience.camera.getFocalScreenY?.() ?? 0.5;

    for (let i = 0; i < this._tiltShiftPasses.length; i++) {
      const uniforms = this._tiltShiftPasses[i].uniforms;
      uniforms.uFocusY.value = focusY;
      uniforms.uResolution.value.copy(this._resolution);
    }

    if (this._verticalPass) {
      this._verticalPass.uniforms.uTime.value = elapsed;
    }
  }

  /**
   * Apply the active preset's DPR cap and sync renderer and composer sizes.
   */
  resize() {
    const { width, height } = this.experience.sizes;
    const effectiveDpr = this._getEffectivePixelRatio();

    const renderer = this.experience.renderer.instance;
    renderer.setPixelRatio(effectiveDpr);
    renderer.setSize(width, height);

    this._resolution.set(
      Math.max(1, Math.round(width * effectiveDpr)),
      Math.max(1, Math.round(height * effectiveDpr))
    );

    if (this.composer) {
      this.composer.setPixelRatio(effectiveDpr);
      this.composer.setSize(width, height);
    }

    for (let i = 0; i < this._tiltShiftPasses.length; i++) {
      this._tiltShiftPasses[i].uniforms.uResolution.value.copy(this._resolution);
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
   * Dispose all passes and composer render targets.
   * @private
   */
  _disposePipeline() {
    for (let i = 0; i < this.passes.length; i++) {
      this.passes[i].dispose?.();
    }
    this.passes.length = 0;
    this._tiltShiftPasses.length = 0;
    this._verticalPass = null;

    if (this.composer?.dispose) {
      this.composer.dispose();
    }
    this.composer = null;
  }

  /**
   * Dispose post-processing resources cleanly.
   */
  destroy() {
    this._disposePipeline();
  }
}
