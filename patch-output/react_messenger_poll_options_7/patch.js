import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const patchId = 'react_messenger_poll_options_7';
const files = {
  server: path.join(root, 'server', 'index.cjs'),
  dashboard: path.join(root, 'src', 'Dashboard.tsx'),
  styles: path.join(root, 'src', 'messenger.css'),
};

function replaceOnce(source, target, replacement, label) {
  const candidates = target.includes('\n') ? [target, target.replace(/\n/g, '\r\n')] : [target];
  const matches = candidates
    .map((candidate) => ({ candidate, index: source.indexOf(candidate) }))
    .filter((match) => match.index !== -1);
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one matching section in ${label}; no files were changed.`);
  }
  const { candidate, index } = matches[0];
  if (source.indexOf(candidate, index + candidate.length) !== -1) {
    throw new Error(`Expected exactly one matching section in ${label}; no files were changed.`);
  }
  const lineEnding = candidate.includes('\r\n') ? '\r\n' : '\n';
  return source.slice(0, index)
    + replacement.replace(/\n/g, lineEnding)
    + source.slice(index + candidate.length);
}

function replaceExpected(source, target, replacement, count, label) {
  const matches = source.match(new RegExp(target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || [];
  if (matches.length !== count) {
    throw new Error(`Expected ${count} matching sections in ${label}; no files were changed.`);
  }
  return source.split(target).join(replacement);
}

function prepareChanges() {
  for (const filePath of Object.values(files)) {
    if (!fs.existsSync(filePath)) throw new Error(`Required file not found: ${path.relative(root, filePath)}.`);
  }

  const originalServer = fs.readFileSync(files.server, 'utf8');
  const originalDashboard = fs.readFileSync(files.dashboard, 'utf8');
  const originalStyles = fs.readFileSync(files.styles, 'utf8');
  if (originalServer.includes('options.length > 10') &&
      originalDashboard.includes('pollOptions.length < 10') &&
      originalStyles.includes('.niti-poll-add-option')) {
    throw new Error('Poll options limit and empty initial list are already configured.');
  }
  if (!originalServer.includes('options.length > 6') ||
      !originalDashboard.includes("const [pollOptions, setPollOptions] = useState(['', '']);")) {
    throw new Error('The messenger interactions patch is not installed or poll code differs. No files were changed.');
  }

  let server = replaceOnce(
    originalServer,
    'options.length > 6',
    'options.length > 10',
    'server poll option limit',
  );

  let dashboard = replaceOnce(
    originalDashboard,
    "const [pollOptions, setPollOptions] = useState(['', '']);",
    'const [pollOptions, setPollOptions] = useState<string[]>([]);',
    'initial poll options',
  );
  dashboard = replaceExpected(
    dashboard,
    "setPollOptions(['', '']);",
    'setPollOptions([]);',
    3,
    'reset poll options',
  );
  dashboard = replaceOnce(
    dashboard,
    "{pollOptions.length < 6 && <button type=\"button\" onClick={() => setPollOptions((items) => [...items, ''])}>Добавить вариант</button>}",
    "{pollOptions.length < 10 && <button className=\"niti-poll-add-option\" type=\"button\" aria-label={`Добавить вариант опроса, ${pollOptions.length} из 10`} title=\"Добавить вариант\" onClick={() => setPollOptions((items) => items.length < 10 ? [...items, ''] : items)}>+</button>}",
    'add up to ten poll options',
  );
  const styles = `${originalStyles}\n.niti-poll-add-option { width: 28px; min-width: 28px; height: 28px; min-height: 28px; padding: 0; display: inline-grid; place-items: center; border: 1px solid #3d5948; border-radius: 8px; background: #25362c; color: #a0e2ca; font-size: 18px; line-height: 1; }\n.niti-poll-add-option:hover { background: #30473a; }\n`;

  return [
    { filePath: files.server, original: originalServer, updated: server },
    { filePath: files.dashboard, original: originalDashboard, updated: dashboard },
    { filePath: files.styles, original: originalStyles, updated: styles },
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
  console.log('New polls start with no options. Add 2–10 options before creating a poll.');
} catch (error) {
  console.error(`PATCH ${patchId} FAILED`);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
