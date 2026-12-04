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
    this.isPreloading = false;
    this.isInspecting = false;
    this.isGalleryOpen = false;
    this.isAboutOpen = false;
    this.isSceneReady = false;
    this._sceneReadyCallbacks = new Set();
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
   * Register a callback invoked once the initial Three.js scene and ocean have rendered.
   * @param {() => void} callback
   * @returns {() => void} Unsubscribe function
   */
  onSceneReady(callback) {
    if (typeof callback !== 'function') {
      return () => {};
    }
    if (this.isSceneReady) {
      callback();
      return () => {};
    }
    this._sceneReadyCallbacks.add(callback);
    return () => {
      this._sceneReadyCallbacks.delete(callback);
    };
  }

  /**
   * Return whether boat steering, 3D card raycasting, and camera orbit drag
   * should be paused due to preloading or an active modal overlay.
   * @returns {boolean}
   */
  isInteractionPaused() {
    return Boolean(
      !this.isStarted ||
        this.isPreloading ||
        this.isInspecting ||
        this.isGalleryOpen ||
        this.isAboutOpen ||
        this.overlayUI?.isMobileIntroOpen ||
        this.overlayUI?.adminModal?.isOpen
    );
  }

  /**
   * Sync keyboard sailing input pause state with active overlay/loading flags.
   */
  syncInputPaused() {
    this.input?.setPaused?.(this.isInteractionPaused());
  }

  /**
   * Toggle loading-screen blocking state, pausing steering/raycasting/drag while active.
   * @param {boolean} active
   */
  setPreloading(active) {
    this.isPreloading = Boolean(active);
    if (this.isPreloading) {
      this.world?.floatingCards?.clearHover?.();
      this.camera?.cancelDrag?.();
    }
    this.syncInputPaused();
  }

  /**
   * Enable sailing controls if no modal or loading screen is active.
   */
  start() {
    this.isStarted = true;
    this.syncInputPaused();
  }

  /**
   * Open the About & Graphics Quality card modal and pause boat steering/raycasting.
   */
  openAbout() {
    if (this.isAboutOpen) {
      return;
    }

    if (this.overlayUI?.adminModal?.isOpen) {
      this.overlayUI.adminModal.close();
    }
    if (this.isGalleryOpen) {
      this.closeGallery();
    }
    if (this.isInspecting) {
      this.overlayUI?.hideCardModal?.();
      this.closeCard();
    }

    this.isAboutOpen = true;
    this.syncInputPaused();
    this.world?.floatingCards?.clearHover?.();
    this.camera?.cancelDrag?.();
    this.overlayUI?.openAbout?.();
  }

  /**
   * Close the About & Graphics Quality card modal and resume interaction if idle.
   */
  closeAbout() {
    if (!this.isAboutOpen) {
      return;
    }

    this.isAboutOpen = false;
    this.overlayUI?.closeAbout?.();
    this.syncInputPaused();
  }

  /**
   * Toggle the About & Graphics Quality card modal open or closed.
   */
  toggleAbout() {
    if (this.isAboutOpen) {
      this.closeAbout();
    } else {
      this.openAbout();
    }
  }

  /**
   * Open the full-screen Pinterest-style gallery overlay and pause boat sailing.
   */
  openGallery() {
    if (this.isGalleryOpen) {
      return;
    }

    if (this.isAboutOpen) {
      this.closeAbout();
    }
    if (this.isInspecting) {
      this.overlayUI?.hideCardModal?.();
      this.closeCard();
    }

    this.isGalleryOpen = true;
    this.syncInputPaused();
    this.world?.floatingCards?.clearHover?.();
    this.camera?.cancelDrag?.();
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
    this.syncInputPaused();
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
    if (this.isInteractionPaused() || !cardData) {
      return;
    }

    this.isInspecting = true;
    this.syncInputPaused();

    const floatingCards = this.world?.floatingCards;
    if (!floatingCards?.beginInspect) {
      this.isInspecting = false;
      this.syncInputPaused();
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
          category: entry?.categoryLabel || entry?.category || '',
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
      this.syncInputPaused();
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

    if (!this.isSceneReady) {
      this.isSceneReady = true;
      if (this._sceneReadyCallbacks.size > 0) {
        const callbacks = [...this._sceneReadyCallbacks];
        this._sceneReadyCallbacks.clear();
        for (const cb of callbacks) {
          cb();
        }
      }
    }
  }

  /**
   * Tear down listeners, world objects, renderer, and utility subsystems.
   */
  destroy() {
    this.sizes.off('resize', this._onResize);
    this.time.off('tick', this._onTick);
    this._sceneReadyCallbacks.clear();

    this.loadingScreen?.destroy?.();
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
