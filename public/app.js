const socket = io();
const $ = (id) => document.getElementById(id);
const msgs = $('msgs');

// 设备名，可修改，存在本地
let name = localStorage.getItem('transfer-name');
if (!name) {
  name = prompt('给你的设备起个名字：', '我的设备') || '匿名设备';
  localStorage.setItem('transfer-name', name);
}
$('me').textContent = `（${name}）`;

function fmtTime(t) {
  return new Date(t).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' });
}

function addMsg({ mine, fromName, time, html, text }) {
  const div = document.createElement('div');
  div.className = 'msg' + (mine ? ' me' : '');
  if (text != null) {
    html = linkify(text);
    div.dataset.text = text; // 供「优化」取原文
  }
  div.innerHTML = `<div><div class="meta">${mine ? '' : fromName + ' · '}${fmtTime(time)}</div><div class="bubble">${html}</div></div>`;
  if (text != null) {
    const acts = document.createElement('div');
    acts.className = 'acts';
    acts.innerHTML = `<button data-a="translate" title="翻译">${ICON_TRANSLATE}</button><button data-a="polish" title="优化">${ICON_POLISH}</button><button data-a="copy" title="复制">${ICON_COPY}</button>`;
    div.firstElementChild.appendChild(acts);
  }
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

const ICON_TRANSLATE = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 4 5.6 4 9s-1.5 6.4-4 9c-2.5-2.6-4-5.6-4-9s1.5-6.4 4-9z"/></svg>';
const ICON_POLISH = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M12 2l2.1 6.5H21l-5.5 4 2.1 6.5L12 15l-5.6 4 2.1-6.5L3 8.5h6.9z"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
const ICON_CHECK = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#1aad19" stroke-width="3" stroke-linecap="round"><path d="M4 12l5 5L20 7"/></svg>';

// 局域网 http 下 navigator.clipboard 不可用，降级到 execCommand
function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  return Promise.resolve();
}

// 点击翻译/优化；点消息行其他处切换悬浮按钮显隐（移动端）
msgs.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-a]');
  if (btn) {
    const row = btn.closest('.msg');
    const text = row && row.dataset.text;
    if (btn.dataset.a === 'translate') {
      alert('翻译功能开发中…');
      return;
    }
    if (btn.dataset.a === 'copy') {
      if (!text) return;
      copyText(text).then(() => {
        const original = btn.innerHTML;
        btn.innerHTML = ICON_CHECK;
        btn.title = '已复制';
        setTimeout(() => { btn.innerHTML = original; btn.title = '复制'; }, 1500);
      });
      return;
    }
    // 优化：原文发给服务端 webhook，等待期间按钮转圈，结束清除提示
    if (!text || btn.disabled) return;
    btn.disabled = true;
    const original = btn.innerHTML;
    btn.innerHTML = '<span class="spin"></span>';
    btn.title = '优化中…';
    const tip = addTip('✨ 正在优化，请稍候…');
    socket.emit('polish', { text }, (res) => {
      btn.disabled = false;
      btn.innerHTML = original;
      btn.title = '优化';
      tip.remove();
      if (!res.ok) alert('优化失败：' + res.error);
    });
    return;
  }
  const row = e.target.closest('.msg');
  if (row && !e.target.closest('a, img')) row.classList.toggle('show-acts');
});

// 检测 http(s):// 链接，标绿可点击（先匹配原文，再分段转义，避免 &lt; 干扰）
function linkify(text) {
  return text
    .replace(/(https?:\/\/[^\s<>"']+)/g, '\x00$1\x00')
    .split('\x00')
    .map((part, i) => {
      if (i % 2 === 0) return escapeHtml(part);
      const url = escapeHtml(part);
      return `<a class="lnk" href="${url}" target="_blank" rel="noopener">${url}</a>`;
    })
    .join('');
}

function addTip(text) {
  const div = document.createElement('div');
  div.style.cssText = 'text-align:center;color:#999;font-size:12px;margin:8px 0';
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
  return div;
}

// ---------- 文字消息 ----------
function sendText() {
  const text = $('text').value.trim();
  if (!text) return;
  $('text').value = '';
  socket.emit('chat', { name, text });
  addMsg({ mine: true, time: Date.now(), text });
}

$('send').onclick = sendText;
$('text').onkeydown = (e) => { if (e.key === 'Enter') sendText(); };

socket.on('chat', (m) => addMsg({ mine: false, fromName: m.name, time: m.time, text: m.text }));

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- 文件传输（分片 base64 中转） ----------
const CHUNK = 512 * 1024;

$('pick').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  const id = Math.random().toString(36).slice(2);
  socket.emit('file:meta', { id, name: file.name, size: file.size, type: file.type });

  const prog = showProgress(file.name, true);
  for (let offset = 0; offset < file.size; offset += CHUNK) {
    const buf = await file.slice(offset, offset + CHUNK).arrayBuffer();
    socket.emit('file:chunk', { id, data: arrayBufferToBase64(buf) });
    setProgress(prog, (offset + CHUNK) / file.size);
  }
  socket.emit('file:done', { id });
  fillBubble(prog.parentElement, makeFileNode(file.name, file.type, URL.createObjectURL(file)));
};

const incoming = new Map(); // id -> { meta, chunks: [], el }

socket.on('file:meta', (meta) => {
  incoming.set(meta.id, { meta, chunks: [], el: showProgress(meta.name, false) });
});

socket.on('file:chunk', ({ id, data }) => {
  const item = incoming.get(id);
  if (!item) return;
  item.chunks.push(base64ToUint8(data));
  setProgress(item.el, item.chunks.reduce((n, c) => n + c.length, 0) / item.meta.size);
});

socket.on('file:done', ({ id }) => {
  const item = incoming.get(id);
  if (!item) return;
  incoming.delete(id);
  const blob = new Blob(item.chunks, { type: item.meta.type });
  const url = URL.createObjectURL(blob);
  const node = makeFileNode(item.meta.name, item.meta.type, url);
  fillBubble(item.el.parentElement, node); // 替换整个气泡内容，清掉文件名和进度条
});

// 填入气泡；图片消息去掉气泡底色，像微信一样图片直接悬浮
function fillBubble(bubble, node) {
  bubble.replaceChildren(node);
  if (node.tagName === 'IMG') bubble.classList.add('raw');
}

// ---------- 界面小组件 ----------
function showProgress(name, mine) {
  const wrap = document.createElement('div');
  wrap.className = 'msg' + (mine ? ' me' : '');
  wrap.innerHTML = `<div><div class="meta">${mine ? '' : '文件 · '}${fmtTime(Date.now())}</div>
    <div class="bubble">${escapeHtml(name)}<div class="prog"><div class="prog-bar" style="width:0%"></div></div></div></div>`;
  msgs.appendChild(wrap);
  msgs.scrollTop = msgs.scrollHeight;
  return wrap.querySelector('.prog-bar').parentElement; // .prog
}

function setProgress(prog, ratio) {
  prog.querySelector('.prog-bar').style.width = Math.min(100, ratio * 100) + '%';
}

function makeFileNode(name, type, url) {
  if (type.startsWith('image/')) {
    const img = document.createElement('img');
    img.className = 'preview';
    img.src = url;
    img.alt = name;
    img.onclick = () => openViewer(url);
    return img;
  }
  const a = document.createElement('a');
  a.className = 'dl';
  a.href = url;
  a.download = name;
  a.textContent = '⬇ ' + name;
  return a;
}

// ---------- 图片查看器：缩略图点击后黑色遮罩放大 ----------
const viewer = document.createElement('div');
viewer.id = 'viewer';
const viewerImg = document.createElement('img');
viewer.appendChild(viewerImg);
document.body.appendChild(viewer);
viewer.onclick = () => {
  viewer.classList.remove('show');
  viewerImg.src = '';
  document.body.style.overflow = '';
};

function openViewer(url) {
  viewerImg.src = url;
  viewer.classList.add('show');
  document.body.style.overflow = 'hidden';
}

// ---------- 工具 ----------
function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

addTip('已加入 transfer 房间，同一局域网的设备打开同一地址即可互传');
