import { execSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const outDir = path.join(process.cwd(), ".tmp-test-p6");
execSync(
  `npx tsc src/core/game-engine/index.ts --outDir "${outDir}" --module commonjs --target es2022 --moduleResolution node --esModuleInterop --skipLibCheck`,
  { stdio: "inherit" }
);

const require = createRequire(import.meta.url);
const {
  buildBotIndex,
  createSeededRng,
  createSetDictionary,
  isOffensiveWord,
  pickBotWord,
  validateMove,
} = require(path.join(outDir, "index.js"));

try {
  console.log("\n=== Phase 6 Deterministic Offline Bot & Rule Compliance Tests ===");

  const dictFile = path.join(process.cwd(), "public", "data", "dictionary-en-v1.txt");
  const words = fs.readFileSync(dictFile, "utf8").split(/\r?\n/).filter((w) => w.length >= 2);
  const dictionary = createSetDictionary(words, "en-v1.0.0");
  const botIndex = buildBotIndex(words);

  let passed = 0;
  const check = (name, fn) => {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  };

  for (const difficulty of ["easy", "medium", "hard"]) {
    check(`Bot (${difficulty}) plays 30 consecutive legal, unique, non-offensive words`, () => {
      const rng = createSeededRng(42);
      const used = new Set(["apple"]);
      let req = "E";
      const recentEndings = [];

      for (let turn = 0; turn < 30; turn++) {
        const picked = pickBotWord({
          requiredLetter: req,
          usedWords: used,
          difficulty,
          dictionary,
          index: botIndex,
          minWordLength: 2,
          recentEndings,
          rng,
        });
        assert.ok(picked, `${difficulty} bot returned null on turn ${turn} for '${req}'`);
        assert.equal(isOffensiveWord(picked), false, `Bot picked offensive word: ${picked}`);

        const outcome = validateMove({
          rawWord: picked,
          requiredLetter: req,
          usedWords: used,
          minWordLength: 2,
          dictionary,
        });
        assert.equal(outcome.isValid, true, `Bot word invalid (${outcome.code}): ${picked}`);
        used.add(outcome.normalizedWord);
        req = outcome.nextRequiredLetter;
        recentEndings.push(req.toLowerCase());
      }
    });
  }

  check("Hard bot deterministically favors harder endings than Easy bot", () => {
    const hardBuckets = [];
    const easyBuckets = [];
    for (let i = 0; i < 15; i++) {
      const letter = "abcdefghilmnoprst"[i];
      const hardPick = pickBotWord({
        requiredLetter: letter,
        usedWords: new Set(),
        difficulty: "hard",
        dictionary,
        index: botIndex,
        rng: createSeededRng(100 + i),
      });
      const easyPick = pickBotWord({
        requiredLetter: letter,
        usedWords: new Set(),
        difficulty: "easy",
        dictionary,
        index: botIndex,
        rng: createSeededRng(100 + i),
      });
      hardBuckets.push(botIndex.countByLetter.get(hardPick[hardPick.length - 1].toLowerCase()));
      easyBuckets.push(botIndex.countByLetter.get(easyPick[easyPick.length - 1].toLowerCase()));
    }
    const hardAvg = hardBuckets.reduce((a, b) => a + b, 0) / hardBuckets.length;
    const easyAvg = easyBuckets.reduce((a, b) => a + b, 0) / easyBuckets.length;
    assert.ok(
      hardAvg < easyAvg,
      `Expected Hard bot to leave fewer reply choices (hardAvg=${hardAvg.toFixed(0)} vs easyAvg=${easyAvg.toFixed(0)})`
    );
  });

  check("Offline routes contain zero calls to online match/room/profile mutation APIs", () => {
    for (const file of [
      path.join(process.cwd(), "src", "app", "offline", "page.tsx"),
      path.join(process.cwd(), "src", "app", "offline", "play", "page.tsx"),
    ]) {
      const content = fs.readFileSync(file, "utf8");
      assert.equal(content.includes("/api/v1/matches"), false, `${file} must not call /api/v1/matches`);
      assert.equal(content.includes("/api/v1/rooms"), false, `${file} must not call /api/v1/rooms`);
      assert.equal(content.includes("/api/v1/profile"), false, `${file} must not call /api/v1/profile`);
    }
  });

  console.log(`\nAll ${passed} Phase 6 checks passed cleanly!\n`);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
