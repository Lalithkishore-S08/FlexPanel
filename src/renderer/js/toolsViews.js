(() => {
  const showToast = (msg) => window.FlexUI?.showToast(msg);

  // ========================
  // 1. Timer (Countdown + Stopwatch)
  // ========================
  function initTimer() {
    const dashboardMeta = document.querySelector('#tool-timer .tool-meta');
    const readoutEl = document.getElementById('timer-readout');
    const modeCountdownBtn = document.getElementById('timer-mode-countdown');
    const modeStopwatchBtn = document.getElementById('timer-mode-stopwatch');
    const countdownInputsEl = document.getElementById('timer-countdown-inputs');
    const minInput = document.getElementById('timer-min-input');
    const secInput = document.getElementById('timer-sec-input');
    const startBtn = document.getElementById('btn-timer-start');
    const resetBtn = document.getElementById('btn-timer-reset');

    let mode = 'countdown'; // 'countdown' | 'stopwatch'
    let running = false;
    let remainingMs = 5 * 60 * 1000;
    let elapsedMs = 0;
    let lastTickAt = 0;
    let intervalId = null;

    function formatHMS(ms) {
      const totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
      const hrs = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;
      return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
    }

    function formatStopwatchHMS(ms) {
      const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
      const hrs = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;
      return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
    }

    function getConfiguredCountdownMs() {
      const mins = Math.max(0, Math.min(999, parseInt(minInput.value, 10) || 0));
      const secs = Math.max(0, Math.min(59, parseInt(secInput.value, 10) || 0));
      return (mins * 60 + secs) * 1000;
    }

    function renderTimer() {
      const formatted = mode === 'countdown' ? formatHMS(remainingMs) : formatStopwatchHMS(elapsedMs);
      readoutEl.textContent = formatted;
      if (dashboardMeta) dashboardMeta.textContent = formatted;
      startBtn.textContent = running ? 'Pause' : 'Start';
      countdownInputsEl.hidden = mode !== 'countdown' || running;
      modeCountdownBtn.classList.toggle('mode-pill--active', mode === 'countdown');
      modeStopwatchBtn.classList.toggle('mode-pill--active', mode === 'stopwatch');
    }

    function stopInterval() {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
      running = false;
    }

    function tick() {
      const now = Date.now();
      const delta = now - lastTickAt;
      lastTickAt = now;

      if (mode === 'countdown') {
        remainingMs = Math.max(0, remainingMs - delta);
        if (remainingMs <= 0) {
          stopInterval();
          renderTimer();
          showToast('Timer finished!');
          try {
            new Notification('FlexPanel Timer', { body: 'Countdown finished!' });
          } catch {
            // Notification permission/platform fallback
          }
          return;
        }
      } else {
        elapsedMs += delta;
      }
      renderTimer();
    }

    modeCountdownBtn.addEventListener('click', () => {
      stopInterval();
      mode = 'countdown';
      remainingMs = getConfiguredCountdownMs();
      renderTimer();
    });

    modeStopwatchBtn.addEventListener('click', () => {
      stopInterval();
      mode = 'stopwatch';
      elapsedMs = 0;
      renderTimer();
    });

    [minInput, secInput].forEach((input) => {
      input.addEventListener('change', () => {
        if (!running && mode === 'countdown') {
          remainingMs = getConfiguredCountdownMs();
          renderTimer();
        }
      });
    });

    startBtn.addEventListener('click', () => {
      if (running) {
        stopInterval();
        renderTimer();
        return;
      }
      if (mode === 'countdown' && remainingMs <= 0) {
        remainingMs = getConfiguredCountdownMs();
        if (remainingMs <= 0) {
          showToast('Set a duration above 0:00');
          return;
        }
      }
      running = true;
      lastTickAt = Date.now();
      intervalId = setInterval(tick, 250);
      renderTimer();
    });

    resetBtn.addEventListener('click', () => {
      stopInterval();
      if (mode === 'countdown') {
        remainingMs = getConfiguredCountdownMs();
      } else {
        elapsedMs = 0;
      }
      renderTimer();
    });

    renderTimer();
  }

  // ========================
  // 2. To-do List
  // ========================
  let todosState = [];

  function initTodos() {
    const dashboardMeta = document.querySelector('#tool-todos .tool-meta');
    const summaryEl = document.getElementById('todos-summary');
    const listEl = document.getElementById('todos-list');
    const addForm = document.getElementById('todo-add-form');
    const textInput = document.getElementById('todo-text-input');

    function renderTodos(todos) {
      todosState = Array.isArray(todos) ? todos : [];
      const openCount = todosState.filter((t) => !t.done).length;
      const label = `${openCount} task${openCount === 1 ? '' : 's'}`;
      if (dashboardMeta) dashboardMeta.textContent = label;
      if (summaryEl) summaryEl.textContent = label;

      listEl.innerHTML = '';
      todosState.forEach((todo) => {
        const row = document.createElement('div');
        row.className = 'todo-row';
        row.setAttribute('role', 'listitem');

        const check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'todo-check';
        check.checked = Boolean(todo.done);
        check.addEventListener('change', async () => {
          const res = await window.flexAPI.tools.toggleTodo(todo.id);
          if (res?.ok) renderTodos(res.todos);
        });

        const text = document.createElement('span');
        text.className = `todo-text${todo.done ? ' todo-text--done' : ''}`;
        text.textContent = todo.text;

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'settings-add-btn';
        delBtn.textContent = '\u00d7';
        delBtn.title = 'Delete task';
        delBtn.addEventListener('click', async () => {
          const res = await window.flexAPI.tools.deleteTodo(todo.id);
          if (res?.ok) renderTodos(res.todos);
        });

        row.appendChild(check);
        row.appendChild(text);
        row.appendChild(delBtn);
        listEl.appendChild(row);
      });
    }

    async function refreshTodos() {
      const res = await window.flexAPI.tools.listTodos();
      if (res?.ok) renderTodos(res.todos);
    }

    addForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = textInput.value.trim();
      if (!text) return;
      const res = await window.flexAPI.tools.saveTodo({ text });
      if (res?.ok) {
        textInput.value = '';
        renderTodos(res.todos);
      } else if (res?.message) {
        showToast(res.message);
      }
    });

    refreshTodos();
    return { refreshTodos };
  }

  // ========================
  // 3. Workspace Launcher
  // ========================
  function initWorkspaces() {
    const listEl = document.getElementById('workspaces-list');
    const newBtn = document.getElementById('btn-new-workspace');
    const form = document.getElementById('workspace-form');
    const heading = document.getElementById('workspace-form-heading');
    const nameInput = document.getElementById('ws-name-input');
    const itemsEditor = document.getElementById('ws-items-editor');
    const addItemBtn = document.getElementById('btn-ws-add-item');
    const deleteBtn = document.getElementById('btn-ws-delete');

    let workspaces = [];
    let selectedWsId = null;
    let draftItems = [{ type: 'app', target: '' }];

    function renderItemsEditor() {
      itemsEditor.innerHTML = '';
      draftItems.forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'ws-item-row';

        const select = document.createElement('select');
        select.className = 'ws-type-select';
        ['app', 'folder', 'url'].forEach((t) => {
          const opt = document.createElement('option');
          opt.value = t;
          opt.textContent = t.toUpperCase();
          opt.selected = item.type === t;
          select.appendChild(opt);
        });
        select.addEventListener('change', () => {
          draftItems[idx].type = select.value;
        });

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'form-input';
        input.value = item.target;
        input.placeholder = item.type === 'url' ? 'https://...' : 'C:\\path\\to\\target';
        input.addEventListener('input', () => {
          draftItems[idx].target = input.value;
        });

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'settings-add-btn';
        removeBtn.textContent = '\u00d7';
        removeBtn.addEventListener('click', () => {
          if (draftItems.length > 1) {
            draftItems.splice(idx, 1);
            renderItemsEditor();
          }
        });

        row.appendChild(select);
        row.appendChild(input);
        row.appendChild(removeBtn);
        itemsEditor.appendChild(row);
      });
    }

    function populateWorkspaceForm(ws) {
      if (ws) {
        selectedWsId = ws.id;
        heading.textContent = 'Edit Workspace';
        nameInput.value = ws.name || '';
        draftItems = (ws.items && ws.items.length)
          ? ws.items.map((item) => ({ ...item }))
          : [{ type: 'app', target: '' }];
        deleteBtn.hidden = false;
      } else {
        selectedWsId = null;
        heading.textContent = 'New Workspace';
        nameInput.value = '';
        draftItems = [{ type: 'app', target: '' }];
        deleteBtn.hidden = true;
      }
      renderItemsEditor();
    }

    function renderWorkspacesList() {
      listEl.innerHTML = '';
      workspaces.forEach((ws) => {
        const card = document.createElement('div');
        card.className = 'ws-card';
        card.setAttribute('role', 'listitem');

        const info = document.createElement('div');
        info.className = 'ws-card-info';
        info.title = 'Click to edit preset';
        info.innerHTML = `
          <span class="settings-contact-name">${ws.name}</span>
          <span class="settings-contact-phone">${(ws.items || []).length} target(s)</span>
        `;
        info.addEventListener('click', () => populateWorkspaceForm(ws));

        const launchBtn = document.createElement('button');
        launchBtn.type = 'button';
        launchBtn.className = 'vault-copy-btn';
        launchBtn.textContent = 'Launch';
        launchBtn.addEventListener('click', async () => {
          const res = await window.flexAPI.tools.launchWorkspace(ws.id);
          showToast(res?.message || 'Workspace launch failed');
        });

        card.appendChild(info);
        card.appendChild(launchBtn);
        listEl.appendChild(card);
      });
    }

    async function refreshWorkspaces() {
      const res = await window.flexAPI.tools.listWorkspaces();
      if (res?.ok) {
        workspaces = res.workspaces;
        renderWorkspacesList();
      }
    }

    newBtn.addEventListener('click', () => {
      populateWorkspaceForm(null);
      nameInput.focus();
    });

    addItemBtn.addEventListener('click', () => {
      draftItems.push({ type: 'app', target: '' });
      renderItemsEditor();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await window.flexAPI.tools.saveWorkspace({
        id: selectedWsId,
        name: nameInput.value,
        items: draftItems
      });
      if (!res?.ok) {
        showToast(res?.message || 'Failed to save workspace');
        return;
      }
      workspaces = res.workspaces;
      renderWorkspacesList();
      populateWorkspaceForm(res.workspace);
      showToast(`Saved ${res.workspace.name}`);
    });

    deleteBtn.addEventListener('click', async () => {
      if (!selectedWsId) return;
      const res = await window.flexAPI.tools.deleteWorkspace(selectedWsId);
      if (res?.ok) {
        workspaces = res.workspaces;
        renderWorkspacesList();
        populateWorkspaceForm(null);
        showToast('Workspace deleted');
      }
    });

    renderItemsEditor();
    return { refreshWorkspaces };
  }

  // ========================
  // 4. Password Vault (KeePass .kdbx)
  // ========================
  function initVault() {
    const lockBtn = document.getElementById('btn-vault-lock');
    const lockedPane = document.getElementById('vault-locked-pane');
    const unlockedPane = document.getElementById('vault-unlocked-pane');
    const filePathEl = document.getElementById('vault-file-path');
    const pickBtn = document.getElementById('btn-vault-pick');
    const passInput = document.getElementById('vault-password-input');
    const errorEl = document.getElementById('vault-error');
    const searchInput = document.getElementById('vault-search-input');
    const entriesListEl = document.getElementById('vault-entries-list');

    let selectedFilePath = '';

    function showVaultError(msg) {
      if (!msg) {
        errorEl.hidden = true;
        errorEl.textContent = '';
      } else {
        errorEl.hidden = false;
        errorEl.textContent = msg;
      }
    }

    function renderEntries(entries) {
      entriesListEl.innerHTML = '';
      (entries || []).forEach((entry) => {
        const card = document.createElement('div');
        card.className = 'vault-entry-card';
        card.setAttribute('role', 'listitem');

        const meta = document.createElement('div');
        meta.className = 'settings-contact-meta';

        const title = document.createElement('span');
        title.className = 'settings-contact-name';
        title.textContent = entry.title;

        const sub = document.createElement('span');
        sub.className = 'settings-contact-phone';
        sub.textContent = [entry.username, entry.group].filter(Boolean).join(' \u2022 ') || 'No username';

        meta.appendChild(title);
        meta.appendChild(sub);

        const actions = document.createElement('div');
        actions.className = 'vault-entry-actions';

        const copyUserBtn = document.createElement('button');
        copyUserBtn.type = 'button';
        copyUserBtn.className = 'vault-copy-btn';
        copyUserBtn.textContent = 'User';
        copyUserBtn.title = 'Copy username';
        copyUserBtn.addEventListener('click', async () => {
          const res = await window.flexAPI.vault.copyField(entry.id, 'username');
          showToast(res?.message || 'Username copied');
        });

        const copyPassBtn = document.createElement('button');
        copyPassBtn.type = 'button';
        copyPassBtn.className = 'vault-copy-btn';
        copyPassBtn.textContent = 'Pass';
        copyPassBtn.title = 'Copy password (auto-clears in 20s)';
        copyPassBtn.addEventListener('click', async () => {
          const res = await window.flexAPI.vault.copyField(entry.id, 'password');
          showToast(res?.message || 'Copied — auto-clears in 20s');
        });

        actions.appendChild(copyUserBtn);
        actions.appendChild(copyPassBtn);
        card.appendChild(meta);
        card.appendChild(actions);
        entriesListEl.appendChild(card);
      });
    }

    async function refreshSearch() {
      const res = await window.flexAPI.vault.search(searchInput.value);
      if (res?.ok) {
        renderEntries(res.entries);
      }
    }

    async function syncVaultView() {
      const state = await window.flexAPI.vault.getState();
      selectedFilePath = state?.filePath || '';
      filePathEl.textContent = selectedFilePath || 'No file selected';

      const unlocked = Boolean(state?.unlocked);
      lockedPane.hidden = unlocked;
      unlockedPane.hidden = !unlocked;
      lockBtn.hidden = !unlocked;

      if (unlocked) {
        await refreshSearch();
      }
    }

    pickBtn.addEventListener('click', async () => {
      const res = await window.flexAPI.vault.pickFile();
      if (res?.ok && res.filePath) {
        selectedFilePath = res.filePath;
        filePathEl.textContent = selectedFilePath;
        showVaultError('');
      }
    });

    lockedPane.addEventListener('submit', async (e) => {
      e.preventDefault();
      showVaultError('');
      const masterPassword = passInput.value;
      const res = await window.flexAPI.vault.unlock(selectedFilePath, masterPassword);
      if (!res?.ok) {
        showVaultError(res?.message || 'Failed to unlock database');
        return;
      }
      passInput.value = '';
      searchInput.value = '';
      await syncVaultView();
      showToast(`Unlocked ${res.count} entries`);
    });

    lockBtn.addEventListener('click', async () => {
      await window.flexAPI.vault.lock();
      searchInput.value = '';
      entriesListEl.innerHTML = '';
      await syncVaultView();
      showToast('Vault locked');
    });

    searchInput.addEventListener('input', refreshSearch);

    return { syncVaultView };
  }

  initTimer();
  const todosApi = initTodos();
  const workspacesApi = initWorkspaces();
  const vaultApi = initVault();

  window.FlexToolsUI = {
    async openTool(key) {
      if (!window.FlexUI) return;
      if (key === 'timer') {
        await window.FlexUI.openSubView('timer-view');
      } else if (key === 'todos') {
        await todosApi.refreshTodos();
        await window.FlexUI.openSubView('todos-view');
      } else if (key === 'workspace') {
        await workspacesApi.refreshWorkspaces();
        await window.FlexUI.openSubView('workspace-view');
      } else if (key === 'vault') {
        await vaultApi.syncVaultView();
        await window.FlexUI.openSubView('vault-view');
      }
    }
  };
})();
