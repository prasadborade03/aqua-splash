import QualityControl from './QualityControl.js';

const MODAL_TRANSITION_MS = 260;

const SOURCE_LABELS = Object.freeze({
  unsplash: 'Unsplash',
  wikimedia: 'Wikimedia Commons',
  openverse: 'Openverse',
  pexels: 'Pexels',
  pixabay: 'Pixabay',
  local: 'Aqua Archive',
});

/**
 * Format a source identifier into a readable attribution name.
 * @param {string | undefined | null} source
 * @returns {string}
 */
function formatSourceLabel(source) {
  const key = String(source || '').trim().toLowerCase();
  if (!key) {
    return 'Aqua Archive';
  }
  return SOURCE_LABELS[key] || `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

/**
 * Validate that a sourceUrl uses an http/https scheme before assigning it to an anchor.
 * @param {string | undefined | null} rawUrl
 * @returns {string}
 */
function sanitizeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return '';
  }
  const trimmed = rawUrl.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

/**
 * Coordinates the Aqua Splash HTML overlay HUD,
 * quality preset control, and 2D card inspection modal.
 */
export default class OverlayUI {
  /**
   * @param {import('../experience/Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.qualityControl = new QualityControl(experience);

    this.modal = document.querySelector('.card-modal');
    this.modalBackdrop = document.querySelector('.card-modal__backdrop');
    this.modalFrame = document.querySelector('.card-modal__frame');
    this.modalImage = document.querySelector('.card-modal__image');
    this.modalTitle = document.querySelector('.card-modal__title');
    this.modalCredit = document.querySelector('.card-modal__credit');
    this.modalBadge = document.querySelector('.card-modal__badge');
    this.modalSwatch = document.querySelector('.card-modal__swatch');
    this.modalBadgeText = document.querySelector('.card-modal__badge-text');

    this.isModalOpen = false;
    this._hideTimerId = null;
    this._openRafId = null;
    this._modalLoadToken = 0;

    this._onBackdropClick = this._handleBackdropClick.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);

    this.modalBackdrop?.addEventListener('click', this._onBackdropClick);
    window.addEventListener('keydown', this._onKeyDown);
  }

  /**
   * Open the centered 2D card modal with immediate cached thumbnail preview and
   * progressive swap to the 1200px full WebP URL once loaded.
   * @param {{ title?: string, photographer?: string, license?: string, source?: string, sourceUrl?: string, hueHex?: string, imageSrc?: string, thumbSrc?: string }} payload
   */
  showCardModal(payload = {}) {
    if (!this.modal) return;

    const {
      title = 'Aqua Wonder',
      photographer = 'Aqua Splash Archive',
      license = 'Curated Aqua Archive',
      source = 'local',
      sourceUrl = '',
      hueHex = '#85CED1',
      imageSrc = '',
      thumbSrc = '',
      aspect = 4 / 3,
      is3DPreview = false,
    } = payload;

    this._clearTimers();
    this._modalLoadToken += 1;
    const loadToken = this._modalLoadToken;

    this.modal.classList.toggle('is-3d-preview', Boolean(is3DPreview));

    if (this.modalFrame && !is3DPreview) {
      this.modalFrame.style.aspectRatio = String(
        Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3
      );
    }

    if (this.modalTitle) this.modalTitle.textContent = title;
    if (this.modalCredit) {
      this._renderModalCredit(photographer, source, sourceUrl);
    }
    if (this.modalSwatch) {
      this.modalSwatch.style.backgroundColor = hueHex;
    }
    const hexLabel = String(hueHex || '#85CED1').toUpperCase();
    if (this.modalBadgeText) {
      this.modalBadgeText.textContent = hexLabel;
    } else if (this.modalBadge) {
      this.modalBadge.textContent = hexLabel;
    }

    if (this.modalImage && !is3DPreview) {
      this.modalImage.alt = title;
      if (thumbSrc && imageSrc && thumbSrc !== imageSrc && typeof Image !== 'undefined') {
        this.modalImage.src = thumbSrc;
        const fullLoader = new Image();
        fullLoader.crossOrigin = 'anonymous';
        fullLoader.decoding = 'async';
        fullLoader.onload = () => {
          if (
            this.isModalOpen &&
            this._modalLoadToken === loadToken &&
            this.modalImage
          ) {
            this.modalImage.src = imageSrc;
          }
        };
        fullLoader.src = imageSrc;
      } else {
        this.modalImage.src = imageSrc || thumbSrc;
      }
    }

    this.modal.hidden = false;
    this.isModalOpen = true;

    this._openRafId = requestAnimationFrame(() => {
      this._openRafId = null;
      if (!this.modal || !this.isModalOpen) return;
      this.modal.classList.add('is-open');
    });
  }

  /**
   * Close the 2D card modal and optionally notify Experience to flip the card back to water.
   * @param {boolean} [notifyExperience=true]
   */
  hideCardModal(notifyExperience = true) {
    if (!this.modal || !this.isModalOpen) return;

    this.isModalOpen = false;
    this._modalLoadToken += 1;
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
    }
  }

  /**
   * Render a subtle photographer credit (`Photo by {author} on {source}`) with a
   * clickable attribution link when `sourceUrl` is available.
   * @param {string} photographer
   * @param {string} source
   * @param {string} sourceUrl
   * @private
   */
  _renderModalCredit(photographer, source, sourceUrl) {
    if (!this.modalCredit) return;

    this.modalCredit.textContent = '';
    const author = String(photographer || '').trim();
    if (!author) return;

    const safeUrl = sanitizeHttpUrl(sourceUrl);
    const sourceLabel = formatSourceLabel(source);
    const creditText = source && source !== 'local'
      ? `Photo by ${author} on ${sourceLabel}`
      : `Photo by ${author}`;

    if (safeUrl) {
      const link = document.createElement('a');
      link.className = 'card-modal__credit-link';
      link.href = safeUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = creditText;
      this.modalCredit.appendChild(link);
    } else {
      this.modalCredit.textContent = creditText;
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
    this.modalBackdrop?.removeEventListener('click', this._onBackdropClick);
    window.removeEventListener('keydown', this._onKeyDown);

    this.qualityControl?.destroy?.();
    this.qualityControl = null;
    this.experience = null;
  }
}
