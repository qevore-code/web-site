/**
 * Зеркало локальной базы «Нити» в Supabase.
 *
 * Локальная SQLite остаётся источником истины для мгновенной работы сайта.
 * Supabase получает копию профилей, бесед, сообщений, опросов и файлов.
 * Текст и файлы перед отправкой шифруются AES-256-GCM ключом
 * DATA_ENCRYPTION_KEY из .env — в Supabase они лежат в зашифрованном виде.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const supabaseUrl = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const encryptionKeyBase64 = process.env.DATA_ENCRYPTION_KEY || '';
const enabled = Boolean(supabaseUrl && serviceKey && encryptionKeyBase64);

let encryptionKey = null;
if (enabled) {
  try {
    encryptionKey = Buffer.from(encryptionKeyBase64, 'base64');
    if (encryptionKey.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes in base64.');
  } catch (error) {
    console.error('[supabase] encryption key error:', error.message);
    encryptionKey = null;
  }
}

let db = null;
let avatarRoot = '';
let voiceRoot = '';
let chain = Promise.resolve();
const mirroredProfiles = new Set();
const mirroredConversations = new Set();

function encryptBuffer(buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return `v1.${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${encrypted.toString('base64')}`;
}

function encryptText(value) {
  return value === null || value === undefined ? null : encryptBuffer(Buffer.from(String(value), 'utf8'));
}

function uuidFromString(value) {
  const hash = crypto.createHash('sha1').update(value).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function upsert(table, rows, onConflict) {
  if (!rows.length) return;
  const query = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : '';
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}${query}`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(rows),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(`${table}: ${response.status} ${details.slice(0, 300)}`);
  }
}

function schedule(label, job) {
  if (!enabled || !encryptionKey) return;
  chain = chain.then(async () => {
    try {
      await job();
    } catch (error) {
      console.warn(`[supabase] ${label}:`, error.message);
    }
  });
}

function profileRow(user) {
  return {
    id: user.id,
    username: user.username,
    avatar_url: user.avatar_file ? `/api/avatar/${encodeURIComponent(user.id)}?file=${encodeURIComponent(user.avatar_file)}` : null,
    ...(user.created_at ? { created_at: user.created_at } : {}),
    updated_at: new Date().toISOString(),
  };
}

async function pushProfile(user) {
  if (!user) return;
  await upsert('niti_profiles', [profileRow(user)]);
  mirroredProfiles.add(user.id);
}

async function pushAvatar(user) {
  if (!user?.avatar_file || !user.avatar_mime) return;
  const filePath = path.join(avatarRoot, path.basename(user.avatar_file));
  if (!fs.existsSync(filePath)) return;
  const data = fs.readFileSync(filePath);
  await upsert('niti_files', [{
    id: uuidFromString(`avatar:${user.id}:${user.avatar_file}`),
    source_id: `avatar:${user.id}:${user.avatar_file}`,
    owner_id: user.id,
    kind: 'avatar',
    name: user.avatar_file,
    mime: user.avatar_mime,
    size: data.length,
    data_enc: encryptBuffer(data),
    created_at: new Date().toISOString(),
  }], 'source_id');
}

async function pushConversation(conversation) {
  if (!conversation) return;
  await upsert('niti_conversations', [{
    id: conversation.id,
    user_low: conversation.user_low,
    user_high: conversation.user_high,
    created_at: conversation.created_at || new Date().toISOString(),
  }]);
  mirroredConversations.add(conversation.id);
}

function readUser(userId) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
}

async function ensureProfile(userId) {
  if (mirroredProfiles.has(userId)) return;
  const user = readUser(userId);
  if (user) await pushProfile(user);
}

async function ensureConversation(conversationId) {
  if (mirroredConversations.has(conversationId)) return;
  const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId);
  if (!conversation) return;
  await ensureProfile(conversation.user_low);
  await ensureProfile(conversation.user_high);
  await pushConversation(conversation);
}

async function pushVoiceFile(message) {
  if (message.kind !== 'voice' || !message.audio_file) return;
  const filePath = path.join(voiceRoot, path.basename(message.audio_file));
  if (!fs.existsSync(filePath)) return;
  const stat = fs.statSync(filePath);
  if (stat.size > 20 * 1024 * 1024) return;
  const data = fs.readFileSync(filePath);
  await upsert('niti_files', [{
    id: uuidFromString(`voice:${message.id}`),
    source_id: `voice:${message.id}`,
    owner_id: message.sender_id,
    kind: 'voice',
    name: message.audio_file,
    mime: message.audio_mime || 'audio/webm',
    size: data.length,
    data_enc: encryptBuffer(data),
    created_at: message.created_at || new Date().toISOString(),
  }], 'source_id');
}

async function pushMessage(message) {
  if (!message) return;
  await ensureProfile(message.sender_id);
  await ensureConversation(message.conversation_id);
  await upsert('niti_messages', [{
    id: message.id,
    conversation_id: message.conversation_id,
    sender_id: message.sender_id,
    kind: message.kind,
    body_enc: encryptText(message.text),
    audio_duration: message.audio_duration === null || message.audio_duration === undefined ? null : Math.round(message.audio_duration),
    reply_to_id: message.reply_to_id || null,
    forwarded_from: message.forwarded_from || null,
    created_at: message.created_at || new Date().toISOString(),
  }]);
  await pushVoiceFile(message);
}

async function pushPoll(poll) {
  if (!poll) return;
  await ensureProfile(poll.creator_id);
  await ensureConversation(poll.conversation_id);
  await upsert('niti_polls', [{
    id: poll.id,
    conversation_id: poll.conversation_id,
    creator_id: poll.creator_id,
    question_enc: encryptText(poll.question),
    options_enc: encryptText(poll.options_json),
    created_at: poll.created_at || new Date().toISOString(),
  }]);
}

async function pushPollVotes(pollId) {
  const votes = db.prepare('SELECT poll_id, user_id, option_index FROM poll_votes WHERE poll_id = ?').all(pollId);
  for (const vote of votes) await ensureProfile(vote.user_id);
  await upsert('niti_poll_votes', votes.map((vote) => ({
    poll_id: vote.poll_id,
    user_id: vote.user_id,
    option_index: vote.option_index === null ? null : Number(vote.option_index),
  })), 'poll_id,user_id');
}

async function pushBlock(blockerId, blockedId, blocked) {
  if (blocked) {
    await ensureProfile(blockerId);
    await ensureProfile(blockedId);
    await upsert('niti_blocks', [{
      blocker_id: blockerId,
      blocked_id: blockedId,
      created_at: new Date().toISOString(),
    }], 'blocker_id,blocked_id');
    return;
  }
  const query = `?blocker_id=eq.${encodeURIComponent(blockerId)}&blocked_id=eq.${encodeURIComponent(blockedId)}`;
  const response = await fetch(`${supabaseUrl}/rest/v1/niti_blocks${query}`, {
    method: 'DELETE',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  if (!response.ok) throw new Error(`delete block: ${response.status}`);
}

async function pushSettings(userId, conversationId) {
  const row = db.prepare('SELECT * FROM conversation_settings WHERE user_id = ? AND conversation_id = ?').get(userId, conversationId);
  if (!row) return;
  await ensureProfile(userId);
  await ensureConversation(conversationId);
  await upsert('niti_conversation_settings', [{
    user_id: userId,
    conversation_id: conversationId,
    pinned: Boolean(row.pinned),
    deleted_at: row.deleted_at || null,
  }], 'user_id,conversation_id');
}

async function syncAllNow() {
  if (!db) return;
  const summary = { profiles: 0, conversations: 0, messages: 0, polls: 0, votes: 0, blocks: 0, settings: 0, files: 0 };

  for (const user of db.prepare('SELECT * FROM users').all()) {
    await pushProfile(user);
    if (user.avatar_file) {
      await pushAvatar(user);
      summary.files += 1;
    }
    summary.profiles += 1;
  }

  for (const conversation of db.prepare('SELECT * FROM conversations').all()) {
    await pushConversation(conversation);
    summary.conversations += 1;
  }

  for (const message of db.prepare('SELECT * FROM messages ORDER BY created_at').all()) {
    await pushMessage(message);
    summary.messages += 1;
  }

  for (const poll of db.prepare('SELECT * FROM polls').all()) {
    await pushPoll(poll);
    summary.polls += 1;
  }

  for (const poll of db.prepare('SELECT id FROM polls').all()) {
    await pushPollVotes(poll.id);
    summary.votes += 1;
  }

  for (const row of db.prepare('SELECT * FROM blocked_users').all()) {
    await pushBlock(row.blocker_id, row.blocked_id, true);
    summary.blocks += 1;
  }

  for (const row of db.prepare('SELECT * FROM conversation_settings').all()) {
    await pushSettings(row.user_id, row.conversation_id);
    summary.settings += 1;
  }

  console.log('[supabase] mirror synced:', JSON.stringify(summary));
}

module.exports = {
  enabled: enabled && Boolean(encryptionKey),
  init(options) {
    db = options.db;
    avatarRoot = options.avatarRoot;
    voiceRoot = options.voiceRoot;
  },
  syncAll() {
    schedule('full sync', syncAllNow);
  },
  profile(user) {
    schedule(`profile ${user?.username || ''}`, async () => {
      await pushProfile(user);
      await pushAvatar(user);
    });
  },
  profileById(userId) {
    schedule(`profile ${userId}`, async () => {
      const user = readUser(userId);
      if (user) {
        await pushProfile(user);
        await pushAvatar(user);
      }
    });
  },
  conversation(conversation) {
    schedule(`conversation ${conversation?.id || ''}`, () => pushConversation(conversation));
  },
  message(message) {
    schedule(`message ${message?.id || ''}`, () => pushMessage(message));
  },
  poll(poll) {
    schedule(`poll ${poll?.id || ''}`, async () => {
      await pushPoll(poll);
      await pushPollVotes(poll.id);
    });
  },
  vote(pollId) {
    schedule(`votes ${pollId}`, () => pushPollVotes(pollId));
  },
  block(blockerId, blockedId, blocked) {
    schedule(`block ${blockerId} ${blockedId}`, () => pushBlock(blockerId, blockedId, blocked));
  },
  settings(userId, conversationId) {
    schedule(`settings ${userId} ${conversationId}`, () => pushSettings(userId, conversationId));
  },
};
