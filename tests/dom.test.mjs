/* DOM-level tests for the rendering path — the place XSS regressions would
   actually show up. These run the real vendored DOMPurify + Marked against the
   real src/js functions inside jsdom, not a reimplementation.

   jsdom is a dev-only dependency and is not committed. Locally:
       MUSA_JSDOM_DIR=~/.musa-test-deps node --test tests/dom.test.mjs
   or just `node --test tests/dom.test.mjs` after installing it anywhere on
   NODE_PATH-style reach; CI installs it with `npm install --no-save jsdom`.
   When jsdom is unavailable outside CI the suite is skipped, so the plain
   `bash tools/check.sh` path keeps working without network access. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

async function loadJsdom() {
  try { return await import('jsdom'); } catch { /* fall through */ }
  const dirs = [
    process.env.MUSA_JSDOM_DIR,
    path.join(os.homedir(), '.musa-test-deps'),
  ].filter(Boolean);
  for (const dir of dirs) {
    try {
      const req = createRequire(path.join(dir, 'package.json'));
      return req('jsdom');
    } catch { /* try the next location */ }
  }
  return null;
}

const jsdom = await loadJsdom();
if (!jsdom) {
  if (process.env.CI) {
    throw new Error('jsdom is required in CI (npm install --no-save jsdom@26)');
  }
  test('DOM sanitizer specs (skipped: jsdom not installed)', { skip: 'install jsdom to run these' });
} else {
  const dom = new jsdom.JSDOM('<!doctype html><html><head></head><body></body></html>', {
    runScripts: 'outside-only',
    url: 'https://musa.test/',
    pretendToBeVisual: true,
  });
  const win = dom.window;

  /* Same order as index.html: third-party globals first, then our fragments. */
  win.eval(read('vendor/marked/marked.umd.min.js'));
  win.eval(read('vendor/dompurify/purify.min.js'));
  win.eval(read('src/js/00-pure.js'));
  win.eval(read('src/js/02-utils-devlog.js'));
  win.eval(read('src/js/04-storage-sync-settings.js'));

  test('generated artifacts wait for the prose reveal, with a safe fallback', () => {
    const helper = /function afterReplyReveal\(target, callback\) \{[\s\S]*?\n\}/.exec(read('src/js/10-render-message.js'));
    assert.ok(helper, 'reply reveal completion helper missing');
    win.eval(helper[0]);
    const target = win.document.createElement('div');
    target.style.animationDuration = '25ms';
    target.style.animationDelay = '0ms';
    target.classList.add('reply-reveal');
    let completed = 0;
    win.afterReplyReveal(target, () => completed++);
    assert.equal(completed, 0, 'artifacts rendered before the prose animation ended');
    target.dispatchEvent(new win.Event('animationend'));
    assert.equal(completed, 1, 'artifacts did not render after the prose animation');
  });

  test('welcome greeting responds to time, account, mode and project context', () => {
    const page = new jsdom.JSDOM(read('index.html'), {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
    }).window;
    page.$ = id => page.document.getElementById(id);
    page.getUserProfile = () => ({ fullName: 'Musa Example', username: 'musa', dateOfBirth: '', avatar: '', updatedAt: 0 });
    page.getSetting = () => '';
    page.user = 'account@example.com';
    page.currentMode = 'norm';
    page.activeProjectId = null;
    page.tempChat = false;
    const source = read('src/js/07-tone-branches-history.js');
    const context = /function welcomeTimeContext\(date = new Date\(\)\) \{[\s\S]*?\n\}/.exec(source);
    const greeting = /function setGreeting\(date = new Date\(\)\) \{[\s\S]*?\n\}/.exec(source);
    assert.ok(context, 'welcome time context helper missing');
    assert.ok(greeting, 'welcome greeting helper missing');
    page.eval(context[0] + '\n' + greeting[0]);
    const morning = new page.Date(2026, 11, 14, 8);
    page.setGreeting(morning);
    assert.equal(page.$('wGreetSalutation').textContent, 'Good morning, Musa. ');
    const weekdayQuestion = page.$('wGreetQuestion').textContent;
    page.setGreeting(new page.Date(2026, 11, 13, 8));
    assert.notEqual(page.$('wGreetQuestion').textContent, weekdayQuestion);
    page.currentMode = 'dev';
    page.setGreeting(morning);
    assert.equal(page.$('wGreetQuestion').textContent, 'What are we building?');
    page.activeProjectId = 'project';
    page.setGreeting(morning);
    assert.equal(page.$('wGreetQuestion').textContent, 'What’s next for this project?');
    page.close();
  });

  test('Home prompt selection changes by time period and date but stays stable within a slot', () => {
    const page = new jsdom.JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' }).window;
    const source = read('src/js/07-tone-branches-history.js');
    const start = source.indexOf('function welcomeTimeContext');
    const end = source.indexOf('function syncTemporaryWelcome', start);
    assert.ok(start >= 0 && end > start, 'welcome prompt selection helpers missing');
    const chips = Array.from({ length: 4 }, (_, i) => ({ icon: `<svg>${i}</svg>`, title: `Mode ${i}`, sub: '', p: `Prompt ${i}` }));
    const recent = page.eval('var CHIP_DATA = ' + JSON.stringify({ norm: chips, dev: chips, root: chips }) + ';\n' +
      source.slice(start, end) + '\nWELCOME_TIME_PROMPTS.morning[0];');
    const morningDate = new page.Date(2026, 11, 14, 8);
    const morning = page.welcomePromptSelection(morningDate, 'norm');
    const morningAgain = page.welcomePromptSelection(new page.Date(2026, 11, 14, 10), 'norm');
    const evening = page.welcomePromptSelection(new page.Date(2026, 11, 14, 20), 'norm');
    const nextMorning = page.welcomePromptSelection(new page.Date(2026, 11, 15, 8), 'norm');
    assert.equal(morning.context.period, 'morning');
    assert.equal(evening.context.period, 'evening');
    assert.equal(page.welcomeTimeContext(new page.Date(2026, 11, 14, 23)).phrase, 'tonight');
    assert.equal(morning.chips.length, 3);
    assert.equal(new Set(morning.chips.map(chip => chip.icon)).size, 3);
    const project = page.welcomePromptSelection(morningDate, 'norm', true);
    assert.ok(project.chips.some(chip => chip.title === 'Plan the next milestone'));
    const dev = page.welcomePromptSelection(morningDate, 'dev');
    assert.ok(dev.chips.every(chip => chip.title.startsWith('Mode ')));
    const tailored = page.welcomePromptSelection(morningDate, 'norm', false, { icon: recent.icon, prompt: recent.p });
    assert.ok(tailored.chips.every(chip => chip.p !== recent.p));
    assert.equal(tailored.chips[0].icon, recent.icon);
    assert.deepEqual(Array.from(morning.chips, chip => chip.title), Array.from(morningAgain.chips, chip => chip.title));
    assert.notDeepEqual(Array.from(morning.chips, chip => chip.title), Array.from(evening.chips, chip => chip.title));
    assert.notDeepEqual(Array.from(morning.chips, chip => chip.title), Array.from(nextMorning.chips, chip => chip.title));
    page.close();
  });

  const sanitize = html => win.sanitizeHtml(html);
  const markdown = text => win.renderMarkdown(text);

  test('artifact preview keeps sandbox, switches views and stops execution on close', () => {
    const d=new jsdom.JSDOM(read('index.html'),{runScripts:'outside-only'});
    const page=d.window;page.$=id=>page.document.getElementById(id);
    const code=read('src/js/12-images-docs-artifacts.js');
    page.eval(code.slice(code.indexOf("let _artifactDoc"),code.indexOf('let _mermaidLoading')));
    page.openArtifact('<h1>Hello</h1>','html');
    const frame=page.$('artifactFrame');
    assert.equal(frame.srcdoc,'<h1>Hello</h1>');
    assert.ok(!frame.getAttribute('sandbox').includes('allow-same-origin'));
    page.setArtifactTab('source');
    assert.equal(page.$('artifactStage').hidden,true);
    assert.equal(page.$('artifactSource').textContent,'<h1>Hello</h1>');
    page.setArtifactTab('preview');page.setArtifactViewport('mobile');
    assert.equal(page.$('artifactStage').dataset.viewport,'mobile');
    page.$('artifactOpen').click();assert.ok(page.$('artifactPanel').classList.contains('wide'));
    page.$('artifactOpen').click();assert.ok(!page.$('artifactPanel').classList.contains('wide'));
    page.closeArtifact();
    assert.equal(frame.srcdoc,'');
    assert.equal(page.$('artifactPanel').getAttribute('aria-hidden'),'true');
    d.window.close();
  });

  test('code blocks collapse without losing source and library sorting is non-destructive', () => {
    const d=new jsdom.JSDOM('<body><div id="code"><pre><code class="language-js">one\ntwo</code></pre></div></body>',{runScripts:'outside-only'});
    const page=d.window;page.renderMermaid=()=>{};page.typesetMath=()=>{};page.esc=t=>t;
    const js=read('src/js/12-images-docs-artifacts.js');
    page.eval(js.slice(js.indexOf('function applyCode('),js.indexOf('function applyCode(')+js.slice(js.indexOf('function applyCode(')).indexOf('\n}\n')+3));
    const host=page.document.getElementById('code');page.applyCode(host);
    assert.match(host.querySelector('.code-hdr-lang').textContent,/2 lines/);
    const toggle=host.querySelector('.cb-collapse');toggle.click();
    assert.equal(host.querySelector('code').hidden,true);
    toggle.click();assert.equal(host.querySelector('code').hidden,false);
    assert.equal(host.querySelector('code').textContent,'one\ntwo');
    const lib=read('src/js/07-tone-branches-history.js');
    page.eval(lib.slice(lib.indexOf('let librarySort'),lib.indexOf('function renderLibImages'))+'\nlibrarySort="name";');
    const data=['Z','A','B'];
    assert.deepEqual(Array.from(page.sortLibrary(data,x=>x)),['A','B','Z']);
    assert.deepEqual(data,['Z','A','B']);
    d.window.close();
  });

  test('side conversation stop restores draft and next request can render Markdown', async () => {
    const d=new jsdom.JSDOM(read('index.html'),{runScripts:'outside-only'});
    const page=d.window;
    page.chatMsgs=[];page.selectedModel='test';page.renderMarkdown=text=>'<strong>'+text+'</strong>';
    page.musaUiOpenSideSheet=body=>page.document.body.append(body);
    const js=read('src/js/10-render-message.js');
    page.eval(js.slice(js.indexOf('function openSideConversation')));
    page.aiChat=(_,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new Error('aborted'))));
    page.openSideConversation('Original context',0,null);
    const form=page.document.querySelector('.side-composer');const input=form.querySelector('textarea');
    input.value='First';const request=form.onsubmit({preventDefault(){}});
    assert.equal(page.document.querySelectorAll('.side-thread .reply-dots i').length,3);
    assert.equal(page.document.querySelectorAll('.side-thread .reply-lines [data-slot="skeleton"]').length,3);
    form.querySelector('.side-stop').click();await request;
    assert.equal(page.document.querySelector('.side-thread .reply-pending'),null);
    assert.equal(input.value,'First');
    assert.equal(page.document.querySelector('.side-user'),null);
    page.aiChat=async()=> 'Answer';
    await form.onsubmit({preventDefault(){}});
    assert.equal(page.document.querySelector('.side-ai .side-message-text strong').textContent,'Answer');
    d.window.close();
  });

  test('AI response feedback toggles and saves, and Speak preserves the direct user gesture', async () => {
    const d = new jsdom.JSDOM('<!doctype html><body><div id="chat"></div></body>', { runScripts: 'outside-only', url: 'https://musa.test/' });
    const page = d.window;
    const message = { role: 'ai', text: 'A spoken answer.', ts: '2026-12-17T08:00:00.000Z' };
    let saves = 0;
    let spoken = '';
    const toasts = [];
    Object.assign(page, {
      $: id => page.document.getElementById(id),
      chatMsgs: [message], chatId: null, activeBranch: null, currentTone: 'default', selectedModel: 'test', busy: false,
      TONES: { default: { label: 'Default', color: '#888' } }, ICON_PIN: '',
      esc: value => String(value), modelLabel: () => 'Test model',
      parseDocBlock: () => null, isLikelyComplete: () => true, parseRenderReply: () => null,
      markUnansweredRenderCardsStale: () => {}, renderMarkdown: value => String(value),
      applyCode: () => {}, addResponseOutline: () => {}, wireMessageSwipe: () => {},
      openSideConversation: () => {}, togglePin: () => {}, continueMessage: () => {},
      speakText: value => { spoken = value; }, saveChat: () => { saves++; return Promise.resolve(); },
      toast: value => toasts.push(value), devLog: () => {}, scrollBot: () => {}, updatePinnedBar: () => {},
    });
    const source = read('src/js/10-render-message.js');
    const start = source.indexOf('function renderMsg(');
    const end = source.indexOf('function updatePinnedBar()', start);
    assert.ok(start >= 0 && end > start, 'renderMsg function missing');
    page.eval(source.slice(start, end));
    const row = page.renderMsg(message.text, 'ai', false, null, null, 0, false, message.ts, 'test-model');
    const actions = [...row.querySelectorAll('.ai-response-action')];
    assert.equal(actions.length, 6);
    assert.equal(row.querySelector('[data-feedback="up"]').getAttribute('aria-pressed'), 'false');

    row.querySelector('[data-feedback="up"]').click();
    assert.equal(message.feedback, 'up');
    assert.equal(row.querySelector('[data-feedback="up"]').getAttribute('aria-pressed'), 'true');
    assert.equal(row.querySelector('[data-feedback="down"]').getAttribute('aria-pressed'), 'false');
    row.querySelector('[data-feedback="down"]').click();
    assert.equal(message.feedback, 'down');
    assert.equal(row.querySelector('[data-feedback="up"]').getAttribute('aria-pressed'), 'false');
    assert.equal(row.querySelector('[data-feedback="down"]').getAttribute('aria-pressed'), 'true');
    row.querySelector('[data-feedback="down"]').click();
    assert.equal(message.feedback, undefined, 'clicking the active vote clears it');
    assert.equal(row.querySelector('[data-feedback="down"]').getAttribute('aria-pressed'), 'false');
    assert.equal(saves, 3);

    row.querySelector('.act-speak').onclick = () => assert.fail('toolbar Speak must not proxy through a hidden control');
    row.querySelector('.act-toolbar-speak').click();
    assert.equal(spoken, 'A spoken answer.');
    await Promise.resolve();
    assert.equal(toasts.length, 3, 'each feedback change should be acknowledged');
    d.window.close();
  });

  test('mobile Settings scroll updates active navigation without changing vertical position', () => {
    const d = new jsdom.JSDOM(read('index.html'), {runScripts:'outside-only'});
    const page=d.window; page.$=id=>page.document.getElementById(id);
    page.matchMedia=()=>({matches:true});
    const code=read('src/js/03-temp-chat-onboarding.js');
    page.eval(code.slice(code.indexOf('let settingsScrollFrame'),code.indexOf('/* Accent palettes')));
    const modal=page.$('profileModal'); modal.classList.add('on');
    Object.defineProperties(modal,{scrollHeight:{value:2000},clientHeight:{value:500}});
    const nav=page.$('profNav'); nav.getBoundingClientRect=()=>({bottom:100});
    let moved=false;nav.scrollTo=()=>{moved=true;};
    const pages=[...modal.querySelectorAll('.prof-page')];
    pages.forEach((p,i)=>p.getBoundingClientRect=()=>({top:i*300-650}));
    modal.scrollTop=650;
    page.syncSettingsScroll();
    assert.equal(nav.querySelector('[aria-current="page"]').dataset.page,'data');
    assert.equal(modal.scrollTop,650);
    assert.equal(moved,false, 'wrapped navigation must never scroll sideways');
    modal.scrollTo = () => {};
    page.openSettingsPage('personal');
    page.syncSettingsScroll();
    assert.equal(nav.querySelector('[aria-current="page"]').dataset.page,'personal',
      'intermediate scroll events must retain the tapped destination');
    page.finishSettingsJump();
    assert.equal(nav.querySelector('[aria-current="page"]').dataset.page,'data',
      'manual scroll tracking resumes once the jump settles');
    d.window.close();
  });

  test('Dagre places React Flow nodes in both directions with cycles and isolated nodes', async () => {
    const {build} = await import('esbuild');
    const result = await build({absWorkingDir:root,entryPoints:['src/lib/flow-diagram.tsx'],bundle:true,write:false,platform:'node',format:'cjs',alias:{'@':'./src'},loader:{'.css':'empty'},jsx:'automatic'});
    const module = {exports:{}};
    new Function('module','exports','require',result.outputFiles[0].text)(module,module.exports,createRequire(import.meta.url));
    const graph = {title:'Test',direction:'TB',nodes:['a','b','c'].map(id=>({id,label:id,detail:'',kind:'step'})),edges:[{source:'a',target:'b',label:''},{source:'b',target:'a',label:''}]};
    for(const direction of ['TB','LR']){
      const nodes = module.exports.layoutGraph(graph,direction);
      assert.equal(nodes.length,3);
      assert.ok(nodes.every(n=>Number.isFinite(n.position.x)&&Number.isFinite(n.position.y)));
      assert.equal(new Set(nodes.map(n=>n.position.x+','+n.position.y)).size,3);
    }
  });

  test('React Flow graph schema rejects invalid endpoints and preserves readable fallback', () => {
    const js = read('src/js/10-render-message.js');
    win.eval(js.slice(js.indexOf('function musaRenderBlocks'), js.indexOf('const outlineUpdates')));
    const graph = {version:1,type:'diagram',title:'Architecture',direction:'LR',nodes:[{id:'a',label:'Start',kind:'start'},{id:'b',label:'End',kind:'end',detail:'Done'}],edges:[{source:'a',target:'b',label:'Next'}]};
    const parse = obj => win.parseMusaRender('```musa-render\n'+JSON.stringify(obj)+'\n```');
    const parsed = parse(graph);
    assert.equal(parsed.nodes.length,2);
    assert.equal(parsed.direction,'LR');
    assert.equal(parse({...graph,edges:[{source:'a',target:'missing'}]}),null);
    assert.equal(parse({...graph,nodes:[graph.nodes[0],graph.nodes[0]]}),null);
    const loose = parse({version:1,type:'flowchart',title:'Loose graph',direction:'horizontal',steps:['Start','Finish'],connections:[{from:'Start',to:'Finish',name:'next'}]});
    assert.equal(loose.type,'diagram');
    assert.equal(loose.direction,'LR');
    assert.deepEqual(Array.from(loose.edges, edge => edge.label), ['next']);
    const host = win.document.createElement('div');
    win.renderMusaComponent(host, parsed, false);
    assert.match(host.textContent,/Start → End/);
  });

  test('unanswered interactive Musa Render cards become inactive while completed cards remain intact', () => {
    const source = read('src/js/10-render-message.js');
    const start = source.indexOf('function markUnansweredRenderCardsStale');
    assert.ok(start >= 0);
    let depth = 0, end = source.indexOf('{', start);
    for (; end < source.length; end++) {
      if (source[end] === '{') depth++;
      else if (source[end] === '}' && --depth === 0) { end++; break; }
    }
    const d = new jsdom.JSDOM('<div id="chat"><section class="musa-render" data-interactive="true"><button>Submit</button><input><p data-correct="true">Correct</p></section><section class="musa-render" data-interactive="true" data-card-answered="true"><button>Submitted</button></section><section class="musa-render" data-interactive="false"><button>Read-only</button></section></div>', { runScripts: 'outside-only' });
    const page = d.window;
    page.eval(source.slice(start, end));
    page.markUnansweredRenderCardsStale();
    const [pending, answered, readOnly] = [...page.document.querySelectorAll('.musa-render')];
    assert.ok(pending.classList.contains('render-stale'));
    assert.equal(pending.querySelector('button').disabled, true);
    assert.equal(pending.querySelector('input').disabled, true);
    assert.equal(pending.querySelector('[data-correct]'), null);
    assert.ok(!answered.classList.contains('render-stale'));
    assert.equal(answered.querySelector('button').disabled, false);
    assert.ok(!readOnly.classList.contains('render-stale'));
    d.window.close();
  });

  test('diagram labels survive the SVG sanitizer and interactive controls preserve source', () => {
    const code = read('src/js/12-images-docs-artifacts.js');
    win.eval(code.slice(code.indexOf('let _mermaidLoading')));
    let config;
    win.mermaid = { initialize: value => { config = value; } };
    assert.equal(win.initMermaid(), true);
    assert.equal(config.htmlLabels, false);
    assert.equal(config.flowchart.htmlLabels, false);
    assert.equal(config.securityLevel, 'strict');
    assert.equal(win.diagramSource('%%{init: {"htmlLabels":true}}%%\nflowchart TD\nA --> B'), 'flowchart TD\nA --> B');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 200"><text x="10" y="20">Native label</text><foreignObject x="0" y="10" width="100" height="20"><div xmlns="http://www.w3.org/1999/xhtml">Start process<img src="x" onerror="alert(1)"/></div></foreignObject><script>alert(1)</script></svg>';
    const card = win.makeDiagramCard('flowchart TD\nA --> B', svg);
    win.document.body.append(card);
    const thumbnail = card.querySelector('.diagram-preview-canvas svg');
    assert.ok(thumbnail);
    assert.equal(thumbnail.getAttribute('aria-hidden'), 'true');
    assert.ok(card.querySelector('[aria-label="Download SVG"]'));
    assert.equal(card.querySelector('foreignObject,script,img,[onerror]'), null);
    let viewer, close;
    win.musaUiOpenDiagram = (body, title, onClose) => { viewer = body; close = onClose; win.document.body.append(body); };
    card.querySelector('.diagram-preview').click();
    assert.equal(viewer.querySelector('svg'), thumbnail);
    assert.equal(card.querySelector('.diagram-preview-canvas svg'), null);
    assert.deepEqual([...viewer.querySelectorAll('svg text')].map(t => t.textContent), ['Native label', 'Start process']);
    assert.equal(viewer.querySelector('foreignObject,script,img,[onerror]'), null);
    viewer.querySelector('[aria-label="Zoom in"]').click();
    assert.equal(viewer.querySelector('.diagram-zoom').textContent, '125%');
    assert.equal(viewer.querySelector('svg').style.width, '625px');
    [...viewer.querySelectorAll('button')].find(b => b.textContent === 'Source').click();
    assert.equal(viewer.querySelector('.diagram-source').hidden, false);
    assert.match(viewer.querySelector('.diagram-source').textContent, /A --> B/);
    close();
    assert.equal(card.querySelector('.diagram-preview-canvas svg'), thumbnail);
    assert.equal(viewer.querySelector('svg'), null);
    viewer.remove();
    delete win.musaUiOpenDiagram;
    const big = win.makeDiagramCard('flowchart TD', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1300 1500"><text>Large</text></svg>');
    assert.equal(big.dataset.complex, 'true');
    assert.match(big.querySelector('.diagram-preview-meta').textContent, /full size/);
    card.remove();
    delete win.mermaid;
  });

  test('production shadcn bridge renders registry primitives inside Musa Render', async () => {
    const { build } = await import('esbuild');
    const bundle = await build({
      absWorkingDir: root,
      entryPoints: ['src/lib/shadcn-bridge.tsx'],
      bundle: true,
      write: false,
      platform: 'browser',
      format: 'iife',
      alias: { '@': './src' },
      loader: { '.css': 'empty' },
      define: { 'process.env.NODE_ENV': '"production"' },
      jsx: 'automatic',
    });
    const browser = new jsdom.JSDOM('<main></main><div class="input-row"><textarea id="inp" rows="1">Draft</textarea><button id="sendBtn">Send</button></div>', { runScripts: 'outside-only', url: 'https://musa.test/', pretendToBeVisual: true });
    const page = browser.window;
    // React's browser server renderer initializes a scheduler even for static markup.
    page.MessageChannel = class {
      port1 = { onmessage: null };
      port2 = { postMessage: () => queueMicrotask(() => this.port1.onmessage?.({})) };
    };
    Object.assign(page, { TextEncoder, TextDecoder, ReadableStream, structuredClone });
    page.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    page.HTMLElement.prototype.scrollIntoView = () => {};
    page.eval(bundle.outputFiles[0].text);
    assert.equal(page.document.querySelector('#inp').value, 'Draft');
    assert.equal(page.document.querySelector('#inp').dataset.slot, 'input-group-control');
    assert.ok(page.document.querySelector('[data-slot="input-group"]').contains(page.document.querySelector('#sendBtn')));

    for (const name of ['card', 'header', 'content', 'footer', 'title', 'badge', 'button', 'textarea', 'input', 'skeleton']) {
      const element = page.musaUiElement(name, 'sample');
      assert.ok(element.dataset.slot, name);
      assert.ok(element.classList.contains('sample'), name);
    }
    const source = read('src/js/10-render-message.js');
    page.eval(source.slice(source.indexOf('const temporaryRenderDrafts'), source.indexOf('const outlineUpdates')));
    const host = page.document.querySelector('main');
    page.renderMusaComponent(host, {
      type: 'chart', title: 'Test chart', items: [{label: 'Alpha', value: 4}],
    }, false, 'test-card');
    assert.ok(host.querySelector('.musa-render[data-slot="card"]'));
    assert.equal(host.querySelector('[data-slot="card-title"]').textContent, 'Test chart');
    assert.ok(host.querySelector('[data-slot="card-content"] meter'));
    const meter = page.musaUiElement('progress', 'sample', { value: 42 });
    assert.equal(meter.getAttribute('aria-valuenow'), '42');
    page.renderMusaComponent(host, {
      type: 'accordion', title: 'Details', items: [{ label: 'Question', detail: 'Answer' }],
    }, false, 'test-accordion');
    const trigger = host.querySelector('[data-slot="accordion-trigger"]');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    trigger.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.match(host.querySelector('[data-slot="accordion-content"]').textContent, /Answer/);
    const commands = page.document.createElement('div');
    host.append(commands);
    let selected = false;
    const dispose = page.musaUiMountCommand(commands, [
      { label: 'Gallery', keys: 'images', kind: 'Action', run: () => { selected = true; } },
      { label: 'New chat', keys: 'conversation', kind: 'Action', run: () => {} },
    ], entry => entry.run());
    const item = [...commands.querySelectorAll('[cmdk-item]')].find(node => node.textContent.includes('Gallery'));
    assert.ok(item);
    item.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(selected, true);
    dispose();
    const tabs = page.document.createElement('div');
    host.append(tabs);
    let tab = 'images';
    page.musaUiMountLibraryTabs(tabs, tab, next => { tab = next; });
    const tabButton = tabs.querySelector('[data-slot="tabs-trigger"][value="pages"]') || [...tabs.querySelectorAll('[role="tab"]')].find(e => e.textContent === 'Documents');
    tabButton.dispatchEvent(new page.MouseEvent('mousedown', {button:0, bubbles:true}));
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(tab, 'pages');
    const sourceButton = page.document.createElement('button');
    sourceButton.setAttribute('aria-label', 'Motion');
    sourceButton.onclick = () => sourceButton.classList.toggle('on');
    const switchHost = page.document.createElement('div');
    host.append(sourceButton, switchHost);
    page.musaUiMountSwitch(switchHost, sourceButton);
    const toggle = switchHost.querySelector('[role="switch"]');
    toggle.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(toggle.getAttribute('aria-checked'), 'true');
    sourceButton.classList.remove('on');
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(toggle.getAttribute('aria-checked'), 'false');
    let action = '';
    page.musaUiOpenContext(new page.MouseEvent('contextmenu', {clientX: 60, clientY: 80}), [{id:'ctxPin',label:'Pin chat'}], id => { action = id; });
    await new Promise(resolve => setTimeout(resolve, 30));
    const contextItem = page.document.querySelector('[data-slot="context-menu-item"]');
    assert.ok(contextItem);
    contextItem.click();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(action, 'ctxPin');
    const settingsSource = page.document.createElement('div');
    settingsSource.innerHTML = '<button class="seg-btn on">Comfortable</button><button class="seg-btn">Compact</button>';
    const settingsButtons = [...settingsSource.querySelectorAll('button')];
    settingsButtons.forEach(b => b.onclick = () => settingsButtons.forEach(x => x.classList.toggle('on',x===b)));
    const settingsHost = page.document.createElement('div');
    host.append(settingsSource,settingsHost);
    page.musaUiMountSettingsToggle(settingsHost,settingsSource);
    const choices = [...settingsHost.querySelectorAll('[data-slot="toggle-group-item"]')];
    assert.equal(choices[0].dataset.state,'on');
    choices[1].click();
    await new Promise(resolve => setTimeout(resolve,30));
    assert.ok(settingsButtons[1].classList.contains('on'));
    assert.equal(choices[1].dataset.state,'on');
    settingsButtons[0].click();
    await new Promise(resolve => setTimeout(resolve,30));
    assert.equal(choices[0].dataset.state,'on');
    const diagramBody = page.document.createElement('div');
    diagramBody.textContent = 'Diagram canvas';
    let diagramClosed = false;
    const closeDiagram = page.musaUiOpenDiagram(diagramBody, 'Flowchart', () => { diagramClosed = true; });
    assert.ok(page.document.querySelector('.musa-diagram-dialog').contains(diagramBody));
    closeDiagram();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(diagramClosed, true);
    assert.equal(diagramBody.isConnected, false);
    const sheetBody = page.document.createElement('div');
    sheetBody.textContent = 'Independent chat';
    let closed = false;
    const closeSheet = page.musaUiOpenSideSheet(sheetBody, () => { closed = true; });
    assert.ok(page.document.querySelector('[data-slot="sheet-content"]').contains(sheetBody));
    assert.ok(page.document.querySelector('.musa-side-header [data-slot=avatar]'));
    page.document.querySelector('[aria-label="Close side conversation"]').click();
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.ok(closed);
    assert.equal(sheetBody.isConnected, false);
    const flowHost = page.document.createElement('div');
    host.append(flowHost);
    assert.equal(await page.musaUiMountFlow(flowHost,{title:'Architecture',direction:'TB',nodes:[{id:'a',label:'Start',detail:'',kind:'start'}],edges:[]}),true);
    assert.match(flowHost.textContent,/Architecture/);
    assert.ok(flowHost.querySelector('[aria-label="Download diagram JSON"]'));
    assert.ok(flowHost.querySelector('.musa-flow-thumbnail'));
    assert.equal(flowHost.querySelector('.react-flow'),null);
    // Let the registry unmount portal and toast roots while document still exists.
    page.document.body.replaceChildren();
    await new Promise(resolve => setTimeout(resolve, 0));
    browser.window.close();
  });

  test('Read aloud resumes and stops without waiting for an already paused player', async () => {
    const browser = new jsdom.JSDOM(read('index.html'), {runScripts:'outside-only'});
    const page = browser.window;
    let plays = 0;
    const audio = {play:async () => { plays++; }, pause() {}};
    Object.assign(page, {
      $:id => page.document.getElementById(id), getSetting:(_, fallback) => fallback,
      puter:{ai:{txt2speech:async () => audio}}, _speechRun:0, _puterAudio:null,
      currentUtterance:null, isSpeaking:false
    });
    const source = read('src/js/11-mindmap-speech-typing.js');
    page.eval(source.slice(source.indexOf('function speechText'),source.indexOf('let _userScrolled')));
    const done = page.speakText('Test audio');
    await new Promise(resolve => setTimeout(resolve, 0));
    const toggle = page.$('pauseSpeechBtn');
    await toggle.onclick();
    assert.equal(toggle.title,'Resume reading');
    await toggle.onclick();
    assert.equal(plays,2);
    await toggle.onclick();
    page.stopSpeech();
    await done;
    assert.equal(toggle.style.display,'none');
    assert.equal(page.isSpeaking,false);
    browser.window.close();
  });

  test('Branch comparison skips shared history and reads live branch edits as plain text', () => {
    const browser = new jsdom.JSDOM('<div id="modalBody"></div>', {runScripts:'outside-only'});
    const page = browser.window;
    Object.assign(page, {
      branches:[{id:'fork',name:'Experiment',forkIndex:0,msgs:[{text:'old'}]}],
      activeBranch:'fork', chatMsgs:[{role:'ai',text:'<b>new</b>'}],
      getMainMsgs:() => [{text:'shared'},{role:'user',text:'original'}],
      openModal:(_,html) => { page.document.getElementById('modalBody').innerHTML = html; }
    });
    const source = read('src/js/07-tone-branches-history.js');
    page.eval(source.slice(source.indexOf('function compareBranch'),source.indexOf('function renderBranchBar')));
    page.compareBranch('fork');
    const columns = page.document.querySelectorAll('.branch-columns [role=region]');
    assert.equal(columns.length,2);
    assert.equal(columns[0].textContent,'Youoriginal');
    assert.equal(columns[1].textContent,'Musa AI<b>new</b>');
    assert.equal(columns[1].querySelector('b'),null);
    browser.window.close();
  });

  test('Reply pill keeps context separate from drafts and clears on cancel, send or chat change', () => {
    const browser = new jsdom.JSDOM(read('index.html'), {runScripts:'outside-only'});
    const page = browser.window;
    Object.assign(page, {$: id => page.document.getElementById(id), undoPendingSend: () => {},
      user:'tester', chatId:'one', activeBranch:null, tempChat:false});
    const source = read('src/js/10-render-message.js');
    page.eval(source.slice(source.indexOf('let pendingReply'),source.indexOf('function wireMessageSwipe')));
    const row = page.document.createElement('div');
    page.$('chat').append(row);
    const input = page.$('inp');
    input.value = 'draft';
    page.appendQuote('first',row);
    assert.equal(page.$('replyingPill').hidden,false);
    assert.equal(page.document.activeElement, input);
    page.$('replyingPill').querySelector('button').click();
    assert.equal(page.document.activeElement, input);
    input.blur();
    page.$('replyingPill').querySelector('button').click();
    assert.notEqual(page.document.activeElement, input);
    assert.equal(page.takeReply(),'');
    page.appendQuote('first\r\nsecond',row);
    assert.equal(page.takeReply(),'> first\n> second\n\n');
    assert.equal(page.$('replyingPill').hidden,true);
    assert.equal(page.takeReply(),'');
    page.appendQuote('private',row);
    page.chatId = 'two';
    assert.equal(page.takeReply(),'');
    assert.equal(input.value,'draft');
    browser.window.close();
  });

  test('Temporary images never start cloud persistence and a changed account cannot finish it', async () => {
    const browser = new jsdom.JSDOM('', {runScripts:'outside-only'});
    const page = browser.window;
    const src = read('src/js/12-images-docs-artifacts.js');
    page.eval(src.slice(src.indexOf('async function persistGeneratedImage'),src.indexOf('function addToGallery')));
    let writes = 0, reads = 0;
    page.user = 'first';
    page.tempChat = true;
    page.puter = {fs:{write:async () => {writes++;}}};
    page.fetch = async () => {
      reads++;
      page.user = 'second';
      return {blob:async () => ({type:'image/png'})};
    };
    assert.equal(await page.persistGeneratedImage('data:image/png;base64,'),null);
    assert.equal(reads,0);
    page.tempChat = false;
    assert.equal(await page.persistGeneratedImage('data:image/png;base64,'),null);
    assert.equal(reads,1);
    assert.equal(writes,0);
    browser.window.close();
  });

  test('Late memory extraction respects account, learning and chat changes', async () => {
    const browser = new jsdom.JSDOM('', {runScripts:'outside-only'});
    const page = browser.window;
    const src = read('src/js/14-shortcuts-memory.js');
    page.eval(src.slice(src.indexOf('async function learnFromExchange'),src.indexOf('async function learnFromPastChats')));
    let saved = 0;
    Object.assign(page,{puter:{},tempChat:false,memoryRevision:0,_learningExchange:false,devLog:()=>{},
      addAutoMemories:()=>{saved++;return 0;}});
    for (const change of ['account','preference','deleted','cleared','none']) {
      page.user = 'first';
      let enabled = true, chats = [{id:'c'}];
      page.store = () => ({chats});
      page.getSetting = () => enabled;
      page.extractFacts = async () => {
        if (change === 'account') page.user = 'second';
        if (change === 'preference') enabled = false;
        if (change === 'deleted') chats = [];
        if (change === 'cleared') page.memoryRevision++;
        return ['Example memory'];
      };
      await page.learnFromExchange('A long enough test prompt','reply','c');
      assert.equal(saved,change === 'none' ? 1 : 0);
    }
    browser.window.close();
  });

  test('CSV download quotes commas and escapes formula-like text', () => {
    const browser = new jsdom.JSDOM('<table><tr><td>=1+1</td><td>a,"b"</td><td>-3</td></tr></table>',{runScripts:'outside-only'});
    const src = read('src/js/12-images-docs-artifacts.js');
    browser.window.eval(src.slice(src.indexOf('function tableCsv'),src.indexOf('function applyCode')));
    assert.equal(browser.window.tableCsv(browser.window.document.querySelector('table')), '"\'=1+1","a,""b""","-3"');
    browser.window.close();
  });

  test('Library pins retain message index and branch destination', () => {
    const browser = new jsdom.JSDOM('',{runScripts:'outside-only'});
    const page = browser.window;
    const menus = read('src/js/08-search-menus.js');
    const lib = read('src/js/07-tone-branches-history.js');
    page.eval(menus.slice(menus.indexOf('function savedThreads'),menus.indexOf('function renderGlobalSearch')));
    page.eval(lib.slice(lib.indexOf('function collectLibraryPins'),lib.indexOf('function renderLibraryPins')));
    const pins = page.collectLibraryPins({chats:[{id:'a',msgs:[],branches:[{id:'fork',msgs:[{}, {pinned:true,text:'p'}]}]}]});
    assert.equal(pins.length,1);
    assert.equal(pins[0].idx,1);
    assert.equal(pins[0].branchId,'fork');
    browser.window.close();
  });

  test('phone shortcuts replace any slot, move without duplicates and reset', () => {
    const browser = new jsdom.JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'https://musa.test/' });
    const page = browser.window;
    page.$ = id => page.document.getElementById(id);
    let saved = ['invalid', null, 'morePageInstall'];
    page.getSetting = () => saved;
    page.setSetting = (_, value) => { saved = value; };
    page.esc = value => value;
    page.openModal = (_, html) => { page.$('modalBody').innerHTML = html; };
    page.closeModal = page.toast = () => {};
    const source = read('src/js/06-theme-model-selector.js');
    page.eval(source.slice(source.indexOf('const phoneSlots'), source.indexOf('function syncMorePageCards')));
    page.refreshPhoneShortcuts();
    assert.equal(page.document.querySelectorAll('#phoneNav button[hidden]').length, 0);
    // Restore a layout saved before More supported two-way swaps.
    saved = ['', 'morePageShortcuts', ''];
    page.refreshPhoneShortcuts();
    const displaced = page.document.querySelector('[data-swap="phoneProjects"]');
    assert.equal(displaced.textContent.trim(), 'Projects');
    assert.equal(displaced.previousElementSibling, page.$('morePageShortcuts'));
    assert.ok(page.$('morePageShortcuts').classList.contains('swapped-out'));
    assert.equal(page.$('phoneProjectsShortcut').getAttribute('aria-label'), 'Keyboard shortcuts');
    let opened = false;
    page.$('phoneProjects').onclick = () => { opened = true; };
    displaced.click();
    assert.ok(opened);
    page.choosePhoneSlot(displaced);
    page.document.querySelector('[data-position="1"]').click();
    assert.equal(page.$('phoneProjects').hidden, false);
    assert.equal(page.document.querySelector('[data-swap="phoneProjects"]'), null);
    assert.ok(!page.$('morePageShortcuts').classList.contains('swapped-out'));
    const card = page.$('morePageCalculator');
    let taps = 0;
    card.onclick = () => taps++;
    for (const position of [2, 1, 0]) {
      page.choosePhoneSlot(card);
      page.document.querySelectorAll('.shortcut-positions button')[position].click();
      assert.equal(saved[position], card.id);
      assert.equal(page.document.querySelectorAll('#phoneNav button:not([hidden])').length, 3);
      assert.equal(page.document.querySelectorAll('#phoneNav [aria-label="Calculator"]').length, 1);
    }
    page.$('phoneHomeShortcut').click();
    assert.equal(taps, 1);
    page.choosePhoneSlot(card);
    page.$('resetPhoneSlots').click();
    assert.equal(page.$('phoneHome').hidden, false);
    assert.equal(page.$('phoneHomeShortcut'), null);
    browser.window.close();
  });

  test('workspace Back restores the same conversation, draft and scroll position', () => {
    const browser = new jsdom.JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'https://musa.test/' });
    const page = browser.window;
    page.$ = id => page.document.getElementById(id);
    page.chatId = 'original-chat';
    page.activeBranch = 'original-branch';
    page._userScrolled = true;
    page.undoPendingSend = () => {};
    page.clearPendingReplyState = () => {};
    page.startNewChat = () => assert.fail('Back must keep the current chat');
    const source = read('src/js/07-tone-branches-history.js');
    page.eval(source.slice(source.indexOf('const SCREENS'), source.indexOf('   DISCOVER + LIBRARY')).split('/* ═')[0]);

    const chat = page.$('chat');
    page.document.body.classList.remove('on-welcome');
    page.$('chatWrap').classList.remove('gone');
    chat.scrollTop = 240;
    page.$('inp').value = 'unfinished draft';
    page.showScreen('libraryScreen');
    assert.equal(page.document.querySelector('#workspaceRail [data-target="navLibrary"]').getAttribute('aria-current'), 'page');
    chat.scrollTop = 0; // A hidden scroll container can temporarily lose its offset.
    page.showScreen('discoverScreen');
    page.syncMorePageCards = () => {};
    page.showScreen('moreScreen');
    assert.equal(page.$('phoneMore').getAttribute('aria-current'), 'page');
    assert.equal(page.$('sbToolsBtn').getAttribute('aria-current'), 'page');
    const menus = read('src/js/08-search-menus.js');
    page.eval(menus.slice(menus.indexOf("$('phoneHome').onclick"), menus.indexOf('function closeToolsMenu()')));
    page.$('phoneHome').click();
    assert.equal(page.$('phoneHome').getAttribute('aria-current'), 'page');
    assert.equal(page.$('phoneMore').hasAttribute('aria-current'), false);
    assert.equal(page.$('main').dataset.page, 'welcome');
    assert.equal(page.document.body.classList.contains('on-welcome'), false);
    assert.equal(page.chatId, 'original-chat');
    assert.equal(page.activeBranch, 'original-branch');
    assert.equal(chat.scrollTop, 240);
    assert.equal(page.$('inp').value, 'unfinished draft');
    assert.equal(page.document.activeElement, chat);
    browser.window.close();
  });

  test('live sync shows an earlier message edit and keeps the reading position', () => {
    const browser = new jsdom.JSDOM('<div id="chat"></div>', { runScripts: 'outside-only' });
    const page = browser.window;
    const thread = page.document.getElementById('chat');
    Object.defineProperties(thread, { scrollHeight: { value: 900 }, clientHeight: { value: 400 } });
    thread.scrollTop = 120;
    page.$ = id => page.document.getElementById(id);
    page.chatId = 'notes';
    page.activeBranch = null;
    page.tempChat = page.busy = page._userScrolled = false;
    page.chatMsgs = [{ text: 'Old message' }, { text: 'Latest message' }];
    const saved = [{ text: 'Edited remotely' }, { text: 'Latest message' }];
    page.store = () => ({ chats: [{ id: 'notes', msgs: saved }] });
    page.updatePinnedBar = () => {};
    let renders = 0;
    page.renderSavedMessages = messages => { thread.textContent = messages[0].text; renders++; };
    const source = read('src/js/08-search-menus.js');
    page.eval(source.slice(source.indexOf('function renderActiveChat'), source.indexOf('const ctx =')));
    page.renderActiveChat();
    assert.equal(thread.textContent, 'Edited remotely');
    assert.equal(thread.scrollTop, 120);
    page.renderActiveChat();
    assert.equal(renders, 1);
    browser.window.close();
  });

  test('hydrate an open empty chat without pre-filling its displayed message state', async () => {
    const browser = new jsdom.JSDOM('', { runScripts: 'outside-only', url: 'https://musa.test/' });
    const page = browser.window;
    page.user = 'account';
    page.chatId = 'notes';
    page.chatMsgs = [];
    page.busy = false;
    page.store = () => ({ chats: [{ id: 'notes', msgs: [] }] });
    page.cloudPull = async () => ({ id: 'notes', msgs: [{ role: 'ai', text: 'Downloaded reply' }] });
    page.chatCloudKey = id => id;
    page.sigOf = () => '';
    page._chatPushSigs = new Map();
    page.renderHistory = () => {};
    let rendered = false;
    page.renderActiveChat = () => {
      assert.equal(page.chatMsgs.length, 0);
      assert.equal(JSON.parse(page.localStorage.getItem('musa2_account')).chats[0].msgs[0].text, 'Downloaded reply');
      rendered = true;
    };
    const source = read('src/js/04-storage-sync-settings.js');
    page.eval(source.slice(source.indexOf('let _hydratingChats'), source.indexOf('let _syncChain')));
    await page.hydrateMissingChats(['notes']);
    assert.equal(rendered, true);
    browser.window.close();
  });

  test('desktop sidebar toggles persist and leave the mobile drawer interactive', () => {
    const sidebarDom = new jsdom.JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'https://musa.test/' });
    const page = sidebarDom.window;
    page.$ = id => page.document.getElementById(id);
    page.tempChat = false;
    const media = { matches: true, addEventListener: (_event, update) => { media.update = update; } };
    page.matchMedia = () => media;
    const source = read('src/js/05-auth-sidebar-mindmap.js');
    const controls = source.slice(source.indexOf('function setMenuIcon'), source.indexOf('/* Mobile drawer:'));
    page.eval(controls);
    const buttons = [...page.document.querySelectorAll('.desktop-sidebar-toggle')];
    page.document.querySelector('.desktop-sidebar-brand .desktop-sidebar-toggle').click();
    assert.ok(page.document.body.classList.contains('desktop-sidebar-collapsed'));
    assert.ok(page.$('sidebar').inert);
    assert.ok(buttons.every(button => button.getAttribute('aria-expanded') === 'false'));
    assert.equal(page.localStorage.getItem('musa_desktop_sidebar'), 'collapsed');
    media.matches = false;
    media.update();
    assert.equal(page.$('sidebar').inert, true);
    page.$('projectSidebarBtn').click();
    assert.equal(page.$('moreSidebarBtn').getAttribute('aria-expanded'), 'true');
    assert.equal(page.$('main').inert, true);
    page.$('sidebarScroll').click();
    assert.equal(page.$('main').inert, false);
    assert.equal(page.$('phoneNav').inert, false);
    page.$('moreSidebarBtn').click();
    assert.equal(page.document.activeElement, page.$('navHome'));
    assert.equal(page.$('sidebar').inert, false);
    assert.equal(page.$('menuBtn').getAttribute('aria-expanded'), 'true');
    page.closeToolsMenu = () => page.$('toolsSection').classList.remove('on');
    page.$('toolsSection').classList.add('on');
    page.$('sbToolsBtn').dispatchEvent(new page.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(page.$('toolsSection').classList.contains('on'), false);
    assert.equal(page.document.activeElement, page.$('sbToolsBtn'));
    assert.equal(page.$('sidebar').inert, false);
    page.$('sbOverlay').click();
    assert.equal(page.$('sidebar').inert, true);
    assert.equal(page.$('menuBtn').getAttribute('aria-expanded'), 'false');
    media.matches = true;
    media.update();
    const reopen = page.$('workspaceRail').firstElementChild;
    assert.ok(reopen.matches('.desktop-sidebar-toggle'));
    assert.equal(reopen.querySelector('svg').outerHTML, buttons[0].querySelector('svg').outerHTML);
    assert.equal(page.document.querySelector('#main .desktop-sidebar-toggle, #workspaceRail [data-target="sbSearchAll"]'), null);
    reopen.click();
    assert.equal(page.localStorage.getItem('musa_desktop_sidebar'), 'expanded');
    media.matches = false; media.update();
    assert.equal(page.$('sidebar').inert, true);
    assert.equal(page.$('workspaceRail').inert, true);
    media.matches = true; media.update();
    page.document.querySelector('.desktop-sidebar-brand .desktop-sidebar-toggle').click();
    assert.equal(page.$('workspaceRail').inert, false);
    media.matches = false; media.update();
    assert.equal(page.$('workspaceRail').inert, true);
    media.matches = true; media.update();
    assert.equal(page.$('workspaceRail').inert, false);
    assert.equal(page.localStorage.getItem('musa_desktop_sidebar'), 'collapsed');
    reopen.click();
    assert.equal(page.localStorage.getItem('musa_desktop_sidebar'), 'expanded');
    assert.equal(page.$('sidebar').inert, false);
    assert.ok(buttons.every(button => button.getAttribute('aria-expanded') === 'true'));
    page.close();
  });

  test('card repair retries without strict schema and validates the result', async () => {
    const source = read('src/js/10-render-message.js');
    win.eval(source.slice(source.indexOf('function parseRepairJson'), source.indexOf('function displayContinuedReply')));
    win.eval(source.slice(source.indexOf('function musaRenderBlocks'), source.indexOf('const temporaryRenderDrafts')));
    const fence = value => '```musa-render\n' + value + '\n```';
    const calls = [];
    const states = [];
    win.aiConfigured = () => true;
    win.selectedModel = 'test-model';
    win.aiChat = async (_request, options) => {
      calls.push(options);
      if (options.response_format) throw new Error('Unsupported response format');
      return { message: { content: [{ text: '```json\n{"card":{"version":1,"title":"Plan","type":"worksheet","items":[{"label":"Goal"}]}}\n```' }] } };
    };
    const repaired = await win.repairRenderReply('Intro\n' + fence('{invalid') + '\nAfter', undefined, (_label, state) => states.push(state));
    assert.equal(calls.length, 2);
    assert.equal(win.parseMusaRender(repaired).items[0].label, 'Goal');
    assert.deepEqual(states, ['retrying', 'done']);
    assert.match(repaired, /^Intro[\s\S]*After$/);
    const progress = win.parseMusaRender(fence('{"type":"progress","title":"Progress","items":[{"label":"Draft","value":"50%"}]}'));
    assert.equal(progress.items[0].value, 50);
    for (const type of ['plan', 'file-tree']) {
      assert.equal(win.parseMusaRender(fence(JSON.stringify({version:1,type,title:'Project',items:[{label:'src/',detail:'Application files'}]}))).type, type);
    }

    assert.equal(win.parseMusaRender(fence('{"type":"progress","title":"Progress","items":[{"label":"Draft","value":"150%"}]}')), null);
    const alternate = '  ```Musa-Render\r\n{"card":{"type":"Quiz","title":"Math","questions":[{"question":"2+2?","choices":["3","4"],"correctAnswer":"4","explanation":"Two plus two makes four."}]}}';
    assert.equal(win.parseMusaRender(alternate).items[0].answer, 1);
    assert.equal(win.parseMusaRender(alternate.replace('"correctAnswer":"4"', '"correctAnswer":"5"')), null);
  });

  test('the workspace starts on Home before boot and follows navigation', () => {
    const navigation = new jsdom.JSDOM(read('index.html'), { runScripts: 'outside-only' });
    const screen = navigation.window;
    screen.$ = id => screen.document.getElementById(id);
    assert.ok(screen.document.body.classList.contains('on-welcome'));
    assert.equal(screen.$('main').dataset.page, 'welcome');
    const source = read('src/js/07-tone-branches-history.js');
    screen.eval(source.slice(source.indexOf('const SCREENS'), source.indexOf('function showScreen')));
    for (const [page, link] of [['discoverScreen', 'navDiscover'], ['libraryScreen', 'navLibrary'], ['welcome', 'navHome']]) {
      screen.setWorkspacePage(page);
      assert.equal(screen.$('main').dataset.page, page);
      assert.equal(screen.document.querySelector('.sb-nav-on').id, link);
      assert.equal(screen.document.querySelector('[aria-current="page"]').id, link);
      assert.equal(screen.$('chatWrap').inert, page !== 'welcome');
      for (const id of ['discoverScreen', 'libraryScreen']) {
        assert.equal(screen.$(id).classList.contains('gone'), id !== page);
      }
    }
    navigation.window.close();
  });

  test('global search can open a branch result with HTML characters in its snippet', () => {
    const searchDom = new jsdom.JSDOM('<div id="gsResults"></div>', { runScripts: 'outside-only' });
    const page = searchDom.window;
    page.$ = id => page.document.getElementById(id);
    page.eval(read('src/js/00-pure.js'));
    const source = read('src/js/08-search-menus.js');
    page.eval(source.slice(source.indexOf('function highlightSnippet'), source.indexOf('function openGlobalSearch')));
    page.store = () => ({
      chats: [{
        id: 'main', title: 'Notes', msgs: [{ role: 'user', text: 'First prompt' }],
        branches: [{ id: 'fork', name: 'Branch 1', msgs: [{ role: 'ai', text: 'Compare <tags> here.' }] }],
      }],
    });
    let target;
    page.closeModal = () => {};
    page.openChatAtMessage = (...args) => { target = args; };
    page.renderGlobalSearch('<tags>');
    const result = page.document.querySelector('.gs-item');
    assert.match(result.textContent, /Notes · Branch 1/);
    assert.equal(result.querySelector('mark').textContent, '<tags>');
    result.click();
    assert.deepEqual(target, ['main', 0, 'fork']);
    page.close();
  });

  function fragment(html) {
    const box = win.document.createElement('div');
    box.innerHTML = html;
    return box;
  }

  function assertSafe(html, label) {
    const box = fragment(html);
    assert.equal(box.querySelector('script'), null, label + ': <script> survived');
    for (const el of box.querySelectorAll('*')) {
      for (const attr of el.attributes) {
        assert.ok(!/^on/i.test(attr.name), label + ': event handler ' + attr.name + ' survived');
        assert.ok(!/^\s*javascript:/i.test(attr.value), label + ': javascript: URI survived in ' + attr.name);
      }
    }
  }

  test('markdown still renders formatting, tables and fenced code', () => {
    const md = markdown('**bold** and `code`\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n```js\nconst x = "<script>";\n```');
    assert.match(md, /<strong>bold<\/strong>/);
    assert.match(md, /<code>code<\/code>/);
    assert.match(md, /<table>/);
    assert.match(md, /<pre><code class="language-js">/);
    assert.match(md, /&lt;script&gt;/);
    assert.doesNotMatch(md, /<script/i);
  });

  test('raw script tags and event handlers are removed', () => {
    const out = sanitize('<p>ok</p><script>window.pwned=1</script><img src="x" onerror="window.pwned=1">');
    assert.match(out, /<p>ok<\/p>/);
    assertSafe(out, 'basic XSS');
  });

  test('javascript: URLs are removed from links and markdown', () => {
    assertSafe(sanitize('<a href="javascript:alert(1)">x</a>'), 'anchor');
    assertSafe(markdown('[click](javascript:alert(1))'), 'markdown link');
  });

  test('SVG xlink javascript: payloads are removed', () => {
    assertSafe(sanitize('<svg><a xlink:href="javascript:alert(1)">x</a></svg>'), 'svg xlink');
  });

  test('iframe/object/embed/style and srcdoc are removed', () => {
    const out = sanitize('<iframe srcdoc="<script>alert(1)</script>"></iframe><object data="x"></object><embed src="x"><style>body{display:none}</style><p>ok</p>');
    assert.match(out, /<p>ok<\/p>/);
    const box = fragment(out);
    assert.equal(box.querySelector('iframe, object, embed, style'), null);
    assertSafe(out, 'embedded content');
  });

  test('mutation-XSS style payloads do not survive', () => {
    const payload = '<math><mtext><table><mglyph><style><!--</style><img src=x onerror=alert(1)>';
    assertSafe(sanitize(payload), 'mXSS');
  });

  test('external links get rel=noopener noreferrer', () => {
    const box = fragment(sanitize('<a href="https://example.com">x</a>'));
    const rel = box.querySelector('a').getAttribute('rel') || '';
    assert.match(rel, /noopener/);
    assert.match(rel, /noreferrer/);
  });

  test('data: images and data-* attributes are preserved', () => {
    const out = sanitize('<img src="data:image/png;base64,iVBORw0KGgo=" alt="x"><div data-chat-id="42">y</div>');
    const box = fragment(out);
    assert.equal(box.querySelector('img').getAttribute('src'), 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(box.querySelector('div').getAttribute('data-chat-id'), '42');
  });

  test('backup parser accepts full and legacy shapes and drops junk', () => {
    const full = win.parseBackup(JSON.stringify({
      app: 'musa-ai',
      schema: 1,
      data: {
        chats: [
          { id: 'a', title: 'Keep', msgs: [{ role: 'user', text: 'hi' }] },
          { id: 'b', msgs: [{ role: 'assistant', text: 'yo' }, { oops: true }] },
          { id: 'c', title: 'Empty', msgs: [{ role: 'user' }] },
          null,
        ],
        folders: [{ id: 'f1', name: 'Work' }, { id: 2, name: 'bad' }],
      },
    }));
    assert.deepEqual(Array.from(full.chats, c => c.id), ['a', 'b']);
    assert.equal(full.chats[1].title, 'Untitled chat');
    assert.equal(full.chats[0].msgs.length, 1);
    assert.equal(full.chats[1].msgs.length, 1);
    assert.equal(full.folders.length, 1);
    assert.equal(full.folders[0].id, 'f1');
    assert.equal(full.folders[0].name, 'Work');

    const legacy = win.parseBackup(JSON.stringify({ chats: [{ id: 'z', msgs: [{ text: 'x' }] }] }));
    assert.equal(legacy.chats.length, 1);
    assert.equal(legacy.chats[0].title, 'Untitled chat');
  });

  test('backup parser refuses files that are not Musa backups', () => {
    assert.throws(() => win.parseBackup('not json'), /not valid JSON/);
    assert.throws(() => win.parseBackup('{"foo":1}'), /not a Musa AI backup/);
    assert.throws(() => win.parseBackup('{"chats":[]}'), /no usable chats/);
  });

  test('backup payload round-trips through the parser', () => {
    win.user = 'tester';
    win.localStorage.setItem('musa2_tester', JSON.stringify({
      chats: [{ id: 'a', title: 'T', msgs: [{ role: 'user', text: 'hi' }] }],
      folders: [{ id: 'f', name: 'F' }],
    }));
    const parsed = win.parseBackup(JSON.stringify(win.backupPayload()));
    assert.equal(parsed.chats.length, 1);
    assert.equal(parsed.chats[0].title, 'T');
    assert.equal(parsed.folders.length, 1);
    assert.equal(parsed.folders[0].id, 'f');
    assert.equal(parsed.folders[0].name, 'F');
  });

  test('fallback walker is safe when DOMPurify is unavailable', () => {
    const saved = win.DOMPurify;
    win.DOMPurify = undefined;
    let out;
    try {
      out = sanitize('<p>ok</p><script>alert(1)</script><style>x</style><iframe src="https://x"></iframe>'
        + '<img src=x onerror=alert(1)><a href="javascript:alert(1)">j</a>'
        + '<svg><a xlink:href="javascript:alert(1)">s</a></svg>');
    } finally {
      win.DOMPurify = saved;
    }
    assert.match(out, /<p>ok<\/p>/);
    assert.doesNotMatch(out, /<script|<style|<iframe/i);
    assertSafe(out, 'fallback');
    assert.match(fragment(out).querySelector('a').getAttribute('rel') || '', /noopener/);
  });

  test('KaTeX is loaded on demand and only once', async () => {
    const loads = [];
    win.renderMathInElement = undefined;
    win.loadScriptOnce = async src => {
      loads.push(src);
      if (src.includes('auto-render')) win.renderMathInElement = () => {};
    };

    await win.ensureKaTeX();
    await win.ensureKaTeX();

    assert.deepEqual(loads, [
      './vendor/katex/katex.min.js',
      './vendor/katex/auto-render.min.js',
    ]);
    assert.ok(win.document.querySelector('link[data-musa-katex]'));
  });

  test('document spinner survives every streaming chunk', () => {
    const src = read('src/js/06-theme-model-selector.js');
    const m = /function setStreamingProse\(prose, text[^)]*\) \{[\s\S]*?\n\}/.exec(src);
    assert.ok(m, 'streaming prose helper missing');
    win.eval(/function visibleRenderProse\(text\) \{[\s\S]*?\n\}/.exec(read('src/js/10-render-message.js'))[0]);
    const spacer = /(?:var|const) DOC_PREPARING_HTML =[\s\S]*?;\n/.exec(src);
    assert.ok(spacer, 'document placeholder markup missing');
    win.eval(spacer[0].replace(/^(?:var|const) DOC_PREPARING_HTML/, 'window.DOC_PREPARING_HTML'));
    win.eval(m[0]);

    const prose = win.document.createElement('div');
    win.setStreamingProse(prose, '[DOCUMENT]\ntype: pdf\n[CONTENT]\nHello');
    const spinner = prose.querySelector('.doc-prep-spin');
    assert.ok(spinner, 'preparing spinner was not shown');
    assert.equal(spinner.tagName.toLowerCase(), 'svg', 'spinner must be an SVG ring');
    assert.ok(spinner.querySelector('.doc-prep-arc'), 'SVG spinner is missing its arc');
    for (let i = 0; i < 12; i++) {
      win.setStreamingProse(prose, '[DOCUMENT]\ntype: pdf\n[CONTENT]\nHello ' + i);
    }
    assert.equal(prose.querySelectorAll('.doc-prep-spin').length, 1);
    assert.equal(prose.querySelector('.doc-prep-spin'), spinner, 'spinner node was recreated (animation restarts)');
    assert.match(prose.textContent, /Preparing document/);

    win.setStreamingProse(prose, 'plain **text**');
    assert.match(prose.innerHTML, /<strong>text<\/strong>/);
    win.setStreamingProse(prose, 'First paragraph\n\n```js\nconst a = 1;');
    const first = prose.querySelector('p');
    const code = prose.querySelector('code');
    win.setStreamingProse(prose, 'First paragraph\n\n```js\nconst a = 1;\nconst b = 2;');
    assert.equal(prose.querySelector('p'), first);
    assert.equal(prose.querySelector('code'), code);
    assert.match(code.textContent, /const b = 2/);
    const card = 'Intro\n```musa-render\n{"title":"Hidden payload"}\n```\nAfter';
    let cardSkeleton;
    for (let end = 1; end <= card.length; end++) {
      win.setStreamingProse(prose, card.slice(0,end));
      assert.doesNotMatch(prose.textContent, /[{}`]|Hidden payload|musa-render/);
      if (card.slice(0,end).includes('```musa-render\n')) {
        const skeleton = prose.querySelector('.render-skeleton');
        assert.ok(skeleton);
        if (cardSkeleton) assert.equal(skeleton, cardSkeleton);
        cardSkeleton = skeleton;
      }
    }
    assert.match(prose.textContent, /After/);
    win.setStreamingProse(prose, 'Done');
    assert.equal(prose.querySelector('.render-skeleton'), null);
  });

  test('Home reuses the in-chat composer and omits Resume chat', () => {
    const index = new jsdom.JSDOM(read('index.html')).window.document;
    const homeScreen = index.getElementById('welcome');
    assert.ok(homeScreen, 'Home screen must exist');
    assert.equal(homeScreen.querySelector('.welcome-composer'), null, 'Home must not render a duplicate composer');
    assert.equal(homeScreen.querySelector('.welcome-recent'), null, 'Home must not render Resume chat');
    assert.equal(index.querySelectorAll('.input-zone').length, 1, 'the shared composer must remain unique');
    assert.ok(index.querySelector('.input-zone #inputBox #inp'), 'Home and chat must share the existing input');

    const composerCss = read('src/css/19-product.css');
    assert.match(composerCss, /#main\[data-page="welcome"\] > \.input-zone > #inputBox\s*\{/, 'the minimized composer style must apply on Home');
    assert.match(read('src/css/12-onboarding.css'), /#welcome\.gone\s*\{\s*display:\s*none !important;/, 'Home must not render above an open chat');
    const showChat = /function showChat\(\) \{[\s\S]*?\n\}/.exec(read('src/ts/07-tone-branches-history.ts'));
    assert.ok(showChat, 'chat visibility transition must exist');
    assert.match(showChat[0], /welcome\.classList\.add\('gone'\); welcome\.inert = true;/, 'Home must be hidden and inert while a chat is open');

    const sendSource = read('src/js/13-prompts-followups-send.js');
    const sendState = /function updateSendBtn\(\) \{[\s\S]*?\n\}/.exec(sendSource);
    assert.ok(sendState, 'shared send state helper missing');

    const homeDom = new jsdom.JSDOM(
      '<!doctype html><body class="on-welcome"><textarea id="inp"></textarea>'
      + '<button id="sendBtn" disabled></button></body>',
      { runScripts: 'outside-only', url: 'https://musa.test/' }
    );
    const doc = homeDom.window.document;
    const scope = {
      document: doc,
      $: id => doc.getElementById(id),
      attachments: [],
      busy: false,
    };
    const update = new Function(...Object.keys(scope), sendState[0] + '\nreturn updateSendBtn;')(...Object.values(scope));
    const input = doc.getElementById('inp');
    const btn = doc.getElementById('sendBtn');
    assert.equal(btn.disabled, true, 'button must start disabled');
    input.value = 'hello';
    update();
    assert.equal(btn.disabled, false, 'typing must enable the home send button');
    input.value = '';
    scope.attachments.push({ name: 'notes.txt' });
    update();
    assert.equal(btn.disabled, false, 'an attachment also enables sending');
  });
}

if (jsdom) test('Search scopes recent chats, titles, filters and paged messages to the selected project', () => {
  const dom = new jsdom.JSDOM('<input id="gsRole"><input id="gsAfter"><div id="gsCount"></div><div id="gsResults"></div>', { runScripts:'outside-only' });
  const page = dom.window;
  page.$ = id => page.document.getElementById(id);
  page.eval(read('src/js/00-pure.js'));
  const source = read('src/js/08-search-menus.js');
  page.eval(source.slice(source.indexOf('function highlightSnippet'),source.indexOf('function openGlobalSearch')));
  const chats = [
    {id:'1',projectId:'a',title:'Project <plan>',msgs:Array.from({length:103},()=>({role:'ai',text:'Next\n step'}))},
    {id:'2',projectId:'b',title:'Other plan',msgs:[]},
  ];
  const results = page.$('gsResults');
  page.renderGlobalSearch('', 'a', chats);
  assert.equal(results.querySelectorAll('.gs-item').length,1);
  page.renderGlobalSearch('PLAN','a',chats);
  assert.equal(results.querySelector('mark').textContent,'plan');
  assert.equal(results.querySelector('plan'),null);
  page.renderGlobalSearch('next step','a',chats);
  assert.equal(results.querySelectorAll('.gs-item').length,25);
  while (results.querySelector('.gs-more')) results.querySelector('.gs-more').click();
  assert.equal(results.querySelectorAll('.gs-item').length,103);
  page.$('gsRole').value='user';
  page.renderGlobalSearch('next step','a',chats);
  assert.ok(results.querySelector('.gs-empty'));
  page.close();
});

if (jsdom) test('Find & select preserves thread order, draft text and branch boundaries', async () => {
  const dom = new jsdom.JSDOM(read('index.html'), { runScripts: 'outside-only' });
  const page = dom.window;
  const find = selector => page.document.querySelector(selector);
  const click = selector => find(selector).click();
  let clipboard, file, notice;
  Object.assign(page, {
    $: id => page.document.getElementById(id), user: 'tester', chatId: 'chat', activeBranch: 'fork', tempChat: false,
    undoPendingSend() {}, openModal: (_, html) => { page.$('modalBody').innerHTML = html; },
    closeModal: () => { page.$('modalBody').innerHTML = ''; },
    toast: (_, kind) => { notice = kind; }, saveDocFile: blob => { file = blob; }, Blob
  });
  page.navigator.clipboard = { writeText: async text => { clipboard = text; } };
  page.eval(read('src/js/00-pure.js'));
  const search = read('src/js/08-search-menus.js');
  page.eval(search.slice(search.indexOf('function highlightSnippet'), search.indexOf('function savedThreads')));
  const render = read('src/js/10-render-message.js');
  page.eval(render.slice(render.indexOf('let pendingReply'), render.indexOf('function wireMessageSwipe')) +
    read('src/js/24-chat-index.js'));
  const feed = page.$('chat');
  const add = (role, text, cls = '') => {
    const row = page.document.createElement('div');
    row.className = 'msg ' + cls;
    row.dataset.role = role;
    row.indexText = text;
    feed.append(row);
    return row;
  };
  const first = add('user', '<b>question</b>', 'shared-root');
  add('ai', 'do not include');
  const last = add('ai', 'line one\nline two', 'pinned');
  page.$('inp').value = 'My draft';
  page.openChatIndex();
  assert.equal(find('.ci-row b'), null);
  click('[data-filter="Pinned"]');
  click('.ci-row input');
  click('[data-filter="Questions"]');
  const query = page.$('ciQuery');
  query.value = 'QUESTION';
  query.oninput();
  assert.equal(find('.ci-row mark').textContent, 'question');
  click('.ci-row input');
  query.value = '';
  query.oninput();
  click('[data-filter="Selected"]');
  assert.equal(page.document.querySelectorAll('.ci-row').length, 2);
  click('#ciCopy');
  assert.equal(clipboard, 'You:\n<b>question</b>\n\nMusa AI:\nline one\nline two');
  click('#ciExport');
  assert.equal(await file.text(), '## You\n\n<b>question</b>\n\n## Musa AI\n\nline one\nline two\n');
  click('#ciAsk');
  assert.equal(page.$('inp').value, 'My draft');
  assert.equal(page.document.activeElement, page.$('inp'));
  assert.equal(page.takeReply(), '> You:\n> <b>question</b>\n> \n> Musa AI:\n> line one\n> line two\n\n');
  page.appendQuote('private', [first, last]);
  last.remove();
  assert.equal(page.takeReply(), '');
  page.openChatIndex();
  click('.ci-row input');
  page.activeBranch = 'another';
  click('#ciAsk');
  assert.equal(page.takeReply(), '');
  assert.equal(notice, 'err');
  page.navigator.clipboard = undefined;
  notice = '';
  await page.copyChatText('copy');
  assert.equal(notice, 'err');
  dom.window.close();
});

if (jsdom) test('Thread matches preserve rich text and pins distinguish equal timestamps', () => {
  const dom = new jsdom.JSDOM('<div id="chat"><div class="msg shared-root" data-ts="same"></div><div class="msg" data-message-index="0" data-ts="same"></div><div class="msg" data-message-index="1" data-ts="same"></div></div>', { runScripts: 'outside-only' });
  const page = dom.window;
  Object.assign(page, { chatMsgs: [{ts:'same'}, {ts:'same'}], saveChat: async () => {}, updatePinnedBar() {}, toast() {} });
  const render = read('src/js/10-render-message.js');
  page.eval(render.slice(render.indexOf('function togglePin'), render.indexOf('function snippetOf')));
  page.togglePin(1);
  assert.equal(page.document.querySelectorAll('.msg.pinned').length, 1);
  assert.equal(page.document.querySelector('.msg.pinned').dataset.messageIndex, '1');
  page.eval(read('src/js/24-chat-index.js'));
  const prose = page.document.createElement('div');
  prose.innerHTML = '<button>Find a.b</button>Find <strong>a.b</strong>';
  const match = page.findThreadRange(prose, 'find a.b');
  assert.equal(match.toString(), 'Find a.b');
  assert.equal(match.endContainer.parentElement.tagName, 'STRONG');
  assert.equal(page.findThreadRange(prose, '.*'), null);
  dom.window.close();
});

if (jsdom) {
  function syncFixture() {
    const { window: page } = new jsdom.JSDOM('', { runScripts: 'outside-only', url: 'https://musa.test/' });
    const writes = [];
    Object.assign(page, {
      user: 'alice', signingOut: false, devLog() {}, purgeAutoMemoryForChats() {},
      draftAttachments: new Map(), toast() {},
      puter: { kv: { get: async () => null, set: async (key, value) => { writes.push({ key, value }); } } },
    });
    page.eval(read('src/js/00-pure.js'));
    page.eval(read('src/js/04-storage-sync-settings.js'));
    const history = read('src/js/07-tone-branches-history.js');
    page.eval(history.slice(history.indexOf('function removeChatDrafts'), history.indexOf('function saveDraftText')));
    const chat = { id: 'one', updatedAt: 1, msgs: [{ text: 'local' }] };
    page.localStorage.setItem('musa2_alice', JSON.stringify({ chats: [chat] }));
    return { page, writes, chat };
  }

  test('Unavailable or malformed cloud data never triggers first-login uploads', async () => {
    const { page, writes } = syncFixture();
    try {
      for (const readIndex of [async () => { throw new Error('offline'); }, async () => ({ unexpected: true })]) {
        page.puter.kv.get = readIndex;
        await page.cloudSyncUser();
        page.save(page.store());
        await Promise.resolve();
        assert.equal(writes.length, 0);
      }
      page.puter.kv.get = async () => null;
      await page.cloudSyncUser();
      assert.deepEqual(writes.map(item => item.key), ['musa_chat_alice_one', 'musa2_alice']);
    } finally { page.close(); }
  });

  test('A delayed cloud body cannot overwrite a local edit or follow a user across accounts', async () => {
    for (const action of ['edit', 'switch', 'missing']) {
      const { page, writes, chat } = syncFixture();
      try {
        page.puter.kv.get = async key => {
          if (key === 'musa2_alice') return { v: 2, chats: [{ id: 'one', updatedAt: 2, msgCount: 1 }] };
          if (action === 'switch') page.user = 'bob';
          if (action === 'edit') page.localStorage.setItem('musa2_alice', JSON.stringify({ chats: [{ ...chat, updatedAt: 3 }] }));
          if (action === 'missing') return null;
          return { ...chat, updatedAt: 2, msgs: [{ text: 'remote' }] };
        };
        await page.cloudSyncUser();
        const stored = JSON.parse(page.localStorage.getItem('musa2_alice')).chats[0];
        assert.equal(stored.updatedAt, action === 'edit' ? 3 : 1);
        assert.equal(stored.msgs[0].text, 'local');
        assert.equal(page.localStorage.getItem('musa2_bob'), null);
        assert.equal(writes.length, 0);
      } finally { page.close(); }
    }
  });

  test('A failed body write leaves the index unchanged and retries on the next sync', async () => {
    const { page, writes } = syncFixture();
    try {
      page.puter.kv.set = async key => {
        writes.push(key);
        if (writes.length === 1) throw new Error('unavailable');
      };
      await page.cloudSyncUser();
      assert.deepEqual(writes, ['musa_chat_alice_one']);
      await page.cloudSyncUser();
      assert.deepEqual(writes, ['musa_chat_alice_one','musa_chat_alice_one','musa2_alice']);
      const placeholder = { id: 'two', msgs: [], msgCount: 8, hasBranches: true };
      await page.queueChatPush(placeholder, true);
      assert.equal(writes.length, 3);
      assert.equal(page.metaOf(placeholder).msgCount, 8);
      assert.equal(page.metaOf(placeholder).hasBranches, true);
    } finally { page.close(); }
  });

  test('Deleting a chat cleans up parked attachments and branch drafts only for its owner', () => {
    const { page } = syncFixture();
    try {
      const keys = [['alice','one'],['alice','one','fork'],['bob','one'],['alice',null,'one'],['alice','two']]
        .map(parts => 'musa_draft_' + JSON.stringify(parts));
      for (const key of keys) {
        page.localStorage.setItem(key, 'private draft');
        page.draftAttachments.set(key, [{}]);
      }
      page.removeChatDrafts(['one'], 'fork');
      assert.equal(page.localStorage.getItem(keys[1]), null);
      assert.equal(page.localStorage.getItem(keys[0]), 'private draft');
      page.removeChatDrafts(['one']);
      assert.deepEqual([...page.draftAttachments.keys()], keys.slice(2));
      assert.deepEqual(keys.map(key => !!page.localStorage.getItem(key)), [false,false,true,true,true]);
    } finally { page.close(); }
  });
}

if (jsdom) test('A rapid second Send click cannot stop the new response', () => {
  const { window: page } = new jsdom.JSDOM('<button id="sendBtn"></button>', { runScripts: 'outside-only' });
  let stops = 0;
  Object.assign(page, {
    $: id => page.document.getElementById(id), busy: false, abortRequested: false,
    doSend() { page.busy = true; }, _stopSignal() { stops++; },
  });
  const code = read('src/js/13-prompts-followups-send.js');
  page.eval(code.slice(code.indexOf('function handleSendTrigger'), code.indexOf('/* Draft guard')));
  const click = detail => page.$('sendBtn').dispatchEvent(new page.MouseEvent('click', { detail }));
  click(1);
  click(2);
  assert.equal(stops, 0);
  click(1);
  assert.equal(stops, 1);
  page.close();
});

if (jsdom) test('Queued dialog focus does not jump back after close or steal focus from a field', () => {
  const { window: page } = new jsdom.JSDOM('<button id="trigger"></button><section><button></button><input></section>',
    {runScripts:'outside-only'});
  let nextFrame;
  page.requestAnimationFrame = callback => { nextFrame = callback; };
  const source = read('src/js/02-utils-devlog.js');
  page.eval(source.slice(source.indexOf('const _dialogStack'), source.indexOf('/* Motion helper')));
  const trigger = page.document.getElementById('trigger');
  const overlay = page.document.querySelector('section');
  const input = overlay.querySelector('input');
  trigger.focus();
  page.dialogOpen(overlay);
  page.dialogClose(overlay);
  nextFrame();
  assert.equal(page.document.activeElement, trigger);
  page.dialogOpen(overlay);
  input.focus();
  nextFrame();
  assert.equal(page.document.activeElement, input);
  page.close();
});
