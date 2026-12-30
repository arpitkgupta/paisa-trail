import { ApiError, readAnswer, UNREACHABLE } from './answer.js';

// Every request the page makes goes through here.
export async function get(path, signal) {
  let response;
  try {
    response = await fetch(path, { signal, headers: { Accept: 'application/json' } });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(UNREACHABLE);
  }
  return readAnswer(response);
}
