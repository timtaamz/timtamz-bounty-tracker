// Cloudflare Pages Function: dynamic routes run the Timtamz handler,
// everything else falls through to the static site in public/.
import { handleCloudflareRequest, isDynamicRoute } from '../lib/cloudflare.js';

export async function onRequest(context) {
  const { pathname } = new URL(context.request.url);
  if (!isDynamicRoute(pathname)) return context.next();
  return handleCloudflareRequest(context.request, context.env);
}
