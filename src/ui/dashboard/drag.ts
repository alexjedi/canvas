import { useState, type DragEvent } from "react";

export interface Dragged {
  kind: "project" | "folder";
  id: string;
}

let dragged: Dragged | null = null;

export function startDrag(event: DragEvent, item: Dragged) {
  dragged = item;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", item.id);
}

export function endDrag() {
  dragged = null;
}

export function useDropTarget(accepts: (item: Dragged) => boolean, onDrop: (item: Dragged) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    handlers: {
      onDragOver(event: DragEvent) {
        if (!dragged || !accepts(dragged)) return;
        event.preventDefault();
        event.stopPropagation();
        if (!over) setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop(event: DragEvent) {
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        if (dragged && accepts(dragged)) onDrop(dragged);
        dragged = null;
      },
    },
  };
}
