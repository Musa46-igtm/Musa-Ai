/**
 * Musa AI - Chat Core
 * Message rendering, streaming, input handling
 */

import { 
  getCurrentChat, getMessages, getCurrentMode, getCurrentTone,
  isTempChat, isChaosMode, getSelectedModel, getSettings,
  addChat, addMessage, updateMessage, setMessages, setCurrentChat, setCurrentTone,
  setLoading, setError,
  on
} from './state';
import type { Chat, ChatMessage, Attachment } from './types';

/* ═══════════════════════════════════════════
   ELEMENTS
   ═══════════════════════════════════════════ */

let chatMessages: HTMLElement | null = null;
let chatComposer: HTMLElement | null = null;
let composerTextarea: HTMLTextAreaElement | null = null;
let sendBtn: HTMLButtonElement | null = null;
let attachBtn: HTMLButtonElement | null = null;
let voiceBtn: HTMLButtonElement | null = null;
let toneBtn: HTMLButtonElement | null = null;
let slashMenu: HTMLElement | null = null;

/* ═══════════════════════════════════════════
   STATE
   ═══════════════════════════════════════════ */

let abortController: AbortController | null = null;
let isStreaming = false;
let attachments: Attachment[] = [];
let composerHeight = 0;

/* ═══════════════════════════════════════════
   INITIALIZATION
   ═══════════════════════════════════════════ */

export function initChat(): void {
  chatMessages = document.getElementById('chatMessages');
  chatComposer = document.getElementById('chatComposer');
  composerTextarea = document.getElementById('composerTextarea') as HTMLTextAreaElement;
  sendBtn = document.getElementById('sendBtn') as HTMLButtonElement;
  attachBtn = document.getElementById('attachBtn') as HTMLButtonElement;
  voiceBtn = document.getElementById('voiceBtn') as HTMLButtonElement;
  toneBtn = document.getElementById('toneBtn') as HTMLButtonElement;
  slashMenu = document.getElementById('slashMenu');
  
  if (!chatMessages || !composerTextarea) {
    console.warn('[Chat] Elements not found');
    return;
  }
  
  bindEvents();
  renderMessages();
  autoResizeTextarea();
  
  // Subscribe
  on('chat:selected', renderMessages);
  on('message:sent', renderMessages);
  on('message:received', renderMessages);
}

function bindEvents(): void {
  // Textarea input
  composerTextarea?.addEventListener('input', () => {
    autoResizeTextarea();
    updateSendButton();
    handleSlashCommand();
  });
  
  // Send message
  composerTextarea?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  
  sendBtn?.addEventListener('click', sendMessage);
  
  // Attachments
  attachBtn?.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/*,.pdf,.txt,.md,.js,.ts,.py,.json,.html,.css';
    input.onchange = (e) => handleFiles((e.target as HTMLInputElement).files);
    input.click();
  });
  
  // Voice input
  voiceBtn?.addEventListener('click', toggleVoiceInput);
  
  // Tone selector
  toneBtn?.addEventListener('click', showToneMenu);
  
  // Paste handling
  composerTextarea?.addEventListener('paste', handlePaste);
  
  // Drag and drop
  chatComposer?.addEventListener('dragover', (e) => e.preventDefault());
  chatComposer?.addEventListener('drop', (e) => {
    e.preventDefault();
    handleFiles(e.dataTransfer?.files);
  });
}

/* ═══════════════════════════════════════════
   MESSAGE RENDERING
   ═══════════════════════════════════════════ */

function renderMessages(): void {
  if (!chatMessages) return;
  
  const messages = getMessages();
  const chat = getCurrentChat();
  
  if (messages.length === 0) {
    chatMessages.innerHTML = `
      <div class="welcome-screen" id="welcomeScreen">
        <div class="welcome-content">
          <div class="welcome-logo">
            <svg viewBox="0 0 44 44"><path d="M22 2L38.17 11.5L38.17 30.5L22 40L5.83 30.5L5.83 11.5Z" fill="var(--accent)"/><path d="M14 29L14 17L22 25.5L30 17L30 29" stroke="var(--bg-0)" stroke-width="3" fill="none"/></svg>
          </div>
          <h1>Welcome to Musa AI</h1>
          <p>Your private assistant for writing, research, images and code.</p>
          <div class="welcome-suggestions">
            <button class="welcome-suggestion" data-prompt="Help me write a clear, concise email">[Mail] Write an email</button>
            <button class="welcome-suggestion" data-prompt="Explain quantum computing simply">[Idea] Explain a concept</button>
            <button class="welcome-suggestion" data-prompt="Create a React component for a dropdown">[Code] Write code</button>
            <button class="welcome-suggestion" data-prompt="Generate an image of a cyberpunk city">[Image] Generate image</button>
            <button class="welcome-suggestion" data-prompt="Summarize this PDF for me">[Doc] Analyze document</button>
            <button class="welcome-suggestion" data-prompt="Plan a 3-day trip to Tokyo">[Map] Plan a trip</button>
          </div>
          <div class="welcome-hints">
            <kbd>⌘/⌃ + K</kbd> New chat · <kbd>⌘/⌃ + /</kbd> Focus input · <kbd>/</kbd> Commands
          </div>
        </div>
      </div>
    `;
    
    // Bind suggestion clicks
    chatMessages.querySelectorAll('.welcome-suggestion').forEach(btn => {
      btn.addEventListener('click', () => {
        const prompt = btn.getAttribute('data-prompt');
        if (prompt && composerTextarea) {
          composerTextarea.value = prompt;
          autoResizeTextarea();
          sendMessage();
        }
      });
    });
    return;
  }
  
  // Hide welcome screen
  const welcome = document.getElementById('welcomeScreen');
  welcome?.remove();
  
  // Render messages
  chatMessages.innerHTML = messages.map((msg, i) => renderMessage(msg, i)).join('');
  
  // Scroll to bottom
  requestAnimationFrame(() => {
    if (chatMessages) chatMessages.scrollTop = chatMessages.scrollHeight;
  });
  
  // Initialize message interactions
  initMessageInteractions();
}

function renderMessage(msg: ChatMessage, index: number): string {
  const isUser = msg.role === 'user';
  const isStreaming = msg.isStreaming;
  const time = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  
  return `
    <div class="message ${isUser ? 'user' : 'assistant'} ${isStreaming ? 'streaming' : ''}" 
         data-message-id="${msg.id}"
         data-index="${index}">
      <div class="msg-avatar">
        ${isUser 
          ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/></svg>'
          : '<svg width="20" height="20" viewBox="0 0 44 44"><path d="M22 2L38.17 11.5L38.17 30.5L22 40L5.83 30.5L5.83 11.5Z" fill="var(--accent)"/><path d="M14 29L14 17L22 25.5L30 17L30 29" stroke="var(--bg-0)" stroke-width="3" fill="none"/></svg>'
        }
      </div>
      <div class="msg-bubble">
        <div class="msg-header">
          <span class="msg-role">${isUser ? 'You' : 'Musa'}</span>
          <span class="msg-time">${time}</span>
          ${!isUser && msg.model ? `<span class="msg-model">${escapeHtml(msg.model)}</span>` : ''}
        </div>
        <div class="msg-content" data-message-id="${msg.id}">
          ${isUser ? escapeHtml(msg.content) : renderMarkdown(msg.content)}
        </div>
        ${msg.attachments?.length ? renderAttachments(msg.attachments) : ''}
        <div class="msg-actions">
          ${!isUser ? `
            <button class="msg-action copy-btn" title="Copy" data-action="copy">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
            <button class="msg-action regenerate-btn" title="Regenerate" data-action="regenerate">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            </button>
            <button class="msg-action branch-btn" title="Branch" data-action="branch">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3v12"/><path d="M10 3v12"/><path d="M14 3v12"/><path d="M18 3v12"/><path d="M3 15h18"/></svg>
            </button>
          ` : `
            <button class="msg-action edit-btn" title="Edit & resend" data-action="edit">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
          `}
          <button class="msg-action more-btn" title="More" data-action="more">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></svg>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderAttachments(attachments: Attachment[]): string {
  return `
    <div class="msg-attachments">
      ${attachments.map(a => `
        <div class="attachment ${a.type}">
          ${a.type === 'image' ? `
            <img src="${a.data || a.url}" alt="${escapeHtml(a.name)}" loading="lazy">
          ` : a.type === 'pdf' ? `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/>
              <line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/>
            </svg>
            <span>${escapeHtml(a.name)}</span>
          ` : `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
            <span>${escapeHtml(a.name)}</span>
          `}
        </div>
      `).join('')}
    </div>
  `;
}

function renderMarkdown(content: string): string {
  // This would use marked.js - simplified for now
  return content
    .replace(/```(\w+)?\n([\s\S]*?)```/g, '<pre><code class="language-$1">$2</code></pre>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\n/g, '<br>');
}

function initMessageInteractions(): void {
  if (!chatMessages) return;
  
  // Copy button
  chatMessages.querySelectorAll('.copy-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const msgEl = btn.closest('.message');
      const content = msgEl?.querySelector('.msg-content')?.textContent || '';
      navigator.clipboard.writeText(content);
      showToast('Copied to clipboard');
    });
  });
  
  // Regenerate
  chatMessages.querySelectorAll('.regenerate-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const msgId = btn.closest('.message')?.getAttribute('data-message-id');
      if (msgId) regenerateMessage(msgId);
    });
  });
  
  // Branch
  chatMessages.querySelectorAll('.branch-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const msgId = btn.closest('.message')?.getAttribute('data-message-id');
      if (msgId) createBranch(msgId);
    });
  });
  
  // Edit
  chatMessages.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const msgId = btn.closest('.message')?.getAttribute('data-message-id');
      if (msgId) editMessage(msgId);
    });
  });
  
  // More
  chatMessages.querySelectorAll('.more-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const msgEl = btn.closest('.message');
      const msgId = msgEl?.getAttribute('data-message-id');
      if (msgId) showMessageContextMenu(msgId, btn as HTMLElement);
    });
  });
}

/* ═══════════════════════════════════════════
   SEND MESSAGE
   ═══════════════════════════════════════════ */

async function sendMessage(): Promise<void> {
  if (!composerTextarea || isStreaming) return;
  
  const content = composerTextarea.value.trim();
  if (!content && attachments.length === 0) return;
  
  const chat = getCurrentChat();
  if (!chat) {
    const newChat = createNewChat();
    addChat(newChat);
    setCurrentChat(newChat.id);
    return;
  }
  
  // Create user message
  const userMessage: ChatMessage = {
    id: crypto.randomUUID(),
    role: 'user',
    content,
    timestamp: Date.now(),
    attachments: [...attachments],
  };
  
  addMessage(userMessage);
  composerTextarea.value = '';
  attachments = [];
  autoResizeTextarea();
  updateAttachmentsUI();
  updateSendButton();
  
  // Stream response
  await streamResponse(userMessage);
}

async function streamResponse(userMessage: ChatMessage): Promise<void> {
  isStreaming = true;
  setLoading(true);
  
  // Create assistant message placeholder
  const assistantMessage: ChatMessage = {
    id: crypto.randomUUID(),
    role: 'assistant',
    content: '',
    timestamp: Date.now(),
    model: getSelectedModel()?.id,
    tone: getCurrentTone(),
    isStreaming: true,
  };
  
  addMessage(assistantMessage);
  renderMessages();
  
  try {
    abortController = new AbortController();
    
    const response = await window.puter.ai.chat(
      getMessages().map(m => ({ role: m.role, content: m.content })),
      {
        model: getSelectedModel()?.id,
        temperature: getTemperatureForTone(getCurrentTone()),
        stream: true,
        signal: abortController.signal,
      }
    );
    
    if (!response || typeof (response as AsyncIterable<string>)[Symbol.asyncIterator] !== 'function') {
      throw new Error('This model did not return a stream');
    }

    // Handle streaming
    for await (const chunk of response as AsyncIterable<string>) {
      if (abortController.signal.aborted) break;
      
      assistantMessage.content += chunk;
      updateMessage(assistantMessage.id, { content: assistantMessage.content });
      renderMessages();
    }
    
    updateMessage(assistantMessage.id, { isStreaming: false });
    
  } catch (e: any) {
    if (e.name !== 'AbortError') {
      console.error('[Chat] Stream error:', e);
      updateMessage(assistantMessage.id, { 
        content: 'Sorry, I encountered an error. Please try again.',
        isStreaming: false 
      });
      setError(e);
    }
  } finally {
    isStreaming = false;
    setLoading(false);
    renderMessages();
  }
}

function getTemperatureForTone(tone: string): number {
  const temps: Record<string, number> = {
    default: 0.7,
    creative: 0.9,
    concise: 0.3,
    brutal: 0.5,
    playful: 0.8,
  };
  return temps[tone] || 0.7;
}

/* ═══════════════════════════════════════════
   MESSAGE ACTIONS
   ═══════════════════════════════════════════ */

function regenerateMessage(messageId: string): void {
  // Find the user message before this one
  const messages = getMessages();
  const idx = messages.findIndex(m => m.id === messageId);
  if (idx > 0 && messages[idx - 1].role === 'user') {
    // Remove this and subsequent messages
    const toRemove = messages.slice(idx);
    toRemove.forEach(m => updateMessage(m.id, { content: '' }));
    // Re-stream from the user message
    streamResponse(messages[idx - 1]);
  }
}

function createBranch(messageId: string): void {
  // Implementation for branching
  showToast('Branching coming soon');
}

function editMessage(messageId: string): void {
  const messages = getMessages();
  const msg = messages.find(m => m.id === messageId);
  if (msg && composerTextarea) {
    composerTextarea.value = msg.content;
    autoResizeTextarea();
    // Remove this and subsequent messages
    const idx = messages.findIndex(m => m.id === messageId);
    messages.slice(idx).forEach(m => updateMessage(m.id, { content: '' }));
    composerTextarea.focus();
  }
}

function showMessageContextMenu(messageId: string, anchor: HTMLElement): void {
  // Simplified - would use the context menu system
  console.log('Message context menu for', messageId);
}

/* ═══════════════════════════════════════════
   ATTACHMENTS
   ═══════════════════════════════════════════ */

function handleFiles(files: FileList | null | undefined): void {
  if (!files) return;
  
  Array.from(files).forEach(file => {
    if (attachments.length >= 10) return; // Limit
    
    const attachment: Attachment = {
      id: crypto.randomUUID(),
      type: file.type.startsWith('image/') ? 'image' : 
            file.type === 'application/pdf' ? 'pdf' : 'file',
      name: file.name,
      size: file.size,
      mimeType: file.type,
    };
    
    if (attachment.type === 'image') {
      const reader = new FileReader();
      reader.onload = (e) => {
        attachment.data = e.target?.result as string;
        attachments.push(attachment);
        updateAttachmentsUI();
      };
      reader.readAsDataURL(file);
    } else {
      // For files, we'd upload to Puter
      attachments.push(attachment);
      updateAttachmentsUI();
    }
  });
}

function updateAttachmentsUI(): void {
  // Show attachment previews above composer
  let preview = chatComposer?.querySelector('.attachments-preview');
  if (!preview) {
    preview = document.createElement('div');
    preview.className = 'attachments-preview';
    chatComposer?.insertBefore(preview, composerTextarea);
  }
  
  preview.innerHTML = attachments.map(a => `
    <div class="attachment-preview" data-id="${a.id}">
      ${a.type === 'image' && a.data ? `<img src="${a.data}">` : `<span>${a.name}</span>`}
      <button class="remove-attachment" data-id="${a.id}">×</button>
    </div>
  `).join('');
  
  preview.querySelectorAll('.remove-attachment').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      attachments = attachments.filter(a => a.id !== id);
      updateAttachmentsUI();
    });
  });
}

function handlePaste(e: ClipboardEvent): void {
  const items = e.clipboardData?.items;
  if (!items) return;
  
  Array.from(items).forEach(item => {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) handleFiles([file] as any);
    }
  });
}

/* ═══════════════════════════════════════════
   VOICE INPUT
   ═══════════════════════════════════════════ */

let recognition: SpeechRecognition | null = null;
let isListening = false;

function toggleVoiceInput(): void {
  if (isListening) stopVoiceInput();
  else startVoiceInput();
}

function startVoiceInput(): void {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    showToast('Voice input not supported');
    return;
  }
  
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    showToast('Voice input not supported');
    return;
  }
  recognition = new Recognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-US';
  
  let finalTranscript = '';
  
  recognition.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) finalTranscript += e.results[i][0].transcript;
      else interim += e.results[i][0].transcript;
    }
    if (composerTextarea) {
      composerTextarea.value = finalTranscript + interim;
      autoResizeTextarea();
    }
  };
  
  recognition.onerror = (e) => {
    console.error('Speech recognition error:', e.error);
    stopVoiceInput();
  };
  
  recognition.onend = () => {
    isListening = false;
    voiceBtn?.classList.remove('listening');
  };
  
  recognition.start();
  isListening = true;
  voiceBtn?.classList.add('listening');
  showToast('Listening...');
}

function stopVoiceInput(): void {
  recognition?.stop();
  isListening = false;
  voiceBtn?.classList.remove('listening');
}

/* ═══════════════════════════════════════════
   TONE SELECTOR
   ═══════════════════════════════════════════ */

function showToneMenu(): void {
  const tones: { id: string; label: string; icon: string }[] = [
    { id: 'default', label: 'Default', icon: '[Chat]' },
    { id: 'creative', label: 'Creative', icon: '[Spark]' },
    { id: 'concise', label: 'Concise', icon: '[Bolt]' },
    { id: 'brutal', label: 'Brutally Honest', icon: '[Sword]' },
    { id: 'playful', label: 'Playful', icon: '[Mask]' },
  ];
  
  const menu = document.createElement('div');
  menu.className = 'tone-menu';
  menu.innerHTML = tones.map(t => `
    <button class="tone-option ${t.id === getCurrentTone() ? 'active' : ''}" data-tone="${t.id}">
      <span>${t.icon}</span> ${t.label}
    </button>
  `).join('');
  
  menu.querySelectorAll('.tone-option').forEach(btn => {
    btn.addEventListener('click', () => {
      const tone = btn.getAttribute('data-tone') as any;
      setCurrentTone(tone);
      hideToneMenu();
    });
  });
  
  document.body.appendChild(menu);
  
  const rect = toneBtn!.getBoundingClientRect();
  menu.style.left = `${rect.left}px`;
  menu.style.top = `${rect.bottom + 4}px`;
  
  document.addEventListener('click', hideToneMenu, { once: true });
}

function hideToneMenu(): void {
  document.querySelector('.tone-menu')?.remove();
}

/* ═══════════════════════════════════════════
   SLASH COMMANDS
   ═══════════════════════════════════════════ */

function handleSlashCommand(): void {
  if (!composerTextarea || !slashMenu) return;
  
  const value = composerTextarea.value;
  const cursorPos = composerTextarea.selectionStart;
  const beforeCursor = value.slice(0, cursorPos);
  const match = beforeCursor.match(/\/(\w*)$/);
  
  if (match) {
    const query = match[1].toLowerCase();
    const commands = [
      { cmd: 'new', desc: 'New conversation' },
      { cmd: 'search', desc: 'Search conversations' },
      { cmd: 'model', desc: 'Change model' },
      { cmd: 'tone', desc: 'Change tone' },
      { cmd: 'mode', desc: 'Change mode' },
      { cmd: 'temp', desc: 'Toggle temporary chat' },
      { cmd: 'clear', desc: 'Clear chat history' },
      { cmd: 'export', desc: 'Export conversation' },
      { cmd: 'settings', desc: 'Open settings' },
      { cmd: 'shortcuts', desc: 'Show keyboard shortcuts' },
    ];
    
    const filtered = commands.filter(c => c.cmd.startsWith(query));
    
    if (filtered.length > 0) {
      slashMenu.innerHTML = filtered.map(c => `
        <div class="slash-item" data-cmd="${c.cmd}">
          <span class="slash-cmd">/${c.cmd}</span>
          <span class="slash-desc">${c.desc}</span>
        </div>
      `).join('');
      slashMenu.style.display = 'block';
      
      // Position near cursor (simplified)
      slashMenu.style.left = '60px';
      slashMenu.style.bottom = '100px';
    } else {
      slashMenu.style.display = 'none';
    }
  } else {
    slashMenu.style.display = 'none';
  }
}

/* ═══════════════════════════════════════════
   UTILITIES
   ═══════════════════════════════════════════ */

function autoResizeTextarea(): void {
  if (!composerTextarea) return;
  
  composerTextarea.style.height = 'auto';
  const height = Math.min(composerTextarea.scrollHeight, 200);
  composerTextarea.style.height = `${height}px`;
}

function updateSendButton(): void {
  if (!sendBtn || !composerTextarea) return;
  
  const hasContent = composerTextarea.value.trim().length > 0 || attachments.length > 0;
  sendBtn.disabled = !hasContent || isStreaming;
}

function createNewChat(): Chat {
  const settings = getSettings();
  return {
    id: crypto.randomUUID(),
    title: 'New conversation',
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    model: getSelectedModel()?.id,
    tone: 'default',
    mode: 'norm',
    isTemporary: false,
    isPinned: false,
  };
}

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function showToast(message: string): void {
  // Simple toast implementation
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('show'));
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 2000);
}
