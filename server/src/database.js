import mysql from 'mysql2/promise';

export function createPool(db) {
  const pool = mysql.createPool({ ...db, connectTimeout: 3000, timezone: 'Z' });
  // MySQL's own clock functions follow the session's time zone, so every connection is set to UTC.
  pool.on('connection', (connection) => connection.query("SET time_zone = '+00:00'"));
  return pool;
}
