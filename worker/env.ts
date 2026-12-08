import type { ProjectRoom } from "./room";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  BUCKET: R2Bucket;
  ROOMS: DurableObjectNamespace<ProjectRoom>;
  OWNER_PASSWORD_HASH: string;
  SESSION_SECRET: string;
}
