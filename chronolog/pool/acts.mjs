// node acts.mjs [COUNT] > ACTS: random acts and what the pool has to answer to each, by a model of the promise in plain whole numbers that shares nothing
// with the program. For wasm/answers/engines.mjs. The same ones each time.
const count = +(process.argv[2] ?? 4000)
let state = 1n
const random = (below) => { state = state * 6364136223846793005n + 1442695040888963407n & (1n << 64n) - 1n; return (state >> 33n) % BigInt(below) }
const top = (1n << 64n) - 1n, edge = () => [0n, 1n, top, top - 1n, 1n << 63n, random(1000)][random(6)]
const hex = (numbers) => { const bytes = Buffer.alloc(8 * numbers.length); numbers.forEach((it, k) => bytes.writeBigUInt64LE(it, 8 * k)); return bytes.toString('hex') }

const answer = (it) => {
  const has = it.slice(0, 4), shares = it[4], list = it.slice(5, 9), kind = it[9], m = it[10], puts = it.slice(11, 15), gets = it.slice(15, 19), keeper = it.slice(19, 23)
  if (kind === 0n) {
    if (m > shares) return '01'
    if (shares === 0n) return '02'
    const parts = has.map((h) => m * h / shares)
    return hex([...has.map((h, i) => h - parts[i]), shares - m, ...parts])
  }
  const left = shares - m + it[23], next = has.map((h, i) => h + puts[i] - gets[i] - keeper[i])
  if (m > shares || left > top || next.some((it) => it < 0n || it > top)) return '03'
  const worth = (h) => h.reduce((sum, it, i) => sum + it * list[i], 0n), large = 1n << 128n
  // (what the program can't count in 128 bits it lets pass only if there is no less of any single asset for a share)
  const fair = shares === 0n || has.every((h, i) => h * left <= next[i] * shares) || (worth(has) < large && worth(next) < large && worth(has) * left <= worth(next) * shares)
  return fair ? hex([...next, left, ...gets]) : '03'
}

for (let k = 0; k < count; k++) {
  const extreme = k % 4 === 3, act = Array.from({ length: 24 }, () => extreme ? edge() : random(30))
  act[9] = random(3)
  if (!extreme) { act[4] = random(20) + 1n; for (let i = 0; i < 4; i++) act[i] = random(200) }
  console.log(hex(act), answer(act))
}
for (const length of [0, 191, 193, 400]) console.log('07'.repeat(length) || '00', '-')
