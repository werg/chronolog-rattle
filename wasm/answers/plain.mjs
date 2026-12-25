// node plain.mjs LAW < MESSAGES: says in plain words what the compiler found in somebody's part of LAW's program (admit.sh). What it doesn't know it leaves out:
// the compiler's own message stands above in any case, and nothing here decides anything.
//
// LAW/words has a sentence for each of the law's conditions, `NAME: SENTENCE`. In {braces} stands a number of the case that breaks it: something that the
// condition speaks of, as `offer.ku`, or a number that specs/ defines, as `most_paid`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const law = process.argv[2], read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const sentences = new Map([...read(`${law}/words`).matchAll(/^([\w-]+): (.*)$/gm)].map((it) => [it[1], it[2]]));
const constants = new Map(readdirSync(`${law}/specs`).flatMap((file) => [...read(`${law}/specs/${file}`).matchAll(/^(\S+) = (\d+)$/gm)]).map((it) => [it[1], it[2]]));
const said = new Set(), say = (text) => said.add(text);
const message = readFileSync(0, 'utf8');

// A NUMBER's or a comparison's value, where `known` has the value of each name in it; undefined if it says more than that.
const NAME = /[\p{L}_][\p{L}\p{N}_.-]*/gu;
function value(text, known) {
  const numbers = text.replace(NAME, (name) => known.get(name.replace(/^known\./, '')) ?? '?').replace(/≤/g, '<=').replace(/≡/g, '===').replace(/\b\d+\b/g, '$&n');
  if (!/^(\d+n|<=|===|[-+*/<() ])+$/.test(numbers) || numbers.includes('**') || numbers.includes('//')) return undefined;
  try {
    return Function(`return (${numbers})`)();
  } catch {
    return undefined;
  }
}

// `{ a = 1; b = f { c = 2; }; }`, without the braces around it, as pairs of a name and what it is.
function fields(text) {
  const found = [];
  let depth = 0, from = 0;
  for (let at = 0; at < text.length; at++) {
    if ('{(⟦'.includes(text[at])) depth++;
    else if ('})⟧'.includes(text[at])) depth--;
    else if (text[at] === ';' && depth === 0) (found.push(text.slice(from, at)), (from = at + 1));
  }
  return [...found, text.slice(from)].map((it) => it.match(/^\s*(\S+) [=:] (.*?)\s*$/s)).filter(Boolean).map((it) => [it[1], it[2]]);
}

// Which conditions a case breaks, each with its sentence. GOAL is the compiler's `⟦NAME : CONDITION; …⟧ where NAME = WHAT, …`.
function broken(goal, values) {
  const parts = goal.match(/^⟦(.*)⟧ where (.*)$/s);
  if (!parts) return [];
  const known = new Map(values);
  for (const [name, what] of constants) (known.set(name, what), known.set(`specs.${name}`, what));
  // (`offer = args.offer`: so `offer.now.ku` is what `args.offer.now.ku` is)
  for (const [, name, what] of parts[2].matchAll(/(\w+) = ([\w.]+)(?=,|$)/g)) {
    for (const [path, number] of values) if (path.startsWith(`${what}.`)) known.set(name + path.slice(what.length), number);
  }
  const result = parts[2].match(/result = \S*make-Some \S+ \{(.*)\}/s);
  return fields(parts[1]).flatMap(([name, condition]) => {
    const some = condition.match(/^elim result \[ Some (\w+) ↦ (.*) \| None ↦ /s), its = new Map(known);
    if (some && !result) return [];
    if (some) for (const [field, what] of fields(result[1])) its.set(`${some[1]}.${field}`, String(value(what, known) ?? '?'));
    if (value(some ? some[2] : condition, its) !== false) return [];
    // (what a condition calls `offer.now.ku` a sentence calls `offer.ku`)
    for (const [path, number] of [...its]) its.set(path.replace('.now.', '.'), number);
    return [(sentences.get(name) ?? `It breaks \`${name}\`.`).replace(/\{([^}]+)\}/g, (_, it) => its.get(it) ?? '?')];
  });
}

const cases = (values) => values.filter(([name]) => name.startsWith('args.')).map(([name, number]) => `${name.slice(5).replace('.now.', '.')} = ${number}`).join(', ');

for (const error of message.split(/^(?=error: )/m)) {
  const source = error.match(/^\d+ \| (.*)$/m)?.[1] ?? '', where = error.match(/ --> .*\/(\S+?):(\d+):/);
  if (/^error: the codegen interfaces don't describe/.test(error) && /^\s*(pub )?static /.test(source)) {
    say('It can\'t keep anything from one question to the next: each one meets a fresh program. So there is no `static` that changes.');
  }
  const call = error.match(/the call `(\S+)[^`]*`\s+is not structural/);
  if (call && source.replace(/^pub /, '').startsWith(call[1])) say(`The proof \`${call[1]}\` cites itself. That proves nothing: it has to follow from what is \`known\`.`);
  for (const [, axiom] of error.matchAll(/this rests on the axiom `([^`]+)`/g)) {
    if (!call) say(`\`${axiom.split('.').at(-1)}\` is only claimed, without a proof.`);
  }
  const loops = [...error.matchAll(/^ {4}given (\S+) : (\S+?)(?: →.*)?$/gm)], imports = error.match(/^( {4}give those in proofs\/Invariants\.antt, like this:\n)((?: {6}.*\n)+)/m);
  if (loops.length && imports) {
    const has = new Map([...error.matchAll(/^ {6}-- (\S+) is \{ (.*) \}$/gm)].map((it) => [it[1], fields(it[2]).filter(([name]) => name !== 'this-call' && name !== 'args').map(([name]) => `now.${name}`).join(', ')]));
    const facts = loops.map(([, name, of]) => `  ${name}: ${name.endsWith('-measure') ? 'a number that gets smaller in each round' : 'what holds before each round'}, of ${has.get(of) ?? 'what it is given'}`);
    const [first, ...rest] = imports[2].replace(/^ {6}/gm, '  ').trimEnd().split('\n');
    const lines = [first, rest[0], '  from Prim.Native.Nat use ◌+◌, ◌-◌, ◌*◌, ◌≤◌', '  from std.Path use ◌≡◌', ...rest.slice(1)].join('\n').replaceAll(' = ..;', ' = λ now. ..;');
    say(`${source.trim()}\n  A loop here needs ${loops.length === 1 ? 'one fact' : `${loops.length} facts`}, and the rest of the message can wait until it has them:\n${facts.join('\n')}\n  They go into \`Invariants.antt\`, with \`×\` for "and":\n${lines.replace(/^/gm, '  ')}`);
    continue;
  }
  for (const [, name, line, goal, under] of error.matchAll(/^ {4}goal (\S+?), line (\d+) : (.*)\n((?: {6}.*\n)*)/gm)) {
    if (!under.includes('The hypotheses hold, and the goal fails')) continue;
    const values = [...under.matchAll(/`known\.([^`]+)`\s+(?:-- )?= `(\d+)`/g)].map((it) => [it[1], it[2]]), such = cases(values);
    for (const it of broken(goal, values)) say(`Line ${line} breaks the law. ${it}\n  That is so with ${such}.`);
    if (/-allowed$/.test(name)) say(`Line ${line} can stop with an error, for instance with ${such}. Each question needs an answer.`);
    else if (/^nonzero_/.test(name)) say(`Line ${line} can divide by zero, for instance with ${such}. Ask first whether it is one.`);
    else if (/^(overflow|divide|bounds|index|shift)/.test(name)) say(`Line ${line} can go beyond the numbers, for instance with ${such}. Look first whether it fits.`);
  }
  if (where && /^error: `\S+` is recursive and has to end/.test(error)) say(`${where[1]}, line ${where[2]}: this recursive function needs a termination size (\`<fn>-size\`) in \`Invariants.antt\` showing its arguments get smaller on each call.`);
}
// The program is proved, and its proof cites what the law's library (LAW of admit.sh) hasn't got.
const lacks = message.match(/no definition `Rattle-([a-z]+)-[^`]*` is installed/);
if (lacks) say(`It keeps the law, and uses something of Rattle's library \`${lacks[1]}\` that this law doesn't offer. A law offers what its own program and its samples use (LAW/examples). So do it another way, or ask the law's owner for a sample that uses this.`);
if (said.size) console.log(`In plain words:\n${[...said].map((it) => `- ${it}`).join('\n')}`);
