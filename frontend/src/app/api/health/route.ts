/**
 * Liveness probe. Deliberately dependency-free so it stays green even when the
 * identity provider or the backend API is down.
 */
export async function GET() {
  return Response.json({ status: 'ok' });
}
