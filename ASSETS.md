# Kevin's face, voice and drawings

These files are **not** covered by the GPL license that covers the code:

- `app/face.bin`, `app/face.json`, `docs/`, `desktop/build/icon.png` (Kevin's face)
- `app/clips/`, `app/clips.json` (recordings of Kevin)
- `voice/kevin.voice` (what the app needs to talk in Kevin's voice)
- `app/lines.json`, `server/kevin.md` (Kevin's words)
- `app/d_*.png` (drawings by Bella, Christian, Kevin, Julian and Jennezza)

All rights stay with the people who are in them or made them.

Kevin said yes to all of it being in this app, including a voice that sounds like him saying things he never said. That yes is for kevinGPT and nothing else.

**You can** download them as part of kevinGPT, run kevinGPT, and share kevinGPT unchanged and for free.

**You can't**
- use Kevin's voice outside of kevinGPT, make your own copy of it, or train or tune any AI on his voice or face
- use them to pretend to be Kevin, trick anyone, or make it look like the real Kevin said something. If you share a clip, say it's kevinGPT
- put them in another project, sell them, or use them in an ad

Kevin can change his mind. If he does, these files come out of here, and we ask you to delete your copy.

# Other people's work inside the app

| What | Made by | License |
|---|---|---|
| Piper (makes the voice) | Open Home Foundation | GPL-3.0-or-later |
| "ryan" voice for Piper, trained on RyanSpeech. Changed so it also reports how long each sound lasts | Rhasspy, Rohola Zandie and others | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), so not for anything you sell |
| VoxCPM2 (makes Kevin's real voice). Downloaded from Hugging Face only if you ask for it, [converted by DennisHuang648](https://huggingface.co/DennisHuang648/VoxCPM2-GGUF) | OpenBMB | Apache 2.0 |
| llama.cpp-omni (runs VoxCPM2). A few small changes, listed in `voice/build.py` | The ggml authors, tc-mb | MIT |
| Whisper base.en (hears you) | OpenAI, converted by Systran | MIT |
| faster-whisper, CTranslate2, ONNX Runtime | Systran, OpenNMT, Microsoft | MIT |
| Creato Display font | Anugrah Pasau (Lafontype) | SIL Open Font License 1.1 |
| CMU Pronouncing Dictionary | Carnegie Mellon University | BSD |
| Electron | OpenJS Foundation | MIT |
| Weather | [Open-Meteo](https://open-meteo.com) | CC BY 4.0 |

Ollama and the AI models you pick are downloaded separately and have their own licenses.
