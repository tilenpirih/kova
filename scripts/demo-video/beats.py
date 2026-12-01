# The trailer's music edit against its cuts: beat_this finds the beats and downbeats in an audio file, each printed as
# how far it lands from the grid of a tempo (ms; + is the music after the cut). Any Python with beat_this:
#   pip install https://github.com/CPJKU/beat_this/archive/refs/heads/main.zip   (and torch)
#   python beats.py .work/stage/music-edit.wav 127
import sys

from beat_this.inference import File2Beats

audio, bpm = sys.argv[1], float(sys.argv[2])
beats, downbeats = File2Beats(checkpoint_path='final0', device='cpu', dbn=False)(audio)
beat = 60 / bpm
off = lambda t, step: (t - round(t / step) * step) * 1000
print('downbeats (bar:ms):', ' '.join(f'{round(d / (4 * beat))}:{off(d, 4 * beat):+.0f}' for d in downbeats))
miss = sorted(abs(off(b, beat)) for b in beats)
print(f'beats: median {miss[len(miss) // 2]:.0f} ms, 90% within {miss[int(len(miss) * 0.9)]:.0f} ms')
