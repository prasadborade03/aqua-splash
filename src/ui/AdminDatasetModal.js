import { formatCategoryLabel } from '../services/ImageCatalogService.js';

const LOCAL_DEV_DATASET_BASE = '/__local-dataset';
const LOCAL_ADMIN_BASE = '/__local-admin';

/**
 * Check whether the runtime is Vite local development on localhost/127.0.0.1.
 * @returns {boolean}
 */
export function isDevEnvironment() {
  return Boolean(
    typeof import.meta !== 'undefined' &&
      import.meta.env &&
      import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1')
  );
}

/**
 * Check whether `?admin=1` is present in the current page URL.
 * @returns {boolean}
 */
export function hasAdminQueryFlag() {
  if (typeof window === 'undefined') {
    return false;
  }
  return new URLSearchParams(window.location.search).get('admin') === '1';
}

/**
 * Resolve a card's thumbnail URL for the local Admin grid against `/__local-dataset/`.
 * @param {object} item
 * @returns {string}
 */
function resolveAdminThumbUrl(item) {
  const raw = String(item?.thumbUrl || item?.fullUrl || '').trim();
  if (!raw) {
    return '';
  }

  const localMatch = raw.match(/(?:^|\/)(cards\/(?:thumb|full)\/[^/?#]+\.webp)$/i);
  if (localMatch && !item?.hotlink) {
    return `${LOCAL_DEV_DATASET_BASE}/${localMatch[1]}`;
  }

  if (/^https?:\/\//i.test(raw) || raw.startsWith('/') || raw.startsWith('data:')) {
    return raw;
  }

  return `${LOCAL_DEV_DATASET_BASE}/${raw.replace(/^\/+/, '')}`;
}

/**
 * Local-dev-only Pinterest-style Admin Dataset Manager operating strictly against
 * the localhost Vite dev middleware (`/__local-admin/*` and `/__local-dataset/*`).
 */
export default class AdminDatasetModal {
  /**
   * @param {import('../experience/Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.isDev = isDevEnvironment();

    this.isOpen = false;
    this.isLoading = false;
    this.isDeleting = false;
    this._destroyed = false;

    /** @type {Array<object>} */
    this.items = [];
    this.blockedCount = 0;
    this.selectedIds = new Set();
    this.searchQuery = '';
    this.selectedCategory = 'All';
    this.selectedSource = 'All';
    this._statusMessage = '';
    this._statusIsError = false;

    this._root = null;
    this._backdrop = null;
    this._closeBtn = null;
    this._countEl = null;
    this._searchInput = null;
    this._categorySelect = null;
    this._sourceSelect = null;
    this._selectVisibleBtn = null;
    this._clearSelectionBtn = null;
    this._bulkDeleteBtn = null;
    this._statusEl = null;
    this._masonryEl = null;

    this._onKeyDown = this._handleKeyDown.bind(this);
  }

  /**
   * Lazily build and attach the Admin modal DOM to `document.body`.
   * @private
   */
  _ensureDom() {
    if (this._root || typeof document === 'undefined' || !this.isDev) {
      return;
    }

    const root = document.createElement('div');
    root.className = 'admin-modal';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'admin-modal-title');
    root.hidden = true;

    const backdrop = document.createElement('div');
    backdrop.className = 'admin-modal__backdrop';
    backdrop.addEventListener('click', () => this.close());

    const panel = document.createElement('section');
    panel.className = 'admin-modal__panel';

    const header = document.createElement('header');
    header.className = 'admin-modal__header';

    const headingRow = document.createElement('div');
    headingRow.className = 'admin-modal__heading-row';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'admin-modal__title-wrap';

    const title = document.createElement('h2');
    title.id = 'admin-modal-title';
    title.className = 'admin-modal__title';
    title.textContent = 'Admin Dataset Manager';

    const countEl = document.createElement('span');
    countEl.className = 'admin-modal__count';
    countEl.textContent = 'Active: 0 | Blocked: 0';

    const modeBadge = document.createElement('span');
    modeBadge.className = 'admin-modal__mode-badge';
    modeBadge.textContent = 'Local Disk Mode';

    titleWrap.append(title, countEl, modeBadge);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'admin-modal__close';
    closeBtn.setAttribute('aria-label', 'Close admin dataset manager');
    closeBtn.title = 'Close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.close());

    headingRow.append(titleWrap, closeBtn);

    const toolbar = document.createElement('div');
    toolbar.className = 'admin-modal__toolbar';

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'admin-modal__input admin-modal__search';
    searchInput.placeholder = 'Search title, ID, category…';
    searchInput.setAttribute('aria-label', 'Search cards');
    searchInput.addEventListener('input', () => {
      this.searchQuery = searchInput.value.trim().toLowerCase();
      this._renderGrid();
      this._updateMeta();
    });

    const categorySelect = document.createElement('select');
    categorySelect.className = 'admin-modal__select';
    categorySelect.setAttribute('aria-label', 'Filter by category');
    categorySelect.addEventListener('change', () => {
      this.selectedCategory = categorySelect.value || 'All';
      this._renderGrid();
      this._updateMeta();
    });

    const sourceSelect = document.createElement('select');
    sourceSelect.className = 'admin-modal__select';
    sourceSelect.setAttribute('aria-label', 'Filter by source');
    sourceSelect.addEventListener('change', () => {
      this.selectedSource = sourceSelect.value || 'All';
      this._renderGrid();
      this._updateMeta();
    });

    const selectVisibleBtn = document.createElement('button');
    selectVisibleBtn.type = 'button';
    selectVisibleBtn.className = 'admin-modal__btn admin-modal__btn--ghost';
    selectVisibleBtn.textContent = 'Select Visible';
    selectVisibleBtn.addEventListener('click', () => this._selectVisible());

    const clearSelectionBtn = document.createElement('button');
    clearSelectionBtn.type = 'button';
    clearSelectionBtn.className = 'admin-modal__btn admin-modal__btn--ghost';
    clearSelectionBtn.textContent = 'Clear';
    clearSelectionBtn.addEventListener('click', () => this._clearSelection());

    const bulkDeleteBtn = document.createElement('button');
    bulkDeleteBtn.type = 'button';
    bulkDeleteBtn.className = 'admin-modal__btn admin-modal__btn--danger';
    bulkDeleteBtn.textContent = 'Delete & Block Selected (0)';
    bulkDeleteBtn.disabled = true;
    bulkDeleteBtn.addEventListener('click', () => {
      if (this.selectedIds.size > 0) {
        this._deleteIds([...this.selectedIds]);
      }
    });

    toolbar.append(
      searchInput,
      categorySelect,
      sourceSelect,
      selectVisibleBtn,
      clearSelectionBtn,
      bulkDeleteBtn
    );

    header.append(headingRow, toolbar);

    const statusEl = document.createElement('p');
    statusEl.className = 'admin-modal__status';
    statusEl.hidden = true;
    header.appendChild(statusEl);

    const scroll = document.createElement('div');
    scroll.className = 'admin-modal__scroll';

    const masonry = document.createElement('div');
    masonry.className = 'admin-modal__masonry';
    scroll.appendChild(masonry);

    panel.append(header, scroll);
    root.append(backdrop, panel);
    document.body.appendChild(root);

    this._root = root;
    this._backdrop = backdrop;
    this._closeBtn = closeBtn;
    this._countEl = countEl;
    this._searchInput = searchInput;
    this._categorySelect = categorySelect;
    this._sourceSelect = sourceSelect;
    this._selectVisibleBtn = selectVisibleBtn;
    this._clearSelectionBtn = clearSelectionBtn;
    this._bulkDeleteBtn = bulkDeleteBtn;
    this._statusEl = statusEl;
    this._masonryEl = masonry;

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
    }
  }

  /**
   * Show or clear a status banner message inside the Admin header.
   * @param {string} message
   * @param {boolean} [isError=false]
   * @private
   */
  _setStatus(message, isError = false) {
    this._statusMessage = message;
    this._statusIsError = isError;
    if (!this._statusEl) return;
    if (!message) {
      this._statusEl.textContent = '';
      this._statusEl.hidden = true;
      this._statusEl.classList.remove('is-error');
      return;
    }
    this._statusEl.textContent = message;
    this._statusEl.hidden = false;
    this._statusEl.classList.toggle('is-error', Boolean(isError));
  }

  /**
   * Open the local Admin Dataset Manager and load the latest items from disk.
   */
  async open() {
    if (this._destroyed || !this.isDev) return;
    this._ensureDom();
    if (!this._root) return;

    if (this.experience?.isAboutOpen) {
      this.experience.closeAbout();
    }
    if (this.experience?.isGalleryOpen) {
      this.experience.closeGallery();
    } else if (this.experience?.isInspecting) {
      this.experience.overlayUI?.hideCardModal?.();
      this.experience.closeCard?.();
    }

    this.isOpen = true;
    this.experience?.syncInputPaused?.() ?? this.experience?.input?.setPaused?.(true);
    this.experience?.world?.floatingCards?.clearHover?.();
    this.experience?.camera?.cancelDrag?.();

    this._root.hidden = false;
    this._root.classList.add('is-open');

    await this._loadDataset();
  }

  /**
   * Close the Admin Dataset Manager and restore sailing input if idle.
   */
  close() {
    if (!this.isOpen || !this._root) return;
    this.isOpen = false;
    this._root.classList.remove('is-open');
    this._root.hidden = true;

    if (this.experience?.syncInputPaused) {
      this.experience.syncInputPaused();
    } else if (
      this.experience?.isStarted &&
      !this.experience?.isPreloading &&
      !this.experience?.isInspecting &&
      !this.experience?.isGalleryOpen &&
      !this.experience?.isAboutOpen
    ) {
      this.experience.input?.setPaused?.(false);
    }
  }

  /**
   * @param {KeyboardEvent} event
   * @private
   */
  _handleKeyDown(event) {
    if (event.key === 'Escape' && this.isOpen) {
      event.preventDefault();
      this.close();
    }
  }

  /**
   * Load active dataset records and blocklist count from local Vite middleware.
   * @private
   */
  async _loadDataset() {
    if (!this.isDev) return;
    this.isLoading = true;
    this._setStatus('Loading dataset…');

    try {
      const res = await fetch(`${LOCAL_ADMIN_BASE}/items`, { cache: 'no-store' });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || `HTTP ${res.status}`);
      }
      this.items = Array.isArray(payload.items) ? payload.items : [];
      this.blockedCount = Number(payload.blockedCount || 0);

      this._populateFilterSelects();
      this._renderGrid();
      this._updateMeta();
      this._setStatus('');
    } catch (error) {
      this._setStatus(`Failed to load dataset: ${error.message}`, true);
    } finally {
      this.isLoading = false;
    }
  }

  /**
   * Return items matching current search query, category filter, and source filter.
   * @returns {Array<object>}
   * @private
   */
  _getFilteredItems() {
    const q = this.searchQuery;
    const cat = this.selectedCategory;
    const src = this.selectedSource;

    return this.items.filter((item) => {
      const itemCat = String(item?.category || 'general').trim() || 'general';
      const itemSrc = String(item?.source || 'local').trim().toLowerCase() || 'local';
      if (cat !== 'All' && itemCat !== cat) return false;
      if (src !== 'All' && itemSrc !== src) return false;
      if (q) {
        const haystack = `${item?.title || ''} ${item?.id || ''} ${itemCat}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  /**
   * Populate Category and Source filter dropdowns from loaded items.
   * @private
   */
  _populateFilterSelects() {
    if (!this._categorySelect || !this._sourceSelect) return;

    const catCounts = new Map();
    const srcCounts = new Map();
    for (const item of this.items) {
      const cat = String(item?.category || 'general').trim() || 'general';
      const src = String(item?.source || 'local').trim().toLowerCase() || 'local';
      catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
      srcCounts.set(src, (srcCounts.get(src) || 0) + 1);
    }

    const categories = [...catCounts.keys()].sort((a, b) => a.localeCompare(b));
    if (this.selectedCategory !== 'All' && !catCounts.has(this.selectedCategory)) {
      this.selectedCategory = 'All';
    }

    this._categorySelect.textContent = '';
    const allCatOpt = document.createElement('option');
    allCatOpt.value = 'All';
    allCatOpt.textContent = `All Categories (${this.items.length})`;
    this._categorySelect.appendChild(allCatOpt);
    for (const cat of categories) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = `${formatCategoryLabel(cat)} (${catCounts.get(cat)})`;
      this._categorySelect.appendChild(opt);
    }
    this._categorySelect.value = this.selectedCategory;

    const sources = [...srcCounts.keys()].sort((a, b) => a.localeCompare(b));
    if (this.selectedSource !== 'All' && !srcCounts.has(this.selectedSource)) {
      this.selectedSource = 'All';
    }

    this._sourceSelect.textContent = '';
    const allSrcOpt = document.createElement('option');
    allSrcOpt.value = 'All';
    allSrcOpt.textContent = 'All Sources';
    this._sourceSelect.appendChild(allSrcOpt);
    for (const src of sources) {
      const opt = document.createElement('option');
      opt.value = src;
      opt.textContent = `${src} (${srcCounts.get(src)})`;
      this._sourceSelect.appendChild(opt);
    }
    this._sourceSelect.value = this.selectedSource;
  }

  /**
   * Render filtered cards into the uncropped Pinterest masonry grid.
   * @private
   */
  _renderGrid() {
    if (!this._masonryEl) return;

    const filtered = this._getFilteredItems();
    this._masonryEl.textContent = '';

    if (filtered.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'admin-modal__empty';
      empty.textContent = this.isLoading ? 'Loading cards…' : 'No matching cards found.';
      this._masonryEl.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const item of filtered) {
      fragment.appendChild(this._createCardElement(item));
    }
    this._masonryEl.appendChild(fragment);
  }

  /**
   * Build one uncropped admin masonry card element.
   * @param {object} item
   * @returns {HTMLElement}
   * @private
   */
  _createCardElement(item) {
    const id = String(item?.id || item?.sourceId || '');
    const category = String(item?.category || 'general').trim() || 'general';
    const source = String(item?.source || 'local').trim().toLowerCase() || 'local';
    const isSelected = this.selectedIds.has(id);

    const card = document.createElement('article');
    card.className = 'admin-card';
    card.dataset.entryId = id;
    if (isSelected) {
      card.classList.add('is-selected');
    }

    const topRow = document.createElement('div');
    topRow.className = 'admin-card__top';

    const checkLabel = document.createElement('label');
    checkLabel.className = 'admin-card__check-label';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'admin-card__checkbox';
    checkbox.checked = isSelected;
    checkbox.setAttribute('aria-label', `Select ${id}`);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        this.selectedIds.add(id);
      } else {
        this.selectedIds.delete(id);
      }
      card.classList.toggle('is-selected', checkbox.checked);
      this._updateMeta();
    });

    const idCode = document.createElement('code');
    idCode.className = 'admin-card__id';
    idCode.textContent = id;
    idCode.title = id;

    checkLabel.append(checkbox, idCode);
    topRow.appendChild(checkLabel);

    const imgWrap = document.createElement('div');
    imgWrap.className = 'admin-card__image-wrap';
    imgWrap.addEventListener('click', () => {
      checkbox.checked = !checkbox.checked;
      checkbox.dispatchEvent(new Event('change'));
    });

    const img = document.createElement('img');
    img.className = 'admin-card__image';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = item?.title || id;
    img.src = resolveAdminThumbUrl(item);
    imgWrap.appendChild(img);

    const body = document.createElement('div');
    body.className = 'admin-card__body';

    const titleEl = document.createElement('p');
    titleEl.className = 'admin-card__title';
    titleEl.textContent = item?.title || 'Untitled';
    titleEl.title = item?.title || '';

    const badges = document.createElement('div');
    badges.className = 'admin-card__badges';

    const catBadge = document.createElement('span');
    catBadge.className = 'admin-card__badge admin-card__badge--category';
    catBadge.textContent = formatCategoryLabel(category);

    const srcBadge = document.createElement('span');
    srcBadge.className = 'admin-card__badge admin-card__badge--source';
    srcBadge.textContent = source;

    badges.append(catBadge, srcBadge);

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'admin-card__delete';
    deleteBtn.textContent = 'Delete & Block';
    deleteBtn.disabled = this.isDeleting;
    deleteBtn.addEventListener('click', () => {
      this._deleteIds([id]);
    });

    body.append(titleEl, badges, deleteBtn);
    card.append(topRow, imgWrap, body);
    return card;
  }

  /**
   * Select all currently filtered visible cards.
   * @private
   */
  _selectVisible() {
    for (const item of this._getFilteredItems()) {
      const id = String(item?.id || item?.sourceId || '').trim();
      if (id) {
        this.selectedIds.add(id);
      }
    }
    this._renderGrid();
    this._updateMeta();
  }

  /**
   * Clear all selected checkboxes.
   * @private
   */
  _clearSelection() {
    this.selectedIds.clear();
    this._renderGrid();
    this._updateMeta();
  }

  /**
   * Update live counts and bulk delete button state.
   * @private
   */
  _updateMeta() {
    const filteredCount = this._getFilteredItems().length;
    if (this._countEl) {
      const suffix =
        filteredCount !== this.items.length ? ` (Showing: ${filteredCount})` : '';
      this._countEl.textContent = `Active: ${this.items.length} | Blocked: ${this.blockedCount}${suffix}`;
    }

    if (this._bulkDeleteBtn) {
      const n = this.selectedIds.size;
      this._bulkDeleteBtn.textContent = this.isDeleting
        ? 'Deleting…'
        : `Delete & Block Selected (${n})`;
      this._bulkDeleteBtn.disabled = this.isDeleting || n === 0;
    }
  }

  /**
   * Delete and block one or more IDs using local Vite dev middleware (`/__local-admin/delete`),
   * then live-sync the catalog.
   * @param {string[]} rawIds
   * @private
   */
  async _deleteIds(rawIds) {
    if (!this.isDev) return;
    const ids = [...new Set((rawIds || []).map((id) => String(id).trim()).filter(Boolean))];
    if (ids.length === 0 || this.isDeleting) {
      return;
    }

    this.isDeleting = true;
    this._updateMeta();
    this._setStatus(`Deleting & blocking ${ids.length} card(s)…`);

    try {
      const res = await fetch(`${LOCAL_ADMIN_BASE}/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result?.error || `HTTP ${res.status}`);
      }

      const deletedSet = new Set(ids);
      this.items = this.items.filter(
        (item) => !deletedSet.has(String(item?.id || item?.sourceId || ''))
      );
      for (const id of ids) {
        this.selectedIds.delete(id);
      }
      if (Number.isFinite(result?.blockedCount)) {
        this.blockedCount = result.blockedCount;
      } else {
        this.blockedCount += ids.length;
      }

      this._populateFilterSelects();
      this._renderGrid();
      this._updateMeta();

      const catalog = this.experience?.imageCatalog;
      catalog?.removeEntriesByIds?.(ids);
      await catalog?.reloadCatalog?.({ preferRawGitHub: false });

      this._setStatus(
        `Deleted & blocked ${ids.length} card(s). Active: ${this.items.length} | Blocked: ${this.blockedCount}`
      );
    } catch (error) {
      this._setStatus(`Delete failed: ${error.message}`, true);
    } finally {
      this.isDeleting = false;
      this._renderGrid();
      this._updateMeta();
    }
  }

  /**
   * Remove DOM nodes and listeners.
   */
  destroy() {
    this._destroyed = true;
    this.isOpen = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    this._root?.remove?.();
    this._root = null;
    this.experience = null;
  }
}
