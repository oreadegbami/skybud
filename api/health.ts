/**
 * Lightweight capability probe. Never calls Gemini, never exposes the key.
 * The client starts in Offline Mode and only flips to Online AI when ai === true.
 */
export async function GET(): Promise<Response> {
  return Response.json(
    { ok: true, ai: Boolean(process.env.GEMINI_API_KEY) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
