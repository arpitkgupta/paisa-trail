import { KIND_PICTURES } from './kind-pictures.js';
import { PROBLEMS } from '../lib/words.js';
import { MoneyLine } from './MoneyLine.jsx';

export function KindList({ title }) {
  return (
    <section className="kinds" aria-labelledby="kinds-heading">
      <h2 id="kinds-heading">{title}</h2>
      <p className="muted">In each picture, left to right: the bank, the payment company, the shop.</p>
      <ul className="kind-list">
        {Object.entries(PROBLEMS).map(([code, { name, meaning }]) => (
          <li key={code}>
            <MoneyLine picture={KIND_PICTURES[code]} />
            <h3>{name}</h3>
            <p className="muted">{meaning}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
