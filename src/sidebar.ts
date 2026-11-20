/**
 * Musa AI - Sidebar
 * Chat history, folders, search, and tools
 */

import { 
  getChats, getChat, getCurrentChat, getFolders, getFolder, getActiveFolderId, 
  isSidebarOpen, isSidebarCollapsed, isMobile,
  setSidebarOpen, setSidebarCollapsed, setActiveFolder,
  setCurrentChat, addChat, updateChat, deleteChat,
  addFolder, updateFolder, deleteFolder,
  getSettings, getUser, getUsage,
  on, emit
} from './state';
import type { Chat, Folder } from './types';

/* ═══════════════════════════════════════════
   ELEMENTS
   ═══════════════════════════════════════════ */

let sidebar: HTMLElement | null = null;
let sidebarOverlay: HTMLElement | null = null;
let newChatBtn: HTMLButtonElement | null = null;
let searchInput: HTMLInputElement | null = null;
let folderBar: HTMLElement | null = null;
let histList: HTMLElement | null = null;
let histSectionLabel: HTMLElement | null = null;
let sbRailBtn: HTMLButtonElement | null = null;
let sbClose: HTMLButtonElement | null = null;
let sbToolsBtn: HTMLButtonElement | null = null;
let toolsSection: HTMLElement | null = null;
let usageWidget: HTMLElement | null = null;
let profileRow: HTMLElement | null = null;

/* ═══════════════════════════════════════════
   STATE
   ═══════════════════════════════════════════ */

let searchQuery = '';
let searchTimeout: ReturnType<typeof setTimeout> | null = null;
let dragState: { folderId: string; element: HTMLElement } | null = null;

/* ═══════════════════════════════════════════
   INITIALIZATION
   ═══════════════════════════════════════════ */

export function initSidebar(): void {
  sidebar = document.getElementById('sidebar');
  sidebarOverlay = document.getElementById('sbOverlay');
  newChatBtn = document.getElementById('newChatBtn') as HTMLButtonElement;
  searchInput = document.getElementById('sbSearchInput') as HTMLInputElement;
  folderBar = document.getElementById('folderBar');
  histList = document.getElementById('histList');
  histSectionLabel = document.getElementById('histSectionLabel');
  sbRailBtn = document.getElementById('sbRailBtn') as HTMLButtonElement;
  sbClose = document.getElementById('sbClose') as HTMLButtonElement;
  sbToolsBtn = document.getElementById('sbToolsBtn') as HTMLButtonElement;
  toolsSection = document.getElementById('toolsSection');
  usageWidget = document.getElementById('usageWidget');
  profileRow = document.getElementById('profileRow');
  
  if (!sidebar || !sidebarOverlay) {
    console.warn('[Sidebar] Elements not found');
    return;
  }
  
  bindEvents();
  renderFolders();
  renderHistory();
  updateUsageWidget();
  updateProfile();
  
  // Subscribe to state changes
  on('chat:created', renderHistory);
  on('chat:updated', renderHistory);
  on('chat:deleted', renderHistory);
  on('chat:selected', renderHistory);
  on('folder:created', renderFolders);
  on('folder:updated', renderFolders);
  on('folder:deleted', renderFolders);
  on('settings:changed', updateUsageWidget);
  on('usage:updated', updateUsageWidget);
  on('user:signed-in', updateProfile);
  
  // Initial render
  updateSidebarState();
}

function bindEvents(): void {
  // New chat
  newChatBtn?.addEventListener('click', startNewChat);
  
  // Search
  searchInput?.addEventListener('input', (e) => {
    searchQuery = (e.target as HTMLInputElement).value.toLowerCase();
    if (searchTimeout) clearTimeout(searchTimeout);
    searchTimeout = setTimeout(renderHistory, 150);
  });
  
  // Sidebar toggle
  sbRailBtn?.addEventListener('click', toggleSidebarCollapse);
  sbClose?.addEventListener('click', () => setSidebarOpen(false));
  sidebarOverlay?.addEventListener('click', () => setSidebarOpen(false));
  
  // Tools menu
  sbToolsBtn?.addEventListener('click', toggleToolsMenu);
  document.addEventListener('click', (e) => {
    if (toolsSection && !toolsSection.contains(e.target as Node) && 
        sbToolsBtn && !sbToolsBtn.contains(e.target as Node)) {
      closeToolsMenu();
    }
  });
  
  // Profile click
  profileRow?.addEventListener('click', () => {
    emit('settings:open', { page: 'account' });
  });
  
  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'b') {
      e.preventDefault();
      setSidebarOpen(!isSidebarOpen());
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      startNewChat();
    }
  });
  
  // Drag and drop for folders
  setupFolderDragDrop();
}

function startNewChat(): void {
  const chat = createNewChat();
  addChat(chat);
  setCurrentChat(chat.id);
}

function createNewChat(): Chat {
  const settings = getSettings();
  return {
    id: crypto.randomUUID(),
    title: 'New conversation',
    messages: [],
    folderId: getActiveFolderId(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    model: getSettings().customInstructions ? undefined : 'gpt-5.4-nano',
    tone: settings.customInstructions ? undefined : 'default',
    mode: 'norm',
    isTemporary: false,
    isPinned: false,
  };
}

/* ═══════════════════════════════════════════
   RENDERING
   ═══════════════════════════════════════════ */

function renderFolders(): void {
  if (!folderBar) return;
  
  const folders = getFolders();
  const activeId = getActiveFolderId();
  
  folderBar.innerHTML = folders.map(folder => `
    <button class="folder-btn ${folder.id === activeId ? 'active' : ''}" 
            data-folder-id="${folder.id}"
            draggable="true"
            title="${escapeHtml(folder.name)}">
      <span class="folder-color" style="background:${folder.color || 'var(--accent)'}"></span>
      <span class="folder-name">${escapeHtml(folder.name)}</span>
      <button class="folder-menu" data-folder-id="${folder.id}" aria-label="Folder options">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>
        </svg>
      </button>
    </button>
  `).join('');
  
  // Add "All" folder at start
  folderBar.insertAdjacentHTML('afterbegin', `
    <button class="folder-btn ${!activeId ? 'active' : ''}" data-folder-id="all" title="All conversations">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
        <path d="M3.27 6.96L12 12.01l8.73-5.05"/><path d="M12 22.08V12"/>
      </svg>
      <span>All</span>
    </button>
  `);
  
  // Add "New folder" button
  folderBar.insertAdjacentHTML('beforeend', `
    <button class="folder-btn new-folder" id="newFolderBtn" title="Create folder">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
      </svg>
    </button>
  `);
  
  // Bind folder clicks
  folderBar.querySelectorAll('.folder-btn[data-folder-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.folder-menu')) return;
      const folderId = btn.getAttribute('data-folder-id');
      if (folderId === 'all') setActiveFolder(null);
      else if (folderId !== 'new-folder') setActiveFolder(folderId);
    });
  });
  
  // Bind folder menu
  folderBar.querySelectorAll('.folder-menu').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const folderId = btn.getAttribute('data-folder-id');
      if (folderId) showFolderContextMenu(folderId, btn as HTMLElement);
    });
  });
  
  // New folder
  document.getElementById('newFolderBtn')?.addEventListener('click', createFolder);
  
  // Drag and drop
  setupFolderDragDrop();
}

function renderHistory(): void {
  if (!histList || !histSectionLabel) return;
  
  const chats = getChats();
  const activeFolder = getActiveFolderId();
  const currentChat = getCurrentChat();
  const query = searchQuery;
  
  let filtered = chats.filter(chat => {
    if (activeFolder === 'all' || !activeFolder) return true;
    return chat.folderId === activeFolder;
  });
  
  if (query) {
    filtered = filtered.filter(chat => 
      chat.title.toLowerCase().includes(query) ||
      chat.messages.some(m => m.content.toLowerCase().includes(query))
    );
  }
  
  // Sort: pinned first, then by updatedAt desc
  filtered.sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
  
  if (filtered.length === 0) {
    histList.innerHTML = `
      <div class="sb-empty">
        ${query ? 'No conversations match your search.' : 'No conversations yet.<br>Start a new chat above.'}
      </div>
    `;
    return;
  }
  
  histSectionLabel.textContent = activeFolder ? 'Conversations' : 'Recents';
  
  histList.innerHTML = filtered.map(chat => `
    <button class="sb-item ${chat.id === currentChat?.id ? 'active' : ''}" 
            data-chat-id="${chat.id}"
            title="${escapeHtml(chat.title)}">
      <span class="sb-item-title">${escapeHtml(chat.title)}</span>
      <span class="sb-item-time">${formatRelativeTime(chat.updatedAt || chat.createdAt)}</span>
      <button class="sb-item-menu" data-chat-id="${chat.id}" aria-label="Chat options">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>
        </svg>
      </button>
    </button>
  `).join('');
  
  // Bind chat clicks
  histList.querySelectorAll('.sb-item[data-chat-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.sb-item-menu')) return;
      const chatId = btn.getAttribute('data-chat-id');
      if (chatId) setCurrentChat(chatId);
    });
    
    // Context menu
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const chatId = btn.getAttribute('data-chat-id');
      if (chatId) showChatContextMenu(chatId, btn as HTMLElement);
    });
  });
  
  // Bind chat menu
  histList.querySelectorAll('.sb-item-menu').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const chatId = btn.getAttribute('data-chat-id');
      if (chatId) showChatContextMenu(chatId, btn as HTMLElement);
    });
  });
}

function updateSidebarState(): void {
  if (!sidebar) return;
  
  sidebar.classList.toggle('open', isSidebarOpen());
  sidebar.classList.toggle('collapsed', isSidebarCollapsed());
  sidebarOverlay?.classList.toggle('visible', isSidebarOpen() && isMobile());
}

function toggleSidebarCollapse(): void {
  setSidebarCollapsed(!isSidebarCollapsed());
}

function toggleToolsMenu(): void {
  const isOpen = sbToolsBtn?.getAttribute('aria-expanded') === 'true';
  sbToolsBtn?.setAttribute('aria-expanded', String(!isOpen));
  toolsSection?.classList.toggle('open', !isOpen);
}

function closeToolsMenu(): void {
  sbToolsBtn?.setAttribute('aria-expanded', 'false');
  toolsSection?.classList.remove('open');
}

/* ═══════════════════════════════════════════
   FOLDER MANAGEMENT
   ═══════════════════════════════════════════ */

function createFolder(): void {
  const name = prompt('Folder name:');
  if (!name?.trim()) return;
  
  const folder: Folder = {
    id: crypto.randomUUID(),
    name: name.trim(),
    color: randomColor(),
    createdAt: Date.now(),
    chatIds: [],
  };
  
  addFolder(folder);
  setActiveFolder(folder.id);
}

function showFolderContextMenu(folderId: string, anchor: HTMLElement): void {
  const folder = getFolder(folderId);
  if (!folder) return;
  
  const menu = createContextMenu([
    { label: 'Rename', icon: 'edit', action: () => renameFolder(folderId) },
    { label: 'Change color', icon: 'palette', action: () => changeFolderColor(folderId) },
    { type: 'separator' },
    { label: 'Delete', icon: 'trash', danger: true, action: () => deleteFolder(folderId) },
  ]);
  
  showContextMenu(menu, anchor);
}

function renameFolder(folderId: string): void {
  const folder = getFolder(folderId);
  if (!folder) return;
  
  const name = prompt('New name:', folder.name);
  if (name?.trim()) updateFolder(folderId, { name: name.trim() });
}

function changeFolderColor(folderId: string): void {
  const colors = ['#6366f1', '#ec4899', '#22c55e', '#f59e0b', '#06b6d4', '#a855f7'];
  const color = prompt('Color (hex):', colors[0]);
  if (color?.match(/^#[0-9a-f]{6}$/i)) updateFolder(folderId, { color });
}

/* ═══════════════════════════════════════════
   CHAT CONTEXT MENU
   ═══════════════════════════════════════════ */

function showChatContextMenu(chatId: string, anchor: HTMLElement): void {
  const chat = getChat(chatId);
  if (!chat) return;
  
  const menu = createContextMenu([
    { label: 'Pin', icon: chat.isPinned ? 'pin-off' : 'pin', action: () => togglePin(chatId) },
    { label: 'Rename', icon: 'edit', action: () => renameChat(chatId) },
    { label: 'Duplicate', icon: 'copy', action: () => duplicateChat(chatId) },
    { label: 'Move to folder', icon: 'folder', action: () => moveChatToFolder(chatId) },
    { label: 'Export', icon: 'download', action: () => exportChat(chatId) },
    { type: 'separator' },
    { label: 'Delete', icon: 'trash', danger: true, action: () => confirmDeleteChat(chatId) },
  ]);
  
  showContextMenu(menu, anchor);
}

function togglePin(chatId: string): void {
  const chat = getChat(chatId);
  if (chat) updateChat(chatId, { isPinned: !chat.isPinned });
}

function renameChat(chatId: string): void {
  const chat = getChat(chatId);
  if (!chat) return;
  
  const name = prompt('New title:', chat.title);
  if (name?.trim()) updateChat(chatId, { title: name.trim() });
}

function duplicateChat(chatId: string): void {
  const chat = getChat(chatId);
  if (!chat) return;
  
  const newChat: Chat = {
    ...chat,
    id: crypto.randomUUID(),
    title: `${chat.title} (copy)`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  
  addChat(newChat);
  setCurrentChat(newChat.id);
}

function moveChatToFolder(chatId: string): void {
  const folders = getFolders();
  if (folders.length === 0) {
    alert('Create a folder first');
    return;
  }
  
  const options = folders.map(f => `<option value="${f.id}">${escapeHtml(f.name)}</option>`).join('');
  const select = document.createElement('select');
  select.innerHTML = `<option value="">None</option>${options}`;
  
  if (confirm(`Move to folder?\n\n${select.outerHTML}`)) {
    // This is a simplified version - in real app would use a proper modal
  }
}

function exportChat(chatId: string): void {
  const chat = getChat(chatId);
  if (!chat) return;
  
  const md = chat.messages.map(m => 
    `## ${m.role === 'user' ? 'You' : 'Musa'}\n\n${m.content}\n`
  ).join('\n---\n\n');
  
  const blob = new Blob([md], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${chat.title.replace(/[^a-z0-9]/gi, '_')}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

function confirmDeleteChat(chatId: string): void {
  if (confirm('Delete this conversation? This cannot be undone.')) {
    deleteChat(chatId);
  }
}

/* ═══════════════════════════════════════════
   CONTEXT MENU SYSTEM
   ═══════════════════════════════════════════ */

type MenuItem =
  | { type: 'separator' }
  | { label: string; icon?: string; action: () => void; danger?: boolean };

let contextMenu: HTMLElement | null = null;

function isSeparator(item: MenuItem): item is { type: 'separator' } {
  return 'type' in item;
}

function createContextMenu(items: MenuItem[]): HTMLElement {
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.innerHTML = items.map(item => {
    if (isSeparator(item)) return '<hr class="ctx-sep">';
    return `
      <button class="ctx-item ${item.danger ? 'danger' : ''}" data-action="${item.label}">
        ${item.icon ? `<span class="ctx-icon">${getIcon(item.icon)}</span>` : ''}
        <span>${escapeHtml(item.label)}</span>
      </button>
    `;
  }).join('');
  
  const actionable = items.filter(
    (item): item is Exclude<MenuItem, { type: 'separator' }> => !isSeparator(item)
  );
  menu.querySelectorAll('.ctx-item').forEach((btn, i) => {
    btn.addEventListener('click', () => {
      actionable[i].action();
      hideContextMenu();
    });
  });
  
  return menu;
}

function showContextMenu(menu: HTMLElement, anchor: HTMLElement): void {
  hideContextMenu();
  
  contextMenu = menu;
  document.body.appendChild(menu);
  
  const rect = anchor.getBoundingClientRect();
  menu.style.left = `${rect.left}px`;
  menu.style.top = `${rect.bottom + 4}px`;
  
  // Adjust if off screen
  requestAnimationFrame(() => {
    const mRect = menu.getBoundingClientRect();
    if (mRect.right > window.innerWidth) {
      menu.style.left = `${window.innerWidth - mRect.width - 8}px`;
    }
    if (mRect.bottom > window.innerHeight) {
      menu.style.top = `${rect.top - mRect.height - 4}px`;
    }
  });
  
  document.addEventListener('click', hideContextMenu, { once: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideContextMenu(); }, { once: true });
}

function hideContextMenu(): void {
  contextMenu?.remove();
  contextMenu = null;
}

function getIcon(name: string): string {
  const icons: Record<string, string> = {
    edit: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    folder: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    download: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
    'pin-off': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
    palette: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="13.5" cy="13.5" r=".5"/><circle cx="18" cy="18" r=".5"/><circle cx="6" cy="18" r=".5"/><circle cx="10.5" cy="6" r=".5"/><circle cx="18" cy="6" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.79-.113 2.6-.32"/></svg>',
  };
  return icons[name] || '';
}

/* ═══════════════════════════════════════════
   DRAG & DROP
   ═══════════════════════════════════════════ */

function setupFolderDragDrop(): void {
  const folders = folderBar?.querySelectorAll<HTMLElement>('[data-folder-id][draggable="true"]') || [];
  folders.forEach(el => {
    el.addEventListener('dragstart', handleDragStart);
    el.addEventListener('dragend', handleDragEnd);
    el.addEventListener('dragover', handleDragOver);
    el.addEventListener('drop', handleDrop);
  });
}

function handleDragStart(e: DragEvent): void {
  const target = e.target as HTMLElement;
  const folderId = target.getAttribute('data-folder-id');
  if (!folderId || folderId === 'all') { e.preventDefault(); return; }
  
  dragState = { folderId, element: target };
  target.classList.add('dragging');
  e.dataTransfer!.effectAllowed = 'move';
}

function handleDragEnd(e: DragEvent): void {
  const target = e.target as HTMLElement;
  target.classList.remove('dragging');
  dragState = null;
}

function handleDragOver(e: DragEvent): void {
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'move';
}

function handleDrop(e: DragEvent): void {
  e.preventDefault();
  if (!dragState) return;
  
  const target = e.target as HTMLElement;
  const dropTarget = target.closest('[data-folder-id]');
  if (!dropTarget) return;
  
  const targetId = dropTarget.getAttribute('data-folder-id');
  if (!targetId || targetId === 'all' || targetId === dragState.folderId) return;
  
  // Reorder folders (simplified - would need proper index tracking)
  console.log('Reorder:', dragState.folderId, '->', targetId);
}

/* ═══════════════════════════════════════════
   USAGE WIDGET
   ═══════════════════════════════════════════ */

function updateUsageWidget(): void {
  if (!usageWidget) return;
  
  const usage = getUsage();
  const callsEl = usageWidget.querySelector('#usageCallsVal');
  const tokensEl = usageWidget.querySelector('#usageTokensVal');
  const resetEl = usageWidget.querySelector('#usageResetTime');
  const barEl = usageWidget.querySelector('#usageBarFill');
  
  if (callsEl) callsEl.textContent = String(usage.calls);
  if (tokensEl) tokensEl.textContent = formatNumber(usage.tokens);
  if (resetEl) resetEl.textContent = `Resets ${formatRelativeTime(usage.resetAt)}`;
  if (barEl && usage.limit) {
    const pct = Math.min(100, (usage.calls / usage.limit.calls) * 100);
    (barEl as HTMLElement).style.width = `${pct}%`;
  }
}

/* ═══════════════════════════════════════════
   PROFILE
   ═══════════════════════════════════════════ */

function updateProfile(): void {
  const user = getUser();
  const avatar = document.getElementById('sbAvatar');
  const name = document.getElementById('sbUname');
  
  if (avatar && user) avatar.textContent = user.name.charAt(0).toUpperCase();
  if (name && user) name.textContent = user.name;
}

/* ═══════════════════════════════════════════
   UTILITIES
   ═══════════════════════════════════════════ */

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
  return new Date(ts).toLocaleDateString();
}

function formatNumber(n: number): string {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return String(n);
}

function randomColor(): string {
  const colors = ['#6366f1', '#ec4899', '#22c55e', '#f59e0b', '#06b6d4', '#a855f7', '#ef4444', '#f97316'];
  return colors[Math.floor(Math.random() * colors.length)];
}
