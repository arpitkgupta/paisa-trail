// Lets the part that saves messages and requests for a check wake the workers in the same process, so they needn't keep asking the database.
// A worker notes `rings` before it looks for work. If the bell rang while it was looking, `after` says so at once,
// and the work that came in between isn't missed.
export function createDoorbell() {
  let rings = 0;
  let next = Promise.withResolvers();
  return {
    get rings() {
      return rings;
    },
    ring() {
      rings += 1;
      next.resolve();
      next = Promise.withResolvers();
    },
    after(seen) {
      return seen === rings ? next.promise : Promise.resolve();
    },
  };
}
