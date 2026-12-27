/** Calls the backend from the browser. Throws an Error whose message can be shown to the user. */
export async function send<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (res.ok) return data;
  if (res.status === 429) throw new Error("Too many attempts. Wait a minute and try again.");
  const message = Array.isArray(data?.message) ? data.message.join(". ") : data?.message;
  throw new Error(message ?? "Something went wrong. Try again.");
}
