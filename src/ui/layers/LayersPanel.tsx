import { lazy, Suspense, useState } from "react";
import { session } from "../../workspace/session";
import { Segmented } from "../controls/Segmented";
import { MenuPanel } from "../menu/MenuPanel";
import { LayerTree } from "./LayerTree";
import { PagesList } from "./PagesList";
import { ProjectHeader } from "./ProjectHeader";

type Tab = "layers" | "menu" | "history";

const HistoryPanel = import.meta.env.VITE_SERVER ? lazy(() => import("../history/HistoryPanel")) : null;

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "layers", label: "Layers" },
  { value: "menu", label: "Menu" },
];

const OWNER_TABS: Array<{ value: Tab; label: string }> = [...TABS, { value: "history", label: "History" }];

export function LayersPanel() {
  const [tab, setTab] = useState<Tab>("layers");

  return (
    <aside className="flex w-[248px] shrink-0 flex-col overflow-hidden rounded-2xl bg-panel">
      <ProjectHeader />
      <Segmented value={tab} options={HistoryPanel && session.role === "owner" ? OWNER_TABS : TABS} onChange={setTab} className="mx-3 mt-2 shrink-0" />
      {tab === "history" && HistoryPanel ? (
        <Suspense>
          <HistoryPanel />
        </Suspense>
      ) : tab === "menu" ? (
        <MenuPanel />
      ) : (
        <>
          <PagesList />
          <LayerTree />
        </>
      )}
    </aside>
  );
}
