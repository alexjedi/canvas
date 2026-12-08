import { Tooltip } from "@base-ui/react/tooltip";
import { useState } from "react";
import { TOP } from "../../workspace/types";
import { FolderTree } from "./FolderTree";
import { Login } from "./Login";
import { ProjectList } from "./ProjectList";
import { SignOut } from "./SignOut";
import { TRASH, useLibrary } from "./useLibrary";

export function Dashboard() {
  const { library, locked, run, reload } = useLibrary();
  const [chosen, setChosen] = useState(TOP);

  if (import.meta.env.VITE_SERVER && locked) {
    return (
      <div className="flex h-full">
        <Login onDone={reload} />
      </div>
    );
  }
  if (!library) return null;
  const current = chosen === TRASH || library.folders.some((folder) => folder.id === chosen) ? chosen : TOP;

  return (
    <Tooltip.Provider delay={400}>
      <div className="flex h-full gap-2 p-2">
        <FolderTree folders={library.folders} current={current} onOpen={setChosen} run={run} footer={import.meta.env.VITE_SERVER ? <SignOut /> : null} />
        <ProjectList library={library} current={current} run={run} />
      </div>
    </Tooltip.Provider>
  );
}
