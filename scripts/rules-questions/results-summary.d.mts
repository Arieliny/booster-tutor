export interface LevelSummary {
  tier: number;
  total: number;
  right: number;
  wrong: number;
  unseen: number;
  passed: boolean;
  placed: boolean;
}
export interface IdeaSummary {
  id: string;
  unit: string;
  name: string;
  right: number;
  wrong: number;
  retest: boolean;
  box: number;
  lastAnswered: number;
  questions: number;
  unseen: number;
  wrongNow: { id: string; tier: number }[];
}
export interface Summary {
  answered: number;
  right: number;
  wrong: number;
  questionsSeen: number;
  questionsTotal: number;
  lastAnswered: number;
  units: { id: string; name: string; reached: number; levels: LevelSummary[] }[];
  weak: IdeaSummary[];
  ideas: IdeaSummary[];
  unknown: string[];
}
export function summarize(bank: unknown, stored: Record<string, unknown> | null | undefined): Summary;
export function report(s: Summary): string;
