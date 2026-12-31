const crypto = require('crypto');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const i18n = require('./i18n');

// ==================== 密码哈希 ====================
// v2：显式加强 scrypt 参数（N=65536, r=8, p=1，maxmem 128MB），带 v2: 前缀；
// 旧格式（无前缀、默认参数）哈希仍可校验，登录成功后由调用方按
// needsPasswordRehash 用 rehashPassword 异步升级（不动 pwd_tag，与主站 myblog 对齐）。
const SCRYPT_V2_PARAMS = { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT_V2_PARAMS).toString('hex');
  return `v2:${salt}:${hash}`;
}

function needsPasswordRehash(stored) {
  return typeof stored === 'string' && !stored.startsWith('v2:');
}

function verifyPassword(password, stored) {
  try {
    if (typeof stored !== 'string') return false;
    const v2 = stored.startsWith('v2:');
    const [salt, hash] = (v2 ? stored.slice(3) : stored).split(':');
    if (!salt || !hash) return false;
    const test = crypto.scryptSync(password, salt, 64, v2 ? SCRYPT_V2_PARAMS : {}).toString('hex');
    return crypto.timingSafeEqual(
      Buffer.from(hash, 'hex'),
      Buffer.from(test, 'hex')
    );
  } catch (e) {
    return false;
  }
}

// ==================== 数据库初始化 ====================
function initUserTables(db) {
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_login DATETIME,
      pwd_tag TEXT
    )`);

    // 老库补列（ALTER 幂等：已存在时报错可忽略）
    db.run('ALTER TABLE users ADD COLUMN pwd_tag TEXT', () => {});

    // 单用户模型：老库里的 role 列没有意义，启动时自动移除（SQLite 3.35+ 支持 DROP COLUMN）
    db.all('PRAGMA table_info(users)', (err, cols) => {
      if (err || !cols) return;
      if (cols.some((c) => c.name === 'role')) {
        db.run('ALTER TABLE users DROP COLUMN role', (e) => {
          if (e) console.error('[users] 移除 role 列失败（可忽略，功能已不依赖）:', e.message);
        });
      }
    });

    db.run(`CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT,
      action TEXT NOT NULL,
      target TEXT,
      ip TEXT,
      user_agent TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    db.run(`CREATE INDEX IF NOT EXISTS idx_logs_created ON logs(created_at DESC)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_logs_user ON logs(user_id)`);
  });
}

// ==================== 用户 CRUD ====================
function findUserByUsername(db, username, callback) {
  db.get('SELECT * FROM users WHERE username = ?', [username], callback);
}

function findUserById(db, id, callback) {
  db.get('SELECT * FROM users WHERE id = ?', [id], callback);
}

function createUser(db, { username, password }, callback) {
  const hash = hashPassword(password);
  db.run(
    'INSERT INTO users (username, password_hash, pwd_tag) VALUES (?, ?, ?)',
    [username, hash, hash.slice(-8)],
    function (err) { callback(err, this ? this.lastID : null); }
  );
}

function updateUsername(db, id, username, callback) {
  db.run('UPDATE users SET username = ? WHERE id = ?', [username, id], callback);
}

// 仅升级哈希参数到 v2（重哈希不是改密：不改 pwd_tag，不会使其它会话失效）
function rehashPassword(db, id, newPassword, callback) {
  const hash = hashPassword(newPassword);
  db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id], (err) => callback(err));
}

function updatePassword(db, id, newPassword, callback) {
  const hash = hashPassword(newPassword);
  const tag = hash.slice(-8);
  // pwd_tag 用于让其它会话在改密后立即失效（authOnly 比对）；
  // 回调返回 tag，调用方同步当前会话，避免把自己也踢下线
  db.run('UPDATE users SET password_hash = ?, pwd_tag = ? WHERE id = ?',
    [hash, tag, id], (err) => callback(err, tag));
}

function updateLastLogin(db, id, callback) {
  db.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [id], callback);
}

// ==================== 日志 ====================
function writeLog(db, { userId, username, action, target, ip, userAgent }) {
  db.run(
    `INSERT INTO logs (user_id, username, action, target, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId || null, username || null, action, target || null, ip || null, userAgent || null]
  );
}

// 从请求对象生成日志中间件
function makeLogger(db) {
  return function logAction(req, action, target) {
    const user = req.session && req.session.user ? req.session.user : {};
    // 统一用 Express 的 req.ip：是否信任 XFF 由 TRUST_PROXY 决定
    const ip = req.ip || (req.socket && req.socket.remoteAddress) || '';
    writeLog(db, {
      userId: user.id,
      username: user.username,
      action,
      target,
      ip,
      userAgent: req.headers['user-agent'] || ''
    });
  };
}

// ==================== 统一错误页（风格对齐登录页）====================
function errorPage({ status = 500, title = '', message = '', backUrl = '/', backText = '', lang = 'zh' }) {
  const tr = (k) => i18n.t(lang, k);
  if (!title) title = tr('error.defaultTitle');
  if (!message) message = tr('error.defaultMsg');
  if (!backText) backText = tr('error.backHome');
  const subtitle = tr('error.subtitle');
  const backHome = tr('error.backHome');
  const htmlLang = lang === 'en' ? 'en' : 'zh-CN';
  const esc = (s) => String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  return `<!DOCTYPE html>
<html lang="${htmlLang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <script src="/js/page-theme.js"></script>
  <title>${esc(status)} · ${esc(title)}</title>
  <style>
    /* 仅参考 hmui.html 弹窗的圆角参数与 HarmonyOS 5 语义色（不是弹窗组件，仍是错误页）。
       跟随站点主题（同一 localStorage.theme；/js/page-theme.js 首帧前写入 data-theme）：
       light / dark 显式覆盖系统偏好，system 或脚本未生效时回退 prefers-color-scheme */
    :root {
      color-scheme: light;
      --hm-primary: #0a59f7;
      --hm-danger: #e84026;
      --hm-warning: #ed6f21;
      --hm-success: #64bb5c;
      --hm-text-primary: #182431;
      --hm-text-secondary: #66707a;
      --hm-bg-base: #f1f3f5;

      --err-bg: var(--hm-bg-base);
      --err-text: var(--hm-text-primary);
      --err-box-bg: rgba(245, 246, 248, 0.85);
      --err-box-shadow: 0 16px 48px rgba(0, 0, 0, 0.18), 0 2px 8px rgba(0, 0, 0, 0.06);
      --err-title: var(--hm-text-primary);
      --err-sub: var(--hm-text-secondary);
      --err-code: var(--hm-danger);
      --err-msg-bg: rgba(0, 0, 0, 0.04);
      --err-msg-text: var(--hm-text-secondary);
      --err-btn-primary-bg: var(--hm-primary);
      --err-btn-cancel-bg: var(--hm-bg-base);
      --err-btn-cancel-hover: color-mix(in srgb, var(--hm-text-primary) 8%, var(--hm-bg-base));
    }
    @media (prefers-color-scheme: dark) {
      :root {
        color-scheme: dark;
        --err-bg: #121212;
        --err-text: #e8e8e8;
        --err-box-bg: rgba(30, 30, 30, 0.85);
        --err-box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.3);
        --err-title: #f5f5f5;
        --err-sub: rgba(255, 255, 255, 0.6);
        --err-code: #ff6b57;
        --err-msg-bg: rgba(255, 255, 255, 0.06);
        --err-msg-text: rgba(255, 255, 255, 0.7);
        --err-btn-cancel-bg: rgba(255, 255, 255, 0.08);
        --err-btn-cancel-hover: rgba(255, 255, 255, 0.16);
      }
    }
    html[data-theme="light"] {
      color-scheme: light;
      --err-bg: var(--hm-bg-base);
      --err-text: var(--hm-text-primary);
      --err-box-bg: rgba(245, 246, 248, 0.85);
      --err-box-shadow: 0 16px 48px rgba(0, 0, 0, 0.18), 0 2px 8px rgba(0, 0, 0, 0.06);
      --err-title: var(--hm-text-primary);
      --err-sub: var(--hm-text-secondary);
      --err-code: var(--hm-danger);
      --err-msg-bg: rgba(0, 0, 0, 0.04);
      --err-msg-text: var(--hm-text-secondary);
      --err-btn-primary-bg: var(--hm-primary);
      --err-btn-cancel-bg: var(--hm-bg-base);
      --err-btn-cancel-hover: color-mix(in srgb, var(--hm-text-primary) 8%, var(--hm-bg-base));
    }
    html[data-theme="dark"] {
      color-scheme: dark;
      --err-bg: #121212;
      --err-text: #e8e8e8;
      --err-box-bg: rgba(30, 30, 30, 0.85);
      --err-box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.3);
      --err-title: #f5f5f5;
      --err-sub: rgba(255, 255, 255, 0.6);
      --err-code: #ff6b57;
      --err-msg-bg: rgba(255, 255, 255, 0.06);
      --err-msg-text: rgba(255, 255, 255, 0.7);
      --err-btn-cancel-bg: rgba(255, 255, 255, 0.08);
      --err-btn-cancel-hover: rgba(255, 255, 255, 0.16);
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'HarmonyOS Sans SC', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
      min-height: 100vh;
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--err-bg);
      color: var(--err-text);
      padding: 20px 16px;
      padding-left: max(16px, env(safe-area-inset-left));
      padding-right: max(16px, env(safe-area-inset-right));
      -webkit-font-smoothing: antialiased;
      transition: background 0.3s, color 0.3s;
    }
    .error-box {
      width: 100%;
      max-width: 340px;
      padding: 28px 24px 24px;
      background: var(--err-box-bg);
      -webkit-backdrop-filter: blur(24px) saturate(180%);
      backdrop-filter: blur(24px) saturate(180%);
      border-radius: 24px;
      box-shadow: var(--err-box-shadow);
      text-align: center;
      animation: card-in 320ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
      transition: background 0.3s, box-shadow 0.3s;
    }
    .error-code {
      font-size: 3rem;
      font-weight: 700;
      line-height: 1;
      letter-spacing: 0.02em;
      color: var(--err-code);
      margin-bottom: 12px;
    }
    .error-title {
      font-size: 20px;
      font-weight: 700;
      line-height: 1.3;
      color: var(--err-title);
      margin: 0 0 12px;
    }
    .error-subtitle {
      color: var(--err-sub);
      font-size: 13px;
      line-height: 1.6;
      margin: 0 0 20px;
    }
    .error-message {
      color: var(--err-msg-text);
      font-size: 15px;
      line-height: 1.6;
      margin: 0 0 24px;
      padding: 14px 16px;
      background: var(--err-msg-bg);
      border-radius: 14px;
      word-break: break-word;
      transition: background 0.3s, color 0.3s;
    }
    .error-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 46px;
      padding: 12px 14px;
      margin-bottom: 12px;
      border: none;
      border-radius: 23px;
      font-family: inherit;
      font-size: 16px;
      font-weight: 500;
      line-height: 1.2;
      text-align: center;
      text-decoration: none;
      cursor: pointer;
      transition: opacity 0.2s ease, transform 0.12s ease, background-color 0.2s ease;
      -webkit-tap-highlight-color: transparent;
    }
    .error-btn:last-child { margin-bottom: 0; }
    .error-btn:active { transform: scale(0.97); }
    .error-btn:focus-visible {
      outline: 2px solid var(--hm-text-primary);
      outline-offset: 2px;
    }
    .error-btn-primary {
      background: var(--err-btn-primary-bg);
      color: #ffffff;
    }
    .error-btn-primary:hover { opacity: 0.88; }
    .error-btn-secondary {
      background: var(--err-btn-cancel-bg);
      color: var(--hm-text-primary);
    }
    .error-btn-secondary:hover { background: var(--err-btn-cancel-hover); }

    @keyframes card-in {
      from { opacity: 0; transform: scale(0.92); }
      to   { opacity: 1; transform: scale(1); }
    }

    @media (max-width: 380px) {
      .error-box { padding: 24px 20px 20px; border-radius: 20px; }
      .error-title { font-size: 18px; }
      .error-code { font-size: 2.6rem; }
    }

    @media (prefers-reduced-motion: reduce) {
      .error-box, .error-btn { animation: none !important; transition: none !important; }
    }
  </style>
</head>
<body>
  <div class="error-box">
    <div class="error-code">${esc(status)}</div>
    <h1 class="error-title">${esc(title)}</h1>
    <p class="error-subtitle">${esc(subtitle)}</p>
    <div class="error-message">${esc(message)}</div>
    <a href="${esc(backUrl)}" class="error-btn error-btn-primary">${esc(backText)}</a>
    ${backUrl !== '/' ? '<a href="/" class="error-btn error-btn-secondary">' + esc(backHome) + '</a>' : ''}
  </div>
</body>
</html>`;
}

// ==================== 导出 ====================
module.exports = {
  hashPassword,
  verifyPassword,
  needsPasswordRehash,
  rehashPassword,
  initUserTables,
  findUserByUsername,
  findUserById,
  createUser,
  updateUsername,
  updatePassword,
  updateLastLogin,
  writeLog,
  makeLogger,
  errorPage
};