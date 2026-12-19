// Runs upstream's unit tests, built for WebAssembly, one test per fresh instance, as the page
// runs one check per fresh instance. Sorts what does not pass by the reason it gives.
// Usage: node unit-tests.mjs SOURCE_ROOT REPORT.json TEST_BINARY.wasm...

import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [root, report, ...binaries] = process.argv.slice(2).map((path) => resolve(path));
const runner = join(dirname(fileURLToPath(import.meta.url)), "run-node.mjs");

const run = (binary, args) =>
  new Promise((done) => {
    const options = { cwd: root, timeout: 600_000, maxBuffer: 64 << 20 };
    execFile(process.execPath, ["--no-warnings", runner, binary, ".", ...args], options, (error, stdout, stderr) =>
      done({ code: error ? (error.code ?? "stopped") : 0, text: stdout + stderr }),
    );
  });

// The tests that do not pass for want of room, or for 32-bit arithmetic of the test's own: the
// README says why for each. Any change to this list is news, and fails the script.
const KNOWN = [
  "antt_appendvec tests::a_large_reservation_costs_nothing_until_written",
  "antt_judge_cheap many_sessions_are_open_at_once",
  "antt_judge_cheap sessions_and_doors_in_turn_use_nothing_up",
  "antt_judge_door a_numeral_of_thirty_million_bytes_is_read",
  "antt_judge_runs the_length_of_each_tail_of_a_long_list_is_found_once",
  "antt_judge term::tests::the_room_of_a_dropped_draft_serves_all",
  "antt_values_machine a_long_numeral_or_text_is_kept_whole",
  "antt_values_machine bytes_that_are_cut_short_are_no_item",
  "antt_values_machine the_depth_of_a_context_has_a_limit",
  "antt_values native::tests::the_limbs_agree_with_the_library",
  "antt_values raw::tests::a_chunk_is_written_within_its_room_alone",
  "antt_values raw::tests::no_chunk_lies_past_the_last_word_and_any_place_may_be_read",
];

// Why a test did not pass, from what it printed.
const REASONS = ["starts threads", "skipped by Rust's test harness on this target", "other"];
function reason(text) {
  if (/failed to spawn thread|spawn a thread|a thread: Os|thread\.spawn|Unsupported/.test(text)) return REASONS[0];
  if (/\.\.\. ignored/.test(text)) return REASONS[1];
  return REASONS[2];
}

const rows = [];
for (const binary of binaries) {
  const suite = basename(binary).replace(/-[0-9a-f]+\.wasm$/, "");
  const listed = await run(binary, ["--list", "--format", "terse"]);
  const tests = [...listed.text.matchAll(/^(.+): test$/gm)].map((match) => match[1]);
  let next = 0;
  const lane = async () => {
    while (next < tests.length) {
      const test = tests[next++];
      const { code, text } = await run(binary, ["--exact", test]);
      const passed = code === 0 && /test result: ok\. 1 passed/.test(text);
      rows.push({ suite, test, passed, reason: passed ? null : reason(text), tail: passed ? null : text.trim().slice(-900) });
    }
  };
  await Promise.all(Array.from({ length: 6 }, lane));
}

rows.sort((a, b) => (a.suite + a.test < b.suite + b.test ? -1 : 1));
await writeFile(report, JSON.stringify(rows, null, 1));
const count = (test) => rows.filter(test).length;
console.log(`${rows.length} tests, ${count((it) => it.passed)} pass`);
for (const why of REASONS) {
  const these = rows.filter((it) => it.reason === why);
  console.log(`${these.length} ${why}${why === "other" ? ":" : ""}`);
  if (why === "other") for (const it of these) console.log(`  ${it.suite} ${it.test}`);
}
const other = rows.filter((it) => it.reason === "other").map((it) => `${it.suite} ${it.test}`);
const news = [...other.filter((it) => !KNOWN.includes(it)).map((it) => `new: ${it}`), ...KNOWN.filter((it) => !other.includes(it)).map((it) => `no longer among them: ${it}`)];
if (news.length > 0) {
  console.log(`FAILED: the tests that do not pass are not the known ones.\n  ${news.join("\n  ")}`);
  process.exitCode = 1;
}
