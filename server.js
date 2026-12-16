const express = require('express');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

// 可选加载 .env（不引入 dotenv 依赖）
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/i);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch { /* 没有 .env 就跳过 */ }

const POLISH_URL = process.env.POLISH_WEBHOOK_URL;
const POLISH_PASSWORD = process.env.POLISH_WEBHOOK_PASSWORD;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 100 * 1024 * 1024 });

app.use(express.static(path.join(__dirname, 'public')));

// 所有连接自动加入 transfer room，像群聊一样互传
io.on('connection', (socket) => {
  socket.join('transfer');

  socket.on('chat', (msg) => {
    socket.to('transfer').emit('chat', { ...msg, id: socket.id, time: Date.now() });
  });

  // 文件分片中转
  socket.on('file:meta', (meta) => socket.to('transfer').emit('file:meta', { ...meta, from: socket.id }));
  socket.on('file:chunk', (c) => socket.to('transfer').emit('file:chunk', c));
  socket.on('file:done', (d) => socket.to('transfer').emit('file:done', d));

  // 调用需求优化 webhook，结果作为新消息推送到房间（密钥只留在服务端环境变量里）
  socket.on('polish', async ({ text }, cb) => {
    if (!POLISH_URL || !POLISH_PASSWORD) {
      if (cb) cb({ ok: false, error: '服务端未配置优化服务，请设置 POLISH_WEBHOOK_URL 和 POLISH_WEBHOOK_PASSWORD' });
      return;
    }
    try {
      const resp = await fetch(POLISH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-password': POLISH_PASSWORD },
        body: JSON.stringify({ requirement: text }),
      });
      const body = await resp.text();
      if (!resp.ok) throw new Error(`webhook 返回 ${resp.status}: ${body.slice(0, 200)}`);
      let result;
      try {
        const data = JSON.parse(body);
        result = data.polished || data.text || data.result || body;
      } catch {
        result = body;
      }
      io.to('transfer').emit('chat', { name: '✨ 优化助手', text: result, time: Date.now() });
      if (cb) cb({ ok: true });
    } catch (e) {
      if (cb) cb({ ok: false, error: e.message });
    }
  });

  socket.on('disconnect', () => {
    socket.to('transfer').emit('leave', socket.id);
  });
});

// 打印局域网地址，手机直接访问
const port = process.env.PORT || 2027;
server.listen(port, () => {
  console.log(`Transfer 服务已启动，端口 ${port}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.family === 'IPv4' && !item.internal) {
        console.log(`  局域网地址: http://${item.address}:${port}`);
      }
    }
  }
});
