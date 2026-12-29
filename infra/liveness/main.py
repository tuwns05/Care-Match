import base64
import os
import secrets
import numpy as np
import torch
from fastapi import FastAPI, Header, HTTPException, Request
from PIL import Image
from MiniFASNet import MiniFASNetV2, MiniFASNetV1SE

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
torch.set_num_threads(1)


def load(factory, path):
    model = factory(conv6_kernel=(5, 5))
    state = torch.load(path, map_location="cpu", weights_only=True)
    model.load_state_dict({k.removeprefix("module."): v for k, v in state.items()})
    return model.eval()


models = [(2.7, load(MiniFASNetV2, "2.7_80x80_MiniFASNetV2.pth")),
          (4.0, load(MiniFASNetV1SE, "4_0_0_80x80_MiniFASNetV1SE.pth"))]


def crop(sample, factor):
    # Same decoded RGB pixels and bounding box as the identity check.
    w, h = sample["width"], sample["height"]
    if not (0 < w <= 480 and 0 < h <= 480):
        raise ValueError()
    image = Image.frombytes("RGB", (w, h), base64.b64decode(sample["rgb"], validate=True))
    x, y, fw, fh = sample["box"]
    if fw <= 0 or fh <= 0:
        raise ValueError()
    scale = min(factor, (w - 1) / fw, (h - 1) / fh)
    left = max(0, min(w - 1 - scale * fw, x + (1 - scale) * fw / 2))
    top = max(0, min(h - 1 - scale * fh, y + (1 - scale) * fh / 2))
    roi = image.crop((int(left), int(top), int(left + scale * fw) + 1, int(top + scale * fh) + 1))
    # Upstream ToTensor uses BGR float pixels in [0,255].
    pixels = np.asarray(roi.resize((80, 80), Image.Resampling.BILINEAR))
    return torch.from_numpy(pixels[:, :, ::-1].copy()).permute(2, 0, 1).float()


@torch.inference_mode()
def predict(samples):
    scores = []
    for factor, model in models:
        batch = torch.stack([crop(s, factor) for s in samples])
        scores.append(model(batch).softmax(dim=1)[:, 1])
    return torch.stack(scores).mean(dim=0).tolist()


@app.get("/health")
def health():
    return {"models": len(models)}


@app.post("/predict")
async def check(request: Request, x_internal_key: str = Header(default="")):
    key = os.getenv("INTERNAL_API_KEY")
    if not key or not secrets.compare_digest(x_internal_key, key):
        raise HTTPException(403)
    if not 0 < int(request.headers.get("content-length", "0")) <= 3000000:
        raise HTTPException(413)
    try:
        samples = await request.json()
        if not isinstance(samples, list) or len(samples) != 3:
            raise ValueError()
        return {"scores": predict(samples)}
    except (TypeError, KeyError, ValueError):
        raise HTTPException(400)
