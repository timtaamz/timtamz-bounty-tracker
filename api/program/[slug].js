// Vercel serverless entry point for GET /api/program/<slug>.
// Plain Vercel functions do not match multi-segment catch-alls
// (api/[...route].js only receives a single segment), so this explicit
// dynamic route handles the nested program path. Routing itself lives
// in lib/handler.js, which reads the slug from req.url.
import { handleRequest } from '../../lib/handler.js';

export default function handler(req, res) {
  return handleRequest(req, res);
}
