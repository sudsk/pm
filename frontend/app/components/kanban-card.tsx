"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CardData } from "@/lib/types";

interface Props {
  card: CardData;
  onEdit: (cardId: string, updates: Partial<CardData>) => void;
  onDelete: (cardId: string) => void;
}

export function KanbanCard({ card, onEdit, onDelete }: Props) {
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  function handleSave() {
    onEdit(card.id, { title: title.trim() || card.title, description });
    setIsEditing(false);
  }

  function handleCancel() {
    setTitle(card.title);
    setDescription(card.description);
    setIsEditing(false);
  }

  if (isEditing) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="rounded-md border border-[#209dd7] bg-white p-3 shadow-sm"
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="mb-2 w-full rounded border border-gray-300 px-2 py-1 text-sm"
          autoFocus
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description"
          rows={2}
          className="mb-2 w-full rounded border border-gray-300 px-2 py-1 text-sm"
        />
        <div className="flex gap-2">
          <button
            onClick={handleSave}
            className="rounded bg-[#753991] px-2 py-1 text-xs font-medium text-white"
          >
            Save
          </button>
          <button
            onClick={handleCancel}
            className="rounded border border-gray-300 px-2 py-1 text-xs"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => setIsEditing(true)}
      data-testid="kanban-card"
      className="group cursor-grab rounded-md border border-gray-200 bg-white p-3 shadow-sm hover:border-[#209dd7]"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-[#032147]">{card.title}</p>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete(card.id);
          }}
          aria-label="Delete card"
          className="text-xs text-[#888888] opacity-0 group-hover:opacity-100"
        >
          &times;
        </button>
      </div>
      {card.description && (
        <p className="mt-1 text-xs text-[#888888]">{card.description}</p>
      )}
    </div>
  );
}
