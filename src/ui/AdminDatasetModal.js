import { formatCategoryLabel } from '../services/ImageCatalogService.js';

const GITHUB_DATA_REPO = 'prasadborade03/aqua-splash-data';
const GITHUB_DATA_BRANCH = 'main';
const GH_TOKEN_STORAGE_KEY = 'aqua_admin_gh_token';
const LOCAL_DEV_DATASET_BASE = '/__local-dataset';
const LOCAL_ADMIN_BASE = '/__local-admin';
const HEX_HASH_REGEX = /^[0-9a-f]{16}$/i;

/**
 * Check whether the Vite runtime is in local development mode.
 * @returns {boolean}
 */
export function isDevEnvironment() {
  return Boolean(
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV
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
 * Strip trailing slashes from a URL string.
 * @param {string | undefined | null} url
 * @returns {string}
 */
function stripTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/**
 * Decode UTF-8 base64 string returned by the GitHub Git Blobs API.
 * @param {string} base64
 * @returns {string}
 */
function decodeUtf8Base64(base64) {
  const cleaned = String(base64 || '').replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Resolve a card's thumbnail URL for the Admin grid. In dev mode, rewrites
 * configured CDN URLs to `/__local-dataset/` so local WebPs load immediately.
 * @param {object} item
 * @param {boolean} isDev
 * @param {string} cdnBaseUrl
 * @returns {string}
 */
function resolveAdminThumbUrl(item, isDev, cdnBaseUrl) {
  const raw = String(item?.thumbUrl || item?.fullUrl || '').trim();
  if (!raw) {
    return '';
  }

  if (isDev) {
    if (cdnBaseUrl && raw.startsWith(`${cdnBaseUrl}/`)) {
      return `${LOCAL_DEV_DATASET_BASE}/${raw.slice(cdnBaseUrl.length + 1)}`;
    }
    const localMatch = raw.match(/(?:^|\/)(cards\/(?:thumb|full)\/[^/?#]+\.webp)$/i);
    if (localMatch && !item?.hotlink) {
      return `${LOCAL_DEV_DATASET_BASE}/${localMatch[1]}`;
    }
  }

  if (/^https?:\/\//i.test(raw) || raw.startsWith('/') || raw.startsWith('data:')) {
    return raw;
  }

  const base = isDev ? LOCAL_DEV_DATASET_BASE : cdnBaseUrl;
  return base ? `${base}/${raw.replace(/^\/+/, '')}` : raw;
}

/**
 * Pinterest-style Admin Dataset Manager supporting direct local disk deletes in dev mode
 * (`/__local-admin/*`) and GitHub REST API atomic commits in deployed `?admin=1` mode.
 */
export default class AdminDatasetModal {
  /**
   * @param {import('../experience/Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.isDev = isDevEnvironment();

    const env =
      typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
    this._cdnBaseUrl =
      stripTrailingSlash(env.VITE_CDN_BASE_URL) ||
      `https://cdn.jsdelivr.net/gh/${GITHUB_DATA_REPO}@${GITHUB_DATA_BRANCH}`;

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
    this._tokenInput = null;
    this._saveTokenBtn = null;
    this._clearTokenBtn = null;
    this._tokenHintEl = null;
    this._statusEl = null;
    this._masonryEl = null;

    this._onKeyDown = this._handleKeyDown.bind(this);
  }

  /**
   * Lazily build and attach the Admin modal DOM to `document.body`.
   * @private
   */
  _ensureDom() {
    if (this._root || typeof document === 'undefined') {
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
    modeBadge.textContent = this.isDev ? 'Local Disk Mode' : 'GitHub API Mode';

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

    if (!this.isDev) {
      const tokenRow = document.createElement('div');
      tokenRow.className = 'admin-modal__token-row';

      const tokenLabel = document.createElement('span');
      tokenLabel.className = 'admin-modal__token-label';
      tokenLabel.textContent = `GitHub Token (${GITHUB_DATA_REPO}@${GITHUB_DATA_BRANCH}):`;

      const tokenInput = document.createElement('input');
      tokenInput.type = 'password';
      tokenInput.className = 'admin-modal__input admin-modal__token-input';
      tokenInput.placeholder = 'github_pat_… (Contents: Read & Write)';
      tokenInput.setAttribute('aria-label', 'GitHub Token');
      tokenInput.value = this._getStoredToken();

      const saveTokenBtn = document.createElement('button');
      saveTokenBtn.type = 'button';
      saveTokenBtn.className = 'admin-modal__btn admin-modal__btn--primary';
      saveTokenBtn.textContent = 'Save Token';
      saveTokenBtn.addEventListener('click', () => {
        const val = tokenInput.value.trim();
        if (!val) {
          this._setStatus('Enter a GitHub Fine-Grained Token first.', true);
          return;
        }
        try {
          window.localStorage?.setItem(GH_TOKEN_STORAGE_KEY, val);
          this._updateTokenHint();
          this._setStatus('GitHub token saved to localStorage.');
        } catch {
          this._setStatus('Unable to write token to localStorage.', true);
        }
      });

      const clearTokenBtn = document.createElement('button');
      clearTokenBtn.type = 'button';
      clearTokenBtn.className = 'admin-modal__btn admin-modal__btn--ghost';
      clearTokenBtn.textContent = 'Forget';
      clearTokenBtn.addEventListener('click', () => {
        try {
          window.localStorage?.removeItem(GH_TOKEN_STORAGE_KEY);
        } catch {
          // Ignore storage error
        }
        tokenInput.value = '';
        this._updateTokenHint();
        this._setStatus('Removed GitHub token from localStorage.');
      });

      const tokenHintEl = document.createElement('span');
      tokenHintEl.className = 'admin-modal__token-hint';

      tokenRow.append(
        tokenLabel,
        tokenInput,
        saveTokenBtn,
        clearTokenBtn,
        tokenHintEl
      );
      header.appendChild(tokenRow);

      this._tokenInput = tokenInput;
      this._saveTokenBtn = saveTokenBtn;
      this._clearTokenBtn = clearTokenBtn;
      this._tokenHintEl = tokenHintEl;
      this._updateTokenHint();
    }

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
   * Read the GitHub token from `localStorage`.
   * @returns {string}
   * @private
   */
  _getStoredToken() {
    try {
      return String(window.localStorage?.getItem(GH_TOKEN_STORAGE_KEY) || '').trim();
    } catch {
      return '';
    }
  }

  /**
   * Update the token status label in hosted mode.
   * @private
   */
  _updateTokenHint() {
    if (!this._tokenHintEl) return;
    const hasToken = Boolean(this._getStoredToken());
    this._tokenHintEl.textContent = hasToken ? 'Token saved' : 'Token required to delete';
    this._tokenHintEl.classList.toggle('is-ready', hasToken);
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
   * Open the Admin Dataset Manager and load the latest items.
   */
  async open() {
    if (this._destroyed) return;
    this._ensureDom();
    if (!this._root) return;

    if (this.experience?.isGalleryOpen) {
      this.experience.closeGallery();
    } else if (this.experience?.isInspecting) {
      this.experience.overlayUI?.hideCardModal?.();
      this.experience.closeCard?.();
    }

    this.isOpen = true;
    this.experience?.input?.setPaused?.(true);
    this.experience?.world?.floatingCards?.clearHover?.();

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

    if (
      this.experience?.isStarted &&
      !this.experience?.isInspecting &&
      !this.experience?.isGalleryOpen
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
   * Load active dataset records and blocklist count from local disk or GitHub/CDN.
   * @private
   */
  async _loadDataset() {
    this.isLoading = true;
    this._setStatus('Loading dataset…');

    try {
      if (this.isDev) {
        const res = await fetch(`${LOCAL_ADMIN_BASE}/items`, { cache: 'no-store' });
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload?.error || `HTTP ${res.status}`);
        }
        this.items = Array.isArray(payload.items) ? payload.items : [];
        this.blockedCount = Number(payload.blockedCount || 0);
      } else {
        await this._loadRemoteHostedDataset();
      }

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
   * Load manifest, shards, and blocklist in hosted mode (`raw.githubusercontent.com`
   * first with CDN fallback so recent Admin commits are immediately visible).
   * @private
   */
  async _loadRemoteHostedDataset() {
    const rawBase = `https://raw.githubusercontent.com/${GITHUB_DATA_REPO}/${GITHUB_DATA_BRANCH}`;
    const bases = [rawBase, this._cdnBaseUrl];

    let manifest = null;
    let activeBase = rawBase;

    for (const base of bases) {
      try {
        const res = await fetch(`${base}/manifest.json`, { cache: 'no-store' });
        if (res.ok) {
          const parsed = await res.json();
          if (parsed && Array.isArray(parsed.shards)) {
            manifest = parsed;
            activeBase = base;
            break;
          }
        }
      } catch {
        // Try fallback base
      }
    }

    if (!manifest) {
      throw new Error('Could not fetch dataset manifest.json.');
    }

    const shardResults = await Promise.all(
      manifest.shards.map(async (shard) => {
        const key = shard.key || `shards/shard-${String(shard.index).padStart(2, '0')}.json`;
        const url = `${activeBase}/${key.replace(/^\/+/, '')}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`Failed to fetch ${key} (HTTP ${res.status})`);
        }
        const payload = await res.json();
        return Array.isArray(payload) ? payload : payload?.records || [];
      })
    );

    let blockedCount = 0;
    try {
      const blRes = await fetch(`${rawBase}/state/blocked-ids.json`, { cache: 'no-store' });
      if (blRes.ok) {
        const bl = await blRes.json();
        blockedCount = Array.isArray(bl?.blockedIds) ? bl.blockedIds.length : 0;
      }
    } catch {
      // Blocklist may not exist yet on first run
    }

    const deduped = new Map();
    for (const record of shardResults.flat()) {
      const id = String(record?.id || record?.sourceId || '').trim();
      if (id && !deduped.has(id)) {
        deduped.set(id, record);
      }
    }

    this.items = [...deduped.values()];
    this.blockedCount = blockedCount;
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
    img.src = resolveAdminThumbUrl(item, this.isDev, this._cdnBaseUrl);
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
   * Delete and block one or more IDs using local disk middleware (dev) or
   * the GitHub REST API (hosted `?admin=1` mode), then live-sync the catalog.
   * @param {string[]} rawIds
   * @private
   */
  async _deleteIds(rawIds) {
    const ids = [...new Set((rawIds || []).map((id) => String(id).trim()).filter(Boolean))];
    if (ids.length === 0 || this.isDeleting) {
      return;
    }

    if (!this.isDev && !this._getStoredToken()) {
      this._setStatus(
        'Enter and save a GitHub Fine-Grained Token (Contents: Read & Write) before deleting.',
        true
      );
      this._tokenInput?.focus();
      return;
    }

    this.isDeleting = true;
    this._updateMeta();
    this._setStatus(`Deleting & blocking ${ids.length} card(s)…`);

    try {
      let result;
      if (this.isDev) {
        const res = await fetch(`${LOCAL_ADMIN_BASE}/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids }),
        });
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload?.error || `HTTP ${res.status}`);
        }
        result = payload;
      } else {
        result = await this._deleteViaGitHubApi(ids, this._getStoredToken());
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

      // Immediately purge from 3D ocean cards & public gallery, then reload catalog.
      const catalog = this.experience?.imageCatalog;
      catalog?.removeEntriesByIds?.(ids);
      await catalog?.reloadCatalog?.({ preferRawGitHub: !this.isDev });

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
   * Perform an authenticated GitHub API request against `prasadborade03/aqua-splash-data`.
   * @param {string} pathSuffix
   * @param {string} token
   * @param {RequestInit} [init]
   * @returns {Promise<Response>}
   * @private
   */
  async _ghFetch(pathSuffix, token, init = {}) {
    const url = `https://api.github.com/repos/${GITHUB_DATA_REPO}${pathSuffix}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    };
    return fetch(url, { ...init, headers, cache: 'no-store' });
  }

  /**
   * Atomically update `state/blocked-ids.json`, affected `shards/shard-XX.json`,
   * `manifest.json`, `state/harvest-state.json` (if present), and delete matching
   * WebP blobs in `prasadborade03/aqua-splash-data` (`main` branch).
   * @param {string[]} ids
   * @param {string} token
   * @returns {Promise<{ deletedCount: number, remainingCount: number, blockedCount: number }>}
   * @private
   */
  async _deleteViaGitHubApi(ids, token) {
    const idSet = new Set(ids);

    const refRes = await this._ghFetch(`/git/ref/heads/${GITHUB_DATA_BRANCH}`, token);
    if (!refRes.ok) {
      throw new Error(`GitHub auth/ref error (HTTP ${refRes.status})`);
    }
    const refData = await refRes.json();
    const headCommitSha = refData.object.sha;

    const commitRes = await this._ghFetch(`/git/commits/${headCommitSha}`, token);
    if (!commitRes.ok) {
      throw new Error(`Failed to fetch HEAD commit (HTTP ${commitRes.status})`);
    }
    const commitData = await commitRes.json();
    const baseTreeSha = commitData.tree.sha;

    const treeRes = await this._ghFetch(`/git/trees/${baseTreeSha}?recursive=1`, token);
    if (!treeRes.ok) {
      throw new Error(`Failed to fetch repo tree (HTTP ${treeRes.status})`);
    }
    const treeData = await treeRes.json();
    const treePaths = new Set((treeData.tree || []).map((entry) => entry.path));
    const treeMap = new Map((treeData.tree || []).map((entry) => [entry.path, entry]));

    const fetchRawContent = async (filePath) => {
      const res = await this._ghFetch(
        `/contents/${filePath}?ref=${headCommitSha}`,
        token,
        { headers: { Accept: 'application/vnd.github.raw+json' } }
      );
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new Error(`Failed to read ${filePath} (HTTP ${res.status})`);
      }
      return res.json();
    };

    const [rawBlocklist, manifest] = await Promise.all([
      treePaths.has('state/blocked-ids.json')
        ? fetchRawContent('state/blocked-ids.json')
        : Promise.resolve(null),
      fetchRawContent('manifest.json'),
    ]);

    if (!manifest || !Array.isArray(manifest.shards)) {
      throw new Error('Remote manifest.json is missing or invalid.');
    }

    const blockedIdSet = new Set(
      Array.isArray(rawBlocklist?.blockedIds) ? rawBlocklist.blockedIds : []
    );
    const blockedHashSet = new Set(
      Array.isArray(rawBlocklist?.blockedHashes)
        ? rawBlocklist.blockedHashes
            .map((h) => String(h).trim().toLowerCase())
            .filter((h) => HEX_HASH_REGEX.test(h))
        : []
    );

    // Collect hashes from in-memory items first.
    for (const item of this.items) {
      const itemId = String(item?.id || item?.sourceId || '').trim();
      if (idSet.has(itemId) && item?.dHash && HEX_HASH_REGEX.test(String(item.dHash).trim())) {
        blockedHashSet.add(String(item.dHash).trim().toLowerCase());
      }
    }

    const updatedFiles = [];
    let remainingTotal = 0;
    let deletedCount = 0;

    for (const shardMeta of manifest.shards) {
      const shardKey =
        shardMeta.key || `shards/shard-${String(shardMeta.index).padStart(2, '0')}.json`;
      const shardPayload = await fetchRawContent(shardKey);
      const records = Array.isArray(shardPayload)
        ? shardPayload
        : shardPayload?.records || [];

      const filtered = [];
      let changed = false;
      for (const rec of records) {
        const recId = String(rec?.id || rec?.sourceId || '').trim();
        if (idSet.has(recId)) {
          changed = true;
          deletedCount += 1;
          if (rec?.dHash && HEX_HASH_REGEX.test(String(rec.dHash).trim())) {
            blockedHashSet.add(String(rec.dHash).trim().toLowerCase());
          }
          continue;
        }
        filtered.push(rec);
      }

      shardMeta.count = filtered.length;
      remainingTotal += filtered.length;

      if (changed) {
        updatedFiles.push({
          path: shardKey,
          content: JSON.stringify(
            Array.isArray(shardPayload)
              ? filtered
              : { ...shardPayload, records: filtered }
          ),
        });
      }
    }

    for (const id of ids) {
      blockedIdSet.add(id);
    }

    manifest.totalImages = remainingTotal;
    manifest.updatedAt = new Date().toISOString();

    updatedFiles.push({
      path: 'manifest.json',
      content: `${JSON.stringify(manifest, null, 2)}\n`,
    });
    updatedFiles.push({
      path: 'state/blocked-ids.json',
      content: `${JSON.stringify(
        {
          updatedAt: new Date().toISOString(),
          blockedIds: [...blockedIdSet],
          blockedHashes: [...blockedHashSet],
        },
        null,
        2
      )}\n`,
    });

    // Keep state/harvest-state.json in sync too via git blob read (handles >1 MB files).
    const harvestStateEntry = treeMap.get('state/harvest-state.json');
    if (harvestStateEntry?.sha) {
      try {
        const blobRes = await this._ghFetch(`/git/blobs/${harvestStateEntry.sha}`, token);
        if (blobRes.ok) {
          const blobJson = await blobRes.json();
          const stateText = decodeUtf8Base64(blobJson.content);
          const stateObj = JSON.parse(stateText);
          if (stateObj && typeof stateObj === 'object') {
            if (stateObj.records && typeof stateObj.records === 'object') {
              for (const id of ids) {
                const rec = stateObj.records[id];
                if (rec?.dHash && HEX_HASH_REGEX.test(String(rec.dHash).trim())) {
                  blockedHashSet.add(String(rec.dHash).trim().toLowerCase());
                }
                delete stateObj.records[id];
              }
            }
            if (Array.isArray(stateObj.seenSourceIds)) {
              stateObj.seenSourceIds = stateObj.seenSourceIds.filter((id) => !idSet.has(id));
            }
            if (stateObj.records && typeof stateObj.records === 'object') {
              const activeHashes = new Set();
              for (const rec of Object.values(stateObj.records)) {
                if (rec?.dHash) activeHashes.add(String(rec.dHash).trim().toLowerCase());
              }
              stateObj.dHashes = [...activeHashes];
            }
            stateObj.updatedAt = new Date().toISOString();
            updatedFiles.push({
              path: 'state/harvest-state.json',
              content: `${JSON.stringify(stateObj, null, 2)}\n`,
            });
            // Refresh blocked-ids.json payload with any dHash found only in harvest-state.
            const blFile = updatedFiles.find((f) => f.path === 'state/blocked-ids.json');
            if (blFile) {
              blFile.content = `${JSON.stringify(
                {
                  updatedAt: new Date().toISOString(),
                  blockedIds: [...blockedIdSet],
                  blockedHashes: [...blockedHashSet],
                },
                null,
                2
              )}\n`;
            }
          }
        }
      } catch {
        // Non-fatal: shards, manifest, and blocklist are already updated.
      }
    }

    const blobResults = await Promise.all(
      updatedFiles.map(async (file) => {
        const res = await this._ghFetch('/git/blobs', token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: file.content, encoding: 'utf-8' }),
        });
        if (!res.ok) {
          throw new Error(`Failed to upload blob for ${file.path} (HTTP ${res.status})`);
        }
        const data = await res.json();
        return {
          path: file.path,
          mode: '100644',
          type: 'blob',
          sha: data.sha,
        };
      })
    );

    const treeEntries = [...blobResults];
    for (const id of ids) {
      if (/[\\/\0]/.test(id)) continue;
      for (const rel of [`cards/thumb/${id}.webp`, `cards/full/${id}.webp`]) {
        if (treePaths.has(rel)) {
          treeEntries.push({
            path: rel,
            mode: '100644',
            type: 'blob',
            sha: null,
          });
        }
      }
    }

    const newTreeRes = await this._ghFetch('/git/trees', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
    });
    if (!newTreeRes.ok) {
      throw new Error(`Failed to create Git tree (HTTP ${newTreeRes.status})`);
    }
    const newTreeData = await newTreeRes.json();

    const newCommitRes = await this._ghFetch('/git/commits', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `chore(admin): delete & block ${ids.length} card(s)`,
        tree: newTreeData.sha,
        parents: [headCommitSha],
      }),
    });
    if (!newCommitRes.ok) {
      throw new Error(`Failed to create Git commit (HTTP ${newCommitRes.status})`);
    }
    const newCommitData = await newCommitRes.json();

    const updateRefRes = await this._ghFetch(
      `/git/refs/heads/${GITHUB_DATA_BRANCH}`,
      token,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: newCommitData.sha, force: false }),
      }
    );
    if (!updateRefRes.ok) {
      throw new Error(`Failed to push branch ref (HTTP ${updateRefRes.status})`);
    }

    return {
      deletedCount,
      remainingCount: remainingTotal,
      blockedCount: blockedIdSet.size,
    };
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
