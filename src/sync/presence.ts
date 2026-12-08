import { normalizeNode } from "../doc/create";
import { nodes, onCommit, openIds } from "../doc/store";
import type { SceneNode } from "../doc/types";
import { editor, toWorld } from "../editor/state";
import { applyChange, gate } from "./apply";
import { identity } from "./identity";
import { liveOpen, sendLive } from "./live";

export interface Peer {
  id: string;
  name: string;
  color: string;
  page: string;
  x: number;
  y: number;
  visible: boolean;
  selection: string[];
  seen: number;
}

const SEND_INTERVAL = 70;
const HEARTBEAT = 4000;
const PEER_TIMEOUT = 10_000;
const LIVE_BUDGET = 32_000;

export const peers = new Map<string, Peer>();
export const roster = { version: 0 };

const rosterListeners = new Set<() => void>();
const moveListeners = new Set<() => void>();
const pointer = { x: 0, y: 0, visible: false };
const live = new Map<string, number>();

let changed = false;
let sentAt = 0;
let sentSelection: readonly string[] = editor.selection;
let sentPage = "";

export function onRoster(fn: () => void) {
  rosterListeners.add(fn);
  return () => {
    rosterListeners.delete(fn);
  };
}

export function onPeerMove(fn: () => void) {
  moveListeners.add(fn);
  return () => {
    moveListeners.delete(fn);
  };
}

function bumpRoster() {
  roster.version++;
  rosterListeners.forEach((fn) => fn());
}

export function trackPointer(host: HTMLElement) {
  const move = (event: PointerEvent) => {
    const bounds = host.getBoundingClientRect();
    const world = toWorld(event.clientX - bounds.left, event.clientY - bounds.top);
    pointer.x = world.x;
    pointer.y = world.y;
    pointer.visible = true;
    changed = true;
  };
  const hide = () => {
    if (!pointer.visible) return;
    pointer.visible = false;
    changed = true;
  };
  window.addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", hide);
  window.addEventListener("blur", hide);
  return () => {
    window.removeEventListener("pointermove", move);
    document.documentElement.removeEventListener("pointerleave", hide);
    window.removeEventListener("blur", hide);
  };
}

function collectLive(): string {
  const open = openIds();
  const set: string[] = [];
  const del: string[] = [];
  let size = 0;
  const include = (id: string) => {
    const node = nodes.get(id);
    if (!node) {
      del.push(id);
      return;
    }
    const text = JSON.stringify(node);
    size += text.length;
    set.push(text);
  };
  if (open) {
    for (const id of open) {
      const version = nodes.get(id)?.version ?? -1;
      if (live.get(id) === version) continue;
      live.set(id, version);
      include(id);
    }
  } else if (live.size > 0) {
    for (const id of live.keys()) include(id);
    live.clear();
  }
  if (size > LIVE_BUDGET || (set.length === 0 && del.length === 0)) return "";
  return `,"set":[${set.join(",")}],"del":${JSON.stringify(del)}`;
}

function send() {
  const now = performance.now();
  for (const [id, peer] of peers) {
    if (now - peer.seen < PEER_TIMEOUT) continue;
    peers.delete(id);
    bumpRoster();
  }
  if (!liveOpen() || gate.paused) return;
  const liveSet = collectLive();
  const idle = !changed && !liveSet && sentSelection === editor.selection && sentPage === editor.page;
  if (idle && now - sentAt < HEARTBEAT) return;
  changed = false;
  sentAt = now;
  sentSelection = editor.selection;
  sentPage = editor.page;
  const beat = JSON.stringify({
    t: "here",
    n: identity.name,
    k: identity.color,
    p: editor.page,
    x: Math.round(pointer.x * 10) / 10,
    y: Math.round(pointer.y * 10) / 10,
    v: pointer.visible ? 1 : 0,
    s: editor.selection,
  });
  sendLive(liveSet ? `${beat.slice(0, -1)}${liveSet}}` : beat);
}

const isNode = (value: unknown): value is SceneNode => {
  const node = value as SceneNode | null;
  return !!node && typeof node.id === "string" && typeof node.kind === "string" && typeof node.parent === "string" && Array.isArray(node.children);
};

export function receivePeer(id: string, beat: Record<string, unknown>) {
  if (typeof beat.x !== "number" || typeof beat.y !== "number") return;
  let peer = peers.get(id);
  if (!peer) {
    peer = { id, name: "", color: "", page: "", x: beat.x, y: beat.y, visible: false, selection: [], seen: 0 };
    peers.set(id, peer);
    bumpRoster();
  }
  peer.name = String(beat.n ?? "");
  peer.color = String(beat.k ?? "");
  peer.page = String(beat.p ?? "");
  peer.x = beat.x;
  peer.y = beat.y;
  peer.visible = beat.v === 1;
  peer.selection = Array.isArray(beat.s) ? beat.s.filter((item): item is string => typeof item === "string") : [];
  peer.seen = performance.now();
  if (!gate.paused) {
    const open = openIds();
    const mine = open ? new Set(open) : null;
    const set = Array.isArray(beat.set) ? beat.set.filter((node) => isNode(node) && !mine?.has(node.id)).map(normalizeNode) : [];
    const del = Array.isArray(beat.del) ? beat.del.filter((item): item is string => typeof item === "string" && !mine?.has(item)) : [];
    applyChange(set, del);
  }
  moveListeners.forEach((fn) => fn());
}

export function dropPeer(id: string) {
  if (peers.delete(id)) bumpRoster();
}

export function startPresence() {
  onCommit((ids) => {
    if (gate.applying) return;
    for (const id of ids) live.delete(id);
  });
  window.setInterval(send, SEND_INTERVAL);
}
