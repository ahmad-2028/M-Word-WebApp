import type {
  MatchPlayerScoreInput,
  RankedPlayer,
  RankingSummary,
  ScoreReason,
} from "./types";

/**
 * Authoritative M-Word scoring constants.
 * Negative scores are explicitly allowed.
 */
export const SCORE_RULES = {
  VALID_WORD: 1,
  INVALID_WORD: -0.5,
  TIMEOUT: -0.5,
  OFFENSIVE_WORD: -2,
} as const;

/**
 * Rounds to 1 decimal place cleanly to avoid IEEE-754 drift (e.g. 0.1 + 0.2).
 */
export function roundScore(score: number): number {
  return Math.round(score * 10) / 10;
}

export function applyScoreDelta(currentScore: number, delta: number): number {
  return roundScore(currentScore + delta);
}

export function getScoreDeltaForReason(reason: ScoreReason): number {
  switch (reason) {
    case "valid_word":
      return SCORE_RULES.VALID_WORD;
    case "offensive_word":
      return SCORE_RULES.OFFENSIVE_WORD;
    case "timeout":
      return SCORE_RULES.TIMEOUT;
    default:
      return SCORE_RULES.INVALID_WORD;
  }
}

/**
 * Compares two players using agreed deterministic tie-breaking rules:
 * 1. Highest score
 * 2. Most valid words
 * 3. Fewest offensive penalties
 * 4. Fewest total invalid + timeout penalties
 *
 * Returns 0 if players remain completely tied on all performance metrics (true Draw).
 */
function comparePerformance(a: MatchPlayerScoreInput, b: MatchPlayerScoreInput): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.validWords !== b.validWords) return b.validWords - a.validWords;
  if (a.offensivePenalties !== b.offensivePenalties) {
    return a.offensivePenalties - b.offensivePenalties;
  }
  const aMistakes = a.invalidPenalties + a.timeouts;
  const bMistakes = b.invalidPenalties + b.timeouts;
  if (aMistakes !== bMistakes) return aMistakes - bMistakes;
  return 0;
}

export function rankPlayers(players: readonly MatchPlayerScoreInput[]): RankingSummary {
  if (players.length === 0) {
    return { players: [], winnerUserId: null, isDraw: false };
  }

  const sorted = [...players].sort((a, b) => {
    const perf = comparePerformance(a, b);
    if (perf !== 0) return perf;
    return a.turnOrder - b.turnOrder;
  });

  // Assign dense competition ranks based on performance equivalence
  const ranks: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0) {
      ranks.push(1);
    } else if (comparePerformance(sorted[i - 1], sorted[i]) === 0) {
      ranks.push(ranks[i - 1]);
    } else {
      ranks.push(i + 1);
    }
  }

  const topCount = ranks.filter((r) => r === 1).length;
  const isDraw = topCount > 1;

  const ranked: RankedPlayer[] = sorted.map((player, idx) => ({
    ...player,
    score: roundScore(player.score),
    finalRank: ranks[idx],
    result:
      ranks[idx] === 1
        ? isDraw
          ? "draw"
          : "win"
        : "loss",
  }));

  return {
    players: ranked,
    winnerUserId: isDraw ? null : ranked[0].userId,
    isDraw,
  };
}
