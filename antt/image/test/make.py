#!/usr/bin/env python3
"""make.py OUT: small projects whose terms nest deeply, one for each kind and depth, each with a file `asked`: what Sub.deep has to prove, for --proves.
The kinds that begin with `wrong` don't prove what is asked."""
import pathlib
import sys


def app(n, x='x'):
    return 'f (' * n + x + ')' * n


TYPE, ARROW = '(A : Type 0) → (f : A → A) → ', '"std.Path.◌≡◌" {0} A'
KINDS = {
    'con': lambda n: ('from std.List use List, [], ◌∷◌\npub deep : List (Unit {0})\ndeep = ' + 'tt ∷ (' * n + '[]' + ')' * n,
                      '"std.List.Defs.List" {0} ("Prim.Unit" {0})'),
    'app': lambda n: (f'pub deep : (A : Type 0) (f : A → A) → A → A\ndeep A f x = {app(n)}', TYPE + 'A → A'),
    'pi': lambda n: ('pub deep : (A : Type 0) → ' + 'A → ' * n + 'Type 0\ndeep A = ' + 'λ x. ' * n + 'A', '(A : Type 0) → ' + 'A → ' * n + 'Type 0'),
    'eq': lambda n: (f'from std.Path use ◌≡◌, refl\npub deep : (A : Type 0) (f : A → A) (x : A) → {app(n)} ≡ {app(n)}\ndeep A f x = refl',
                     f'{TYPE}(x : A) → {ARROW} ({app(n)}) ({app(n)})'),
}
WRONG = {
    # another statement
    'wrong-eq': (KINDS['eq'](300)[0], f'{TYPE}(x : A) → {ARROW} ({app(300)}) ({app(301)})'),
    # what is asked names something of the submission's own, which may be anything
    'wrong-name': ('pub Law : Type 0\nLaw = Unit {0}\n\npub deep : Law\nunfolding Law\ndeep = tt', '"Sub.Law"'),
    'wrong-abbrev': ('abbrev pub Law : Type 0\nLaw = Unit {0}\n\npub deep : Law\ndeep = tt', '"Sub.Law"'),
}
out, antt = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[2]
cases = {f'{kind}-{n}': make(n) for kind, make in KINDS.items() for n in [300, 3000, 20000, 100000]} | WRONG
for name, (text, asked) in cases.items():
    src = out / name / 'src'
    src.mkdir(parents=True)
    (src / 'Lib.antt').write_text(text + '\n')
    (src.parent / 'asked').write_text(f'"Sub.deep" : {asked}')
    (src.parent / 'antt-project.json').write_text(
        f'{{"name": "Sub", "mounts": {{"native": "{antt}/lib/native", "std": "{antt}/lib"}}, "native-extensions": ["nat", "char", "string"]}}')
