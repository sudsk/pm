export interface CardData {
  id: string;
  title: string;
  description: string;
}

export interface ColumnData {
  id: string;
  title: string;
  cardIds: string[];
}

export interface BoardData {
  columns: ColumnData[];
  cards: Record<string, CardData>;
}
