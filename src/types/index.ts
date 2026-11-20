/**
 * Musa AI - Type Definitions
 * Central type definitions for the application
 */

// ═══════════════════════════════════════════
// Core Types
// ═══════════════════════════════════════════

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  isGuest: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  model?: string;
  tone?: Tone;
  attachments?: Attachment[];
  branches?: ChatBranch[];
  reactions?: Record<string, string[]>;
  isStreaming?: boolean;
  isTemporary?: boolean;
}

export interface ChatBranch {
  id: string;
  parentMessageId: string;
  messages: ChatMessage[];
  createdAt: number;
}

export interface Attachment {
  id: string;
  type: 'image' | 'file' | 'pdf';
  name: string;
  size: number;
  mimeType: string;
  data?: string; // base64 or blob URL
  url?: string;
}

export type Tone = 'default' | 'creative' | 'concise' | 'brutal' | 'playful';
export type Mode = 'norm' | 'dev' | 'root';
export type Theme = 'dark' | 'light' | 'system';
export type AccentColor = 'sand' | 'ocean' | 'violet' | 'rose' | 'emerald' | 'amber';

export interface Chat {
  id: string;
  title: string;
  messages: ChatMessage[];
  folderId?: string | null;
  createdAt: number;
  updatedAt: number;
  model?: string;
  tone?: Tone;
  mode?: Mode;
  isTemporary?: boolean;
  isPinned?: boolean;
  memory?: MemoryEntry[];
}

export interface Folder {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
  chatIds: string[];
  parentId?: string | null;
}

export interface MemoryEntry {
  id: string;
  content: string;
  source: 'explicit' | 'learned';
  createdAt: number;
  chatId?: string;
}

export interface Model {
  id: string;
  name: string;
  provider: string;
  contextLength: number;
  supportsVision: boolean;
  supportsTools: boolean;
  isFree: boolean;
  pricing?: {
    input: number;
    output: number;
  };
}

export interface UsageStats {
  calls: number;
  tokens: number;
  resetAt: number;
  limit?: {
    calls: number;
    tokens: number;
  };
}

export interface Settings {
  theme: Theme;
  accent: AccentColor;
  density: 'comfortable' | 'compact';
  fontSize: number;
  reduceMotion: boolean;
  followups: boolean;
  autoTitle: boolean;
  draftWarn: boolean;
  autoSpeak: boolean;
  voiceEngine: 'natural' | 'device';
  ttsVoice: string;
  voiceRate: number;
  memory: boolean;
  nickName: string;
  customInstructions: string;
}

// ═══════════════════════════════════════════
// Event Types
// ═══════════════════════════════════════════

export interface AppEvents {
  'chat:created': { chat: Chat };
  'chat:updated': { chat: Chat };
  'chat:deleted': { chatId: string };
  'chat:selected': { chatId: string };
  'message:sent': { message: ChatMessage; chatId: string };
  'message:received': { message: ChatMessage; chatId: string };
  'model:changed': { model: Model };
  'mode:changed': { mode: Mode };
  'tone:changed': { tone: Tone };
  'theme:changed': { theme: Theme };
  'theme:toggle': void;
  'focus:toggle': void;
  'sidebar:toggle': void;
  'settings:open': { page: string };
  'settings:changed': { settings: Partial<Settings> };
  'user:signed-in': { user: User };
  'user:signed-out': void;
  'folder:created': { folder: Folder };
  'folder:updated': { folder: Folder };
  'folder:deleted': { folderId: string };
  'memory:updated': { memories: MemoryEntry[] };
  'usage:updated': { usage: UsageStats };
  'error': { error: Error; context: string };
}

// ═══════════════════════════════════════════
// Utility Types
// ═══════════════════════════════════════════

export type EventCallback<T> = (data: T) => void;
export type Unsubscribe = () => void;

export interface AsyncResult<T> {
  data?: T;
  error?: Error;
}

export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

// ═══════════════════════════════════════════
// Puter.js Types (minimal)
// ═══════════════════════════════════════════

declare global {
  interface Window {
    puter: PuterSDK;
  }
}

export interface PuterSDK {
  auth: {
    signIn(): Promise<User>;
    signOut(): Promise<void>;
    getUser(): Promise<User | null>;
    onAuthStateChange(callback: (user: User | null) => void): void;
  };
  ai: {
    chat(messages: Array<Pick<ChatMessage, 'role' | 'content'>>, options?: ChatOptions): Promise<ChatResponse | ChatStream>;
    img(prompt: string, options?: ImageOptions): Promise<string>;
    txt2speech(text: string, options?: TTSOptions): Promise<ArrayBuffer>;
  };
  kv: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    delete(key: string): Promise<void>;
    list(prefix?: string): Promise<string[]>;
  };
  fs: {
    write(path: string, data: string | Blob): Promise<void>;
    read(path: string): Promise<string>;
    delete(path: string): Promise<void>;
    upload(files: File[]): Promise<File[]>;
  };
  print(...args: unknown[]): void;
}

export interface ChatOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  tools?: Tool[];
  signal?: AbortSignal;
}

export interface ChatResponse {
  message: ChatMessage;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/** Puter returns an async iterable of text chunks when stream: true is used. */
export interface ChatStream extends AsyncIterable<string> {}

export interface ImageOptions {
  model?: string;
  width?: number;
  height?: number;
  n?: number;
}

export interface TTSOptions {
  voice?: string;
  rate?: number;
  pitch?: number;
}

export interface Tool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}
