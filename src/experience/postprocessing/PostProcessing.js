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

const MAX_POST_WIDTH = 1920;
const MAX_DPR = 1.5;

const QUALITY_PRESETS = {
  high: {
    dprCap: 1.5,
    samples: 0,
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
   * Compute effective DPR clamped to `<= 1.5` (`1.0` on Low) and active quality preset.
   * @returns {number}
   * @private
   */
  _getEffectivePixelRatio() {
    const config = QUALITY_PRESETS[this.quality];
    const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    return Math.min(nativeDpr, this.experience.sizes.pixelRatio, config.dprCap, MAX_DPR);
  }

  /**
   * Compute internal post-processing render target size capped at 1920px max width
   * while preserving aspect ratio.
   * @param {number} width
   * @param {number} height
   * @param {number} effectiveDpr
   * @returns {{ rtWidth: number, rtHeight: number }}
   * @private
   */
  _computeCappedTargetSize(width, height, effectiveDpr) {
    const rawWidth = Math.max(1, Math.round(width * effectiveDpr));
    const rawHeight = Math.max(1, Math.round(height * effectiveDpr));

    if (rawWidth <= MAX_POST_WIDTH) {
      return { rtWidth: rawWidth, rtHeight: rawHeight };
    }

    const scale = MAX_POST_WIDTH / rawWidth;
    return {
      rtWidth: MAX_POST_WIDTH,
      rtHeight: Math.max(1, Math.round(rawHeight * scale)),
    };
  }

  /**
   * Explicitly dispose every WebGLRenderTarget owned by EffectComposer and its passes.
   * @private
   */
  _disposeRenderTargets() {
    if (this.composer) {
      this.composer.renderTarget1?.dispose?.();
      this.composer.renderTarget2?.dispose?.();
    }

    for (let i = 0; i < this.passes.length; i += 1) {
      const pass = this.passes[i];
      pass.renderTarget?.dispose?.();
      pass.renderTargetBright?.dispose?.();

      if (Array.isArray(pass.renderTargetsHorizontal)) {
        for (let j = 0; j < pass.renderTargetsHorizontal.length; j += 1) {
          pass.renderTargetsHorizontal[j]?.dispose?.();
        }
      }
      if (Array.isArray(pass.renderTargetsVertical)) {
        for (let j = 0; j < pass.renderTargetsVertical.length; j += 1) {
          pass.renderTargetsVertical[j]?.dispose?.();
        }
      }
    }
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
    const { rtWidth, rtHeight } = this._computeCappedTargetSize(width, height, effectiveDpr);

    renderer.setPixelRatio(effectiveDpr);
    renderer.setSize(width, height);
    this._resolution.set(rtWidth, rtHeight);

    const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: 0,
    });

    const composer = new EffectComposer(renderer, renderTarget);
    // Render target dimensions are already DPR-scaled and capped; keep composer DPR at 1
    // so addPass/setSize never double-multiplies framebuffer dimensions.
    composer._pixelRatio = 1;
    composer._width = rtWidth;
    composer._height = rtHeight;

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
  }

  /**
   * Sync per-frame uniforms (boat focal screen Y, time, resolution).
   * @param {number} _delta
   * @param {number} elapsed
   */
  update(_delta, elapsed) {
    if (!this.enabled || !this.composer) {
      return;
    }

    const focusY = this.experience.camera.getFocalScreenY?.() ?? 0.5;

    for (let i = 0; i < this._tiltShiftPasses.length; i += 1) {
      const uniforms = this._tiltShiftPasses[i].uniforms;
      uniforms.uFocusY.value = focusY;
      uniforms.uResolution.value.copy(this._resolution);
    }

    if (this._verticalPass) {
      this._verticalPass.uniforms.uTime.value = elapsed;
    }
  }

  /**
   * Apply the active preset's DPR cap, dispose old render targets before resizing,
   * and sync renderer and capped composer dimensions.
   */
  resize() {
    const { width, height } = this.experience.sizes;
    const effectiveDpr = this._getEffectivePixelRatio();

    const renderer = this.experience.renderer.instance;
    renderer.setPixelRatio(effectiveDpr);
    renderer.setSize(width, height);

    const { rtWidth, rtHeight } = this._computeCappedTargetSize(width, height, effectiveDpr);
    const sizeChanged = rtWidth !== this._resolution.x || rtHeight !== this._resolution.y;
    this._resolution.set(rtWidth, rtHeight);

    if (this.composer && sizeChanged) {
      this._disposeRenderTargets();
      this.composer._pixelRatio = 1;
      this.composer.setSize(rtWidth, rtHeight);
    }

    for (let i = 0; i < this._tiltShiftPasses.length; i += 1) {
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
    this._disposeRenderTargets();

    for (let i = 0; i < this.passes.length; i += 1) {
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
