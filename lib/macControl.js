const { execFile, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SCROLL_BIN = path.join(__dirname, '..', 'bin', 'mac-scroll');
const CHATGPT_MODE_BIN = path.join(__dirname, '..', 'bin', 'chatgpt-toggle-mode');
const SIDEBAR_SWITCH_BIN = path.join(__dirname, '..', 'bin', 'sidebar-task-switch');
const CHECK_BUSY_BIN = path.join(__dirname, '..', 'bin', 'check-app-busy');

// Virtual key codes (ANSI) — immune to macOS Chinese Pinyin IME (SCIM) swallowing keystroke commands
const ANSI_KEY_CODES = {
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9,
  b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17,
  '1': 18, '2': 19, '3': 20, '4': 21, '6': 22, '5': 23, '=': 24, '9': 25, '7': 26, '-': 27, '8': 28, '0': 29,
  ']': 30, o: 31, u: 32, '[': 33, i: 34, p: 35, l: 37, j: 38, "'": 39, k: 40, ';': 41, '\\': 42, ',': 43, '/': 44, n: 45, m: 46, '.': 47,
};

function runExecFile(cmd, args, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        const error = new Error(stderr?.trim() || err.message);
        error.code = err.code;
        error.stderr = stderr;
        return reject(error);
      }
      resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const UTF8_ENV = {
  ...process.env,
  LANG: 'en_US.UTF-8',
  LC_ALL: 'en_US.UTF-8',
};

function readClipboard() {
  return new Promise((resolve) => {
    execFile('pbpaste', [], { maxBuffer: 5 * 1024 * 1024, env: UTF8_ENV }, (err, stdout) => {
      if (err) return resolve(null);
      resolve(stdout);
    });
  });
}

function writeClipboard(text) {
  return new Promise((resolve, reject) => {
    const child = spawn('pbcopy', [], { env: UTF8_ENV });
    let errText = '';
    child.stderr.on('data', (d) => {
      errText += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(errText || `pbcopy exited with code ${code}`));
    });
    child.stdin.write(text, 'utf8');
    child.stdin.end();
  });
}

function runAppleScript(script) {
  return runExecFile('osascript', ['-e', script]);
}

function formatModifiers(modifiers = []) {
  const map = {
    command: 'command down',
    cmd: 'command down',
    shift: 'shift down',
    option: 'option down',
    alt: 'option down',
    control: 'control down',
    ctrl: 'control down',
  };
  const mapped = modifiers.map((m) => map[m.toLowerCase()]).filter(Boolean);
  return mapped.length ? ` using {${mapped.join(', ')}}` : '';
}

async function getFrontmostApp() {
  try {
    const { stdout } = await runAppleScript(
      'tell application "System Events" to get name of first application process whose frontmost is true'
    );
    return stdout || null;
  } catch {
    return null;
  }
}

function openChromeProfileUrl(profileDirectory, url) {
  const chromeBin = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const args = [`--profile-directory=${profileDirectory}`];
  if (url) args.push(url);
  const child = spawn(chromeBin, args, {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

async function activateChannel(channel, { openUrl = false } = {}) {
  if (!channel || !channel.appName) {
    throw new Error('无效的频道配置');
  }

  // Special handling for Google Chrome with a specific profile (e.g. Default / Profile 1)
  if (channel.appName === 'Google Chrome' && channel.profileDirectory) {
    if (openUrl) {
      openChromeProfileUrl(channel.profileDirectory, channel.url);
      await runExecFile('open', ['-a', 'Google Chrome']);
      return { activated: channel.appName, openedUrl: true };
    }

    // Try focusing an existing Gemini tab in Chrome first
    if (channel.url) {
      try {
        const host = new URL(channel.url).hostname;
        const script = `
          tell application "Google Chrome"
            activate
            repeat with w in windows
              set tabIdx to 0
              repeat with t in tabs of w
                set tabIdx to tabIdx + 1
                if (URL of t as string) contains "${host}" then
                  set active tab index of w to tabIdx
                  set index of w to 1
                  return "FOUND"
                end if
              end repeat
            end repeat
          end tell
          return "NOT_FOUND"
        `;
        const { stdout } = await runAppleScript(script);
        if (stdout === 'FOUND') {
          return { activated: channel.appName, openedUrl: false };
        }
      } catch {
        // Fall through to open in the specified Chrome profile
      }
    }

    // No existing tab found: open directly in the target Chrome profile
    openChromeProfileUrl(channel.profileDirectory, channel.url);
    await runExecFile('open', ['-a', 'Google Chrome']);
    return { activated: channel.appName, openedUrl: true };
  }

  if (channel.url && openUrl) {
    await runExecFile('open', ['-a', channel.appName, channel.url]);
    return { activated: channel.appName, openedUrl: true };
  }

  // Bring application to front
  await runExecFile('open', ['-a', channel.appName]);

  // If this channel is web-based, gently try to switch to an existing tab
  if (channel.url) {
    try {
      const host = new URL(channel.url).hostname;
      const safeApp = channel.appName.replace(/"/g, '\\"');
      const script = `
        tell application "${safeApp}"
          activate
          try
            repeat with w in windows
              set tabIdx to 0
              repeat with t in tabs of w
                set tabIdx to tabIdx + 1
                if (URL of t as string) contains "${host}" then
                  set active tab index of w to tabIdx
                  set index of w to 1
                  return "FOUND"
                end if
              end repeat
            end repeat
          end try
        end tell
        return "ACTIVATED"
      `;
      await runAppleScript(script);
    } catch {
      // Ignore if browser does not expose AppleScript tabs dictionary
    }
  }

  return { activated: channel.appName, openedUrl: false };
}

async function sendShortcut(shortcut) {
  if (!shortcut) throw new Error('未配置快捷键');
  const modClause = formatModifiers(shortcut.modifiers);

  let actionLine;
  if (typeof shortcut.keyCode === 'number') {
    actionLine = `key code ${shortcut.keyCode}${modClause}`;
  } else if (typeof shortcut.key === 'string' && shortcut.key.length > 0) {
    const lower = shortcut.key.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(ANSI_KEY_CODES, lower)) {
      actionLine = `key code ${ANSI_KEY_CODES[lower]}${modClause}`;
    } else {
      const escapedKey = shortcut.key.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      actionLine = `keystroke "${escapedKey}"${modClause}`;
    }
  } else {
    throw new Error('快捷键缺少 key 或 keyCode');
  }

  const script = `tell application "System Events" to ${actionLine}`;
  await runAppleScript(script);
}

async function scrollPage(direction = 'down') {
  const dir = direction === 'up' ? 'up' : 'down';
  if (fs.existsSync(SCROLL_BIN)) {
    await runExecFile(SCROLL_BIN, [dir]);
    return;
  }
  // Fallback: 116 = Page Up, 121 = Page Down
  const keyCode = dir === 'up' ? 116 : 121;
  await runAppleScript(`tell application "System Events" to key code ${keyCode}`);
}

async function injectText(text, { channel = null, autoSend = true } = {}) {
  if (!text || !text.trim()) {
    throw new Error('发送内容为空');
  }

  if (channel) {
    await activateChannel(channel);
    await sleep(220);
  }

  const previousClipboard = await readClipboard();

  await writeClipboard(text);
  await sleep(80);
  // key code 9 = physical 'V' key (works reliably under Chinese IME where keystroke "v" fails)
  await runAppleScript('tell application "System Events" to key code 9 using {command down}');

  if (autoSend) {
    await sleep(220);
    await runAppleScript('tell application "System Events" to key code 36');
  }

  // Restore original clipboard asynchronously after Electron/WebView finishes reading pasteboard
  if (previousClipboard !== null) {
    setTimeout(() => {
      writeClipboard(previousClipboard).catch(() => {});
    }, 850);
  }
}

async function captureScreenshotToFile(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  await runExecFile('screencapture', ['-x', filePath]);
  return filePath;
}

async function sendSavedScreenshot(filePath, { channel = null, caption = '', autoSend = true } = {}) {
  if (!fs.existsSync(filePath)) {
    throw new Error('截图已过期或不存在，请重新截屏');
  }

  const safePath = filePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  await runAppleScript(`set the clipboard to (read (POSIX file "${safePath}") as «class PNGf»)`);

  if (channel) {
    await activateChannel(channel);
    await sleep(300);
  } else {
    await sleep(140);
  }

  // Paste image via physical V key (key code 9)
  await runAppleScript('tell application "System Events" to key code 9 using {command down}');

  const trimmedCaption = String(caption || '').trim();
  if (trimmedCaption) {
    await sleep(420);
    await writeClipboard(trimmedCaption);
    await sleep(80);
    await runAppleScript('tell application "System Events" to key code 9 using {command down}');
  }

  if (autoSend) {
    await sleep(trimmedCaption ? 220 : 420);
    await runAppleScript('tell application "System Events" to key code 36');
  }
}

async function screenshotToAI(channel = null) {
  // Silent full-screen capture to clipboard
  await runExecFile('screencapture', ['-x', '-c']);

  if (channel) {
    await activateChannel(channel);
    await sleep(300);
  } else {
    await sleep(150);
  }

  // key code 9 = physical 'V' key
  await runAppleScript('tell application "System Events" to key code 9 using {command down}');
}

async function switchTask(channel, direction = 'next') {
  const dir = direction === 'prev' ? 'prev' : 'next';
  const currentFront = await getFrontmostApp();
  if (!currentFront || currentFront.toLowerCase() !== channel.appName.toLowerCase()) {
    await activateChannel(channel);
    await sleep(110);
  }

  // ChatGPT native sidebar task switcher (Option+Cmd+[ / ])
  if (channel.appName === 'ChatGPT') {
    const keyCode = dir === 'prev' ? 33 : 30;
    await runAppleScript(`tell application "System Events" to key code ${keyCode} using {option down, command down}`);
    return dir === 'prev' ? '上一任务' : '下一任务';
  }

  // Antigravity / Hermes / Chrome (Gemini): click previous/next sidebar task item via fast pruned AX helper
  if (fs.existsSync(SIDEBAR_SWITCH_BIN)) {
    try {
      const { stdout } = await runExecFile(SIDEBAR_SWITCH_BIN, [channel.appName, dir], 3000);
      if (stdout) return stdout;
    } catch {
      // Fall through to app-specific safe fallback
    }
  }

  // Google Chrome safe fallback (pure AppleScript tab switch — NEVER triggers global music hotkeys)
  if (channel.appName === 'Google Chrome') {
    const step = dir === 'prev' ? -1 : 1;
    await runAppleScript(`
      tell application "Google Chrome"
        if (count of windows) > 0 then
          set w to front window
          set c to count of tabs of w
          if c > 1 then
            set idx to (active tab index of w) + (${step})
            if idx < 1 then set idx to c
            if idx > c then set idx to 1
            set active tab index of w to idx
          end if
        end if
      end tell
    `);
    return dir === 'prev' ? '上一标签' : '下一标签';
  }

  const fallbackKey = dir === 'prev' ? 33 : 30;
  await runAppleScript(`tell application "System Events" to key code ${fallbackKey} using {option down, command down}`);
  return dir === 'prev' ? '上一任务' : '下一任务';
}

async function isChannelBusy(channel) {
  if (!channel || !channel.appName) return false;
  // Antigravity natively supports queuing follow-ups while generating
  if (channel.id === 'antigravity' || channel.appName === 'Antigravity') return false;
  if (!fs.existsSync(CHECK_BUSY_BIN)) return false;
  try {
    const { stdout } = await runExecFile(CHECK_BUSY_BIN, [channel.appName], 2500);
    return stdout === 'BUSY';
  } catch {
    return false;
  }
}

async function getChatGPTMode() {
  if (!fs.existsSync(CHATGPT_MODE_BIN)) return null;
  try {
    const { stdout } = await runExecFile(CHATGPT_MODE_BIN, ['status'], 3000);
    if (stdout === 'Codex' || stdout === 'GPT') return stdout;
  } catch {
    // ignore if ChatGPT not running or sidebar hidden
  }
  return null;
}

async function toggleChatGPTCodex(channel) {
  await activateChannel(channel);
  await sleep(160);

  if (fs.existsSync(CHATGPT_MODE_BIN)) {
    const { stdout } = await runExecFile(CHATGPT_MODE_BIN, [], 6000);
    if (stdout) {
      return stdout.toLowerCase().includes('codex') ? 'Codex' : 'GPT';
    }
  }

  const shortcut = channel.shortcuts?.toggle_codex_gpt || { key: 'b', modifiers: ['option', 'command'] };
  await sendShortcut(shortcut);
  return 'GPT';
}

async function checkAccessibility() {
  try {
    // Test actual AX API / keystroke trust rather than just reading frontmost app name
    await runExecFile('swift', ['-e', 'import ApplicationServices; exit(AXIsProcessTrusted() ? 0 : 1)'], 4000);
    return { granted: true };
  } catch (err) {
    return {
      granted: false,
      hint: '请在「系统设置 → 隐私与安全性 → 辅助功能」中勾选（或先关再开）「AI 遥控台」',
      error: err.message,
    };
  }
}

module.exports = {
  getFrontmostApp,
  activateChannel,
  sendShortcut,
  scrollPage,
  injectText,
  captureScreenshotToFile,
  sendSavedScreenshot,
  screenshotToAI,
  switchTask,
  isChannelBusy,
  getChatGPTMode,
  toggleChatGPTCodex,
  checkAccessibility,
};
