import type { IncomingMessage, ServerResponse } from 'node:http';

const ALLOWED_IMAGE_HOSTS = new Set([
  'image.tmdb.org',
  'images.metahub.space',
  'live.metahub.space',
  'episodes.metahub.space',
  'lh3.googleusercontent.com',
  'ui-avatars.com',
  'images.unsplash.com',
]);

interface ProxyRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface ProxyResponse extends ServerResponse {
  status?: (code: number) => ProxyResponse;
  json?: (payload: unknown) => unknown;
  send?: (body: unknown) => unknown;
}

function sendJson(res: ProxyResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: ProxyRequest, res: ProxyResponse) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.end();
    return;
  }

  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const rawFromQuery = req.query?.url;
    let rawUrl = Array.isArray(rawFromQuery) ? rawFromQuery[0] : rawFromQuery;
    if (!rawUrl && req.url) {
      const parsedReq = new URL(req.url, 'http://localhost');
      rawUrl = parsedReq.searchParams.get('url') || undefined;
    }

    if (!rawUrl) {
      sendJson(res, 400, { error: 'Missing url query parameter' });
      return;
    }

    let target: URL;
    try {
      target = new URL(rawUrl);
    } catch {
      sendJson(res, 400, { error: 'Invalid URL' });
      return;
    }

    if (target.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(target.hostname)) {
      sendJson(res, 403, { error: 'Host not permitted' });
      return;
    }

    const upstream = await fetch(target.toString(), {
      headers: {
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!upstream.ok) {
      sendJson(res, upstream.status, { error: `Upstream failed with ${upstream.status}` });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      sendJson(res, 415, { error: 'Upstream response is not an image' });
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    res.end(buffer);
  } catch (err: any) {
    sendJson(res, 502, { error: err?.message || 'Image proxy failure' });
  }
}
