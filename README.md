# Transfer · 局域网互传

一个基于 Express + Socket.IO 的局域网消息与文件互传小工具，界面仿微信。电脑跑一个服务，手机和电脑浏览器打开同一个地址，就能像群聊一样互发文字、传文件，无需安装任何 App、无需注册、数据不过外网。

## 功能

- **自动组网**：每个设备打开页面即自动加入 `transfer` 房间，同一局域网内所有人同屏互传
- **文字消息**：仿微信气泡界面，自动识别 `http(s)://` 链接标绿可点击
- **文件传输**：图片、文档、安装包任意文件，512KB 分片传输，收发双方实时进度条；图片以缩略图显示，点击黑色遮罩放大查看，其他文件为下载链接
- **消息操作**：悬停（移动端点按）消息出现三个悬浮按钮——翻译（预留）、优化（调用 AI webhook 润色需求文案，结果自动推送到聊天室）、复制
- **纯局域网**：不依赖公网、不需要数据库，聊天记录和文件只在内存中转，重启即清空

## 快速开始

要求 Node.js ≥ 18（用到全局 fetch）。

```bash
git clone https://github.com/bin-r00t/socketio-transfer.git
cd socketio-transfer
npm install
npm start
```

启动后终端会打印：

```
Transfer 服务已启动，端口 2027
  局域网地址: http://192.168.x.x:2027
```

- 本机浏览器打开 http://localhost:2027
- 手机（连同一 Wi-Fi）浏览器打开 **http://192.168.x.x:2027**
- 首次打开给设备起个名字，之后互相发消息、点「＋」传文件即可

## 配置

通过环境变量配置（也可写入项目根目录的 `.env` 文件，格式 `KEY=VALUE`，已 gitignore）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `2027` | 服务监听端口 |
| `POLISH_WEBHOOK_URL` | 无 | 「优化」按钮调用的 webhook 地址，不配置则该按钮提示未启用 |
| `POLISH_WEBHOOK_PASSWORD` | 无 | 调用 webhook 时放在 `x-password` 请求头里的认证密码 |

「优化」功能约定：服务端向 webhook POST `{"requirement": "<消息原文>"}`，取回结果（支持 `polished` / `text` / `result` 字段或纯文本）后以「✨ 优化助手」身份广播到聊天室。用 n8n、Dify 或自建服务都可以对接。

示例：

```bash
PORT=3000 POLISH_WEBHOOK_URL=https://your.webhook/path POLISH_WEBHOOK_PASSWORD=secret npm start
```

## 常见问题

**手机打不开页面？**

1. 确认手机和电脑连的是同一个路由器/热点
2. 确认终端打印的局域网地址用的是手机所连网段的 IP（多网卡时选对的那个）
3. 检查防火墙：Ubuntu 可执行 `sudo ufw allow 2027`；Windows 在弹窗里允许 Node.js 通过专用网络

**传文件有大小限制吗？**

单个消息包上限 100MB（服务端 `maxHttpBufferSize`）。base64 分片传输约 33% 额外开销，建议单文件 100MB 以内，局域网内速度很快。

**聊天记录会保存吗？**

不会。所有消息和文件只在内存中转发，页面刷新或服务重启后清空。这是特性不是 bug——工具定位就是「随手互传，不留痕迹」。

**公网能用吗？**

工具没有做任何鉴权，设计目标是可信局域网。要暴露到公网请自行加反向代理鉴权（如 Basic Auth、Tailscale 内网穿透等），风险自负。

## 技术说明

- `server.js`：Express 托管 `public/` 静态页面 + Socket.IO 房间中转。文字消息直接广播；文件按 512KB 切片以 base64 经 `file:meta / file:chunk / file:done` 三个事件中转，不落盘
- `public/`：无构建步骤的原生 HTML/CSS/JS，移动端自适应。图片查看器、剪贴板复制（含非安全上下文降级）均为原生实现

## License

MIT
