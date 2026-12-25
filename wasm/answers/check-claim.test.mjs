import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { admitCommitHash, admittedTopicId, casContentRef, computeRunMarks } from './check-claim.mjs';

test('check-claim helpers produce deterministic CAS refs, admitted topic ids, and run marks', () => {
  const wasm = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  const modRef = casContentRef(wasm);
  assert.equal(modRef.length, 32);
  assert.deepEqual(modRef, casContentRef(wasm));

  const laws = crypto.createHash('sha256').update('pool-laws-v1').digest();
  const id1 = admittedTopicId(laws, modRef);
  const id2 = admittedTopicId(laws, modRef);
  assert.equal(id1.length, 32);
  assert.deepEqual(id1, id2);

  const checker = crypto.createHash('sha256').update('antt-image').digest();
  const proof = crypto.createHash('sha256').update('proof.a').digest();
  const m0 = computeRunMarks({ checkerHash: checker, lawsHash: laws, moduleHash: modRef, proofHash: proof, status: 0 });
  const m1 = computeRunMarks({ checkerHash: checker, lawsHash: laws, moduleHash: modRef, proofHash: proof, status: 1 });
  assert.equal(m0.length, 32);
  assert.notDeepEqual(m0, m1);

  const c0 = admitCommitHash(laws, modRef, proof, checker, m0);
  const c1 = admitCommitHash(laws, modRef, proof, checker, m1);
  assert.equal(c0.length, 32);
  assert.notDeepEqual(c0, c1);
});
