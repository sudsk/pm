"use client";

import { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { columnDroppableId } from "@/lib/dnd";
import { CardData, ColumnData } from "@/lib/types";
import { KanbanCard } from "./kanban-card";

interface ColumnTitleProps {
  columnId: string;
  title: string;
  onRename: (columnId: string, title: string) => void;
}

function ColumnTitle({ columnId, title: initialTitle, onRename }: ColumnTitleProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [title, setTitle] = useState(initialTitle);

  function commitRename() {
    onRename(columnId, title.trim() || initialTitle);
    setIsRenaming(false);
  }

  if (isRenaming) {
    return (
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commitRename}
        onKeyDown={(e) => e.key === "Enter" && commitRename()}
        className="mb-3 w-full rounded border border-[#209dd7] px-2 py-1 text-sm font-semibold"
        autoFocus
      />
    );
  }

  return (
    <h2
      onClick={() => setIsRenaming(true)}
      className="mb-3 cursor-text text-sm font-semibold text-[#032147]"
    >
      {initialTitle}
    </h2>
  );
}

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
  const { setNodeRef, isOver } = useDroppable({ id: columnDroppableId(column.id) });

  return (
    <div
      ref={setNodeRef}
      data-testid="kanban-column"
      className={`flex w-72 shrink-0 flex-col rounded-lg bg-[#f5f6f8] p-3 ${
        isOver ? "ring-2 ring-[#ecad0a]" : ""
      }`}
    >
      {/* Remount (dropping any in-progress rename) if the title changes
          underneath us, e.g. an AI chat rename_column action - see
          frontend/AGENTS.md. Scoped to just this title UI so it doesn't
          also reset in-progress card edits below. */}
      <ColumnTitle key={column.title} columnId={column.id} title={column.title} onRename={onRename} />

      <SortableContext items={column.cardIds} strategy={verticalListSortingStrategy}>
        <div className="flex flex-1 flex-col gap-2">
          {cards.map((card) => (
            <KanbanCard
              // Remount (resetting any in-progress edit) if this card's
              // content changes underneath us, e.g. the AI chat sidebar
              // editing it concurrently - see frontend/AGENTS.md.
              key={`${card.id}:${card.title}:${card.description}`}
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
