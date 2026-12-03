#!/usr/bin/env python3
"""Transcribe a WAV file with faster-whisper and print the text.

    python3 transcribe.py audio.wav [model]

Install once with:  pip install faster-whisper
Models: tiny, base (default), small, medium. Bigger is slower but more accurate.
"""
import sys
import wave

import numpy as np
from faster_whisper import WhisperModel


def load(path):
    """The 16 kHz mono 16-bit WAV ffmpeg (or Recipe Ears) makes, as float samples. Reading it here skips
    faster-whisper's own decoder, which breaks with newer PyAV (open() got an unexpected keyword 'metadata_errors')."""
    with wave.open(path, "rb") as w:
        if w.getframerate() != 16000 or w.getnchannels() != 1 or w.getsampwidth() != 2:
            return path
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0


def main() -> None:
    wav = sys.argv[1]
    size = sys.argv[2] if len(sys.argv) > 2 else "base"
    model = WhisperModel(size, device="auto", compute_type="int8")
    segments, _info = model.transcribe(load(wav), vad_filter=True)
    print(" ".join(seg.text.strip() for seg in segments))


if __name__ == "__main__":
    main()
