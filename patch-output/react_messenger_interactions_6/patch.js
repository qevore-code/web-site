import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const patchId = 'react_messenger_interactions_6';
const paths = {
  server: path.join(root, 'server', 'index.cjs'),
  api: path.join(root, 'src', 'lib', 'api.ts'),
  dashboard: path.join(root, 'src', 'Dashboard.tsx'),
  styles: path.join(root, 'src', 'messenger.css'),
};

function replaceOnce(source, target, replacement, label) {
  const candidates = target.includes('\n') ? [target, target.replace(/\n/g, '\r\n')] : [target];
  const matches = candidates
    .map((candidate) => ({ candidate, index: source.indexOf(candidate) }))
    .filter((match) => match.index !== -1);
  if (matches.length !== 1) throw new Error(`Expected exactly one matching section in ${label}; no files were changed.`);
  const { candidate, index } = matches[0];
  if (source.indexOf(candidate, index + candidate.length) !== -1) {
    throw new Error(`Expected exactly one matching section in ${label}; no files were changed.`);
  }
  const eol = candidate.includes('\r\n') ? '\r\n' : '\n';
  return source.slice(0, index) + replacement.replace(/\n/g, eol) + source.slice(index + candidate.length);
}

function prepareChanges() {
  for (const [label, filePath] of Object.entries(paths)) {
    if (!fs.existsSync(filePath)) throw new Error(`Required project file was not found: ${label}. No files were changed.`);
  }

  let server = fs.readFileSync(paths.server, 'utf8');
  let api = fs.readFileSync(paths.api, 'utf8');
  let dashboard = fs.readFileSync(paths.dashboard, 'utf8');
  let styles = fs.readFileSync(paths.styles, 'utf8');
  if (server.includes('messenger-interactions-6') || dashboard.includes('niti-context-menu')) {
    throw new Error('Messenger interactions patch is already installed.');
  }
  if (!server.includes("CREATE TABLE IF NOT EXISTS messages (") || !server.includes("app.get('/api/conversations/:id/messages'") ||
      !dashboard.includes("className=\"niti-messages\"") || !api.includes("sendVoice: async")) {
    throw new Error('The project files do not match the expected messenger version. No files were changed.');
  }

  server = replaceOnce(
    server,
    "const voiceRoot = path.join(dataRoot, 'voice');\nconst databasePath",
    "const voiceRoot = path.join(dataRoot, 'voice');\nconst avatarRoot = path.join(dataRoot, 'avatars');\nconst databasePath",
    'server data paths',
  );
  server = replaceOnce(
    server,
    "fs.mkdirSync(voiceRoot, { recursive: true });",
    "fs.mkdirSync(voiceRoot, { recursive: true });\nfs.mkdirSync(avatarRoot, { recursive: true });",
    'server data directories',
  );
  server = replaceOnce(
    server,
    "    password_hash TEXT NOT NULL,\n    created_at TEXT NOT NULL",
    "    password_hash TEXT NOT NULL,\n    avatar_file TEXT,\n    avatar_mime TEXT,\n    created_at TEXT NOT NULL",
    'users schema',
  );
  server = replaceOnce(
    server,
    "    audio_duration REAL,\n    created_at TEXT NOT NULL\n  );",
    "    audio_duration REAL,\n    reply_to_id TEXT,\n    forwarded_from TEXT,\n    created_at TEXT NOT NULL\n  );",
    'messages schema',
  );
  server = replaceOnce(
    server,
    "  CREATE INDEX IF NOT EXISTS conversations_users ON conversations(user_low, user_high);\n`);",
    `  CREATE INDEX IF NOT EXISTS conversations_users ON conversations(user_low, user_high);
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
\`);
      const columnsFor = (tableName) => db.prepare(\`PRAGMA table_info(\${tableName})\`).all().map((row) => row.name);
      if (!columnsFor('users').includes('avatar_file')) db.exec('ALTER TABLE users ADD COLUMN avatar_file TEXT');
      if (!columnsFor('users').includes('avatar_mime')) db.exec('ALTER TABLE users ADD COLUMN avatar_mime TEXT');
      if (!columnsFor('messages').includes('reply_to_id')) db.exec('ALTER TABLE messages ADD COLUMN reply_to_id TEXT');
      if (!columnsFor('messages').includes('forwarded_from')) db.exec('ALTER TABLE messages ADD COLUMN forwarded_from TEXT');
      db.exec('-- messenger-interactions-6');`,
    'messenger interaction tables',
  );
  server = replaceOnce(
    server,
    "        SELECT users.id, users.username, sessions.expires_at",
    "        SELECT users.id, users.username, users.avatar_file, sessions.expires_at",
    'session user fields',
  );
  server = replaceOnce(
    server,
    "  return { id: session.id, username: session.username };",
    "  return { id: session.id, username: session.username, avatarFile: session.avatar_file };",
    'session user account',
  );
  server = replaceOnce(
    server,
    "function publicMessage(row) {\n  return {\n    id: row.id,\n    conversationId: row.conversation_id,\n    senderId: row.sender_id,\n    kind: row.kind,\n    text: row.text,\n    audioDuration: row.audio_duration,\n    createdAt: row.created_at,\n  };\n}",
    `function publicAccount(user) {
  return {
    id: user.id,
    username: user.username,
    avatarUrl: user.avatar_file ? \`/api/avatar/\${encodeURIComponent(user.id)}?file=\${encodeURIComponent(user.avatar_file)}\` : null,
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
  return Boolean(db.prepare(\`
    SELECT 1 AS blocked FROM blocked_users
    WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)
  \`).get(firstId, secondId, secondId, firstId));
}

function restoreConversationForMembers(conversationId) {
  const members = findConversationUsers.get(conversationId);
  if (!members) return;
  const now = new Date().toISOString();
  for (const memberId of [members.user_low, members.user_high]) {
    db.prepare(\`
      INSERT INTO conversation_settings(user_id, conversation_id, deleted_at)
      VALUES (?, ?, NULL)
      ON CONFLICT(user_id, conversation_id) DO UPDATE SET deleted_at = NULL
    \`).run(memberId, conversationId);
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
  return db.prepare(\`
    SELECT id, sender_id AS reply_to_sender, kind AS reply_to_kind, text AS reply_to_text
    FROM messages WHERE id = ? AND conversation_id = ?
  \`).get(replyId, conversationId) || null;
}

function conversationMessages(conversationId, userId) {
  const messages = db.prepare(\`
    SELECT m.id, m.conversation_id, m.sender_id, m.kind, m.text, m.audio_duration, m.created_at,
      m.reply_to_id, m.forwarded_from,
      reply.sender_id AS reply_to_sender, reply.kind AS reply_to_kind, reply.text AS reply_to_text
    FROM messages m LEFT JOIN messages reply ON reply.id = m.reply_to_id
    WHERE m.conversation_id = ? ORDER BY m.created_at DESC, m.rowid DESC LIMIT 100
  \`).all(conversationId).reverse().map(publicMessage);
  const polls = db.prepare('SELECT * FROM polls WHERE conversation_id = ?').all(conversationId)
    .map((poll) => pollPublic(poll, userId));
  return [...messages, ...polls].sort((first, second) => first.createdAt.localeCompare(second.createdAt));
}`,
    'public account and message helpers',
  );
  server = replaceOnce(
    server,
    "  res.json({ user: { id: user.id, username: user.username } });",
    "  res.json({ user: publicAccount(user) });",
    'session account response',
  );
  server = replaceOnce(
    server,
    "app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));",
    "app.get('/api/auth/me', requireAuth, (req, res) => {\n  const user = db.prepare('SELECT id, username, avatar_file FROM users WHERE id = ?').get(req.user.id);\n  res.json({ user: publicAccount(user) });\n});",
    'current account response',
  );
  server = replaceOnce(
    server,
    "const user = db.prepare('SELECT id, username, password_salt, password_hash FROM users WHERE username = ?').get(username);",
    "const user = db.prepare('SELECT id, username, avatar_file, password_salt, password_hash FROM users WHERE username = ?').get(username);",
    'login avatar field',
  );
  server = replaceOnce(
    server,
    "    SELECT id, username FROM users\n    WHERE id != ? AND username LIKE ? ESCAPE '\\\\'",
    "    SELECT id, username, avatar_file FROM users\n    WHERE id != ? AND username LIKE ? ESCAPE '\\\\'",
    'people avatar fields',
  );
  server = replaceOnce(
    server,
    "  res.json({ people });",
    "  res.json({ people: people.map(publicAccount) });",
    'people accounts response',
  );
  server = replaceOnce(
    server,
    "      m.id AS message_id, m.sender_id, m.kind, m.text, m.audio_duration, m.created_at AS message_created",
    "      other.avatar_file, m.id AS message_id, m.sender_id, m.kind, m.text, m.audio_duration, m.created_at AS message_created,\n      COALESCE(settings.pinned, 0) AS is_pinned",
    'conversation fields',
  );
  server = replaceOnce(
    server,
    "    LEFT JOIN messages m ON m.id = (\n      SELECT latest.id FROM messages latest",
    "    LEFT JOIN conversation_settings settings ON settings.conversation_id = c.id AND settings.user_id = ?\n    LEFT JOIN messages m ON m.id = (\n      SELECT latest.id FROM messages latest",
    'conversation settings join',
  );
  server = replaceOnce(
    server,
    "    WHERE c.user_low = ? OR c.user_high = ?\n    ORDER BY COALESCE(m.created_at, c.created_at) DESC\n  `).all(req.user.id, req.user.id, req.user.id);",
    "    WHERE (c.user_low = ? OR c.user_high = ?) AND COALESCE(settings.deleted_at, '') = ''\n    ORDER BY is_pinned DESC, COALESCE(m.created_at, c.created_at) DESC\n  `).all(req.user.id, req.user.id, req.user.id, req.user.id);",
    'conversation filter and order',
  );
  server = replaceOnce(
    server,
    "      person: { id: row.person_id, username: row.username },",
    "      person: publicAccount({ id: row.person_id, username: row.username, avatar_file: row.avatar_file }),\n      pinned: Boolean(row.is_pinned),",
    'conversation response account',
  );
  server = replaceOnce(
    server,
    "  if (person.id === req.user.id) return res.status(400).json({ error: 'Нельзя создать беседу с самим собой.' });",
    "  if (person.id === req.user.id) return res.status(400).json({ error: 'Нельзя создать беседу с самим собой.' });\n  if (usersBlocked(req.user.id, person.id)) return res.status(403).json({ error: 'Нельзя начать беседу: один из пользователей заблокировал другого.' });",
    'conversation block guard',
  );
  server = replaceOnce(
    server,
    "  const result = { id: conversation.id, person: { id: person.id, username: person.username } };",
    "  restoreConversationForMembers(conversation.id);\n  const result = { id: conversation.id, person: publicAccount(person), pinned: false };",
    'conversation create response',
  );
  server = replaceOnce(
    server,
    "  const messages = db.prepare(`\n    SELECT id, conversation_id, sender_id, kind, text, audio_duration, created_at\n    FROM messages WHERE conversation_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100\n  `).all(req.params.id).reverse();\n  res.json({ messages: messages.map(publicMessage) });",
    "  res.json({ messages: conversationMessages(req.params.id, req.user.id) });",
    'conversation timeline response',
  );
  server = replaceOnce(
    server,
    "  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';\n  if (!text || text.length > 4000)",
    "  const members = findConversationUsers.get(req.params.id);\n  const recipientId = members.user_low === req.user.id ? members.user_high : members.user_low;\n  if (usersBlocked(req.user.id, recipientId)) return res.status(403).json({ error: 'Нельзя отправить сообщение: пользователь заблокирован.' });\n  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';\n  if (!text || text.length > 4000)",
    'message block guard',
  );
  server = replaceOnce(
    server,
    "  const message = {\n    id: crypto.randomUUID(),\n    conversation_id: req.params.id,\n    sender_id: req.user.id,\n    kind: 'text',",
    "  const replyToId = typeof req.body?.replyToId === 'string' ? req.body.replyToId : null;\n  const reply = replyDetails(replyToId, req.params.id);\n  if (replyToId && !reply) return res.status(400).json({ error: 'Сообщение для ответа не найдено в этой беседе.' });\n  const message = {\n    id: crypto.randomUUID(),\n    conversation_id: req.params.id,\n    sender_id: req.user.id,\n    reply_to_id: replyToId,\n    reply_to_sender: reply?.reply_to_sender || null,\n    reply_to_kind: reply?.reply_to_kind || null,\n    reply_to_text: reply?.reply_to_text || null,\n    forwarded_from: null,\n    kind: 'text',",
    'message reply metadata',
  );
  server = replaceOnce(
    server,
    "    INSERT INTO messages(id, conversation_id, sender_id, kind, text, audio_file, audio_mime, audio_duration, created_at)\n    VALUES (@id, @conversation_id, @sender_id, @kind, @text, @audio_file, @audio_mime, @audio_duration, @created_at)",
    "    INSERT INTO messages(id, conversation_id, sender_id, kind, text, audio_file, audio_mime, audio_duration, reply_to_id, forwarded_from, created_at)\n    VALUES (@id, @conversation_id, @sender_id, @kind, @text, @audio_file, @audio_mime, @audio_duration, @reply_to_id, @forwarded_from, @created_at)",
    'message insert metadata',
  );
  server = replaceOnce(
    server,
    "  const publicItem = publicMessage(message);\n  const members = findConversationUsers.get(req.params.id);\n  io.to(`user:${members.user_low}`).to(`user:${members.user_high}`).emit('message:new', publicItem);",
    "  const publicItem = publicMessage(message);\n  restoreConversationForMembers(req.params.id);\n  io.to(`user:${members.user_low}`).to(`user:${members.user_high}`).emit('message:new', publicItem);",
    'message restore hidden chats',
  );
  server = replaceOnce(
    server,
    "    if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) {\n      return res.status(404).json({ error: 'Беседа не найдена.' });\n    }\n    if (!Buffer.isBuffer(req.body)",
    "    if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) {\n      return res.status(404).json({ error: 'Беседа не найдена.' });\n    }\n    const members = findConversationUsers.get(req.params.id);\n    const recipientId = members.user_low === req.user.id ? members.user_high : members.user_low;\n    if (usersBlocked(req.user.id, recipientId)) return res.status(403).json({ error: 'Нельзя отправить сообщение: пользователь заблокирован.' });\n    if (!Buffer.isBuffer(req.body)",
    'voice block guard',
  );
  server = replaceOnce(
    server,
    "    const audioFile = `${crypto.randomUUID()}${extension}`;\n    const message = {",
    "    const audioFile = `${crypto.randomUUID()}${extension}`;\n    const replyToId = typeof req.query.replyToId === 'string' ? req.query.replyToId : null;\n    const reply = replyDetails(replyToId, req.params.id);\n    if (replyToId && !reply) return res.status(400).json({ error: 'Сообщение для ответа не найдено в этой беседе.' });\n    const message = {",
    'voice reply validation',
  );
  server = replaceOnce(
    server,
    "      audio_file: audioFile,\n      audio_mime: mime,",
    "      audio_file: audioFile,\n      audio_mime: mime,\n      reply_to_id: replyToId,\n      reply_to_sender: reply?.reply_to_sender || null,\n      reply_to_kind: reply?.reply_to_kind || null,\n      reply_to_text: reply?.reply_to_text || null,\n      forwarded_from: null,",
    'voice reply metadata',
  );
  server = replaceOnce(
    server,
    "        INSERT INTO messages(id, conversation_id, sender_id, kind, text, audio_file, audio_mime, audio_duration, created_at)\n        VALUES (@id, @conversation_id, @sender_id, @kind, @text, @audio_file, @audio_mime, @audio_duration, @created_at)",
    "        INSERT INTO messages(id, conversation_id, sender_id, kind, text, audio_file, audio_mime, audio_duration, reply_to_id, forwarded_from, created_at)\n        VALUES (@id, @conversation_id, @sender_id, @kind, @text, @audio_file, @audio_mime, @audio_duration, @reply_to_id, @forwarded_from, @created_at)",
    'voice insert metadata',
  );
  server = replaceOnce(
    server,
    "    const publicItem = publicMessage(message);\n    const members = findConversationUsers.get(req.params.id);\n    io.to(`user:${members.user_low}`).to(`user:${members.user_high}`).emit('message:new', publicItem);",
    "    const publicItem = publicMessage(message);\n    restoreConversationForMembers(req.params.id);\n    io.to(`user:${members.user_low}`).to(`user:${members.user_high}`).emit('message:new', publicItem);",
    'voice restore hidden chats',
  );

  const extraRoutes = `
app.get('/api/blocks', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT blocked_id FROM blocked_users WHERE blocker_id = ?').all(req.user.id);
  res.json({ userIds: rows.map((row) => row.blocked_id) });
});

app.put('/api/users/:userId/block', requireAuth, (req, res) => {
  const targetId = req.params.userId;
  if (targetId === req.user.id) return res.status(400).json({ error: 'Нельзя заблокировать самого себя.' });
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(targetId)) return res.status(404).json({ error: 'Пользователь не найден.' });
  db.prepare('INSERT OR IGNORE INTO blocked_users(blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(req.user.id, targetId, new Date().toISOString());
  res.json({ blocked: true });
});

app.delete('/api/users/:userId/block', requireAuth, (req, res) => {
  db.prepare('DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?').run(req.user.id, req.params.userId);
  res.json({ blocked: false });
});

app.delete('/api/conversations/:id', requireAuth, (req, res) => {
  if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) return res.status(404).json({ error: 'Беседа не найдена.' });
  db.prepare(\`
    INSERT INTO conversation_settings(user_id, conversation_id, deleted_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, conversation_id) DO UPDATE SET deleted_at = excluded.deleted_at
  \`).run(req.user.id, req.params.id, new Date().toISOString());
  res.json({ ok: true });
});

app.put('/api/conversations/:id/pin', requireAuth, (req, res) => {
  if (!findMemberConversation.get(req.params.id, req.user.id, req.user.id)) return res.status(404).json({ error: 'Беседа не найдена.' });
  const pinned = req.body?.pinned === true;
  db.prepare(\`
    INSERT INTO conversation_settings(user_id, conversation_id, pinned)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, conversation_id) DO UPDATE SET pinned = excluded.pinned
  \`).run(req.user.id, req.params.id, pinned ? 1 : 0);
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
  const poll = pollPublic(row, req.user.id);
  io.to(\`user:\${members.user_low}\`).to(\`user:\${members.user_high}\`).emit('message:new', poll);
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
    db.prepare(\`
      INSERT INTO poll_votes(poll_id, user_id, option_index) VALUES (?, ?, ?)
      ON CONFLICT(poll_id, user_id) DO UPDATE SET option_index = excluded.option_index
    \`).run(poll.id, req.user.id, optionIndex);
  }
  const updated = pollPublic(poll, req.user.id);
  io.to(\`user:\${members.user_low}\`).to(\`user:\${members.user_high}\`).emit('poll:update', updated);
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
  db.prepare(\`
    INSERT INTO messages(id, conversation_id, sender_id, kind, text, audio_file, audio_mime, audio_duration, reply_to_id, forwarded_from, created_at)
    VALUES (@id, @conversation_id, @sender_id, @kind, @text, @audio_file, @audio_mime, @audio_duration, @reply_to_id, @forwarded_from, @created_at)
  \`).run(copy);
  restoreConversationForMembers(req.params.id);
  const publicItem = publicMessage(copy);
  io.to(\`user:\${destination.user_low}\`).to(\`user:\${destination.user_high}\`).emit('message:new', publicItem);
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
  const filename = \`\${req.user.id}-\${crypto.randomUUID()}\${extension}\`;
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

`;
  server = replaceOnce(server, "app.get('/api/people', requireAuth, (req, res) => {", `${extraRoutes}app.get('/api/people', requireAuth, (req, res) => {`, 'interaction API routes');

  api = replaceOnce(
    api,
    "  username: string;\n}",
    "  username: string;\n  avatarUrl?: string | null;\n}",
    'account avatar type',
  );
  api = replaceOnce(
    api,
    "  kind: 'text' | 'voice';\n  text: string | null;\n  audioDuration: number | null;\n  createdAt: string;",
    `  kind: 'text' | 'voice' | 'poll';
  text: string | null;
  audioDuration: number | null;
  createdAt: string;
  replyTo: { id: string; senderId: string; kind: 'text' | 'voice'; text: string | null } | null;
  forwardedFrom: string | null;
  options?: Array<{ text: string; votes: number }>;
  selectedOption?: number | null;`,
    'message interaction types',
  );
  api = replaceOnce(
    api,
    "  lastMessage: Pick<Message, 'id' | 'senderId' | 'kind' | 'text' | 'audioDuration' | 'createdAt'> | null;",
    "  lastMessage: Pick<Message, 'id' | 'senderId' | 'kind' | 'text' | 'audioDuration' | 'createdAt'> | null;\n  pinned?: boolean;",
    'conversation pin type',
  );
  api = replaceOnce(
    api,
    "  messages: (id: string) => request<{ messages: Message[] }>(`/api/conversations/${encodeURIComponent(id)}/messages`),\n  sendMessage: (id: string, text: string) => request<{ message: Message }>(`/api/conversations/${encodeURIComponent(id)}/messages`, {\n    method: 'POST', body: JSON.stringify({ text }),\n  }),",
    `  messages: (id: string) => request<{ messages: Message[] }>(\`/api/conversations/\${encodeURIComponent(id)}/messages\`),
  sendMessage: (id: string, text: string, replyToId?: string) => request<{ message: Message }>(\`/api/conversations/\${encodeURIComponent(id)}/messages\`, {
    method: 'POST', body: JSON.stringify({ text, replyToId }),
  }),
  polls: (id: string) => request<{ polls: Message[] }>(\`/api/conversations/\${encodeURIComponent(id)}/polls\`),
  createPoll: (id: string, question: string, options: string[]) => request<{ poll: Message }>(\`/api/conversations/\${encodeURIComponent(id)}/polls\`, {
    method: 'POST', body: JSON.stringify({ question, options }),
  }),
  votePoll: (id: string, optionIndex: number | null) => request<{ poll: Message }>(\`/api/polls/\${encodeURIComponent(id)}/vote\`, {
    method: 'POST', body: JSON.stringify({ optionIndex }),
  }),
  forwardMessage: (conversationId: string, messageId: string) => request<{ message: Message }>(\`/api/conversations/\${encodeURIComponent(conversationId)}/forward\`, {
    method: 'POST', body: JSON.stringify({ messageId }),
  }),
  setPinned: (id: string, pinned: boolean) => request<{ pinned: boolean }>(\`/api/conversations/\${encodeURIComponent(id)}/pin\`, {
    method: 'PUT', body: JSON.stringify({ pinned }),
  }),
  deleteConversation: (id: string) => request<{ ok: true }>(\`/api/conversations/\${encodeURIComponent(id)}\`, { method: 'DELETE' }),
  blocks: () => request<{ userIds: string[] }>('/api/blocks'),
  setBlocked: (userId: string, blocked: boolean) => request<{ blocked: boolean }>(\`/api/users/\${encodeURIComponent(userId)}/block\`, { method: blocked ? 'PUT' : 'DELETE' }),
  uploadAvatar: async (file: File) => request<{ user: Account }>('/api/auth/avatar', { method: 'PUT', headers: { 'Content-Type': file.type }, body: file }),
  removeAvatar: () => request<{ user: Account }>('/api/auth/avatar', { method: 'DELETE' }),`,
    'interaction API methods',
  );
  api = replaceOnce(
    api,
    "  sendVoice: async (id: string, blob: Blob, duration: number) => {\n    const response = await fetch(`/api/conversations/${encodeURIComponent(id)}/voice?duration=${duration}`, {",
    "  sendVoice: async (id: string, blob: Blob, duration: number, replyToId?: string) => {\n    const params = new URLSearchParams({ duration: String(duration) });\n    if (replyToId) params.set('replyToId', replyToId);\n    const response = await fetch(`/api/conversations/${encodeURIComponent(id)}/voice?${params.toString()}`, {",
    'voice reply API',
  );

  dashboard = replaceOnce(
    dashboard,
    "function messagePreview(message: Conversation['lastMessage']): string {",
    `interface MenuState {
  x: number;
  y: number;
  kind: 'message' | 'canvas' | 'chat';
  conversationId: string;
  messageId?: string;
}

function Avatar({ account, className = '', online = false }: { account: Account; className?: string; online?: boolean }) {
  return <span className={\`niti-avatar \${className}\`}>{account.avatarUrl ? <img src={account.avatarUrl} alt="" /> : account.username.slice(0, 1).toUpperCase()}{online && <i className="niti-online" />}</span>;
}

function messagePreview(message: Conversation['lastMessage']): string {`,
    'dashboard utilities',
  );
  dashboard = replaceOnce(
    dashboard,
    "const Dashboard: React.FC<DashboardProps> = ({ user, onLogout }) => {\n  const [conversations, setConversations] = useState<Conversation[]>([]);",
    `const Dashboard: React.FC<DashboardProps> = ({ user, onLogout }) => {
  const [currentUser, setCurrentUser] = useState(user);
  const [conversations, setConversations] = useState<Conversation[]>([]);`,
    'dashboard profile state',
  );
  dashboard = replaceOnce(
    dashboard,
    "  const [isLoggingOut, setIsLoggingOut] = useState(false);\n  const activeChatIdRef",
    `  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<MenuState | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [modal, setModal] = useState<'poll' | 'forward' | 'profile' | null>(null);
  const [profileTarget, setProfileTarget] = useState<Account | null>(null);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>([]);
  const [forwardMessageId, setForwardMessageId] = useState('');
  const [isSavingAction, setIsSavingAction] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const activeChatIdRef`,
    'dashboard interaction states',
  );
  dashboard = replaceOnce(
    dashboard,
    "    const refresh = async () => {\n      try {\n        const result = await api.conversations();",
    "    const refresh = async () => {\n      try {\n        const [result, blockResult, profileResult] = await Promise.all([api.conversations(), api.blocks(), api.me()]);",
    'dashboard initial refresh',
  );
  dashboard = replaceOnce(
    dashboard,
    "        setConversations(result.conversations);\n        setActiveChatId((current) => current && result.conversations.some((item) => item.id === current)",
    "        setConversations(result.conversations);\n        setBlockedUserIds(blockResult.userIds);\n        setCurrentUser(profileResult.user);\n        setActiveChatId((current) => current && result.conversations.some((item) => item.id === current)",
    'dashboard initial refresh data',
  );
  dashboard = replaceOnce(
    dashboard,
    "    socket.on('message:new', (message: Message) => {\n      if (!active || message.conversationId !== activeChatIdRef.current) return;\n      setMessages((current) => mergeMessages(current, [message]));\n    });",
    "    socket.on('message:new', (message: Message) => {\n      if (!active || message.conversationId !== activeChatIdRef.current) return;\n      setMessages((current) => mergeMessages(current, [message]));\n    });\n    socket.on('poll:update', (poll: Message) => {\n      if (!active || poll.conversationId !== activeChatIdRef.current) return;\n      setMessages((current) => mergeMessages(current, [poll]));\n    });\n    socket.on('profile:update', ({ user: updated }: { user: Account }) => {\n      if (!active) return;\n      setConversations((items) => items.map((item) => item.person.id === updated.id ? { ...item, person: updated } : item));\n      if (updated.id === user.id) setCurrentUser(updated);\n    });",
    'dashboard realtime interactions',
  );
  dashboard = replaceOnce(
    dashboard,
    "        const result = await api.messages(activeChatId);\n        if (active) {\n          setMessages((current) => mergeMessages(current, result.messages));",
    "        const [result, pollResult] = await Promise.all([api.messages(activeChatId), api.polls(activeChatId)]);\n        if (active) {\n          setMessages((current) => mergeMessages(current, [...result.messages, ...pollResult.polls]));",
    'dashboard timeline refresh',
  );
  dashboard = replaceOnce(
    dashboard,
    "      const result = await api.sendMessage(activeChat.id, text);",
    "      const result = await api.sendMessage(activeChat.id, text, replyTo?.id);",
    'dashboard reply send',
  );
  dashboard = replaceOnce(
    dashboard,
    "      setDraft('');\n      void loadConversations()",
    "      setDraft('');\n      setReplyTo(null);\n      void loadConversations()",
    'clear reply after sending',
  );
  dashboard = replaceOnce(
    dashboard,
    "        api.sendVoice(recordingChatRef.current, blob, duration)",
    "        api.sendVoice(recordingChatRef.current, blob, duration, replyTo?.id)",
    'voice reply send',
  );
  dashboard = replaceOnce(
    dashboard,
    "            setMessages((current) => mergeMessages(current, [message]));\n            return loadConversations();",
    "            setMessages((current) => mergeMessages(current, [message]));\n            setReplyTo(null);\n            return loadConversations();",
    'clear voice reply',
  );
  dashboard = replaceOnce(
    dashboard,
    "  const handleLogout = async () => {",
    `      const showMenu = (event: React.MouseEvent | React.KeyboardEvent, menu: Omit<MenuState, 'x' | 'y'>) => {
    event.preventDefault();
      const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
      const x = 'clientX' in event && event.clientX ? event.clientX : bounds.left;
      const y = 'clientY' in event && event.clientY ? event.clientY : bounds.bottom;
      setContextMenu({ ...menu, x: Math.max(8, Math.min(x, window.innerWidth - 235)), y: Math.max(8, Math.min(y, window.innerHeight - 260)) });
  };

  useEffect(() => {
    if (!contextMenu) return undefined;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setContextMenu(null); };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !contextMenuRef.current?.contains(event.target)) setContextMenu(null);
    };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', outside);
    return () => {
      window.removeEventListener('keydown', close);
      window.removeEventListener('pointerdown', outside);
    };
  }, [contextMenu]);

  const runAction = async (action: () => Promise<void>) => {
    setIsSavingAction(true);
    setError('');
    try {
      await action();
      setContextMenu(null);
      setModal(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось выполнить действие.');
    } finally {
      setIsSavingAction(false);
    }
  };

  const deleteChat = (conversationId: string) => runAction(async () => {
    await api.deleteConversation(conversationId);
    setConversations((items) => items.filter((item) => item.id !== conversationId));
    if (activeChatId === conversationId) {
      const next = conversations.find((item) => item.id !== conversationId);
      setActiveChatId(next?.id || '');
    }
  });

  const togglePin = (conversation: Conversation) => runAction(async () => {
    const result = await api.setPinned(conversation.id, !conversation.pinned);
    setConversations((items) => items.map((item) => item.id === conversation.id ? { ...item, pinned: result.pinned } : item)
      .sort((first, second) => Number(Boolean(second.pinned)) - Number(Boolean(first.pinned))));
  });

  const toggleBlock = (person: Account) => runAction(async () => {
    const blocked = blockedUserIds.includes(person.id);
    const result = await api.setBlocked(person.id, !blocked);
    setBlockedUserIds((ids) => result.blocked ? [...new Set([...ids, person.id])] : ids.filter((id) => id !== person.id));
    setNotice(result.blocked ? \`Пользователь \${person.username} заблокирован.\` : \`Блокировка \${person.username} снята.\`);
  });

  const createPoll = () => {
    if (!activeChat) return;
    const options = pollOptions.map((option) => option.trim()).filter(Boolean);
    void runAction(async () => {
      const result = await api.createPoll(activeChat.id, pollQuestion.trim(), options);
      setMessages((current) => mergeMessages(current, [result.poll]));
      setPollQuestion('');
      setPollOptions([]);
      await loadConversations();
    });
  };

  const vote = (poll: Message, optionIndex: number) => {
    void runAction(async () => {
      const result = await api.votePoll(poll.id, poll.selectedOption === optionIndex ? null : optionIndex);
      setMessages((current) => mergeMessages(current, [result.poll]));
    });
  };

  const forward = (conversationId: string) => {
    void runAction(async () => {
      const result = await api.forwardMessage(conversationId, forwardMessageId);
      if (conversationId === activeChatId) setMessages((current) => mergeMessages(current, [result.message]));
      await loadConversations();
    });
  };

  const updateAvatar = (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setError('Выберите PNG, JPEG или WebP размером до 3 МБ.');
      return;
    }
    void runAction(async () => {
      const result = await api.uploadAvatar(file);
      setCurrentUser(result.user);
      setProfileTarget(result.user);
      setModal('profile');
    });
  };

  const removeAvatar = () => {
    void runAction(async () => {
      const result = await api.removeAvatar();
      setCurrentUser(result.user);
      setProfileTarget(result.user);
    });
  };

  const handleLogout = async () => {`,
    'dashboard action handlers',
  );
  dashboard = replaceOnce(
    dashboard,
    "          {visibleConversations.map((conversation) => (\n            <button className={`niti-chat-item ${conversation.id === activeChatId ? 'niti-chat-active' : ''}`} key={conversation.id} type=\"button\" onClick={() => setActiveChatId(conversation.id)}>\n              <span className=\"niti-avatar\">{conversation.person.username.slice(0, 1).toUpperCase()}<i className={onlineUsers.includes(conversation.person.id) ? 'niti-online' : ''} /></span>",
    `          {visibleConversations.map((conversation) => (
            <button className={\`niti-chat-item \${conversation.id === activeChatId ? 'niti-chat-active' : ''}\`} key={conversation.id} type="button" onClick={() => setActiveChatId(conversation.id)} onContextMenu={(event) => showMenu(event, { kind: 'chat', conversationId: conversation.id })} onKeyDown={(event) => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) showMenu(event, { kind: 'chat', conversationId: conversation.id }); }}>
              <Avatar account={conversation.person} online={onlineUsers.includes(conversation.person.id)} />`,
    'conversation context menu and avatars',
  );
  dashboard = replaceOnce(
    dashboard,
    "                <span className=\"niti-avatar\">{person.username.slice(0, 1).toUpperCase()}</span>",
    "                <Avatar account={person} />",
    'search result avatars',
  );
  dashboard = replaceOnce(
    dashboard,
    "              {conversation.lastMessage && <time>{new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(conversation.lastMessage.createdAt))}</time>}",
    "              {conversation.pinned && <span className=\"niti-pin-mark\" aria-label=\"Чат закреплён\">◆</span>}\n              {conversation.lastMessage && <time>{new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(conversation.lastMessage.createdAt))}</time>}",
    'pin indicator',
  );
  dashboard = replaceOnce(
    dashboard,
    "        <div className=\"niti-account\">\n          <button className=\"niti-account-main\" type=\"button\" onClick={() => setShowProfile((shown) => !shown)} aria-expanded={showProfile}>\n            <span className=\"niti-avatar niti-avatar-self\">{user.username.slice(0, 1).toUpperCase()}</span>\n            <span><strong>{user.username}</strong><small>Ваш аккаунт</small></span><span className=\"niti-account-more\">···</span>\n          </button>\n          {showProfile && <div className=\"niti-account-menu\"><span>Вы вошли как <strong>{user.username}</strong></span><button type=\"button\" disabled={isLoggingOut} onClick={() => void handleLogout()}>{isLoggingOut ? 'Выходим…' : 'Выйти из аккаунта'}</button></div>}\n        </div>",
    `        <div className="niti-account">
          <button className="niti-account-main" type="button" onClick={() => setShowProfile((shown) => !shown)} aria-expanded={showProfile}>
            <Avatar account={currentUser} className="niti-avatar-self" />
            <span><strong>{currentUser.username}</strong><small>Ваш аккаунт</small></span><span className="niti-account-more">···</span>
          </button>
          {showProfile && <div className="niti-account-menu"><span>Вы вошли как <strong>{currentUser.username}</strong></span>
            <button type="button" onClick={() => { setProfileTarget(currentUser); setModal('profile'); setShowProfile(false); }}>Мой профиль</button>
            <button type="button" onClick={() => avatarInputRef.current?.click()}>Сменить аватар</button>
            {currentUser.avatarUrl && <button type="button" onClick={removeAvatar}>Удалить аватар</button>}
            <button type="button" disabled={isLoggingOut} onClick={() => void handleLogout()}>{isLoggingOut ? 'Выходим…' : 'Выйти из аккаунта'}</button>
          </div>}
          <input ref={avatarInputRef} className="niti-visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { updateAvatar(event.target.files?.[0]); event.currentTarget.value = ''; }} />
        </div>`,
    'account profile and avatar UI',
  );
  dashboard = replaceOnce(
    dashboard,
    "            <header className=\"niti-chat-header\">\n              <span className=\"niti-avatar\">{activeChat.person.username.slice(0, 1).toUpperCase()}<i className={onlineUsers.includes(activeChat.person.id) ? 'niti-online' : ''} /></span>\n              <span><strong>{activeChat.person.username}</strong><small>{onlineUsers.includes(activeChat.person.id) ? 'В сети' : 'Личные сообщения'}</small></span>\n            </header>\n            <div className=\"niti-messages\" aria-live=\"polite\">",
    `            <header className="niti-chat-header" onContextMenu={(event) => showMenu(event, { kind: 'chat', conversationId: activeChat.id })}>
              <Avatar account={activeChat.person} online={onlineUsers.includes(activeChat.person.id)} />
              <span><strong>{activeChat.person.username}</strong><small>{blockedUserIds.includes(activeChat.person.id) ? 'Пользователь заблокирован' : onlineUsers.includes(activeChat.person.id) ? 'В сети' : 'Личные сообщения'}</small></span>
            </header>
            <div className="niti-messages" aria-live="polite" onContextMenu={(event) => {
              if ((event.target as HTMLElement).closest('.niti-message')) return;
              showMenu(event, { kind: 'canvas', conversationId: activeChat.id });
            }}>`,
    'chat header and empty-area context menu',
  );
  dashboard = replaceOnce(
    dashboard,
    "              <div className=\"niti-welcome\"><span className=\"niti-avatar niti-avatar-large\">{activeChat.person.username.slice(0, 1).toUpperCase()}</span><h1>{activeChat.person.username}</h1><p>Это ваша личная беседа. Здесь видите сообщения только вы и ваш собеседник.</p></div>",
    "              <div className=\"niti-welcome\" onContextMenu={(event) => showMenu(event, { kind: 'chat', conversationId: activeChat.id })}><Avatar account={activeChat.person} className=\"niti-avatar-large\" /><h1>{activeChat.person.username}</h1><p>Это ваша личная беседа. Здесь видите сообщения только вы и ваш собеседник.</p></div>",
    'chat profile header',
  );
  dashboard = replaceOnce(
    dashboard,
    "                <article className={`niti-message ${message.senderId === user.id ? 'niti-message-mine' : ''}`} key={message.id}>\n                  <span className=\"niti-avatar niti-message-avatar\">{message.senderId === user.id ? user.username.slice(0, 1).toUpperCase() : activeChat.person.username.slice(0, 1).toUpperCase()}</span>\n                  <div className=\"niti-message-body\"><div className=\"niti-message-meta\"><strong>{message.senderId === user.id ? user.username : activeChat.person.username}</strong><time>{new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(message.createdAt))}</time></div>\n                    {message.kind === 'voice'\n                      ? <div className=\"niti-voice\"><audio controls preload=\"none\" src={voiceUrl(message.id)} aria-label=\"Голосовое сообщение\" /><span>{message.audioDuration ?? 0} сек.</span></div>\n                      : <p>{message.text}</p>}\n                  </div>\n                </article>",
    `                <article tabIndex={0} className={\`niti-message \${message.senderId === currentUser.id ? 'niti-message-mine' : ''} \${message.kind === 'poll' ? 'niti-message-poll' : ''}\`} key={message.id} onContextMenu={(event) => showMenu(event, { kind: 'message', conversationId: activeChat.id, messageId: message.id })} onKeyDown={(event) => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) showMenu(event, { kind: 'message', conversationId: activeChat.id, messageId: message.id }); }}>
                  <Avatar account={message.senderId === currentUser.id ? currentUser : activeChat.person} className="niti-message-avatar" />
                  <div className="niti-message-body">
                    {message.forwardedFrom && <small className="niti-forward-label">Переслано от {message.forwardedFrom}</small>}
                    <div className="niti-message-meta"><strong>{message.senderId === currentUser.id ? currentUser.username : activeChat.person.username}</strong><time>{new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(message.createdAt))}</time></div>
                    {message.replyTo && <div className="niti-reply-preview"><strong>{message.replyTo.senderId === currentUser.id ? currentUser.username : activeChat.person.username}</strong><span>{message.replyTo.kind === 'voice' ? 'Голосовое сообщение' : message.replyTo.text || 'Сообщение'}</span></div>}
                    {message.kind === 'voice'
                      ? <div className="niti-voice"><audio controls preload="none" src={voiceUrl(message.id)} aria-label="Голосовое сообщение" /><span>{message.audioDuration ?? 0} сек.</span></div>
                      : message.kind === 'poll'
                        ? <div className="niti-poll"><strong>{message.text}</strong>{message.options?.map((option, index) => {
                          const total = message.options?.reduce((sum, item) => sum + item.votes, 0) || 0;
                          const selected = message.selectedOption === index;
                          return <button type="button" className={\`niti-poll-option \${selected ? 'niti-poll-selected' : ''}\`} key={option.text} aria-pressed={selected} disabled={isSavingAction || blockedUserIds.includes(activeChat.person.id)} onClick={() => vote(message, index)}><span>{option.text}</span><b>{option.votes}</b><i style={{ width: \`\${total ? Math.round(option.votes / total * 100) : 0}%\` }} /></button>;
                        })}<small>{message.options?.reduce((sum, item) => sum + item.votes, 0) || 0} голосов · повторное нажатие снимает голос</small></div>
                        : <p>{message.text}</p>}
                  </div>
                </article>`,
    'message reply forward and poll rendering',
  );
  dashboard = replaceOnce(
    dashboard,
    "            <form className=\"niti-composer\" onSubmit={sendMessage}>\n              <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder=\"Напишите сообщение…\" aria-label=\"Текст сообщения\" maxLength={4000} />",
    `            {replyTo && <div className="niti-reply-bar"><span><strong>Ответ для {replyTo.senderId === currentUser.id ? currentUser.username : activeChat.person.username}</strong><small>{replyTo.kind === 'voice' ? 'Голосовое сообщение' : replyTo.text}</small></span><button type="button" onClick={() => setReplyTo(null)} aria-label="Отменить ответ">×</button></div>}
            <form className="niti-composer" onSubmit={sendMessage}>
              <button className="niti-poll-create" type="button" disabled={blockedUserIds.includes(activeChat.person.id)} onClick={() => { setPollQuestion(''); setPollOptions([]); setModal('poll'); }} aria-label="Создать опрос" title="Создать опрос">▦</button>
              <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={blockedUserIds.includes(activeChat.person.id) ? 'Отправка недоступна: пользователь заблокирован' : 'Напишите сообщение…'} aria-label="Текст сообщения" maxLength={4000} disabled={blockedUserIds.includes(activeChat.person.id)} />`,
    'reply composer',
  );
  dashboard = replaceOnce(
    dashboard,
    "              <button className={`niti-record ${isRecording ? 'niti-recording' : ''}`} type=\"button\" disabled={isSendingVoice}",
    "              <button className={`niti-record ${isRecording ? 'niti-recording' : ''}`} type=\"button\" disabled={isSendingVoice || blockedUserIds.includes(activeChat.person.id)}",
    'disable voice for block',
  );
  dashboard = replaceOnce(
    dashboard,
    "              <button className=\"niti-send\" type=\"submit\" disabled={!draft.trim()}",
    "              <button className=\"niti-send\" type=\"submit\" disabled={!draft.trim() || blockedUserIds.includes(activeChat.person.id)}",
    'disable send for block',
  );
  dashboard = replaceOnce(
    dashboard,
    "        {error && <div className=\"niti-feedback niti-error\"",
    `        {contextMenu && <div ref={contextMenuRef} className="niti-context-menu" role="menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
          {contextMenu.kind === 'canvas' && <button type="button" role="menuitem" onClick={() => { setContextMenu(null); setPollQuestion(''); setPollOptions([]); setModal('poll'); }}>Создать опрос</button>}
          {contextMenu.kind === 'message' && (() => {
            const selected = messages.find((item) => item.id === contextMenu.messageId);
            if (!selected) return null;
            return <>
              {selected.kind !== 'poll' && <button type="button" role="menuitem" onClick={() => { setReplyTo(selected); setContextMenu(null); }}>Ответить</button>}
              {selected.kind !== 'poll' && <button type="button" role="menuitem" onClick={() => { setForwardMessageId(selected.id); setContextMenu(null); setModal('forward'); }}>Переслать</button>}
            </>;
          })()}
          {contextMenu.kind === 'chat' && (() => {
            const conversation = conversations.find((item) => item.id === contextMenu.conversationId);
            if (!conversation) return null;
            const blocked = blockedUserIds.includes(conversation.person.id);
            return <>
              <button type="button" role="menuitem" onClick={() => { setProfileTarget(conversation.person); setModal('profile'); setContextMenu(null); }}>Профиль</button>
              <button type="button" role="menuitem" onClick={() => void togglePin(conversation)}>{conversation.pinned ? 'Открепить чат' : 'Закрепить чат'}</button>
              <button type="button" role="menuitem" className="niti-menu-danger" onClick={() => void toggleBlock(conversation.person)}>{blocked ? 'Разблокировать пользователя' : 'Заблокировать пользователя'}</button>
              <button type="button" role="menuitem" className="niti-menu-danger" onClick={() => void deleteChat(conversation.id)}>Удалить чат</button>
            </>;
          })()}
        </div>}
        {modal === 'poll' && <div className="niti-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="niti-modal" role="dialog" aria-modal="true" aria-labelledby="niti-poll-title"><button className="niti-modal-close" type="button" onClick={() => setModal(null)} aria-label="Закрыть">×</button><h2 id="niti-poll-title">Новый опрос</h2><label>Вопрос<input autoFocus maxLength={240} value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} placeholder="О чём спросим?" /></label><div className="niti-poll-fields">{pollOptions.map((option, index) => <label key={index}>Вариант {index + 1}<input maxLength={100} value={option} onChange={(event) => setPollOptions((items) => items.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={\`Вариант \${index + 1}\`} /></label>)}</div><div className="niti-modal-actions">{pollOptions.length < 10 && <button type="button" onClick={() => setPollOptions((items) => items.length < 10 ? [...items, ''] : items)}>Добавить вариант ({pollOptions.length}/10)</button>}<button className="niti-send" type="button" disabled={isSavingAction || !pollQuestion.trim() || pollOptions.filter((item) => item.trim()).length < 2} onClick={createPoll}>Создать опрос</button></div></section></div>}
        {modal === 'forward' && <div className="niti-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="niti-modal" role="dialog" aria-modal="true" aria-labelledby="niti-forward-title"><button className="niti-modal-close" type="button" onClick={() => setModal(null)} aria-label="Закрыть">×</button><h2 id="niti-forward-title">Переслать в беседу</h2><div className="niti-forward-list">{conversations.filter((item) => item.id !== activeChatId && !blockedUserIds.includes(item.person.id)).map((conversation) => <button type="button" key={conversation.id} disabled={isSavingAction} onClick={() => forward(conversation.id)}><Avatar account={conversation.person} /><span>{conversation.person.username}</span></button>)}</div>{conversations.filter((item) => item.id !== activeChatId && !blockedUserIds.includes(item.person.id)).length === 0 && <p className="niti-muted">Нет других доступных бесед для пересылки.</p>}</section></div>}
        {modal === 'profile' && <div className="niti-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="niti-modal niti-profile-modal" role="dialog" aria-modal="true" aria-labelledby="niti-profile-title"><button className="niti-modal-close" type="button" onClick={() => setModal(null)} aria-label="Закрыть">×</button><Avatar account={profileTarget || currentUser} className="niti-avatar-profile" /><h2 id="niti-profile-title">{(profileTarget || currentUser).username}</h2><p>{(profileTarget || currentUser).id === currentUser.id ? 'Ваш профиль' : 'Профиль пользователя'}</p>{(profileTarget || currentUser).id === currentUser.id && <div className="niti-modal-actions"><button type="button" onClick={() => avatarInputRef.current?.click()}>Выбрать аватар</button>{currentUser.avatarUrl && <button type="button" onClick={removeAvatar}>Удалить аватар</button>}</div>}</section></div>}
        {error && <div className="niti-feedback niti-error"`,
    'interaction context menus and dialogs',
  );

  styles += `

.niti-avatar { overflow: visible; }
.niti-avatar img { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; object-fit: cover; }
.niti-avatar i { z-index: 1; }
.niti-pin-mark { color: #9de0c5; font-size: 10px; }
.niti-visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; }
.niti-message { cursor: context-menu; }
.niti-message:focus-visible { outline: 2px solid #8bd5bd; outline-offset: 2px; }
.niti-reply-preview { max-width: 420px; margin-top: 7px; padding: 6px 9px; display: flex; flex-direction: column; gap: 3px; border-left: 2px solid #8bd5bd; background: #ffffff08; }
.niti-reply-preview strong, .niti-reply-preview span { overflow: hidden; color: #b9d6c5; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
.niti-forward-label { display: block; margin-bottom: 4px; color: #9bb6a5; font-size: 10px; }
.niti-reply-bar { margin: 0 clamp(12px, 3vw, 35px) 7px; padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; border-left: 2px solid #8bd5bd; border-radius: 7px; background: #202b25; }
.niti-reply-bar span { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.niti-reply-bar strong, .niti-reply-bar small { overflow: hidden; color: #c9e0d2; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
.niti-reply-bar button, .niti-modal-close { border: 0; background: transparent; color: #bdcbc1; font-size: 19px; }
.niti-context-menu { position: fixed; z-index: 30; min-width: 205px; padding: 5px; border: 1px solid #3a4b40; border-radius: 10px; background: #202b25; box-shadow: 0 12px 34px #0008; }
.niti-context-menu button { width: 100%; min-height: 36px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: #e6eee8; font-size: 11px; text-align: left; }
.niti-context-menu button:hover, .niti-forward-list button:hover { background: #2c3d33; }
.niti-context-menu button:focus-visible, .niti-modal button:focus-visible { outline: 2px solid #8bd5bd; outline-offset: 1px; }
.niti-context-menu .niti-menu-danger { color: #f0a69b; }
.niti-modal-backdrop { position: fixed; z-index: 40; inset: 0; padding: 16px; display: grid; place-items: center; background: #0009; }
.niti-modal { position: relative; width: min(100%, 430px); max-height: min(90dvh, 680px); overflow: auto; padding: 24px; border: 1px solid #3a4b40; border-radius: 16px; background: #1b2720; box-shadow: 0 24px 75px #0008; }
.niti-modal h2 { margin: 0 34px 19px 0; color: #eef4ef; font-size: 18px; }
.niti-modal-close { position: absolute; top: 13px; right: 15px; }
.niti-modal label { margin: 12px 0; display: flex; flex-direction: column; gap: 6px; color: #b8c8bd; font-size: 10px; }
.niti-modal input { min-height: 40px; padding: 0 10px; border: 1px solid #3a4b40; border-radius: 8px; outline: 0; background: #111a15; color: #eef4ef; font-size: 12px; }
.niti-modal input:focus { border-color: #8bd5bd; }
.niti-poll-fields { max-height: 260px; overflow: auto; }
.niti-poll-create { width: 37px; height: 37px; flex: 0 0 37px; border: 1px solid #3e5549; border-radius: 11px; background: #293a31; color: #a4d7bd; font-size: 17px; }
.niti-poll-create:hover:not(:disabled) { background: #354b3e; }
.niti-poll-create:disabled { cursor: not-allowed; opacity: .5; }
.niti-modal-actions { margin-top: 17px; display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.niti-modal-actions > button:not(.niti-send) { min-height: 36px; padding: 0 11px; border: 1px solid #3d5948; border-radius: 8px; background: #25362c; color: #cde0d2; font-size: 10px; }
.niti-poll { max-width: 460px; margin-top: 8px; }
.niti-poll > strong { display: block; margin-bottom: 9px; color: #eef4ef; font-size: 13px; }
.niti-poll-option { position: relative; width: 100%; min-height: 36px; margin: 5px 0; padding: 0 10px; display: flex; align-items: center; justify-content: space-between; overflow: hidden; border: 1px solid #3a5144; border-radius: 8px; background: #1a2a20; color: #e4eee6; font-size: 11px; text-align: left; }
.niti-poll-option > i { position: absolute; z-index: 0; inset: 0 auto 0 0; background: #8bd5bd19; pointer-events: none; }
.niti-poll-option > span, .niti-poll-option > b { position: relative; z-index: 1; }
.niti-poll-option:disabled { cursor: default; }
.niti-poll-option.niti-poll-selected { border-color: #8bd5bd; }
.niti-poll > small { display: block; margin-top: 7px; color: #92a79a; font-size: 9px; }
.niti-forward-list { max-height: 350px; overflow: auto; }
.niti-forward-list button { width: 100%; min-height: 54px; padding: 6px; display: flex; align-items: center; gap: 10px; border: 0; border-radius: 8px; background: transparent; color: #e5ede7; text-align: left; font-size: 12px; }
.niti-profile-modal { text-align: center; }
.niti-profile-modal .niti-modal-close { position: absolute; }
.niti-avatar-profile { width: 76px; height: 76px; margin: 8px auto 13px; border-radius: 24px; font-size: 24px; }
.niti-profile-modal h2 { margin: 0; }
.niti-profile-modal p { color: #9db0a3; font-size: 11px; }
.niti-profile-modal .niti-modal-actions { justify-content: center; }
@media (max-width: 700px) { .niti-modal { padding: 20px 16px; } .niti-context-menu { min-width: 190px; } }
`;
  return [
    { filePath: paths.server, original: fs.readFileSync(paths.server, 'utf8'), updated: server },
    { filePath: paths.api, original: fs.readFileSync(paths.api, 'utf8'), updated: api },
    { filePath: paths.dashboard, original: fs.readFileSync(paths.dashboard, 'utf8'), updated: dashboard },
    { filePath: paths.styles, original: fs.readFileSync(paths.styles, 'utf8'), updated: styles },
  ];
}

function applyChanges(changes) {
  const applied = [];
  try {
    for (const change of changes) {
      fs.writeFileSync(change.filePath, change.updated, 'utf8');
      applied.push(change);
    }
  } catch (error) {
    for (const change of applied.reverse()) fs.writeFileSync(change.filePath, change.original, 'utf8');
    throw error;
  }
}

try {
  applyChanges(prepareChanges());
  console.log(`PATCH ${patchId} APPLIED SUCCESSFULLY`);
  console.log('Run npm run build, then restart the messenger with npm start.');
} catch (error) {
  console.error(`PATCH ${patchId} FAILED`);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
