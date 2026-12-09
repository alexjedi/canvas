import { Trash2 } from "lucide-react";
import type { ShareLink } from "../../../shared/api";
import { projectPath } from "../../route";
import { CopyButton } from "../controls/CopyButton";
import { IconButton } from "../controls/IconButton";
import { InlineName } from "../layers/InlineName";

interface LinkRowProps {
  link: ShareLink;
  project: string;
  onRename: (label: string) => void;
  onRevoke: () => void;
}

export function LinkRow({ link, project, onRename, onRevoke }: LinkRowProps) {
  return (
    <div className="flex h-8 items-center gap-1 rounded-lg bg-field pr-0.5 pl-2.5">
      <InlineName name={link.label || (link.role === "edit" ? "Edit link" : "View link")} onRename={onRename} className="text-tx" framed />
      <span className="shrink-0 px-1 text-tx-3">{link.role === "edit" ? "Can edit" : "Can view"}</span>
      {link.token && (
        <CopyButton tip="Copy link" className="size-7" text={() => `${location.origin}${projectPath(project)}#k=${link.token}`} />
      )}
      <IconButton tip="Revoke link" className="size-7" onClick={onRevoke}>
        <Trash2 size={13} />
      </IconButton>
    </div>
  );
}
