#!/usr/bin/env python3
"""make.py OUT: small projects whose terms nest deeply, one for each kind and depth."""
import pathlib
import sys

KINDS = {
    'con': lambda n: 'pub data N : Type 0 where\n  zero : N\n  suc : N → N\n\npub deep : N\ndeep = ' + 'suc (' * n + 'zero' + ')' * n,
    'app': lambda n: 'pub deep : (A : Type 0) (f : A → A) → A → A\ndeep A f x = ' + 'f (' * n + 'x' + ')' * n,
    'pi': lambda n: 'pub deep : (A : Type 0) → ' + 'A → ' * n + 'Type 0\ndeep A = ' + 'λ x. ' * n + 'A',
    'eq': lambda n: 'from std.Path use ◌≡◌, refl\npub deep : (A : Type 0) (f : A → A) (x : A) → '
                    + 'f (' * n + 'x' + ')' * n + ' ≡ ' + 'f (' * n + 'x' + ')' * n + '\ndeep A f x = refl',
}
out, antt = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[2] / 'antt'
for kind, text in KINDS.items():
    for n in [300, 3000, 20000, 100000]:
        src = out / f'{kind}-{n}' / 'src'
        src.mkdir(parents=True)
        (src / 'Lib.antt').write_text(text(n) + '\n')
        (src.parent / 'antt-project.json').write_text(
            f'{{"name": "Sub", "mounts": {{"native": "{antt}/lib/native", "std": "{antt}/lib"}}, "native-extensions": ["nat", "char", "string"]}}')
