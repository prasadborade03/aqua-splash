/**
 * Lightweight event emitter for decoupled internal communication.
 */
export default class EventEmitter {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
  }

  /**
   * Register a callback for an event name.
   * @param {string} event
   * @param {Function} callback
   * @returns {this}
   */
  on(event, callback) {
    if (typeof event !== 'string' || typeof callback !== 'function') {
      return this;
    }

    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }

    this.listeners.get(event).add(callback);
    return this;
  }

  /**
   * Unregister a callback (or all callbacks when omitted) for an event name.
   * @param {string} event
   * @param {Function} [callback]
   * @returns {this}
   */
  off(event, callback) {
    const callbacks = this.listeners.get(event);
    if (!callbacks) {
      return this;
    }

    if (typeof callback === 'function') {
      callbacks.delete(callback);
      if (callbacks.size === 0) {
        this.listeners.delete(event);
      }
    } else {
      this.listeners.delete(event);
    }

    return this;
  }

  /**
   * Emit an event, invoking all registered callbacks with the provided arguments.
   * @param {string} event
   * @param {...*} args
   * @returns {boolean}
   */
  emit(event, ...args) {
    const callbacks = this.listeners.get(event);
    if (!callbacks || callbacks.size === 0) {
      return false;
    }

    for (const callback of [...callbacks]) {
      callback(...args);
    }

    return true;
  }

  /**
   * Remove all registered event listeners.
   */
  removeAllListeners() {
    this.listeners.clear();
  }
}
