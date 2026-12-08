import { useState } from "react";
import { saveVersion } from "../../sync/history";
import { Button } from "../controls/Button";

export function SaveVersion() {
  const [name, setName] = useState("");

  function submit() {
    void saveVersion(name);
    setName("");
  }

  return (
    <div className="flex gap-1.5">
      <input
        value={name}
        aria-label="Version name"
        placeholder="Name this version"
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") submit();
        }}
        className="h-8 min-w-0 flex-1 rounded-lg bg-field px-2 transition-colors outline-none placeholder:text-tx-3 hover:bg-field-2 focus:bg-field-2"
      />
      <Button disabled={!name.trim()} onClick={submit}>
        Save
      </Button>
    </div>
  );
}
