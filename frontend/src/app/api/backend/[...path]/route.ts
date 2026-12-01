import { NextResponse, type NextRequest } from 'next/server';
import { getAccessToken } from '@/features/auth/server/get-access-token';

const BACKEND_TIMEOUT_MS = 300_000;
const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
const DEFAULT_BACKEND_URL =
  process.env.BACKEND_INTERNAL_URL ||
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api';

/**
 * Same-origin BFF proxy for EVALIA / AMC backend.
 *
 * Forwards requests from the browser to the backend Node.js API (port 4000).
 * Handles JSON, multipart/form-data (CSV uploads, scan files, RAG documents),
 * and binary stream downloads (PDFs, ZIPs, exports).
 */
async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const base = DEFAULT_BACKEND_URL.replace(/\/$/, '');
  const segments = (path || []).join('/');
  const target = `${base}/${segments}${request.nextUrl.search}`;

  const token = await getAccessToken().catch(() => null);
  const incomingContentType = request.headers.get('content-type') || '';

  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const idempotencyKey = request.headers.get(IDEMPOTENCY_KEY_HEADER);
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  let body: BodyInit | null = null;
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

  if (hasBody) {
    if (incomingContentType.includes('multipart/form-data')) {
      headers['Content-Type'] = incomingContentType;
      body = await request.arrayBuffer();
    } else {
      headers['Content-Type'] = incomingContentType || 'application/json';
      headers.Accept = 'application/json';
      body = await request.text().catch(() => null);
    }
  } else {
    headers.Accept = request.headers.get('accept') || 'application/json';
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (caught) {
    const timedOut =
      caught instanceof DOMException && caught.name === 'TimeoutError';
    return NextResponse.json(
      { error: timedOut ? 'backend_timeout' : 'backend_unreachable' },
      { status: timedOut ? 504 : 502 },
    );
  }

  const upstreamContentType =
    upstream.headers.get('content-type')?.toLowerCase() || '';

  // Stream binary downloads (PDF, ZIP, CSV, images, etc.)
  if (
    upstreamContentType.includes('application/pdf') ||
    upstreamContentType.includes('application/zip') ||
    upstreamContentType.includes('application/x-tar') ||
    upstreamContentType.includes('application/octet-stream') ||
    upstreamContentType.includes('image/') ||
    upstreamContentType.includes('text/csv')
  ) {
    const responseHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      responseHeaders.set(key, value);
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  }

  // Handle JSON and text responses
  const payload = await upstream.text().catch(() => '');
  let json: unknown = null;
  try {
    json = payload ? JSON.parse(payload) : null;
  } catch {
    json = payload;
  }

  return NextResponse.json(json, { status: upstream.status });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
