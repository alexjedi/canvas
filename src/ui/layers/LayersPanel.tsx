import { useState } from "react";
import { Segmented } from "../controls/Segmented";
import { MenuPanel } from "../menu/MenuPanel";
import { LayerTree } from "./LayerTree";
import { PagesList } from "./PagesList";

type Tab = "layers" | "menu";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "layers", label: "Layers" },
  { value: "menu", label: "Menu" },
];

export function LayersPanel() {
  const [tab, setTab] = useState<Tab>("layers");

  return (
    <aside className="flex w-[248px] shrink-0 flex-col overflow-hidden rounded-2xl bg-panel">
      <Segmented value={tab} options={TABS} onChange={setTab} className="mx-3 mt-3 shrink-0" />
      {tab === "menu" ? (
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
