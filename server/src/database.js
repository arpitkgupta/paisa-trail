import mysql from 'mysql2/promise';

const THIS_COMPUTER = ['127.0.0.1', 'localhost', '::1'];

// The pages get a few connections of their own, so a crowd reading them can't hold up messages and workers.
// Past `queueLimit` requests waiting for one, the next is refused straight away: see isQueueFull.
export const createReadPool = (db) => createPool({ ...db, connectionLimit: 4, queueLimit: 100 });

// mysql2 gives this error no code.
export const isQueueFull = (error) => error?.message === 'Queue limit reached.';

export function createPool(db) {
  // Unused connections are closed after half a minute. An open one would keep free hosting awake all day.
  const pool = mysql.createPool({
    ...db,
    connectTimeout: 3000,
    timezone: 'Z',
    maxIdle: 0,
    idleTimeout: 30_000,
    // MySQL encrypts the password with its public key. Asking the server for that key is only safe on this computer:
    // over a network someone else could answer. Anywhere else it has to be given in DB_SERVER_PUBLIC_KEY.
    allowPublicKeyRetrieval: THIS_COMPUTER.includes(db.host),
  });
  // MySQL's own clock functions follow the session's time zone, so every connection is set to UTC.
  pool.on('connection', (connection) => connection.query("SET time_zone = '+00:00'"));
  return pool;
}
