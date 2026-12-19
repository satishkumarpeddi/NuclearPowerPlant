#!/usr/bin/env python3
"""Align narration lines to a voice file by silence gaps + dynamic programming.
usage: python3 scripts/align_voice.py audio.wav voiceover_script_te.txt assets/audio/voice_alignment.json
Boundaries are inferred from silence, NOT from a transcript."""
import sys, wave, json, math, re
import numpy as np
wav, txt, out = sys.argv[1:4]
w = wave.open(wav); sr = w.getframerate(); ch = w.getnchannels()
x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64)
if ch > 1: x = x.reshape(-1, ch).mean(1)
L = len(x)/sr
hop = int(sr*0.01); n = len(x)//hop
rms = np.sqrt((x[:n*hop].reshape(n, hop)**2).mean(1))
thr = max(0.02*rms.max(), 50); sil = rms < thr
runs = []; i = 0
while i < n:
    if sil[i]:
        j = i
        while j < n and sil[j]: j += 1
        runs.append((i*0.01, j*0.01)); i = j
    else: i += 1
sp0 = 0.0; sp1 = L
if runs and runs[0][0] < 0.01: sp0 = runs[0][1]
if runs and runs[-1][1] > L-0.02: sp1 = runs[-1][0]
inner = [r for r in runs if r[0] > sp0+0.01 and r[1] < sp1-0.01 and r[1]-r[0] >= 0.25]
lines = [l.strip() for l in open(txt, encoding='utf8') if l.strip()]
N = len(lines)
def wt(s): return sum(1 for c in s if '\u0c00' <= c <= '\u0c7f' and c not in '\u0c4d') + 3*sum(c.isdigit() for c in s) + 0.5*len(re.findall(r'[A-Za-z]', s))
W = [wt(s) for s in lines]
spw = (sp1-sp0)/sum(W)
M = len(inner)
# dp[k][m]: first k sentences end at break m (m=-1 start)
INF = 1e18
cut = [sp0] + [(a+b)/2 for a, b in inner] + [sp1]   # cut[0]=start, cut[m+1]=break m
dp = [[INF]*(M+2) for _ in range(N+1)]; bk = [[-1]*(M+2) for _ in range(N+1)]
dp[0][0] = 0
for k in range(1, N+1):
    for m in range(1, M+2):
        if k == N and m != M+1: continue
        if k < N and m == M+1: continue
        for p in range(0, m):
            if dp[k-1][p] >= INF: continue
            act = cut[m]-cut[p]; pred = W[k-1]*spw
            if act <= 0.2: continue
            c = math.log(act/pred)**2
            if 1 <= m <= M: c -= 0.15*min(inner[m-1][1]-inner[m-1][0], 1.5)
            if dp[k-1][p]+c < dp[k][m]: dp[k][m] = dp[k-1][p]+c; bk[k][m] = p
m = M+1; idx = [m]
for k in range(N, 0, -1):
    m = bk[k][m]; idx.append(m)
idx = idx[::-1]
sents = []
for k in range(N):
    a, b = idx[k], idx[k+1]
    t0 = sp0 if a == 0 else inner[a-1][1]
    t1 = sp1 if b == M+1 else inner[b-1][0]
    sents.append(dict(i=k, t0=round(t0, 3), t1=round(t1, 3)))
    print(f"{k:2d} {t0:7.2f}-{t1:7.2f} dur {t1-t0:5.2f} ratio {(t1-t0)/(W[k]*spw):.2f}  {lines[k][:28]}")
json.dump(dict(length=L, sample_rate=sr, channels=ch, speech_start=sp0, speech_end=sp1, sentences=sents,
               pauses=[[round(a, 3), round(b, 3)] for a, b in runs if b-a >= 0.2]), open(out, 'w'), indent=1)
