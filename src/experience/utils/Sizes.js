import EventEmitter from './EventEmitter.js';

/**
 * Tracks viewport dimensions and capped device pixel ratio.
 * Emits `'resize'` whenever the browser window resizes.
 */
export default class Sizes extends EventEmitter {
  constructor() {
    super();

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this._onResize = this._handleResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  /**
   * Update stored dimensions and notify listeners.
   * @private
   */
  _handleResize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.emit('resize');
  }

  /**
   * Clean up window event listeners and emitter subscriptions.
   */
  destroy() {
    window.removeEventListener('resize', this._onResize);
    this.removeAllListeners();
  }
}
