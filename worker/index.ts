import type { Env } from '../cloudflare.config';

const MAX_BODY_BYTES = 1_500_000;

function sanitizeSyncId(raw: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      if (request.method === 'GET' && url.pathname === '/api/health') {
        return jsonResponse({
          ok: true,
          mode: 'cloudflare-edge',
          python: 'Pyodide Python 3.12 (浏览器端)',
          git: 'Git 沙箱 (浏览器端)',
          cloudSync: true,
        });
      }

      if (url.pathname === '/api/progress') {
        const syncId = sanitizeSyncId(url.searchParams.get('syncId'));
        if (syncId.length < 3) {
          return jsonResponse(
            { ok: false, error: 'Invalid syncId (must be 3-32 chars: a-z, 0-9, -, _)' },
            400,
          );
        }

        const kvKey = `progress:${syncId}`;

        if (request.method === 'GET') {
          const stored = await env.EXAM_KV.get(kvKey, 'json');
          return jsonResponse({
            exists: stored !== null,
            syncId,
            data: stored,
          });
        }

        if (request.method === 'POST') {
          const rawText = await request.text();
          if (rawText.length > MAX_BODY_BYTES) {
            return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
          }

          let parsed: unknown;
          try {
            parsed = JSON.parse(rawText);
          } catch {
            return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
          }

          if (!isPlainRecord(parsed)) {
            return jsonResponse({ ok: false, error: 'Payload must be a JSON object' }, 400);
          }

          const normalized = {
            hist: isPlainRecord(parsed.hist) ? parsed.hist : {},
            runs: isPlainRecord(parsed.runs) ? parsed.runs : {},
            last: typeof parsed.last === 'string' ? parsed.last : '',
            labsPassed: isPlainRecord(parsed.labsPassed) ? parsed.labsPassed : {},
            codeDrafts: isPlainRecord(parsed.codeDrafts) ? parsed.codeDrafts : {},
            updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          };

          await env.EXAM_KV.put(kvKey, JSON.stringify(normalized));

          console.log(
            JSON.stringify({
              event: 'progress_saved',
              syncId,
              histCount: Object.keys(normalized.hist).length,
              labsCount: Object.keys(normalized.labsPassed).length,
            }),
          );

          return jsonResponse({
            ok: true,
            syncId,
            savedAt: new Date().toISOString(),
          });
        }

        return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
      }

      if (url.pathname.startsWith('/api/')) {
        return jsonResponse({ ok: false, error: 'API route not found' }, 404);
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'worker_error',
          path: url.pathname,
          method: request.method,
          message: err instanceof Error ? err.message : String(err),
        }),
      );
      return jsonResponse({ ok: false, error: 'Internal server error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
