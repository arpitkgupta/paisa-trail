import { formatCount } from '../lib/money.js';

// For whoever runs the system, so it stays small. It only matters when something is waiting or stuck.
export function Messages({ messages }) {
  const { waiting, done, parked } = messages;
  return (
    <section className="messages" aria-labelledby="messages-heading">
      <h2 id="messages-heading">Messages from the payment company</h2>
      <ul>
        <li>{formatCount(done)} handled</li>
        <li>
          {formatCount(waiting)} waiting{waiting > 0 && ' (this page updates by itself until they are done)'}
        </li>
        <li>
          {formatCount(parked)} set aside{parked > 0 && ' after failing five times: a person needs to look'}
        </li>
      </ul>
    </section>
  );
}
