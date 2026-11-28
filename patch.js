import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const patchName = 'react_messenger_profile_2';
const dashboardPath = path.join(root, 'src', 'Dashboard.tsx');
const stylesPath = path.join(root, 'src', 'index.css');

function replaceOnce(source, target, replacement, label) {
  const candidates = target.includes('\n')
    ? [target, target.replace(/\n/g, '\r\n')]
    : [target];
  const matches = candidates
    .map((candidate) => ({ candidate, index: source.indexOf(candidate) }))
    .filter((match) => match.index !== -1);

  if (matches.length !== 1 || source.indexOf(matches[0].candidate, matches[0].index + matches[0].candidate.length) !== -1) {
    throw new Error(`Expected exactly one matching section in ${label}.`);
  }

  const { candidate, index } = matches[0];
  const lineEnding = candidate.includes('\r\n') ? '\r\n' : '\n';
  const replacementWithLineEndings = replacement.replace(/\n/g, lineEnding);
  return source.slice(0, index) + replacementWithLineEndings + source.slice(index + candidate.length);
}

function prepareChanges() {
  if (!fs.existsSync(path.join(root, 'package.json'))) {
    throw new Error('Run this patch from the React project root.');
  }
  if (!fs.existsSync(dashboardPath) || !fs.existsSync(stylesPath)) {
    throw new Error('Required files src/Dashboard.tsx and src/index.css were not found.');
  }

  const originalDashboard = fs.readFileSync(dashboardPath, 'utf8');
  const originalStyles = fs.readFileSync(stylesPath, 'utf8');
  if (originalDashboard.includes('self-profile-popover') || originalStyles.includes('self-profile-popover')) {
    throw new Error('The profile-card patch appears to be already applied.');
  }

  let dashboard = replaceOnce(
    originalDashboard,
    "import React, { FormEvent, useMemo, useState } from 'react';",
    "import React, { FormEvent, useEffect, useMemo, useState } from 'react';",
    'src/Dashboard.tsx imports',
  );
  dashboard = replaceOnce(
    dashboard,
    "  const [showProfile, setShowProfile] = useState(true);\n",
    "  const [showProfile, setShowProfile] = useState(true);\n  const [showOwnProfile, setShowOwnProfile] = useState(false);\n",
    'src/Dashboard.tsx state',
  );
  dashboard = replaceOnce(
    dashboard,
    "  const filteredConversations = conversations.filter((conversation) =>\n    conversation.name.toLocaleLowerCase('ru-RU').includes(search.toLocaleLowerCase('ru-RU')),\n  );\n",
    "  const filteredConversations = conversations.filter((conversation) =>\n    conversation.name.toLocaleLowerCase('ru-RU').includes(search.toLocaleLowerCase('ru-RU')),\n  );\n\n  useEffect(() => {\n    if (!showOwnProfile) return;\n    const closeOnEscape = (event: KeyboardEvent) => {\n      if (event.key === 'Escape') setShowOwnProfile(false);\n    };\n    window.addEventListener('keydown', closeOnEscape);\n    return () => window.removeEventListener('keydown', closeOnEscape);\n  }, [showOwnProfile]);\n",
    'src/Dashboard.tsx effects',
  );

  const oldSelfBar = `          <div className="self-bar">
            <span className="avatar self-avatar" style={{ '--avatar-color': '#299e6d' } as React.CSSProperties}>{username.slice(0, 1).toUpperCase()}<i className="status-dot" /></span>
            <span className="self-copy"><strong>{username}</strong><span>В сети</span></span>
            <button type="button" title="Отключить микрофон">♩</button><button type="button" title="Настройки">⚙</button>
          </div>`;
  const newSelfBar = `          {showOwnProfile && (
            <section className="self-profile-popover" id="self-profile-popover" aria-label="Ваш профиль">
              <div className="self-profile-cover" aria-hidden="true" />
              <div className="self-profile-content">
                <span className="avatar self-profile-avatar" style={{ '--avatar-color': '#299e6d' } as React.CSSProperties}>
                  {username.slice(0, 1).toUpperCase()}<i className="status-dot" />
                </span>
                <span className="self-profile-label">ЛИЧНЫЙ АККАУНТ</span>
                <h2>{username}</h2>
                <p className="self-profile-handle">@{username}</p>
                <div className="self-profile-status"><i />В сети</div>
                <div className="self-profile-divider" />
                <div className="self-profile-option">
                  <span className="self-profile-option-icon" aria-hidden="true">✎</span>
                  <span><strong>Профиль</strong><small>Личная информация и аватар</small></span>
                </div>
                <div className="self-profile-option">
                  <span className="self-profile-option-icon" aria-hidden="true">◉</span>
                  <span><strong>О себе</strong><small>Ваш профиль в мессенджере</small></span>
                </div>
              </div>
            </section>
          )}
          <div className="self-bar">
            <button
              className="self-profile-trigger"
              type="button"
              aria-label="Открыть профиль"
              aria-expanded={showOwnProfile}
              aria-controls="self-profile-popover"
              onClick={() => setShowOwnProfile((visible) => !visible)}
            >
              <span className="avatar self-avatar" style={{ '--avatar-color': '#299e6d' } as React.CSSProperties}>{username.slice(0, 1).toUpperCase()}<i className="status-dot" /></span>
              <span className="self-copy"><strong>{username}</strong><span>В сети</span></span>
            </button>
            <button type="button" title="Отключить микрофон">♩</button><button type="button" title="Настройки">⚙</button>
          </div>`;
  dashboard = replaceOnce(dashboard, oldSelfBar, newSelfBar, 'src/Dashboard.tsx profile bar');

  let styles = replaceOnce(
    originalStyles,
    '.self-bar > button { width: 24px; height: 28px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: #b2b4ba; font-size: 15px; cursor: pointer; }',
    '.self-bar > button:not(.self-profile-trigger) { width: 24px; height: 28px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: #b2b4ba; font-size: 15px; cursor: pointer; }',
    'src/index.css profile-bar buttons',
  );
  styles = replaceOnce(
    styles,
    '.self-bar > button:hover {',
    '.self-bar > button:not(.self-profile-trigger):hover {',
    'src/index.css profile-bar hover',
  );
  styles = replaceOnce(
    styles,
    '.section-heading span, .section-heading button, .conversation-copy, .self-copy, .self-bar > button { display: none; }',
    '.section-heading span, .section-heading button, .conversation-copy, .self-copy, .self-bar > button:not(.self-profile-trigger) { display: none; }',
    'src/index.css mobile profile bar',
  );

  styles += `

.conversation-sidebar { position: relative; }
.self-profile-trigger {
	min-width: 0;
	flex: 1;
	padding: 0;
	display: flex;
	align-items: center;
	gap: 8px;
	border: 0;
	border-radius: 5px;
	background: transparent;
	color: inherit;
	text-align: left;
	cursor: pointer;
}
.self-profile-trigger:hover { background: #303136; }
.self-profile-trigger:focus-visible { outline: 2px solid #8ea1ff; outline-offset: 2px; }
.self-profile-popover {
	position: absolute;
	z-index: 20;
	bottom: 64px;
	left: 8px;
	width: min(280px, calc(100vw - 24px));
	overflow: hidden;
	border: 1px solid #3a3b42;
	border-radius: 10px;
	background: #232428;
	box-shadow: 0 12px 32px #0008;
}
.self-profile-cover {
	height: 76px;
	background: linear-gradient(135deg, #238f65, #3b7654 55%, #263d36);
}
.self-profile-content { position: relative; padding: 0 14px 14px; }
.self-profile-avatar {
	width: 58px;
	height: 58px;
	margin-top: -29px;
	border: 4px solid #232428;
	font-size: 22px;
}
.self-profile-avatar .status-dot { right: -1px; bottom: -1px; width: 14px; height: 14px; border: 3px solid #232428; }
.self-profile-label {
	display: block;
	margin-top: 9px;
	color: #a5a7ae;
	font-size: 9px;
	font-weight: 700;
	letter-spacing: .5px;
}
.self-profile-content h2 { margin: 3px 0 1px; color: #f2f3f5; font-size: 17px; }
.self-profile-handle { margin: 0; color: #b5b7bd; font-size: 11px; }
.self-profile-status { display: flex; align-items: center; gap: 7px; margin-top: 11px; color: #d6d7db; font-size: 11px; }
.self-profile-status i { width: 8px; height: 8px; border-radius: 50%; background: #35b77a; }
.self-profile-divider { height: 1px; margin: 13px 0 7px; background: #393a40; }
.self-profile-option { min-height: 43px; display: flex; align-items: center; gap: 10px; }
.self-profile-option-icon { width: 28px; color: #b8bac1; text-align: center; font-size: 17px; }
.self-profile-option > span:last-child { display: flex; flex-direction: column; gap: 2px; }
.self-profile-option strong { color: #e4e5e8; font-size: 11px; }
.self-profile-option small { color: #a5a7ae; font-size: 9px; }
@media (max-width: 560px) {
	.self-profile-trigger { flex: 0 0 auto; justify-content: center; }
}
`;

  return [
    { filePath: dashboardPath, original: originalDashboard, updated: dashboard },
    { filePath: stylesPath, original: originalStyles, updated: styles },
  ];
}

function applyChanges(changes) {
  const temporaryFiles = [];
  const appliedChanges = [];

  try {
    for (const change of changes) {
      const temporaryPath = `${change.filePath}.${patchName}.${process.pid}.tmp`;
      fs.writeFileSync(temporaryPath, change.updated, 'utf8');
      temporaryFiles.push(temporaryPath);
    }

    for (let index = 0; index < changes.length; index += 1) {
      fs.renameSync(temporaryFiles[index], changes[index].filePath);
      appliedChanges.push(changes[index]);
    }
  } catch (error) {
    for (const change of appliedChanges.reverse()) {
      fs.writeFileSync(change.filePath, change.original, 'utf8');
    }
    for (const temporaryPath of temporaryFiles) {
      if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
    }
    throw error;
  }
}

try {
  const changes = prepareChanges();
  applyChanges(changes);
  console.log(`PATCH ${patchName} APPLIED SUCCESSFULLY`);
  console.log('Added an interactive local profile card to the messenger.');
} catch (error) {
  console.error(`PATCH ${patchName} FAILED`);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
