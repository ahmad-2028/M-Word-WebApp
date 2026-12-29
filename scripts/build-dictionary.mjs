import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import wordListPath from "word-list";

// Read offensive base words directly so the build script runs in plain Node.js
const offensiveSrc = fs.readFileSync(
  path.join(process.cwd(), "src", "core", "game-engine", "offensive.ts"),
  "utf8"
);
const listMatch = offensiveSrc.match(/OFFENSIVE_BASE_WORDS[^=]*=\s*\[([\s\S]*?)\];/);
const offensiveSet = new Set();
if (listMatch) {
  for (const m of listMatch[1].matchAll(/"([a-z]+)"/g)) {
    offensiveSet.add(m[1]);
  }
}

const rawWords = fs.readFileSync(wordListPath, "utf8").split(/\r?\n/);
const filtered = new Set();

for (const raw of rawWords) {
  const word = raw.trim().toLowerCase();
  if (word.length < 2 || word.length > 28) continue;
  if (!/^[a-z]+$/.test(word)) continue;
  if (offensiveSet.has(word)) continue;
  filtered.add(word);
}

const sorted = [...filtered].sort();
const payload = sorted.join("\n") + "\n";
const sha256 = crypto.createHash("sha256").update(payload).digest("hex");

const outDir = path.join(process.cwd(), "public", "data");
fs.mkdirSync(outDir, { recursive: true });

const dictFile = path.join(outDir, "dictionary-en-v1.txt");
fs.writeFileSync(dictFile, payload, "utf8");

const meta = {
  version: "en-v1.0.0",
  locale: "en",
  source: "word-list (MIT / ENABLE1-derived public domain)",
  wordCount: sorted.length,
  byteSize: Buffer.byteLength(payload, "utf8"),
  sha256,
  url: "/data/dictionary-en-v1.txt",
  builtAt: new Date().toISOString(),
};

fs.writeFileSync(
  path.join(outDir, "dictionary-meta.json"),
  JSON.stringify(meta, null, 2) + "\n",
  "utf8"
);

console.log(`Built dictionary: ${sorted.length} words, ${(meta.byteSize / 1024 / 1024).toFixed(2)} MB, sha256=${sha256.slice(0, 12)}...`);
