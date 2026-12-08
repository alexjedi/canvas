import { ASSET_ID, MAX_ASSET_BYTES, MAX_CHANGE_BYTES } from "../shared/api";
import type { Env } from "./env";
import { fail, json, rawJson, readJson } from "./http";
import { toIds, toRoomNodes, type RoomDelta } from "./room";

const room = (env: Env, project: string) => env.ROOMS.get(env.ROOMS.idFromName(project));

const assetKey = (id: string) => `assets/${id}`;

const encode = (delta: RoomDelta) =>
  rawJson(`{"seq":${delta.seq},"set":[${delta.set.join(",")}],"del":${JSON.stringify(delta.del)},"missing":${JSON.stringify(delta.missing)}}`);

export async function pullChanges(env: Env, project: string, url: URL): Promise<Response> {
  return encode(await room(env, project).pull(Number(url.searchParams.get("since")) || 0));
}

export async function pushChanges(env: Env, project: string, request: Request): Promise<Response> {
  const body = await readJson(request, MAX_CHANGE_BYTES);
  const set = body && toRoomNodes(body.set);
  if (!body || !set) return fail(400, "Invalid change");
  return encode(await room(env, project).push(project, set, toIds(body.del), Number(body.since) || 0));
}

export async function listVersions(env: Env, project: string): Promise<Response> {
  return json(await room(env, project).versions());
}

export async function readVersion(env: Env, project: string, seq: number): Promise<Response> {
  return rawJson(`{"seq":${seq},"set":[${(await room(env, project).stateAt(seq)).join(",")}]}`);
}

export async function nameVersion(env: Env, project: string, request: Request): Promise<Response> {
  const body = await readJson(request, 1024);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!name) return fail(400, "Name required");
  return json({ seq: await room(env, project).mark(project, name) });
}

export async function restoreVersion(env: Env, project: string, seq: number): Promise<Response> {
  return json({ seq: await room(env, project).restore(project, seq) });
}

export function openLive(env: Env, project: string, role: string, request: Request): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.set("x-role", role);
  headers.set("x-project", project);
  return room(env, project).fetch(new Request(request.url, { headers }));
}

export async function readAsset(env: Env, project: string, id: string): Promise<Response> {
  if (!ASSET_ID.test(id) || !(await room(env, project).hasAsset(id))) return fail(404, "No such image");
  const object = await env.BUCKET.get(assetKey(id));
  if (!object) return fail(404, "No such image");
  return new Response(object.body, {
    headers: { "content-type": object.httpMetadata?.contentType ?? "application/octet-stream", "cache-control": "private, max-age=31536000, immutable" },
  });
}

export async function writeAsset(env: Env, project: string, id: string, request: Request): Promise<Response> {
  if (!ASSET_ID.test(id)) return fail(400, "Invalid image id");
  if (Number(request.headers.get("content-length")) > MAX_ASSET_BYTES) return fail(413, "Image too large");
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_ASSET_BYTES) return fail(413, "Image too large");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let hash = "";
  for (let i = 0; i < 16; i++) hash += digest[i].toString(16).padStart(2, "0");
  if (hash !== id) return fail(400, "Image does not match its id");
  if (!(await env.BUCKET.head(assetKey(id)))) {
    await env.BUCKET.put(assetKey(id), bytes, { httpMetadata: { contentType: request.headers.get("content-type") ?? "application/octet-stream" } });
  }
  await room(env, project).addAsset(id);
  return json({ ok: true });
}
