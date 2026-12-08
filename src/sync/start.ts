import type { Delta, LiveMessage, StoredNode } from "../../shared/api";
import { heldAsset, setAssetSource } from "../doc/assets";
import { normalizeNode } from "../doc/create";
import { readAsset, readMeta, resetStored, SEQ, UNSENT, writeMeta } from "../doc/persist";
import { access, loadNodes, nodes, onCommit } from "../doc/store";
import type { SceneNode } from "../doc/types";
import { sanitize } from "../editor/state";
import { invalidate } from "../frame";
import { api, request } from "../workspace/api";
import { session } from "../workspace/session";
import { applyChange, gate } from "./apply";
import { connect, liveOpen, sendLive } from "./live";
import { dropPeer, receivePeer, startPresence } from "./presence";

type Ack = Extract<LiveMessage, { t: "ack" }>;

const FLUSH_DELAY = 400;
const RETRY_DELAY = 5000;
const BODY_BUDGET = 2_000_000;
const LIVE_BUDGET = 400_000;
const ACK_TIMEOUT = 10_000;

const dirty = new Set<string>();
const inflight = new Set<string>();

let path = "";
let seq = 0;
let joined = false;
let stale = false;
let busy: Promise<void> | null = null;
let timer = 0;
let awaited: { resolve: (ack: Ack) => void; reject: (reason: Error) => void } | null = null;

const canPush = () => session.role !== "view";

export const syncPath = () => path;

function schedule(delay: number) {
  if (!timer) timer = window.setTimeout(sync, delay);
}

function merge(set: StoredNode[], del: string[]) {
  applyChange(
    (set as SceneNode[]).filter((node) => !dirty.has(node.id) && !inflight.has(node.id)).map(normalizeNode),
    del.filter((id) => !dirty.has(id) && !inflight.has(id)),
  );
}

async function join() {
  const known = await readMeta<number>(SEQ);
  const delta = await api<Delta>(`${path}/changes?since=${known ?? 0}`);
  if (known !== undefined) {
    merge(delta.set, delta.del);
  } else if (delta.seq === 0) {
    for (const id of nodes.keys()) dirty.add(id);
  } else {
    dirty.clear();
    loadNodes((delta.set as SceneNode[]).map(normalizeNode));
    resetStored();
    sanitize();
    invalidate();
  }
  seq = delta.seq;
  joined = true;
}

async function pull() {
  stale = false;
  const delta = await api<Delta>(`${path}/changes?since=${seq}`);
  merge(delta.set, delta.del);
  seq = delta.seq;
}

async function upload(ids: string[]) {
  for (const id of ids) {
    const asset = heldAsset(id) ?? (await readAsset(id));
    if (asset) await request(`${path}/assets/${id}`, { method: "PUT", body: asset.blob, headers: { "content-type": asset.blob.type } });
  }
}

function acknowledged(body: string): Promise<Ack> {
  return new Promise((resolve, reject) => {
    awaited = { resolve, reject };
    sendLive(`{"t":"push",${body}}`);
    window.setTimeout(() => reject(new Error("No acknowledgement")), ACK_TIMEOUT);
  });
}

async function push() {
  const sending: string[] = [];
  const set: string[] = [];
  const del: string[] = [];
  let size = 0;
  for (const id of dirty) {
    if (size > BODY_BUDGET) break;
    const node = nodes.get(id);
    if (node) {
      const text = JSON.stringify(node);
      set.push(text);
      size += text.length;
    } else {
      del.push(id);
    }
    sending.push(id);
  }
  for (const id of sending) {
    dirty.delete(id);
    inflight.add(id);
  }
  const body = `"set":[${set.join(",")}],"del":${JSON.stringify(del)}`;
  try {
    let missing: string[];
    if (liveOpen() && size < LIVE_BUDGET) {
      const ack = await acknowledged(body);
      if (ack.seq === seq + 1) seq = ack.seq;
      else if (ack.seq > seq) stale = true;
      missing = ack.missing;
    } else {
      const delta = await api<Delta>(`${path}/changes`, { method: "POST", body: `{"since":${seq},${body}}` });
      merge(delta.set, delta.del);
      seq = delta.seq;
      missing = delta.missing;
    }
    for (const id of sending) inflight.delete(id);
    await upload(missing);
  } catch (error) {
    for (const id of sending) {
      inflight.delete(id);
      dirty.add(id);
    }
    throw error;
  } finally {
    awaited = null;
  }
}

function remember() {
  if (!gate.paused) writeMeta(UNSENT, [...dirty, ...inflight]);
}

async function run() {
  try {
    if (!joined) await join();
    if (gate.paused) return;
    if (stale) await pull();
    while (dirty.size > 0 && canPush()) await push();
    if (!canPush()) dirty.clear();
    writeMeta(SEQ, seq);
    remember();
  } catch {
    remember();
    schedule(RETRY_DELAY);
  }
}

function sync(): Promise<void> {
  window.clearTimeout(timer);
  timer = 0;
  busy ??= run().finally(() => {
    busy = null;
    if ((stale || dirty.size > 0) && !gate.paused) schedule(FLUSH_DELAY);
  });
  return busy;
}

function receive(message: LiveMessage) {
  if (message.t === "ack") {
    awaited?.resolve(message);
  } else if (message.t === "peer") {
    receivePeer(message.id, message.d);
  } else if (message.t === "gone") {
    dropPeer(message.id);
  } else if (message.t === "delta" && message.seq > seq) {
    if (joined && !gate.paused && message.seq === seq + 1) {
      merge(message.set, message.del);
      seq = message.seq;
    } else {
      stale = true;
      if (joined && !gate.paused) schedule(0);
    }
  }
}

export const flush = () => sync();

export async function pause(): Promise<boolean> {
  await sync();
  if (!joined || dirty.size > 0 || inflight.size > 0) return false;
  gate.paused = true;
  access.locked = true;
  return true;
}

export function resume(from: number) {
  seq = from;
  stale = true;
  gate.paused = false;
  access.locked = session.role === "view";
  void sync();
}

export async function startSync(project: string) {
  path = `/projects/${project}`;
  for (const id of (await readMeta<string[]>(UNSENT)) ?? []) dirty.add(id);
  onCommit((ids) => {
    if (gate.applying || gate.paused) return;
    for (const id of ids) dirty.add(id);
    schedule(FLUSH_DELAY);
  });
  setAssetSource((id) =>
    request(`${path}/assets/${id}`).then(
      (response) => response.blob(),
      () => undefined,
    ),
  );
  window.addEventListener("pagehide", remember);
  window.addEventListener("online", () => schedule(0));
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && remember());
  startPresence();
  connect(path, receive, (open) => {
    if (open) {
      stale = true;
      schedule(0);
    } else {
      awaited?.reject(new Error("Disconnected"));
    }
  });
  void sync();
}
