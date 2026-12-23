const fs = require('node:fs');
const path = require('node:path');
const { app, shell } = require('electron');

let storagePath = null;
let store = null;

function getStoragePath() {
  if (!storagePath) {
    storagePath = path.join(app.getPath('userData'), 'tools.json');
  }
  return storagePath;
}

function writeAtomic(data) {
  const filePath = getStoragePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function ensureLoaded() {
  if (store) return store;

  const filePath = getStoragePath();
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && Array.isArray(parsed.todos) && Array.isArray(parsed.workspaces)) {
        store = {
          todos: parsed.todos.map((t) => ({ ...t })),
          workspaces: parsed.workspaces.map((w) => ({
            ...w,
            items: Array.isArray(w.items) ? w.items.map((item) => ({ ...item })) : []
          }))
        };
        return store;
      }
    }
  } catch (err) {
    console.warn('[Tools] Failed to load tools.json, seeding empty:', err.message);
  }

  store = { todos: [], workspaces: [] };
  try {
    writeAtomic(store);
  } catch (err) {
    console.warn('[Tools] Failed to seed tools.json:', err.message);
  }
  return store;
}

function listTodos() {
  const data = ensureLoaded();
  return { ok: true, todos: data.todos.map((t) => ({ ...t })) };
}

function saveTodo(todo) {
  const data = ensureLoaded();
  const text = typeof todo?.text === 'string' ? todo.text.trim() : '';
  if (!text) {
    return { ok: false, message: 'Task text is required' };
  }

  const id = typeof todo?.id === 'string' && todo.id.trim() ? todo.id.trim() : `todo-${Date.now()}`;
  const existing = data.todos.find((t) => t.id === id);
  if (existing) {
    existing.text = text;
    if (typeof todo.done === 'boolean') existing.done = todo.done;
  } else {
    data.todos.unshift({
      id,
      text,
      done: Boolean(todo?.done),
      createdAt: Date.now()
    });
  }

  writeAtomic(data);
  return listTodos();
}

function toggleTodo(id) {
  const data = ensureLoaded();
  const item = data.todos.find((t) => t.id === id);
  if (!item) {
    return { ok: false, message: 'Task not found' };
  }
  item.done = !item.done;
  writeAtomic(data);
  return listTodos();
}

function deleteTodo(id) {
  const data = ensureLoaded();
  const prevLen = data.todos.length;
  data.todos = data.todos.filter((t) => t.id !== id);
  if (data.todos.length === prevLen) {
    return { ok: false, message: 'Task not found' };
  }
  writeAtomic(data);
  return listTodos();
}

function listWorkspaces() {
  const data = ensureLoaded();
  return {
    ok: true,
    workspaces: data.workspaces.map((w) => ({
      ...w,
      items: (w.items || []).map((item) => ({ ...item }))
    }))
  };
}

function saveWorkspace(workspace) {
  const data = ensureLoaded();
  const name = typeof workspace?.name === 'string' ? workspace.name.trim() : '';
  if (!name) {
    return { ok: false, message: 'Workspace name is required' };
  }

  const rawItems = Array.isArray(workspace?.items) ? workspace.items : [];
  const items = rawItems
    .map((item) => ({
      type: item?.type === 'folder' || item?.type === 'url' ? item.type : 'app',
      target: typeof item?.target === 'string' ? item.target.trim() : ''
    }))
    .filter((item) => item.target.length > 0);

  if (items.length === 0) {
    return { ok: false, message: 'Add at least one app, folder, or URL' };
  }

  const id = typeof workspace?.id === 'string' && workspace.id.trim() ? workspace.id.trim() : `ws-${Date.now()}`;
  const normalized = { id, name, items };
  const idx = data.workspaces.findIndex((w) => w.id === id);
  if (idx !== -1) {
    data.workspaces[idx] = normalized;
  } else {
    data.workspaces.push(normalized);
  }

  writeAtomic(data);
  return { ok: true, workspace: normalized, ...listWorkspaces() };
}

function deleteWorkspace(id) {
  const data = ensureLoaded();
  const prevLen = data.workspaces.length;
  data.workspaces = data.workspaces.filter((w) => w.id !== id);
  if (data.workspaces.length === prevLen) {
    return { ok: false, message: 'Workspace not found' };
  }
  writeAtomic(data);
  return listWorkspaces();
}

async function launchWorkspace(id) {
  const data = ensureLoaded();
  const ws = data.workspaces.find((w) => w.id === id);
  if (!ws) {
    return { ok: false, message: 'Workspace not found' };
  }

  let launched = 0;
  const failed = [];

  for (const item of ws.items || []) {
    try {
      if (item.type === 'url' || /^https?:\/\//i.test(item.target)) {
        await shell.openExternal(item.target);
        launched += 1;
      } else {
        const errMsg = await shell.openPath(item.target);
        if (errMsg) {
          failed.push(item.target);
        } else {
          launched += 1;
        }
      }
    } catch {
      failed.push(item.target);
    }
  }

  if (failed.length > 0) {
    return {
      ok: launched > 0,
      launched,
      failed,
      message: `Launched ${launched}, failed ${failed.length} target(s)`
    };
  }

  return {
    ok: true,
    launched,
    failed: [],
    message: `Launched ${ws.name} (${launched} item${launched === 1 ? '' : 's'})`
  };
}

module.exports = {
  listTodos,
  saveTodo,
  toggleTodo,
  deleteTodo,
  listWorkspaces,
  saveWorkspace,
  deleteWorkspace,
  launchWorkspace
};
