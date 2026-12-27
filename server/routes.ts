// Connects URLs to the functions in claims.ts and policy.ts. Every route needs a signed-in user (see app.ts).
import { Router } from 'express';
import multer from 'multer';
import { currentUser, requireRole } from './auth.ts';
import { decideClaim, getClaim, getReceipt, getSummary, listClaims, submitClaim } from './claims.ts';
import type { Db } from './db.ts';
import { requireSpace } from './limits.ts';
import { listPolicies, setPolicy } from './policy.ts';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

export function apiRoutes(db: Db): Router {
  const router = Router();

  router.get('/claims', async (req, res) => {
    res.json(await listClaims(db, currentUser(res), req.query.status));
  });
  // The role is checked before the upload is read, so others cannot make the server load files.
  router.post('/claims', requireRole('employee'), requireSpace(db), upload.single('receipt'), async (req, res) => {
    const file = req.file && { name: Buffer.from(req.file.originalname, 'latin1').toString('utf8'), bytes: req.file.buffer };
    res.status(201).json(await submitClaim(db, currentUser(res), req.body, file));
  });
  router.get('/claims/:id', async (req, res) => {
    res.json(await getClaim(db, currentUser(res), req.params.id));
  });
  router.get('/claims/:id/receipt', async (req, res) => {
    const { type, content } = await getReceipt(db, currentUser(res), req.params.id);
    res.set({ 'Content-Type': type, 'Cache-Control': 'private, no-store' }).send(Buffer.from(content));
  });
  router.post('/claims/:id/decision', async (req, res) => {
    await decideClaim(db, currentUser(res), req.params.id, req.body);
    res.status(204).end();
  });
  router.get('/summary', async (_req, res) => {
    res.json(await getSummary(db, currentUser(res)));
  });
  router.get('/policies', async (_req, res) => {
    res.json(await listPolicies(db, currentUser(res)));
  });
  router.put('/policies', async (req, res) => {
    await setPolicy(db, currentUser(res), req.body);
    res.status(204).end();
  });
  return router;
}
