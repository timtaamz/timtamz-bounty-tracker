// Vercel serverless entry point. All API and public data routes are
// handled by lib/handler.js; vercel.json rewrites /llms.txt, /changes,
// /changes.xml and /program/<slug> onto internal /api/_* paths.
import { handleRequest } from '../lib/handler.js';

export default function handler(req, res) {
  return handleRequest(req, res);
}
