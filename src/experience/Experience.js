import * as THREE from 'three';
import Sizes from './utils/Sizes.js';
import Time from './utils/Time.js';
import Input from './utils/Input.js';
import Camera from './camera/Camera.js';
import Renderer from './renderer/Renderer.js';
import PostProcessing from './postprocessing/PostProcessing.js';
import World from './world/World.js';
import ImageCatalogService from '../services/ImageCatalogService.js';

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
    this.isStarted = true;
    this.isInspecting = false;
    this.isGalleryOpen = false;
    this.overlayUI = null;

    this.sizes = new Sizes();
    this.time = new Time();
    this.input = new Input();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(AQUA_SPLASH_HEX);
    this.scene.fog = new THREE.Fog(AQUA_SPLASH_HEX, 35, 110);

    this.imageCatalog = new ImageCatalogService();
    this.camera = new Camera(this);
    this.world = new World(this);
    this.renderer = new Renderer(this);
    this.imageCatalog.setRenderer(this.renderer.instance);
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
   * Update post-processing and world quality preset (`'high' | 'medium' | 'low'`).
   * @param {'high' | 'medium' | 'low'} preset
   * @returns {'high' | 'medium' | 'low'}
   */
  setQuality(preset) {
    const activePreset = this.postProcessing?.setQuality?.(preset) ?? preset;
    this.world?.setQuality?.(activePreset);
    return activePreset;
  }

  /**
   * Return the active post-processing quality preset.
   * @returns {'high' | 'medium' | 'low'}
   */
  getQuality() {
    return this.postProcessing?.getQuality?.() ?? 'high';
  }

  /**
   * Enable sailing controls if not inspecting a card.
   */
  start() {
    this.isStarted = true;
    if (!this.isInspecting && !this.isGalleryOpen) {
      this.input.setPaused(false);
    }
  }

  /**
   * Open the full-screen Pinterest-style gallery overlay and pause boat sailing.
   */
  openGallery() {
    if (this.isGalleryOpen) {
      return;
    }

    if (this.isInspecting) {
      this.overlayUI?.hideCardModal?.();
      this.closeCard();
    }

    this.isGalleryOpen = true;
    this.input.setPaused(true);
    this.world?.floatingCards?.clearHover?.();
    this.overlayUI?.openGallery?.();
  }

  /**
   * Close the full-screen gallery overlay and resume boat sailing immediately.
   */
  closeGallery() {
    if (!this.isGalleryOpen) {
      return;
    }

    this.isGalleryOpen = false;
    this.overlayUI?.closeGallery?.();
    if (this.isStarted && !this.isInspecting) {
      this.input.setPaused(false);
    }
  }

  /**
   * Toggle the full-screen gallery overlay open or closed.
   */
  toggleGallery() {
    if (this.isGalleryOpen) {
      this.closeGallery();
    } else {
      this.openGallery();
    }
  }

  /**
   * Open a floating 3D card for inspection, flipping it to camera and presenting the 2D modal.
   * @param {object} cardData
   * @param {Function} [onReadyForModal]
   */
  openCard(cardData, onReadyForModal) {
    if (this.isInspecting || this.isGalleryOpen || !cardData) {
      return;
    }

    this.isInspecting = true;
    this.input.setPaused(true);

    const floatingCards = this.world?.floatingCards;
    if (!floatingCards?.beginInspect) {
      this.isInspecting = false;
      if (this.isStarted) {
        this.input.setPaused(false);
      }
      return;
    }

    floatingCards.beginInspect(cardData, (arrivedPayload) => {
      const entry = cardData.catalogEntry || null;
      const modalPayload =
        arrivedPayload ||
        floatingCards.getModalPayload?.(cardData) || {
          title: entry?.title || 'Aqua Splash Study',
          photographer: entry?.photographer || 'Aqua Archive',
          license: entry?.license || 'Curated Aqua Archive',
          source: entry?.source || 'local',
          sourceUrl: entry?.sourceUrl || '',
          hueHex: entry?.hueHex || '#85CED1',
          imageSrc: this.imageCatalog?.getModalImageSrc(entry, null) || '',
        };

      if (typeof onReadyForModal === 'function') {
        onReadyForModal(modalPayload);
      }
      this.overlayUI?.showCardModal?.(modalPayload);
    });
  }

  /**
   * Close the inspected card, flipping it back onto the water before resuming sailing.
   */
  closeCard() {
    if (!this.isInspecting) {
      return;
    }

    const floatingCards = this.world?.floatingCards;
    const finishClose = () => {
      this.isInspecting = false;
      if (this.isStarted && !this.isGalleryOpen) {
        this.input.setPaused(false);
      }
    };

    if (floatingCards?.endInspect) {
      floatingCards.endInspect(finishClose);
    } else {
      finishClose();
    }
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

    this.imageCatalog.update();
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

    this.overlayUI?.destroy?.();
    this.qualityControl?.destroy?.();
    this.imageCatalog?.destroy?.();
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
