import type { StoredNode, Version } from "../../shared/api";
import { normalizeNode } from "../doc/create";
import { SEQ, writeMeta } from "../doc/persist";
import { nodes } from "../doc/store";
import type { SceneNode } from "../doc/types";
import { api, send } from "../workspace/api";
import { applyChange } from "./apply";
import { flush, pause, resume, syncPath } from "./start";

export const history = { versions: [] as Version[], viewing: 0, revision: 0 };

const listeners = new Set<() => void>();

export function onHistory(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function changed() {
  history.revision++;
  listeners.forEach((fn) => fn());
}

export async function loadVersions() {
  history.versions = await api<Version[]>(`${syncPath()}/versions`);
  changed();
}

export async function preview(seq: number) {
  if (history.viewing === 0 && !(await pause())) return;
  const state = await api<{ set: StoredNode[] }>(`${syncPath()}/versions/${seq}`);
  const kept = new Set(state.set.map((node) => node.id));
  const removed: string[] = [];
  for (const id of nodes.keys()) if (!kept.has(id)) removed.push(id);
  applyChange((state.set as SceneNode[]).map(normalizeNode), removed);
  writeMeta(SEQ, seq);
  history.viewing = seq;
  changed();
}

export function backToLatest() {
  const from = history.viewing;
  if (from === 0) return;
  history.viewing = 0;
  resume(from);
  changed();
}

export async function restore() {
  if (history.viewing === 0) return;
  await send("POST", `${syncPath()}/versions/${history.viewing}/restore`);
  backToLatest();
  await loadVersions();
}

export async function saveVersion(name: string) {
  const label = name.trim();
  if (!label || history.viewing !== 0) return;
  await flush();
  await send("POST", `${syncPath()}/versions`, { name: label });
  await loadVersions();
}
