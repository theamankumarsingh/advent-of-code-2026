import solutionsJson from '../data/solutions.json';
import questionsJson from '../data/questions.json';
import runnerJson from '../data/runner.json';
import type { DayLike } from './site';

export const solutions = solutionsJson as unknown as {
  schemaVersion: number;
  repo: {
    name: string;
    url: string;
    totalDays: number;
    daysComplete: number;
    starsEarned: number;
    starsPossible: number;
    scriptsCount: number;
    pythonVersion: string;
  };
  days: DayLike[];
};

export interface QuestionBlock {
  type: 'p' | 'pre';
  text: string;
}

export interface DayQuestion {
  day: number;
  title: string;
  parts: { part: number; blocks: QuestionBlock[] }[];
}

export const questions = questionsJson as unknown as {
  schemaVersion: number;
  days: DayQuestion[];
};

export const runner = runnerJson as unknown as {
  schemaVersion: number;
  days: Record<
    string,
    {
      input: string;
      scripts: Record<string, { ast: unknown; slow: boolean }>;
    }
  >;
};

export function getQuestion(day: number): DayQuestion {
  const found = questions.days.find((entry) => entry.day === day);
  if (!found) throw new Error(`No official problem text for day ${day}`);
  return found;
}

export function getDay(day: number): DayLike {
  const found = solutions.days.find((entry) => entry.day === day);
  if (!found) throw new Error(`No manifest entry for day ${day}`);
  return found;
}

export function getScript(day: DayLike, part: number) {
  return day.scripts.find((script) => script.part === part);
}

