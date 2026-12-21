/**
 * Musa AI - State Management
 * Centralized reactive state with persistence
 */

import type { 
  User, Chat, ChatMessage, Folder, Settings, Model, 
  UsageStats, MemoryEntry, Tone, Mode, Theme, AccentColor,
  AppEvents, EventCallback, Unsubscribe
} from './types';

/* ═══════════════════════════════════════════
   STATE
   ═══════════════════════════════════════════ */

interface State {
  // Auth
  user: User | null;
  isAuthenticated: boolean;
  
  // Chat
  chats: Map<string, Chat>;
  currentChatId: string | null;
  messages: ChatMessage[];
  folders: Map<string, Folder>;
  activeFolderId: string | null;
  
  // UI
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  isMobile: boolean;
  
  // Model & Mode
  selectedModel: Model | null;
  availableModels: Model[];
  currentMode: Mode;
  currentTone: Tone;
  chaosMode: boolean;
  tempChat: boolean;
  
  // Settings
  settings: Settings;
  
  // Memory
  memories: MemoryEntry[];
  learnedMemories: MemoryEntry[];
  
  // Usage
  usage: UsageStats;
  
  // System
  isLoading: boolean;
  error: Error | null;
  online: boolean;
}

// Default settings
const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  accent: 'sand',
  density: 'comfortable',
  fontSize: 15,
  reduceMotion: false,
  followups: true,
  autoTitle: true,
  draftWarn: true,
  autoSpeak: false,
  voiceEngine: 'natural',
  ttsVoice: '',
  voiceRate: 1.0,
  memory: true,
  nickName: '',
  customInstructions: '',
};

// Initial state
let state: State = {
  user: null,
  isAuthenticated: false,
  chats: new Map(),
  currentChatId: null,
  messages: [],
  folders: new Map(),
  activeFolderId: null,
  sidebarOpen: false,
  sidebarCollapsed: false,
  isMobile: window.matchMedia('(max-width: 767px), (pointer: coarse)').matches,
  selectedModel: null,
  availableModels: [],
  currentMode: 'norm',
  currentTone: 'default',
  chaosMode: false,
  tempChat: false,
  settings: DEFAULT_SETTINGS,
  memories: [],
  learnedMemories: [],
  usage: { calls: 0, tokens: 0, resetAt: Date.now() + 86400000 },
  isLoading: true,
  error: null,
  online: navigator.onLine,
};

// ═══════════════════════════════════════════
// EVENT SYSTEM
// ═══════════════════════════════════════════

const listeners = new Map<keyof AppEvents, Set<EventCallback<any>>>();

export function emit<K extends keyof AppEvents>(
  event: K,
  ...args: AppEvents[K] extends void ? [] : [data: AppEvents[K]]
) {
  const data = args[0] as AppEvents[K];
  const callbacks = listeners.get(event);
  if (callbacks) {
    callbacks.forEach(cb => {
      try { cb(data); } catch (e) { console.error(`Event error (${event}):`, e); }
    });
  }
}

export function on<K extends keyof AppEvents>(event: K, callback: EventCallback<AppEvents[K]>): Unsubscribe {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(callback);
  return () => off(event, callback);
}

function off<K extends keyof AppEvents>(event: K, callback: EventCallback<AppEvents[K]>) {
  listeners.get(event)?.delete(callback);
}

// ═══════════════════════════════════════════
// PERSISTENCE
// ═══════════════════════════════════════════

const STORAGE_KEY = 'musa-ai-state';
const SETTINGS_KEY = 'musa-ai-settings';
const MEMORY_KEY = 'musa-ai-memory';

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  } catch (e) {
    console.warn('Failed to save settings:', e);
  }
}

function loadSettings(): Partial<Settings> {
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (stored) return JSON.parse(stored);
  } catch (e) {
    console.warn('Failed to load settings:', e);
  }
  return {};
}

function saveMemory() {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify({
      explicit: state.memories,
      learned: state.learnedMemories,
    }));
  } catch (e) {
    console.warn('Failed to save memory:', e);
  }
}

function loadMemory() {
  try {
    const stored = localStorage.getItem(MEMORY_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      state.memories = parsed.explicit || [];
      state.learnedMemories = parsed.learned || [];
    }
  } catch (e) {
    console.warn('Failed to load memory:', e);
  }
}

// ═══════════════════════════════════════════
// STATE ACCESSORS (Getters)
// ═══════════════════════════════════════════

export function getUser(): User | null { return state.user; }
export function getChats(): Chat[] { return Array.from(state.chats.values()); }
export function getChat(id: string): Chat | undefined { return state.chats.get(id); }
export function getCurrentChat(): Chat | null { 
  return state.currentChatId ? state.chats.get(state.currentChatId) || null : null; 
}
export function getMessages(): ChatMessage[] { return state.messages; }
export function getFolders(): Folder[] { return Array.from(state.folders.values()); }
export function getFolder(id: string): Folder | undefined { return state.folders.get(id); }
export function getActiveFolderId(): string | null { return state.activeFolderId; }
export function isSidebarOpen(): boolean { return state.sidebarOpen; }
export function isSidebarCollapsed(): boolean { return state.sidebarCollapsed; }
export function isMobile(): boolean { return state.isMobile; }
export function getSelectedModel(): Model | null { return state.selectedModel; }
export function getAvailableModels(): Model[] { return state.availableModels; }
export function getCurrentMode(): Mode { return state.currentMode; }
export function getCurrentTone(): Tone { return state.currentTone; }
export function isChaosMode(): boolean { return state.chaosMode; }
export function isTempChat(): boolean { return state.tempChat; }
export function getSettings(): Settings { return { ...state.settings }; }
export function getMemories(): MemoryEntry[] { return [...state.memories]; }
export function getLearnedMemories(): MemoryEntry[] { return [...state.learnedMemories]; }
export function getUsage(): UsageStats { return { ...state.usage }; }
export function isLoading(): boolean { return state.isLoading; }
export function getError(): Error | null { return state.error; }
export function isOnline(): boolean { return state.online; }

// ═══════════════════════════════════════════
// STATE MUTATORS (Setters)
// ═══════════════════════════════════════════

export function setUser(user: User | null) {
  state.user = user;
  state.isAuthenticated = !!user;
  if (user) emit('user:signed-in', { user });
  else emit('user:signed-out');
}

export function setChats(chats: Chat[]) {
  state.chats.clear();
  chats.forEach(c => state.chats.set(c.id, c));
  emit('chat:updated' as any, { chats });
}

export function addChat(chat: Chat) {
  state.chats.set(chat.id, chat);
  emit('chat:created', { chat });
}

export function updateChat(id: string, updates: Partial<Chat>) {
  const chat = state.chats.get(id);
  if (chat) {
    Object.assign(chat, updates, { updatedAt: Date.now() });
    emit('chat:updated', { chat });
  }
}

export function deleteChat(id: string) {
  state.chats.delete(id);
  if (state.currentChatId === id) state.currentChatId = null;
  emit('chat:deleted', { chatId: id });
}

export function setCurrentChat(id: string | null) {
  state.currentChatId = id;
  if (id) {
    const chat = state.chats.get(id);
    state.messages = chat?.messages || [];
    emit('chat:selected', { chatId: id });
  } else {
    state.messages = [];
  }
}

export function addMessage(message: ChatMessage) {
  state.messages.push(message);
  if (state.currentChatId) {
    const chat = state.chats.get(state.currentChatId);
    if (chat) {
      chat.messages.push(message);
      chat.updatedAt = Date.now();
    }
  }
  emit('message:sent', { message, chatId: state.currentChatId || '' });
}

export function updateMessage(id: string, updates: Partial<ChatMessage>) {
  const idx = state.messages.findIndex(m => m.id === id);
  if (idx >= 0) {
    Object.assign(state.messages[idx], updates);
    if (state.currentChatId) {
      const chat = state.chats.get(state.currentChatId);
      const cIdx = chat?.messages.findIndex(m => m.id === id);
      if (chat && cIdx && cIdx >= 0) Object.assign(chat.messages[cIdx], updates);
    }
  }
}

export function setMessages(messages: ChatMessage[]) {
  state.messages = messages;
  if (state.currentChatId) {
    const chat = state.chats.get(state.currentChatId);
    if (chat) chat.messages = messages;
  }
}

export function addFolder(folder: Folder) {
  state.folders.set(folder.id, folder);
  emit('folder:created', { folder });
}

export function updateFolder(id: string, updates: Partial<Folder>) {
  const folder = state.folders.get(id);
  if (folder) {
    Object.assign(folder, updates);
    emit('folder:updated', { folder });
  }
}

export function deleteFolder(id: string) {
  state.folders.delete(id);
  // Move chats to root
  state.chats.forEach(chat => {
    if (chat.folderId === id) chat.folderId = null;
  });
  if (state.activeFolderId === id) state.activeFolderId = null;
  emit('folder:deleted', { folderId: id });
}

export function setActiveFolder(id: string | null) {
  state.activeFolderId = id;
}

export function setSidebarOpen(open: boolean) {
  state.sidebarOpen = open;
}

export function setSidebarCollapsed(collapsed: boolean) {
  state.sidebarCollapsed = collapsed;
}

export function setMobile(mobile: boolean) {
  state.isMobile = mobile;
}

export function setSelectedModel(model: Model | null) {
  state.selectedModel = model;
  if (model) emit('model:changed', { model });
}

export function setAvailableModels(models: Model[]) {
  state.availableModels = models;
}

export function setCurrentMode(mode: Mode) {
  state.currentMode = mode;
  emit('mode:changed', { mode });
}

export function setCurrentTone(tone: Tone) {
  state.currentTone = tone;
  emit('tone:changed', { tone });
}

export function setChaosMode(enabled: boolean) {
  state.chaosMode = enabled;
}

export function setTempChat(enabled: boolean) {
  state.tempChat = enabled;
}

export function updateSettings(updates: Partial<Settings>) {
  state.settings = { ...state.settings, ...updates };
  saveSettings();
  applySettings();
  emit('settings:changed', { settings: state.settings });
}

function applySettings() {
  // Apply theme
  const theme = state.settings.theme === 'system' 
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : state.settings.theme;
  document.body.setAttribute('data-theme', theme);
  
  // Apply accent
  document.body.setAttribute('data-accent', state.settings.accent);
  
  // Apply density
  document.body.classList.toggle('density-compact', state.settings.density === 'compact');
  
  // Apply font size
  document.documentElement.style.fontSize = `${state.settings.fontSize}px`;
  
  // Apply reduce motion
  document.body.classList.toggle('reduce-motion', state.settings.reduceMotion);
}

export function addMemory(memory: MemoryEntry) {
  state.memories.push(memory);
  saveMemory();
  emit('memory:updated', { memories: state.memories });
}

export function updateMemory(id: string, updates: Partial<MemoryEntry>) {
  const idx = state.memories.findIndex(m => m.id === id);
  if (idx >= 0) Object.assign(state.memories[idx], updates);
  saveMemory();
  emit('memory:updated', { memories: state.memories });
}

export function deleteMemory(id: string) {
  state.memories = state.memories.filter(m => m.id !== id);
  saveMemory();
  emit('memory:updated', { memories: state.memories });
}

export function setLearnedMemories(memories: MemoryEntry[]) {
  state.learnedMemories = memories;
  saveMemory();
  emit('memory:updated', { memories: state.memories });
}

export function updateUsage(usage: Partial<UsageStats>) {
  state.usage = { ...state.usage, ...usage };
  emit('usage:updated', { usage: state.usage });
}

export function setLoading(loading: boolean) {
  state.isLoading = loading;
}

export function setError(error: Error | null) {
  state.error = error;
}

export function setOnline(online: boolean) {
  state.online = online;
}

// ═══════════════════════════════════════════
// INITIALIZATION
// ═══════════════════════════════════════════

export async function initState(): Promise<void> {
  // Load settings
  const savedSettings = loadSettings();
  state.settings = { ...DEFAULT_SETTINGS, ...savedSettings };
  applySettings();
  
  // Load memory
  loadMemory();
  
  // Listen for online/offline
  window.addEventListener('online', () => setOnline(true));
  window.addEventListener('offline', () => setOnline(false));
  
  // Listen for theme changes
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applySettings);
  
  // Listen for resize
  window.addEventListener('resize', () => {
    const wasMobile = state.isMobile;
    const isMobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    if (wasMobile !== isMobile) {
      setMobile(isMobile);
      if (!isMobile) setSidebarOpen(false);
    }
  });
  
  setLoading(false);
  
  if (import.meta.env.DEV) {
    console.log('[State] Initialized');
  }
}

// Export state for debugging
if (import.meta.env.DEV) {
  (window as any).__STATE__ = state;
}
