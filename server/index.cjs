const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');

function loadEnvironmentFile() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || Object.hasOwn(process.env, match[1])) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '');
    }
    process.env[match[1]] = value;
  }
}
loadEnvironmentFile();
const express = require('express');
const initSqlJs = require('sql.js');
const { Server } = require('socket.io');
const supabaseSync = require('./supabase-sync.cjs');

const app = express();
const publicMode = process.argv.includes('--public') || process.env.NODE_ENV === 'production';
const developmentMode = process.argv.includes('--dev');
const publicDomain = 'arkadyyyy.ddns.net';
const capacitorOrigin = 'https://localhost';
const versionFile = path.resolve(process.cwd(), 'version.json');
const versionMetadata = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
const minimumAndroidVersionCode = Number(versionMetadata.files?.android?.versionCode);
if (!Number.isSafeInteger(minimumAndroidVersionCode) || minimumAndroidVersionCode < 1) {
  throw new Error('version.json must define a valid files.android.versionCode.');
}
const httpsPort = Number(process.env.HTTPS_PORT || 443);
const httpPort = Number(process.env.HTTP_PORT || 80);
const developmentPort = Number(process.env.PORT || 7777);
if (![httpPort, httpsPort].every((port) => Number.isInteger(port) && port >= 1 && port <= 65535) || httpPort === httpsPort) {
  throw new Error('HTTP_PORT and HTTPS_PORT must be different valid TCP ports.');
}
const dataRoot = path.resolve(process.env.MESSENGER_DATA_DIR || path.join(process.cwd(), 'data'));
const voiceRoot = path.join(dataRoot, 'voice');
const avatarRoot = path.join(dataRoot, 'avatars');
const databasePath = path.join(dataRoot, 'messenger.sqlite');
fs.mkdirSync(voiceRoot, { recursive: true });
fs.mkdirSync(avatarRoot, { recursive: true });

function authorityMatches(authority, expectedPort) {
  if (typeof authority !== 'string') return false;
  try {
    const parsed = new URL(`http://${authority}`);
    return parsed.hostname.toLowerCase() === publicDomain &&
      (parsed.port === '' || parsed.port === String(expectedPort));
  } catch {
    return false;
  }
}

let server;
let redirectServer;
let io;
if (publicMode) {
  const certificatePath = process.env.CERT_FULLCHAIN_PATH;
  const privateKeyPath = process.env.CERT_PRIVATE_KEY_PATH;
  if (!certificatePath || !privateKeyPath) {
    throw new Error('HTTPS certificate paths are required. Set CERT_FULLCHAIN_PATH and CERT_PRIVATE_KEY_PATH in .env.');
  }
  if (!fs.existsSync(certificatePath) || !fs.existsSync(privateKeyPath)) {
    throw new Error('The configured HTTPS certificate files were not found. Check CERT_FULLCHAIN_PATH and CERT_PRIVATE_KEY_PATH.');
  }
  const tlsOptions = {
    cert: fs.readFileSync(certificatePath),
    key: fs.readFileSync(privateKeyPath),
    minVersion: 'TLSv1.2',
  };
  server = https.createServer(tlsOptions, app);
  app.use((req, res, next) => {
    if (!authorityMatches(req.headers.host, httpsPort)) return res.status(421).send('This site is only available at https://arkadyyyy.ddns.net.');
    next();
  });
  io = new Server(server, {
    cors: {
      origin: [capacitorOrigin, `https://${publicDomain}`],
      credentials: true,
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      const validHost = authorityMatches(req.headers.host, httpsPort);
      // Браузер не отправляет Origin у same-origin GET-запросов polling-транспорта.
      if (!origin) return callback(null, validHost);
      try {
        const parsedOrigin = new URL(origin);
        const validOrigin = origin === capacitorOrigin || (
          parsedOrigin.protocol === 'https:' &&
          parsedOrigin.hostname.toLowerCase() === publicDomain &&
          (parsedOrigin.port === '' || parsedOrigin.port === String(httpsPort))
        );
        callback(null, validHost && validOrigin);
      } catch {
        callback(null, false);
      }
    },
  });
  redirectServer = http.createServer((req, res) => {
    if (!authorityMatches(req.headers.host, httpPort)) {
      res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8', 'Connection': 'close' });
      return res.end('This site is only available at arkadyyyy.ddns.net.');
    }
    const requestPath = typeof req.url === 'string' && req.url.startsWith('/') ? req.url : '/';
    const targetPort = httpsPort === 443 ? '' : `:${httpsPort}`;
    res.writeHead(308, { Location: `https://${publicDomain}${targetPort}${requestPath}`, 'Cache-Control': 'no-store' });
    res.end();
  });
} else {
  server = http.createServer(app);
  io = new Server(server, {
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (!origin) return callback(null, true);
      try {
        callback(null, new URL(origin).host === req.headers.host);
      } catch {
        callback(null, false);
      }
    },
  });
}

let db;

function persistDatabase() {
  const temporaryPath = `${databasePath}.tmp`;
  fs.writeFileSync(temporaryPath, Buffer.from(db.export()));
  fs.renameSync(temporaryPath, databasePath);
}

function createDatabaseAdapter(database) {
  const bindParameters = (values) => {
    if (values.length !== 1 || !values[0] || Array.isArray(values[0]) || typeof values[0] !== 'object') return values;
    return Object.fromEntries(Object.entries(values[0]).map(([key, value]) => [`@${key.replace(/^[@:$]/, '')}`, value]));
  };
  const statement = (sql) => ({
    get(...values) {
      const query = database.prepare(sql);
      try {
        query.bind(bindParameters(values));
        return query.step() ? query.getAsObject() : undefined;
      } finally {
        query.free();
      }
    },
    all(...values) {
      const query = database.prepare(sql);
      const rows = [];
      try {
        query.bind(bindParameters(values));
        while (query.step()) rows.push(query.getAsObject());
        return rows;
      } finally {
        query.free();
      }
    },
    run(...values) {
      const query = database.prepare(sql);
      try {
        query.bind(bindParameters(values));
        while (query.step()) {}
      } finally {
        query.free();
      }
      persistDatabase();
      return { changes: database.getRowsModified() };
    },
  });

  return {
    exec(sql) {
      database.exec(sql);
      persistDatabase();
    },
    prepare: statement,
    export() {
      return database.export();
    },
    close() {
      persistDatabase();
      database.close();
    },
  };
}

function startDatabase() {
  return initSqlJs({
    locateFile: (fileName) => path.join(path.dirname(require.resolve('sql.js')), fileName),
  }).then((SQL) => {
    const database = fs.existsSync(databasePath)
      ? new SQL.Database(new Uint8Array(fs.readFileSync(databasePath)))
      : new SQL.Database();
    db = createDatabaseAdapter(database);
    db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_file TEXT,
    avatar_mime TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    user_low TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_high TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE(user_low, user_high)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('text', 'voice')),
    text TEXT,
    audio_file TEXT,
    audio_mime TEXT,
    audio_duration REAL,
    reply_to_id TEXT,
    forwarded_from TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS messages_conversation_created
    ON messages(conversation_id, created_at);
  CREATE INDEX IF NOT EXISTS conversations_users ON conversations(user_low, user_high);
  CREATE TABLE IF NOT EXISTS conversation_settings (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    pinned INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT,
    PRIMARY KEY(user_id, conversation_id)
  );
  CREATE TABLE IF NOT EXISTS blocked_users (
    blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY(blocker_id, blocked_id),
    CHECK(blocker_id != blocked_id)
  );
  CREATE TABLE IF NOT EXISTS polls (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    options_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    option_index INTEGER NOT NULL,
    PRIMARY KEY(poll_id, user_id)
  );
`);
      const columnsFor = (tableName) => db.prepare(`PRAGMA table_info(${tableName})`).all().map((row) => row.name);
      if (!columnsFor('users').includes('avatar_file')) db.exec('ALTER TABLE users ADD COLUMN avatar_file TEXT');
      if (!columnsFor('users').includes('avatar_mime')) db.exec('ALTER TABLE users ADD COLUMN avatar_mime TEXT');
      if (!columnsFor('messages').includes('reply_to_id')) db.exec('ALTER TABLE messages ADD COLUMN reply_to_id TEXT');
      if (!columnsFor('messages').includes('forwarded_from')) db.exec('ALTER TABLE messages ADD COLUMN forwarded_from TEXT');
      db.exec('-- messenger-interactions-6');
      insertSession = db.prepare('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)');
      findSession = db.prepare(`
        SELECT users.id, users.username, users.avatar_file, sessions.expires_at
        FROM sessions JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ?
      `);
      findMemberConversation = db.prepare(`
        SELECT id FROM conversations
        WHERE id = ? AND (user_low = ? OR user_high = ?)
      `);
      findConversationUsers = db.prepare('SELECT user_low, user_high FROM conversations WHERE id = ?');
    });
  }

  let insertSession;
  let findSession;
  let findMemberConversation;
  let findConversationUsers;
const onlineCounts = new Map();
const activeCalls = new Map();

function acknowledgeCall(callback, error) {
  if (typeof callback === 'function') callback(error ? { error } : { ok: true });
}

function finishActiveCall(callId, reason, actorId = null) {
  const call = activeCalls.get(callId);
  if (!call) return;
  clearTimeout(call.timer);
  activeCalls.delete(callId);
  io.to(`user:${call.callerId}`).to(`user:${call.calleeId}`).emit('call:ended', {
    callId,
    reason,
    actorId,
  });
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getCookie(req, name) {
  const cookies = req.headers.cookie || '';
  for (const part of cookies.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(value.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function sessionUserFromToken(token) {
  if (!token) return null;
  const session = findSession.get(hashToken(token));
  if (!session) return null;
  if (session.expires_at <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    return null;
  }
  return { id: session.id, username: session.username, avatarFile: session.avatar_file };
}

function requireAuth(req, res, next) {
  const user = sessionUserFromToken(getCookie(req, 'niti_session'));
  if (!user) return res.status(401).json({ error: 'Войдите в аккаунт, чтобы продолжить.' });
  req.user = user;
  next();
}

function issueSession(res, user) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
  insertSession.run(hashToken(token), user.id, expiresAt);
  res.cookie('niti_session', token, {
    httpOnly: true,
    sameSite: publicMode ? 'none' : 'lax',
    secure: publicMode,
    path: '/',
    maxAge: expiresAt - Date.now(),
  });
  res.json({ user: publicAccount(user) });
}

function publicAccount(user) {
  return {
    id: user.id,
    username: user.username,
    avatarUrl: user.avatar_file ? `/api/avatar/${encodeURIComponent(user.id)}?file=${encodeURIComponent(user.avatar_file)}` : null,
  };
}

function publicMessage(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    kind: row.kind,
    text: row.text,
    audioDuration: row.audio_duration,
    createdAt: row.created_at,
    replyTo: row.reply_to_id ? {
      id: row.reply_to_id,
      senderId: row.reply_to_sender,
      kind: row.reply_to_kind,
      text: row.reply_to_text,
    } : null,
    forwardedFrom: row.forwarded_from || null,
  };
}

function usersBlocked(firstId, secondId) {
  return Boolean(db.prepare(`
    SELECT 1 AS blocked FROM blocked_users
    WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)
  `).get(firstId, secondId, secondId, firstId));
}

function restoreConversationForMembers(conversationId) {
  const members = findConversationUsers.get(conversationId);
  if (!members) return;
  const now = new Date().toISOString();
  for (const memberId of [members.user_low, members.user_high]) {
    db.prepare(`
      INSERT INTO conversation_settings(user_id, conversation_id, deleted_at)
      VALUES (?, ?, NULL)
      ON CONFLICT(user_id, conversation_id) DO UPDATE SET deleted_at = NULL
    `).run(memberId, conversationId);
  }
}

function pollPublic(row, userId) {
  const options = JSON.parse(row.options_json);
  const counts = db.prepare('SELECT option_index, COUNT(*) AS votes FROM poll_votes WHERE poll_id = ? GROUP BY option_index').all(row.id);
  const selected = db.prepare('SELECT option_index FROM poll_votes WHERE poll_id = ? AND user_id = ?').get(row.id, userId);
  const countByOption = new Map(counts.map((item) => [item.option_index, item.votes]));
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.creator_id,
    kind: 'poll',
    text: row.question,
    audioDuration: null,
    createdAt: row.created_at,
    replyTo: null,
    forwardedFrom: null,
    options: options.map((text, index) => ({ text, votes: countByOption.get(index) || 0 })),
    selectedOption: selected ? selected.option_index : null,
  };
}

function replyDetails(replyId, conversationId) {
  if (!replyId) return null;
  return db.prepare(`
    SELECT id, sender_id AS reply_to_sender, kind AS reply_to_kind, text AS reply_to_text
    FROM messages WHERE id = ? AND conversation_id = ?
  `).get(replyId, conversationId) || null;
}

function conversationMessages(conversationId, userId) {
  const messages = db.prepare(`
    SELECT m.id, m.conversation_id, m.sender_id, m.kind, m.text, m.audio_duration, m.created_at,
      m.reply_to_id, m.forwarded_from,
      reply.sender_id AS reply_to_sender, reply.kind AS reply_to_kind, reply.text AS reply_to_text
    FROM messages m LEFT JOIN messages reply ON reply.id = m.reply_to_id
    WHERE m.conversation_id = ? ORDER BY m.created_at DESC, m.rowid DESC LIMIT 100
  `).all(conversationId).reverse().map(publicMessage);
  const polls = db.prepare('SELECT * FROM polls WHERE conversation_id = ?').all(conversationId)
    .map((poll) => pollPublic(poll, userId));
  return [...messages, ...polls].sort((first, second) => first.createdAt.localeCompare(second.createdAt));
}

function messageForId(messageId, userId) {
  return db.prepare(`
    SELECT messages.*, conversations.user_low, conversations.user_high
    FROM messages JOIN conversations ON conversations.id = messages.conversation_id
    WHERE messages.id = ? AND (conversations.user_low = ? OR conversations.user_high = ?)
  `).get(messageId, userId, userId);
}

app.use((req, res, next) => {
  if (publicMode && !authorityMatches(req.headers.host, httpsPort)) {
    return res.status(421).send('This site is only available at https://arkadyyyy.ddns.net.');
  }
  const isTailnetIPv4 = net.isIPv4(req.hostname) &&
    req.hostname.startsWith('100.') &&
    Number(req.hostname.split('.')[1]) >= 64 &&
    Number(req.hostname.split('.')[1]) <= 127;
  if (developmentMode && !['localhost', '127.0.0.1', '::1'].includes(req.hostname) && !isTailnetIPv4) {
    return res.status(421).send('Development API is available only from this computer.');
  }
  next();
});

app.use((req, res, next) => {
  if (!publicMode) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  if (origin !== capacitorOrigin && origin !== `https://${publicDomain}`) {
    return res.status(403).json({ error: 'Недопустимый источник запроса.' });
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Niti-App-Version-Code');
    return res.sendStatus(204);
  }
  next();
});

app.use(express.json({ limit: '32kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

function readVersionInfo() {
  const data = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
  const files = {};
  for (const [key, file] of Object.entries(data.files || {})) {
    const relative = String(file.path || '').replace(/^[\\/]+/, '');
    const absolute = path.resolve(process.cwd(), 'site', relative);
    let size = 0;
    let exists = false;
    let cacheBust = '';
    try {
      const stat = fs.statSync(absolute);
      size = stat.size;
      exists = stat.isFile();
      // Versioned file names can be overwritten during a rebuild, so append the
      // modification time to defeat stale browser/CDN caches.
      cacheBust = '?v=' + Math.floor(stat.mtimeMs).toString(36);
    } catch {}
    files[key] = {
      ...file,
      url: '/' + relative.split(path.sep).join('/') + cacheBust,
      size,
      exists,
    };
  }
  return {
    version: data.version,
    released: data.released,
    channel: data.channel,
    summary: data.summary,
    notes: data.notes || [],
    files,
    releases: data.releases || [],
  };
}

app.get('/api/version', (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(readVersionInfo());
  } catch (error) {
    console.error('Version info error:', error.message);
    res.status(500).json({ error: 'Не удалось прочитать информацию о версии.' });
  }
});

app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/version' || req.path === '/reviews') return next();
  if (req.get('origin') !== capacitorOrigin) return next();

  const appVersionCode = Number(req.get('x-niti-app-version-code'));
  if (!Number.isSafeInteger(appVersionCode) || appVersionCode < minimumAndroidVersionCode) {
    res.set('Cache-Control', 'no-store');
    return res.status(426).json({
      error: `Эта версия Android-приложения устарела. Скачайте новую версию: https://${publicDomain}/download`,
      updateUrl: `https://${publicDomain}/download`,
    });
  }
  next();
});

const authAttempts = new Map();
function limitAuthAttempts(req, res, next) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (authAttempts.get(key) || []).filter((timestamp) => now - timestamp < 15 * 60 * 1000);
  if (recent.length >= 30) return res.status(429).json({ error: 'Слишком много попыток. Подождите 15 минут.' });
  recent.push(now);
  authAttempts.set(key, recent);
  if (authAttempts.size > 5000) {
    for (const [ip, timestamps] of authAttempts) {
      if (timestamps.every((timestamp) => now - timestamp >= 15 * 60 * 1000)) authAttempts.delete(ip);
    }
  }
  next();
}

app.post('/api/auth/register', limitAuthAttempts, (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
    return res.status(400).json({ error: 'Имя: 3–24 символа, только латинские буквы, цифры и _.' });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Пароль должен содержать от 8 до 128 символов.' });
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex');
  try {
    db.prepare('INSERT INTO users(id, username, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, username, salt, passwordHash, createdAt);
  } catch (error) {
    if (error && error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Такое имя уже занято. Выберите другое.' });
    }
    console.error('Account registration failed:', error);
    return res.status(500).json({ error: 'Не удалось создать аккаунт.' });
  }

  supabaseSync.profile({ id, username, avatar_file: null, created_at: createdAt });
  issueSession(res, { id, username });
});

app.post('/api/auth/login', limitAuthAttempts, (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = db.prepare('SELECT id, username, avatar_file, password_salt, password_hash FROM users WHERE username = ?').get(username);
  if (!user || password.length > 128) return res.status(401).json({ error: 'Неверное имя или пароль.' });

  const actualHash = crypto.scryptSync(password, user.password_salt, 64);
  const expectedHash = Buffer.from(user.password_hash, 'hex');
  if (actualHash.length !== expectedHash.length || !crypto.timingSafeEqual(actualHash, expectedHash)) {
    return res.status(401).json({ error: 'Неверное имя или пароль.' });
  }
  issueSession(res, user);
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT id, username, avatar_file FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: publicAccount(user) });
});
app.post('/api/auth/logout', (req, res) => {
  const token = getCookie(req, 'niti_session');
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  res.clearCookie('niti_session', { httpOnly: true, sameSite: publicMode ? 'none' : 'lax', secure: publicMode, path: '/' });
  res.json({ ok: true });
});


app.get('/api/blocks', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT blocked_id FROM blocked_users WHERE blocker_id = ?').all(req.user.id);
  res.json({ userIds: rows.map((row) => row.blocked_id) });
});

app.put('/api/users/:userId/block', requireAuth, (req, res) => {
  const targetId = req.params.userId;
  if (targetId === req.user.id) return res.status(400).json({ error: 'Нельзя заблокировать самого себя.' });
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(targetId)) return res.status(404).json({ error: 'Пользователь не найден.' });
  db.prepare('INSERT OR IGNORE INTO blocked_users(blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(req.user.id, targetId, new Date().toISOString());
  supabaseSync.block(req.user.id, targetId, true);
  res.json({ blocked: true });
});

app.delete('/api/users/:userId/block', requireAuth, (req, res) => {
  db.prepare('DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?').run(req.user.id, req.params.userId);
  supabaseSync.block(req.user.id, req.params.userId, false);
  res.json({ blocked: false });
});

app.delete('/api/conversations/:id', requireAuth, (req, res) => {
  if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) return res.status(404).json({ error: 'Беседа не найдена.' });
  db.prepare(`
    INSERT INTO conversation_settings(user_id, conversation_id, deleted_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, conversation_id) DO UPDATE SET deleted_at = excluded.deleted_at
  `).run(req.user.id, req.params.id, new Date().toISOString());
  supabaseSync.settings(req.user.id, req.params.id);
  res.json({ ok: true });
});

app.put('/api/conversations/:id/pin', requireAuth, (req, res) => {
  if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) return res.status(404).json({ error: 'Беседа не найдена.' });
  const pinned = req.body?.pinned === true;
  db.prepare(`
    INSERT INTO conversation_settings(user_id, conversation_id, pinned)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, conversation_id) DO UPDATE SET pinned = excluded.pinned
  `).run(req.user.id, req.params.id, pinned ? 1 : 0);
  supabaseSync.settings(req.user.id, req.params.id);
  res.json({ pinned });
});

app.get('/api/conversations/:id/polls', requireAuth, (req, res) => {
  if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) return res.status(404).json({ error: 'Беседа не найдена.' });
  res.json({ polls: db.prepare('SELECT * FROM polls WHERE conversation_id = ?').all(req.params.id).map((row) => pollPublic(row, req.user.id)) });
});

app.post('/api/conversations/:id/polls', requireAuth, (req, res) => {
  const members = findConversationUsers.get(req.params.id);
  if (!members) return res.status(404).json({ error: 'Беседа не найдена.' });
  const recipientId = members.user_low === req.user.id ? members.user_high : members.user_low;
  if (usersBlocked(req.user.id, recipientId)) return res.status(403).json({ error: 'Нельзя создать опрос: пользователь заблокирован.' });
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  const options = Array.isArray(req.body?.options) ? req.body.options.map((option) => typeof option === 'string' ? option.trim() : '') : [];
  if (!question || question.length > 240 || options.length < 2 || options.length > 10 ||
      options.some((option) => !option || option.length > 100) ||
      new Set(options.map((option) => option.toLocaleLowerCase())).size !== options.length) {
    return res.status(400).json({ error: 'Укажите вопрос и от 2 до 6 неповторяющихся вариантов ответа.' });
  }
  const row = {
    id: crypto.randomUUID(),
    conversation_id: req.params.id,
    creator_id: req.user.id,
    question,
    options_json: JSON.stringify(options),
    created_at: new Date().toISOString(),
  };
  db.prepare('INSERT INTO polls(id, conversation_id, creator_id, question, options_json, created_at) VALUES (@id, @conversation_id, @creator_id, @question, @options_json, @created_at)').run(row);
  restoreConversationForMembers(req.params.id);
  supabaseSync.poll(row);
  const poll = pollPublic(row, req.user.id);
  io.to(`user:${members.user_low}`).to(`user:${members.user_high}`).emit('message:new', poll);
  res.status(201).json({ poll });
});

app.post('/api/polls/:id/vote', requireAuth, (req, res) => {
  const poll = db.prepare('SELECT * FROM polls WHERE id = ?').get(req.params.id);
  if (!poll || !findMemberConversation.get(poll.conversation_id, req.user.id, req.user.id)) return res.status(404).json({ error: 'Опрос не найден.' });
  const members = findConversationUsers.get(poll.conversation_id);
  const recipientId = members.user_low === req.user.id ? members.user_high : members.user_low;
  if (usersBlocked(req.user.id, recipientId)) return res.status(403).json({ error: 'Нельзя голосовать: пользователь заблокирован.' });
  const optionIndex = req.body?.optionIndex;
  const options = JSON.parse(poll.options_json);
  if (optionIndex === null) {
    db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?').run(poll.id, req.user.id);
  } else {
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= options.length) return res.status(400).json({ error: 'Выберите вариант ответа из опроса.' });
    db.prepare(`
      INSERT INTO poll_votes(poll_id, user_id, option_index) VALUES (?, ?, ?)
      ON CONFLICT(poll_id, user_id) DO UPDATE SET option_index = excluded.option_index
    `).run(poll.id, req.user.id, optionIndex);
  }
  supabaseSync.vote(poll.id);
  const updated = pollPublic(poll, req.user.id);
  io.to(`user:${members.user_low}`).to(`user:${members.user_high}`).emit('poll:update', updated);
  res.json({ poll: updated });
});

app.post('/api/conversations/:id/forward', requireAuth, (req, res) => {
  const destination = findConversationUsers.get(req.params.id);
  if (!destination) return res.status(404).json({ error: 'Беседа не найдена.' });
  const recipientId = destination.user_low === req.user.id ? destination.user_high : destination.user_low;
  if (usersBlocked(req.user.id, recipientId)) return res.status(403).json({ error: 'Нельзя переслать сообщение: пользователь заблокирован.' });
  const original = messageForId(req.body?.messageId, req.user.id);
  if (!original || !['text', 'voice'].includes(original.kind)) return res.status(404).json({ error: 'Исходное сообщение не найдено или его нельзя переслать.' });
  const copy = {
    id: crypto.randomUUID(),
    conversation_id: req.params.id,
    sender_id: req.user.id,
    kind: original.kind,
    text: original.text,
    audio_file: original.audio_file,
    audio_mime: original.audio_mime,
    audio_duration: original.audio_duration,
    reply_to_id: null,
    forwarded_from: db.prepare('SELECT username FROM users WHERE id = ?').get(original.sender_id)?.username || 'пользователя',
    created_at: new Date().toISOString(),
  };
  db.prepare(`
    INSERT INTO messages(id, conversation_id, sender_id, kind, text, audio_file, audio_mime, audio_duration, reply_to_id, forwarded_from, created_at)
    VALUES (@id, @conversation_id, @sender_id, @kind, @text, @audio_file, @audio_mime, @audio_duration, @reply_to_id, @forwarded_from, @created_at)
  `).run(copy);
  restoreConversationForMembers(req.params.id);
  supabaseSync.message(copy);
  const publicItem = publicMessage(copy);
  io.to(`user:${destination.user_low}`).to(`user:${destination.user_high}`).emit('message:new', publicItem);
  res.status(201).json({ message: publicItem });
});

app.put('/api/auth/avatar', requireAuth, express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '3mb' }), (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: 'Выберите изображение аватара.' });
  const mime = (req.headers['content-type'] || '').split(';')[0].toLowerCase();
  const valid = mime === 'image/png'
    ? req.body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : mime === 'image/jpeg'
      ? req.body[0] === 0xff && req.body[1] === 0xd8 && req.body[2] === 0xff
      : req.body.subarray(0, 4).toString() === 'RIFF' && req.body.subarray(8, 12).toString() === 'WEBP';
  if (!valid) return res.status(415).json({ error: 'Файл не соответствует формату PNG, JPEG или WebP.' });
  const extension = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' }[mime];
  const filename = `${req.user.id}-${crypto.randomUUID()}${extension}`;
  const old = db.prepare('SELECT avatar_file FROM users WHERE id = ?').get(req.user.id)?.avatar_file;
  try {
    fs.writeFileSync(path.join(avatarRoot, filename), req.body, { flag: 'wx' });
    db.prepare('UPDATE users SET avatar_file = ?, avatar_mime = ? WHERE id = ?').run(filename, mime, req.user.id);
    if (old) {
      const oldPath = path.join(avatarRoot, path.basename(old));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
  } catch (error) {
    const newPath = path.join(avatarRoot, filename);
    if (fs.existsSync(newPath)) fs.unlinkSync(newPath);
    console.error('Avatar save failed:', error);
    return res.status(500).json({ error: 'Не удалось сохранить аватар.' });
  }
  const updated = db.prepare('SELECT id, username, avatar_file FROM users WHERE id = ?').get(req.user.id);
  supabaseSync.profileById(req.user.id);
  io.emit('profile:update', { user: publicAccount(updated) });
  res.json({ user: publicAccount(updated) });
});

app.delete('/api/auth/avatar', requireAuth, (req, res) => {
  const old = db.prepare('SELECT avatar_file FROM users WHERE id = ?').get(req.user.id)?.avatar_file;
  db.prepare('UPDATE users SET avatar_file = NULL, avatar_mime = NULL WHERE id = ?').run(req.user.id);
  if (old) {
    const oldPath = path.join(avatarRoot, path.basename(old));
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }
  const updated = db.prepare('SELECT id, username, avatar_file FROM users WHERE id = ?').get(req.user.id);
  supabaseSync.profileById(req.user.id);
  io.emit('profile:update', { user: publicAccount(updated) });
  res.json({ user: publicAccount(updated) });
});

app.get('/api/avatar/:userId', requireAuth, (req, res) => {
  const account = db.prepare('SELECT avatar_file, avatar_mime FROM users WHERE id = ?').get(req.params.userId);
  if (!account?.avatar_file) return res.status(404).json({ error: 'Аватар не найден.' });
  const filePath = path.join(avatarRoot, path.basename(account.avatar_file));
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Файл аватара отсутствует на сервере.' });
  res.type(account.avatar_mime);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  fs.createReadStream(filePath).pipe(res);
});

app.get('/api/people', requireAuth, (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (query.length < 2) return res.json({ people: [] });
  const people = db.prepare(`
    SELECT id, username, avatar_file FROM users
    WHERE id != ? AND username LIKE ? ESCAPE '\\'
    ORDER BY username COLLATE NOCASE LIMIT 20
  `).all(req.user.id, `%${query.replace(/[\\%_]/g, '\\$&')}%`);
  res.json({ people: people.map(publicAccount) });
});

app.get('/api/conversations', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT c.id, other.id AS person_id, other.username,
      other.avatar_file, m.id AS message_id, m.sender_id, m.kind, m.text, m.audio_duration, m.created_at AS message_created,
      COALESCE(settings.pinned, 0) AS is_pinned
    FROM conversations c
    JOIN users other ON other.id = CASE WHEN c.user_low = ? THEN c.user_high ELSE c.user_low END
    LEFT JOIN conversation_settings settings ON settings.conversation_id = c.id AND settings.user_id = ?
    LEFT JOIN messages m ON m.id = (
      SELECT latest.id FROM messages latest
      WHERE latest.conversation_id = c.id
      ORDER BY latest.created_at DESC, latest.rowid DESC LIMIT 1
    )
    WHERE (c.user_low = ? OR c.user_high = ?) AND COALESCE(settings.deleted_at, '') = ''
    ORDER BY is_pinned DESC, COALESCE(m.created_at, c.created_at) DESC
  `).all(req.user.id, req.user.id, req.user.id, req.user.id);
  res.json({
    conversations: rows.map((row) => ({
      id: row.id,
      person: publicAccount({ id: row.person_id, username: row.username, avatar_file: row.avatar_file }),
      pinned: Boolean(row.is_pinned),
      lastMessage: row.message_id ? {
        id: row.message_id,
        senderId: row.sender_id,
        kind: row.kind,
        text: row.text,
        audioDuration: row.audio_duration,
        createdAt: row.message_created,
      } : null,
    })),
  });
});

app.post('/api/conversations', requireAuth, (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const person = db.prepare('SELECT id, username FROM users WHERE username = ?').get(username);
  if (!person) return res.status(404).json({ error: 'Пользователь с таким именем не найден.' });
  if (person.id === req.user.id) return res.status(400).json({ error: 'Нельзя создать беседу с самим собой.' });
  if (usersBlocked(req.user.id, person.id)) return res.status(403).json({ error: 'Нельзя начать беседу: один из пользователей заблокировал другого.' });

  const [userLow, userHigh] = [req.user.id, person.id].sort();
  let conversation = db.prepare('SELECT * FROM conversations WHERE user_low = ? AND user_high = ?').get(userLow, userHigh);
  if (!conversation) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    db.prepare('INSERT INTO conversations(id, user_low, user_high, created_at) VALUES (?, ?, ?, ?)')
      .run(id, userLow, userHigh, createdAt);
    conversation = { id, user_low: userLow, user_high: userHigh, created_at: createdAt };
  }
  restoreConversationForMembers(conversation.id);
  supabaseSync.conversation(conversation);
  const result = { id: conversation.id, person: publicAccount(person), pinned: false };
  io.to(`user:${person.id}`).emit('conversation:new', result);
  io.to(`user:${req.user.id}`).emit('conversation:new', result);
  res.json({ conversation: result });
});

app.get('/api/conversations/:id/messages', requireAuth, (req, res) => {
  if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) {
    return res.status(404).json({ error: 'Беседа не найдена.' });
  }
  res.json({ messages: conversationMessages(req.params.id, req.user.id) });
});

app.post('/api/conversations/:id/messages', requireAuth, (req, res) => {
  if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) {
    return res.status(404).json({ error: 'Беседа не найдена.' });
  }
  const members = findConversationUsers.get(req.params.id);
  const recipientId = members.user_low === req.user.id ? members.user_high : members.user_low;
  if (usersBlocked(req.user.id, recipientId)) return res.status(403).json({ error: 'Нельзя отправить сообщение: пользователь заблокирован.' });
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 4000) return res.status(400).json({ error: 'Сообщение должно содержать от 1 до 4000 символов.' });

  const replyToId = typeof req.body?.replyToId === 'string' ? req.body.replyToId : null;
  const reply = replyDetails(replyToId, req.params.id);
  if (replyToId && !reply) return res.status(400).json({ error: 'Сообщение для ответа не найдено в этой беседе.' });
  const message = {
    id: crypto.randomUUID(),
    conversation_id: req.params.id,
    sender_id: req.user.id,
    reply_to_id: replyToId,
    reply_to_sender: reply?.reply_to_sender || null,
    reply_to_kind: reply?.reply_to_kind || null,
    reply_to_text: reply?.reply_to_text || null,
    forwarded_from: null,
    kind: 'text',
    text,
    audio_file: null,
    audio_mime: null,
    audio_duration: null,
    created_at: new Date().toISOString(),
  };
  db.prepare(`
    INSERT INTO messages(id, conversation_id, sender_id, kind, text, audio_file, audio_mime, audio_duration, reply_to_id, forwarded_from, created_at)
    VALUES (@id, @conversation_id, @sender_id, @kind, @text, @audio_file, @audio_mime, @audio_duration, @reply_to_id, @forwarded_from, @created_at)
  `).run(message);
  const publicItem = publicMessage(message);
  restoreConversationForMembers(req.params.id);
  supabaseSync.message(message);
  io.to(`user:${members.user_low}`).to(`user:${members.user_high}`).emit('message:new', publicItem);
  res.status(201).json({ message: publicItem });
});

app.post(
  '/api/conversations/:id/voice',
  requireAuth,
  express.raw({ type: ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg'], limit: '12mb' }),
  (req, res) => {
    if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) {
      return res.status(404).json({ error: 'Беседа не найдена.' });
    }
    const members = findConversationUsers.get(req.params.id);
    const recipientId = members.user_low === req.user.id ? members.user_high : members.user_low;
    if (usersBlocked(req.user.id, recipientId)) return res.status(403).json({ error: 'Нельзя отправить сообщение: пользователь заблокирован.' });
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'Не удалось получить аудиозапись.' });
    }
    const duration = Number(req.query.duration);
    if (!Number.isFinite(duration) || duration < 1 || duration > 180) {
      return res.status(400).json({ error: 'Голосовое сообщение должно длиться от 1 до 180 секунд.' });
    }
    const mime = (req.headers['content-type'] || '').split(';')[0].toLowerCase();
    const extensions = { 'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/wav': '.wav', 'audio/mpeg': '.mp3' };
    const extension = extensions[mime];
    if (!extension) return res.status(415).json({ error: 'Этот формат аудио не поддерживается.' });

    const audioFile = `${crypto.randomUUID()}${extension}`;
    const replyToId = typeof req.query.replyToId === 'string' ? req.query.replyToId : null;
    const reply = replyDetails(replyToId, req.params.id);
    if (replyToId && !reply) return res.status(400).json({ error: 'Сообщение для ответа не найдено в этой беседе.' });
    const message = {
      id: crypto.randomUUID(),
      conversation_id: req.params.id,
      sender_id: req.user.id,
      kind: 'voice',
      text: null,
      audio_file: audioFile,
      audio_mime: mime,
      reply_to_id: replyToId,
      reply_to_sender: reply?.reply_to_sender || null,
      reply_to_kind: reply?.reply_to_kind || null,
      reply_to_text: reply?.reply_to_text || null,
      forwarded_from: null,
      audio_duration: Math.round(duration),
      created_at: new Date().toISOString(),
    };
    try {
      fs.writeFileSync(path.join(voiceRoot, audioFile), req.body, { flag: 'wx' });
      db.prepare(`
        INSERT INTO messages(id, conversation_id, sender_id, kind, text, audio_file, audio_mime, audio_duration, reply_to_id, forwarded_from, created_at)
        VALUES (@id, @conversation_id, @sender_id, @kind, @text, @audio_file, @audio_mime, @audio_duration, @reply_to_id, @forwarded_from, @created_at)
      `).run(message);
    } catch (error) {
      const filePath = path.join(voiceRoot, audioFile);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      console.error('Voice message save failed:', error);
      return res.status(500).json({ error: 'Не удалось сохранить голосовое сообщение.' });
    }
    const publicItem = publicMessage(message);
    restoreConversationForMembers(req.params.id);
    supabaseSync.message(message);
    io.to(`user:${members.user_low}`).to(`user:${members.user_high}`).emit('message:new', publicItem);
    res.status(201).json({ message: publicItem });
  },
);

app.get('/api/voice/:messageId', requireAuth, (req, res) => {
  const message = messageForId(req.params.messageId, req.user.id);
  if (!message || message.kind !== 'voice') return res.status(404).json({ error: 'Голосовое сообщение не найдено.' });
  const filePath = path.join(voiceRoot, path.basename(message.audio_file));
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Аудиофайл не найден на сервере.' });
  res.type(message.audio_mime);
  res.setHeader('Cache-Control', 'private, no-store');
  fs.createReadStream(filePath).pipe(res);
});

io.use((socket, next) => {
  if (socket.handshake.headers.origin === capacitorOrigin) {
    const appVersionCode = Number(socket.handshake.auth?.appVersionCode);
    if (!Number.isSafeInteger(appVersionCode) || appVersionCode < minimumAndroidVersionCode) {
      return next(new Error('APP_UPDATE_REQUIRED'));
    }
  }
  const cookieHeader = socket.handshake.headers.cookie || '';
  const token = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith('niti_session='));
  let sessionToken = null;
  try {
    sessionToken = token ? decodeURIComponent(token.slice('niti_session='.length)) : null;
  } catch {
    return next(new Error('Некорректная сессия.'));
  }
  const user = sessionUserFromToken(sessionToken);
  if (!user) return next(new Error('Требуется вход в аккаунт.'));
  socket.data.user = user;
  next();
});
io.on('connection', (socket) => {
  const userId = socket.data.user.id;
  socket.join(`user:${userId}`);
  onlineCounts.set(userId, (onlineCounts.get(userId) || 0) + 1);
  socket.emit('presence:list', [...onlineCounts.keys()]);
  io.emit('presence:update', { userId, online: true });
  socket.on('call:start', (payload = {}, acknowledge) => {
    const { callId, conversationId, mode, offer } = payload;
    if (typeof callId !== 'string' || !/^[a-zA-Z0-9-]{8,80}$/.test(callId) ||
        typeof conversationId !== 'string' || conversationId.length > 100 ||
        !['audio', 'video'].includes(mode) || offer?.type !== 'offer' ||
        typeof offer.sdp !== 'string' || offer.sdp.length > 200000) {
      return acknowledgeCall(acknowledge, 'Некорректные данные звонка.');
    }
    const members = findConversationUsers.get(conversationId);
    if (!members || !findMemberConversation.get(conversationId, userId, userId)) {
      return acknowledgeCall(acknowledge, 'Беседа не найдена.');
    }
    const calleeId = members.user_low === userId ? members.user_high : members.user_low;
    if (usersBlocked(userId, calleeId)) {
      return acknowledgeCall(acknowledge, 'Звонок недоступен: пользователь заблокирован.');
    }
    const calleeSocketId = [...(io.sockets.adapter.rooms.get(`user:${calleeId}`) || [])][0];
    if (!calleeSocketId) {
      return acknowledgeCall(acknowledge, 'Собеседник сейчас не в сети.');
    }
    if ([...activeCalls.values()].some((call) => call.callerId === userId || call.calleeId === userId ||
        call.callerId === calleeId || call.calleeId === calleeId)) {
      return acknowledgeCall(acknowledge, 'Один из участников уже разговаривает.');
    }
    const call = { callId, conversationId, callerId: userId, calleeId, callerSocketId: socket.id, calleeSocketId, timer: null };
    activeCalls.set(callId, call);
    call.timer = setTimeout(() => finishActiveCall(callId, 'timeout'), 35000);
    call.timer.unref?.();
    io.to(calleeSocketId).emit('call:incoming', { callId, conversationId, callerId: userId, mode, offer });
    acknowledgeCall(acknowledge);
  });
  socket.on('call:answer', (payload = {}, acknowledge) => {
    const call = activeCalls.get(payload.callId);
    const answer = payload.answer;
    if (!call || call.calleeId !== userId || call.calleeSocketId !== socket.id || answer?.type !== 'answer' ||
        typeof answer.sdp !== 'string' || answer.sdp.length > 200000) {
      return acknowledgeCall(acknowledge, 'Звонок уже завершён или ответ некорректен.');
    }
    io.to(call.callerSocketId).emit('call:answer', { callId: call.callId, answer });
    acknowledgeCall(acknowledge);
  });
  socket.on('call:ice', (payload = {}) => {
    const call = activeCalls.get(payload.callId);
    const candidate = payload.candidate;
    if (!call || (call.callerId !== userId && call.calleeId !== userId) ||
        typeof candidate?.candidate !== 'string' || candidate.candidate.length > 5000) return;
    const recipientSocketId = call.callerId === userId ? call.calleeSocketId : call.callerSocketId;
    io.to(recipientSocketId).emit('call:ice', { callId: call.callId, candidate });
  });
  socket.on('call:decline', (payload = {}) => {
    const call = activeCalls.get(payload.callId);
    if (call?.calleeId === userId && call.calleeSocketId === socket.id) finishActiveCall(call.callId, 'rejected', userId);
  });
  socket.on('call:end', (payload = {}) => {
    const call = activeCalls.get(payload.callId);
    if (!call || (call.callerId !== userId && call.calleeId !== userId)) return;
    const reason = ['failed', 'disconnected'].includes(payload.reason) ? payload.reason : 'ended';
    finishActiveCall(call.callId, reason, userId);
  });
  socket.on('disconnect', () => {
    for (const call of activeCalls.values()) {
      if (call.callerSocketId === socket.id || call.calleeSocketId === socket.id) {
        finishActiveCall(call.callId, 'disconnected', userId);
      }
    }
    const count = (onlineCounts.get(userId) || 1) - 1;
    if (count <= 0) {
      onlineCounts.delete(userId);
      io.emit('presence:update', { userId, online: false });
    } else {
      onlineCounts.set(userId, count);
    }
  });
});

const siteRoot = path.resolve(process.cwd(), 'site');
app.get(['/test-supabase', '/test-supabase/', '/app', '/app/'], (_req, res) => {
  res.sendStatus(404);
});
app.get(['/download', '/download/'], (_req, res) => {
  res.sendFile(path.join(siteRoot, 'download.html'));
});

// --- отзывы на сайте ------------------------------------------------
const reviewsFile = path.join(dataRoot, 'reviews.json');
const REVIEW_MAX_LEN = 2000;
const REVIEW_MAX_COUNT = 200;

function readReviews() {
  try {
    const data = JSON.parse(fs.readFileSync(reviewsFile, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeReviews(reviews) {
  fs.writeFileSync(reviewsFile, JSON.stringify(reviews, null, 2), 'utf8');
}

function sanitizeReview(body, ip) {
  if (!body || typeof body !== 'object') return null;
  const text = String(body.text || '').trim();
  if (!text) return null;
  const rating = Number(body.rating);
  const ratingValid = Number.isInteger(rating) && rating >= 1 && rating <= 5;
  const name = String(body.name || '').trim().slice(0, 100);
  return {
    name,
    rating: ratingValid ? rating : 0,
    text: text.slice(0, REVIEW_MAX_LEN),
    ip: String(ip || ''),
    time: new Date().toISOString(),
  };
}

app.get(['/review', '/review/'], (_req, res) => {
  res.sendFile(path.join(siteRoot, 'review.html'));
});

app.get('/api/reviews', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ reviews: readReviews().slice(0, REVIEW_MAX_COUNT) });
});

app.post('/api/reviews', (_req, res) => {
  try {
    const review = sanitizeReview(_req.body, _req.ip);
    if (!review) return res.status(400).json({ error: 'Введите текст отзыва.' });
    const reviews = readReviews();
    review.id = new Date().toISOString().slice(0, 10) + '-' + Math.floor(Math.random() * 1e6).toString(36);
    writeReviews([review, ...reviews].slice(0, REVIEW_MAX_COUNT));
    return res.json({ ok: true });
  } catch (error) {
    console.error('Reviews write error:', error);
    return res.status(500).json({ error: 'Не удалось сохранить отзыв.' });
  }
});
app.use('/downloads', express.static(path.join(siteRoot, 'downloads'), {
  maxAge: '1h',
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.apk')) res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    if (filePath.endsWith('.exe')) res.setHeader('Content-Type', 'application/octet-stream');
    // Installer names are reused between rebuilds; always revalidate so users
    // never receive an old cached build.
    if (filePath.endsWith('.exe') || filePath.endsWith('.apk')) res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
  },
}));

const distRoot = path.resolve(process.cwd(), 'dist');
if (!process.argv.includes('--dev') && fs.existsSync(distRoot)) {
  app.use(express.static(distRoot));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distRoot, 'index.html'));
  });
}

app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Файл слишком большой (максимум 12 МБ).' });
  if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректные данные запроса.' });
  console.error('Unhandled request error:', error);
  res.status(500).json({ error: 'Внутренняя ошибка сервера.' });
});

function listen(target, portNumber, label) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      target.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      target.off('error', onError);
      resolve();
    };
    target.once('error', onError);
    target.once('listening', onListening);
    target.listen(portNumber, publicMode ? '0.0.0.0' : '127.0.0.1');
    target.on('error', (error) => console.error(`${label} server error:`, error.message));
  });
}

startDatabase().then(async () => {
  supabaseSync.init({ db, avatarRoot, voiceRoot });
  console.log(`Supabase mirror: ${supabaseSync.enabled ? 'enabled' : 'disabled (check .env)'}`);
  if (supabaseSync.enabled) supabaseSync.syncAll();
  if (publicMode) {
    await listen(server, httpsPort, 'HTTPS');
    await listen(redirectServer, httpPort, 'HTTP redirect');
    console.log(`Messenger available only at https://${publicDomain} (HTTP redirects to HTTPS).`);
    console.log('Listening on TCP ports 80 and 443.');
  } else {
    await listen(server, developmentPort, 'Development');
    console.log(`Messenger development API listening on TCP port ${developmentPort}`);
  }
  console.log(`Persistent data directory: ${dataRoot}`);
}).catch((error) => {
  console.error('Could not start messenger:', error.message);
  if (io) {
    io.close(() => {
      if (redirectServer?.listening) redirectServer.close();
      if (db) db.close();
      process.exitCode = 1;
    });
  } else {
    if (db) db.close();
    process.exitCode = 1;
  }
});

function shutdown() {
  io.close(() => {
    if (redirectServer?.listening) redirectServer.close();
    if (db) db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
