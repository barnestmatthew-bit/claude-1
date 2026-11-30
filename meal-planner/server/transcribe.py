#!/usr/bin/env python3
"""Transcribe a WAV file with faster-whisper and print the text.

    python3 transcribe.py audio.wav [model]

Install once with:  pip install faster-whisper
Models: tiny, base (default), small, medium. Bigger is slower but more accurate.
"""
import sys

from faster_whisper import WhisperModel


def main() -> None:
    wav = sys.argv[1]
    size = sys.argv[2] if len(sys.argv) > 2 else "base"
    model = WhisperModel(size, device="auto", compute_type="int8")
    segments, _info = model.transcribe(wav, vad_filter=True)
    print(" ".join(seg.text.strip() for seg in segments))


if __name__ == "__main__":
    main()
