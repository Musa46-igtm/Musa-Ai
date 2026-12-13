/**
 * Browser APIs that are not part of TypeScript's DOM lib yet.
 * These declarations keep the ported modules type-safe without pulling in
 * an external typings package for a single API.
 */

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognition;
}

interface Window {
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
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

declare const SpeechRecognition: SpeechRecognitionConstructor;
