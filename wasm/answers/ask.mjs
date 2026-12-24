// node ask.mjs MODULE.wasm NUMBER...: asks a program that answers. The numbers go in as 8 bytes each, the lowest byte first, and come out in the same way;
// an answer of another length is printed byte by byte.
import { readFileSync } from 'node:fs';
import { asker, pagesOf } from './host.mjs';

const module = new WebAssembly.Module(readFileSync(process.argv[2])), numbers = process.argv.slice(3).map(BigInt);
const input = Buffer.alloc(8 * numbers.length);
numbers.forEach((it, k) => input.writeBigUInt64LE(it, 8 * k));
const { answer, status } = asker(module, pagesOf(module))(input);
if (!answer) console.log(status === null ? 'no answer: the program died' : `no answer: the program ended with status ${status}`);
else if (answer.length % 8) console.log(`bytes: ${answer.join(' ')}`);
else console.log([...Array(answer.length / 8)].map((_, k) => Buffer.from(answer).readBigUInt64LE(8 * k)).join(' '));
