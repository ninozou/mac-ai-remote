const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const mac = require('./lib/macControl');
const replyReader = require('./lib/replyReader');

let caffeinateProc = null;

function setKeepAwake(enable) {
  if (enable) {
    if (!caffeinateProc || caffeinateProc.killed) {
      caffeinateProc = spawn('caffeinate', ['-d', '-i'], { stdio: 'ignore' });
      caffeinateProc.on('exit', () => {
        caffeinateProc = null;
      });
    }
    return true;
  }
  if (caffeinateProc && !caffeinateProc.killed) {
    caffeinateProc.kill();
  }
  caffeinateProc = null;
  return false;
}

process.on('exit', () => setKeepAwake(false));
process.on('SIGTERM', () => {
  setKeepAwake(false);
  process.exit(0);
});
process.on('SIGINT', () => {
  setKeepAwake(false);
  process.exit(0);
});

const CONFIG_PATH = path.join(__dirname, 'config.json');
const EXAMPLE_CONFIG_PATH = path.join(__dirname, 'config.example.json');
const SHOT_PATH = path.join(__dirname, '.tmp', 'latest-shot.png');
const HISTORY_PATH = path.join(__dirname, 'data', 'history.json');

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH) && fs.existsSync(EXAMPLE_CONFIG_PATH)) {
    fs.copyFileSync(EXAMPLE_CONFIG_PATH, CONFIG_PATH);
  }
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  return JSON.parse(raw);
}

function saveConfig(nextConfig) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(nextConfig, null, 2) + '\n', 'utf8');
}

function getLanIPv4() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(nets)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        candidates.push({ name, address: iface.address });
      }
    }
  }
  // Prefer en0 (Wi-Fi on macOS)
  const wifi = candidates.find((c) => c.name === 'en0');
  return (wifi || candidates[0] || { address: '127.0.0.1' }).address;
}

let config = loadConfig();
let activeChannelId = config.channels[0]?.id || 'antigravity';
let lastFrontmostApp = null;
let chatgptMode = 'GPT'; // Dynamically synced to 'GPT' or 'Codex'
const MAX_ACTIVITY = 500;
const MAX_PAIRS_PER_APP = 5;
let activitySeq = 1;
let pairSeq = 1;
let activityLog = [];
let pairsByApp = {
  antigravity: [],
  hermes: [],
  gemini: [],
  gpt: [],
  codex: [],
};
const sendQueues = new Map(); // channelId -> { items: [], timer: null, draining: false, idleStreak: 0 }

function loadHistory() {
  try {
    if (!fs.existsSync(HISTORY_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
    if (Array.isArray(raw.activityLog)) {
      activityLog = raw.activityLog.slice(0, MAX_ACTIVITY);
      activitySeq = activityLog.reduce((m, e) => Math.max(m, Number(e.id) || 0), 0) + 1;
    }
    if (raw.pairsByApp && typeof raw.pairsByApp === 'object') {
      for (const k of Object.keys(pairsByApp)) {
        if (Array.isArray(raw.pairsByApp[k])) {
          pairsByApp[k] = raw.pairsByApp[k].slice(0, MAX_PAIRS_PER_APP);
          for (const p of pairsByApp[k]) {
            pairSeq = Math.max(pairSeq, (Number(p.id) || 0) + 1);
          }
        }
      }
    }
  } catch {
    // ignore corrupt history file
  }
}

function saveHistory() {
  try {
    fs.mkdirSync(path.dirname(HISTORY_PATH), { recursive: true });
    fs.writeFileSync(
      HISTORY_PATH,
      JSON.stringify({ activityLog, pairsByApp }, null, 2),
      'utf8'
    );
  } catch {
    // ignore write errors
  }
}

loadHistory();

function getAppKey(channel) {
  if (!channel) return 'antigravity';
  if (channel.id === 'chatgpt') {
    return chatgptMode === 'Codex' ? 'codex' : 'gpt';
  }
  return channel.id;
}

function getAllPairsFlat() {
  const all = [];
  for (const list of Object.values(pairsByApp)) {
    for (const item of list) all.push(item);
  }
  all.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return all;
}

function getChannelQueue(channelId) {
  if (!sendQueues.has(channelId)) {
    sendQueues.set(channelId, { items: [], timer: null, draining: false, idleStreak: 0 });
  }
  return sendQueues.get(channelId);
}

function startQueueWatchdog(channel) {
  const q = getChannelQueue(channel.id);
  if (q.timer) return;

  q.timer = setInterval(async () => {
    if (q.draining) return;
    if (q.items.length === 0) {
      clearInterval(q.timer);
      q.timer = null;
      q.idleStreak = 0;
      return;
    }

    // Expire items older than 5 minutes so stale drafts never fire unexpectedly
    const now = Date.now();
    while (q.items.length > 0 && now - q.items[0].enqueuedAt > 5 * 60 * 1000) {
      q.items.shift();
    }
    if (q.items.length === 0) {
      clearInterval(q.timer);
      q.timer = null;
      return;
    }

    const busy = await mac.isChannelBusy(channel);
    if (busy) {
      q.idleStreak = 0;
      return;
    }

    // Require 2 consecutive IDLE checks (~2.4s) to avoid firing mid-stream between tool calls
    q.idleStreak += 1;
    if (q.idleStreak < 2) return;

    q.draining = true;
    q.idleStreak = 0;
    const item = q.items.shift();
    const started = Date.now();
    const payload = {
      type: 'send_text',
      channelId: channel.id,
      text: item.text,
      autoSend: item.autoSend,
      switchFirst: item.switchFirst,
    };

    try {
      await new Promise((r) => setTimeout(r, 350));
      await mac.injectText(item.text, {
        channel: item.switchFirst ? channel : null,
        autoSend: item.autoSend,
      });
      const msg = `排队消息已自动发送至 ${displayChannelName(channel)}`;
      recordActivity({
        data: payload,
        channel,
        ok: true,
        message: msg,
        durationMs: Date.now() - started,
        source: '自动队列',
      });
      broadcast({ type: 'ack', ok: true, message: msg });
    } catch (err) {
      const errMsg = err.message || '排队消息发送失败';
      recordActivity({
        data: payload,
        channel,
        ok: false,
        error: errMsg,
        durationMs: Date.now() - started,
        source: '自动队列',
      });
      broadcast({ type: 'ack', ok: false, message: errMsg });
    } finally {
      // Brief cooldown so newly sent message can enter BUSY state before next item checks
      setTimeout(() => {
        q.draining = false;
      }, 1800);
    }
  }, 1200);
}

function displayChannelName(channel) {
  if (!channel) return 'Mac';
  if (channel.id === 'chatgpt') return chatgptMode;
  return channel.name;
}

async function syncChatGPTMode() {
  const detected = await mac.getChatGPTMode();
  if (detected && detected !== chatgptMode) {
    chatgptMode = detected;
    broadcast({ type: 'chatgpt_mode', mode: chatgptMode });
  }
  return chatgptMode;
}

async function refreshPairReply(pairId) {
  let pair = null;
  for (const list of Object.values(pairsByApp)) {
    const found = list.find((p) => p.id === pairId);
    if (found) {
      pair = found;
      break;
    }
  }
  if (!pair) return null;
  const channel = getChannelById(pair.channelId);
  try {
    const replies = await replyReader.getLatestReplies(channel);
    if (replies && replies.length > 0) {
      const latest = replies[replies.length - 1];
      if (latest && latest.text) {
        pair.replyText = latest.text;
        pair.replyUpdatedAt = new Date().toISOString();
        saveHistory();
        broadcast({ type: 'message_pairs_updated', pairsByApp, messagePairs: getAllPairsFlat() });
      }
    }
  } catch {
    // ignore read errors
  }
  return pair;
}

function recordMessagePair({ channel, userText, ok, error }) {
  const appKey = getAppKey(channel);
  const pair = {
    id: pairSeq++,
    timestamp: new Date().toISOString(),
    appKey,
    channelId: channel ? channel.id : activeChannelId,
    channelName: displayChannelName(channel),
    userText: String(userText || '').trim(),
    replyText: ok ? '' : null,
    replyUpdatedAt: null,
    ok: Boolean(ok),
    error: ok ? null : (error || '发送失败'),
  };
  if (!pairsByApp[appKey]) pairsByApp[appKey] = [];
  pairsByApp[appKey].unshift(pair);
  if (pairsByApp[appKey].length > MAX_PAIRS_PER_APP) {
    pairsByApp[appKey].length = MAX_PAIRS_PER_APP;
  }
  saveHistory();
  broadcast({ type: 'message_pairs_updated', pairsByApp, messagePairs: getAllPairsFlat() });

  if (ok) {
    setTimeout(() => { refreshPairReply(pair.id); }, 3500);
    setTimeout(() => { refreshPairReply(pair.id); }, 9500);
  }
  return pair;
}

function describeCommand(data, channel) {
  const chName = channel ? channel.name : 'Mac';
  switch (data.type) {
    case 'switch_channel':
      return {
        kind: 'channel',
        title: `切换频道 → ${chName}`,
        detail: data.openUrl ? `打开网址 ${channel?.url || ''}` : `唤醒 ${channel?.appName || chName}`,
      };
    case 'send_text':
      return {
        kind: 'message',
        title: String(data.text || '').trim().slice(0, 140) || '(空消息)',
        detail: data.autoSend === false ? `仅粘贴至 ${chName}` : `粘贴并回车发送至 ${chName}`,
      };
    case 'send_screenshot':
      return {
        kind: 'screenshot',
        title: data.caption ? `发送截图：${String(data.caption).trim().slice(0, 80)}` : `发送 Mac 截图至 ${chName}`,
        detail: data.edited ? '包含手机端标注/裁剪' : '原图发送',
      };
    case 'discard_screenshot':
      return { kind: 'screenshot', title: '删除截屏预览', detail: '已清理临时图片' };
    case 'scroll':
      return {
        kind: 'control',
        title: data.direction === 'up' ? '向上滚屏' : '向下滚屏',
        detail: `${chName} 窗口滚轮`,
      };
    case 'action': {
      const map = {
        new_chat: '新建对话',
        screenshot_to_ai: '截取 Mac 屏幕并同步手机预览',
        toggle_codex_gpt: '切换 ChatGPT ⇄ Codex 模式',
        prev_window: '切换至上一任务',
        next_window: '切换至下一任务',
        submit: '确认 / 回车发送',
        stop: '停止生成 (ESC)',
        accept: '同意',
        reject: '拒绝',
      };
      return {
        kind: data.action === 'screenshot_to_ai' ? 'screenshot' : 'control',
        title: map[data.action] || `动作: ${data.action}`,
        detail: `目标频道：${chName}`,
      };
    }
    default:
      return { kind: 'control', title: `指令: ${data.type || 'unknown'}`, detail: '' };
  }
}

function recordActivity({ data, channel, ok, message, error, durationMs, source = 'iPhone', queued = false }) {
  const desc = describeCommand(data, channel);
  const chDisplay = displayChannelName(channel);
  const appKey = getAppKey(channel);
  const entry = {
    id: activitySeq++,
    timestamp: new Date().toISOString(),
    source,
    kind: desc.kind,
    appKey,
    channelId: channel ? channel.id : activeChannelId,
    channelName: chDisplay,
    title: desc.title,
    detail: message || desc.detail,
    ok: Boolean(ok),
    error: ok ? null : (error || message || '执行失败'),
    durationMs: Math.max(0, Math.round(durationMs || 0)),
    retryPayload: data && data.type !== 'send_screenshot' ? data : null,
  };
  activityLog.unshift(entry);
  if (activityLog.length > MAX_ACTIVITY) {
    activityLog.length = MAX_ACTIVITY;
  }
  saveHistory();
  broadcast({ type: 'activity_entry', entry, stats: getActivityStats() });

  if (!queued && data && (data.type === 'send_text' || data.type === 'send_screenshot')) {
    const userText =
      data.type === 'send_screenshot'
        ? (data.caption ? `[截图] ${data.caption}` : '[发送了 Mac 截图]')
        : String(data.text || '');
    recordMessagePair({ channel, userText, ok, error: entry.error });
  }
  return entry;
}

function getActivityStats() {
  let okCount = 0;
  let failCount = 0;
  for (const item of activityLog) {
    if (item.ok) okCount++;
    else failCount++;
  }
  let remoteClients = 0;
  for (const client of wss.clients) {
    if (client.readyState === 1 && !client.isConsole) {
      remoteClients++;
    }
  }
  return {
    total: activityLog.length,
    okCount,
    failCount,
    remoteClients,
  };
}

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use(
  express.static(path.join(__dirname, 'public'), {
    etag: false,
    lastModified: false,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    },
  })
);

app.get('/api/config', (_req, res) => {
  res.json({
    config,
    activeChannelId,
    frontmostApp: lastFrontmostApp,
  });
});

app.post('/api/config', (req, res) => {
  try {
    const incoming = req.body;
    if (!incoming || !Array.isArray(incoming.channels) || !Array.isArray(incoming.prompts)) {
      return res.status(400).json({ ok: false, error: '配置格式无效' });
    }
    config = {
      ...config,
      channels: incoming.channels,
      prompts: incoming.prompts,
    };
    saveConfig(config);
    broadcast({ type: 'config_updated', config, activeChannelId });
    res.json({ ok: true, config });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/screenshot/latest', (_req, res) => {
  if (!fs.existsSync(SHOT_PATH)) {
    return res.status(404).json({ ok: false, error: '暂无截图' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(SHOT_PATH);
});

app.post('/api/screenshot/send', async (req, res) => {
  const started = Date.now();
  const { imageBase64, channelId, caption = '', autoSend = true } = req.body || {};
  const channel = getChannelById(channelId || activeChannelId);
  const cmdData = { type: 'send_screenshot', channelId: channel.id, caption, autoSend, edited: Boolean(imageBase64) };
  try {
    if (typeof imageBase64 === 'string' && imageBase64.startsWith('data:image/')) {
      const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
      fs.mkdirSync(path.dirname(SHOT_PATH), { recursive: true });
      fs.writeFileSync(SHOT_PATH, Buffer.from(base64Data, 'base64'));
    }
    console.log(`[CMD] screenshot/send ch=${channel?.id} edited=${Boolean(imageBase64)} autoSend=${autoSend}`);
    await mac.sendSavedScreenshot(SHOT_PATH, { channel, caption: String(caption), autoSend: autoSend !== false });
    try { fs.unlinkSync(SHOT_PATH); } catch {}
    const msg = autoSend !== false ? `截图已发送至 ${channel.name}` : `截图已粘贴至 ${channel.name}`;
    recordActivity({ data: cmdData, channel, ok: true, message: msg, durationMs: Date.now() - started });
    res.json({ ok: true, message: msg });
  } catch (err) {
    console.error('[SHOT SEND ERR]', err.message);
    const msg = err.message || '发送截图失败';
    recordActivity({ data: cmdData, channel, ok: false, error: msg, durationMs: Date.now() - started });
    res.status(200).json({ ok: false, message: msg });
  }
});

app.get('/console', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'console.html'));
});

app.get('/api/activity', async (_req, res) => {
  const lanIp = getLanIPv4();
  const port = config.port || 3847;
  const url = `http://${lanIp}:${port}`;
  const [accessibility, qrDataUrl] = await Promise.all([
    mac.checkAccessibility(),
    QRCode.toDataURL(url, {
      width: 320,
      margin: 1,
      color: { dark: '#171613', light: '#f5f2eb' },
    }),
  ]);
  res.json({
    ok: true,
    url,
    qrDataUrl,
    activeChannelId,
    chatgptMode,
    frontmostApp: lastFrontmostApp,
    channels: config.channels,
    prompts: config.prompts,
    keepAwake: Boolean(caffeinateProc && !caffeinateProc.killed),
    accessibility,
    stats: getActivityStats(),
    entries: activityLog,
    pairsByApp,
    messagePairs: getAllPairsFlat(),
  });
});

app.post('/api/pairs/:id/refresh', async (req, res) => {
  const id = Number(req.params.id);
  const updated = await refreshPairReply(id);
  if (!updated) return res.status(404).json({ ok: false });
  res.json({ ok: true, pair: updated });
});

app.post('/api/keep-awake', (req, res) => {
  const enable = Boolean(req.body && req.body.enable);
  const active = setKeepAwake(enable);
  broadcast({ type: 'keep_awake', active });
  res.json({ ok: true, active });
});

app.post('/api/activity/clear', (req, res) => {
  const mode = (req.body && req.body.mode) || 'all';
  const now = Date.now();

  if (mode === 'latest_10') {
    activityLog = activityLog.slice(10);
  } else if (mode === 'days_7') {
    const cutoff = now - 7 * 24 * 60 * 60 * 1000;
    activityLog = activityLog.filter((e) => new Date(e.timestamp).getTime() < cutoff);
    for (const k of Object.keys(pairsByApp)) {
      pairsByApp[k] = pairsByApp[k].filter((p) => new Date(p.timestamp).getTime() < cutoff);
    }
  } else if (mode === 'days_30') {
    const cutoff = now - 30 * 24 * 60 * 60 * 1000;
    activityLog = activityLog.filter((e) => new Date(e.timestamp).getTime() < cutoff);
    for (const k of Object.keys(pairsByApp)) {
      pairsByApp[k] = pairsByApp[k].filter((p) => new Date(p.timestamp).getTime() < cutoff);
    }
  } else {
    activityLog = [];
    for (const k of Object.keys(pairsByApp)) {
      pairsByApp[k] = [];
    }
  }

  saveHistory();
  broadcast({ type: 'activity_sync', entries: activityLog, stats: getActivityStats() });
  broadcast({ type: 'message_pairs_updated', pairsByApp, messagePairs: getAllPairsFlat() });
  res.json({ ok: true, mode, remaining: activityLog.length });
});

app.post('/api/activity/delete-selected', (req, res) => {
  const { kind = 'entries', ids = [] } = req.body || {};
  const idSet = new Set((Array.isArray(ids) ? ids : []).map((x) => Number(x)));
  if (idSet.size === 0) {
    return res.json({ ok: true, deleted: 0 });
  }

  let deleted = 0;
  if (kind === 'pairs') {
    for (const k of Object.keys(pairsByApp)) {
      const before = pairsByApp[k].length;
      pairsByApp[k] = pairsByApp[k].filter((p) => !idSet.has(Number(p.id)));
      deleted += before - pairsByApp[k].length;
    }
  } else {
    const before = activityLog.length;
    activityLog = activityLog.filter((e) => !idSet.has(Number(e.id)));
    deleted = before - activityLog.length;
  }

  saveHistory();
  broadcast({ type: 'activity_sync', entries: activityLog, stats: getActivityStats() });
  broadcast({ type: 'message_pairs_updated', pairsByApp, messagePairs: getAllPairsFlat() });
  res.json({ ok: true, deleted });
});

app.post('/api/activity/retry/:id', async (req, res) => {
  const id = Number(req.params.id);
  const found = activityLog.find((e) => e.id === id);
  if (!found || !found.retryPayload) {
    return res.status(404).json({ ok: false, message: '该条记录不支持重试' });
  }
  const started = Date.now();
  const channel = getChannelById(found.retryPayload.channelId || found.channelId);
  try {
    const result = await executeCommand(found.retryPayload);
    recordActivity({
      data: found.retryPayload,
      channel,
      ok: result.ok,
      message: result.message,
      durationMs: Date.now() - started,
      source: '重试',
    });
    res.json(result);
  } catch (err) {
    const msg = err.message || '重试失败';
    recordActivity({
      data: found.retryPayload,
      channel,
      ok: false,
      error: msg,
      durationMs: Date.now() - started,
      source: '重试',
    });
    res.json({ ok: false, message: msg });
  }
});

app.get('/api/replies', async (req, res) => {
  try {
    const chId = req.query.channelId || activeChannelId;
    const channel = getChannelById(chId);
    const replies = await replyReader.getLatestReplies(channel);
    res.json({
      ok: true,
      channelId: channel.id,
      channelName: channel.name,
      replies: replies.slice(-5),
    });
  } catch (err) {
    res.status(200).json({ ok: false, replies: [], error: err.message });
  }
});

app.get('/api/health', async (_req, res) => {
  const lanIp = getLanIPv4();
  const port = config.port || 3847;
  const accessibility = await mac.checkAccessibility();
  res.json({
    ok: true,
    url: `http://${lanIp}:${port}`,
    activeChannelId,
    frontmostApp: lastFrontmostApp,
    accessibility,
  });
});

app.get('/pair', async (_req, res) => {
  const lanIp = getLanIPv4();
  const port = config.port || 3847;
  const url = `http://${lanIp}:${port}`;
  const qrDataUrl = await QRCode.toDataURL(url, {
    width: 300,
    margin: 2,
    color: { dark: '#111214', light: '#f4f4f5' },
  });
  res.send(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Mac AI Remote — 扫码配对</title>
  <style>
    body { margin:0; min-height:100vh; display:grid; place-items:center; background:#111215; color:#f4f4f5; font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display",sans-serif; }
    .card { background:#1b1d21; border:1px solid rgba(255,255,255,0.08); border-radius:24px; padding:32px; text-align:center; max-width:380px; box-shadow:0 24px 60px rgba(0,0,0,0.5); }
    h1 { margin:0 0 8px; font-size:20px; font-weight:600; }
    p { margin:0 0 20px; color:#a1a1aa; font-size:13px; line-height:1.5; }
    img { width:240px; height:240px; border-radius:16px; background:#f4f4f5; padding:8px; }
    .url { margin-top:16px; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:14px; color:#ff6b35; background:#111215; padding:10px 14px; border-radius:10px; border:1px solid rgba(255,255,255,0.06); }
    .tip { margin-top:16px; font-size:12px; color:#71717a; text-align:left; line-height:1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>iPhone AI 竖屏遥控器</h1>
    <p>确保 iPhone 与 Mac 在同一 Wi-Fi 下，用 iPhone 相机扫码打开：</p>
    <img src="${qrDataUrl}" alt="QR Code" />
    <div class="url">${url}</div>
    <div class="tip">
      <strong>全屏 PWA 技巧：</strong><br/>
      在 iPhone Safari 打开后，点击底部分享图标 → <strong>「添加到主屏幕」</strong>，即可获得无地址栏的原生遥控器体验。
    </div>
  </div>
</body>
</html>`);
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

function broadcast(payload) {
  const msg = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(msg);
    }
  }
}

function getChannelById(id) {
  return config.channels.find((c) => c.id === id) || config.channels[0];
}

function matchChannelByAppName(appName) {
  if (!appName) return null;
  const lower = appName.toLowerCase();
  return config.channels.find((c) => c.appName.toLowerCase() === lower) || null;
}

async function executeCommand(data) {
  const channel = getChannelById(data.channelId || activeChannelId);
  console.log(`[CMD] type=${data.type} ch=${channel?.id} action=${data.action || ''} dir=${data.direction || ''}`);

  switch (data.type) {
    case 'switch_channel': {
      activeChannelId = channel.id;
      await mac.activateChannel(channel, { openUrl: Boolean(data.openUrl) });
      lastFrontmostApp = channel.appName;
      if (channel.id === 'chatgpt') {
        syncChatGPTMode().catch(() => {});
      }
      broadcast({ type: 'state', activeChannelId, frontmostApp: lastFrontmostApp, chatgptMode });
      return { ok: true, message: `已切到 ${displayChannelName(channel)}` };
    }

    case 'send_text': {
      const text = String(data.text || '');
      const autoSend = data.autoSend !== false;
      const switchFirst = data.switchFirst !== false;

      // For ChatGPT/Codex, Gemini, and Hermes: if currently generating, queue follow-up until IDLE
      if (autoSend && channel.id !== 'antigravity') {
        const q = getChannelQueue(channel.id);
        const busy = q.items.length > 0 || (await mac.isChannelBusy(channel));
        if (busy) {
          q.items.push({ text, autoSend, switchFirst, enqueuedAt: Date.now() });
          startQueueWatchdog(channel);
          return {
            ok: true,
            queued: true,
            message: `已排队（第 ${q.items.length} 条），待 ${displayChannelName(channel)} 回复完自动发送`,
          };
        }
      }

      await mac.injectText(text, {
        channel: switchFirst ? channel : null,
        autoSend,
      });
      return {
        ok: true,
        message: autoSend
          ? `已发送至 ${displayChannelName(channel)}`
          : `已粘贴至 ${displayChannelName(channel)}`,
      };
    }

    case 'action': {
      const actionName = data.action;
      if (actionName === 'screenshot_to_ai') {
        await mac.captureScreenshotToFile(SHOT_PATH);
        return {
          ok: true,
          message: '截屏完成，请在手机预览确认',
          screenshotUrl: `/api/screenshot/latest?t=${Date.now()}`,
        };
      }
      if (actionName === 'toggle_codex_gpt') {
        const target = await mac.toggleChatGPTCodex(channel);
        chatgptMode = target === 'Codex' ? 'Codex' : 'GPT';
        broadcast({ type: 'chatgpt_mode', mode: chatgptMode });
        return { ok: true, message: `已切换至 ${chatgptMode}` };
      }
      if (actionName === 'prev_window' || actionName === 'next_window') {
        const dir = actionName === 'prev_window' ? 'prev' : 'next';
        const label = await mac.switchTask(channel, dir);
        return { ok: true, message: `已切到: ${label}` };
      }

      const shortcut = channel.shortcuts?.[actionName];
      if (!shortcut) {
        throw new Error(`频道 ${channel.name} 未配置动作: ${actionName}`);
      }
      if (data.switchFirst !== false) {
        await mac.activateChannel(channel);
        await new Promise((r) => setTimeout(r, 120));
      }
      await mac.sendShortcut(shortcut);
      const labels = {
        new_chat: '已新建对话',
        prev_window: '已切至上一窗口',
        next_window: '已切至下一窗口',
        accept: '已同意',
        reject: '已拒绝',
        stop: '已停止生成',
        submit: '已确认发送',
      };
      return { ok: true, message: labels[actionName] || `已执行 ${actionName}` };
    }

    case 'send_screenshot': {
      const autoSend = data.autoSend !== false;
      const caption = String(data.caption || '');
      await mac.sendSavedScreenshot(SHOT_PATH, { channel, caption, autoSend });
      try { fs.unlinkSync(SHOT_PATH); } catch {}
      return {
        ok: true,
        message: autoSend ? `截图已发送至 ${channel.name}` : `截图已粘贴至 ${channel.name}`,
      };
    }

    case 'discard_screenshot': {
      try { fs.unlinkSync(SHOT_PATH); } catch {}
      return { ok: true, message: '已删除截图' };
    }

    case 'scroll': {
      const dir = data.direction === 'up' ? 'up' : 'down';
      await mac.scrollPage(dir);
      return { ok: true, message: dir === 'up' ? '向上翻页' : '向下翻页' };
    }

    default:
      return { ok: false, message: `未知指令: ${data.type}` };
  }
}

app.post('/api/cmd', async (req, res) => {
  const started = Date.now();
  const payload = req.body || {};
  const channel = getChannelById(payload.channelId || activeChannelId);
  try {
    const result = await executeCommand(payload);
    recordActivity({
      data: payload,
      channel,
      ok: result.ok,
      message: result.message,
      durationMs: Date.now() - started,
      source: payload._source || 'HTTP',
    });
    res.json(result);
  } catch (err) {
    const msg = err.message || '执行失败';
    console.error('[CMD ERR]', msg);
    const isPerm = /not allowed|assistive|1002|accessibility/i.test(msg);
    const friendly = isPerm ? '缺少 macOS 辅助功能权限，请在系统设置中授权 AI 遥控台' : msg;
    recordActivity({
      data: payload,
      channel,
      ok: false,
      error: friendly,
      durationMs: Date.now() - started,
      source: payload._source || 'HTTP',
    });
    res.status(200).json({
      ok: false,
      message: friendly,
      permissionError: isPerm,
    });
  }
});

wss.on('connection', (ws, req) => {
  const isConsole = Boolean(req.url && req.url.includes('role=console'));
  ws.isConsole = isConsole;
  console.log(`[WS] ${isConsole ? 'Console' : 'Remote'} connected from ${req.socket.remoteAddress}`);

  ws.send(
    JSON.stringify({
      type: 'init',
      config,
      activeChannelId,
      chatgptMode,
      frontmostApp: lastFrontmostApp,
      stats: getActivityStats(),
    })
  );

  if (!isConsole) {
    broadcast({ type: 'clients_changed', stats: getActivityStats() });
  }

  ws.on('message', async (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const reqId = data.reqId || null;
    const reply = (ok, message, extra = {}) => {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'ack', reqId, ok, message, ...extra }));
      }
    };

    const started = Date.now();
    const channel = getChannelById(data.channelId || activeChannelId);

    try {
      const result = await executeCommand(data);
      recordActivity({
        data,
        channel,
        ok: result.ok,
        message: result.message,
        durationMs: Date.now() - started,
        source: isConsole ? '控制台' : 'iPhone',
        queued: Boolean(result.queued),
      });
      const { ok, message, ...extra } = result;
      reply(ok, message, extra);
    } catch (err) {
      const msg = err.message || '执行失败';
      console.error('[WS CMD ERR]', msg);
      const isPerm = /not allowed|assistive|1002|accessibility/i.test(msg);
      const friendly = isPerm ? '缺少 macOS 辅助功能权限，请在系统设置中授权 AI 遥控台' : msg;
      recordActivity({
        data,
        channel,
        ok: false,
        error: friendly,
        durationMs: Date.now() - started,
        source: isConsole ? '控制台' : 'iPhone',
      });
      reply(false, friendly, { permissionError: isPerm });
    }
  });

  ws.on('close', () => {
    console.log(`[WS] ${isConsole ? 'Console' : 'Remote'} disconnected`);
    if (!isConsole) {
      broadcast({ type: 'clients_changed', stats: getActivityStats() });
    }
  });
});

// Lightweight frontmost app sync every 2.5s when clients are connected
setInterval(async () => {
  if (wss.clients.size === 0) return;
  const front = await mac.getFrontmostApp();
  if (front && front !== lastFrontmostApp) {
    lastFrontmostApp = front;
    const matched = matchChannelByAppName(front);
    if (matched) {
      activeChannelId = matched.id;
    }
    broadcast({ type: 'state', activeChannelId, frontmostApp: lastFrontmostApp });
  }
}, 2500);

const PORT = Number(process.env.PORT || config.port || 3847);

server.listen(PORT, '0.0.0.0', async () => {
  const lanIp = getLanIPv4();
  const lanUrl = `http://${lanIp}:${PORT}`;
  const pairUrl = `http://localhost:${PORT}/pair`;

  console.log('\n================================================');
  console.log('  Mac AI 竖屏遥控器服务已启动');
  console.log('================================================');
  console.log(`  iPhone 访问地址 : ${lanUrl}`);
  console.log(`  Mac 配对二维码页: ${pairUrl}`);
  console.log('================================================\n');

  try {
    const qrText = await QRCode.toString(lanUrl, { type: 'terminal', small: true });
    console.log(qrText);
  } catch {
    // ignore terminal QR render errors
  }

  const acc = await mac.checkAccessibility();
  syncChatGPTMode().catch(() => {});
  if (!acc.granted) {
    console.log('⚠️  提示：尚未获得 macOS「辅助功能」权限，快捷键与自动粘贴将无法生效。');
    console.log('   请前往：系统设置 → 隐私与安全性 → 辅助功能，勾选你当前使用的终端软件。\n');
  } else {
    console.log('✅ macOS 辅助功能状态正常。\n');
  }
});
