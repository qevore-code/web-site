import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const patchId = 'react_messenger_poll_remove_option_8';
const dashboardPath = path.join(root, 'src', 'Dashboard.tsx');

const currentButtons = '{pollOptions.length < 10 && <button className="niti-poll-add-option" type="button" aria-label={`Добавить вариант опроса, ${pollOptions.length} из 10`} title="Добавить вариант" onClick={() => setPollOptions((items) => items.length < 10 ? [...items, \'\'] : items)}>+</button>}';
const updatedButtons = '{pollOptions.length > 0 && <button className="niti-poll-add-option" type="button" aria-label={`Удалить последний вариант опроса, осталось ${pollOptions.length - 1}`} title="Удалить последний вариант" onClick={() => setPollOptions((items) => items.slice(0, -1))}>-</button>}{pollOptions.length < 10 && <button className="niti-poll-add-option" type="button" aria-label={`Добавить вариант опроса, ${pollOptions.length} из 10`} title="Добавить вариант" onClick={() => setPollOptions((items) => items.length < 10 ? [...items, \'\'] : items)}>+</button>}';

try {
  if (!fs.existsSync(dashboardPath)) {
    throw new Error('Required file not found: src/Dashboard.tsx.');
  }

  const original = fs.readFileSync(dashboardPath, 'utf8');
  if (original.includes('Удалить последний вариант опроса')) {
    throw new Error('The poll remove button is already installed.');
  }

  const occurrences = original.split(currentButtons).length - 1;
  if (occurrences !== 1) {
    throw new Error('Expected exactly one poll add button from patch 7. No files were changed.');
  }

  fs.writeFileSync(dashboardPath, original.replace(currentButtons, updatedButtons), 'utf8');
  console.log(`PATCH ${patchId} APPLIED SUCCESSFULLY`);
  console.log('A matching remove button appears to the left of + when options exist.');
} catch (error) {
  console.error(`PATCH ${patchId} FAILED`);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
