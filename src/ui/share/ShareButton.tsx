import { Share2 } from "lucide-react";
import { useState } from "react";
import { IconButton } from "../controls/IconButton";
import { ShareDialog } from "./ShareDialog";

export default function ShareButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <IconButton tip="Share" onClick={() => setOpen(true)}>
        <Share2 size={15} />
      </IconButton>
      {open && <ShareDialog onClose={() => setOpen(false)} />}
    </>
  );
}
