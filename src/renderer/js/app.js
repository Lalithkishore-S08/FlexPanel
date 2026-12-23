(() => {
  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function showToast(message) {
    console.log(`[FlexPanel UI] ${message}`);
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2400);
  }

  let currentTiles = window.FlexState.quickAccess;
  let currentContacts = window.FlexState.contacts;
  let selectedContactId = null;
  let selectedTileId = 'qa-1';
  let openSettingsForSlot = null;

  function attachHoverMarquee(hostEl, labelEl) {
    const measure = () => {
      const inner = labelEl.querySelector('.qa-label-text, .marquee-inner');
      if (!inner) return 0;
      const diff = Math.ceil(inner.getBoundingClientRect().width - labelEl.clientWidth);
      if (diff > 1) {
        const dist = diff + 8;
        const duration = Math.min(4.5, Math.max(2.5, dist / 24)).toFixed(2);
        labelEl.style.setProperty('--scroll-dist', `-${dist}px`);
        labelEl.style.setProperty('--scroll-duration', `${duration}s`);
        labelEl.classList.add('is-overflowing');
        return dist;
      }
      labelEl.classList.remove('is-overflowing');
      labelEl.style.removeProperty('--scroll-dist');
      labelEl.style.removeProperty('--scroll-duration');
      return 0;
    };

    hostEl.addEventListener('mouseenter', measure);
    hostEl.addEventListener('mouseleave', () => {
      if (!labelEl.classList.contains('qa-label-wrap')) {
        labelEl.classList.remove('is-overflowing');
        labelEl.style.removeProperty('--scroll-dist');
        labelEl.style.removeProperty('--scroll-duration');
      }
    });

    if (labelEl.classList.contains('qa-label-wrap')) {
      requestAnimationFrame(measure);
    }
  }

  function renderQuickAccess(tiles) {
    const grid = document.getElementById('quick-access-grid');
    grid.innerHTML = '';

    (tiles || currentTiles).forEach((item) => {
      const isEmpty = Boolean(item.empty) || item.kind === 'empty';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `qa-tile${isEmpty ? ' qa-tile--empty' : ''}`;
      btn.setAttribute('role', 'listitem');
      btn.title = isEmpty ? 'Empty slot — click or drop file to assign' : (item.target || item.label);

      const iconEl = document.createElement('span');
      iconEl.className = 'qa-icon';
      iconEl.setAttribute('aria-hidden', 'true');
      iconEl.textContent = isEmpty ? '+' : item.icon;

      const labelEl = document.createElement('span');
      labelEl.className = 'qa-label qa-label-wrap';
      const marqueeInner = document.createElement('span');
      marqueeInner.className = 'qa-label-text marquee-inner';
      marqueeInner.textContent = isEmpty ? 'Empty' : item.label;
      labelEl.appendChild(marqueeInner);

      btn.appendChild(iconEl);
      btn.appendChild(labelEl);
      attachHoverMarquee(btn, labelEl);

      btn.addEventListener('click', async () => {
        const res = await window.flexAPI.quickAccess.openTile(item.id);
        if (res?.empty && typeof openSettingsForSlot === 'function') {
          openSettingsForSlot(item.id);
          return;
        }
        if (res?.message) showToast(res.message);
      });

      btn.addEventListener('dragover', (e) => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        e.preventDefault();
        btn.classList.add('qa-tile--dragover');
      });

      btn.addEventListener('dragleave', () => {
        btn.classList.remove('qa-tile--dragover');
      });

      btn.addEventListener('drop', async (e) => {
        e.preventDefault();
        btn.classList.remove('qa-tile--dragover');
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        const filePath = window.flexAPI.quickAccess.getPathForFile(file);
        if (!filePath) return;
        const res = await window.flexAPI.quickAccess.assignFromPath(item.id, filePath);
        if (res?.ok && Array.isArray(res.tiles)) {
          currentTiles = res.tiles;
          renderQuickAccess(currentTiles);
          showToast(`Assigned ${res.tile.label}`);
        } else if (res?.message) {
          showToast(res.message);
        }
      });

      grid.appendChild(btn);
    });
  }

  function renderContacts(contacts) {
    const row = document.getElementById('contacts-row');
    row.innerHTML = '';

    const list = contacts || currentContacts;
    if (!Array.isArray(list) || list.length === 0) {
      const emptyBtn = document.createElement('button');
      emptyBtn.type = 'button';
      emptyBtn.className = 'contacts-empty-card';
      emptyBtn.innerHTML = `
        <span class="empty-state-title">No contacts yet</span>
        <span class="empty-state-sub">Add in Settings</span>
      `;
      emptyBtn.addEventListener('click', () => {
        const settingsBtn = document.getElementById('btn-settings');
        if (settingsBtn) settingsBtn.click();
      });
      row.appendChild(emptyBtn);
      return;
    }

    list.forEach((contact) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'contact-tile';
      btn.title = `${contact.name} (${contact.phone})`;

      const avatarWrap = document.createElement('span');
      avatarWrap.className = 'avatar-wrap';

      const avatarCircle = document.createElement('span');
      avatarCircle.className = 'avatar-circle';
      avatarCircle.textContent = contact.initials;

      const waBadge = document.createElement('span');
      waBadge.className = 'wa-badge';
      waBadge.title = 'WhatsApp';
      waBadge.textContent = 'W';

      const nameEl = document.createElement('span');
      nameEl.className = 'contact-name';
      nameEl.textContent = contact.name;

      avatarWrap.appendChild(avatarCircle);
      avatarWrap.appendChild(waBadge);
      btn.appendChild(avatarWrap);
      btn.appendChild(nameEl);

      btn.addEventListener('click', async () => {
        const res = await window.flexAPI.quickAccess.openWhatsApp(contact.id);
        showToast(res?.message || `Opening WhatsApp for ${contact.name}`);
      });
      row.appendChild(btn);
    });
  }

  async function loadQuickAccessState() {
    try {
      const res = await window.flexAPI.quickAccess.list();
      if (res?.ok) {
        if (Array.isArray(res.tiles)) currentTiles = res.tiles;
        if (Array.isArray(res.contacts)) currentContacts = res.contacts;
      }
    } catch (err) {
      console.warn('[FlexPanel UI] Using fallback Quick Access state:', err);
    }
    renderQuickAccess(currentTiles);
    renderContacts(currentContacts);
  }

  async function renderQuickShare(providedItems) {
    const list = document.getElementById('quick-share-list');
    list.innerHTML = '';

    let items = Array.isArray(providedItems) ? providedItems : window.FlexState.quickShareFallback;
    if (!Array.isArray(providedItems)) {
      try {
        const res = await window.flexAPI.quickShare.list();
        if (res?.ok && Array.isArray(res.items)) {
          items = res.items;
        }
      } catch (err) {
        console.warn('[FlexPanel UI] Using fallback Quick Share items:', err);
      }
    }

    if (items.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'qs-empty-state';
      emptyEl.textContent = 'Drop files or press + to share';
      list.appendChild(emptyEl);
      return;
    }

    items.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'qs-card';
      card.setAttribute('role', 'listitem');
      card.setAttribute('tabindex', '0');

      const isText = item.kind === 'text';
      const badgeLabel = isText ? 'CLIP' : item.type || 'FILE';
      const typeLower = badgeLabel.toLowerCase();
      const badgeClass = isText
        ? 'qs-badge qs-badge--clip'
        : typeLower === 'pdf'
          ? 'qs-badge qs-badge--pdf'
          : typeLower === 'txt'
            ? 'qs-badge qs-badge--txt'
            : 'qs-badge';

      const topRow = document.createElement('div');
      topRow.className = 'qs-top';

      const badge = document.createElement('span');
      badge.className = badgeClass;
      badge.textContent = badgeLabel;

      const actions = document.createElement('div');
      actions.className = 'qs-actions';

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = `qs-action-btn${item.pinned ? ' qs-action-btn--pinned' : ''}`;
      pinBtn.title = item.pinned ? 'Unpin' : 'Pin';
      pinBtn.setAttribute('aria-label', item.pinned ? 'Unpin item' : 'Pin item');
      pinBtn.innerHTML = '&#9733;';
      pinBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const res = await window.flexAPI.quickShare.togglePin(item.id);
        if (res?.ok && Array.isArray(res.items)) {
          renderQuickShare(res.items);
        }
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'qs-action-btn qs-action-btn--remove';
      removeBtn.title = 'Remove';
      removeBtn.setAttribute('aria-label', 'Remove item');
      removeBtn.innerHTML = '&times;';
      removeBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const res = await window.flexAPI.quickShare.remove(item.id);
        if (res?.ok && Array.isArray(res.items)) {
          renderQuickShare(res.items);
        }
      });

      actions.appendChild(pinBtn);
      actions.appendChild(removeBtn);
      topRow.appendChild(badge);
      topRow.appendChild(actions);
      card.appendChild(topRow);

      if (isText) {
        const preview = document.createElement('span');
        preview.className = 'qs-preview';
        preview.textContent = item.preview || item.text || '';
        card.appendChild(preview);
      } else {
        const nameEl = document.createElement('span');
        nameEl.className = 'qs-name';
        nameEl.textContent = item.name;

        const metaEl = document.createElement('span');
        metaEl.className = 'qs-meta';
        metaEl.textContent = `${item.size} \u2022 ${item.type}`;

        card.appendChild(nameEl);
        card.appendChild(metaEl);
      }

      if (!isText && item.path) {
        card.setAttribute('draggable', 'true');
        card.addEventListener('dragstart', (e) => {
          e.preventDefault();
          window.flexAPI.quickShare.startDrag(item.path);
        });
      }

      const activateCard = async () => {
        if (isText) {
          const res = await window.flexAPI.quickShare.copyText(item.id);
          showToast(res?.message || 'Copied to clipboard');
        } else {
          const res = await window.flexAPI.quickShare.openFile(item.id);
          if (res?.message) showToast(res.message);
        }
      };

      card.addEventListener('click', activateCard);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activateCard();
        }
      });

      list.appendChild(card);
    });
  }

  function wireControls() {
    const stayOpenBtn = document.getElementById('btn-stay-open');
    const syncStayOpenUI = (active) => {
      stayOpenBtn.classList.toggle('icon-btn--active', active);
      stayOpenBtn.setAttribute('aria-pressed', String(active));
    };

    stayOpenBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.panel.toggleStayOpen();
      const active = Boolean(res?.stayOpen);
      syncStayOpenUI(active);
      showToast(active ? 'Stay Open enabled' : 'Stay Open disabled');
    });

    window.flexAPI.panel.onStayOpenChanged((active) => {
      syncStayOpenUI(Boolean(active));
    });

    document.getElementById('btn-minimize').addEventListener('click', () => {
      window.flexAPI.panel.minimizeToEdge();
    });

    const mainView = document.getElementById('main-view');
    const settingsView = document.getElementById('settings-view');
    const settingsBtn = document.getElementById('btn-settings');
    const settingsBackBtn = document.getElementById('btn-settings-back');
    const addContactBtn = document.getElementById('btn-add-contact');
    const settingsListEl = document.getElementById('settings-contacts-list');
    const contactForm = document.getElementById('contact-form');
    const formHeading = document.getElementById('contact-form-heading');
    const nameInput = document.getElementById('contact-name-input');
    const phoneInput = document.getElementById('contact-phone-input');
    const initialsInput = document.getElementById('contact-initials-input');
    const deleteContactBtn = document.getElementById('btn-contact-delete');

    function populateContactForm(contact) {
      if (contact) {
        selectedContactId = contact.id;
        formHeading.textContent = 'Edit Contact';
        nameInput.value = contact.name || '';
        phoneInput.value = contact.phone || '';
        initialsInput.value = contact.initials || '';
        deleteContactBtn.hidden = false;
      } else {
        selectedContactId = null;
        formHeading.textContent = 'Add Contact';
        nameInput.value = '';
        phoneInput.value = '';
        initialsInput.value = '';
        deleteContactBtn.hidden = true;
      }
      renderSettingsContacts();
    }

    function renderSettingsContacts() {
      settingsListEl.innerHTML = '';
      currentContacts.forEach((contact) => {
        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = `settings-contact-row${contact.id === selectedContactId ? ' settings-contact-row--selected' : ''}`;
        rowBtn.setAttribute('role', 'listitem');

        const avatar = document.createElement('span');
        avatar.className = 'settings-contact-avatar';
        avatar.textContent = contact.initials;

        const meta = document.createElement('span');
        meta.className = 'settings-contact-meta';

        const name = document.createElement('span');
        name.className = 'settings-contact-name';
        name.textContent = contact.name;

        const phone = document.createElement('span');
        phone.className = 'settings-contact-phone';
        phone.textContent = contact.phone;

        meta.appendChild(name);
        meta.appendChild(phone);
        rowBtn.appendChild(avatar);
        rowBtn.appendChild(meta);

        rowBtn.addEventListener('click', () => populateContactForm(contact));
        settingsListEl.appendChild(rowBtn);
      });
    }

    const settingsRootPage = document.getElementById('settings-root-page');
    const settingsPageTitle = document.getElementById('settings-page-title');
    const settingsBackLabel = document.getElementById('settings-back-label');
    const tabQaPane = document.getElementById('settings-tab-qa');
    const tabContactsPane = document.getElementById('settings-tab-contacts');
    const tabAppearancePane = document.getElementById('settings-tab-appearance');
    const tabHotkeyPane = document.getElementById('settings-tab-hotkey');
    const settingsHotkeySubtitleEl = document.getElementById('settings-hotkey-subtitle');
    let activeSettingsPage = 'root';

    const panelShellEl = document.querySelector('.panel-shell');
    const bgLayerEl = document.getElementById('panel-bg-layer');
    const bgOverlayEl = document.getElementById('panel-bg-overlay');
    const bgModeDefaultBtn = document.getElementById('btn-bg-mode-default');
    const bgModeCustomBtn = document.getElementById('btn-bg-mode-custom');
    const bgCurrentFileEl = document.getElementById('bg-current-file');
    const bgPickBtn = document.getElementById('btn-bg-pick');
    const bgOpacitySlider = document.getElementById('bg-opacity-slider');
    const bgOpacityValue = document.getElementById('bg-opacity-value');
    const bgBlurSlider = document.getElementById('bg-blur-slider');
    const bgBlurValue = document.getElementById('bg-blur-value');
    const bgResetBtn = document.getElementById('btn-bg-reset');
    const hotkeyDisplayEl = document.getElementById('hotkey-display');
    const hotkeyChangeBtn = document.getElementById('btn-hotkey-change');
    const hotkeyDisableBtn = document.getElementById('btn-hotkey-disable');
    const hotkeyErrorEl = document.getElementById('hotkey-error');
    const openAtLoginToggle = document.getElementById('toggle-open-at-login');

    let isRecordingHotkey = false;

    function formatHotkeyForDisplay(combo) {
      if (!combo) return 'Disabled';
      return combo.replace(/CommandOrControl/g, 'Ctrl').replace(/\+/g, ' + ');
    }

    function showHotkeyError(msg) {
      if (!msg) {
        hotkeyErrorEl.hidden = true;
        hotkeyErrorEl.textContent = '';
      } else {
        hotkeyErrorEl.hidden = false;
        hotkeyErrorEl.textContent = msg;
      }
    }

    function eventToAccelerator(e) {
      const ignored = new Set(['Control', 'Shift', 'Alt', 'Meta']);
      if (ignored.has(e.key)) return null;

      const mods = [];
      if (e.ctrlKey || e.metaKey) mods.push('CommandOrControl');
      if (e.altKey) mods.push('Alt');
      if (e.shiftKey) mods.push('Shift');

      let key = e.key;
      if (key === ' ') key = 'Space';
      else if (key.length === 1) key = key.toUpperCase();
      else if (key.startsWith('Arrow')) key = key.slice(5);

      return mods.length ? `${mods.join('+')}+${key}` : key;
    }

    let currentBackground = {
      type: 'default',
      selectedType: 'default',
      path: null,
      name: '',
      url: null,
      blur: 12,
      opacity: 85,
      videoMuted: true
    };
    let activeMediaEl = null;
    let activeMediaUrl = null;
    let activeMediaType = null;

    function applyBackgroundState(bg) {
      currentBackground = {
        ...currentBackground,
        ...(bg && typeof bg === 'object' ? bg : {})
      };

      const isCustom = (currentBackground.type === 'image' || currentBackground.type === 'video') && Boolean(currentBackground.url);
      const opacity = Math.max(0, Math.min(100, Number(currentBackground.opacity) ?? 85));
      const blur = Math.max(0, Math.min(40, Number(currentBackground.blur) ?? 12));

      panelShellEl.classList.toggle('panel-shell--custom-bg', isCustom);
      bgOverlayEl.hidden = !isCustom;

      bgModeDefaultBtn.classList.toggle('mode-pill--active', !isCustom);
      bgModeCustomBtn.classList.toggle('mode-pill--active', isCustom);
      bgCurrentFileEl.textContent = currentBackground.name || 'Default Dark Glass';
      bgOpacitySlider.value = String(opacity);
      bgOpacityValue.textContent = `${opacity}%`;
      bgBlurSlider.value = String(blur);
      bgBlurValue.textContent = `${blur}px`;

      if (!isCustom) {
        bgLayerEl.innerHTML = '';
        activeMediaEl = null;
        activeMediaUrl = null;
        activeMediaType = null;
        return;
      }

      if (!activeMediaEl || activeMediaUrl !== currentBackground.url || activeMediaType !== currentBackground.type) {
        bgLayerEl.innerHTML = '';
        if (currentBackground.type === 'video') {
          const video = document.createElement('video');
          video.className = 'panel-bg-video';
          video.src = currentBackground.url;
          video.autoplay = true;
          video.loop = true;
          video.muted = true;
          video.playsInline = true;
          bgLayerEl.appendChild(video);
          activeMediaEl = video;
        } else {
          const imgDiv = document.createElement('div');
          imgDiv.className = 'panel-bg-image';
          imgDiv.style.backgroundImage = `url("${currentBackground.url}")`;
          bgLayerEl.appendChild(imgDiv);
          activeMediaEl = imgDiv;
        }
        activeMediaUrl = currentBackground.url;
        activeMediaType = currentBackground.type;
      }

      activeMediaEl.style.opacity = String(opacity / 100);
      activeMediaEl.style.filter = `blur(${blur}px)`;
    }

    async function loadBackgroundSettings() {
      try {
        const res = await window.flexAPI.settings.get();
        if (res?.ok) {
          if (res.background) applyBackgroundState(res.background);
          const hkLabel = formatHotkeyForDisplay(res.hotkey);
          hotkeyDisplayEl.textContent = hkLabel;
          if (settingsHotkeySubtitleEl) settingsHotkeySubtitleEl.textContent = hkLabel;
          openAtLoginToggle.checked = Boolean(res.openAtLogin);
        }
      } catch (err) {
        console.warn('[FlexPanel UI] Failed to load background settings:', err);
      }
    }

    const qaMiniGridEl = document.getElementById('qa-slots-mini-grid');
    const qaSlotEditor = document.getElementById('qa-slot-editor');
    const qaSlotHeading = document.getElementById('qa-slot-heading');
    const qaPickAppBtn = document.getElementById('btn-qa-pick-app');
    const qaPickFileBtn = document.getElementById('btn-qa-pick-file');
    const qaPickFolderBtn = document.getElementById('btn-qa-pick-folder');
    const qaPickUrlBtn = document.getElementById('btn-qa-pick-url');
    const qaAppPicker = document.getElementById('qa-app-picker');
    const qaAppSearch = document.getElementById('qa-app-search');
    const qaBrowseExeBtn = document.getElementById('btn-qa-browse-exe');
    const qaAppListEl = document.getElementById('qa-app-list');
    const qaUrlRow = document.getElementById('qa-url-row');
    const qaUrlInput = document.getElementById('qa-url-input');
    const qaLabelInput = document.getElementById('qa-label-input');
    const qaBadgeInput = document.getElementById('qa-badge-input');
    const qaClearBtn = document.getElementById('btn-qa-clear');

    let draftTileKind = 'file';
    let draftTileTarget = '';
    let installedAppsCache = null;

    const settingsPages = {
      root: { el: settingsRootPage, title: 'Settings' },
      qa: { el: tabQaPane, title: 'Quick Access' },
      contacts: { el: tabContactsPane, title: 'Contacts' },
      appearance: { el: tabAppearancePane, title: 'Appearance' },
      hotkey: { el: tabHotkeyPane, title: 'Toggle Hotkey' }
    };

    function setSettingsTab(pageKey = 'root') {
      const target = settingsPages[pageKey] ? pageKey : 'root';
      activeSettingsPage = target;
      Object.entries(settingsPages).forEach(([key, cfg]) => {
        if (!cfg.el) return;
        cfg.el.hidden = key !== target;
      });
      if (settingsPageTitle) settingsPageTitle.textContent = settingsPages[target].title;
      if (settingsBackLabel) settingsBackLabel.textContent = target === 'root' ? 'Back' : 'Settings';
    }

    function renderQaMiniGrid() {
      qaMiniGridEl.innerHTML = '';
      currentTiles.forEach((tile, idx) => {
        const isEmpty = Boolean(tile.empty) || tile.kind === 'empty';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `qa-mini-slot${tile.id === selectedTileId ? ' qa-mini-slot--selected' : ''}`;
        btn.setAttribute('role', 'listitem');

        const badge = document.createElement('span');
        badge.className = 'qa-mini-badge';
        badge.textContent = isEmpty ? '+' : tile.icon;

        const label = document.createElement('span');
        label.className = 'qa-mini-label';
        label.textContent = isEmpty ? `Slot ${idx + 1}` : tile.label;

        btn.appendChild(badge);
        btn.appendChild(label);
        btn.addEventListener('click', () => populateSlotEditor(tile.id));
        qaMiniGridEl.appendChild(btn);
      });
    }

    function populateSlotEditor(tileId) {
      const idx = currentTiles.findIndex((t) => t.id === tileId);
      const tile = idx !== -1 ? currentTiles[idx] : currentTiles[0];
      if (!tile) return;

      selectedTileId = tile.id;
      const slotNum = idx !== -1 ? idx + 1 : 1;
      const isEmpty = Boolean(tile.empty) || tile.kind === 'empty';

      qaSlotHeading.textContent = `Slot ${slotNum}`;
      draftTileKind = isEmpty ? 'file' : (tile.kind || 'file');
      draftTileTarget = tile.target || '';
      qaLabelInput.value = isEmpty ? '' : (tile.label || '');
      qaBadgeInput.value = isEmpty ? '' : (tile.icon || '');
      qaUrlInput.value = draftTileKind === 'url' ? draftTileTarget : '';
      qaUrlRow.hidden = draftTileKind !== 'url';
      qaAppPicker.hidden = true;
      renderQaMiniGrid();
    }

    function renderInstalledApps(filterText) {
      const q = (filterText || '').trim().toLowerCase();
      const apps = (installedAppsCache || []).filter((a) =>
        !q || a.name.toLowerCase().includes(q)
      );
      qaAppListEl.innerHTML = '';
      apps.slice(0, 80).forEach((appItem) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'qa-app-item';
        btn.setAttribute('role', 'listitem');
        btn.textContent = appItem.name;
        btn.addEventListener('click', async () => {
          const res = await window.flexAPI.quickAccess.assignFromPath(selectedTileId, appItem.path);
          if (res?.ok && Array.isArray(res.tiles)) {
            currentTiles = res.tiles;
            renderQuickAccess(currentTiles);
            populateSlotEditor(selectedTileId);
            showToast(`Assigned ${res.tile.label}`);
          } else if (res?.message) {
            showToast(res.message);
          }
        });
        qaAppListEl.appendChild(btn);
      });
    }

    async function assignSlotFromPath(filePath) {
      const res = await window.flexAPI.quickAccess.assignFromPath(selectedTileId, filePath);
      if (res?.ok && Array.isArray(res.tiles)) {
        currentTiles = res.tiles;
        renderQuickAccess(currentTiles);
        populateSlotEditor(selectedTileId);
        showToast(`Assigned ${res.tile.label}`);
      } else if (res?.message) {
        showToast(res.message);
      }
    }

    document.querySelectorAll('[data-settings-nav]').forEach((rowBtn) => {
      rowBtn.addEventListener('click', () => setSettingsTab(rowBtn.dataset.settingsNav));
    });

    bgModeDefaultBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.settings.updateBackground({ type: 'default' });
      if (res?.ok) {
        applyBackgroundState(res.background);
        showToast('Using Default Dark Glass');
      }
    });

    bgModeCustomBtn.addEventListener('click', async () => {
      if (currentBackground.path) {
        const res = await window.flexAPI.settings.updateBackground({
          type: currentBackground.selectedType === 'video' ? 'video' : 'image'
        });
        if (res?.ok && res.background?.url) {
          applyBackgroundState(res.background);
          return;
        }
      }
      const picked = await window.flexAPI.settings.pickBackgroundMedia();
      if (picked?.ok && picked.background) {
        applyBackgroundState(picked.background);
        showToast(`Background set: ${picked.background.name}`);
      } else if (picked?.message && !picked?.canceled) {
        showToast(picked.message);
      }
    });

    bgPickBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.settings.pickBackgroundMedia();
      if (res?.ok && res.background) {
        applyBackgroundState(res.background);
        showToast(`Background set: ${res.background.name}`);
      } else if (res?.message && !res?.canceled) {
        showToast(res.message);
      }
    });

    bgOpacitySlider.addEventListener('input', () => {
      const opacity = Number(bgOpacitySlider.value) || 0;
      applyBackgroundState({ opacity });
    });

    bgOpacitySlider.addEventListener('change', async () => {
      const opacity = Number(bgOpacitySlider.value) || 0;
      const res = await window.flexAPI.settings.updateBackground({ opacity });
      if (res?.ok) applyBackgroundState(res.background);
    });

    bgBlurSlider.addEventListener('input', () => {
      const blur = Number(bgBlurSlider.value) || 0;
      applyBackgroundState({ blur });
    });

    bgBlurSlider.addEventListener('change', async () => {
      const blur = Number(bgBlurSlider.value) || 0;
      const res = await window.flexAPI.settings.updateBackground({ blur });
      if (res?.ok) applyBackgroundState(res.background);
    });

    bgResetBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.settings.resetBackground();
      if (res?.ok) {
        applyBackgroundState(res.background);
        showToast('Background reset to default');
      }
    });

    hotkeyChangeBtn.addEventListener('click', () => {
      showHotkeyError('');
      isRecordingHotkey = !isRecordingHotkey;
      hotkeyChangeBtn.textContent = isRecordingHotkey ? 'Press keys...' : 'Change';
      hotkeyChangeBtn.classList.toggle('icon-btn--active', isRecordingHotkey);
      if (isRecordingHotkey) {
        hotkeyDisplayEl.textContent = 'Press key combo (Esc to cancel)';
      }
    });

    window.addEventListener('keydown', async (e) => {
      if (!isRecordingHotkey) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        isRecordingHotkey = false;
        hotkeyChangeBtn.textContent = 'Change';
        hotkeyChangeBtn.classList.remove('icon-btn--active');
        const current = await window.flexAPI.settings.get();
        hotkeyDisplayEl.textContent = formatHotkeyForDisplay(current?.hotkey);
        return;
      }

      const combo = eventToAccelerator(e);
      if (!combo) return;

      isRecordingHotkey = false;
      hotkeyChangeBtn.textContent = 'Change';
      hotkeyChangeBtn.classList.remove('icon-btn--active');

      const res = await window.flexAPI.settings.setHotkey(combo);
      const hkLabel = formatHotkeyForDisplay(res?.hotkey);
      hotkeyDisplayEl.textContent = hkLabel;
      if (settingsHotkeySubtitleEl) settingsHotkeySubtitleEl.textContent = hkLabel;
      if (!res?.ok) {
        showHotkeyError(res?.error || 'Could not register hotkey');
        showToast(res?.error || 'Could not register hotkey');
        return;
      }
      showHotkeyError('');
      showToast(`Hotkey set: ${hkLabel}`);
    });

    hotkeyDisableBtn.addEventListener('click', async () => {
      isRecordingHotkey = false;
      hotkeyChangeBtn.textContent = 'Change';
      hotkeyChangeBtn.classList.remove('icon-btn--active');
      showHotkeyError('');
      const res = await window.flexAPI.settings.setHotkey('');
      if (res?.ok) {
        hotkeyDisplayEl.textContent = 'Disabled';
        if (settingsHotkeySubtitleEl) settingsHotkeySubtitleEl.textContent = 'Disabled';
        showToast('Global hotkey disabled');
      }
    });

    openAtLoginToggle.addEventListener('change', async () => {
      const enabled = openAtLoginToggle.checked;
      const res = await window.flexAPI.settings.setOpenAtLogin(enabled);
      if (!res?.ok) {
        openAtLoginToggle.checked = Boolean(res?.openAtLogin);
        showToast(res?.error || 'Failed to update Windows startup setting');
        return;
      }
      openAtLoginToggle.checked = Boolean(res.openAtLogin);
      showToast(res.openAtLogin ? 'Will start with Windows' : 'Removed from Windows startup');
    });

    loadBackgroundSettings();

    qaPickAppBtn.addEventListener('click', async () => {
      const opening = qaAppPicker.hidden;
      qaAppPicker.hidden = !opening;
      qaUrlRow.hidden = true;
      if (opening) {
        if (!installedAppsCache) {
          qaAppListEl.innerHTML = '<span class="qa-drop-hint">Scanning Start Menu apps...</span>';
          const res = await window.flexAPI.quickAccess.listInstalledApps();
          installedAppsCache = res?.ok && Array.isArray(res.apps) ? res.apps : [];
        }
        renderInstalledApps(qaAppSearch.value);
        qaAppSearch.focus();
      }
    });

    qaAppSearch.addEventListener('input', () => renderInstalledApps(qaAppSearch.value));

    qaBrowseExeBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.quickAccess.pickTarget('app');
      if (res?.ok && res.filePath) {
        await assignSlotFromPath(res.filePath);
      }
    });

    qaPickFileBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.quickAccess.pickTarget('file');
      if (res?.ok && res.filePath) {
        await assignSlotFromPath(res.filePath);
      }
    });

    qaPickFolderBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.quickAccess.pickTarget('folder');
      if (res?.ok && res.filePath) {
        await assignSlotFromPath(res.filePath);
      }
    });

    qaPickUrlBtn.addEventListener('click', () => {
      draftTileKind = 'url';
      qaAppPicker.hidden = true;
      qaUrlRow.hidden = false;
      if (!qaBadgeInput.value.trim()) qaBadgeInput.value = 'WEB';
      qaUrlInput.focus();
    });

    qaSlotEditor.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      qaSlotEditor.classList.add('qa-editor--dragover');
    });

    qaSlotEditor.addEventListener('dragleave', () => {
      qaSlotEditor.classList.remove('qa-editor--dragover');
    });

    qaSlotEditor.addEventListener('drop', async (e) => {
      e.preventDefault();
      qaSlotEditor.classList.remove('qa-editor--dragover');
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const filePath = window.flexAPI.quickAccess.getPathForFile(file);
      if (filePath) {
        await assignSlotFromPath(filePath);
      }
    });

    qaSlotEditor.addEventListener('submit', async (e) => {
      e.preventDefault();
      const target = draftTileKind === 'url' ? qaUrlInput.value.trim() : draftTileTarget;
      const res = await window.flexAPI.quickAccess.saveTile({
        id: selectedTileId,
        label: qaLabelInput.value,
        icon: qaBadgeInput.value,
        kind: draftTileKind,
        target
      });
      if (!res?.ok) {
        showToast(res?.message || 'Failed to save slot');
        return;
      }
      currentTiles = res.tiles;
      renderQuickAccess(currentTiles);
      populateSlotEditor(selectedTileId);
      showToast(`Saved ${res.tile.label}`);
    });

    qaClearBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.quickAccess.clearTile(selectedTileId);
      if (!res?.ok) {
        showToast(res?.message || 'Failed to clear slot');
        return;
      }
      currentTiles = res.tiles;
      renderQuickAccess(currentTiles);
      populateSlotEditor(selectedTileId);
      showToast('Slot cleared');
    });

    async function setSettingsViewOpen(open, initialPage = 'root', slotId = null) {
      mainView.hidden = open;
      settingsView.hidden = !open;
      settingsBtn.classList.toggle('icon-btn--active', open);
      await window.flexAPI.panel.setSettingsOpen(open);
      if (open) {
        await loadQuickAccessState();
        await loadBackgroundSettings();
        setSettingsTab(initialPage);
        populateSlotEditor(slotId || selectedTileId || currentTiles[0]?.id);
        populateContactForm(currentContacts[0] || null);
      }
    }

    openSettingsForSlot = (slotId) => {
      setSettingsViewOpen(true, 'qa', slotId);
    };

    settingsBtn.addEventListener('click', () => {
      const opening = settingsView.hidden;
      setSettingsViewOpen(opening, 'root');
    });

    settingsBackBtn.addEventListener('click', () => {
      if (activeSettingsPage !== 'root') {
        setSettingsTab('root');
      } else {
        setSettingsViewOpen(false);
      }
    });

    addContactBtn.addEventListener('click', () => {
      populateContactForm(null);
      nameInput.focus();
    });

    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await window.flexAPI.quickAccess.saveContact({
        id: selectedContactId,
        name: nameInput.value,
        phone: phoneInput.value,
        initials: initialsInput.value
      });
      if (!res?.ok) {
        showToast(res?.message || 'Failed to save contact');
        return;
      }
      currentContacts = res.contacts;
      renderContacts(currentContacts);
      populateContactForm(res.contact);
      showToast(`Saved ${res.contact.name}`);
    });

    deleteContactBtn.addEventListener('click', async () => {
      if (!selectedContactId) return;
      const res = await window.flexAPI.quickAccess.deleteContact(selectedContactId);
      if (!res?.ok) {
        showToast(res?.message || 'Failed to delete contact');
        return;
      }
      currentContacts = res.contacts;
      renderContacts(currentContacts);
      populateContactForm(currentContacts[0] || null);
      showToast('Contact deleted');
    });

    // Prevent Electron from navigating when files are dropped anywhere in the window
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());

    const handlePickedOrDroppedFiles = async (fileList) => {
      const paths = Array.from(fileList || [])
        .map((file) => window.flexAPI.quickShare.getPathForFile(file))
        .filter(Boolean);
      if (paths.length === 0) return;
      const res = await window.flexAPI.quickShare.addFiles(paths);
      if (res?.ok && Array.isArray(res.items)) {
        renderQuickShare(res.items);
        showToast(`Added ${res.addedCount} file${res.addedCount === 1 ? '' : 's'} to Quick Share`);
      } else if (res?.message) {
        showToast(res.message);
      }
    };

    document.getElementById('btn-quickshare-add').addEventListener('click', async () => {
      const res = await window.flexAPI.quickShare.pickFiles();
      if (res?.ok && Array.isArray(res.items)) {
        renderQuickShare(res.items);
        showToast(`Added ${res.addedCount} file${res.addedCount === 1 ? '' : 's'} to Quick Share`);
      } else if (res?.message && !res?.canceled) {
        showToast(res.message);
      }
    });

    const rightPane = document.querySelector('.right-pane');
    const dropzone = document.getElementById('quick-share-dropzone');
    let dragLeaveClearTimer = null;

    const hasDraggedFiles = (e) =>
      Boolean(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));

    const clearQuickShareDragState = () => {
      if (dragLeaveClearTimer) {
        clearTimeout(dragLeaveClearTimer);
        dragLeaveClearTimer = null;
      }
      rightPane.classList.remove('right-pane--dragover');
      dropzone.classList.remove('drop-zone--active');
      window.flexAPI.panel.setDraggingFile(false);
    };

    window.flexAPI.panel.onDragHighlight((active) => {
      if (active) {
        if (dragLeaveClearTimer) {
          clearTimeout(dragLeaveClearTimer);
          dragLeaveClearTimer = null;
        }
        rightPane.classList.add('right-pane--dragover');
        dropzone.classList.add('drop-zone--active');
      } else {
        clearQuickShareDragState();
      }
    });

    window.addEventListener('dragenter', (e) => {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (dragLeaveClearTimer) {
        clearTimeout(dragLeaveClearTimer);
        dragLeaveClearTimer = null;
      }
      window.flexAPI.panel.setDraggingFile(true);
    });

    window.addEventListener('dragleave', (e) => {
      if (e.relatedTarget === null) {
        if (dragLeaveClearTimer) clearTimeout(dragLeaveClearTimer);
        dragLeaveClearTimer = setTimeout(() => {
          dragLeaveClearTimer = null;
          clearQuickShareDragState();
        }, 250);
      }
    });

    window.addEventListener('dragend', () => {
      clearQuickShareDragState();
    });

    window.addEventListener('drop', () => {
      clearQuickShareDragState();
    });

    dropzone.addEventListener('click', async () => {
      const res = await window.flexAPI.quickShare.pickFiles();
      if (res?.ok && Array.isArray(res.items)) {
        renderQuickShare(res.items);
        showToast(`Added ${res.addedCount} file${res.addedCount === 1 ? '' : 's'} to Quick Share`);
      } else if (res?.message && !res?.canceled) {
        showToast(res.message);
      }
    });

    [rightPane, dropzone].forEach((target) => {
      target.addEventListener('dragover', (e) => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
        e.preventDefault();
        rightPane.classList.add('right-pane--dragover');
        dropzone.classList.add('drop-zone--active');
      });
      target.addEventListener('dragleave', (e) => {
        if (target === rightPane && rightPane.contains(e.relatedTarget)) return;
        rightPane.classList.remove('right-pane--dragover');
        dropzone.classList.remove('drop-zone--active');
      });
      target.addEventListener('drop', (e) => {
        e.preventDefault();
        rightPane.classList.remove('right-pane--dragover');
        dropzone.classList.remove('drop-zone--active');
        if (e.dataTransfer?.files?.length) {
          handlePickedOrDroppedFiles(e.dataTransfer.files);
        }
      });
    });

    const subViewIds = ['settings-view', 'timer-view', 'todos-view', 'workspace-view', 'vault-view'];

    async function openSubView(viewId) {
      mainView.hidden = true;
      subViewIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.hidden = id !== viewId;
      });
      settingsBtn.classList.toggle('icon-btn--active', viewId === 'settings-view');
      await window.flexAPI.panel.setSettingsOpen(true);
    }

    async function closeSubViews() {
      subViewIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.hidden = true;
      });
      mainView.hidden = false;
      settingsBtn.classList.remove('icon-btn--active');
      await window.flexAPI.panel.setSettingsOpen(false);
    }

    document.querySelectorAll('[data-subview-back]').forEach((btn) => {
      btn.addEventListener('click', () => closeSubViews());
    });

    window.FlexUI = { showToast, openSubView, closeSubViews };

    document.querySelectorAll('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.tool;
        if (key === 'localMesh') {
          const res = await window.flexAPI.tools.localMeshAction('open');
          showToast(res?.message || 'LocalMesh module not implemented yet');
          return;
        }
        if (window.FlexToolsUI && typeof window.FlexToolsUI.openTool === 'function') {
          window.FlexToolsUI.openTool(key);
        }
      });
    });

    window.flexAPI.onTrayAction((data) => {
      if (data?.action === 'settings-placeholder') {
        const settingsView = document.getElementById('settings-view');
        if (settingsView.hidden) {
          document.getElementById('btn-settings').click();
        }
      }
    });

    window.flexAPI.quickShare.onUpdate((payload) => {
      if (Array.isArray(payload?.items)) {
        renderQuickShare(payload.items);
      }
    });

    // Pause auto-hide while user is holding pointer, dragging, or typing in an input/modal
    let pointerActive = false;
    let dragActive = false;
    let inputFocused = false;
    const syncAutoHidePause = () => {
      window.flexAPI.panel.setAutoHidePaused(pointerActive || dragActive || inputFocused);
    };

    window.addEventListener('pointerdown', () => {
      pointerActive = true;
      syncAutoHidePause();
    });
    window.addEventListener('pointerup', () => {
      pointerActive = false;
      syncAutoHidePause();
    });
    window.addEventListener('pointercancel', () => {
      pointerActive = false;
      syncAutoHidePause();
    });
    window.addEventListener('blur', () => {
      pointerActive = false;
      dragActive = false;
      syncAutoHidePause();
    });
    window.addEventListener('dragstart', (e) => {
      if (e.defaultPrevented) return;
      dragActive = true;
      syncAutoHidePause();
    });
    window.addEventListener('dragend', () => {
      dragActive = false;
      syncAutoHidePause();
    });
    window.addEventListener('drop', () => {
      dragActive = false;
      syncAutoHidePause();
    });
    document.addEventListener('focusin', (e) => {
      const el = e.target;
      if (el && (el.matches('input:not([type="range"]), textarea, select, [contenteditable="true"]') || el.closest('[data-keep-open]'))) {
        inputFocused = true;
        syncAutoHidePause();
      }
    });
    document.addEventListener('focusout', () => {
      setTimeout(() => {
        const active = document.activeElement;
        inputFocused = Boolean(
          active && (active.matches('input:not([type="range"]), textarea, select, [contenteditable="true"]') || active.closest('[data-keep-open]'))
        );
        syncAutoHidePause();
      }, 0);
    });

    window.flexAPI.onPanelVisibility((isVisible) => {
      if (!isVisible) {
        pointerActive = false;
        dragActive = false;
        inputFocused = false;
        closeSubViews();
      }
    });
  }

  function initMediaWidget() {
    const cardEl = document.getElementById('media-widget');
    const titleEl = document.getElementById('media-title');
    const subtitleEl = document.getElementById('media-subtitle');
    const prevBtn = document.getElementById('media-prev');
    const playPauseBtn = document.getElementById('media-play-pause');
    const nextBtn = document.getElementById('media-next');
    const seekRowEl = document.getElementById('media-seek-row');
    const seekInput = document.getElementById('media-seek');
    const timeCurrentEl = document.getElementById('media-time-current');
    const timeTotalEl = document.getElementById('media-time-total');

    let mediaState = {
      hasMedia: false,
      isPlaying: false,
      positionMs: 0,
      durationMs: 0,
      canSeek: false
    };
    let isDragging = false;
    let lastTickAt = Date.now();
    let pollTimer = null;
    let tickTimer = null;

    function formatTime(ms) {
      const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    function renderSeekBar() {
      if (isDragging) return;
      const hasDuration = mediaState.hasMedia && mediaState.durationMs > 0;
      const clampedPos = hasDuration
        ? Math.min(mediaState.positionMs, mediaState.durationMs)
        : 0;

      seekInput.max = hasDuration ? String(mediaState.durationMs) : '100';
      seekInput.value = hasDuration ? String(clampedPos) : '0';
      seekInput.disabled = !hasDuration || !mediaState.canSeek;
      seekRowEl.classList.toggle('media-seek-row--disabled', !hasDuration || !mediaState.canSeek);
      timeCurrentEl.textContent = formatTime(clampedPos);
      timeTotalEl.textContent = formatTime(hasDuration ? mediaState.durationMs : 0);
    }

    function applyMediaState(next) {
      mediaState = {
        hasMedia: Boolean(next?.hasMedia),
        isPlaying: Boolean(next?.isPlaying),
        positionMs: Number(next?.positionMs) || 0,
        durationMs: Number(next?.durationMs) || 0,
        canSeek: Boolean(next?.canSeek),
        title: next?.title || '',
        artist: next?.artist || '',
        app: next?.app || ''
      };
      lastTickAt = Date.now();

      cardEl.classList.toggle('media-card--idle', !mediaState.hasMedia);
      prevBtn.disabled = !mediaState.hasMedia;
      playPauseBtn.disabled = !mediaState.hasMedia;
      nextBtn.disabled = !mediaState.hasMedia;

      if (!mediaState.hasMedia) {
        titleEl.innerHTML = '<span class="marquee-inner">No media playing</span>';
        subtitleEl.textContent = 'Windows Media Controls';
        playPauseBtn.innerHTML = '&#9654;';
      } else {
        const inner = document.createElement('span');
        inner.className = 'marquee-inner';
        inner.textContent = mediaState.title || 'Unknown Title';
        titleEl.innerHTML = '';
        titleEl.appendChild(inner);
        const parts = [mediaState.artist, mediaState.app].filter(Boolean);
        subtitleEl.textContent = parts.length ? parts.join(' \u2022 ') : 'Playing';
        playPauseBtn.innerHTML = mediaState.isPlaying ? '&#10074;&#10074;' : '&#9654;';
      }

      renderSeekBar();
    }

    async function refreshMedia() {
      try {
        const state = await window.flexAPI.media.getState();
        applyMediaState(state);
      } catch (err) {
        console.warn('[FlexPanel UI] Media poll failed:', err);
      }
    }

    function startPolling() {
      if (!pollTimer) {
        refreshMedia();
        pollTimer = setInterval(refreshMedia, 2000);
      }
      if (!tickTimer) {
        lastTickAt = Date.now();
        tickTimer = setInterval(() => {
          const now = Date.now();
          const delta = now - lastTickAt;
          lastTickAt = now;
          if (mediaState.hasMedia && mediaState.isPlaying && mediaState.durationMs > 0 && !isDragging) {
            mediaState.positionMs = Math.min(mediaState.durationMs, mediaState.positionMs + delta);
            renderSeekBar();
          }
        }, 500);
      }
    }

    function stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    }

    attachHoverMarquee(cardEl, titleEl);

    prevBtn.addEventListener('click', async () => {
      await window.flexAPI.media.control('previous');
      setTimeout(refreshMedia, 250);
    });

    playPauseBtn.addEventListener('click', async () => {
      await window.flexAPI.media.control('playPause');
      setTimeout(refreshMedia, 200);
    });

    nextBtn.addEventListener('click', async () => {
      await window.flexAPI.media.control('next');
      setTimeout(refreshMedia, 250);
    });

    seekInput.addEventListener('pointerdown', () => {
      isDragging = true;
    });

    seekInput.addEventListener('input', () => {
      isDragging = true;
      timeCurrentEl.textContent = formatTime(Number(seekInput.value));
    });

    seekInput.addEventListener('change', async () => {
      const targetMs = Number(seekInput.value) || 0;
      mediaState.positionMs = targetMs;
      lastTickAt = Date.now();
      isDragging = false;
      await window.flexAPI.media.seek(targetMs);
      setTimeout(refreshMedia, 250);
    });

    window.addEventListener('pointerup', () => {
      if (isDragging) {
        isDragging = false;
      }
    });

    window.flexAPI.onPanelVisibility((isVisible) => {
      if (isVisible) {
        startPolling();
      } else {
        stopPolling();
      }
    });

    const panelShell = document.querySelector('.panel-shell');
    window.flexAPI.onPanelAnimate((phase) => {
      if (!panelShell) return;
      if (phase === 'enter') {
        requestAnimationFrame(() => {
          panelShell.classList.remove('panel-shell--collapsed');
        });
      } else if (phase === 'exit') {
        panelShell.classList.add('panel-shell--collapsed');
      }
    });

    if (document.visibilityState === 'visible') {
      startPolling();
    }
  }

  loadQuickAccessState();
  renderQuickShare();
  wireControls();
  initMediaWidget();
})();
