import fs from 'node:fs/promises';
import path from 'node:path';

export const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '..', 'migrations');
const FILE_NAME = /^\d{3}_[a-z0-9_]+\.sql$/;

// Applies each new file once, in number order, and returns the names it applied.
// Keep one statement per file: MySQL can't undo a CREATE or ALTER, so a file that failed
// halfway through several statements would leave the database between two versions.
export async function migrate(pool, folder = MIGRATIONS_FOLDER) {
  const files = await listMigrations(folder);
  const connection = await pool.getConnection();
  try {
    return await withLock(connection, () => applyNew(connection, folder, files));
  } finally {
    connection.release();
  }
}

async function listMigrations(folder) {
  const files = (await fs.readdir(folder)).filter((name) => name.endsWith('.sql')).sort();
  const numbers = new Set();
  for (const name of files) {
    if (!FILE_NAME.test(name)) throw new Error(`${name} should be named like 001_create_payments.sql`);
    const number = name.slice(0, 3);
    if (numbers.has(number)) throw new Error(`Two migrations have the number ${number}`);
    numbers.add(number);
  }
  return files;
}

// Two servers starting together must not both apply the same file.
async function withLock(connection, work) {
  const [[{ name }]] = await connection.query("SELECT CONCAT(DATABASE(), '.migrate') AS name");
  const [[{ locked }]] = await connection.query('SELECT GET_LOCK(?, 30) AS locked', [name]);
  if (locked !== 1) throw new Error('Another migration is still running');
  try {
    return await work();
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', [name]);
  }
}

async function applyNew(connection, folder, files) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(100) PRIMARY KEY,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
  const [rows] = await connection.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((row) => row.name));

  const added = [];
  for (const name of files) {
    if (applied.has(name)) continue;
    const sql = await fs.readFile(path.join(folder, name), 'utf8');
    try {
      await connection.query(sql);
    } catch (error) {
      throw new Error(`Migration ${name} failed: ${error.message}`, { cause: error });
    }
    await connection.query('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
    added.push(name);
  }
  return added;
}
