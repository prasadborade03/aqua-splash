import EventEmitter from './EventEmitter.js';

const MAX_DELTA_SECONDS = 0.1;

/**
 * Frame loop driver using `requestAnimationFrame`.
 * Emits `'tick'` each frame with clamped `delta` and total `elapsed` in seconds.
 */
export default class Time extends EventEmitter {
  constructor() {
    super();

    const nowSeconds = performance.now() * 0.001;
    this.start = nowSeconds;
    this.current = nowSeconds;
    this.elapsed = 0;
    this.delta = 1 / 60;
    this.running = true;
    this.rafId = null;

    this._tick = this._handleTick.bind(this);
    this.rafId = window.requestAnimationFrame(this._tick);
  }

  /**
   * Advance clock state and schedule the next animation frame.
   * @param {number} timestampMs
   * @private
   */
  _handleTick(timestampMs) {
    if (!this.running) {
      return;
    }

    const nowSeconds = timestampMs * 0.001;
    const rawDelta = Math.max(0, nowSeconds - this.current);

    this.delta = Math.min(rawDelta, MAX_DELTA_SECONDS);
    this.current = nowSeconds;
    this.elapsed = nowSeconds - this.start;

    this.emit('tick');

    if (this.running) {
      this.rafId = window.requestAnimationFrame(this._tick);
    }
  }

  /**
   * Halt the animation frame loop and clear listeners.
   */
  stop() {
    this.running = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.removeAllListeners();
  }
}
