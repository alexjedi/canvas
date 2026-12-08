import { hashToken } from "./auth";
import type { Env } from "./env";
import { fail, json, readJson } from "./http";

export async function listLinks(env: Env, project: string): Promise<Response> {
  const links = await env.DB.prepare("SELECT hash, role, label, created FROM links WHERE project = ? AND revoked = 0 ORDER BY created DESC").bind(project).all();
  return json(links.results);
}

export async function createLink(env: Env, project: string, request: Request): Promise<Response> {
  const body = await readJson(request, 1024);
  const role = body?.role;
  if (role !== "view" && role !== "edit") return fail(400, "Role must be view or edit");
  const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const link = { hash: await hashToken(token), role, label: role === "edit" ? "Edit link" : "View link", created: Date.now() };
  await env.DB.prepare("INSERT INTO links (hash, project, role, label, created) VALUES (?, ?, ?, ?, ?)").bind(link.hash, project, role, link.label, link.created).run();
  return json({ ...link, token });
}

export async function renameLink(env: Env, project: string, hash: string, request: Request): Promise<Response> {
  const body = await readJson(request, 1024);
  const label = typeof body?.label === "string" ? body.label.trim().slice(0, 60) : "";
  if (!label) return fail(400, "Label required");
  await env.DB.prepare("UPDATE links SET label = ? WHERE hash = ? AND project = ?").bind(label, hash, project).run();
  return json({ ok: true });
}

export async function revokeLink(env: Env, project: string, hash: string): Promise<Response> {
  await env.DB.prepare("UPDATE links SET revoked = 1 WHERE hash = ? AND project = ?").bind(hash, project).run();
  await env.ROOMS.get(env.ROOMS.idFromName(project)).dropGuests();
  return json({ ok: true });
}
