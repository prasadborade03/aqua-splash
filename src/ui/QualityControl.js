/**
 * Manages the frosted-glass graphics quality preset toggle UI (`high` | `medium` | `low`)
 * and syncs user selection with `Experience.setQuality()`.
 */
export default class QualityControl {
  /**
   * @param {import('../experience/Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.container = document.querySelector('.quality-control');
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
   * Synchronize active button styling and `aria-pressed` state.
   * @param {string} activePreset
   */
  sync(activePreset) {
    for (const button of this.buttons) {
      const isActive = button.dataset.quality === activePreset;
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
