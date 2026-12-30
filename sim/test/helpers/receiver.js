import http from 'node:http';

// A small stand-in for the real server. It keeps every request as the exact bytes that came in.
// `reply(request, triesSoFar)` may return { status, body } to answer differently, or 'hang up' to cut the connection.
// The request counts as in flight until `reply` is done, so a test can hold requests back.
export async function startReceiver(t, reply = () => null) {
  const requests = [];
  const triesByEvent = new Map();
  const savedEvents = new Set();
  const inFlight = { now: 0, most: 0 };

  function normalAnswer({ path, json }) {
    if (path === '/feeds/runs') return { status: 201, body: { runId: 'run_TestReceiver01' } };
    if (path === '/feeds/orders') return { status: 200, body: { received: json.orders.length } };
    if (path === '/feeds/bank-lines') return { status: 200, body: { received: json.lines.length } };
    if (path === '/feeds/check') return { status: 202, body: { accepted: true } };
    const duplicate = savedEvents.has(json.eventId);
    savedEvents.add(json.eventId);
    return { status: 200, body: { received: true, duplicate } };
  }

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const request = { path: req.url, headers: req.headers, bytes, json: bytes.length > 0 ? JSON.parse(bytes) : {} };
    requests.push(request);

    inFlight.now += 1;
    inFlight.most = Math.max(inFlight.most, inFlight.now);
    const key = request.json.eventId ?? request.path;
    const tries = (triesByEvent.get(key) ?? 0) + 1;
    triesByEvent.set(key, tries);
    const special = await reply(request, tries);
    inFlight.now -= 1;
    if (special === 'hang up') {
      req.socket.destroy();
      return;
    }
    const { status, body } = special ?? normalAnswer(request);
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const sentTo = (path) => requests.filter((request) => request.path === path);
  return { url: `http://127.0.0.1:${server.address().port}`, requests, sentTo, inFlight };
}
