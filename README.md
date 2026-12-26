# kevinGPT

A pretty mediocre AI, based on my friend Kevin.

![Kevin on the left, a menu on the right](docs/menu.png)

He talks, listens, makes faces, does the weather, sets timers and bugs you. He is up to 10x slower than other AI. He also swears a lot, so maybe don't open him at work.

## Get him

Go to **Releases** on the right side of this page and download the file for your computer.

**Windows**
1. Open `kevinGPT-Windows.exe`.
2. If Windows says "Windows protected your PC", click **More info**, then **Run anyway**. It says that because I didn't pay for a certificate.

**Mac** (M1 or newer, macOS 14 or newer)
1. Open `kevinGPT-Mac.dmg` and drag kevinGPT into Applications.
2. Open him. Your Mac will say no the first time.
3. Go to System Settings > Privacy & Security, scroll down, and click **Open Anyway**.

Only do that with the file from this page. Each one has a `.sha256` file next to it if you want to check that nobody changed it.

## Give him a brain

The first time he opens, he asks how he should think.

- **Free.** He uses [Ollama](https://ollama.com), a free app that runs AI on your own computer. He walks you through it. The brain is about 7.5 GB, and you want 8 GB of memory at the very least, 16 GB if you want him smarter. No graphics card means slow answers.
- **Your own AI key.** Works with Anthropic or OpenAI. Better for weak computers, but they charge you for it.

## Give him his voice

He comes with a simple computer voice. In the same window you can download the real one, which sounds like Kevin and says whatever kevinGPT comes up with.

- It's a 3.6 GB download, and you need about 5 GB of free space.
- Windows needs a graphics card with at least 6 GB of memory (NVIDIA, AMD or Intel). A Mac needs 16 GB of memory.
- The app checks your computer first and tells you how fast it is.
- The free brain and his voice share your graphics card. If he gets slow, use a smaller brain.
- The first thing he says takes longer, because the voice has to load. It closes again after 15 quiet minutes.

## Use him

| Do this | He does this |
|---|---|
| Say "hey kevinGPT" or press the space bar | Listens |
| Just start typing, or click the keyboard next to the mic | Reads it and answers |
| Esc | Opens the menu |
| Click his face | Gets mad |
| Menu > settings | Pick your mic, speaker, city, brain and voice |
| Right click | Settings, full screen, quit |
| "remind me in 20 minutes to eat" | Reminds you |
| "what's the weather" | Tells you, if you gave him a city |
| "go bella mode" | Finds out what his friends think he looks like. Also christian, kevin, julian and jennezza. "Go back to normal mode" fixes him. Or pick one from the menu under **modes** |

You can rewrite who he is. Put your own `kevin.md` in his data folder (`%APPDATA%\kevinGPT` on Windows, `~/Library/Application Support/kevinGPT` on a Mac) and he reads that one instead.

## Your privacy

- What your microphone hears is turned into words on your computer. The sound never leaves it and never gets saved.
- With the free brain, your chats never leave your computer. With an AI key, they go to the company you picked.
- Your AI key is locked with your computer's own password storage.
- If you give him a city, he asks [Open-Meteo](https://open-meteo.com) for the weather there. No city, no asking.
- He has no accounts, no ads and no tracking.

More in [SECURITY.md](SECURITY.md).

## Build him yourself

You need Python 3.13 and Node 24. For his real voice you also need CMake and a C++ compiler, and on Windows the [Vulkan SDK](https://vulkan.lunarg.com). Skip `voice/build.py` and he still works, with the simple voice.

```
pip install -r requirements-build.txt
python tools/get_models.py
python voice/build.py
python tools/build_server.py
cd desktop
npm ci
npm run dist
```

The installer ends up in `dist`.

## What you can and can't do with him

The code is free under the [GPL v3](LICENSE). **Kevin isn't.** His face, his voice recordings and the drawings are of a real person, and he said yes to them being in this app, not to anything else. Don't use his voice anywhere else, don't train anything on him, and don't pretend to be him. If you post a clip, say it's kevinGPT. The full list is in [ASSETS.md](ASSETS.md).

If someone asks, he'll tell them he's an AI.
