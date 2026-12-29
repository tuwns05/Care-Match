# Upstream MiniVision Silent-Face-Anti-Spoofing, Apache-2.0. Only fetch during build.
from hashlib import sha256
from urllib.request import urlopen
from pathlib import Path

ROOT = "https://raw.githubusercontent.com/minivision-ai/Silent-Face-Anti-Spoofing/b6d5f04ad78778917853b25c778acef6d5626d15/"
FILES = {
    "src/model_lib/MiniFASNet.py": "E498C4EC5E1DDFABA62B941A126C19D65AA564999F3309661FE43EE8BF38ACD7",
    "resources/anti_spoof_models/2.7_80x80_MiniFASNetV2.pth": "A5EB02E1843F19B5386B953CC4C9F011C3F985D0EE2BB9819EEA9A142099BEC0",
    "resources/anti_spoof_models/4_0_0_80x80_MiniFASNetV1SE.pth": "84EE1D37D96894D5E82DE5A57DF044EF80A58BE2B218B5ED7CDFD875EC2F5990",
    "LICENSE": "DAF94BF1DC9CC5700FE5AF2C7C0CBD1836E70D509ED78FD0BEBEF7432EDEE6FB",
}
for file, checksum in FILES.items():
    with urlopen(ROOT + file, timeout=60) as response:
        data = response.read()
    if sha256(data).hexdigest().upper() != checksum:
        raise ValueError(file)
    Path(Path(file).name).write_bytes(data)
