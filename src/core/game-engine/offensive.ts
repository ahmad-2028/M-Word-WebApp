import {
  collapseRepeatedLetters,
  collapseTripleLetters,
  normalizeForOffensiveCheck,
} from "./normalize";

/**
 * Curated blocklist of offensive, adult, sexually explicit, and abusive terms
 * (MVP list — expandable via admin moderation tools in later phases).
 *
 * Matching strictly compares normalized whole tokens (never raw substrings)
 * so ordinary words containing these letters inside them are never false-positived.
 */
const OFFENSIVE_BASE_WORDS: readonly string[] = [
  // Profanity & explicit terms
  "fuck",
  "fucker",
  "fuckers",
  "fucking",
  "fucked",
  "fucks",
  "motherfucker",
  "motherfucking",
  "shit",
  "shitty",
  "shithead",
  "bullshit",
  "shits",
  "shitting",
  "bitch",
  "bitches",
  "bitching",
  "bitchy",
  "asshole",
  "assholes",
  "bastard",
  "bastards",
  "dick",
  "dicks",
  "dickhead",
  "cock",
  "cocks",
  "cocksucker",
  "cunt",
  "cunts",
  "pussy",
  "pussies",
  "whore",
  "whores",
  "slut",
  "sluts",
  "slutty",
  "prick",
  "wanker",
  "twat",
  "bollocks",
  "douchebag",
  "dumbass",
  "jackass",
  // Explicit adult terms
  "porn",
  "porno",
  "pornography",
  "blowjob",
  "handjob",
  "dildo",
  "orgasm",
  "jizz",
  "hentai",
  "incest",
  "rape",
  "rapist",
  "raping",
  // Slurs & abusive terms
  "nigger",
  "niggers",
  "nigga",
  "niggas",
  "faggot",
  "faggots",
  "fag",
  "fags",
  "retard",
  "retarded",
  "retards",
  "kike",
  "chink",
  "spic",
  "wetback",
  "tranny",
  "nazi",
  "nazis",
];

const OFFENSIVE_EXACT = new Set<string>(OFFENSIVE_BASE_WORDS);

const OFFENSIVE_COLLAPSED = new Set<string>(
  OFFENSIVE_BASE_WORDS.map((w) => collapseRepeatedLetters(w))
);

/**
 * Checks whether a raw word submission matches an offensive/adult/abusive term,
 * catching common bypass techniques:
 * - Uppercase / mixed case: "FuCk"
 * - Spaces / punctuation / separators: "f.u.c.k", "s_h_i_t", "f u c k"
 * - Leetspeak substitutions: "sh1t", "f@ck", "b1tch", "a$$hole"
 * - Repeated characters: "fuuuuck", "shiiiit", "biiitch"
 *
 * Avoids false positives on legitimate English words containing substrings:
 * - "class", "classic", "grass", "pass", "assassin", "basement",
 *   "scunthorpe", "grape", "therapist", "cocktail", "button", "shift"
 */
export function isOffensiveWord(
  rawWord: string,
  extraTerms?: ReadonlySet<string>
): boolean {
  const normalized = normalizeForOffensiveCheck(rawWord);
  if (!normalized) return false;

  if (OFFENSIVE_EXACT.has(normalized)) return true;
  if (extraTerms && extraTerms.has(normalized)) return true;

  const tripleCollapsed = collapseTripleLetters(normalized);
  if (OFFENSIVE_EXACT.has(tripleCollapsed)) return true;
  if (extraTerms && extraTerms.has(tripleCollapsed)) return true;

  const fullCollapsed = collapseRepeatedLetters(normalized);
  // Only check full collapse for length >= 4 (prevents short benign words colliding)
  if (fullCollapsed.length >= 4 && OFFENSIVE_COLLAPSED.has(fullCollapsed)) {
    return true;
  }

  return false;
}

export function getOffensiveWordList(): readonly string[] {
  return OFFENSIVE_BASE_WORDS;
}
