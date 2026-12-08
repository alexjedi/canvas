import { local } from "./local";
import { remote } from "./remote";
import type { Workspace } from "./types";

export const workspace: Workspace = import.meta.env.VITE_SERVER ? remote : local;
