"use client";

import { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { columnDroppableId } from "@/lib/dnd";
import { CardData, ColumnData } from "@/lib/types";
import { KanbanCard } from "./kanban-card";

interface Props {
  column: ColumnData;
  cards: CardData[];
  onRename: (columnId: string, title: string) => void;
  onAddCard: (columnId: string) => void;
  onEditCard: (cardId: string, updates: Partial<CardData>) => void;
  onDeleteCard: (cardId: string) => void;
}

export function Column({
  column,
  cards,
  onRename,
  onAddCard,
  onEditCard,
  onDeleteCard,
}: Props) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [title, setTitle] = useState(column.title);
  const { setNodeRef, isOver } = useDroppable({ id: columnDroppableId(column.id) });

  function commitRename() {
    onRename(column.id, title.trim() || column.title);
    setIsRenaming(false);
  }

  return (
    <div
      ref={setNodeRef}
      data-testid="kanban-column"
      className={`flex w-72 shrink-0 flex-col rounded-lg bg-[#f5f6f8] p-3 ${
        isOver ? "ring-2 ring-[#ecad0a]" : ""
      }`}
    >
      {isRenaming ? (
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => e.key === "Enter" && commitRename()}
          className="mb-3 w-full rounded border border-[#209dd7] px-2 py-1 text-sm font-semibold"
          autoFocus
        />
      ) : (
        <h2
          onClick={() => setIsRenaming(true)}
          className="mb-3 cursor-text text-sm font-semibold text-[#032147]"
        >
          {column.title}
        </h2>
      )}

      <SortableContext items={column.cardIds} strategy={verticalListSortingStrategy}>
        <div className="flex flex-1 flex-col gap-2">
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              onEdit={onEditCard}
              onDelete={onDeleteCard}
            />
          ))}
        </div>
      </SortableContext>

      <button
        onClick={() => onAddCard(column.id)}
        className="mt-3 rounded border border-dashed border-[#888888] px-2 py-1 text-xs text-[#888888] hover:border-[#209dd7] hover:text-[#209dd7]"
      >
        + Add card
      </button>
    </div>
  );
}
