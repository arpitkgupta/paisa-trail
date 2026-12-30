import fs from 'node:fs/promises';
import path from 'node:path';

const FILE_NAMES = {
  run: 'run.json',
  orders: 'orders.json',
  messages: 'messages.json',
  bankLines: 'bank-lines.json',
};

const toText = (value) => `${JSON.stringify(value, null, 2)}\n`;

export async function writeFiles(folder, { data }) {
  await fs.mkdir(folder, { recursive: true });
  for (const [part, name] of Object.entries(FILE_NAMES)) {
    await fs.writeFile(path.join(folder, name), toText(data[part]));
  }
}
