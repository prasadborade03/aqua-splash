const MIN_DISPLAY_MS = 2500;
const SAFETY_TIMEOUT_MS = 8000;
const HIDE_DURATION_MS = 550;
const THUMBNAIL_COUNT = 20;

/**
 * Check whether the user prefers reduced motion.
 * @returns {boolean}
 */
function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
}

/**
 * Full-screen Aqua Splash preloader (`#aqua-loader`) gated on a real 2.5s
 * minimum display plus website/image/3D-scene readiness.
 */
export default class LoadingScreen {
  /**
   * @param {import('../experience/Experience.js').default} experience
   */
  constructor(experience = null) {
    this.experience = experience;
    this.root =
      typeof document !== 'undefined'
        ? document.getElementById('aqua-loader')
        : null;
    this.mountTime =
      typeof performance !== 'undefined' ? performance.now() : 0;

    this._minimumElapsed = false;
    this._assetsReady = false;
    this._dismissing = false;
    this._destroyed = false;
    this._minTimerId = null;
    this._safetyTimerId = null;
    this._hideTimerId = null;
    this._unsubSceneReady = null;
    this._onTransitionEnd = this._handleTransitionEnd.bind(this);

    if (!this.root) {
      this.experience?.setPreloading?.(false);
      return;
    }

    // Pause boat steering and raycasting so the ocean can't be driven blind.
    this.experience?.setPreloading?.(true);

    this._minTimerId = setTimeout(() => {
      this._minTimerId = null;
      this._minimumElapsed = true;
      this._tryDismiss();
    }, MIN_DISPLAY_MS);

    Promise.race([this._prepareAssets(), this._delay(SAFETY_TIMEOUT_MS)]).then(
      () => {
        this._assetsReady = true;
        this._tryDismiss();
      }
    );
  }

  /**
   * Wait for fonts, catalog settlement, the first rendered frame, and the
   * initial card thumbnails.
   * @returns {Promise<void>}
   * @private
   */
  async _prepareAssets() {
    await Promise.allSettled([
      this._waitForFonts(),
      this._waitForCatalog(),
      this._waitForSceneFrames(),
    ]);
    await this._preloadInitialThumbnails();
  }

  /**
   * @returns {Promise<void>}
   * @private
   */
  _waitForFonts() {
    if (typeof document === 'undefined' || !document.fonts?.ready) {
      return Promise.resolve();
    }
    return document.fonts.ready.catch(() => {});
  }

  /**
   * Resolve once the catalog manifest shard loads or its local fallback settles.
   * @returns {Promise<void>}
   * @private
   */
  _waitForCatalog() {
    const catalog = this.experience?.imageCatalog;
    if (!catalog?.waitForInitialCatalog) {
      return Promise.resolve();
    }
    return catalog.waitForInitialCatalog().catch(() => {});
  }

  /**
   * Resolve after the first scene render plus two warm-up frames, so shader
   * compilation finishes behind the loader.
   * @returns {Promise<void>}
   * @private
   */
  _waitForSceneFrames() {
    return new Promise((resolve) => {
      if (!this.experience?.onSceneReady) {
        resolve();
        return;
      }

      this._unsubSceneReady = this.experience.onSceneReady(() => {
        this._unsubSceneReady = null;
        const nextFrame =
          typeof requestAnimationFrame === 'function'
            ? requestAnimationFrame
            : (callback) => setTimeout(callback, 16);
        nextFrame(() => nextFrame(() => resolve()));
      });
    });
  }

  /**
   * Decode the first `thumbUrl`s of the initial cards around spawn.
   * @returns {Promise<void>}
   * @private
   */
  _preloadInitialThumbnails() {
    if (typeof Image === 'undefined') {
      return Promise.resolve();
    }

    const entries = this.experience?.imageCatalog?.entries;
    if (!Array.isArray(entries)) {
      return Promise.resolve();
    }

    const tasks = [];
    for (const entry of entries) {
      if (tasks.length >= THUMBNAIL_COUNT) break;
      const url = entry?.thumbUrl;
      if (!url) continue;

      const image = new Image();
      image.decoding = 'async';
      image.src = url;
      tasks.push(
        image.decode ? image.decode().catch(() => {}) : Promise.resolve()
      );
    }

    return Promise.allSettled(tasks).then(() => {});
  }

  /**
   * Dismiss only once the 2.5s minimum and the asset gate are both satisfied.
   * @private
   */
  _tryDismiss() {
    if (this._dismissing || this._destroyed) return;
    if (!this._minimumElapsed || !this._assetsReady) return;

    this._dismissing = true;
    this._clearTimers();
    this._unsubSceneReady?.();
    this._unsubSceneReady = null;

    // Re-enable boat controls immediately as the fade begins.
    this.experience?.setPreloading?.(false);

    const root = this.root;
    if (!root) return;

    root.style.pointerEvents = 'none';
    root.setAttribute('aria-hidden', 'true');

    if (prefersReducedMotion()) {
      this._remove();
      return;
    }

    root.classList.add('is-hiding');
    root.addEventListener('transitionend', this._onTransitionEnd);
    this._hideTimerId = setTimeout(() => {
      this._hideTimerId = null;
      this._remove();
    }, HIDE_DURATION_MS + 100);
  }

  /**
   * @param {TransitionEvent} event
   * @private
   */
  _handleTransitionEnd(event) {
    if (event.target !== this.root) return;
    this._remove();
  }

  /**
   * Remove the loader from the DOM so no idle animations remain.
   * @private
   */
  _remove() {
    if (this._hideTimerId !== null) {
      clearTimeout(this._hideTimerId);
      this._hideTimerId = null;
    }
    if (this.root) {
      this.root.removeEventListener('transitionend', this._onTransitionEnd);
      this.root.remove();
      this.root = null;
    }
  }

  /**
   * @private
   */
  _clearTimers() {
    if (this._minTimerId !== null) {
      clearTimeout(this._minTimerId);
      this._minTimerId = null;
    }
    if (this._safetyTimerId !== null) {
      clearTimeout(this._safetyTimerId);
      this._safetyTimerId = null;
    }
  }

  /**
   * @param {number} ms
   * @returns {Promise<void>}
   * @private
   */
  _delay(ms) {
    return new Promise((resolve) => {
      this._safetyTimerId = setTimeout(() => {
        this._safetyTimerId = null;
        resolve();
      }, ms);
    });
  }

  /**
   * Tear down timers, listeners, and the loader element.
   */
  destroy() {
    this._destroyed = true;
    this._clearTimers();
    this._unsubSceneReady?.();
    this._unsubSceneReady = null;
    this.experience?.setPreloading?.(false);
    this._remove();
    this.experience = null;
  }
}
