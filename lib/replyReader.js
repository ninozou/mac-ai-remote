const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const READ_REPLIES_BIN = path.join(__dirname, '..', 'bin', 'read-replies');

function readAntigravityReplies(limit = 5) {
  const brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
  if (!fs.existsSync(brainDir)) return [];

  let latestFile = null;
  let latestMtime = 0;

  for (const entry of fs.readdirSync(brainDir)) {
    const candidate = path.join(brainDir, entry, '.system_generated', 'logs', 'transcript.jsonl');
    try {
      const stat = fs.statSync(candidate);
      if (stat.mtimeMs > latestMtime) {
        latestMtime = stat.mtimeMs;
        latestFile = candidate;
      }
    } catch {
      // ignore missing transcript
    }
  }

  if (!latestFile) return [];

  const raw = fs.readFileSync(latestFile, 'utf8');
  const lines = raw.split('\n').filter(Boolean);
  const replies = [];

  for (let i = lines.length - 1; i >= 0 && replies.length < limit; i--) {
    try {
      const obj = JSON.parse(lines[i]);
      if (obj.type === 'PLANNER_RESPONSE' && typeof obj.content === 'string' && obj.content.trim()) {
        replies.push({
          text: obj.content.trim(),
          time: obj.created_at || null,
        });
      }
    } catch {
      // ignore malformed line
    }
  }

  // Return chronological order (oldest -> newest among the latest 5)
  return replies.reverse();
}

function readAxReplies(appName) {
  return new Promise((resolve) => {
    if (!fs.existsSync(READ_REPLIES_BIN)) return resolve([]);
    execFile(READ_REPLIES_BIN, [appName], { timeout: 4500 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      try {
        const parsed = JSON.parse(stdout.trim());
        if (Array.isArray(parsed)) {
          return resolve(parsed.slice(-5));
        }
      } catch {
        // ignore parse error
      }
      resolve([]);
    });
  });
}

async function getLatestReplies(channel) {
  if (!channel) return [];
  if (channel.id === 'antigravity' || channel.appName === 'Antigravity') {
    const fromTranscript = readAntigravityReplies(5);
    if (fromTranscript.length > 0) return fromTranscript;
  }
  return await readAxReplies(channel.appName);
}

module.exports = {
  getLatestReplies,
};
