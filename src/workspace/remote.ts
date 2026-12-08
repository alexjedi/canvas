import { api, send } from "./api";
import type { Folder, Project, Workspace } from "./types";

export const remote: Workspace = {
  list: () => api("/workspace"),
  getProject: (id) => api<Project>(`/projects/${id}`).catch(() => undefined),
  createProject: (folder, name) => send<Project>("POST", "/projects", { folder, name }),
  updateProject: (id, patch) => send("PATCH", `/projects/${id}`, patch),
  removeProject: (id) => send("DELETE", `/projects/${id}`),
  createFolder: (parent, name) => send<Folder>("POST", "/folders", { parent, name }),
  updateFolder: (id, patch) => send("PATCH", `/folders/${id}`, patch),
  removeFolder: (id) => send("DELETE", `/folders/${id}`),
};
