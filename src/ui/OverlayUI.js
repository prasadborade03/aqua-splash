import QualityControl from './QualityControl.js';

const MODAL_TRANSITION_MS = 260;

/**
 * Coordinates the Aqua Splash HTML overlay HUD, landing welcome screen,
 * quality preset control, and 2D card inspection modal.
 */
export default class OverlayUI {
  /**
   * @param {import('../experience/Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.qualityControl = new QualityControl(experience);

    this.landing = document.querySelector('.landing');
    this.startButton = document.querySelector('[data-start-sail]');
    this.modal = document.querySelector('.card-modal');
    this.modalBackdrop = document.querySelector('.card-modal__backdrop');
    this.modalCloseButton = document.querySelector('.card-modal__close');
    this.modalImage = document.querySelector('.card-modal__image');
    this.modalTitle = document.querySelector('.card-modal__title');
    this.modalCredit = document.querySelector('.card-modal__credit');
    this.modalBadge = document.querySelector('.card-modal__badge');
    this.modalSwatch = document.querySelector('.card-modal__swatch');
    this.modalBadgeText = document.querySelector('.card-modal__badge-text');

    this.isLandingOpen = Boolean(
      this.landing && !this.landing.classList.contains('is-hidden')
    );
    this.isModalOpen = false;
    this._hideTimerId = null;
    this._openRafId = null;

    this._onStartClick = this._handleStartClick.bind(this);
    this._onCloseClick = this._handleCloseClick.bind(this);
    this._onBackdropClick = this._handleBackdropClick.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);

    this.startButton?.addEventListener('click', this._onStartClick);
    this.modalCloseButton?.addEventListener('click', this._onCloseClick);
    this.modalBackdrop?.addEventListener('click', this._onBackdropClick);
    window.addEventListener('keydown', this._onKeyDown);
  }

  /**
   * Dismiss the landing title overlay and start the sailing experience.
   */
  hideLanding() {
    if (!this.isLandingOpen) return;
    this.isLandingOpen = false;

    if (this.landing) {
      this.landing.classList.add('is-hidden');
      this.landing.setAttribute('aria-hidden', 'true');
    }

    this.experience?.start?.();
  }

  /**
   * Open the centered 2D card modal with high-resolution artwork and metadata.
   * @param {{ title?: string, photographer?: string, license?: string, hueHex?: string, imageSrc?: string }} payload
   */
  showCardModal(payload = {}) {
    if (!this.modal) return;

    const {
      title = 'Aqua Wonder',
      photographer = 'Aqua Splash Archive',
      license = 'Curated Aqua Archive',
      hueHex = '#85CED1',
      imageSrc = '',
    } = payload;

    this._clearTimers();

    if (this.modalTitle) this.modalTitle.textContent = title;
    if (this.modalCredit) {
      this.modalCredit.textContent = photographer ? `By ${photographer}` : '';
    }
    if (this.modalSwatch) {
      this.modalSwatch.style.backgroundColor = hueHex;
    }
    if (this.modalBadgeText) {
      this.modalBadgeText.textContent = [hueHex, license]
        .filter(Boolean)
        .join(' · ');
    } else if (this.modalBadge) {
      this.modalBadge.textContent = [hueHex, license].filter(Boolean).join(' · ');
    }

    if (this.modalImage) {
      this.modalImage.src = imageSrc;
      this.modalImage.alt = title;
    }

    this.modal.hidden = false;
    this.isModalOpen = true;

    this._openRafId = requestAnimationFrame(() => {
      this._openRafId = null;
      if (!this.modal || !this.isModalOpen) return;
      this.modal.classList.add('is-open');
      this.modalCloseButton?.focus?.({ preventScroll: true });
    });
  }

  /**
   * Close the 2D card modal and optionally notify Experience to flip the card back to water.
   * @param {boolean} [notifyExperience=true]
   */
  hideCardModal(notifyExperience = true) {
    if (!this.modal || !this.isModalOpen) return;

    this.isModalOpen = false;
    this._clearTimers();
    this.modal.classList.remove('is-open');

    if (notifyExperience) {
      this.experience?.closeCard?.();
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    if (prefersReducedMotion) {
      this.modal.hidden = true;
      return;
    }

    this._hideTimerId = setTimeout(() => {
      this._hideTimerId = null;
      if (this.modal && !this.isModalOpen) {
        this.modal.hidden = true;
      }
    }, MODAL_TRANSITION_MS);
  }

  _handleStartClick() {
    this.hideLanding();
  }

  _handleCloseClick() {
    this.hideCardModal(true);
  }

  _handleBackdropClick() {
    this.hideCardModal(true);
  }

  /**
   * @param {KeyboardEvent} event
   */
  _handleKeyDown(event) {
    if (event.key === 'Escape' && this.isModalOpen) {
      event.preventDefault();
      this.hideCardModal(true);
      return;
    }

    if (event.key === 'Enter' && this.isLandingOpen && !this.isModalOpen) {
      event.preventDefault();
      this.hideLanding();
    }
  }

  _clearTimers() {
    if (this._hideTimerId !== null) {
      clearTimeout(this._hideTimerId);
      this._hideTimerId = null;
    }
    if (this._openRafId !== null) {
      cancelAnimationFrame(this._openRafId);
      this._openRafId = null;
    }
  }

  /**
   * Clean up event listeners, timers, and child UI controls.
   */
  destroy() {
    this._clearTimers();
    this.startButton?.removeEventListener('click', this._onStartClick);
    this.modalCloseButton?.removeEventListener('click', this._onCloseClick);
    this.modalBackdrop?.removeEventListener('click', this._onBackdropClick);
    window.removeEventListener('keydown', this._onKeyDown);

    this.qualityControl?.destroy?.();
    this.qualityControl = null;
    this.experience = null;
  }
}
