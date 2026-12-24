"""Sound effects for the film. No music. Every sound is made here from noise and
short knocks, and placed at the times used in film.html.

python sound.py out.wav
"""

import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

SR, LENGTH = 48000, 34
rng = np.random.default_rng(7)
dry, wet = np.zeros((2, SR * (LENGTH + 4))), np.zeros((2, SR * (LENGTH + 4)))


def add(sound, at, level=1.0, pan=0.0, room=0.15):
    start = int(at * SR)
    pair = np.stack([sound * np.cos((pan + 1) * np.pi / 4), sound * np.sin((pan + 1) * np.pi / 4)]) * level * 1.414
    end = min(start + pair.shape[1], dry.shape[1])
    dry[:, start:end] += pair[:, : end - start]
    wet[:, start:end] += pair[:, : end - start] * room


def span(seconds):
    return np.arange(int(seconds * SR)) / SR


def hiss(seconds):
    return rng.normal(size=int(seconds * SR))


def band(sound, low, high):
    return sosfilt(butter(2, [low, high], "bandpass", fs=SR, output="sos"), sound)


def knock(freq, decay=60, bright=0.5, seconds=0.25):
    """A dull object hit once: a few unrelated partials, so it has no clear pitch."""
    t = span(seconds)
    body = sum(np.sin(2 * np.pi * freq * r * t + r) * np.exp(-t * decay * r**0.6) / r for r in (1, 1.59, 2.71, 4.13))
    return 0.5 * body + bright * hiss(seconds) * np.exp(-t * 420)


def thud(size=1.0):
    """Something heavy and flat landing on paper."""
    t = span(1.3)
    low = np.sin(2 * np.pi * np.cumsum(38 + 85 * np.exp(-t * 26)) / SR) * np.exp(-t * (7 - 3.4 * size))
    slap = band(hiss(1.3), 180, 3200) * np.exp(-t * 34)
    dust = band(hiss(1.3), 1500, 7000) * np.exp(-t * 9) * 0.12
    return np.tanh(1.9 * low) * size + 0.9 * slap + dust


def air(seconds, peak=0.6, low=200, high=5000):
    """Something moving past. It is brightest when it is nearest."""
    k = span(seconds) / seconds
    shape = np.where(k < peak, (k / peak) ** 2.4, ((1 - k) / (1 - peak)) ** 1.6)
    noise, out, steps = hiss(seconds), np.zeros(k.size), np.geomspace(low, high, 7)
    for i in range(6):
        out += band(noise, steps[i], steps[i + 1]) * np.clip(1 - abs(shape * 5 - i), 0, 1)
    return out * shape


def crackle(seconds, density, low, high):
    """Many tiny breaks, for paper and tape."""
    n = int(seconds * SR)
    hits = (rng.random(n) < density / SR) * rng.exponential(1, n) * rng.choice([-1, 1], n)
    return band(hits, low, high) * 9


def paper(seconds, low=900, high=8000):
    k = span(seconds) / seconds
    wobble = np.interp(k, np.linspace(0, 1, 9), rng.uniform(0.35, 1, 9))
    return (0.13 * band(hiss(seconds), low, high) + 1.5 * crackle(seconds, 500, low, high)) * np.sin(np.pi * k) ** 0.8 * wobble


def rip(seconds=0.34):
    """Tape coming off a page, faster and faster."""
    t = span(seconds)
    rate = np.cumsum(90 + 420 * (t / seconds) ** 2) / SR
    teeth = np.exp(-(rate % 1) * 5)
    return (band(hiss(seconds), 900, 5500) * teeth**2 * 0.75 + 0.8 * crackle(seconds, 1400, 1200, 8000)) * (0.35 + t / seconds) * np.minimum(1, (seconds - t) * 60)


def key(down=True):
    f = rng.uniform(260, 340) * (1 if down else 1.5)
    return knock(f, 95, 0.9, 0.12) * (1 if down else 0.45)


def mouse(down=True):
    return knock(1750 if down else 2300, 190, 1.0, 0.05) * (1 if down else 0.6)


def tumble(at, pan, level):
    """A strip of card landing and settling, out of view."""
    for d, v in ((0, 1), (0.085, 0.55), (0.14, 0.35), (0.18, 0.2)):
        add(knock(rng.uniform(170, 260), 48, 0.5), at + d, level * v, pan, 0.6)


# A quiet room under everything.
add(band(hiss(LENGTH), 60, 420) * 0.05, 0, 0.5)

# The first line is typed, then the camera pulls away.
for i in range(21):
    at = 0.27 + i * 0.037 + rng.uniform(-0.007, 0.007)
    add(key(), at, 0.42, rng.uniform(-0.3, 0.3))
    add(key(False), at + 0.05, 0.25, rng.uniform(-0.3, 0.3))
add(air(2.5, 0.66, 90, 5200), 1.55, 1.0, room=0.35)
add(paper(0.8), 2.9, 0.4, 0.3)

# Captions slide in and out like cards.
for start, end, rows in ((4.1, 7.0, 3), (8.0, 10.5, 3), (16.4, 18.1, 1), (18.1, 19.9, 2), (24.2, 27.6, 3)):
    for i in range(rows):
        add(paper(0.24, 1500, 9000), start + i * 0.09, 0.42, -0.5)
        add(knock(210, 80, 0.3), start + 0.2 + i * 0.09, 0.2, -0.5)
    add(paper(0.26, 1200, 7000), end - 0.28, 0.3, -0.5)

# The page turns in the air.
add(paper(1.5, 500, 4500), 5.2, 0.22, 0.4)
add(air(1.6, 0.5, 120, 1400), 5.2, 0.28, 0.4)
add(air(0.95, 0.6), 7.05, 0.5, 0.3)

# Select, copy, paste.
add(paper(0.4, 2500, 9000), 8.02, 0.12, 0.3)
add(mouse(), 8.5, 0.75, 0.3)
add(paper(0.48, 2800, 10000), 8.51, 0.2, 0.35)
add(mouse(False), 9.0, 0.75, 0.4)
add(air(0.45, 0.6), 8.88, 0.35, 0.4)
add(paper(0.3), 9.05, 0.4, 0.4)
add(mouse(), 9.5, 0.75, 0.4)
add(mouse(False), 9.6, 0.75, 0.4)
add(key(), 9.7, 0.7, 0.3)
add(key(), 9.75, 0.9, 0.4)
add(knock(150, 40, 0.4), 9.76, 0.6, 0.4, 0.4)
add(key(False), 9.86, 0.6, 0.35)
add(air(0.4, 0.5), 10.42, 0.4, 0.4)

# Held breath, then six boxes come off.
add(air(1.45, 0.96, 120, 7000), 10.52, 0.6, room=0.3)
for i, at in enumerate((12, 12.25, 12.5, 12.75, 13, 13.5)):
    side = 0.65 if i % 2 else -0.65
    add(rip(0.22 + 0.02 * i), at - 0.02, 0.6, side * 0.3, 0.25)
    add(thud(0.6), at, 1.0, side * 0.2)
    add(knock(180 + 14 * i, 45, 0.8), at, 0.7, side * 0.3, 0.3)
    add(air(0.75, 0.3, 250, 4000), at + 0.05, 0.42, side, 0.3)
    if at < 13.4:
        tumble(at + 0.98, side, 0.28)

# The name lands under a box, and the box slides off.
add(air(0.4, 0.97, 200, 8000), 14.1, 0.7)
add(thud(1.0), 14.5, 1.25, room=0.5)
add(rip(0.42), 14.98, 0.8, 0.1, 0.3)
add(air(0.75, 0.4, 160, 4500), 15.05, 0.9, 0.3, 0.3)
tumble(15.72, 0.5, 0.7)
add(air(0.4, 0.7), 15.68, 0.5)

# The page comes apart, one sheet after another.
for i in range(4):
    add(paper(0.55, 700, 7000), 16.1 + i * 0.2, 0.5, -0.3 + i * 0.2, 0.3)
    add(knock(1300, 150, 0.8, 0.08), 17 + i * 0.22, 0.42, 0.55)
    add(paper(0.3, 2500, 9000), 17 + i * 0.22, 0.22, 0.55)
add(air(1.2, 0.5, 120, 2600), 16.0, 0.55, room=0.3)

# Four quick ones.
for i in range(4):
    add(air(0.3, 0.72, 300, 8000), 19.84 + i, 0.75, 0.6 - 0.4 * i)
    add(thud(0.6), 20.03 + i, 0.75, room=0.3)
add(rip(0.4), 20.32, 0.65, 0.2)
add(air(0.5, 0.6), 20.35, 0.6, 0.6)
add(paper(0.5, 2200, 10000), 21.2, 0.6)
for i in range(3):
    add(paper(0.2, 900, 8000), 22.22 + i * 0.12, 0.6, -0.3 + i * 0.3)
    add(knock(190 + 25 * i, 60, 0.6), 22.38 + i * 0.12, 0.45, -0.3 + i * 0.3)
add(air(0.35, 0.5, 200, 3500), 23.22, 0.7)
add(knock(240, 50, 0.9), 23.55, 0.7, room=0.3)

# The layers shut, and a camera takes the picture.
add(air(0.55, 0.92, 200, 8000), 23.98, 0.8)
add(thud(0.9), 24.5, 1.0, room=0.4)
for d, f in ((0.0, 2600), (0.018, 1500), (0.085, 1900), (0.1, 1100)):
    add(knock(f, 170, 1.2, 0.07), 24.5 + d, 0.8, 0.2, 0.3)
for i in range(8):
    add(knock(1500, 170, 0.9, 0.06), 25.1 + i * 0.075, 0.45, -0.45)
add(knock(170, 45, 0.6), 25.72, 0.6, -0.45, 0.4)

# Someone pulls at a box. It holds.
add(mouse(), 26.18, 0.75, 0.35)
for i in range(5):
    add(knock(rng.uniform(130, 175), 55, 0.7), 26.26 + i * 0.14, 0.95 - i * 0.15, 0.35, 0.25)
    add(crackle(0.09, 1800, 900, 6000), 26.24 + i * 0.14, 0.4 - i * 0.06, 0.35)
add(mouse(False), 27.05, 0.75, 0.35)
add(air(0.5, 0.4), 27.1, 0.3, 0.6)

# Close: the last box lands, slides away, then swallows the screen.
add(air(0.55, 0.75, 160, 6000), 27.92, 0.85, room=0.3)
add(thud(0.5), 28.4, 0.6, room=0.3)
for i in range(3):
    add(paper(0.34, 1500, 9000), 28.8 + i * 0.5, 0.5)
    add(knock(220, 75, 0.4), 29.05 + i * 0.5, 0.3)
add(air(0.25, 0.95), 30.75, 0.6)
add(thud(0.9), 30.98, 1.05, 0.2, 0.45)
add(rip(0.4), 31.55, 0.7, 0.2, 0.3)
add(air(0.65, 0.4), 31.6, 0.7, 0.3, 0.3)
tumble(32.25, 0.35, 0.65)
add(air(0.68, 0.9, 80, 3000), 33.2, 1.0)
add(thud(1.0)[: SR // 3] * np.linspace(1, 0, SR // 3), 33.64, 0.7)

# One small room for everything, then a soft limit.
t = span(0.9)
room = np.stack([band(hiss(0.9), 250, 6000) * np.exp(-t * 7.5) for _ in range(2)])
room /= np.sqrt((room**2).sum(axis=1, keepdims=True))
out = dry + np.stack([fftconvolve(wet[i], room[i])[: wet.shape[1]] for i in range(2)])
loud = np.sqrt(np.convolve((out**2).sum(axis=0), np.ones(4800) / 4800, "same") + 1e-9)
out = out * (loud / np.percentile(loud, 97)).clip(0.02, 4) ** -0.3
out = np.tanh(out[:, : SR * LENGTH] / np.percentile(abs(out), 99.6) * 0.8)
out[:, -1200:] *= np.linspace(1, 0, 1200)
wavfile.write(sys.argv[1], SR, (out.T * 0.5 * 32767).astype(np.int16))
