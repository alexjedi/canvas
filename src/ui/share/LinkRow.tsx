import { Check, Copy, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ShareLink } from "../../../shared/api";
import { projectPath } from "../../route";
import { IconButton } from "../controls/IconButton";
import { InlineName } from "../layers/InlineName";

const COPIED_FOR = 1600;

interface LinkRowProps {
  link: ShareLink;
  project: string;
  onRename: (label: string) => void;
  onRevoke: () => void;
}

export function LinkRow({ link, project, onRename, onRevoke }: LinkRowProps) {
  const [copied, setCopied] = useState(false);

  function copy() {
    void navigator.clipboard.writeText(`${location.origin}${projectPath(project)}#k=${link.token}`).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPIED_FOR);
    });
  }

  return (
    <div className="flex h-8 items-center gap-1 rounded-lg bg-field pr-0.5 pl-2.5">
      <InlineName name={link.label || (link.role === "edit" ? "Edit link" : "View link")} onRename={onRename} className="text-tx" />
      <span className="shrink-0 px-1 text-tx-3">{link.role === "edit" ? "Can edit" : "Can view"}</span>
      {link.token && (
        <IconButton tip={copied ? "Copied" : "Copy link"} className="size-7" onClick={copy}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
        </IconButton>
      )}
      <IconButton tip="Revoke link" className="size-7" onClick={onRevoke}>
        <Trash2 size={13} />
      </IconButton>
    </div>
  );
}
