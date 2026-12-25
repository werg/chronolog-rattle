#!/usr/bin/env node
// Bridges `chronolog-rattle`'s pinned proof checker (`antt-image` or `antt-core`) with
// `chronolog-ledger`'s on-log `L + 1` admission protocol (Spec 17 §5–§6).
//
// Runs the pinned checker over `(laws, module, proof)`, records deterministic per-run marks
// (covering checker identity, law hash, module hash, proof hash, and verdict), and outputs a
// JSON verdict directly consumable by `@chronolog-ledger/kit`'s `checkAndPrepareLawClaim`.

import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sha256 = (...parts) => {
  const h = crypto.createHash('sha256');
  for (const p of parts) h.update(typeof p === 'string' ? Buffer.from(p, 'utf8') : p);
  return h.digest();
};

/**
 * Compute Chronolog's CAS hash for raw bytes (matches `chronolog-ledger` `contentRef`).
 * Canonical CBOR `[bytes, []]` with tag `chronolog/cas/v1\0`.
 */
export function casContentRef(bytes) {
  const tag = Buffer.from('chronolog/cas/v1', 'utf8');
  const lenBe = Buffer.alloc(4);
  lenBe.writeUInt32BE(tag.length, 0);
  const head = (major, n) => {
    const base = major << 5;
    if (n < 24) return Buffer.of(base | n);
    if (n < 256) return Buffer.of(base | 24, n);
    if (n < 65536) { const b = Buffer.alloc(3); b[0] = base | 25; b.writeUInt16BE(n, 1); return b; }
    const b = Buffer.alloc(5); b[0] = base | 26; b.writeUInt32BE(n, 1); return b;
  };
  const node = Buffer.concat([Buffer.of(0x82), head(2, bytes.length), bytes, Buffer.of(0x80)]);
  return sha256(lenBe, tag, Buffer.of(0), node);
}

/**
 * Compute the deterministic `admitted/<id>` topic id for `(lawsHash, moduleHash)`
 * matching `chronolog-ledger`'s `admitted_id(laws, module)`.
 */
export function admittedTopicId(lawsHash, moduleHash) {
  return sha256('chronolog-ledger/admitted/v1', lawsHash, moduleHash);
}

/**
 * Compute the phase-1 anti-copying commitment digest matching `chronolog-ledger`'s `admit_commit`.
 */
export function admitCommitHash(lawsHash, moduleHash, proofHash, checkerId, marks) {
  return sha256('chronolog-ledger/admit-commit/v1', lawsHash, moduleHash, proofHash, checkerId, marks);
}

/**
 * Compute per-checker run marks digest binding the checker identity, statement, inputs, and status.
 */
export function computeRunMarks({ checkerHash, lawsHash, moduleHash, proofHash, status, trace = Buffer.alloc(0) }) {
  const st = Buffer.alloc(4);
  st.writeInt32BE(status, 0);
  return sha256('chronolog-rattle/check-marks/v1', checkerHash, lawsHash, moduleHash, proofHash, st, trace);
}

/**
 * Check a Rattle proof bundle using either a native `antt-core` binary or a custom runner callback.
 */
export function checkRattleProof({
  anttCore,
  libraryArchive,
  submissionArchive,
  modulePath,
  lawsHash,
  proves,
  offer,
  allowAxioms = [],
  allowNativeExt = 'nat,char,string',
  stepLimit = '400000000000',
}) {
  const moduleBytes = fs.readFileSync(modulePath);
  const proofBytes = fs.readFileSync(submissionArchive);
  const checkerBytes = fs.readFileSync(anttCore);
  const moduleHash = casContentRef(moduleBytes);
  const proofHash = casContentRef(proofBytes);
  const checkerHash = casContentRef(checkerBytes);
  const laws = Buffer.isBuffer(lawsHash) ? lawsHash : Buffer.from(lawsHash, 'hex');

  const args = [
    '--kernel', 'new',
    '--step-limit', String(stepLimit),
    '--allow-native-ext', allowNativeExt,
    '--offer', offer,
    '--proves', proves,
  ];
  if (allowAxioms.length > 0) args.push('--allow-axioms', allowAxioms.join(','));
  args.push(libraryArchive, submissionArchive);

  let status = 0;
  let output = '';
  try {
    output = execFileSync(anttCore, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    status = typeof err.status === 'number' ? err.status : 3;
    output = `${err.stdout ?? ''}${err.stderr ?? ''}`;
  }

  const marks = computeRunMarks({
    checkerHash,
    lawsHash: laws,
    moduleHash,
    proofHash,
    status,
    trace: Buffer.from(output, 'utf8'),
  });

  return {
    status,
    passed: status === 0,
    laws: laws.toString('hex'),
    module: moduleHash.toString('hex'),
    proof: proofHash.toString('hex'),
    admittedId: admittedTopicId(laws, moduleHash).toString('hex'),
    marks: marks.toString('hex'),
    reason: status === 0 ? '' : output.trim() || `antt-core exited with status ${status}`,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = {};
  for (let i = 2; i < process.argv.length; i += 2) {
    const k = process.argv[i], v = process.argv[i + 1];
    if (!k?.startsWith('--') || v === undefined) {
      console.error('usage: check-claim.mjs --antt-core BIN --library LIB.a --submission SUB.a --module MOD.wasm --laws HEX --proves STMT --offer LIST');
      process.exit(2);
    }
    opts[k.slice(2)] = v;
  }
  const result = checkRattleProof({
    anttCore: opts['antt-core'],
    libraryArchive: opts.library,
    submissionArchive: opts.submission,
    modulePath: opts.module,
    lawsHash: opts.laws,
    proves: opts.proves,
    offer: opts.offer,
    allowAxioms: opts['allow-axioms'] ? opts['allow-axioms'].split(',') : [],
  });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passed ? 0 : 1);
}
