// The 1,000 payments as dots. Which dot is which payment means nothing, and the page says so.
export const COLUMNS = 40;
export const ROWS = 25;
export const DOTS = COLUMNS * ROWS;

// Sizes are a share of the space one dot has.
const NOT_ARRIVED = { size: 0.2, square: 0 };
const ARRIVED = { size: 0.68, square: 0 };
const FINE = { size: 0.36, square: 0 };
const PROBLEM = { size: 0.8, square: 1 };

// How each dot looks. `withProblem` is null until the check is done.
export function lookOfDots(arrived, withProblem) {
  const squares = new Set(withProblem === null ? [] : spread(withProblem, arrived));
  return Array.from({ length: DOTS }, (_, index) => {
    if (index >= arrived) return NOT_ARRIVED;
    if (withProblem === null) return ARRIVED;
    return squares.has(index) ? PROBLEM : FINE;
  });
}

// Spreads `count` places over the first `among` dots, always the same ones. Steps of 0.618 of the whole never bunch up.
function spread(count, among) {
  const free = Array.from({ length: Math.min(among, DOTS) }, (_, index) => index);
  const places = [];
  for (let turn = 1; turn <= count && free.length > 0; turn += 1) {
    const [place] = free.splice(Math.floor(((turn * 0.618034) % 1) * free.length), 1);
    places.push(place);
  }
  return places;
}

// What the picture shows, counted from the problems themselves. One payment can have two problems, and two payments can
// share one, so the summary's totals would draw the wrong number. An UNMATCHED problem is about a bank line; the
// payments it names are only guesses.
export function countForPicture(problems) {
  const aboutPayments = problems.filter(({ code }) => code !== 'UNMATCHED');
  return {
    payments: new Set(aboutPayments.flatMap(({ paymentIds }) => paymentIds)).size,
    bankLines: problems.length - aboutPayments.length,
  };
}
