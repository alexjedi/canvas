export const token = new URLSearchParams(location.hash.slice(1)).get("k") ?? "";

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Request failed with ${status}`);
  }
}

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`/api${path}`, token ? { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } } : init);
  if (!response.ok) throw new ApiError(response.status);
  return response;
}

export const api = async <T>(path: string, init?: RequestInit): Promise<T> => (await request(path, init)).json();

export const send = <T>(method: string, path: string, body?: unknown): Promise<T> => api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
