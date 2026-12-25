/** A law as a ledger names it: hashes in hex, numbers in digits. `readLawsSpec` of `@chronolog/ledger/kit` takes it, and `lawsSpecHash` gives the hash that a thing has. */
export interface LawSpec {
  /** The owner's contract that answers for a thing once its program is convicted. */
  readonly exit: string | null
  /** What the owner puts around every program. */
  readonly shell: string | null
  readonly checker: string
  /** What is to be proved, with one gap `{file}` for the program's bytes. */
  readonly statement: string
  readonly maxFuel: string
  readonly maxMemoryBytes: string
}
export interface Law {
  readonly spec: LawSpec
  readonly shell: Uint8Array | null
  readonly exit: Uint8Array | null
  readonly library: Uint8Array
  readonly vouched: Uint8Array
  readonly arena: number
}
export interface Verdict {
  /** `not judged`: this device could not do it. That says nothing about the contract, and nobody may sign anything for it. */
  readonly verdict: 'passed' | 'refused' | 'not judged'
  readonly status: number
  readonly reason: string
  /** The hashes of the contract and of the proof that were asked about. */
  readonly module: Uint8Array
  readonly proof: Uint8Array
  /** What only a run of the check gives, and only one that passed. Keep it to yourself until you and enough others have committed to it. */
  readonly marks: Uint8Array | null
  readonly fuel: bigint
}
/** The law in a file. **Compare its spec with the ledger's** before you go by it: whoever gave you the file may have given you another law. */
export function readLaw(file: Uint8Array): Law
/** The law's own checker, some 100 MB. It takes some seconds, and throws `WrongLaw` if it isn't the one that the spec names. */
export function checkerOf(law: Law): Uint8Array
/** Whether the contract is proved to keep the law. Its verdict is what `checkAndPrepareLawClaim` of `@chronolog/ledger/kit` asks for. It blocks for some seconds. */
export function checkClaim(asked: { readonly spec: LawSpec; readonly shell: Uint8Array | null; readonly checker: Uint8Array; readonly contract: Uint8Array; readonly proof: Uint8Array }): Verdict
/** The contract that a proved program and the owner's part make. Throws `NotLinked` if the program is none that can be one. */
export function link(program: Uint8Array, shell?: Uint8Array): Uint8Array
/** One file of the program as it was proved and its proof (`submission.a`). */
export function pack(program: Uint8Array, submission: Uint8Array): Uint8Array
/** The name that a log has for some bytes. */
export function contentRef(bytes: Uint8Array): Uint8Array
export class WrongLaw extends Error {}
export class NotLinked extends Error {}
