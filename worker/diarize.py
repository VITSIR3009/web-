"""Produce exclusive speaker turns from a mono PCM WAV file."""

import json
import os
import sys
import wave
from pathlib import Path

import torch
from pyannote.audio import Pipeline

with wave.open(sys.argv[1], "rb") as audio:
    if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1, 2, 16000):
        raise ValueError("Expected 16 kHz, 16-bit mono PCM")
    samples = bytearray(audio.readframes(audio.getnframes()))

signal = torch.frombuffer(samples, dtype=torch.int16).to(torch.float32)
signal.div_(32768)
pipeline = Pipeline.from_pretrained(
    "pyannote/speaker-diarization-community-1",
    token=os.environ["HUGGINGFACE_TOKEN"],
)
device = "cuda" if torch.cuda.is_available() else "cpu"
pipeline.to(torch.device(device))
result = pipeline({"waveform": signal.unsqueeze(0), "sample_rate": 16000})
turns = [
    {"start": turn.start, "end": turn.end, "speaker": speaker}
    for turn, speaker in result.exclusive_speaker_diarization
]
Path(sys.argv[2]).write_text(json.dumps(turns), encoding="utf-8")
