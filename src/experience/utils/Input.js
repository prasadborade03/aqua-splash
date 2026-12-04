const KEY_BINDINGS = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'backward',
  ArrowDown: 'backward',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  Space: 'boost',
};

/**
 * Tracks keyboard navigation state for WASD, Arrow keys, and Shift / Space boost.
 */
export default class Input {
  constructor() {
    this.forward = false;
    this.backward = false;
    this.left = false;
    this.right = false;
    this.boost = false;
    this.paused = false;

    /** @type {Set<string>} */
    this._activeCodes = new Set();
    /** @type {Set<string>} */
    this._virtualControls = new Set();

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this._handleBlur.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  /**
   * Pause or resume keyboard sailing input, clearing active keys when paused.
   * @param {boolean} paused
   */
  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) {
      this._activeCodes.clear();
      this._virtualControls.clear();
      this._syncFlags();
    }
  }

  /**
   * Press or release an on-screen touch control action.
   * @param {'forward'|'backward'|'left'|'right'|'boost'} action
   * @param {boolean} isPressed
   */
  setVirtualControl(action, isPressed) {
    if (!action) return;
    if (isPressed) {
      if (this.paused) return;
      this._virtualControls.add(action);
    } else {
      this._virtualControls.delete(action);
    }
    this._syncFlags();
  }

  /**
   * Return whether keyboard sailing input is currently paused.
   * @returns {boolean}
   */
  isPaused() {
    return this.paused;
  }

  /**
   * Normalized longitudinal input in [-1, 1] (`+1` forward, `-1` backward).
   * @returns {number}
   */
  get throttle() {
    return (this.forward ? 1 : 0) - (this.backward ? 1 : 0);
  }

  /**
   * Normalized lateral input in [-1, 1] (`+1` right, `-1` left).
   * @returns {number}
   */
  get steer() {
    return (this.right ? 1 : 0) - (this.left ? 1 : 0);
  }

  /**
   * Recompute directional booleans from the set of held keys.
   * @private
   */
  _syncFlags() {
    const virtual = this._virtualControls;
    this.forward =
      this._activeCodes.has('KeyW') ||
      this._activeCodes.has('ArrowUp') ||
      virtual.has('forward');
    this.backward =
      this._activeCodes.has('KeyS') ||
      this._activeCodes.has('ArrowDown') ||
      virtual.has('backward');
    this.left =
      this._activeCodes.has('KeyA') ||
      this._activeCodes.has('ArrowLeft') ||
      virtual.has('left');
    this.right =
      this._activeCodes.has('KeyD') ||
      this._activeCodes.has('ArrowRight') ||
      virtual.has('right');
    this.boost =
      this._activeCodes.has('ShiftLeft') ||
      this._activeCodes.has('ShiftRight') ||
      this._activeCodes.has('Space') ||
      virtual.has('boost');
  }

  /**
   * @param {KeyboardEvent} event
   * @private
   */
  _handleKeyDown(event) {
    if (this.paused) {
      return;
    }

    if (event.code in KEY_BINDINGS) {
      if (event.code === 'Space') {
        event.preventDefault();
      }
      this._activeCodes.add(event.code);
      this._syncFlags();
    }
  }

  /**
   * @param {KeyboardEvent} event
   * @private
   */
  _handleKeyUp(event) {
    if (event.code in KEY_BINDINGS) {
      this._activeCodes.delete(event.code);
      this._syncFlags();
    }
  }

  /**
   * Reset all inputs if the window loses focus to avoid stuck keys.
   * @private
   */
  _handleBlur() {
    this._activeCodes.clear();
    this._virtualControls.clear();
    this._syncFlags();
  }

  /**
   * Remove keyboard and focus listeners.
   */
  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this._activeCodes.clear();
    this._virtualControls.clear();
    this._syncFlags();
  }
}
