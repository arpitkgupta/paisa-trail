// Runs `read(connection)` on one picture of the database. Several reads in a row would otherwise mix what was there
// before and after a worker's change, and find differences that never existed.
export async function readSnapshot(pool, read) {
  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const result = await read(connection);
    await connection.commit();
    connection.release();
    return result;
  } catch (error) {
    // Closing the connection ends the transaction, whatever state it's in.
    connection.destroy();
    throw error;
  }
}
