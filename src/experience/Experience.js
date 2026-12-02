import * as THREE from 'three';
import Sizes from './utils/Sizes.js';
import Time from './utils/Time.js';
import Input from './utils/Input.js';
import Camera from './camera/Camera.js';
import Renderer from './renderer/Renderer.js';
import PostProcessing from './postprocessing/PostProcessing.js';
import World from './world/World.js';

const AQUA_SPLASH_HEX = '#85CED1';

/** @type {Experience | null} */
let instance = null;

/**
 * Singleton coordinator for the 3D Aqua Splash experience.
 */
export default class Experience {
  /**
   * @param {HTMLCanvasElement} [canvas]
   */
  constructor(canvas) {
    if (instance) {
      return instance;
    }
    instance = this;

    this.canvas = canvas;

    this.sizes = new Sizes();
    this.time = new Time();
    this.input = new Input();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(AQUA_SPLASH_HEX);
    this.scene.fog = new THREE.Fog(AQUA_SPLASH_HEX, 35, 110);

    this.camera = new Camera(this);
    this.world = new World(this);
    this.renderer = new Renderer(this);
    this.postProcessing = new PostProcessing(this);

    this._onResize = this.resize.bind(this);
    this._onTick = this.update.bind(this);

    this.sizes.on('resize', this._onResize);
    this.time.on('tick', this._onTick);
  }

  /**
   * Return the active Experience singleton instance, if initialized.
   * @returns {Experience | null}
   */
  static getInstance() {
    return instance;
  }

  /**
   * Update post-processing quality preset (`'high' | 'medium' | 'low'`).
   * @param {'high' | 'medium' | 'low'} preset
   * @returns {'high' | 'medium' | 'low'}
   */
  setQuality(preset) {
    return this.postProcessing.setQuality(preset);
  }

  /**
   * Return the active post-processing quality preset.
   * @returns {'high' | 'medium' | 'low'}
   */
  getQuality() {
    return this.postProcessing.getQuality();
  }

  /**
   * Propagate viewport resize events to camera, renderer, and post-processing.
   */
  resize() {
    this.camera.resize();
    this.renderer.resize();
    this.postProcessing.resize();
  }

  /**
   * Advance world simulation, update camera tracking, and render frame.
   */
  update() {
    const { delta, elapsed } = this.time;

    this.world.update(delta, elapsed);
    this.camera.update(delta);
    this.postProcessing.update(delta, elapsed);
    this.postProcessing.render();
  }

  /**
   * Tear down listeners, world objects, renderer, and utility subsystems.
   */
  destroy() {
    this.sizes.off('resize', this._onResize);
    this.time.off('tick', this._onTick);

    this.qualityControl?.destroy?.();
    this.world?.destroy?.();
    this.postProcessing?.destroy?.();
    this.renderer?.destroy?.();
    this.camera?.destroy?.();
    this.input?.destroy?.();
    this.sizes?.destroy?.();
    this.time?.stop?.();

    this.scene.clear();
    instance = null;
  }
}
