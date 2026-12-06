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
        '\nChoose a topic yourself. Give an explanation and a concrete example.';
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
