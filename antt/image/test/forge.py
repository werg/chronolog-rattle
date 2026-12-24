#!/usr/bin/env python3
"""forge.py Sub.oantt OUT.a [SEED]: the archive of a checked file; with SEED, one bit of its items is another and its checksum fits."""
import random
import sys

P1, P2, P3, P4, P5 = 0x9E3779B185EBCA87, 0xC2B2AE3D27D4EB4F, 0x165667B19E3779F9, 0x85EBCA77C2B2AE63, 0x27D4EB2F165667C5
M = 2**64 - 1


def rot(x, r):
    return ((x << r) | (x >> (64 - r))) & M


def turn(a, i):
    return rot((a + i * P2) & M, 31) * P1 & M


def xxh64(b):
    n, p = len(b), 0
    word = lambda at, k: int.from_bytes(b[at:at + k], 'little')
    h = P5
    if n >= 32:
        v = [(P1 + P2) & M, P2, 0, -P1 & M]
        while p <= n - 32:
            v = [turn(v[k], word(p + 8 * k, 8)) for k in range(4)]
            p += 32
        h = (rot(v[0], 1) + rot(v[1], 7) + rot(v[2], 12) + rot(v[3], 18)) & M
        for it in v:
            h = ((h ^ turn(0, it)) * P1 + P4) & M
    h = (h + n) & M
    while p + 8 <= n:
        h, p = (rot(h ^ turn(0, word(p, 8)), 27) * P1 + P4) & M, p + 8
    if p + 4 <= n:
        h, p = (rot(h ^ (word(p, 4) * P1 & M), 23) * P2 + P3) & M, p + 4
    while p < n:
        h, p = rot(h ^ (b[p] * P5 & M), 11) * P1 & M, p + 1
    h = (h ^ h >> 33) * P2 & M
    h = (h ^ h >> 29) * P3 & M
    return h ^ h >> 32


file, out, *seed = sys.argv[1:]
whole = open(file, 'rb').read()
at = whole.index(b'\n', whole.index(b'--@ body')) + 1
lines, body = whole[:at].split(b'\n')[:-1], whole[at:]
said = {it.split(b' ')[1]: it.split(b' ')[2:] for it in lines}
reads = int(said[b'reads'][2]) if said[b'reads'][0] == b'complete' else 0
shows, directory = int(said[b'shows'][0]), int(said[b'directory'][0])


def sealed(body):
    kept = body[:len(body) - reads - shows] + body[len(body) - reads:]
    is_digest = lambda it: it.startswith(b'--@ digest ')
    digest = xxh64(b''.join(it + b'\n' for it in lines if not is_digest(it)) + kept)
    return b'\n'.join(b'--@ digest xxh64:%016x' % digest if is_digest(it) else it for it in lines) + b'\n' + body


assert sealed(body) == whole, 'the file is written in another way than this knows'
if seed:
    random.seed(int(seed[0]))
    changed = bytearray(body)
    changed[random.randrange(len(body) - reads - shows - directory)] ^= 1 << random.randrange(8)
    whole = sealed(bytes(changed))
with open(out, 'wb') as f:
    f.write(b'!<arch>\n' + b'Sub.oantt/'.ljust(16) + b'0'.ljust(12) + b'0'.ljust(6) * 2 + b'644'.ljust(8)
            + str(len(whole)).encode().ljust(10) + b'`\n' + whole + b'\n' * (len(whole) % 2))
