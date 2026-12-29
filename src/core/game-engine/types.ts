export type MoveRejectionReason =
  | "OFFENSIVE_WORD"
  | "INVALID_FORMAT"
  | "TOO_SHORT"
  | "WRONG_START_LETTER"
  | "ALREADY_USED"
  | "NOT_IN_DICTIONARY";

export type MoveResultCode = "VALID_WORD" | MoveRejectionReason;

export type ScoreReason =
  | "valid_word"
  | "invalid_format"
  | "too_short"
  | "wrong_start_letter"
  | "already_used"
  | "not_in_dictionary"
  | "offensive_word"
  | "timeout";

export interface WordDictionary {
  has(word: string): boolean;
  readonly version: string;
  readonly size: number;
}

export interface ValidationInput {
  rawWord: string;
  requiredLetter: string;
  usedWords: ReadonlySet<string>;
  minWordLength?: number;
  dictionary: WordDictionary;
  extraOffensiveWords?: ReadonlySet<string>;
}

export interface ValidationOutcome {
  isValid: boolean;
  isOffensive: boolean;
  code: MoveResultCode;
  scoreReason: ScoreReason;
  scoreDelta: number;
  normalizedWord: string;
  /** Safe text to show publicly in match history ("Removed word" for offensive entries). */
  displayWord: string;
  /** Friendly user-facing feedback title. */
  title: string;
  /** Clear actionable explanation. */
  detail: string;
  nextRequiredLetter: string;
  incrementsWordCount: boolean;
}

export interface MatchPlayerScoreInput {
  userId: string;
  displayName: string;
  turnOrder: number;
  score: number;
  validWords: number;
  invalidPenalties: number;
  offensivePenalties: number;
  timeouts: number;
}

export interface RankedPlayer extends MatchPlayerScoreInput {
  finalRank: number;
  result: "win" | "loss" | "draw";
}

export interface RankingSummary {
  players: RankedPlayer[];
  winnerUserId: string | null;
  isDraw: boolean;
}
