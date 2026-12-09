import { Dialog } from "@base-ui/react/dialog";
import { Eye, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import type { ShareLink } from "../../../shared/api";
import { projectId } from "../../route";
import { api, send } from "../../workspace/api";
import { changedName } from "../../workspace/names";
import { Button } from "../controls/Button";
import { popupClass } from "../controls/cx";
import { LinkRow } from "./LinkRow";

const PATH = `/projects/${projectId}/links`;

export function ShareDialog({ onClose }: { onClose: () => void }) {
  const [links, setLinks] = useState<ShareLink[]>([]);

  useEffect(() => {
    void api<ShareLink[]>(PATH).then(setLinks);
  }, []);

  function create(role: ShareLink["role"]) {
    void send<ShareLink>("POST", PATH, { role }).then((link) => setLinks((list) => [link, ...list]));
  }

  function rename(link: ShareLink, next: string) {
    const label = changedName(next, link.label);
    if (!label) return;
    setLinks((list) => list.map((item) => (item.hash === link.hash ? { ...item, label } : item)));
    void send("PATCH", `${PATH}/${link.hash}`, { label });
  }

  function revoke(hash: string) {
    void send("DELETE", `${PATH}/${hash}`).then(() => setLinks((list) => list.filter((link) => link.hash !== hash)));
  }

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30 transition-opacity duration-150 ease-out data-ending-style:opacity-0 data-ending-style:duration-100 data-starting-style:opacity-0" />
        <Dialog.Popup className={popupClass("fixed top-1/2 left-1/2 z-50 flex w-80 -translate-x-1/2 -translate-y-1/2 flex-col gap-2 p-4")}>
          <Dialog.Title className="text-tx">Share by link</Dialog.Title>
          <Dialog.Description className="text-tx-2">Anyone with a link can open this project without an account. Double-click a link to name it. A link can be copied only right after it is created.</Dialog.Description>
          <div className="mt-1 flex gap-1.5">
            <Button className="flex-1" onClick={() => create("view")}>
              <Eye size={13} />
              New view link
            </Button>
            <Button className="flex-1" onClick={() => create("edit")}>
              <Pencil size={13} />
              New edit link
            </Button>
          </div>
          {links.map((link) => (
            <LinkRow key={link.hash} link={link} project={projectId} onRename={(label) => rename(link, label)} onRevoke={() => revoke(link.hash)} />
          ))}
          <div className="mt-1 flex justify-end">
            <Dialog.Close render={<Button variant="ghost" />}>Done</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
