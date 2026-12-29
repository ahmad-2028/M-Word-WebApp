# M-Word English Dictionary Licensing

## Source
- **Package**: `word-list` (maintained by Sindre Sorhus)
- **Underlying Corpus**: Public-domain Letterpress / ENABLE1-derived English wordlist
- **License**: MIT License (package wrapper) / Public Domain (underlying wordlist)
- **Version Tag in M-Word**: `en-v1.0.0`

## Processing Applied by `scripts/build-dictionary.mjs`
1. Lowercased and trimmed all entries.
2. Retained strictly English alphabet words matching `/^[a-z]{2,28}$/` (no abbreviations with dots, no digits, no spaces, no hyphens, no capitalized proper nouns).
3. Removed entries matching the curated offensive/adult/abusive word list (`src/core/game-engine/offensive.ts`).
4. Sorted alphabetically, deduplicated, and generated a SHA-256 checksum recorded in `public/data/dictionary-meta.json`.

## Online & Offline Parity
Both the authoritative server validator (`/api/v1/matches/[id]/moves`) and offline/practice browser gameplay load the exact same `public/data/dictionary-en-v1.txt` artifact with zero external dictionary API dependencies.
