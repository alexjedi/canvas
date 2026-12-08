import { isOwner, login, logout, projectRole } from "./auth";
import { listVersions, nameVersion, openLive, pullChanges, pushChanges, readAsset, readVersion, restoreVersion, writeAsset } from "./document";
import type { Env } from "./env";
import { fail, json } from "./http";
import { createLink, listLinks, renameLink, revokeLink } from "./links";
import { createFolder, createProject, listWorkspace, readProject, removeFolder, removeProject, updateFolder, updateProject } from "./workspace";

export { ProjectRoom } from "./room";

const ID = "([A-Za-z0-9_-]+)";
const PROJECT = new RegExp(`^/api/projects/${ID}$`);
const FOLDER = new RegExp(`^/api/folders/${ID}$`);
const CHANGES = new RegExp(`^/api/projects/${ID}/changes$`);
const ASSET = new RegExp(`^/api/projects/${ID}/assets/${ID}$`);
const LIVE = new RegExp(`^/api/projects/${ID}/live$`);
const LINKS = new RegExp(`^/api/projects/${ID}/links$`);
const LINK = new RegExp(`^/api/projects/${ID}/links/${ID}$`);
const VERSIONS = new RegExp(`^/api/projects/${ID}/versions$`);
const VERSION = new RegExp(`^/api/projects/${ID}/versions/(\\d+)$`);
const RESTORE = new RegExp(`^/api/projects/${ID}/versions/(\\d+)/restore$`);

async function ownerRoute(request: Request, env: Env, path: string): Promise<Response | null> {
  const method = request.method;
  if (path === "/api/workspace" && method === "GET") return listWorkspace(env);
  if (path === "/api/projects" && method === "POST") return createProject(env, request);
  if (path === "/api/folders" && method === "POST") return createFolder(env, request);
  const project = PROJECT.exec(path)?.[1];
  if (project && method === "PATCH") return updateProject(env, project, request);
  if (project && method === "DELETE") return removeProject(env, project);
  const links = LINKS.exec(path)?.[1];
  if (links && method === "GET") return listLinks(env, links);
  if (links && method === "POST") return createLink(env, links, request);
  const link = LINK.exec(path);
  if (link && method === "PATCH") return renameLink(env, link[1], link[2], request);
  if (link && method === "DELETE") return revokeLink(env, link[1], link[2]);
  const versions = VERSIONS.exec(path)?.[1];
  if (versions && method === "GET") return listVersions(env, versions);
  if (versions && method === "POST") return nameVersion(env, versions, request);
  const version = VERSION.exec(path);
  if (version && method === "GET") return readVersion(env, version[1], Number(version[2]));
  const restore = RESTORE.exec(path);
  if (restore && method === "POST") return restoreVersion(env, restore[1], Number(restore[2]));
  const folder = FOLDER.exec(path)?.[1];
  if (folder && method === "PATCH") return updateFolder(env, folder, request);
  if (folder && method === "DELETE") return removeFolder(env, folder);
  return null;
}

async function projectRoute(request: Request, env: Env, url: URL): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;
  const project = (PROJECT.exec(path) ?? CHANGES.exec(path) ?? ASSET.exec(path) ?? LIVE.exec(path))?.[1];
  if (!project || (PROJECT.test(path) && method !== "GET")) return null;
  const role = await projectRole(request, env, project);
  if (!role) return fail(401, "Sign in or use a share link");
  const found = await readProject(env, project);
  if (!found) return fail(404, "No such project");
  if (method !== "GET" && role === "view") return fail(403, "This link is view only");
  if (PROJECT.test(path)) return json({ ...found, role });
  if (LIVE.test(path)) return request.headers.get("upgrade") === "websocket" ? openLive(env, project, role, request) : fail(426, "WebSocket expected");
  if (CHANGES.test(path)) return method === "GET" ? pullChanges(env, project, url) : method === "POST" ? pushChanges(env, project, request) : null;
  const asset = ASSET.exec(path)?.[2] ?? "";
  return method === "GET" ? readAsset(env, project, asset) : method === "PUT" ? writeAsset(env, project, asset, request) : null;
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin && origin !== url.origin) return fail(403, "Cross-origin request refused");
  if (path === "/api/login" && request.method === "POST") return login(request, env);
  if (path === "/api/logout" && request.method === "POST") return logout();
  if (path === "/api/session" && request.method === "GET") return json({ owner: await isOwner(request, env) });
  const shared = await projectRoute(request, env, url);
  if (shared) return shared;
  if (!(await isOwner(request, env))) return fail(401, "Sign in");
  return (await ownerRoute(request, env, path)) ?? fail(404, "Not found");
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return new URL(request.url).pathname.startsWith("/api/") ? route(request, env) : env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
