// Short handoffs refer back to the user's task, even after the assistant asks
// several questions. Keep the original wording and make that reference explicit.
function delegatesChoice(text) {
  return text.length < 180 && /\b(?:surprise me|you (?:choose|decide|pick)|up to you|use your (?:judgment|judgement)|go ahead|just do it)\b/i.test(text);
}

export async function offlineMessages(history, tokenize) {
  const turns = history.filter(m => ['user', 'assistant'].includes(m.role) && m.content?.trim());
  const latest = turns.at(-1);
  if (latest?.role !== 'user') throw Error('Enter a message to continue the conversation.');

  let historyEnd = turns.length - 2;
  let content = latest.content;
  if (delegatesChoice(content)) {
    const task = turns.slice(0, -1).reverse().find(m => m.role === 'user' && !delegatesChoice(m.content));
    if (task) {
      const direction = latest.content.replace(/^(?:i['’]?m|i am) testing you(?: on (?:the|that|this) [^,.!?]*?(?=\s+surprise me))?[,.:! ]*/i, '')
        .replace(/^(?:so\s+)?surprise me[.!, ]*$/i, '').trim();
      content = task.content + (direction ? '\n' + direction : '') +
        '\nKeep the subject of the request. Choose the remaining details and give a concrete example.';
      const taskIndex = turns.indexOf(task);
      // Preserve earlier suggestions the user might be accepting. Skip only
      // a chain of clarifying questions or short acknowledgments.
      const stalled = turns.slice(taskIndex + 1, -1).every(m =>
        m.role === 'user' || (m.content.includes('?') && !/\n\s*[-*\d]/.test(m.content)) ||
        (m.content.length < 100 && /\b(?:ready|let.s start|sure|okay)\b/i.test(m.content)));
      if (stalled) historyEnd = taskIndex - 1;
    }
  }
  const messages = [{ role: 'user', content }];
  // Leave room for the Gemma template and up to 384 generated tokens in 2048.
  const cost = async text => (await tokenize(text)).length + 12;
  let remaining = 1620 - await cost(content);
  if (remaining < 0 && content !== latest.content) {
    messages[0].content = latest.content;
    remaining = 1620 - await cost(latest.content);
  }
  if (remaining < 0) throw Error('Please shorten this message so it fits the offline model context.');
  // Keep complete exchanges. A long older reply must not block the latest turn.
  for (let i = historyEnd; i > 0; i -= 2) {
    const [user, assistant] = [turns[i - 1], turns[i]];
    if (user.role !== 'user' || assistant.role !== 'assistant') break;
    remaining -= await cost(user.content) + await cost(assistant.content);
    if (remaining < 0) break;
    messages.unshift(user, assistant);
  }
  return messages;
}

// Resolve the referenced material before dropping older turns for inference.
export function diagramRequest(history) {
  const turns = history.filter(m => m?.content && ['user', 'assistant'].includes(m.role));
  const latest = turns.at(-1);
  if (latest?.role !== 'user') return null;
  const asks = text => (/\b(?:draw|make|create|generate|build|show|provide|give|sketch|turn|convert|map)\b/i.test(text) ||
      /^(?:please\s+)?(?:a\s+)?(?:diagram|flow\s?chart|concept map|mind\s?map)\b/i.test(text)) &&
    /\b(?:diagrams?|flow\s?charts?|concept maps?|mind\s?maps?)\b/i.test(text);
  let index = turns.length - 1;
  if (!asks(latest.content) && delegatesChoice(latest.content)) {
    index = turns.findLastIndex(m => m.role === 'user' && !delegatesChoice(m.content));
  }
  const request = turns[index]?.content;
  if (!request || !asks(request) || /\b(?:don't|do not|without)\s+(?:(?:draw|make|create)\s+)?(?:a |the )?diagram/i.test(request)) return null;
  const prior = turns.slice(0, index);
  const refersBack = /\b(?:it|this|that|above|previous|note|those|them)\b/i.test(request) ||
    !/\b(?:of|about|for|showing|on)\s+\S/i.test(request);
  const source = refersBack ? (prior.findLast(m => m.role === 'assistant')?.content ||
    prior.findLast(m => m.role === 'user')?.content || '').slice(0, 3200) : '';
  return { request, source, direction: index === turns.length - 1 || /^(?:surprise me|go ahead|you choose|up to you)[.! ]*$/i.test(latest.content.trim()) ? '' : latest.content };
}

export function renderOfflineGraph(draft) {
  const clean = (v, max) => typeof v === 'string' ? v.replace(/[`<>]/g, '').trim().slice(0, max) : '';
  const title = clean(draft?.title, 100);
  if (!title || !Array.isArray(draft.links)) throw Error('The offline model could not finish drawing the diagram. Try again.');
  const nodes = [], edges = [], ids = new Map();
  function id(label) {
    const key = label.toLowerCase();
    if (!ids.has(key)) {
      ids.set(key, 'n' + nodes.length);
      nodes.push({ id: ids.get(key), label });
    }
    return ids.get(key);
  }
  for (const link of draft.links.slice(0, 8)) {
    const from = clean(link?.from, 100), to = clean(link?.to, 100);
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) continue;
    edges.push({ source: id(from), target: id(to), label: clean(link.relationship, 80) });
  }
  if (!edges.length) throw Error('The offline model returned no diagram connections. Try again.');
  return '```musa-render\n' + JSON.stringify({ version: 1, type: 'diagram', title, direction: 'TB', nodes, edges }) + '\n```';
}
