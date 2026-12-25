import { readFileSync } from 'node:fs';
import { checkerOf as made } from './wasm/answers/law.mjs';

export { WrongLaw, checkClaim, contentRef, pack } from './wasm/answers/claim.mjs';
export { NotLinked, link } from './wasm/answers/link.mjs';
export { readLaw } from './wasm/answers/law.mjs';
export const checkerOf = (law) => made(law, readFileSync(new URL('./wasm/out/checker.wasm', import.meta.url)));
