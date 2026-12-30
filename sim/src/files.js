import fs from 'node:fs/promises';
import path from 'node:path';

const FILE_NAMES = {
  run: 'run.json',
  orders: 'orders.json',
  messages: 'messages.json',
  bankLines: 'bank-lines.json',
};

// Kept apart from the data: the engine may read every file above, and never this one.
const ANSWERS_FILE = 'answers.json';

const toText = (value) => `${JSON.stringify(value, null, 2)}\n`;

export async function writeFiles(folder, { data, answers }) {
  await fs.mkdir(folder, { recursive: true });
  for (const [part, name] of Object.entries(FILE_NAMES)) {
    await fs.writeFile(path.join(folder, name), toText(data[part]));
  }
  await fs.writeFile(path.join(folder, ANSWERS_FILE), toText(answers));
}
