import { applyRemote } from "../doc/store";
import type { SceneNode } from "../doc/types";

export const gate = { applying: false, paused: false };

export function applyChange(set: SceneNode[], del: string[]) {
  if (set.length === 0 && del.length === 0) return;
  gate.applying = true;
  try {
    applyRemote(set, del);
  } finally {
    gate.applying = false;
  }
}
