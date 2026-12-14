// The simulated provider is reachable locally even in airplane mode.
Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });

const user = 'keyboard-lab';
const storeKey = 'musa2_' + user;
const ts = new Date().toISOString();
const topics = [
  'Sketch a lightweight travel plan.',
  'Estimate how long each stop will take.',
  'Keep a few options open for bad weather.',
  'Make room for a lunch break and a walk.',
  'Turn the remaining ideas into a checklist.',
];
if (!localStorage.getItem(storeKey)) {
  localStorage.setItem(storeKey, JSON.stringify({
    chats: [
      { id: 'keyboard-long', title: 'Long sample conversation', mode: 'norm', ts, updatedAt: Date.now(),
        msgs: Array.from({ length: 42 }, (_, i) => ({
          role: i % 2 ? 'ai' : 'user', ts,
          text: i % 2
            ? 'Sample reply ' + Math.ceil(i / 2) + '. Start with one clear next step. Scroll through this thread to test whether the same message stays in view during a keyboard gesture.'
            : 'Message ' + (i / 2 + 1) + '. ' + topics[(i / 2) % topics.length],
        })) },
      { id: 'keyboard-short', title: 'Short sample conversation', mode: 'norm', ts, updatedAt: Date.now() - 1000,
        msgs: [{ role: 'user', text: 'What can I test here?', ts }, {
          role: 'ai', text: 'Type a draft, attach a sample file, or send a message to start a simulated reply.', ts,
        }] },
    ],
  }));
}
localStorage.setItem('musa_onboarded_v1_' + user, '1');

const reply = [
  'This is a simulated reply from the Android keyboard lab. ',
  'Try opening the keyboard as the response comes in. ',
  'In the long conversation, scroll back to an earlier message. ',
  'The composer should stay aligned with the keyboard, and this response should keep growing without pulling you back to the bottom. ',
  'You can also attach a local file and leave a draft unfinished. ',
  'Then try the gesture again to check that your work stays in the composer.',
];
async function* stream(signal?: AbortSignal) {
  for (const chunk of reply) {
    await new Promise(resolve => setTimeout(resolve, 420));
    signal?.throwIfAborted();
    yield { text: chunk };
  }
}

Object.assign(window, { puter: {
  auth: {
    isSignedIn: async () => true,
    getUser: async () => ({ username: user }),
    signIn: async () => ({ username: user }),
    signOut: async () => {},
  },
  kv: { get: async () => null, set: async () => true, del: async () => true },
  ai: {
    listModels: async () => [],
    chat: async (_messages: unknown, options: { stream?: boolean; signal?: AbortSignal } = {}) =>
      options.stream ? stream(options.signal) : { message: { content: 'Keyboard lab sample' } },
  },
} });

export {};
