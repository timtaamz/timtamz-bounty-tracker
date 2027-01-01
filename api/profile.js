// Vercel serverless entry point for /api/profile (own notebook profile
// in KV, session required). Routing lives in lib/handler.js.
import { handleRequest } from '../lib/handler.js';

export default function handler(req, res) {
  return handleRequest(req, res);
}
