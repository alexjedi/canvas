const HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...HEADERS, ...headers } });

export const rawJson = (body: string) => new Response(body, { headers: HEADERS });

export const fail = (status: number, error: string) => json({ error }, status);

export async function readJson(request: Request, limit: number): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > limit) return null;
    const body: unknown = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function createId(): string {
  const parts = crypto.getRandomValues(new Uint32Array(2));
  return parts[0].toString(36) + parts[1].toString(36);
}
