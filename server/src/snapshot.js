// Runs `read(connection)` on one picture of the database. Several reads in a row would otherwise mix what was there
// before and after a worker's change, and find differences that never existed.
export async function readSnapshot(pool, read) {
  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    return await read(connection);
  } finally {
    // Nothing was written, so ending it with a rollback is the same as a commit.
    await connection.rollback().then(() => connection.release(), () => connection.destroy());
  }
}
