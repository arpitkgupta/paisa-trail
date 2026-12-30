import { once } from 'node:events';
import { createApp } from '../../src/app.js';

// Starts the API on a free port for one test and returns its address.
export async function startServer(t, options) {
  const server = createApp(options).listen(0);
  await once(server, 'listening');
  t.after(() => server.close());
  return `http://localhost:${server.address().port}`;
}
