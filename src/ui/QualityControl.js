const QUALITY_INDEX = Object.freeze({
  low: 0,
  medium: 1,
  high: 2,
});

/**
 * Manages the segmented sliding-pill graphics quality toggle UI (`low` | `medium` | `high`)
 * embedded inside the About card and syncs user selection with `Experience.setQuality()`.
 */
export default class QualityControl {
  /**
   * @param {import('../experience/Experience.js').default} experience
   * @param {HTMLElement | null} [container]
   */
  constructor(experience, container = null) {
    this.experience = experience;
    this.container =
      container ||
      (typeof document !== 'undefined'
        ? document.querySelector('.quality-control')
        : null);
    this.buttons = this.container
      ? Array.from(this.container.querySelectorAll('[data-quality]'))
      : [];

    this._onClick = this._handleClick.bind(this);

    for (const button of this.buttons) {
      button.addEventListener('click', this._onClick);
    }

    const initialPreset = this.experience?.getQuality?.() || 'high';
    this.sync(initialPreset);
  }

  /**
   * Synchronize active button styling, `aria-pressed` state, and sliding pill index.
   * @param {string} activePreset
   */
  sync(activePreset) {
    const normalized = String(activePreset || 'high').toLowerCase();
    const index = Object.prototype.hasOwnProperty.call(QUALITY_INDEX, normalized)
      ? QUALITY_INDEX[normalized]
      : QUALITY_INDEX.high;

    if (this.container) {
      this.container.style.setProperty('--quality-index', String(index));
      this.container.dataset.activeQuality = normalized;
    }

    for (const button of this.buttons) {
      const isActive = button.dataset.quality === normalized;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    }
  }

  /**
   * @param {MouseEvent} event
   */
  _handleClick(event) {
    const button = event.currentTarget;
    const preset = button?.dataset?.quality;
    if (!preset) return;

    this.experience?.setQuality?.(preset);
    const resolvedPreset = this.experience?.getQuality?.() || preset;
    this.sync(resolvedPreset);
  }

  /**
   * Remove DOM event listeners.
   */
  destroy() {
    for (const button of this.buttons) {
      button.removeEventListener('click', this._onClick);
    }
    this.buttons = [];
    this.container = null;
    this.experience = null;
  }
}
