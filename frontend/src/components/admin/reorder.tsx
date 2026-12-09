import { useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/primitives/Button";

/** Moves one item and returns a new array; out-of-range moves return the list unchanged. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** Native drag and drop for a list: the handle starts the drag, any row accepts the drop. */
export function useDragReorder(onMove: (from: number, to: number) => void) {
  const from = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const handleProps = (index: number) => ({
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      from.current = index;
      setDragging(index);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(index));
      const row = (e.currentTarget as HTMLElement).closest("li");
      if (row) e.dataTransfer.setDragImage(row, 16, 16);
    },
    onDragEnd: () => {
      from.current = null;
      setDragging(null);
      setOver(null);
    },
  });

  const rowProps = (index: number) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (from.current === null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (over !== index) setOver(index);
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      if (from.current !== null) onMove(from.current, index);
      from.current = null;
      setDragging(null);
      setOver(null);
    },
    "data-dragging": dragging === index ? "true" : undefined,
    "data-over": over === index && dragging !== index ? "true" : undefined,
  });

  return { handleProps, rowProps };
}

/** The grip that starts a drag, plus the keyboard alternative: Move up and Move down. */
export function ReorderControls({
  index,
  count,
  label,
  handleProps,
  onMove,
}: {
  index: number;
  count: number;
  /** Names the item for assistive tech, for example "Strap one". */
  label: string;
  handleProps: ReturnType<ReturnType<typeof useDragReorder>["handleProps"]>;
  onMove: (to: number) => void;
}) {
  return (
    <div className="adm-reorder" role="group" aria-label={`Order of ${label}`}>
      <span className="adm-reorder__grip" aria-hidden="true" title="Drag to reorder" {...handleProps}>
        <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="3" r="1.4" />
          <circle cx="9" cy="3" r="1.4" />
          <circle cx="3" cy="9" r="1.4" />
          <circle cx="9" cy="9" r="1.4" />
          <circle cx="3" cy="15" r="1.4" />
          <circle cx="9" cy="15" r="1.4" />
        </svg>
      </span>
      <Button variant="quiet" size="sm" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(index - 1)}>
        Move up
      </Button>
      <Button variant="quiet" size="sm" aria-label={`Move ${label} down`} disabled={index === count - 1} onClick={() => onMove(index + 1)}>
        Move down
      </Button>
    </div>
  );
}
