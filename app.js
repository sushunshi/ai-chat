// ============================================================
// 予予不吃鱼 / 在线AI - GPT-5.4 对话前端
// API Key 在后端保护，前端仅调用后端代理
// 前端可部署在 GitHub Pages，指向后端服务器
// ============================================================

const DOM = {
  promptInput: document.getElementById('promptInput'),
  sendBtn: document.getElementById('sendBtn'),
  messages: document.getElementById('messages'),
  chatEmpty: document.getElementById('chatEmpty'),
  chatArea: document.getElementById('chatArea'),
  thinkingIndicator: document.getElementById('thinkingIndicator'),
  statusDot: document.getElementById('statusDot'),
  statusText: document.getElementById('statusText'),
  modelBadge: document.getElementById('modelBadge'),
  backendUrlInput: document.getElementById('backendUrlInput'),
  temperature: document.getElementById('temperature'),
  tempValue: document.getElementById('tempValue'),
  maxTokens: document.getElementById('maxTokens'),
  streamToggle: document.getElementById('streamToggle'),
  toastContainer: document.getElementById('toastContainer')
};

const state = {
  messages: [],
  isThinking: false,
  abortController: null
};

// 获取后端地址（默认同域）
function getBackendUrl() {
  const saved = localStorage.getItem('backend_url');
  return saved ? saved.replace(/\/+$/, '') : '';
}

// 恢复后端地址
const savedUrl = localStorage.getItem('backend_url');
if (savedUrl && DOM.backendUrlInput) {
  DOM.backendUrlInput.value = savedUrl;
}
if (DOM.backendUrlInput) {
  DOM.backendUrlInput.addEventListener('input', () => {
    localStorage.setItem('backend_url', DOM.backendUrlInput.value.trim());
  });
}

// 自动调整输入框
DOM.promptInput.addEventListener('input', () => {
  DOM.promptInput.style.height = 'auto';
  DOM.promptInput.style.height = Math.min(DOM.promptInput.scrollHeight, 120) + 'px';
  DOM.sendBtn.disabled = !DOM.promptInput.value.trim();
});

// 发送
async function sendMessage() {
  const text = DOM.promptInput.value.trim();
  if (!text || state.isThinking) return;

  addMessage('user', text);
  DOM.promptInput.value = '';
  DOM.promptInput.style.height = 'auto';
  DOM.sendBtn.disabled = true;
  DOM.chatEmpty.hidden = true;

  state.isThinking = true;
  DOM.thinkingIndicator.hidden = false;
  scrollToBottom();

  try {
    state.abortController = new AbortController();
    await sendToBackend(text);
  } catch (err) {
    if (err.name !== 'AbortError') {
      showToast(err.message, 'error');
    }
  } finally {
    state.isThinking = false;
    DOM.thinkingIndicator.hidden = true;
    state.abortController = null;
    DOM.sendBtn.disabled = false;
  }
}

// 统一走后端代理
async function sendToBackend(text) {
  const base = getBackendUrl();
  const userMsg = { role: 'user', content: text };
  const allMessages = [...state.messages, userMsg];
  const useStream = DOM.streamToggle.checked;
  const temp = parseFloat(DOM.temperature.value);
  const maxTokens = parseInt(DOM.maxTokens.value);

  const url = base ? `${base}/api/chat` : '/api/chat';

  if (!useStream) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: allMessages, temperature: temp, max_tokens: maxTokens, top_p: 1, stream: false }),
      signal: state.abortController.signal
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error);
    state.messages = allMessages;
    state.messages.push({ role: 'assistant', content: result.message });
    addMessage('assistant', result.message, result.usage);
  } else {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: allMessages, temperature: temp, max_tokens: maxTokens, top_p: 1, stream: true }),
      signal: state.abortController.signal
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `请求失败 (${res.status})`);
    }
    state.messages = allMessages;
    await readStream(res.body, allMessages);
  }
}

// 读取流式响应
async function readStream(body, allMessages) {
  const msgDiv = createMessageElement('assistant', '');
  DOM.messages.appendChild(msgDiv);
  const bubble = msgDiv.querySelector('.msg-bubble');
  scrollToBottom();

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let fullContent = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    const lines = chunk.split('\n').filter(l => l.startsWith('data: '));
    for (const line of lines) {
      const data = line.slice(6);
      if (data === '[DONE]') continue;
      try {
        const parsed = JSON.parse(data);
        const delta = parsed.choices?.[0]?.delta?.content || '';
        fullContent += delta;
        bubble.textContent = fullContent;
        scrollToBottom();
      } catch {}
    }
  }
  allMessages.push({ role: 'assistant', content: fullContent });
}

// 添加消息
function addMessage(role, content, usage) {
  const msgDiv = createMessageElement(role, content, usage);
  DOM.messages.appendChild(msgDiv);
  DOM.messages.hidden = false;
  scrollToBottom();
}

function createMessageElement(role, content, usage) {
  const div = document.createElement('div');
  div.className = `message ${role}`;
  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';
  avatar.textContent = role === 'user' ? '👤' : '🧠';
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.textContent = content;
  div.appendChild(avatar);
  div.appendChild(bubble);
  if (usage) {
    const usageEl = document.createElement('div');
    usageEl.className = 'msg-usage';
    usageEl.textContent = `tokens: ${usage.total_tokens || '?'} (输入 ${usage.prompt_tokens || '?'} + 输出 ${usage.completion_tokens || '?'})`;
    div.appendChild(usageEl);
  }
  return div;
}

function scrollToBottom() {
  DOM.chatArea.scrollTop = DOM.chatArea.scrollHeight;
}

// 温度显示
DOM.temperature.addEventListener('input', () => {
  DOM.tempValue.textContent = DOM.temperature.value;
});

// 键盘 & 按钮
DOM.promptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});
DOM.sendBtn.addEventListener('click', sendMessage);

// 快捷提示
document.querySelectorAll('.suggestion-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    DOM.promptInput.value = chip.dataset.prompt;
    DOM.promptInput.style.height = 'auto';
    DOM.sendBtn.disabled = false;
    sendMessage();
  });
});

// Toast
function showToast(message, type) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  DOM.toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// 状态检查（只检查后端）
async function checkStatus() {
  const base = getBackendUrl();
  const url = base ? `${base}/api/status` : '/api/status';
  try {
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      DOM.statusDot.className = 'status-dot connected';
      DOM.statusText.textContent = '已连接';
      DOM.modelBadge.textContent = data.model || 'GPT-5.4';
      DOM.statusText.style.color = '';
      return;
    }
  } catch {}
  DOM.statusDot.className = 'status-dot disconnected';
  DOM.statusText.textContent = '后端离线';
  DOM.statusText.style.color = '#ff3b30';
}

checkStatus();
setInterval(checkStatus, 60000);
