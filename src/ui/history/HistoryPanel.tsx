import { RotateCcw, Undo2 } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { backToLatest, history, loadVersions, onHistory, restore } from "../../sync/history";
import { Button } from "../controls/Button";
import { Section } from "../controls/Section";
import { SaveVersion } from "./SaveVersion";
import { VersionRow } from "./VersionRow";

export default function HistoryPanel() {
  useSyncExternalStore(onHistory, () => history.revision);

  useEffect(() => {
    void loadVersions();
    return backToLatest;
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Section title="History">
        {history.viewing ? (
          <div className="flex gap-1.5">
            <Button className="flex-1" variant="solid" onClick={() => void restore()}>
              <RotateCcw size={13} />
              Restore
            </Button>
            <Button className="flex-1" onClick={backToLatest}>
              <Undo2 size={13} />
              Latest
            </Button>
          </div>
        ) : (
          <SaveVersion />
        )}
      </Section>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-2 pb-3 [scrollbar-width:thin]">
        {history.versions.map((version) => (
          <VersionRow key={version.seq} version={version} active={history.viewing === version.seq} />
        ))}
        {history.versions.length === 0 && <p className="px-2 py-1.5 text-tx-3">No versions yet.</p>}
      </div>
    </div>
  );
}
