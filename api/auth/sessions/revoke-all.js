// Vercel serverless entry point for POST /api/auth/sessions/revoke-all.
// Plain Vercel functions do not match multi-segment catch-alls, so this
// explicit nested route handles device-session revocation. Routing and
// session checks live in lib/handler.js.
import { handleRequest } from '../../../lib/handler.js';

export default function handler(req, res) {
  return handleRequest(req, res);
}
