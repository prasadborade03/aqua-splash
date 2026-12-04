import QualityControl from './QualityControl.js';
import { renderHighResCardDataUrl } from '../experience/world/cards/ProceduralCardTextures.js';
import { formatCategoryLabel } from '../services/ImageCatalogService.js';

const MODAL_TRANSITION_MS = 280;
const MOBILE_INTRO_MAX_WIDTH = 768;
const MOBILE_INTRO_DURATION_MS = 5000;
const MOBILE_INTRO_HIDE_MS = 280;
const MOBILE_INTRO_LOADER_TIMEOUT_MS = 9000;
const SCROLL_LOAD_THRESHOLD_PX = 520;
const SPARSE_CATEGORY_MIN_CARDS = 12;
const MAX_AUTO_FILL_BATCHES = 6;

const SOURCE_LABELS = Object.freeze({
  openverse: 'Openverse',
  wikimedia: 'Wikimedia Commons',
  met: 'The Met Museum',
  nasa: 'NASA Image Library',
  unsplash: 'Unsplash',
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
 * Format descriptive image alt text required for SEO & accessibility.
 * @param {string | undefined | null} title
 * @param {string | undefined | null} category
 * @returns {string}
 */
function formatArtworkAlt(title, category) {
  const titleText = String(title || 'Aqua Splash artwork').trim() || 'Aqua Splash artwork';
  const categoryText = String(category || '').trim() || 'Aqua Archive';
  return `${titleText} — ${categoryText} curated in Aqua Splash (#85CED1)`;
}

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
 * Schedule a frame callback with a setTimeout fallback for non-browser test environments.
 * @param {() => void} callback
 * @returns {{ id: number | ReturnType<typeof setTimeout>, isRaf: boolean }}
 */
function scheduleFrame(callback) {
  if (typeof requestAnimationFrame === 'function') {
    return { id: requestAnimationFrame(callback), isRaf: true };
  }
  return { id: setTimeout(callback, 0), isRaf: false };
}

/**
 * Cancel a scheduled frame callback created by `scheduleFrame`.
 * @param {{ id: number | ReturnType<typeof setTimeout>, isRaf: boolean } | null} handle
 */
function cancelScheduledFrame(handle) {
  if (!handle) return;
  if (handle.isRaf && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(handle.id);
  } else {
    clearTimeout(handle.id);
  }
}

/**
 * Coordinates the Aqua Splash HTML overlay HUD, About & Graphics Quality card,
 * full-screen Pinterest-style gallery modal, 2D/3D card inspection views, and
 * strict localhost-dev-only Admin Dataset Manager.
 */
export default class OverlayUI {
  /**
   * @param {import('../experience/Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.qualityControl = new QualityControl(experience);

    // Detail / 3D-caption modal elements
    this.modal = document.querySelector('.card-modal');
    this.modalBackdrop = document.querySelector('.card-modal__backdrop');
    this.modalCloseButton = document.querySelector('.card-modal__close');
    this.modalFrame = document.querySelector('.card-modal__frame');
    this.modalImage = document.querySelector('.card-modal__image');
    this.modalTitle = document.querySelector('.card-modal__title');
    this.modalCredit = document.querySelector('.card-modal__credit');
    this.modalCategory = document.querySelector('.card-modal__category');
    this.modalBadge = document.querySelector('.card-modal__badge');
    this.modalSwatch = document.querySelector('.card-modal__swatch');
    this.modalBadgeText = document.querySelector('.card-modal__badge-text');

    // Gallery trigger & full-screen masonry modal elements
    this.galleryTrigger = document.querySelector('.gallery-trigger');
    this.galleryModal = document.querySelector('.gallery-modal');
    this.galleryCloseButton = document.querySelector('.gallery-modal__close');
    this.galleryCount = document.querySelector('.gallery-modal__count');
    this.galleryFilters = document.querySelector('.gallery-modal__filters');
    this.galleryScroll = document.querySelector('.gallery-modal__scroll');
    this.galleryMasonry = document.querySelector('.gallery-modal__masonry');
    this.galleryStatus = document.querySelector('.gallery-modal__status');

    // About pill & single scrollable card modal elements
    this.aboutTrigger = document.querySelector('.about-trigger');
    this.aboutModal = document.querySelector('.about-modal');
    this.aboutBackdrop = document.querySelector('.about-modal__backdrop');
    this.aboutCloseButton = document.querySelector('.about-modal__close');
    this.aboutCard = document.querySelector('.about-modal__card');
    this.aboutHexCopy = document.querySelector('.about-modal__hex');
    this.aboutKeycaps = Array.from(
      document.querySelectorAll('[data-about-key]')
    );
    this.pantoneTrigger = document.querySelector('.pantone-card');

    // Mobile-only intro notice & on-screen touch sailing controls
    this.mobileIntroModal = document.querySelector('.mobile-intro-modal');
    this.mobileIntroBackdrop = document.querySelector(
      '.mobile-intro-modal__backdrop'
    );
    this.mobileIntroClose = document.querySelector(
      '.mobile-intro-modal__close'
    );
    this.touchControlButtons = Array.from(
      document.querySelectorAll('[data-control]')
    );
    this.mobileJoystick = document.querySelector('.touch-controls__joystick');
    this.mobileJoystickKnob = document.querySelector(
      '.touch-controls__joystick-knob'
    );
    this._joystickPointerId = null;
    this._joystickActions = {
      forward: false,
      backward: false,
      left: false,
      right: false,
    };
    this.isMobileIntroOpen = false;
    this._mobileIntroTimerId = null;
    this._mobileIntroHideTimerId = null;
    this._mobileIntroWaitId = null;
    this._mobileIntroObserver = null;

    this.isModalOpen = false;
    this._isGalleryDetail = false;
    this._hideTimerId = null;
    this._openFrameHandle = null;
    this._modalLoadToken = 0;

    this.isGalleryOpen = false;
    this._activeCategory = 'All';
    this._renderedEntryIds = new Set();
    this._galleryRenderToken = 0;
    this._scrollLoadInFlight = false;
    this._autoFillInFlight = false;
    this._galleryHideTimerId = null;
    this._galleryOpenFrameHandle = null;
    this._fallbackDataUrlCache = new Map();

    this.isAboutOpen = false;
    this._aboutHideTimerId = null;
    this._aboutOpenFrameHandle = null;
    this._aboutHexTimerId = null;
    this._destroyed = false;

    this._onBackdropClick = this._handleBackdropClick.bind(this);
    this._onModalCloseClick = this._handleModalCloseClick.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onGalleryTriggerClick = this._handleGalleryTriggerClick.bind(this);
    this._onGalleryCloseClick = this._handleGalleryCloseClick.bind(this);
    this._onGalleryScroll = this._handleGalleryScroll.bind(this);
    this._onAboutTriggerClick = this._handleAboutTriggerClick.bind(this);
    this._onAboutBackdropClick = this._handleAboutBackdropClick.bind(this);
    this._onAboutCloseClick = this._handleAboutCloseClick.bind(this);
    this._onPantoneTriggerKeyDown = this._handlePantoneTriggerKeyDown.bind(this);
    this._onAboutHexCopyClick = this._handleAboutHexCopyClick.bind(this);
    this._onAboutKeyPress = this._handleAboutKeyPress.bind(this);
    this._onAboutKeyRelease = this._handleAboutKeyRelease.bind(this);
    this._onAboutKeycapClick = this._handleAboutKeycapClick.bind(this);
    this._onCatalogReady = this._handleCatalogReady.bind(this);
    this._onCatalogUpdate = this._handleCatalogUpdate.bind(this);
    this._onMobileIntroClose = this._handleMobileIntroClose.bind(this);
    this._onTouchControlDown = this._handleTouchControlDown.bind(this);
    this._onTouchControlUp = this._handleTouchControlUp.bind(this);
    this._onJoystickDown = this._handleJoystickDown.bind(this);
    this._onJoystickMove = this._handleJoystickMove.bind(this);
    this._onJoystickUp = this._handleJoystickUp.bind(this);

    this.modalBackdrop?.addEventListener('click', this._onBackdropClick);
    this.modalCloseButton?.addEventListener('click', this._onModalCloseClick);
    this.galleryTrigger?.addEventListener('click', this._onGalleryTriggerClick);
    this.galleryCloseButton?.addEventListener('click', this._onGalleryCloseClick);
    this.galleryScroll?.addEventListener('scroll', this._onGalleryScroll, {
      passive: true,
    });
    this.aboutTrigger?.addEventListener('click', this._onAboutTriggerClick);
    this.aboutBackdrop?.addEventListener('click', this._onAboutBackdropClick);
    this.aboutCloseButton?.addEventListener('click', this._onAboutCloseClick);
    this.pantoneTrigger?.addEventListener('click', this._onAboutTriggerClick);
    this.pantoneTrigger?.addEventListener(
      'keydown',
      this._onPantoneTriggerKeyDown
    );
    this.aboutHexCopy?.addEventListener('click', this._onAboutHexCopyClick);
    for (const cap of this.aboutKeycaps) {
      cap.addEventListener('click', this._onAboutKeycapClick);
    }
    this.mobileIntroBackdrop?.addEventListener('click', this._onMobileIntroClose);
    this.mobileIntroClose?.addEventListener('click', this._onMobileIntroClose);
    for (const button of this.touchControlButtons) {
      button.addEventListener('pointerdown', this._onTouchControlDown);
      button.addEventListener('pointerup', this._onTouchControlUp);
      button.addEventListener('pointercancel', this._onTouchControlUp);
      button.addEventListener('pointerleave', this._onTouchControlUp);
    }
    this.mobileJoystick?.addEventListener('pointerdown', this._onJoystickDown);
    this.mobileJoystick?.addEventListener('pointermove', this._onJoystickMove);
    this.mobileJoystick?.addEventListener('pointerup', this._onJoystickUp);
    this.mobileJoystick?.addEventListener(
      'pointercancel',
      this._onJoystickUp
    );

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keydown', this._onAboutKeyPress);
      window.addEventListener('keyup', this._onAboutKeyRelease);
    }

    this.experience?.imageCatalog?.on?.('catalog:ready', this._onCatalogReady);
    this.experience?.imageCatalog?.on?.('catalog:updated', this._onCatalogUpdate);

    // Strict local-only Admin isolation: Vite dead-code eliminates this block in production builds.
    this.adminModal = null;
    this.adminTrigger = null;
    this._adminTopActionsWrap = null;
    this._onAdminTriggerClick = null;

    if (
      import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1')
    ) {
      const isAdminQuery =
        new URLSearchParams(window.location.search).get('admin') === '1';
      let adminModalPromise = null;
      const loadAdminModal = () => {
        if (!adminModalPromise) {
          adminModalPromise = import('./AdminDatasetModal.js').then(
            ({ default: AdminDatasetModal }) => {
              if (this._destroyed) return null;
              this.adminModal = new AdminDatasetModal(this.experience);
              return this.adminModal;
            }
          );
        }
        return adminModalPromise;
      };

      this._onAdminTriggerClick = async () => {
        const modal = await loadAdminModal();
        modal?.open?.();
      };

      if (this.galleryTrigger && typeof document !== 'undefined') {
        const parent = this.galleryTrigger.parentElement;
        const adminBtn = document.createElement('button');
        adminBtn.type = 'button';
        adminBtn.className = 'admin-trigger';
        adminBtn.textContent = 'Admin';
        adminBtn.title = 'Open Admin Dataset Manager';
        adminBtn.setAttribute('aria-label', 'Open Admin Dataset Manager');
        adminBtn.addEventListener('click', this._onAdminTriggerClick);

        if (parent) {
          const actionsWrap = document.createElement('div');
          actionsWrap.className = 'overlay__top-actions';
          parent.insertBefore(actionsWrap, this.galleryTrigger);
          actionsWrap.append(this.galleryTrigger, adminBtn);
          this._adminTopActionsWrap = actionsWrap;
        }
        this.adminTrigger = adminBtn;
      }

      if (isAdminQuery) {
        queueMicrotask(async () => {
          const modal = await loadAdminModal();
          modal?.open?.();
        });
      }
    }

    this._maybeShowMobileIntro();
  }

  /**
   * Show the mobile-only larger-screen notice on small viewports.
   * @private
   */
  _maybeShowMobileIntro() {
    if (this._destroyed || !this.mobileIntroModal) return;
    if (typeof window === 'undefined') return;

    const isMobile =
      window.innerWidth <= MOBILE_INTRO_MAX_WIDTH ||
      Boolean(window.matchMedia?.('(max-width: 768px)')?.matches);
    if (!isMobile) return;

    // Wait for the preloader to clear so the 5s ring is fully visible.
    const loader = document.getElementById('aqua-loader');
    if (!loader) {
      this.showMobileIntro();
      return;
    }

    this._mobileIntroObserver = new MutationObserver(() => {
      if (!document.getElementById('aqua-loader')) {
        this._stopMobileIntroWait();
        this.showMobileIntro();
      }
    });
    this._mobileIntroObserver.observe(document.body, { childList: true });

    this._mobileIntroWaitId = setTimeout(() => {
      this._mobileIntroWaitId = null;
      this._stopMobileIntroWait();
      this.showMobileIntro();
    }, MOBILE_INTRO_LOADER_TIMEOUT_MS);
  }

  /**
   * Stop waiting for the preloader before showing the mobile intro.
   * @private
   */
  _stopMobileIntroWait() {
    this._mobileIntroObserver?.disconnect();
    this._mobileIntroObserver = null;
    if (this._mobileIntroWaitId !== null) {
      clearTimeout(this._mobileIntroWaitId);
      this._mobileIntroWaitId = null;
    }
  }

  /**
   * Open the mobile intro notice, pause sailing input, and start the 5s auto-close.
   */
  showMobileIntro() {
    if (!this.mobileIntroModal || this.isMobileIntroOpen) return;

    this._clearMobileIntroTimers();
    this.isMobileIntroOpen = true;

    const modal = this.mobileIntroModal;
    modal.hidden = false;
    modal.removeAttribute('aria-hidden');
    // Force a frame so the entrance transition runs from the hidden state.
    void modal.offsetWidth;
    modal.classList.add('is-open');

    this.experience?.input?.setPaused?.(true);

    this._mobileIntroTimerId = setTimeout(() => {
      this._mobileIntroTimerId = null;
      this.closeMobileIntro();
    }, MOBILE_INTRO_DURATION_MS);
  }

  /**
   * Close the mobile intro notice and resume sailing input.
   */
  closeMobileIntro() {
    if (!this.mobileIntroModal || !this.isMobileIntroOpen) return;

    this.isMobileIntroOpen = false;
    this._clearMobileIntroTimers();

    const modal = this.mobileIntroModal;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');

    this.experience?.input?.setPaused?.(false);
    this.experience?.syncInputPaused?.();

    if (prefersReducedMotion()) {
      modal.hidden = true;
      return;
    }

    this._mobileIntroHideTimerId = setTimeout(() => {
      this._mobileIntroHideTimerId = null;
      if (!this.isMobileIntroOpen) {
        modal.hidden = true;
      }
    }, MOBILE_INTRO_HIDE_MS);
  }

  /**
   * @private
   */
  _clearMobileIntroTimers() {
    this._stopMobileIntroWait();
    if (this._mobileIntroTimerId !== null) {
      clearTimeout(this._mobileIntroTimerId);
      this._mobileIntroTimerId = null;
    }
    if (this._mobileIntroHideTimerId !== null) {
      clearTimeout(this._mobileIntroHideTimerId);
      this._mobileIntroHideTimerId = null;
    }
  }

  /**
   * Dismiss the mobile intro notice from a click or Escape press.
   * @private
   */
  _handleMobileIntroClose() {
    this.closeMobileIntro();
  }

  /**
   * Begin dragging the analog joystick knob.
   * @param {PointerEvent} event
   * @private
   */
  _handleJoystickDown(event) {
    if (this._joystickPointerId !== null) return;

    event.preventDefault();
    this._joystickPointerId = event.pointerId;

    if (this.mobileJoystick?.setPointerCapture) {
      try {
        this.mobileJoystick.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failures on synthetic or unsupported events.
      }
    }

    this.mobileJoystick?.classList.add('is-active');
    this._updateJoystick(event);
  }

  /**
   * Track the finger and translate it into sailing input.
   * @param {PointerEvent} event
   * @private
   */
  _handleJoystickMove(event) {
    if (event.pointerId !== this._joystickPointerId) return;
    event.preventDefault();
    this._updateJoystick(event);
  }

  /**
   * Release the joystick and let the knob spring back to center.
   * @param {PointerEvent} event
   * @private
   */
  _handleJoystickUp(event) {
    if (event.pointerId !== this._joystickPointerId) return;

    this._joystickPointerId = null;

    if (this.mobileJoystick?.hasPointerCapture?.(event.pointerId)) {
      try {
        this.mobileJoystick.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore capture release errors if pointer is already released.
      }
    }

    this._resetJoystick();
  }

  /**
   * Map the pointer offset from the joystick center onto the four sail actions.
   * @param {PointerEvent} event
   * @private
   */
  _updateJoystick(event) {
    const pad = this.mobileJoystick;
    const knob = this.mobileJoystickKnob;
    if (!pad || !knob) return;

    const rect = pad.getBoundingClientRect();
    if (rect.width <= 0) return;

    const maxTravel = rect.width * 0.29;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);

    const distance = Math.hypot(dx, dy);
    if (distance > maxTravel) {
      const scale = maxTravel / distance;
      dx *= scale;
      dy *= scale;
    }

    knob.style.transform = `translate(-50%, -50%) translate(${dx.toFixed(
      1
    )}px, ${dy.toFixed(1)}px)`;

    const nx = dx / maxTravel;
    const ny = dy / maxTravel;
    const deadZone = 0.22;
    const next = {
      forward: ny < -deadZone,
      backward: ny > deadZone,
      left: nx < -deadZone,
      right: nx > deadZone,
    };

    for (const action of ['forward', 'backward', 'left', 'right']) {
      if (next[action] === this._joystickActions[action]) continue;
      this._joystickActions[action] = next[action];
      this.experience?.input?.setVirtualControl?.(action, next[action]);
    }
  }

  /**
   * Clear joystick displacement and release any pressed sail actions.
   * @private
   */
  _resetJoystick() {
    this.mobileJoystick?.classList.remove('is-active');
    if (this.mobileJoystickKnob) {
      this.mobileJoystickKnob.style.transform = '';
    }

    for (const action of ['forward', 'backward', 'left', 'right']) {
      if (!this._joystickActions[action]) continue;
      this._joystickActions[action] = false;
      this.experience?.input?.setVirtualControl?.(action, false);
    }
  }

  /**
   * Hold a virtual sailing control while a touch button is pressed.
   * @param {PointerEvent} event
   * @private
   */
  _handleTouchControlDown(event) {
    const button = event.currentTarget;
    const action = button?.dataset?.control;
    if (!action) return;

    event.preventDefault();
    if (button.setPointerCapture) {
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failures on synthetic or unsupported events.
      }
    }
    button.classList.add('is-pressed');
    this.experience?.input?.setVirtualControl?.(action, true);
  }

  /**
   * Release a virtual sailing control when the touch ends or slides off.
   * @param {PointerEvent} event
   * @private
   */
  _handleTouchControlUp(event) {
    const button = event.currentTarget;
    const action = button?.dataset?.control;
    if (!action) return;

    if (button.hasPointerCapture?.(event.pointerId)) {
      try {
        button.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore capture release errors if pointer is already released.
      }
    }
    button.classList.remove('is-pressed');
    this.experience?.input?.setVirtualControl?.(action, false);
  }

  /**
   * Open the centered scrollable About & Graphics Quality card modal.
   */
  openAbout() {
    if (!this.aboutModal || this.isAboutOpen) return;

    if (this.adminModal?.isOpen) {
      this.adminModal.close();
    }
    if (this.isGalleryOpen) {
      this.closeGallery();
    }
    if (this.isModalOpen) {
      this.hideCardModal(false);
    }

    this._clearAboutTimers();
    this.isAboutOpen = true;
    this._syncAboutTriggerState(true);
    this.qualityControl?.sync?.(this.experience?.getQuality?.() || 'high');

    if (this.aboutCard) {
      this.aboutCard.scrollTop = 0;
    }

    this.aboutModal.hidden = false;
    if (prefersReducedMotion()) {
      this.aboutModal.classList.add('is-open');
      return;
    }

    // Trigger reflow once on open so CSS transition starts cleanly on the current frame.
    void this.aboutModal.offsetWidth;
    this.aboutModal.classList.add('is-open');
  }

  /**
   * Close the centered scrollable About card modal.
   */
  closeAbout() {
    if (!this.aboutModal || !this.isAboutOpen) return;

    this.isAboutOpen = false;
    this._clearAboutTimers();
    this._syncAboutTriggerState(false);
    this.aboutModal.classList.remove('is-open');

    if (prefersReducedMotion()) {
      this.aboutModal.hidden = true;
      return;
    }

    this._aboutHideTimerId = setTimeout(() => {
      this._aboutHideTimerId = null;
      if (this.aboutModal && !this.isAboutOpen) {
        this.aboutModal.hidden = true;
      }
    }, MODAL_TRANSITION_MS);
  }

  /**
   * Open the full-screen Pinterest-style masonry gallery overlay.
   */
  openGallery() {
    if (!this.galleryModal || this.isGalleryOpen) return;

    if (this.adminModal?.isOpen) {
      this.adminModal.close();
    }
    if (this.isAboutOpen) {
      this.closeAbout();
    }
    if (this.isModalOpen) {
      this.hideCardModal(false);
    }

    this._clearGalleryTimers();
    this.isGalleryOpen = true;
    this._galleryRenderToken += 1;
    this._syncGalleryTriggerState(true);

    this._renderGalleryFilters();
    this._resetAndRenderGalleryGrid();
    this._updateGalleryHeaderMeta();

    if (this.galleryScroll) {
      this.galleryScroll.scrollTop = 0;
    }

    this.galleryModal.hidden = false;
    if (prefersReducedMotion()) {
      this.galleryModal.classList.add('is-open');
    } else {
      this._galleryOpenFrameHandle = scheduleFrame(() => {
        this._galleryOpenFrameHandle = null;
        if (!this.galleryModal || !this.isGalleryOpen) return;
        this.galleryModal.classList.add('is-open');
      });
    }

    this._loadAllRemainingGalleryShards();
  }

  /**
   * Close the full-screen gallery overlay.
   */
  closeGallery() {
    if (!this.galleryModal || !this.isGalleryOpen) return;

    if (this.isModalOpen && this._isGalleryDetail) {
      this.hideCardModal(false);
    }

    this.isGalleryOpen = false;
    this._galleryRenderToken += 1;
    this._clearGalleryTimers();
    this._syncGalleryTriggerState(false);
    this.galleryModal.classList.remove('is-open');

    if (prefersReducedMotion()) {
      this.galleryModal.hidden = true;
      return;
    }

    this._galleryHideTimerId = setTimeout(() => {
      this._galleryHideTimerId = null;
      if (this.galleryModal && !this.isGalleryOpen) {
        this.galleryModal.hidden = true;
      }
    }, MODAL_TRANSITION_MS);
  }

  /**
   * Open the centered 2D detail modal or bottom 3D-preview caption bar.
   * @param {{ title?: string, photographer?: string, license?: string, source?: string, sourceUrl?: string, category?: string, hueHex?: string, imageSrc?: string, thumbSrc?: string, aspect?: number, is3DPreview?: boolean, isGalleryDetail?: boolean }} payload
   */
  showCardModal(payload = {}) {
    if (!this.modal) return;

    const {
      title = 'Aqua Wonder',
      photographer = 'Aqua Splash Archive',
      source = 'local',
      sourceUrl = '',
      category = '',
      hueHex = '#85CED1',
      imageSrc = '',
      thumbSrc = '',
      aspect = 4 / 3,
      is3DPreview = false,
      isGalleryDetail = false,
    } = payload;

    this._clearModalTimers();
    this._modalLoadToken += 1;
    const loadToken = this._modalLoadToken;
    const show3D = Boolean(is3DPreview);
    const showGalleryDetail = !show3D && Boolean(isGalleryDetail);
    this._isGalleryDetail = showGalleryDetail;

    this.modal.classList.toggle('is-3d-preview', show3D);
    this.modal.classList.toggle('is-gallery-detail', showGalleryDetail);

    if (this.modalCloseButton) {
      this.modalCloseButton.hidden = show3D;
    }

    if (this.modalFrame && !show3D) {
      this.modalFrame.style.aspectRatio = showGalleryDetail
        ? ''
        : String(Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3);
    }

    if (this.modalTitle) this.modalTitle.textContent = title;
    if (this.modalCredit) {
      this._renderModalCredit(photographer, source, sourceUrl);
    }

    const trimmedCategory = String(category || '').trim();
    if (this.modalCategory) {
      if (!show3D && trimmedCategory) {
        this.modalCategory.textContent = trimmedCategory;
        this.modalCategory.hidden = false;
      } else {
        this.modalCategory.textContent = '';
        this.modalCategory.hidden = true;
      }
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

    if (this.modalImage && !show3D) {
      this.modalImage.alt = formatArtworkAlt(title, trimmedCategory);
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

    if (prefersReducedMotion()) {
      this.modal.classList.add('is-open');
      return;
    }

    this._openFrameHandle = scheduleFrame(() => {
      this._openFrameHandle = null;
      if (!this.modal || !this.isModalOpen) return;
      this.modal.classList.add('is-open');
    });
  }

  /**
   * Close the 2D card modal and optionally notify Experience to flip the 3D card back to water.
   * @param {boolean} [notifyExperience=true]
   */
  hideCardModal(notifyExperience = true) {
    if (!this.modal || !this.isModalOpen) return;

    const shouldNotify = notifyExperience && !this._isGalleryDetail;
    this.isModalOpen = false;
    this._isGalleryDetail = false;
    this._modalLoadToken += 1;
    this._clearModalTimers();
    this.modal.classList.remove('is-open');

    if (shouldNotify) {
      this.experience?.closeCard?.();
    }

    if (prefersReducedMotion()) {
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
    this.hideCardModal(!this._isGalleryDetail);
  }

  _handleModalCloseClick() {
    this.hideCardModal(!this._isGalleryDetail);
  }

  _handleAboutTriggerClick() {
    if (this.experience?.toggleAbout) {
      this.experience.toggleAbout();
      return;
    }
    if (this.isAboutOpen) {
      this.closeAbout();
    } else {
      this.openAbout();
    }
  }

  _handleAboutBackdropClick() {
    if (this.experience?.closeAbout) {
      this.experience.closeAbout();
      return;
    }
    this.closeAbout();
  }

  _handleAboutCloseClick() {
    if (this.experience?.closeAbout) {
      this.experience.closeAbout();
      return;
    }
    this.closeAbout();
  }

  _handlePantoneTriggerKeyDown(event) {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') {
      return;
    }
    event.preventDefault();
    this._handleAboutTriggerClick();
  }

  /**
   * Copy the inline Aqua Splash hex value and show brief "Copied" feedback.
   * @private
   */
  async _handleAboutHexCopyClick() {
    const hex = this.aboutHexCopy?.dataset.copyHex || '#85CED1';
    let copied = false;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(hex);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      const field = document.createElement('textarea');
      field.value = hex;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      field.style.pointerEvents = 'none';
      document.body.appendChild(field);
      field.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      field.remove();
    }

    if (!copied || !this.aboutHexCopy) return;

    this.aboutHexCopy.classList.add('is-copied');
    if (this._aboutHexTimerId !== null) {
      clearTimeout(this._aboutHexTimerId);
    }
    this._aboutHexTimerId = setTimeout(() => {
      this._aboutHexTimerId = null;
      this.aboutHexCopy?.classList.remove('is-copied');
    }, 1400);
  }

  /**
   * Highlight a sculpted keycap while its key is held down in the About panel.
   * @param {KeyboardEvent} event
   * @private
   */
  _handleAboutKeyPress(event) {
    if (!this.isAboutOpen) return;
    const key = this._normalizeAboutKey(event);
    const cap = this.aboutKeycaps.find((el) => el.dataset.aboutKey === key);
    if (!cap) return;
    cap.classList.add('is-pressed');
    if (key === 'escape' || key === 'space') {
      event.preventDefault();
    }
  }

  /**
   * Map a keyboard event to the keycap legend it should depress.
   * @param {KeyboardEvent} event
   * @returns {string}
   * @private
   */
  _normalizeAboutKey(event) {
    const key = String(event.key || '').toLowerCase();
    const code = String(event.code || '').toLowerCase();

    if (
      key === ' ' ||
      key === 'space' ||
      key === 'spacebar' ||
      code === 'space'
    ) {
      return 'space';
    }
    if (key === 'shift' || code === 'shiftleft' || code === 'shiftright') {
      return 'shift';
    }
    if (!key || key === 'unidentified') {
      if (code === 'escape') return 'escape';
      if (code === 'space') return 'space';
      if (code === 'shiftleft' || code === 'shiftright') return 'shift';
    }
    return key;
  }

  /**
   * Release the keycap press state and close the panel once Esc is released.
   * @param {KeyboardEvent} event
   * @private
   */
  _handleAboutKeyRelease(event) {
    const key = this._normalizeAboutKey(event);
    const cap = this.aboutKeycaps.find((el) => el.dataset.aboutKey === key);
    cap?.classList.remove('is-pressed');
    if (key !== 'escape' || !this.isAboutOpen) return;

    if (this.experience?.closeAbout) {
      this.experience.closeAbout();
    } else {
      this.closeAbout();
    }
  }

  /**
   * Close the About panel when its on-screen Esc keycap is clicked.
   * @param {MouseEvent} event
   * @private
   */
  _handleAboutKeycapClick(event) {
    const cap = event.currentTarget;
    if (cap?.dataset.aboutKey !== 'escape') return;

    if (this.experience?.closeAbout) {
      this.experience.closeAbout();
    } else {
      this.closeAbout();
    }
  }

  _handleGalleryTriggerClick() {
    if (this.experience?.toggleGallery) {
      this.experience.toggleGallery();
      return;
    }
    if (this.isGalleryOpen) {
      this.closeGallery();
    } else {
      this.openGallery();
    }
  }

  _handleGalleryCloseClick() {
    if (this.experience?.closeGallery) {
      this.experience.closeGallery();
      return;
    }
    this.closeGallery();
  }

  /**
   * @param {KeyboardEvent} event
   */
  _handleKeyDown(event) {
    if (event.key !== 'Escape') return;

    if (this.isMobileIntroOpen) {
      event.preventDefault();
      this.closeMobileIntro();
      return;
    }

    if (this.isModalOpen) {
      event.preventDefault();
      this.hideCardModal(!this._isGalleryDetail);
      return;
    }

    if (this.isAboutOpen) {
      event.preventDefault();
      if (this.experience?.closeAbout) {
        this.experience.closeAbout();
      } else {
        this.closeAbout();
      }
      return;
    }

    if (this.isGalleryOpen) {
      event.preventDefault();
      if (this.experience?.closeGallery) {
        this.experience.closeGallery();
      } else {
        this.closeGallery();
      }
    }
  }

  /**
   * Sync aria-expanded and active styling on the top-right About pill.
   * @param {boolean} expanded
   * @private
   */
  _syncAboutTriggerState(expanded) {
    if (!this.aboutTrigger) return;
    this.aboutTrigger.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    this.aboutTrigger.classList.toggle('is-active', expanded);
    this.pantoneTrigger?.setAttribute(
      'aria-expanded',
      expanded ? 'true' : 'false'
    );
  }

  /**
   * Sync aria-expanded and active styling on the top-left gallery shortcut pill.
   * @param {boolean} expanded
   * @private
   */
  _syncGalleryTriggerState(expanded) {
    if (!this.galleryTrigger) return;
    this.galleryTrigger.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    this.galleryTrigger.classList.toggle('is-active', expanded);
  }

  /**
   * Build/update horizontally scrollable category filter pills (`All` + loaded categories).
   * @private
   */
  _renderGalleryFilters() {
    if (!this.galleryFilters) return;

    const catalog = this.experience?.imageCatalog;
    const rawCategories = catalog?.getCategories?.() || [];
    const categories = ['All'];
    for (let i = 0; i < rawCategories.length; i += 1) {
      const cat = String(rawCategories[i] || '').trim();
      if (cat && !categories.includes(cat)) {
        categories.push(cat);
      }
    }

    if (!categories.includes(this._activeCategory)) {
      this._activeCategory = 'All';
    }

    this.galleryFilters.textContent = '';
    for (let i = 0; i < categories.length; i += 1) {
      const cat = categories[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gallery-modal__filter';
      const isActive = cat === this._activeCategory;
      if (isActive) {
        btn.classList.add('is-active');
      }
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      btn.dataset.category = cat;
      btn.textContent = cat === 'All' ? 'All' : formatCategoryLabel(cat);
      btn.addEventListener('click', () => {
        this._selectCategory(cat);
      });
      this.galleryFilters.appendChild(btn);
    }
  }

  /**
   * Switch active category filter, re-render matching cards, and auto-fill sparse views.
   * @param {string} category
   * @private
   */
  _selectCategory(category) {
    const nextCategory = String(category || 'All').trim() || 'All';
    if (nextCategory === this._activeCategory) return;

    this._activeCategory = nextCategory;
    this._galleryRenderToken += 1;

    this._renderGalleryFilters();
    this._resetAndRenderGalleryGrid();
    this._updateGalleryHeaderMeta();

    if (this.galleryScroll) {
      this.galleryScroll.scrollTop = 0;
    }

    this._loadAllRemainingGalleryShards();
  }

  /**
   * Resolve thumbnail & full-resolution image URLs for a catalog entry,
   * using a cached procedural data URL fallback when `thumbUrl` is null.
   * @param {object} entry
   * @returns {{ thumbSrc: string, fullSrc: string }}
   * @private
   */
  _resolveEntrySources(entry) {
    if (entry?.thumbUrl || entry?.fullUrl) {
      const fullSrc = entry.fullUrl || entry.thumbUrl || '';
      const thumbSrc = entry.thumbUrl || fullSrc;
      return { thumbSrc, fullSrc };
    }

    const paletteIndex = entry?.paletteIndex ?? 0;
    if (this._fallbackDataUrlCache.has(paletteIndex)) {
      const cached = this._fallbackDataUrlCache.get(paletteIndex);
      return { thumbSrc: cached, fullSrc: cached };
    }

    let rendered = '';
    const catalog = this.experience?.imageCatalog;
    try {
      if (catalog?.getModalImageSources) {
        rendered = catalog.getModalImageSources(entry, renderHighResCardDataUrl).thumbSrc;
      }
      if (!rendered) {
        rendered = renderHighResCardDataUrl(paletteIndex);
      }
    } catch {
      const color = encodeURIComponent(entry?.hueHex || '#85CED1');
      rendered = `data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect width='100%25' height='100%25' fill='${color}'/%3E%3C/svg%3E`;
    }

    if (rendered) {
      this._fallbackDataUrlCache.set(paletteIndex, rendered);
    }
    return { thumbSrc: rendered, fullSrc: rendered };
  }

  /**
   * Check whether a catalog entry matches the currently selected category pill.
   * @param {object} entry
   * @returns {boolean}
   * @private
   */
  _entryMatchesActiveCategory(entry) {
    if (!entry) return false;
    if (this._activeCategory === 'All') return true;
    return String(entry.category || '').trim() === this._activeCategory;
  }

  /**
   * Build one uncropped masonry card DOM node for a catalog entry.
   * @param {object} entry
   * @returns {HTMLButtonElement}
   * @private
   */
  _createGalleryCardElement(entry) {
    const { thumbSrc, fullSrc } = this._resolveEntrySources(entry);
    const titleText =
      String(entry.title || 'Aqua Splash Horizon').trim() || 'Aqua Splash Horizon';
    const categoryLabel =
      String(entry.categoryLabel || formatCategoryLabel(entry.category || '')).trim() ||
      'Aqua Archive';

    const cardBtn = document.createElement('button');
    cardBtn.type = 'button';
    cardBtn.className = 'gallery-card';
    cardBtn.dataset.entryId = String(entry.id ?? '');
    cardBtn.setAttribute('aria-label', titleText);

    const img = document.createElement('img');
    img.className = 'gallery-card__image';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = formatArtworkAlt(titleText, categoryLabel);
    img.src = thumbSrc;

    cardBtn.appendChild(img);
    cardBtn.addEventListener('click', () => {
      this.showCardModal({
        title: titleText,
        photographer: entry.photographer || 'Aqua Splash Archive',
        license: entry.license || 'Curated Aqua Archive',
        source: entry.source || 'local',
        sourceUrl: entry.sourceUrl || '',
        category: categoryLabel,
        hueHex: entry.hueHex || '#85CED1',
        thumbSrc,
        imageSrc: fullSrc,
        is3DPreview: false,
        isGalleryDetail: true,
      });
    });

    return cardBtn;
  }

  /**
   * Clear and re-populate the masonry grid for the active category.
   * @private
   */
  _resetAndRenderGalleryGrid() {
    if (!this.galleryMasonry) return;
    this.galleryMasonry.textContent = '';
    this._renderedEntryIds.clear();
    this._appendMatchingGalleryCards();
  }

  /**
   * Incrementally append newly loaded entries matching the active category without
   * disturbing existing cards or scroll position.
   * @private
   */
  _appendMatchingGalleryCards() {
    if (!this.galleryMasonry) return;

    const entries = this.experience?.imageCatalog?.getAllEntries?.() || [];
    const fragment = document.createDocumentFragment();
    let added = 0;

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!entry || !this._entryMatchesActiveCategory(entry)) {
        continue;
      }
      const key = entry.id ?? `idx-${i}`;
      if (this._renderedEntryIds.has(key)) {
        continue;
      }
      this._renderedEntryIds.add(key);
      fragment.appendChild(this._createGalleryCardElement(entry));
      added += 1;
    }

    if (added > 0) {
      this.galleryMasonry.appendChild(fragment);
    }
  }

  /**
   * Update the loaded/total count badge and footer loading/empty status message.
   * @private
   */
  _updateGalleryHeaderMeta() {
    const catalog = this.experience?.imageCatalog;
    const allEntries = catalog?.getAllEntries?.() || [];
    const loadedCount = allEntries.length;
    const totalCount = Math.max(
      loadedCount,
      catalog?.getTotalCatalogCount?.() ?? loadedCount
    );
    const shownCount = this._renderedEntryIds.size;

    if (this.galleryCount) {
      if (this._activeCategory === 'All') {
        this.galleryCount.textContent = `${loadedCount} / ${totalCount} cards`;
      } else {
        this.galleryCount.textContent = `${shownCount} in ${formatCategoryLabel(this._activeCategory)} · ${loadedCount} / ${totalCount} loaded`;
      }
    }

    if (this.galleryStatus) {
      if (this._scrollLoadInFlight || this._autoFillInFlight) {
        this.galleryStatus.textContent = 'Loading more cards…';
        this.galleryStatus.hidden = false;
      } else if (shownCount === 0) {
        this.galleryStatus.textContent = 'No cards loaded in this category yet.';
        this.galleryStatus.hidden = false;
      } else {
        this.galleryStatus.textContent = '';
        this.galleryStatus.hidden = true;
      }
    }
  }

  /**
   * Load the next shard when scrolling near the bottom of the gallery container.
   * @private
   */
  _handleGalleryScroll() {
    if (!this.isGalleryOpen || !this.galleryScroll || this._scrollLoadInFlight) {
      return;
    }

    const { scrollTop, clientHeight, scrollHeight } = this.galleryScroll;
    if (scrollTop + clientHeight >= scrollHeight - SCROLL_LOAD_THRESHOLD_PX) {
      this._loadMoreFromScroll();
    }
  }

  /**
   * Fetch one incremental gallery shard and append matching cards.
   * @private
   */
  async _loadMoreFromScroll() {
    const catalog = this.experience?.imageCatalog;
    if (
      this._scrollLoadInFlight ||
      this._autoFillInFlight ||
      !catalog?.hasMoreGalleryShards?.() ||
      !catalog?.loadNextGalleryShard
    ) {
      return;
    }

    const token = this._galleryRenderToken;
    this._scrollLoadInFlight = true;
    this._updateGalleryHeaderMeta();

    try {
      await catalog.loadNextGalleryShard();
    } catch {
      // Fail quietly so scrolling stays responsive.
    } finally {
      this._scrollLoadInFlight = false;
      if (this.isGalleryOpen && this._galleryRenderToken === token) {
        this._renderGalleryFilters();
        this._appendMatchingGalleryCards();
        this._updateGalleryHeaderMeta();
      }
    }
  }

  /**
   * Auto-fetch up to `MAX_AUTO_FILL_BATCHES` shards when a filtered view has fewer
   * than `SPARSE_CATEGORY_MIN_CARDS` cards and more shards remain available.
   * @private
   */
  async _fillSparseCategory() {
    const catalog = this.experience?.imageCatalog;
    if (
      this._autoFillInFlight ||
      !this.isGalleryOpen ||
      !catalog?.hasMoreGalleryShards?.() ||
      !catalog?.loadNextGalleryShard
    ) {
      return;
    }

    if (this._renderedEntryIds.size >= SPARSE_CATEGORY_MIN_CARDS) {
      return;
    }

    const token = this._galleryRenderToken;
    this._autoFillInFlight = true;
    this._updateGalleryHeaderMeta();

    let batches = 0;
    try {
      while (
        this.isGalleryOpen &&
        this._galleryRenderToken === token &&
        this._renderedEntryIds.size < SPARSE_CATEGORY_MIN_CARDS &&
        catalog.hasMoreGalleryShards() &&
        batches < MAX_AUTO_FILL_BATCHES
      ) {
        batches += 1;
        const result = await catalog.loadNextGalleryShard();
        if (!this.isGalleryOpen || this._galleryRenderToken !== token) {
          break;
        }
        this._renderGalleryFilters();
        this._appendMatchingGalleryCards();
        this._updateGalleryHeaderMeta();
        if (!result?.hasMore) {
          break;
        }
      }
    } catch {
      // Ignore transient network errors during background category fill.
    } finally {
      this._autoFillInFlight = false;
      if (this.isGalleryOpen) {
        this._updateGalleryHeaderMeta();
      }
    }
  }

  /**
   * Load all remaining manifest shards whenever the gallery is opened so the grid
   * view and category pills show the complete dataset instead of only one shard.
   * @private
   */
  async _loadAllRemainingGalleryShards() {
    const catalog = this.experience?.imageCatalog;
    if (
      this._autoFillInFlight ||
      !this.isGalleryOpen ||
      !catalog?.hasMoreGalleryShards?.()
    ) {
      return;
    }

    if (typeof catalog.loadAllGalleryShards !== 'function') {
      await this._fillSparseCategory();
      return;
    }

    this._autoFillInFlight = true;
    this._updateGalleryHeaderMeta();

    try {
      await catalog.loadAllGalleryShards();
    } catch {
      // Ignore transient network errors; scroll/manual retry can still load shards.
    } finally {
      this._autoFillInFlight = false;
      if (this.isGalleryOpen) {
        this._renderGalleryFilters();
        this._appendMatchingGalleryCards();
        this._updateGalleryHeaderMeta();
      }
    }
  }

  /**
   * Reset and render the gallery once the initial remote/local manifest replaces
   * fallback entries, then fetch any remaining shards.
   * @private
   */
  _handleCatalogReady() {
    if (!this.isGalleryOpen) {
      return;
    }
    this._renderGalleryFilters();
    this._resetAndRenderGalleryGrid();
    this._updateGalleryHeaderMeta();
    this._loadAllRemainingGalleryShards();
  }

  /**
   * Sync filters, appended cards, and header counts whenever catalog shards arrive.
   * @private
   */
  _handleCatalogUpdate(payload) {
    if (!this.isGalleryOpen) {
      return;
    }
    this._renderGalleryFilters();
    if (payload?.removedCount > 0) {
      this._resetAndRenderGalleryGrid();
    } else {
      this._appendMatchingGalleryCards();
    }
    this._updateGalleryHeaderMeta();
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

  _clearModalTimers() {
    if (this._hideTimerId !== null) {
      clearTimeout(this._hideTimerId);
      this._hideTimerId = null;
    }
    cancelScheduledFrame(this._openFrameHandle);
    this._openFrameHandle = null;
  }

  _clearGalleryTimers() {
    if (this._galleryHideTimerId !== null) {
      clearTimeout(this._galleryHideTimerId);
      this._galleryHideTimerId = null;
    }
    cancelScheduledFrame(this._galleryOpenFrameHandle);
    this._galleryOpenFrameHandle = null;
  }

  _clearAboutTimers() {
    if (this._aboutHideTimerId !== null) {
      clearTimeout(this._aboutHideTimerId);
      this._aboutHideTimerId = null;
    }
    cancelScheduledFrame(this._aboutOpenFrameHandle);
    this._aboutOpenFrameHandle = null;

    for (const cap of this.aboutKeycaps) {
      cap.classList.remove('is-pressed');
    }
    this.aboutHexCopy?.classList.remove('is-copied');
  }

  /**
   * Clean up event listeners, timers, catalog subscriptions, and child UI controls.
   */
  destroy() {
    this._destroyed = true;
    this._clearModalTimers();
    this._clearGalleryTimers();
    this._clearAboutTimers();
    this._clearMobileIntroTimers();
    this._galleryRenderToken += 1;

    this.mobileIntroBackdrop?.removeEventListener(
      'click',
      this._onMobileIntroClose
    );
    this.mobileIntroClose?.removeEventListener(
      'click',
      this._onMobileIntroClose
    );
    this.mobileJoystick?.removeEventListener(
      'pointerdown',
      this._onJoystickDown
    );
    this.mobileJoystick?.removeEventListener(
      'pointermove',
      this._onJoystickMove
    );
    this.mobileJoystick?.removeEventListener('pointerup', this._onJoystickUp);
    this.mobileJoystick?.removeEventListener(
      'pointercancel',
      this._onJoystickUp
    );
    this._resetJoystick();
    this._joystickPointerId = null;
    for (const button of this.touchControlButtons) {
      button.removeEventListener('pointerdown', this._onTouchControlDown);
      button.removeEventListener('pointerup', this._onTouchControlUp);
      button.removeEventListener('pointercancel', this._onTouchControlUp);
      button.removeEventListener('pointerleave', this._onTouchControlUp);
      button.classList.remove('is-pressed');
    }
    this.touchControlButtons.length = 0;
    this.experience?.input?.setVirtualControl?.('forward', false);
    this.experience?.input?.setVirtualControl?.('backward', false);
    this.experience?.input?.setVirtualControl?.('left', false);
    this.experience?.input?.setVirtualControl?.('right', false);
    this.experience?.input?.setVirtualControl?.('boost', false);

    this.modalBackdrop?.removeEventListener('click', this._onBackdropClick);
    this.modalCloseButton?.removeEventListener('click', this._onModalCloseClick);
    this.galleryTrigger?.removeEventListener('click', this._onGalleryTriggerClick);
    this.galleryCloseButton?.removeEventListener('click', this._onGalleryCloseClick);
    this.galleryScroll?.removeEventListener('scroll', this._onGalleryScroll);
    this.aboutTrigger?.removeEventListener('click', this._onAboutTriggerClick);
    this.aboutBackdrop?.removeEventListener('click', this._onAboutBackdropClick);
    this.aboutCloseButton?.removeEventListener('click', this._onAboutCloseClick);
    this.aboutHexCopy?.removeEventListener('click', this._onAboutHexCopyClick);
    for (const cap of this.aboutKeycaps) {
      cap.removeEventListener('click', this._onAboutKeycapClick);
    }
    if (this._aboutHexTimerId !== null) {
      clearTimeout(this._aboutHexTimerId);
      this._aboutHexTimerId = null;
    }
    this.pantoneTrigger?.removeEventListener('click', this._onAboutTriggerClick);
    this.pantoneTrigger?.removeEventListener(
      'keydown',
      this._onPantoneTriggerKeyDown
    );
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keydown', this._onAboutKeyPress);
      window.removeEventListener('keyup', this._onAboutKeyRelease);
    }

    this.experience?.imageCatalog?.off?.('catalog:ready', this._onCatalogReady);
    this.experience?.imageCatalog?.off?.('catalog:updated', this._onCatalogUpdate);

    this._renderedEntryIds.clear();
    this._fallbackDataUrlCache.clear();

    if (this._onAdminTriggerClick) {
      this.adminTrigger?.removeEventListener('click', this._onAdminTriggerClick);
    }
    this.adminTrigger?.remove?.();
    this.adminTrigger = null;
    this.adminModal?.destroy?.();
    this.adminModal = null;

    this.qualityControl?.destroy?.();
    this.qualityControl = null;
    this.experience = null;
  }
}
