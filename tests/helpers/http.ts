/**
 * Helpers for calling route handlers directly, the same way Next.js does:
 * a standard Request goes in, a standard Response comes out.
 */

export function jsonRequest(method: string, path: string, body?: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function getRequest(path: string): Request {
  return new Request(`http://localhost${path}`);
}

/** The `context` argument of a route with an [id] segment. */
export function idContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

// biome-ignore lint/suspicious/noExplicitAny: test bodies are inspected loosely.
export async function readBody(response: Response): Promise<any> {
  return response.json();
}
