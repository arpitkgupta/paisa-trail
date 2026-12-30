import crypto from 'node:crypto';
import express from 'express';
import { ApiError, invalidJson } from './errors.js';

// The steps every signed endpoint starts with, in the agreed order: size, signature, JSON.
// Afterwards req.body is still the exact bytes and req.json is what they say.
export function signedBody({ limit, secret }) {
  return [
    // Unpacking a compressed body would give us other bytes than the ones that were sent.
    express.raw({ type: () => true, limit, inflate: false }),
    (req, res, next) => {
      const bytes = req.body ?? Buffer.alloc(0);
      if (!signatureMatches(bytes, req.get('X-Signature'), secret)) {
        throw new ApiError(401, 'BAD_SIGNATURE', "The signature is missing or doesn't match the body.");
      }
      req.json = parseJson(bytes);
      next();
    },
  ];
}

function signatureMatches(bytes, header, secret) {
  if (!/^sha256=[0-9a-f]{64}$/.test(header ?? '')) return false;
  const received = Buffer.from(header.slice('sha256='.length), 'hex');
  const expected = crypto.createHmac('sha256', secret).update(bytes).digest();
  // === stops at the first difference, and the time it takes would show how much of a guess was right.
  return crypto.timingSafeEqual(received, expected);
}

export function parseJson(bytes) {
  try {
    // "fatal" refuses broken text instead of quietly replacing the bad letters.
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw invalidJson("The body isn't valid JSON.");
  }
}
