"""Packs his server, face, voice and ears into dist-server/kevin-server, so nobody needs Python installed."""
import os, PyInstaller.__main__ as P
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(R)
a = ['server/server.py', '--name', 'kevin-server', '--noconfirm', '--clean', '--distpath', 'dist-server', '--workpath', 'build-server', '--specpath', 'build-server', '--paths', 'server',
     '--collect-all', 'piper_tts', '--collect-data', 'faster_whisper', '--collect-binaries', 'ctranslate2', '--collect-binaries', 'onnxruntime', '--collect-data', 'certifi']
for x in ('app', 'models'): a += ['--add-data', os.path.join(R, x) + os.pathsep + x]
a += ['--add-data', os.path.join(R, 'server', 'kevin.md') + os.pathsep + 'server']
for x in ('piper_tts.train', 'onnx', 'hf_xet', 'tkinter', 'matplotlib', 'torch', 'PyInstaller', 'PIL', 'scipy', 'sympy', 'pytest'): a += ['--exclude-module', x]
P.run(a)
