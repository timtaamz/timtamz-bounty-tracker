// Vercel serverless entry point for /api/auth/callback/<provider>
// (OAuth callback). Routing lives in lib/handler.js, which reads the
// exact path from req.url.
import { handleRequest } from '../../../lib/handler.js';

export default function handler(req, res) {
  return handleRequest(req, res);
}
