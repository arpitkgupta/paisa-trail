import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, afterEach, test } from 'node:test';
import { migrate } from '../src/migrate.js';
import { freshDatabase } from './helpers/database.js';

let pool;
let folder;

beforeEach(async () => {
  pool = await freshDatabase({ migrated: false });
  folder = await fs.mkdtemp(path.join(os.tmpdir(), 'paisa-trail-migrations-'));
});

afterEach(async () => {
  await pool.end();
  await fs.rm(folder, { recursive: true });
});

const add = (name, sql) => fs.writeFile(path.join(folder, name), sql);

async function appliedNames() {
  const [rows] = await pool.query('SELECT name FROM schema_migrations ORDER BY name');
  return rows.map((row) => row.name);
}

test('files are applied in order, and a second run changes nothing', async () => {
  await add('002_add_colour.sql', 'ALTER TABLE things ADD colour VARCHAR(10)');
  await add('001_create_things.sql', 'CREATE TABLE things (id INT PRIMARY KEY)');

  assert.deepEqual(await migrate(pool, folder), ['001_create_things.sql', '002_add_colour.sql']);
  assert.deepEqual(await migrate(pool, folder), []);
  assert.deepEqual(await appliedNames(), ['001_create_things.sql', '002_add_colour.sql']);
});

test('two runs at the same moment apply each file once', async () => {
  await add('001_create_things.sql', 'CREATE TABLE things (id INT PRIMARY KEY)');

  const results = await Promise.all([migrate(pool, folder), migrate(pool, folder)]);

  assert.deepEqual(results.flat(), ['001_create_things.sql']);
});

test('a failing file is named, not recorded, and applied after it is fixed', async () => {
  await add('001_create_things.sql', 'CREATE TABEL things (id INT PRIMARY KEY)');
  await assert.rejects(migrate(pool, folder), /001_create_things\.sql failed/);
  assert.deepEqual(await appliedNames(), []);

  await add('001_create_things.sql', 'CREATE TABLE things (id INT PRIMARY KEY)');
  assert.deepEqual(await migrate(pool, folder), ['001_create_things.sql']);
});

test('two files with one number are refused before anything runs', async () => {
  await add('001_one.sql', 'CREATE TABLE one (id INT PRIMARY KEY)');
  await add('001_two.sql', 'CREATE TABLE two (id INT PRIMARY KEY)');

  await assert.rejects(migrate(pool, folder), /number 001/);
  const [tables] = await pool.query('SHOW TABLES');
  assert.deepEqual(tables, []);
});
