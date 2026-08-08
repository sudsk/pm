// dnd-kit requires every droppable/draggable id in a DndContext to be unique.
// Column and card ids come from separate DB auto-increment sequences that can
// collide (e.g. column "1" and card "1"), so column droppables use a
// namespaced id here; card ids are used as-is since cards never collide with
// each other.
const COLUMN_DROPPABLE_PREFIX = "column-";

export function columnDroppableId(columnId: string): string {
  return `${COLUMN_DROPPABLE_PREFIX}${columnId}`;
}

export function parseColumnDroppableId(id: string): string | null {
  return id.startsWith(COLUMN_DROPPABLE_PREFIX)
    ? id.slice(COLUMN_DROPPABLE_PREFIX.length)
    : null;
}
