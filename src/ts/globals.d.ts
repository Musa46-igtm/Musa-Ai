/**
 * Globals used by the classic-script TypeScript ports.
 *
 * Vendored UMD libraries (Puter, Marked, DOMPurify, highlight.js, KaTeX,
 * Mermaid and PDF.js) attach themselves to `window` and are also reachable by
 * bare name from classic scripts. Declaring them once keeps every ported file
 * typecheckable without changing the emitted browser code.
 *
 * The small interface augmentations below reflect how the legacy code actually
 * uses DOM nodes (several helpers return loosely typed elements). They exist to
 * migrate the sources without rewriting behaviour; they can be tightened later.
 */

declare const puter: any;
declare const marked: any;
declare const DOMPurify: any;
declare const hljs: any;
declare const mermaid: any;
declare const pdfjsLib: any;
declare const renderMathInElement: any;

declare function clearPendingLearnFns(): void;

interface Window {
  musaAndroidKeyboard?: { overlap: number; interactive: boolean };
  musaComposerProgress?: (write: (progress: number) => void) => (progress: number, immediate: boolean, onComplete?: () => void) => void;
  musaUiSearch?: (source: HTMLInputElement) => HTMLElement;
  musaUiElement?: (name: string, className: string, attributes?: Record<string, unknown>) => HTMLElement;
  musaUiCloseContext?: () => void;
  musaUiOpenContext?: (event: MouseEvent, items: {id: string; label: string}[], onSelect: (id: string) => void) => void;
  musaUiMountHeader?: (host: HTMLElement, source: HTMLElement, sync: () => void) => () => void;
  musaUiMountSettingsToggle?: (host: HTMLElement, source: HTMLElement) => () => void;
  musaUiMountSwitch?: (host: HTMLElement, source: HTMLButtonElement) => () => void;
  musaUiOpenDiagram?: (body: HTMLElement, title: string, onClose: () => void) => () => void;
  musaUiOpenSideSheet?: (body: HTMLElement, onClose: () => void) => () => void;
  musaUiMountCommand?: (host: HTMLElement, entries: { label: string; keys: string; kind: string; run: () => void }[], onSelect: (entry: { run: () => void }) => void) => () => void;
  musaUiMountAccordion?: (host: HTMLElement, items: { label: string; detail?: string }[]) => () => void;
  musaUiMountLibrarySort?: (host: HTMLElement, onChange: (value:string)=>void) => () => void;
  musaUiMountLibraryTabs?: (host: HTMLElement, value: string, onChange: (value: string) => void) => () => void;
  musaUiMountFlow?: (host: HTMLElement, graph: {title:string;direction:string;nodes:{id:string;label:string;detail:string;kind:string}[];edges:{source:string;target:string;label:string}[]}) => Promise<boolean>;
  musaUiMountVisual?: (host: HTMLElement, type: string, items: { label: string; detail?: string; value?: number }[]) => Promise<void>;
  musaUiToast?: (message: string, type: string, duration: number, action?: { label: string; handler: () => void }) => void;
  puter: any;
  marked: any;
  DOMPurify: any;
  hljs: any;
  mermaid: any;
  pdfjsLib: any;
  ClipboardItem: any;
  renderMathInElement: any;
  SpeechRecognition: any;
  webkitSpeechRecognition: any;

  /** Cross-fragment flags that were already globals in the classic bundle. */
  __aiRunning?: boolean;
  __usageNeedsCloudFix?: boolean;
  _remoteRateLimitMs?: number;
  clearPendingLearnFns?: () => void;
  learnFromPastChats?: (...args: any[]) => any;
  forgetAllAutoMemories?: (...args: any[]) => any;
  _updateTcPreview?: () => void;
	  deleteCapsule?: (index: number) => void;
		  musaLocalModelStatus?: Record<string, { cached: boolean; size: number; status?: string; percent?: number }>;
	  musaLocalPrepareModel?: (id: string) => Promise<unknown>;
		  musaLocalGetCacheStatus?: () => Promise<Record<string, { cached: boolean; size: number; status?: string; percent?: number }>>;
	  musaLocalIsModel?: (id: string) => boolean;
	  musaLocalGenerate?: (context: { role: string; content: string }[], modelId?: string) => Promise<string>;
}

interface EventTarget {
  closest?: (selector: string) => any;
  value?: any;
  dataset?: any;
  onclick?: any;
  classList?: any;
  tagName?: string;
  attributes?: any;
  removeAttribute?: (name: string) => void;
  setAttribute?: (name: string, value: string) => void;
  focus?: () => void;
  click?: () => void;
  remove?: () => void;
  disabled?: boolean;
  title?: string;
  placeholder?: string;
  setSelectionRange?: (...args: any[]) => void;
}

interface Node {
  tagName?: string;
  attributes?: any;
  removeAttribute?: (name: string) => void;
  setAttribute?: (name: string, value: string) => void;
  classList?: any;
  remove?: () => void;
}

interface Element {
  value?: any;
  style?: any;
  dataset?: any;
  onclick?: any;
  disabled?: boolean;
  placeholder?: string;
  focus?: () => void;
  click?: () => void;
  setSelectionRange?: (...args: any[]) => void;
}
