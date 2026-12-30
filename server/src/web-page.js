import path from 'node:path';
import express from 'express';

// Sends the built dashboard, so the page and the API share one address.
export function webPage(folder) {
  const router = express.Router();
  // These file names change whenever their content does, so a browser may keep them for good.
  router.use('/assets', express.static(path.join(folder, 'assets'), { immutable: true, maxAge: '1y' }));
  router.use(express.static(folder, { index: false }));
  router.get(/.*/, (req, res, next) => {
    if (/^\/(api|feeds|webhooks|assets)(\/|$)/.test(req.path)) return next();
    // The page works out what to show from the address, so a copied link or a reload gets the same file as the start page.
    const isKnown = req.path === '/' || /^\/(demo\/[^/]+|runs\/[^/]+(\/payments(\/[^/]+)?|\/unmatched)?)\/?$/.test(req.path);
    res.status(isKnown ? 200 : 404).set('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: folder, cacheControl: false });
  });
  return router;
}

// Tells the browser to run only our own files, and not to show the site inside someone else's page.
export function safetyHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  });
  next();
}
