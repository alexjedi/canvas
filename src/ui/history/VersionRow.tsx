import type { Version } from "../../../shared/api";
import { preview } from "../../sync/history";
import { cx, tabular } from "../controls/cx";

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

function timeLabel(time: number): string {
  const date = new Date(time);
  return new Date().toDateString() === date.toDateString() ? clock.format(date) : `${day.format(date)}, ${clock.format(date)}`;
}

export function VersionRow({ version, active }: { version: Version; active: boolean }) {
  return (
    <div
      onClick={() => void preview(version.seq)}
      className={cx(
        "flex h-8 shrink-0 cursor-default items-center justify-between gap-2 rounded-md px-2 transition-colors",
        active ? "bg-field-2 text-tx" : "text-tx-2 hover:bg-field",
      )}
    >
      <span className="truncate">{version.mark || timeLabel(version.at)}</span>
      {version.mark && <span className={cx(tabular, "shrink-0 text-tx-3")}>{timeLabel(version.at)}</span>}
    </div>
  );
}
