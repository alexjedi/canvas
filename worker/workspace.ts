import type { Env } from "./env";
import { createId, fail, json, readJson } from "./http";

const BODY_LIMIT = 4096;

type Fields = Record<string, "string" | "number" | "boolean">;

const PROJECT_FIELDS: Fields = { folder: "string", name: "string", updated: "number", trashed: "boolean" };
const FOLDER_FIELDS: Fields = { parent: "string", name: "string", position: "number" };

const toProject = (row: Record<string, unknown>) => ({ ...row, trashed: row.trashed === 1 });

function pick(body: Record<string, unknown>, fields: Fields): { columns: string[]; values: (string | number)[] } {
  const columns: string[] = [];
  const values: (string | number)[] = [];
  for (const [name, kind] of Object.entries(fields)) {
    const value = body[name];
    if (typeof value !== kind) continue;
    columns.push(name);
    values.push(typeof value === "boolean" ? Number(value) : (value as string | number));
  }
  return { columns, values };
}

async function update(env: Env, table: "projects" | "folders", fields: Fields, id: string, request: Request): Promise<Response> {
  const body = await readJson(request, BODY_LIMIT);
  if (!body) return fail(400, "Invalid body");
  const { columns, values } = pick(body, fields);
  if (columns.length === 0) return fail(400, "Nothing to change");
  await env.DB.prepare(`UPDATE ${table} SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`)
    .bind(...values, id)
    .run();
  return json({ ok: true });
}

export async function listWorkspace(env: Env): Promise<Response> {
  const [folders, projects] = await env.DB.batch([env.DB.prepare("SELECT * FROM folders"), env.DB.prepare("SELECT * FROM projects")]);
  return json({ folders: folders.results, projects: (projects.results as Record<string, unknown>[]).map(toProject) });
}

export async function readProject(env: Env, id: string) {
  const row = await env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first<Record<string, unknown>>();
  return row ? toProject(row) : null;
}

export async function createProject(env: Env, request: Request): Promise<Response> {
  const body = await readJson(request, BODY_LIMIT);
  if (!body || typeof body.name !== "string" || typeof body.folder !== "string") return fail(400, "Invalid body");
  const now = Date.now();
  const project = { id: createId(), folder: body.folder, name: body.name, created: now, updated: now, trashed: false };
  await env.DB.prepare("INSERT INTO projects (id, folder, name, created, updated) VALUES (?, ?, ?, ?, ?)")
    .bind(project.id, project.folder, project.name, now, now)
    .run();
  return json(project);
}

export const updateProject = (env: Env, id: string, request: Request) => update(env, "projects", PROJECT_FIELDS, id, request);

export async function removeProject(env: Env, id: string): Promise<Response> {
  await env.DB.batch([env.DB.prepare("DELETE FROM projects WHERE id = ?").bind(id), env.DB.prepare("DELETE FROM links WHERE project = ?").bind(id)]);
  await env.ROOMS.get(env.ROOMS.idFromName(id)).destroy();
  return json({ ok: true });
}

export async function createFolder(env: Env, request: Request): Promise<Response> {
  const body = await readJson(request, BODY_LIMIT);
  if (!body || typeof body.name !== "string" || typeof body.parent !== "string") return fail(400, "Invalid body");
  const folder = { id: createId(), parent: body.parent, name: body.name, position: Date.now() };
  await env.DB.prepare("INSERT INTO folders (id, parent, name, position) VALUES (?, ?, ?, ?)").bind(folder.id, folder.parent, folder.name, folder.position).run();
  return json(folder);
}

export const updateFolder = (env: Env, id: string, request: Request) => update(env, "folders", FOLDER_FIELDS, id, request);

export async function removeFolder(env: Env, id: string): Promise<Response> {
  const folder = await env.DB.prepare("SELECT parent FROM folders WHERE id = ?").bind(id).first<{ parent: string }>();
  if (!folder) return json({ ok: true });
  await env.DB.batch([
    env.DB.prepare("UPDATE folders SET parent = ? WHERE parent = ?").bind(folder.parent, id),
    env.DB.prepare("UPDATE projects SET folder = ? WHERE folder = ?").bind(folder.parent, id),
    env.DB.prepare("DELETE FROM folders WHERE id = ?").bind(id),
  ]);
  return json({ ok: true });
}
