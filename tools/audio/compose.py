"""Original music + sound effects, synthesised from scratch (numpy/scipy).

Instruments: koto & shamisen (Karplus-Strong with fractional-delay allpass),
shakuhachi / fue flutes (vibrato + breath noise), taiko, shime-daiko, kane bell,
gong, crickets.  Scales: In (miyako-bushi) for the night, Yo for the festival.

python3 tools/audio/compose.py <game_dir>
"""
from __future__ import annotations

import math
import os
import subprocess
import sys
import wave

import numpy as np
from scipy.signal import lfilter

SR = 44100
rng = np.random.default_rng(7)


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12.0)


# ------------------------------------------------------------------ instruments
def karplus(freq, dur, decay=0.996, bright=0.5, amp=0.5, pluck_pos=0.18):
    n = int(dur * SR)
    P = SR / freq
    N = int(math.floor(P - 0.5 - 0.1))
    d = P - 0.5 - N
    c = (1 - d) / (1 + d)
    L = N + 1
    burst = rng.uniform(-1, 1, L)
    # soften the excitation (brightness)
    burst = lfilter([bright, 1 - bright], [1], burst)
    # pluck position comb
    k = max(1, int(L * pluck_pos))
    burst = burst - np.concatenate([np.zeros(k), burst[:-k]]) * 0.6
    x = np.zeros(n)
    x[:L] = burst
    g = decay
    a = np.zeros(N + 3)
    a[0] = 1.0
    a[1] = c
    a[N] += -g / 2 * c
    a[N + 1] += -g / 2 * (1 + c)
    a[N + 2] += -g / 2
    y = lfilter([1.0, c], a, x)
    env = np.ones(n)
    rel = int(0.03 * SR)
    env[-rel:] = np.linspace(1, 0, rel)
    return y * env * amp


def koto(m, dur, amp=0.45):
    f = mtof(m)
    y = karplus(f, dur, decay=0.9975 if f < 400 else 0.9965, bright=0.35, amp=amp)
    # slight pitch "oshide" bend feel: add a soft second detuned string
    y2 = karplus(f * 1.003, dur, decay=0.996, bright=0.25, amp=amp * 0.35, pluck_pos=0.3)
    return y + y2


def shamisen(m, dur, amp=0.42):
    f = mtof(m)
    y = karplus(f, dur, decay=0.990, bright=0.75, amp=amp, pluck_pos=0.08)
    # sawari buzz: gentle waveshaping
    y = np.tanh(y * 2.2) * 0.6 + y * 0.4
    return y


def flute(m, dur, amp=0.25, vib=0.010, breath=0.08, attack=0.07, kind="shaku"):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f0 = mtof(m)
    vib_env = np.clip((t - 0.25) / 0.4, 0, 1)
    f = f0 * (1 + vib * vib_env * np.sin(2 * np.pi * 5.2 * t))
    # little pitch scoop at the start (shakuhachi "meri")
    if kind == "shaku":
        f *= 1 - 0.02 * np.exp(-t / 0.06)
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
    if kind == "fue":
        tone = np.sin(ph) + 0.08 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)
    noise = rng.normal(0, 1, n)
    # band-pass the breath around the fundamental*2
    w = 2 * np.pi * min(0.45 * SR, f0 * 2.2) / SR
    r = 0.97
    noise = lfilter([1 - r], [1, -2 * r * math.cos(w), r * r], noise)
    noise = noise / (np.max(np.abs(noise)) + 1e-9)
    env = np.minimum(1, t / attack) * np.minimum(1, (dur - t) / 0.12)
    env = np.clip(env, 0, 1)
    chiff = np.exp(-t / 0.03) * 0.6
    out = (tone * (1 - breath) + noise * (breath + chiff)) * env * amp
    return out


def taiko(dur=0.9, amp=0.9, pitch=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = (55 + 70 * np.exp(-t / 0.05)) * pitch
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 0.32)
    thump = lfilter([0.06], [1, -0.94], rng.normal(0, 1, n)) * np.exp(-t / 0.05)
    return (body + thump * 0.6) * amp


def ka(amp=0.35):
    n = int(0.08 * SR)
    t = np.arange(n) / SR
    noise = rng.normal(0, 1, n)
    noise = noise - lfilter([0.3], [1, -0.7], noise)
    click = np.sin(2 * np.pi * 1900 * t) * np.exp(-t / 0.012)
    return (noise * 0.5 * np.exp(-t / 0.018) + click) * amp


def shime(amp=0.3):
    n = int(0.18 * SR)
    t = np.arange(n) / SR
    f = 300 + 180 * np.exp(-t / 0.02)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.06)
    noise = rng.normal(0, 1, n) * np.exp(-t / 0.015)
    return (body + noise * 0.3) * amp


def kane(amp=0.18, f0=1250.0, dur=0.35):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for ratio, a, dec in ((1.0, 1.0, 0.12), (2.76, 0.6, 0.07), (5.4, 0.35, 0.04), (8.93, 0.2, 0.025)):
        out += a * np.sin(2 * np.pi * f0 * ratio * t) * np.exp(-t / dec)
    return out * amp


def gong(amp=0.6, f0=110.0, dur=4.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for ratio, a, dec in ((1.0, 1.0, 2.5), (1.48, 0.7, 2.0), (2.1, 0.5, 1.5), (2.9, 0.4, 1.0), (3.6, 0.3, 0.8), (4.95, 0.2, 0.5)):
        wob = 1 + 0.003 * np.sin(2 * np.pi * 0.7 * t * ratio)
        out += a * np.sin(2 * np.pi * f0 * ratio * t * wob) * np.exp(-t / dec)
    att = np.minimum(1, t / 0.01)
    return out * att * amp


def bell(m, dur=1.2, amp=0.25):
    f0 = mtof(m)
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for ratio, a, dec in ((1.0, 1.0, 0.6), (2.0, 0.5, 0.35), (3.01, 0.25, 0.2), (4.2, 0.15, 0.12)):
        out += a * np.sin(2 * np.pi * f0 * ratio * t) * np.exp(-t / dec)
    return out * np.minimum(1, t / 0.004) * amp


def pad(ms, dur, amp=0.06):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for m in ms:
        f = mtof(m)
        out += np.sin(2 * np.pi * f * t + 0.3 * np.sin(2 * np.pi * 0.2 * t)) + 0.3 * np.sin(2 * np.pi * f * 2 * t)
    env = np.minimum(1, t / 1.5) * np.minimum(1, (dur - t) / 1.5)
    return out * env * amp / max(1, len(ms))


def crickets(dur, amp=0.02):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for f, rate, ph in ((4300, 3.1, 0.0), (4700, 2.3, 1.3), (3900, 3.7, 2.1)):
        chirp_env = (np.sin(2 * np.pi * rate * t + ph) > 0.6).astype(float)
        trill = 0.5 + 0.5 * np.sin(2 * np.pi * 42 * t)
        out += np.sin(2 * np.pi * f * t) * chirp_env * trill
    out = lfilter([0.2], [1, -0.8], out)
    return out * amp


# ------------------------------------------------------------------ mixing
class Mix:
    def __init__(self, seconds):
        self.n = int(seconds * SR)
        self.L = np.zeros(self.n)
        self.R = np.zeros(self.n)

    def add(self, sig, at, pan=0.0, gain=1.0):
        i = int(at * SR)
        if i >= self.n:
            return
        s = sig[: self.n - i] * gain
        lg = math.cos((pan + 1) * math.pi / 4)
        rg = math.sin((pan + 1) * math.pi / 4)
        self.L[i:i + len(s)] += s * lg
        self.R[i:i + len(s)] += s * rg

    def add_wrap(self, sig, at, pan=0.0, gain=1.0):
        """Add a sound, wrapping its tail to the start (seamless loops)."""
        i = int(at * SR) % self.n
        s = sig * gain
        lg = math.cos((pan + 1) * math.pi / 4)
        rg = math.sin((pan + 1) * math.pi / 4)
        end = i + len(s)
        if end <= self.n:
            self.L[i:end] += s * lg
            self.R[i:end] += s * rg
        else:
            k = self.n - i
            self.L[i:] += s[:k] * lg
            self.R[i:] += s[:k] * rg
            rest = s[k:][: self.n]
            self.L[:len(rest)] += rest * lg
            self.R[:len(rest)] += rest * rg

    def reverb(self, wet=0.25, room=0.82):
        def rev(x):
            out = np.zeros_like(x)
            for d, g in ((1557, room), (1617, room - 0.01), (1491, room - 0.02), (1422, room - 0.015)):
                a = np.zeros(d + 1)
                a[0] = 1
                a[d] = -g
                out += lfilter([1], a, x)
            out /= 4
            for d, g in ((225, 0.5), (556, 0.5)):
                b = np.zeros(d + 1)
                b[0] = -g
                b[d] = 1
                a = np.zeros(d + 1)
                a[0] = 1
                a[d] = -g
                out = lfilter(b, a, out)
            return out
        # wrap reverb tail for loops: process twice the buffer
        for ch in ("L", "R"):
            x = getattr(self, ch)
            y = rev(np.concatenate([x, x]))[self.n:]
            setattr(self, ch, x * (1 - wet * 0.5) + y * wet)

    def master(self, peak=0.89):
        m = max(np.max(np.abs(self.L)), np.max(np.abs(self.R)), 1e-9)
        self.L = np.tanh(self.L / m * 1.1) * peak
        self.R = np.tanh(self.R / m * 1.1) * peak
        return np.stack([self.L, self.R], axis=1)


def write_wav(path, data, stereo=True):
    data = np.clip(data, -1, 1)
    pcm = (data * 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(2 if stereo else 1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def to_ogg(wav_path, ogg_path, q=4):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-c:a", "libvorbis", "-q:a", str(q), ogg_path], check=True)
    os.remove(wav_path)


# ------------------------------------------------------------------ pieces
IN_D = [50, 51, 55, 57, 58, 62, 63, 67, 69, 70, 74, 75, 79, 81, 82]  # D In scale


def village_theme():
    bpm = 72
    beat = 60 / bpm
    bars = 32
    total = bars * 4 * beat
    mx = Mix(total)
    # shakuhachi melody (note, beats); None = rest
    A = [(69, 3), (70, 1), (69, 2), (67, 2), (63, 2), (62, 1), (63, 1), (62, 4)]
    B = [(74, 3), (75, 1), (74, 2), (69, 2), (70, 2), (69, 1), (67, 1), (69, 4)]
    Cc = [(67, 2), (69, 2), (70, 3), (69, 1), (67, 2), (63, 2), (67, 4)]
    D = [(69, 2), (74, 2), (75, 2), (74, 1), (69, 1), (70, 2), (67, 1), (63, 1), (62, 4)]
    E = [(None, 4), (74, 2), (75, 1), (77 - 2, 1), (74, 4), (69, 2), (70, 2), (69, 4)]
    F = [(70, 2), (69, 2), (67, 2), (63, 2), (62, 3), (63, 1), (62, 4)]
    melody = A + B + Cc + D + [(None, 16)] + E + F + A + D
    t = 0.0
    for m, b in melody:
        if m is not None:
            mx.add(flute(m, b * beat * 0.98, amp=0.2), t, pan=0.15)
        t += b * beat
    # koto arpeggios (8th notes), chord roots every 2 bars
    prog = [(50, 57), (55, 62), (51, 58), (50, 57), (55, 62), (58, 63), (57, 62), (50, 57)]
    pats = [[0, 1, 2, 3, 2, 1, 2, 1], [0, 2, 1, 3, 1, 2, 3, 2]]
    for bar in range(bars):
        root, fifth = prog[(bar // 2) % len(prog)]
        tones = [root, fifth, root + 12, fifth + 12 if fifth + 12 in IN_D else root + 13]
        pat = pats[bar % 2]
        for i, k in enumerate(pat):
            at = (bar * 4 + i * 0.5) * beat
            vel = 0.30 if i % 2 == 0 else 0.22
            if bar >= 8 or i % 2 == 0:
                mx.add_wrap(koto(tones[k], 1.6, amp=vel), at, pan=-0.3)
        # low drone pluck each 2 bars
        if bar % 2 == 0:
            mx.add_wrap(koto(root - 12, 3.0, amp=0.35), bar * 4 * beat, pan=-0.1)
        # soft taiko heartbeat
        if bar % 2 == 0 and bar >= 4:
            mx.add_wrap(taiko(1.0, amp=0.35, pitch=0.9), bar * 4 * beat, pan=0.0)
        if bar % 4 == 3 and bar >= 8:
            mx.add_wrap(taiko(0.6, amp=0.22, pitch=1.2), (bar * 4 + 3.5) * beat, pan=0.1)
    # pad + crickets
    for seg in range(bars // 4):
        root, fifth = prog[(seg * 2) % len(prog)]
        mx.add_wrap(pad([root + 12, fifth + 12], 4 * 4 * beat + 1.5, amp=0.05), seg * 16 * beat - 0.75)
    cr = crickets(total, amp=0.012)
    mx.L += cr
    mx.R += np.roll(cr, 3000)
    mx.reverb(wet=0.32, room=0.84)
    return mx.master(0.8)


def festival_theme():
    bpm = 116
    beat = 60 / bpm
    bars = 32
    total = bars * 4 * beat
    mx = Mix(total)
    # Yo scale on G: G A C D E
    P1 = [(74, 1), (76, 1), (79, 1), (76, 1), (74, 1), (72, 1), (69, 2), (72, 1), (74, 1), (76, 1), (79, 1), (81, 2), (79, 2)]
    P2 = [(76, 1), (79, 1), (81, 1), (79, 1), (76, 1), (74, 1), (72, 2), (74, 1), (76, 0.5), (74, 0.5), (72, 1), (69, 1), (67, 4)]
    P3 = [(79, 1.5), (81, 0.5), (84, 1), (81, 1), (79, 1), (76, 1), (79, 2), (81, 1), (79, 1), (76, 1), (74, 1), (76, 4)]
    P4 = [(72, 1), (74, 1), (76, 1), (79, 1), (81, 1), (79, 1), (76, 1), (74, 1), (72, 1), (74, 1), (69, 1), (72, 1), (67, 4)]
    melody = P1 + P2 + P3 + P4 + P1 + P2 + P3 + P4
    t = 0.0
    for m, b in melody:
        mx.add(flute(m + 12, b * beat * 0.92, amp=0.13, vib=0.006, breath=0.12, attack=0.02, kind="fue"), t, pan=0.2)
        t += b * beat
    prog = [55, 55, 60, 62, 55, 64, 60, 55]
    for bar in range(bars):
        root = prog[bar % len(prog)]
        b0 = bar * 4 * beat
        # taiko: don . don don | . don . don
        for (bt, a) in ((0, 0.9), (1.5, 0.5), (2, 0.8), (3, 0.6)):
            mx.add_wrap(taiko(0.8, amp=a * 0.75), b0 + bt * beat, pan=-0.05)
        for bt in (0.5, 2.5, 3.5):
            mx.add_wrap(ka(0.28), b0 + bt * beat, pan=0.35)
        for i in range(8):
            mx.add_wrap(shime(0.16 if i % 2 else 0.24), b0 + i * 0.5 * beat, pan=-0.4)
        for i in range(16):
            if i % 4 in (0, 2, 3):
                mx.add_wrap(kane(0.07 if i % 4 else 0.11), b0 + i * 0.25 * beat, pan=0.5)
        # shamisen chords on the off-beats
        for bt in (0.5, 1.5, 2.5, 3.5):
            for k, iv in enumerate((0, 7, 12)):
                mx.add_wrap(shamisen(root + iv - 12, 0.5, amp=0.12), b0 + bt * beat + k * 0.012, pan=-0.25)
        if bar % 8 == 7:
            for i in range(4):
                mx.add_wrap(taiko(0.5, amp=0.5, pitch=1.3), b0 + (2 + i * 0.5) * beat, pan=0.0)
    # hand claps / kakegoe-like accents
    for bar in range(0, bars, 4):
        mx.add_wrap(kane(0.15, f0=900, dur=0.5), bar * 4 * beat, pan=-0.6)
    mx.reverb(wet=0.18, room=0.78)
    return mx.master(0.85)


def title_theme():
    bpm = 60
    beat = 60 / bpm
    bars = 16
    total = bars * 4 * beat
    mx = Mix(total)
    mel = [(None, 4), (74, 3), (75, 1), (74, 4), (69, 2), (70, 2), (69, 8), (None, 4),
           (67, 2), (69, 2), (70, 3), (69, 1), (67, 4), (63, 2), (62, 2), (62, 8)]
    t = 0.0
    for m, b in mel:
        if m is not None:
            mx.add(flute(m, b * beat * 0.97, amp=0.18, vib=0.013), t, pan=0.1)
        t += b * beat
    prog = [(50, 57), (51, 58), (55, 62), (50, 57)]
    for bar in range(bars):
        root, fifth = prog[(bar // 4) % 4]
        for i, k in enumerate([root, fifth, root + 12, fifth + 12 if bar % 2 == 0 else root + 13]):
            mx.add_wrap(koto(k, 2.2, amp=0.26 if i == 0 else 0.18), (bar * 4 + i) * beat, pan=-0.3)
        if bar % 4 == 0:
            mx.add_wrap(pad([root + 12, fifth + 12, root + 24], 4 * 4 * beat + 2, amp=0.06), bar * 4 * beat - 1)
    cr = crickets(total, amp=0.01)
    mx.L += cr
    mx.R += np.roll(cr, 2000)
    mx.reverb(wet=0.38, room=0.86)
    return mx.master(0.8)


def journey_theme():
    """Travel theme for the global map: bright Yo scale, walking tempo."""
    bpm = 100
    beat = 60 / bpm
    bars = 32
    total = bars * 4 * beat
    mx = Mix(total)
    # Yo scale on D: D E G A B
    A1 = [(74, 1.5), (76, 0.5), (79, 1), (81, 1), (83, 2), (81, 1), (79, 1), (76, 2), (74, 1), (76, 1), (79, 4)]
    A2 = [(74, 1.5), (76, 0.5), (79, 1), (81, 1), (83, 2), (86, 1), (83, 1), (81, 2), (79, 1), (76, 1), (74, 4)]
    B1 = [(81, 2), (83, 1), (86, 1), (88, 2), (86, 2), (83, 1), (81, 1), (79, 1), (81, 1), (83, 4)]
    B2 = [(86, 1), (83, 1), (81, 1), (79, 1), (76, 2), (79, 2), (81, 1), (79, 1), (76, 1), (74, 1), (74, 4)]
    mel = A1 + A2 + B1 + B2 + A1 + A2 + B1 + B2
    t = 0.0
    for m, b in mel:
        mx.add(flute(m, b * beat * 0.94, amp=0.15, vib=0.008, breath=0.1, attack=0.03, kind="fue"), t, pan=0.18)
        t += b * beat
    prog = [62, 67, 69, 62, 71, 67, 69, 62]
    for bar in range(bars):
        root = prog[bar % len(prog)]
        b0 = bar * 4 * beat
        arp = [root - 12, root - 5, root, root + 2, root + 5, root, root - 5, root + 2]
        for i, m in enumerate(arp):
            mx.add_wrap(koto(m, 1.2, amp=0.2 if i % 2 == 0 else 0.15), b0 + i * 0.5 * beat, pan=-0.3)
        mx.add_wrap(taiko(0.7, amp=0.42, pitch=1.0), b0, pan=0.0)
        mx.add_wrap(taiko(0.5, amp=0.28, pitch=1.15), b0 + 2.5 * beat, pan=0.0)
        for bt in (1, 3):
            mx.add_wrap(shime(0.14), b0 + bt * beat, pan=-0.4)
        for bt in (0.5, 1.5, 2.5, 3.5):
            mx.add_wrap(ka(0.12), b0 + bt * beat, pan=0.4)
        if bar % 4 == 0:
            mx.add_wrap(pad([root, root + 7, root + 12], 4 * 4 * beat + 1.5, amp=0.05), b0 - 0.5)
    mx.reverb(wet=0.22, room=0.8)
    return mx.master(0.82)


# ------------------------------------------------------------------ sfx
def sfx_all():
    out = {}

    def norm(x, peak=0.85):
        return x / (np.max(np.abs(x)) + 1e-9) * peak

    n = int(0.07 * SR)
    t = np.arange(n) / SR
    step = lfilter([0.25], [1, -0.75], rng.normal(0, 1, n)) * np.exp(-t / 0.012)
    out["step"] = norm(step, 0.5)
    n = int(0.045 * SR)
    t = np.arange(n) / SR
    out["blip"] = norm(np.sign(np.sin(2 * np.pi * 880 * t)) * 0.3 * np.exp(-t / 0.02) + np.sin(2 * np.pi * 1320 * t) * np.exp(-t / 0.015), 0.4)
    j = np.zeros(int(1.6 * SR))
    for i, m in enumerate([62, 67, 69, 74, 79]):
        s = koto(m, 1.2, amp=0.5)
        k = int(i * 0.09 * SR)
        j[k:k + len(s)] += s[: len(j) - k]
    j[: len(bell(86, 1.0))] += 0
    out["jingle"] = norm(j, 0.8)
    pk = np.zeros(int(0.9 * SR))
    b1 = bell(81, 0.8, 0.5)
    b2 = bell(86, 0.8, 0.5)
    pk[: len(b1)] += b1
    pk[int(0.09 * SR): int(0.09 * SR) + len(b2)] += b2[: len(pk) - int(0.09 * SR)]
    out["pickup"] = norm(pk, 0.7)
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    out["swap"] = norm(np.sin(2 * np.pi * (600 + 900 * t / 0.12) * t) * np.exp(-t / 0.05), 0.4)
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    wn = rng.normal(0, 1, n)
    sweep = np.zeros(n)
    y1 = y2 = 0.0
    for i in range(n):
        f = 900 + 3500 * (i / n)
        w = 2 * math.pi * f / SR
        r = 0.92
        y = (1 - r) * wn[i] + 2 * r * math.cos(w) * y1 - r * r * y2
        y2, y1 = y1, y
        sweep[i] = y
    out["throw"] = norm(sweep * np.sin(np.pi * t / 0.22), 0.6)
    n = int(0.25 * SR)
    t = np.arange(n) / SR
    thunk = np.sin(2 * np.pi * (180 - 80 * t / 0.25) * t) * np.exp(-t / 0.05) + rng.normal(0, 1, n) * np.exp(-t / 0.006) * 0.5
    out["thunk"] = norm(thunk, 0.8)
    out["tink"] = norm(kane(0.5, f0=2400, dur=0.25), 0.5)
    n = int(0.6 * SR)
    t = np.arange(n) / SR
    fire = lfilter([0.1], [1, -0.9], rng.normal(0, 1, n)) * np.sin(np.pi * np.minimum(1, t / 0.6)) ** 0.5 * np.exp(-t / 0.35)
    crack = (rng.random(n) > 0.995) * rng.normal(0, 1, n) * 0.8
    out["fire"] = norm(fire + crack * np.exp(-t / 0.4), 0.8)
    n = int(0.4 * SR)
    t = np.arange(n) / SR
    out["fizzle"] = norm(lfilter([0.5], [1, -0.3], rng.normal(0, 1, n)) * np.exp(-t / 0.12) * 0.5, 0.45)
    n = int(1.2 * SR)
    t = np.arange(n) / SR
    whoomp = lfilter([0.05], [1, -0.95], rng.normal(0, 1, n)) * np.exp(-t / 0.25) * 3
    ig = whoomp
    b = bell(79, 1.1, 0.3)
    ig[int(0.08 * SR): int(0.08 * SR) + len(b)] += b[: n - int(0.08 * SR)]
    out["ignite"] = norm(ig, 0.85)
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    puff = lfilter([0.15], [1, -0.85], rng.normal(0, 1, n)) * (t / 0.02).clip(0, 1) * np.exp(-t / 0.08)
    out["dash"] = norm(puff, 0.7)
    # meow: pitch glide + vowel-ish formants
    n = int(0.55 * SR)
    t = np.arange(n) / SR
    f0 = 620 + 220 * np.sin(np.pi * t / 0.55) - 200 * (t / 0.55)
    ph = 2 * np.pi * np.cumsum(f0) / SR
    src = sum(np.sin(k * ph) / k for k in range(1, 12))
    form = np.zeros(n)
    for fc, bw in ((900, 0.96), (1700, 0.95), (2900, 0.94)):
        w = 2 * math.pi * fc / SR
        form += lfilter([1 - bw], [1, -2 * bw * math.cos(w), bw * bw], src)
    env = np.minimum(1, t / 0.05) * np.minimum(1, (0.55 - t) / 0.15)
    out["meow"] = norm(form * env, 0.6)
    out["gong"] = norm(gong(0.7, 98.0, 3.5), 0.8)
    n = int(1.6 * SR)
    t = np.arange(n) / SR
    boom = lfilter([0.04], [1, -0.97], rng.normal(0, 1, n)) * np.exp(-t / 0.3) * 4
    crackle = (rng.random(n) > 0.985) * rng.normal(0, 1, n) * np.exp(-((t - 0.6) / 0.4) ** 2) * 0.5
    out["boom"] = norm(boom + crackle, 0.9)
    n = int(0.75 * SR)
    t = np.arange(n) / SR
    fw = 1200 + 1800 * t / 0.75
    out["whistle"] = norm(np.sin(2 * np.pi * np.cumsum(fw) / SR) * np.minimum(1, t / 0.05) * np.exp(-t / 0.6) * 0.5
                          + rng.normal(0, 1, n) * 0.05 * np.exp(-t / 0.5), 0.4)
    return out


def main(game_dir, only=None):
    mdir = os.path.join(game_dir, "assets", "audio", "music")
    sdir = os.path.join(game_dir, "assets", "audio", "sfx")
    os.makedirs(mdir, exist_ok=True)
    os.makedirs(sdir, exist_ok=True)
    for name, fn in (("village", village_theme), ("festival", festival_theme), ("title", title_theme), ("journey", journey_theme)):
        if only and name not in only:
            continue
        data = fn()
        wav = os.path.join(mdir, name + ".wav")
        write_wav(wav, data)
        to_ogg(wav, os.path.join(mdir, name + ".ogg"), q=4)
        print("music", name, round(len(data) / SR, 1), "s")
    if only:
        return
    for name, sig in sfx_all().items():
        write_wav(os.path.join(sdir, name + ".wav"), sig, stereo=False)
    print("sfx ok")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "..", "game"),
         sys.argv[2:] or None)
