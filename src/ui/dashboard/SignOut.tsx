import { LogOut } from "lucide-react";
import { send } from "../../workspace/api";
import { MenuRow } from "../menu/MenuRow";

export function SignOut() {
  return <MenuRow icon={<LogOut size={14} />} label="Sign out" onClick={() => void send("POST", "/logout").then(() => location.reload())} />;
}
