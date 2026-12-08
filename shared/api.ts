export type Role = "owner" | "edit" | "view";

export interface StoredNode {
  id: string;
  asset?: string;
}

export interface Change {
  set: StoredNode[];
  del: string[];
  since: number;
}

export interface Delta {
  seq: number;
  set: StoredNode[];
  del: string[];
  missing: string[];
}

export type LiveMessage =
  | { t: "delta"; seq: number; set: StoredNode[]; del: string[] }
  | { t: "ack"; seq: number; missing: string[] }
  | { t: "peer"; id: string; d: Record<string, unknown> }
  | { t: "gone"; id: string };

export interface Version {
  seq: number;
  at: number;
  mark: string;
}

export interface ShareLink {
  hash: string;
  role: "view" | "edit";
  label: string;
  created: number;
  token?: string;
}

export const ASSET_ID = /^[0-9a-f]{32}$/;
export const MAX_ASSET_BYTES = 25 * 1024 * 1024;
export const MAX_CHANGE_BYTES = 8 * 1024 * 1024;
