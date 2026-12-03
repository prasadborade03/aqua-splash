import EventEmitter from './EventEmitter.js';

const MAX_PIXEL_RATIO = 1.5;
const RESIZE_DEBOUNCE_MS = 150;

/**
 * Tracks viewport dimensions and clamped device pixel ratio.
 * Debounces window resize events by 150ms before emitting `'resize'`.
 */
export default class Sizes extends EventEmitter {
  constructor() {
    super();

    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

    this._resizeTimerId = null;
    this._onResize = this._scheduleResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  /**
   * Debounce viewport resize updates by 150ms to prevent rapid FBO reallocations.
   * @private
   */
  _scheduleResize() {
    if (this._resizeTimerId !== null) {
      clearTimeout(this._resizeTimerId);
    }

    this._resizeTimerId = setTimeout(() => {
      this._resizeTimerId = null;
      this._handleResize();
    }, RESIZE_DEBOUNCE_MS);
  }

  /**
   * Update stored dimensions and notify listeners.
   * @private
   */
  _handleResize() {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

    this.emit('resize');
  }

  /**
   * Clean up window event listeners, pending debounce timer, and emitter subscriptions.
   */
  destroy() {
    if (this._resizeTimerId !== null) {
      clearTimeout(this._resizeTimerId);
      this._resizeTimerId = null;
    }
    window.removeEventListener('resize', this._onResize);
    this.removeAllListeners();
  }
}
