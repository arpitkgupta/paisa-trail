// Who pressed the button, as far as the limits need to know. The address itself is never kept or logged.
import crypto from 'node:crypto';
import net from 'node:net';

const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// Returns a function that turns a request into 64 letters and digits, the same ones for the same visitor.
export function createVisitorHash({ secret, networkOf }) {
  // A key of its own, so these hashes say nothing about the signatures made with the secret.
  // Without a key, trying all four billion IPv4 addresses would show which one a hash belongs to.
  const key = crypto.createHmac('sha256', secret).update('paisa-trail demo visitor').digest();
  return (req) => crypto.createHmac('sha256', key).update(networkOf(req)).digest('hex');
}

// Returns a function that reads where a request came from.
// `addressHeader` is a header that the host's proxy always overwrites with the visitor's address. Without the setting no
// header is believed: anyone can send any header, and with it get fresh limits every time.
export function createNetworkReader({ addressHeader }) {
  let hasWarned = false;
  return (req) => toNetwork(readAddress(req));

  function readAddress(req) {
    const socketAddress = req.socket.remoteAddress ?? '';
    if (!addressHeader) return socketAddress;
    const address = req.get(addressHeader)?.trim() ?? '';
    if (net.isIP(address)) return address;
    // Our own simulator doesn't come through the proxy.
    if (LOCAL.has(socketAddress)) return socketAddress;
    // Everybody then shares the proxy's address. Too strict is safer here than no limit at all.
    if (!hasWarned) console.error(`Demo: ${addressHeader} doesn't hold one address, so visitors share their limits`);
    hasWarned = true;
    return socketAddress;
  }
}

// One IPv4 address, or the first half of an IPv6 address: a home gets at least that many IPv6 addresses to pick from.
export function toNetwork(address) {
  const plain = address.split('%')[0];
  if (!net.isIPv6(plain)) return plain;
  const groups = readGroups(plain);
  const isIPv4Inside = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (isIPv4Inside) return [groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255].join('.');
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}

// The eight numbers of an IPv6 address. URL writes every spelling of an address in one way, like 2001:db8::1.
function readGroups(address) {
  const [start, end] = new URL(`http://[${address}]`).hostname.slice(1, -1).split('::');
  const numbers = (text) => (text ? text.split(':').map((group) => parseInt(group, 16)) : []);
  const [first, last] = [numbers(start), numbers(end)];
  return [...first, ...Array(8 - first.length - last.length).fill(0), ...last];
}
