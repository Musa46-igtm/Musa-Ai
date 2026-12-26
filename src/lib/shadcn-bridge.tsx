import { Search, ListFilter, X, Plus, Paperclip, Maximize2, Zap, ImagePlus } from "lucide-react";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Kbd } from "@/components/ui/kbd";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { createElement, useMemo, useRef, useState, useEffect, type ElementType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { Card, CardHeader, CardContent, CardFooter, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonGroup } from "@/components/ui/button-group";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupTextarea } from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { Alert } from "@/components/ui/alert";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from "@/components/ui/command";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { EllipsisVertical, Maximize, LayoutGrid, Keyboard, Image, Clock, Download, SquarePen, Share2, Pin, FolderPlus, Trash2, Hourglass } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { toast as notifyToast } from "sonner";
import "../styles/shadcn.css";

const primitives: Record<string, ElementType> = {
  label: Label, card: Card, header: CardHeader, content: CardContent, footer: CardFooter,
  title: CardTitle, badge: Badge, button: Button, buttonGroup: ButtonGroup, textarea: Textarea,
  input: Input, inputGroup: InputGroup, inputGroupTextarea: InputGroupTextarea, skeleton: Skeleton, empty: Empty, progress: Progress, alert: Alert,
};

// Legacy controllers own these DOM nodes. Clone inert shadcn markup from one
// detached client root so the browser doesn't need the React server renderer.
const staging = document.createElement("div");
const stagingRoot = createRoot(staging);
function staticElement(content: ReactNode): HTMLElement {
  flushSync(() => stagingRoot.render(content));
  const element = staging.firstElementChild;
  if (!(element instanceof HTMLElement)) throw new Error("Invalid UI component");
  return element.cloneNode(true) as HTMLElement;
}

const templates = new Map<string, HTMLElement>();
window.musaUiElement = (name, className, attributes = {}) => {
  const Component = primitives[name];
  if (!Component) throw new Error("Unknown UI component");
  // Only reuse structural markup. Never cache form values or user content.
  const reusable = Object.keys(attributes).every(key => key === "type" || key === "variant");
  const key = reusable ? JSON.stringify([name, className, attributes]) : null;
  const cached = key && templates.get(key);
  if (cached) return cached.cloneNode(true) as HTMLElement;
  const props = name === "button" ? { className, variant: "ghost", type: "button" }
    : name === "badge" ? { className, variant: "outline" } : { className };
  const element = staticElement(createElement(Component, { ...props, ...attributes }));
  if (key && templates.size < 96) templates.set(key, element.cloneNode(true) as HTMLElement);
  return element;
};

// Return ordinary DOM so the same search controller serves both app builds.
window.musaUiSearch = (source) => {
  const label = source.getAttribute("aria-label") || "Search";
  const group = staticElement(
    <InputGroup className="workspace-search" role="search" aria-label={label}>
      <InputGroupAddon aria-hidden="true"><Search size={16}/></InputGroupAddon>
      <InputGroupInput id={source.id} type="search"
        placeholder={source.placeholder} aria-label={label}/>
      <InputGroupButton className="search-clear" size="icon-sm" aria-label="Clear search" hidden={!source.value}>
        <X size={16}/>
      </InputGroupButton>
    </InputGroup>
  );
  group.querySelector("input")!.value = source.value;
  return group;
};

// Interactive registry components need a real React lifecycle. Legacy chat
// history can replace whole message rows, so release disconnected roots.
const mountedRoots = new Map<HTMLElement, Root>();
const observer = new MutationObserver(records => {
  // New tokens and text replacements cannot disconnect a React host.
  if (!records.some(record => Array.from(record.removedNodes).some(node => node.nodeType === 1))) return;
  for (const [host, root] of mountedRoots) {
    if (!host.isConnected) {
      mountedRoots.delete(host);
      root.unmount();
    }
  }
});
observer.observe(document.body, { childList: true, subtree: true });

function mount(host: HTMLElement, content: ReactNode) {
  let root = mountedRoots.get(host);
  if (!root) {
    root = createRoot(host);
    mountedRoots.set(host, root);
  }
  const ownedRoot = root;
  flushSync(() => root.render(content));
  return () => {
    if (mountedRoots.get(host) === ownedRoot && mountedRoots.delete(host)) ownedRoot.unmount();
  };
}

type CommandEntry = { label: string; keys: string; kind: string; run: () => void };

function CommandPalette({ entries, onSelect }: { entries: CommandEntry[]; onSelect: (entry: CommandEntry) => void }) {
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return entries.map((entry, index) => {
      let score = 0;
      const name = entry.label.toLowerCase();
      for (const term of terms) {
        if (name.startsWith(term)) score += 12;
        else if (name.includes(term)) score += 8;
        else if (entry.keys.toLowerCase().includes(term)) score += 4;
        else {
          let matched = 0;
          for (const char of name) if (char === term[matched]) matched++;
          if (matched !== term.length) return { entry, index, score: -1 };
          score++;
        }
      }
      return { entry, index, score };
    }).filter(item => item.score >= 0).sort((a, b) => b.score - a.score).slice(0, 40);
  }, [entries, query]);
  const groups = [...new Set(matches.map(item => item.entry.kind))];
  return (
    <Command className="musa-command-palette" label="Workspace commands" shouldFilter={false}>
      <CommandInput autoFocus value={query} onValueChange={setQuery} placeholder="Search chats, models, prompts, tools…" />
      <CommandList className="musa-command-list">
        <CommandEmpty>
          <Empty><EmptyHeader><EmptyTitle>No results</EmptyTitle><EmptyDescription>Try another search.</EmptyDescription></EmptyHeader></Empty>
        </CommandEmpty>
        {groups.map(kind => (
          <CommandGroup key={kind} heading={kind}>
            {matches.filter(item => item.entry.kind === kind).map(({ entry, index }) => (
              <CommandItem key={index} value={String(index)} onSelect={() => queueMicrotask(() => onSelect(entry))}>
                <span className="musa-command-label">{entry.label}</span>
                <span className="musa-command-kind">{entry.kind}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
      <Separator className="musa-command-divider" />
      <div className="musa-command-hints"><span>↑ ↓ Navigate</span><span>Enter Open</span><span>Esc Close</span></div>
    </Command>
  );
}

window.musaUiMountCommand = (host, entries, onSelect) => mount(host, <CommandPalette entries={entries} onSelect={onSelect} />);

window.musaUiMountAccordion = (host, items) => mount(host,
  <Accordion type="multiple" className="musa-accordion">
    {items.map((item, index) => (
      <AccordionItem key={index} value={String(index)}>
        <AccordionTrigger>{item.label}</AccordionTrigger>
        <AccordionContent>{item.detail || ""}</AccordionContent>
      </AccordionItem>
    ))}
  </Accordion>
);

window.musaUiMountLibraryTabs = (host, value, onChange) => mount(host,
  <Tabs value={value} onValueChange={next => queueMicrotask(() => onChange(next))} className="musa-library-tabs">
    <TabsList aria-label="Library sections">
      <TabsTrigger value="images">Images</TabsTrigger>
      <TabsTrigger value="pages">Documents</TabsTrigger>
      <TabsTrigger value="research">Research</TabsTrigger>
      <TabsTrigger value="creations">Creations</TabsTrigger>
      <TabsTrigger value="pinned">Pinned</TabsTrigger>
    </TabsList>
  </Tabs>
);

window.musaUiMountVisual = async (host, type, items) => {
  try {
    const { RenderChart, RenderCarousel } = await import("./render-visuals");
    if (!host.isConnected) return;
    mount(host, type === "chart" ? <RenderChart items={items} /> : <RenderCarousel items={items} />);
    host.dataset.ready = "true";
  } catch {
    host.remove();
  }
};

let toastHost: HTMLElement | null = null;
window.musaUiToast = (message, type, duration, action) => {
  if (!toastHost) {
    toastHost = document.createElement("div");
    document.body.append(toastHost);
  }
  mount(toastHost, <Toaster theme={document.body.dataset.theme === "light" ? "light" : "dark"}
    position="bottom-center" visibleToasts={3} closeButton={true} />);
  const options = { duration, action: action ? { label: action.label, onClick: action.handler } : undefined };
  if (type === "err" || type === "error") notifyToast.error(message, options);
  else if (type === "warn") notifyToast.warning(message, options);
  else if (type === "ok" || type === "success") notifyToast.success(message, options);
  else notifyToast(message, options);
};

const menuIcons: Record<string, typeof EllipsisVertical> = {
  questionList: ListFilter, moreNewBtn: SquarePen, moreShareBtn: Share2, morePinBtn: Pin, moreProjectBtn: FolderPlus,
  moreExportBtn: Download, moreDeleteBtn: Trash2, moreFocusBtn: Maximize, commandSearchBtn: Search,
  quickActionsBtn: LayoutGrid, shortcutsBtn: Keyboard, moreGalleryBtn: Image, moreCapsuleBtn: Clock,
  moreTempBtn: Hourglass, moreInstallBtn: Download,
};

function HeaderMenu({ source, sync }: { source: HTMLElement; sync: () => void }) {
  const [open, setOpen] = useState(false);
  const chatMenu = source.classList.contains("chat-more-panel");
  const sections = Array.from(source.children).filter((section): section is HTMLElement => section instanceof HTMLElement && !section.hidden);
  return <TooltipProvider delayDuration={500}><DropdownMenu modal={false} open={open} onOpenChange={next => {
    if (next) sync();
    setOpen(next);
  }}>
    <Tooltip><TooltipTrigger asChild><DropdownMenuTrigger asChild>
      <button type="button" className="hdr-btn" aria-label="More options"><EllipsisVertical size={18}/></button>
    </DropdownMenuTrigger></TooltipTrigger><TooltipContent>More options</TooltipContent></Tooltip>
    <DropdownMenuContent align="end" sideOffset={8} collisionPadding={12} className={'musa-header-dropdown' + (chatMenu ? ' chat-more-panel' : '')}>
      {sections.map(section => {
        if (section.id === "moreChatIdentity") {
          const title = section.textContent?.trim();
          return <DropdownMenuLabel key={section.id} className="chat-more-identity">
            <span className="chat-more-title" title={title}>{title}</span>
          </DropdownMenuLabel>;
        }
        if (section.getAttribute("role") === "separator") {
          return <DropdownMenuSeparator key={section.dataset.menuView} className={chatMenu ? "chat-more-divider" : undefined}/>;
        }
        const label = section.getAttribute("aria-label");
        return <DropdownMenuGroup key={label} aria-label={label || undefined}>
          {Array.from(section.querySelectorAll<HTMLButtonElement>("button:not([hidden])")).filter(item => item.style.display !== "none").map(item => {
            const Icon = menuIcons[item.id];
            return <DropdownMenuItem key={item.id} data-menu-action={item.id} className={item.className.replace("hdr-menu-item", "").trim()}
              disabled={item.disabled} onSelect={() => queueMicrotask(() => item.click())}>
              {Icon && <Icon size={17} aria-hidden="true"/>}<span>{item.textContent?.trim()}</span>
            </DropdownMenuItem>;
          })}
        </DropdownMenuGroup>;
      })}
    </DropdownMenuContent>
  </DropdownMenu></TooltipProvider>;
}
window.musaUiMountHeader = (host, source, sync) => mount(host, <HeaderMenu source={source} sync={sync}/>);

function SettingSwitch({ source }: { source: HTMLButtonElement }) {
  const [checked, setChecked] = useState(source.classList.contains("on"));
  const [disabled, setDisabled] = useState(source.disabled);
  useEffect(() => {
    const watch = new MutationObserver(() => {setChecked(source.classList.contains("on")); setDisabled(source.disabled);});
    watch.observe(source, {attributes:true, attributeFilter:["class", "disabled"]});
    return () => watch.disconnect();
  }, [source]);
  return <Switch className="musa-setting-switch" checked={checked} disabled={disabled} aria-label={source.getAttribute("aria-label") || "Setting"} onCheckedChange={() => {source.click(); setChecked(source.classList.contains("on"));}}/>;
}
window.musaUiMountSwitch = (host, source) => mount(host, <SettingSwitch source={source}/>);

window.musaUiOpenSideSheet = (body, onClose) => {
  const host = document.createElement("div");
  document.body.append(host);
  const previousFocus = document.activeElement as HTMLElement | null;
  let closed = false;
  let dispose: (() => void) | undefined;
  const close = () => {
    if (closed) return;
    closed = true;
    onClose();
    queueMicrotask(() => {dispose?.(); host.remove(); previousFocus?.focus({preventScroll:true});});
  };
  try {
    dispose = mount(host, <Sheet open onOpenChange={open => {if (!open) close();}}>
      <SheetContent className="musa-side-sheet" side="right" showCloseButton={false}
        onOpenAutoFocus={event => {
          const sheet = event.currentTarget as HTMLElement;
          const selector = window.matchMedia?.("(pointer: coarse)").matches ? ".musa-side-close" : "#sideQuestion";
          const target = sheet.querySelector<HTMLElement>(selector);
          if (target) {
            event.preventDefault();
            target.focus({preventScroll: true});
          }
        }}>
        <SheetHeader className="musa-side-header"><Avatar><AvatarFallback>M</AvatarFallback></Avatar><div><SheetTitle>Side conversation</SheetTitle><SheetDescription>Keep exploring, without leaving this chat.</SheetDescription></div><Button variant="ghost" size="icon" className="musa-side-close" aria-label="Close side conversation" onClick={close}>✕</Button></SheetHeader>
        <div className="musa-side-sheet-content" ref={node => {if (node && body.parentElement !== node) node.append(body);}}/>
        <div className="musa-side-footer"><Kbd>Esc</Kbd> Close side conversation</div>
      </SheetContent>
    </Sheet>);
    return close;
  } catch (error) {host.remove(); throw error;}
};

let contextHost: HTMLElement | null = null;
let disposeContext: (() => void) | undefined;
window.musaUiCloseContext = () => {
  disposeContext?.();
  disposeContext = undefined;
};
window.musaUiOpenContext = (event, items, onSelect) => {
  if (!contextHost) {
    contextHost = document.createElement("div");
    document.body.append(contextHost);
  }
  disposeContext = mount(contextHost, <ContextMenu modal={false}>
    <ContextMenuTrigger asChild><span className="musa-context-anchor" aria-hidden="true"/></ContextMenuTrigger>
    <ContextMenuContent className="musa-header-dropdown musa-chat-context">
      {items.map((item, i) => <div key={item.id} role="none">{i === items.length - 1 && <ContextMenuSeparator/>}<ContextMenuItem variant={item.id === "ctxDelete" ? "destructive" : "default"} onSelect={() => queueMicrotask(() => onSelect(item.id))}>{item.label}</ContextMenuItem></div>)}
    </ContextMenuContent>
  </ContextMenu>);
  contextHost.querySelector("[data-slot='context-menu-trigger']")?.dispatchEvent(new MouseEvent("contextmenu", {bubbles:true, cancelable:true, clientX:event.clientX, clientY:event.clientY, button:2}));
};

// Upgrade the original composers before the conversation controller binds its
// events. IDs, content and send/stop behavior remain owned by the app.
for (const id of ["inp", "welcomeInput"]) {
  const original = document.getElementById(id) as HTMLTextAreaElement | null;
  if (!original || !(original instanceof HTMLTextAreaElement)) continue;
  const wrapper = original.parentElement;
  if (!wrapper) continue;
  const replacement = window.musaUiElement("inputGroupTextarea", original.className, {
    id, rows: original.rows, placeholder: original.placeholder,
    "aria-label": original.getAttribute("aria-label") || "Message Musa AI",
    spellCheck: original.spellcheck,
  }) as HTMLTextAreaElement;
  replacement.value = original.value;
  original.replaceWith(replacement);
  const group = window.musaUiElement("inputGroup", wrapper.className + " musa-prompt-group", {"aria-label": "Message composer"});
  group.append(...Array.from(wrapper.childNodes));
  wrapper.replaceWith(group);
}

window.musaUiOpenDiagram = (body, title, onClose) => {
  const host = document.createElement("div");
  document.body.append(host);
  let disposed = false;
  let cleanup: (() => void) | undefined;
  const close = () => {
    if (disposed) return;
    disposed = true;
    onClose();
    queueMicrotask(() => {cleanup?.(); host.remove();});
  };
  try {
    cleanup = mount(host, <Dialog open onOpenChange={open => {if (!open) close();}}>
      <DialogContent className="musa-diagram-dialog">
        <div className="diagram-dialog-heading"><DialogTitle>{title}</DialogTitle><DialogDescription>Zoom or drag to explore the vector diagram.</DialogDescription></div>
        <div className="diagram-dialog-content" ref={node => {if (node && body.parentElement !== node) node.append(body);}}/>
      </DialogContent>
    </Dialog>);
    return close;
  } catch (error) {host.remove(); throw error;}
};

window.musaUiMountFlow = async (host, graph) => {
  try {
    if (!host.isConnected) return false;
    const { FlowDiagram } = await import("./flow-diagram");
    if (!host.isConnected) return false;
    mount(host, <FlowDiagram graph={graph}/>);
    return true;
  } catch { return false; }
};

function SettingsToggleGroup({source}:{source:HTMLElement}) {
  const buttons = Array.from(source.querySelectorAll<HTMLButtonElement>(".seg-btn"));
  const read = () => String(buttons.findIndex(b=>b.classList.contains("on")));
  const [value,setValue] = useState(read);
  const [,refresh] = useState(0);
  useEffect(()=>{
    const observer=new MutationObserver(()=>{setValue(read());refresh(n=>n+1);});
    observer.observe(source,{attributes:true,attributeFilter:["class","disabled","aria-disabled"],subtree:true});
    return ()=>observer.disconnect();
  },[source]);
  const label=source.closest(".pref-row")?.querySelector(".pref-label")?.textContent || "Choose setting";
  return <ToggleGroup type="single" value={value} spacing={1} className="musa-settings-toggle" aria-label={label} onValueChange={next=>{
    if(next==="")return;
    buttons[Number(next)]?.click();setValue(read());
  }}>{buttons.map((b,i)=><ToggleGroupItem key={i} value={String(i)} disabled={b.disabled} size="sm">{b.textContent?.trim()}</ToggleGroupItem>)}</ToggleGroup>;
}
window.musaUiMountSettingsToggle=(host,source)=>mount(host,<SettingsToggleGroup source={source}/>);

window.musaUiMountLibrarySort = (host,onChange) => mount(host,<NativeSelect aria-label="Sort library" defaultValue="newest" onChange={e=>onChange(e.target.value)}><NativeSelectOption value="newest">Newest first</NativeSelectOption><NativeSelectOption value="oldest">Oldest first</NativeSelectOption><NativeSelectOption value="name">Name A–Z</NativeSelectOption></NativeSelect>);

function ComposerTools({source}:{source:HTMLElement}) {
  const [open,setOpen]=useState(false);
  const touchTrigger = useRef(false);
  const modes = Array.from(source.querySelectorAll<HTMLButtonElement>("#composerModePicker button[data-mode]"));
  const currentMode = modes.find(button => button.getAttribute("aria-pressed") === "true")?.dataset.mode;
  const actions=[{id:"attachBtn",label:"Attach files",icon:Paperclip},{id:"expandComposerBtn",label:"Expand editor",icon:Maximize2},{id:"imageModeBtn",label:"Image generation",icon:ImagePlus},{id:"chaosToggleBtn",label:"Chaos mode",icon:Zap}];
  return <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
    <DropdownMenuTrigger asChild><button type="button" className="in-btn musa-composer-tools-trigger" aria-label="Composer tools"
      onPointerDown={event => {
        // Wait for a completed tap before focus changes move the mobile composer.
        touchTrigger.current = event.pointerType === "touch";
        if (touchTrigger.current) event.preventDefault();
      }}
      onClick={event => {
        if (touchTrigger.current && event.detail) setOpen(value => !value);
        touchTrigger.current = false;
      }}><Plus size={18}/></button></DropdownMenuTrigger>
    <DropdownMenuContent side="top" align="start" sideOffset={10} className="musa-header-dropdown musa-composer-tools-menu">
    {actions.map(({id,label,icon:Icon})=>{const button=source.querySelector<HTMLButtonElement>("#"+id);return button&&<DropdownMenuItem key={id} disabled={button.disabled} onSelect={()=>button.click()}><Icon size={16}/><span>{label}</span>{button.classList.contains("active")&&<span className="musa-tool-active">On</span>}</DropdownMenuItem>;})}
    {modes.length > 0 && <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="composer-mode-heading">Chat mode</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={currentMode} aria-label="Chat mode">
        {modes.map(button => <DropdownMenuRadioItem key={button.dataset.mode} value={button.dataset.mode || ""}
          disabled={button.disabled} className="musa-mode-menu-item" onSelect={() => button.click()}>
          <span className={"mode-dot " + button.dataset.mode} aria-hidden="true" />
          <span className="composer-mode-copy"><strong>{button.querySelector("strong")?.textContent}</strong><small>{button.querySelector("small")?.textContent}</small></span>
        </DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
      <p className="composer-mode-note">Changing mode starts a new chat.</p>
    </>}
    </DropdownMenuContent>
  </DropdownMenu>;
}
const composerTools = document.querySelector<HTMLElement>(".input-left");
if(composerTools){
  const host=document.createElement("div");host.className="musa-composer-tools-host";composerTools.prepend(host);
  try{mount(host,<ComposerTools source={composerTools}/>);composerTools.classList.add("musa-composer-tools-enhanced");}catch{host.remove();}
}
