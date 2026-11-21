/**
 * Musa AI - Header
 * Model selector, mode chips, and header actions
 */

import { 
  getSelectedModel, getAvailableModels, getCurrentMode, getCurrentTone,
  isTempChat, isChaosMode,
  setSelectedModel, setCurrentMode, setCurrentTone, setChaosMode, setTempChat,
  getSettings,
  on, emit
} from './state';
import type { Model, Mode, Tone } from './types';

/* ═══════════════════════════════════════════
   ELEMENTS
   ═══════════════════════════════════════════ */

let menuBtn: HTMLButtonElement | null = null;
let modelBtn: HTMLButtonElement | null = null;
let modelLabel: HTMLElement | null = null;
let modelDrop: HTMLElement | null = null;
let modelList: HTMLElement | null = null;
let modelSearchInput: HTMLInputElement | null = null;
let modeChip: HTMLElement | null = null;
let tempChatBtn: HTMLButtonElement | null = null;
let moreBtn: HTMLButtonElement | null = null;
let moreMenu: HTMLElement | null = null;
let themeBtn: HTMLButtonElement | null = null;
let focusBtn: HTMLButtonElement | null = null;

/* ═══════════════════════════════════════════
   STATE
   ═══════════════════════════════════════════ */

let modelSearchTimeout: ReturnType<typeof setTimeout> | null = null;

/* ═══════════════════════════════════════════
   INITIALIZATION
   ═══════════════════════════════════════════ */

export function initHeader(): void {
  menuBtn = document.getElementById('menuBtn') as HTMLButtonElement;
  modelBtn = document.getElementById('modelBtn') as HTMLButtonElement;
  modelLabel = document.getElementById('modelLabel');
  modelDrop = document.getElementById('modelDrop');
  modelList = document.getElementById('modelList');
  modelSearchInput = document.getElementById('modelSearchInput') as HTMLInputElement;
  modeChip = document.getElementById('modeChip');
  tempChatBtn = document.getElementById('tempChatBtn') as HTMLButtonElement;
  moreBtn = document.getElementById('moreBtn') as HTMLButtonElement;
  moreMenu = document.getElementById('moreMenu');
  themeBtn = document.getElementById('themeBtn') as HTMLButtonElement | null;
  focusBtn = document.getElementById('moreFocusBtn') as HTMLButtonElement | null;
  
  bindEvents();
  renderModelSelector();
  renderModeChip();
  renderTempChatBtn();
  
  // Subscribe
  on('model:changed', renderModelSelector);
  on('mode:changed', renderModeChip);
  on('settings:changed', renderModelSelector);
}

function bindEvents(): void {
  // Menu button (sidebar toggle)
  menuBtn?.addEventListener('click', () => {
    emit('sidebar:toggle');
  });
  
  // Model selector
  modelBtn?.addEventListener('click', toggleModelDropdown);
  modelSearchInput?.addEventListener('input', (e) => {
    const query = (e.target as HTMLInputElement).value.toLowerCase();
    if (modelSearchTimeout) clearTimeout(modelSearchTimeout);
    modelSearchTimeout = setTimeout(() => filterModels(query), 100);
  });
  
  // Close dropdown on outside click
  document.addEventListener('click', (e) => {
    if (modelDrop && !modelDrop.contains(e.target as Node) && 
        modelBtn && !modelBtn.contains(e.target as Node)) {
      closeModelDropdown();
    }
    if (moreMenu && !moreMenu.contains(e.target as Node) && 
        moreBtn && !moreBtn.contains(e.target as Node)) {
      closeMoreMenu();
    }
  });
  
  // Mode chip click
  modeChip?.addEventListener('click', cycleMode);
  
  // Temp chat
  tempChatBtn?.addEventListener('click', () => {
    const enabled = !isTempChat();
    setTempChat(enabled);
    renderTempChatBtn();
  });
  
  // More menu
  moreBtn?.addEventListener('click', toggleMoreMenu);
  themeBtn?.addEventListener('click', () => {
    emit('theme:toggle');
    closeMoreMenu();
  });
  focusBtn?.addEventListener('click', () => {
    emit('focus:toggle');
    closeMoreMenu();
  });
  
  // Keyboard
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModelDropdown();
      closeMoreMenu();
    }
  });
}

/* ═══════════════════════════════════════════
   MODEL SELECTOR
   ═══════════════════════════════════════════ */

function renderModelSelector(): void {
  const model = getSelectedModel();
  const models = getAvailableModels();
  
  if (modelLabel) {
    modelLabel.textContent = model?.name || 'Select model';
  }
  
  if (modelList) {
    modelList.innerHTML = models.map(m => `
      <button class="model-item ${m.id === model?.id ? 'active' : ''}" 
              data-model-id="${m.id}"
              role="option"
              aria-selected="${m.id === model?.id}">
        <span class="model-item-name">${escapeHtml(m.name)}</span>
        <span class="model-item-provider">${escapeHtml(m.provider)}</span>
        ${m.supportsVision ? '<span class="model-badge vision" title="Vision">[Eye]</span>' : ''}
        ${m.supportsTools ? '<span class="model-badge tools" title="Tools">[Tool]</span>' : ''}
        ${!m.isFree ? '<span class="model-badge paid" title="Paid">$</span>' : ''}
      </button>
    `).join('');
    
    modelList.querySelectorAll('.model-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const modelId = btn.getAttribute('data-model-id');
        const selected = models.find(m => m.id === modelId);
        if (selected) {
          setSelectedModel(selected);
          closeModelDropdown();
        }
      });
    });
  }
}

function toggleModelDropdown(): void {
  const isOpen = modelDrop?.classList.toggle('open') ?? false;
  modelBtn?.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) {
    modelSearchInput?.focus();
    modelSearchInput?.select();
  }
}

function closeModelDropdown(): void {
  modelDrop?.classList.remove('open');
  modelBtn?.setAttribute('aria-expanded', 'false');
}

function filterModels(query: string): void {
  if (!modelList) return;
  
  modelList.querySelectorAll('.model-item').forEach(btn => {
    const name = btn.querySelector('.model-item-name')?.textContent?.toLowerCase() || '';
    const provider = btn.querySelector('.model-item-provider')?.textContent?.toLowerCase() || '';
    const match = name.includes(query) || provider.includes(query);
    (btn as HTMLElement).style.display = match ? '' : 'none';
  });
}

/* ═══════════════════════════════════════════
   MODE CHIP
   ═══════════════════════════════════════════ */

function renderModeChip(): void {
  const mode = getCurrentMode();
  
  if (modeChip) {
    modeChip.textContent = mode === 'norm' ? 'EVERYDAY' : mode === 'dev' ? 'DEVELOPER' : 'DEEP RESEARCH';
    modeChip.className = `mode-chip ${mode}`;
  }
}

function cycleMode(): void {
  const modes: Mode[] = ['norm', 'dev', 'root'];
  const current = getCurrentMode();
  const next = modes[(modes.indexOf(current) + 1) % modes.length];
  setCurrentMode(next);
}

/* ═══════════════════════════════════════════
   TEMP CHAT
   ═══════════════════════════════════════════ */

function renderTempChatBtn(): void {
  /* State is exposed to assistive tech only — no visual active treatment, so
     the header looks identical whether temporary mode is on or off. */
  tempChatBtn?.setAttribute('aria-pressed', String(isTempChat()));
}

/* ═══════════════════════════════════════════
   MORE MENU
   ═══════════════════════════════════════════ */

function toggleMoreMenu(): void {
  const isOpen = moreMenu?.classList.toggle('open') ?? false;
  moreBtn?.setAttribute('aria-expanded', String(isOpen));
}

function closeMoreMenu(): void {
  moreMenu?.classList.remove('open');
  moreBtn?.setAttribute('aria-expanded', 'false');
}

/* ═══════════════════════════════════════════
   UTILITIES
   ═══════════════════════════════════════════ */

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
