// Records the Property 2 fixtures from the code as it is now. Run ONLY on the unfixed code F
// (task 2), after `npm run build:site`:
//
//   node --import tsx tests/support/record-preservation.ts [--force]
//
// Existing fixtures are never overwritten without --force, so a later group cannot silently
// re-baseline its own behaviour change.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { freezeDate, FIXED_NOW } from "./clock";
import {
  FIXTURES, badgeObservations, fixturePath, legacyObservations, photoObservations, searchObservations,
  sessionObservations, ssrObservations, storageKeyLiterals, workerObservations,
} from "./observe";

const force = process.argv.includes("--force");
const recordedAt = new Date().toISOString();
freezeDate();

async function main() {
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const meta = { recordedAt, frozenNow: new Date(FIXED_NOW).toISOString(), head, note: "F = HEAD plus the uncommitted working tree at task 2" };
  const fixtures: Record<string, unknown> = {
    search: searchObservations(),
    "search-legacy": legacyObservations(),
    session: await sessionObservations(),
    "storage-keys": storageKeyLiterals(),
    badges: badgeObservations(),
    photos: photoObservations(),
    ssr: ssrObservations(),
    worker: await workerObservations(),
  };
  mkdirSync(FIXTURES, { recursive: true });
  for (const [name, data] of Object.entries(fixtures)) {
    const target = fixturePath(name);
    if (existsSync(target) && !force) { console.log("keep", target, "(exists; use --force to re-record)"); continue; }
    writeFileSync(target, JSON.stringify({ meta, data }, null, 1) + "\n");
    console.log("wrote", target);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
