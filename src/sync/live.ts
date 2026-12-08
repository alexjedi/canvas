import type { LiveMessage } from "../../shared/api";
import { token } from "../workspace/api";

const FIRST_RETRY = 1000;
const LAST_RETRY = 15_000;

let socket: WebSocket | null = null;
let retry = FIRST_RETRY;

export const liveOpen = () => socket?.readyState === WebSocket.OPEN;

export function sendLive(text: string) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(text);
}

export function connect(path: string, onMessage: (message: LiveMessage) => void, onState: (open: boolean) => void) {
  const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api${path}/live`;
  const open = () => {
    const next = new WebSocket(url, token ? ["canvas", token] : undefined);
    socket = next;
    next.onopen = () => {
      retry = FIRST_RETRY;
      onState(true);
    };
    next.onmessage = (event) => {
      let message: LiveMessage;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      onMessage(message);
    };
    next.onclose = () => {
      onState(false);
      window.setTimeout(open, retry);
      retry = Math.min(retry * 2, LAST_RETRY);
    };
  };
  open();
}
