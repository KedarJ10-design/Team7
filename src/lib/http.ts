import { NextResponse } from 'next/server';

export type ParseJsonResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; response: NextResponse };

/**
 * Safely parse a JSON object payload from a Request.
 * Rejects malformed JSON, null, arrays, and primitive values with HTTP 400.
 */
export async function parseJsonObject(
  request: Request,
  options: { allowEmpty?: boolean } = {}
): Promise<ParseJsonResult> {
  const { allowEmpty = false } = options;
  try {
    const raw = await request.text();
    if (raw.trim().length === 0) {
      if (allowEmpty) {
        return { ok: true, data: {} };
      }
      return {
        ok: false,
        response: NextResponse.json({ error: 'Invalid JSON object payload' }, { status: 400 }),
      };
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 }),
      };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 }),
    };
  }
}
