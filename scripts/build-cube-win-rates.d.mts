export interface Tally {
  games: number;
  from: string;
  to: string;
  cards: Map<string, { seen: number; won: number }>;
}
export function csvFields(line: string): string[];
export function tallyGames(lines: AsyncIterable<string> | Iterable<string>, tally: Tally): Promise<Tally>;
export function newTally(): Tally;
export function summarize(tally: Tally): { from: string; to: string; games: number; average: number; cards: Record<string, [number, number]> };
