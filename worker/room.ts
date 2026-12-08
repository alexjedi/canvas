import { DurableObject } from "cloudflare:workers";
import { ASSET_ID } from "../shared/api";
import type { Env } from "./env";

export interface RoomNode {
  id: string;
  json: string | null;
  asset: string;
}

export interface RoomDelta {
  seq: number;
  set: string[];
  del: string[];
  missing: string[];
}

export interface RoomVersion {
  seq: number;
  at: number;
  mark: string;
}

interface Span extends RoomVersion {
  from: number;
  rows: number;
  closed: boolean;
}

interface Peer {
  id: string;
  role: string;
  project: string;
}

const IDLE_GAP = 30_000;
const MAX_SPAN = 300_000;
const COMPACT_AFTER = 3_600_000;
const TOUCH_INTERVAL = 60_000;
const PRESENCE_LIMIT = 40_000;
const VERSION_LIMIT = 500;
const UPSERT = "INSERT INTO nodes (id, json, seq) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET json = excluded.json, seq = excluded.seq";
const STATE_AT = "SELECT id, json FROM history AS h WHERE seq = (SELECT MAX(seq) FROM history WHERE id = h.id AND seq <= ?) AND json IS NOT NULL";

export function toRoomNodes(list: unknown): RoomNode[] | null {
  if (!Array.isArray(list)) return null;
  const set: RoomNode[] = [];
  for (const node of list as Record<string, unknown>[]) {
    if (!node || typeof node.id !== "string" || typeof node.kind !== "string") return null;
    set.push({ id: node.id, json: JSON.stringify(node), asset: typeof node.asset === "string" && ASSET_ID.test(node.asset) ? node.asset : "" });
  }
  return set;
}

export const toIds = (list: unknown): string[] => (Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : []);

export class ProjectRoom extends DurableObject<Env> {
  private sql: SqlStorage;
  private seq: number;
  private touched = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS nodes (id TEXT PRIMARY KEY, json TEXT, seq INTEGER NOT NULL)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS nodes_seq ON nodes (seq)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS history (id TEXT NOT NULL, seq INTEGER NOT NULL, json TEXT, PRIMARY KEY (id, seq))");
    this.sql.exec("CREATE INDEX IF NOT EXISTS history_seq ON history (seq)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS pushes (seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, mark TEXT, closed INTEGER NOT NULL DEFAULT 0)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY)");
    const latest = this.sql.exec("SELECT MAX((SELECT COALESCE(MAX(seq), 0) FROM nodes), (SELECT COALESCE(MAX(seq), 0) FROM pushes)) AS seq").one();
    this.seq = Number(latest.seq);
  }

  private broadcast(message: string, except?: WebSocket) {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      try {
        socket.send(message);
      } catch {
        socket.close(1011, "send failed");
      }
    }
  }

  private async arm() {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + COMPACT_AFTER);
  }

  private commit(project: string, changes: RoomNode[], mark: string | null, except?: WebSocket): number {
    const seq = ++this.seq;
    const now = Date.now();
    const set: string[] = [];
    const del: string[] = [];
    for (const node of changes) {
      this.sql.exec(UPSERT, node.id, node.json, seq);
      this.sql.exec("INSERT OR REPLACE INTO history (id, seq, json) VALUES (?, ?, ?)", node.id, seq, node.json);
      if (node.json === null) del.push(node.id);
      else set.push(node.json);
    }
    this.sql.exec("INSERT INTO pushes (seq, at, mark) VALUES (?, ?, ?)", seq, now, mark);
    this.broadcast(`{"t":"delta","seq":${seq},"set":[${set.join(",")}],"del":${JSON.stringify(del)}}`, except);
    this.ctx.waitUntil(this.arm());
    if (project && now - this.touched > TOUCH_INTERVAL) {
      this.touched = now;
      this.ctx.waitUntil(this.env.DB.prepare("UPDATE projects SET updated = ? WHERE id = ?").bind(now, project).run());
    }
    return seq;
  }

  pull(since: number, except = 0): RoomDelta {
    const set: string[] = [];
    const del: string[] = [];
    for (const row of this.sql.exec("SELECT id, json FROM nodes WHERE seq > ? AND seq <> ?", since, except)) {
      if (row.json === null) {
        if (since > 0) del.push(String(row.id));
      } else {
        set.push(String(row.json));
      }
    }
    return { seq: this.seq, set, del, missing: [] };
  }

  push(project: string, set: RoomNode[], del: string[], since: number, except?: WebSocket): RoomDelta {
    if (set.length === 0 && del.length === 0) return this.pull(since);
    const missing: string[] = [];
    for (const node of set) if (node.asset && !this.hasAsset(node.asset) && !missing.includes(node.asset)) missing.push(node.asset);
    const seq = this.commit(project, [...set, ...del.map((id) => ({ id, json: null, asset: "" }))], null, except);
    return { ...this.pull(since, seq), missing };
  }

  hasAsset(id: string): boolean {
    return this.sql.exec("SELECT 1 FROM assets WHERE id = ?", id).toArray().length > 0;
  }

  addAsset(id: string) {
    this.sql.exec("INSERT OR IGNORE INTO assets (id) VALUES (?)", id);
  }

  private spans(): Span[] {
    const list: Span[] = [];
    let current: Span | null = null;
    let start = 0;
    let before = 0;
    let rows = 0;
    for (const row of this.sql.exec("SELECT seq, at, mark, closed FROM pushes ORDER BY seq")) {
      const seq = Number(row.seq);
      const at = Number(row.at);
      if (current && (at - current.at > IDLE_GAP || at - start > MAX_SPAN)) {
        list.push(current);
        before = current.seq;
        current = null;
      }
      if (!current) {
        start = at;
        rows = 0;
      }
      current = { from: before, seq, at, mark: row.mark === null ? "" : String(row.mark), rows: ++rows, closed: row.closed === 1 };
      if (current.mark || current.closed) {
        list.push(current);
        before = seq;
        current = null;
      }
    }
    if (current) list.push(current);
    return list;
  }

  versions(): RoomVersion[] {
    return this.spans()
      .slice(-VERSION_LIMIT)
      .reverse()
      .map(({ seq, at, mark }) => ({ seq, at, mark }));
  }

  stateAt(seq: number): string[] {
    const set: string[] = [];
    for (const row of this.sql.exec(STATE_AT, seq)) set.push(String(row.json));
    return set;
  }

  mark(project: string, name: string): number {
    return this.commit(project, [], name);
  }

  restore(project: string, seq: number): number {
    const wanted = new Map<string, string>();
    for (const row of this.sql.exec(STATE_AT, seq)) wanted.set(String(row.id), String(row.json));
    if (wanted.size === 0) return this.seq;
    const changes: RoomNode[] = [];
    for (const row of this.sql.exec("SELECT id, json FROM nodes WHERE json IS NOT NULL")) {
      const id = String(row.id);
      const json = wanted.get(id);
      if (json === undefined) changes.push({ id, json: null, asset: "" });
      else if (json !== row.json) changes.push({ id, json, asset: "" });
      wanted.delete(id);
    }
    for (const [id, json] of wanted) changes.push({ id, json, asset: "" });
    return changes.length > 0 ? this.commit(project, changes, null) : this.seq;
  }

  async alarm() {
    const limit = Date.now() - COMPACT_AFTER;
    let pending = false;
    for (const span of this.spans()) {
      if (span.at > limit) {
        pending = true;
        continue;
      }
      if (span.rows === 1 && (span.closed || span.mark)) continue;
      this.sql.exec(
        "DELETE FROM history WHERE seq > ? AND seq < ? AND EXISTS (SELECT 1 FROM history AS later WHERE later.id = history.id AND later.seq > history.seq AND later.seq <= ?)",
        span.from,
        span.seq,
        span.seq,
      );
      this.sql.exec("DELETE FROM pushes WHERE seq > ? AND seq < ?", span.from, span.seq);
      this.sql.exec("UPDATE pushes SET closed = 1 WHERE seq = ?", span.seq);
    }
    if (pending) await this.ctx.storage.setAlarm(Date.now() + COMPACT_AFTER);
  }

  dropGuests() {
    for (const socket of this.ctx.getWebSockets()) {
      if ((socket.deserializeAttachment() as Peer | null)?.role !== "owner") socket.close(1008, "link revoked");
    }
  }

  async destroy() {
    for (const socket of this.ctx.getWebSockets()) socket.close(1000, "project deleted");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.seq = 0;
  }

  async fetch(request: Request): Promise<Response> {
    const pair = new WebSocketPair();
    const peer: Peer = { id: crypto.randomUUID().slice(0, 8), role: request.headers.get("x-role") ?? "view", project: request.headers.get("x-project") ?? "" };
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment(peer);
    const headers = request.headers.has("sec-websocket-protocol") ? { "sec-websocket-protocol": "canvas" } : undefined;
    return new Response(null, { status: 101, webSocket: pair[0], headers });
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== "string") return;
    const peer = socket.deserializeAttachment() as Peer;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }
    if (data.t === "here" && message.length <= PRESENCE_LIMIT) {
      this.broadcast(`{"t":"peer","id":"${peer.id}","d":${message}}`, socket);
    } else if (data.t === "push" && peer.role !== "view") {
      const set = toRoomNodes(data.set);
      if (!set) return;
      const delta = this.push(peer.project, set, toIds(data.del), this.seq, socket);
      socket.send(`{"t":"ack","seq":${delta.seq},"missing":${JSON.stringify(delta.missing)}}`);
    }
  }

  webSocketClose(socket: WebSocket) {
    const peer = socket.deserializeAttachment() as Peer | null;
    if (peer) this.broadcast(`{"t":"gone","id":"${peer.id}"}`, socket);
  }

  webSocketError(socket: WebSocket) {
    this.webSocketClose(socket);
  }
}
