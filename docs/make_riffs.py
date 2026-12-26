"""Plays the two built-in riffs with real recorded guitar notes and saves them as FLAC.
Notes: "Electric Guitar FSBS (direct)" by the FreePats project, CC0 public domain.
https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html
Use: python make_riffs.py path/to/samples/bridge outfolder   (needs numpy, scipy, soundfile)"""
import sys, glob, os, re, numpy as np, soundfile as sf
from scipy.signal import resample_poly, butter, sosfilt
from fractions import Fraction
SRC, OUT = sys.argv[1:3]; FS = 48000; N = FS * 8; R = np.random.default_rng(12)
NAMES = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}
BANK = {}
for p in sorted(glob.glob(os.path.join(SRC, "*.flac"))):
    n, o, st, soft = re.match(r"([A-G]#?)(\d)_s(\d)_(soft_)?\d+", os.path.basename(p)).groups()
    BANK.setdefault((bool(soft), 12 * (int(o) + 1) + NAMES[n]), []).append(p)
turn = {}
def note(midi, sec, soft):
    keys = [k for s, k in BANK if s == soft]; k = min(keys, key=lambda k: (abs(k - midi), k > midi)); takes = BANK[soft, k]
    i = turn.get((soft, k), 0); turn[soft, k] = i + 1
    x, fs = sf.read(takes[i % len(takes)], dtype="float64", always_2d=True); x = x.mean(1)
    a = np.abs(x); x = x[max(0, np.argmax(a > a.max() * .06) - 60):]
    fr = Fraction(FS / fs * 2 ** ((k - midi) / 12) * 2 ** (R.normal(0, 2.5) / 1200)).limit_denominator(900)
    x = resample_poly(x[:int((sec + .4) * fs * 1.3)], fr.numerator, fr.denominator)
    return x / (np.sqrt(np.mean(x[:int(.25 * FS)] ** 2)) + 1e-9) * .1
class Guitar:
    def __init__(s): s.out = np.zeros(N); s.ev = []
    def play(s, string, midi, at, sec, vol=1, mute=False, soft=False): s.ev.append((string, midi, at, sec, vol, mute, soft))
    def render(s):
        for string, midi, at, sec, vol, mute, soft in s.ev:
            x = note(midi, sec, soft); L = int(sec * FS); x = x[:L + int(.03 * FS)]; t = np.arange(len(x)) / FS
            if mute:  # a palm on the strings: the top end dies first, then the note
                dark = sosfilt(butter(2, 900, fs=FS, output="sos"), x); m = np.exp(-t / .018); x = (x * m + dark * (1 - m)) * np.exp(-t / .085) * 1.25
            rel = np.clip((len(x) - np.arange(len(x))) / (.03 * FS), 0, 1); x = x * rel * vol
            np.add.at(s.out, (np.arange(len(x)) + int(at * FS)) % N, x)
        return s.out / np.abs(s.out).max() * .9
def heavy():
    g, q = Guitar(), .125
    A = [(0, 3, 0, 0), (3, 1, 0, 1), (4, 1, 0, 1), (5, 1, 0, 1), (6, 2, 3, 0), (8, 1, 0, 1), (9, 1, 0, 1), (10, 2, 5, 0), (12, 1, 0, 1), (13, 1, 0, 1), (14, 2, 3, 0)]
    B = A[:7] + [(10, 2, 7, 0), (12, 4, 5, 0)]
    C = [(0, 6, 8, 0), (6, 1, 0, 1), (7, 1, 0, 1), (8, 6, 7, 0), (14, 1, 0, 1), (15, 1, 0, 1)]
    for b, bar in enumerate((A, B, A, C)):
        for s, l, root, mute in bar:
            at = b * 2 + s * q + abs(R.normal(0, .003)); v = R.normal(1, .05) * (1 if s % 4 == 0 else .92); down = s % 2 == 0
            for i, iv in enumerate((0, 7) if mute else (0, 7, 12)): g.play(i, 40 + root + iv, at + i * (.004 if mute else .007) * (1 if down else .7), l * q * (.95 if not mute else 1), v * (1, .9, .7)[i], bool(mute))
    return g.render()
def clean():
    g = Guitar(); ch = [[40, 47, 52, 55, 59, 64], [48, 52, 55, 59, 64, 67], [43, 50, 55, 59, 62, 67], [50, 57, 62, 66, 69, 74]]
    for b, c in enumerate(ch):
        for i, k in enumerate((0, 2, 3, 4, 5, 4, 3, 2)):
            at = i * .25; later = [j for j, m in enumerate((0, 2, 3, 4, 5, 4, 3, 2)) if j > i and m == k]; end = later[0] * .25 if later else 2.05
            g.play(k, c[k], b * 2 + at + abs(R.normal(0, .005)), end - at, R.normal(1, .07) * (1.1 if i == 0 else .85), soft=True)
    return g.render()
for name, x in (("heavy", heavy()), ("clean", clean())): sf.write(os.path.join(OUT, name + ".flac"), x, FS, subtype="PCM_16"); print(name, "ok")
