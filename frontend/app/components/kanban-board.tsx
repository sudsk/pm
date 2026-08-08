"use client";

import { useEffect, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { parseColumnDroppableId } from "@/lib/dnd";
import { BoardData, CardData } from "@/lib/types";
import { ChatSidebar } from "./chat-sidebar";
import { Column } from "./column";

type LoadStatus = "loading" | "ready" | "error";

async function fetchBoard(): Promise<BoardData> {
  const response = await fetch("/api/board");
  if (!response.ok) throw new Error("Failed to load board");
  return response.json();
}

export function KanbanBoard() {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );

  useEffect(() => {
    fetchBoard()
      .then((data) => {
        setBoard(data);
        setLoadStatus("ready");
      })
      .catch(() => setLoadStatus("error"));
  }, []);

  async function mutate(request: () => Promise<Response>) {
    setMutationError(null);
    try {
      const response = await request();
      if (!response.ok) throw new Error("Request failed");
      setBoard(await response.json());
    } catch {
      setMutationError("Something went wrong. Please try again.");
    }
  }

  function findColumnId(cardId: string) {
    return board?.columns.find((c) => c.cardIds.includes(cardId))?.id;
  }

  function handleRename(columnId: string, title: string) {
    mutate(() =>
      fetch(`/api/columns/${columnId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      })
    );
  }

  function handleAddCard(columnId: string) {
    mutate(() =>
      fetch("/api/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ column_id: Number(columnId) }),
      })
    );
  }

  function handleEditCard(cardId: string, updates: Partial<CardData>) {
    mutate(() =>
      fetch(`/api/cards/${cardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      })
    );
  }

  function handleDeleteCard(cardId: string) {
    mutate(() => fetch(`/api/cards/${cardId}`, { method: "DELETE" }));
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveCardId(event.active.id as string);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveCardId(null);
    const { active, over } = event;
    if (!over || !board) return;

    const cardId = active.id as string;
    const overId = over.id as string;
    if (cardId === overId) return;

    const droppedColumnId = parseColumnDroppableId(overId);
    const isOverColumn = droppedColumnId !== null;
    const toColumnId = isOverColumn ? droppedColumnId : findColumnId(overId);
    if (!toColumnId) return;

    const toColumn = board.columns.find((c) => c.id === toColumnId)!;
    const overIndex = isOverColumn
      ? toColumn.cardIds.length
      : toColumn.cardIds.indexOf(overId);
    const position = overIndex === -1 ? toColumn.cardIds.length : overIndex;

    mutate(() =>
      fetch(`/api/cards/${cardId}/move`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ column_id: Number(toColumnId), position }),
      })
    );
  }

  if (loadStatus === "loading") {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-[#888888]">
        Loading board&hellip;
      </div>
    );
  }

  if (loadStatus === "error" || !board) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-red-600">
        Couldn&apos;t load the board. Try reloading the page.
      </div>
    );
  }

  const activeCard = activeCardId ? board.cards[activeCardId] : null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {mutationError && (
        <div className="bg-red-50 px-6 py-2 text-sm text-red-600">
          {mutationError}
        </div>
      )}
      <div className="flex flex-1 overflow-hidden">
        <DndContext
          id="kanban-board"
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex flex-1 gap-4 overflow-x-auto p-6">
            {board.columns.map((column) => (
              <Column
                key={column.id}
                column={column}
                cards={column.cardIds.map((id) => board.cards[id])}
                onRename={handleRename}
                onAddCard={handleAddCard}
                onEditCard={handleEditCard}
                onDeleteCard={handleDeleteCard}
              />
            ))}
          </div>
          <DragOverlay>
            {activeCard ? (
              <div className="rounded-md border border-[#209dd7] bg-white p-3 shadow-lg">
                <p className="text-sm font-medium text-[#032147]">{activeCard.title}</p>
                {activeCard.description && (
                  <p className="mt-1 text-xs text-[#888888]">{activeCard.description}</p>
                )}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
        <ChatSidebar onBoardUpdate={setBoard} />
      </div>
    </div>
  );
}
