import crypto from 'node:crypto';
import express from 'express';
import { ApiError, invalidJson } from './errors.js';

const SIGNATURE = /^sha256=[0-9a-f]{64}$/;

// The steps every signed endpoint starts with, in the agreed order: is there a signature, size, signature, JSON.
// `gate` limits how many bodies are held in memory at once. It matters for the large ones: until the last byte is here we
// can't know whether the sender is allowed to send at all.
// Afterwards req.body is still the exact bytes and req.json is what they say.
export function signedBody({ limit, secret, gate }) {
  // Unpacking a compressed body would give us other bytes than the ones that were sent.
  const readBody = express.raw({ type: () => true, limit, inflate: false });
  return [
    (req, res, next) => {
      if (!SIGNATURE.test(req.get('X-Signature') ?? '')) throw badSignature();
      const leave = gate?.enter();
      readBody(req, res, (error) => {
        leave?.();
        next(error);
      });
    },
    (req, res, next) => {
      const bytes = req.body ?? Buffer.alloc(0);
      if (!signatureMatches(bytes, req.get('X-Signature'), secret)) {
        throw badSignature();
      }
      req.json = parseJson(bytes);
      next();
    },
  ];
}

const badSignature = () => new ApiError(401, 'BAD_SIGNATURE', "The signature is missing or doesn't match the body.");

function signatureMatches(bytes, header, secret) {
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
