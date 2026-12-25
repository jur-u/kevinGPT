"""Downloads the voice and the ears that kevinGPT uses, checks them, and puts them in models/.
Both are pinned to one exact version, so nobody can swap them later."""
import hashlib, os, sys, urllib.request
PIPER = 'https://huggingface.co/rhasspy/piper-voices/resolve/6f75de497640247e030d7607ac2a5fe335b6f8e9/en/en_US/ryan/medium/'
EARS = 'https://huggingface.co/Systran/faster-whisper-base.en/resolve/3d3d5dee26484f91867d81cb899cfcf72b96be6c/'
FILES = {  # where it goes: (address, sha256)
    'voice/plain.onnx': (PIPER + 'en_US-ryan-medium.onnx', '33b53106e049f68a51f014e4fa10bf5a04e0f7d6668692dc05228cc4554c1d71'),
    'voice/voice.onnx.json': (PIPER + 'en_US-ryan-medium.onnx.json', 'd29061675e660113d51f81650e922134d94cab750271f9ce2bcb05121f925a60'),
    'ears/model.bin': (EARS + 'model.bin', '2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef'),
    'ears/config.json': (EARS + 'config.json', 'f3bc3821e9fc76a27bae538e11ae5b677dcdd352b4600429ce7951d398569aeb'),
    'ears/tokenizer.json': (EARS + 'tokenizer.json', '929c5252409436dce1b38a75d1abbcb5e132d170d8e324e4e04ed915fa2d22df'),
    'ears/vocabulary.txt': (EARS + 'vocabulary.txt', 'ff77588746d3a2595d32ab5b69ffd7b95ce2441ac57533cb66fc3eb575a115cf'),
}
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'models')

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()

def main():
    for name, (url, want) in FILES.items():
        p = os.path.join(OUT, name); os.makedirs(os.path.dirname(p), exist_ok=True)
        if not os.path.exists(p) or sha(p) != want:
            print('getting', name, flush=True)
            with urllib.request.urlopen(url, timeout=120) as r, open(p, 'wb') as f:
                while b := r.read(1 << 20): f.write(b)
        got = sha(p)
        if got != want: os.remove(p); sys.exit(f'{name} is not the file we expected (sha256 {got})')
    # the voice knows how long every sound lasts but doesn't say so. this makes it say so, for his mouth
    import onnx
    m = onnx.load(os.path.join(OUT, 'voice', 'plain.onnx'))
    if '/Ceil_output_0' not in [o.name for o in m.graph.output]:
        m.graph.output.append(onnx.helper.make_tensor_value_info('/Ceil_output_0', onnx.TensorProto.FLOAT, None))
    onnx.save(m, os.path.join(OUT, 'voice', 'voice.onnx'))
    os.remove(os.path.join(OUT, 'voice', 'plain.onnx'))
    print('models ready')

if __name__ == '__main__':
    main()
