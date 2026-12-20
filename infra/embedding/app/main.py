from contextlib import asynccontextmanager
import os
import threading
from typing import List, Literal, Optional

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

MODEL_NAME = os.getenv("EMBEDDING_MODEL", "intfloat/multilingual-e5-small")

_model = None
_model_dimension: Optional[int] = None
_model_lock = threading.Lock()
_load_error: Optional[str] = None


def _get_model():
    """Thread-safe lazy singleton loader for the embedding model."""
    global _model, _model_dimension, _load_error
    if _model is not None:
        return _model

    with _model_lock:
        if _model is not None:
            return _model
        try:
            from sentence_transformers import SentenceTransformer

            loaded = SentenceTransformer(MODEL_NAME)
            _model_dimension = loaded.get_sentence_embedding_dimension()
            _model = loaded
            _load_error = None
            return _model
        except Exception as exc:  # pragma: no cover - runtime model load guard
            _load_error = str(exc)
            raise


def _preload_model_background() -> None:
    try:
        _get_model()
    except Exception:
        # Error is recorded in _load_error and surfaced by /health and /embed.
        pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Preload in background so uvicorn binds :8080 immediately while downloading on first boot.
    thread = threading.Thread(target=_preload_model_background, daemon=True)
    thread.start()
    yield


app = FastAPI(
    title="Care Platform - Self-Hosted Embedding Service",
    description="Dịch vụ nhúng văn bản đa ngôn ngữ tự host (không ghi log nội dung yêu cầu)",
    version="0.2.0",
    lifespan=lifespan,
)


class EmbedRequest(BaseModel):
    texts: List[str] = Field(..., min_length=1, max_length=128)
    input_type: Literal["query", "passage"] = "passage"


def _prepare_texts(texts: List[str], input_type: str) -> List[str]:
    # E5 models require "query: " / "passage: " prefixes; other models (e.g. bge-m3) do not.
    if "e5" in MODEL_NAME.lower():
        prefix = "query: " if input_type == "query" else "passage: "
        return [f"{prefix}{t}" for t in texts]
    return texts


def _encode(texts: List[str], input_type: str) -> List[List[float]]:
    model = _get_model()
    prepared = _prepare_texts(texts, input_type)
    vectors = model.encode(prepared, normalize_embeddings=True, show_progress_bar=False)
    return [vec.tolist() for vec in vectors]


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "embedding-service",
        "model": MODEL_NAME,
        "modelLoaded": _model is not None,
        "dimension": _model_dimension,
        "loadError": _load_error,
    }


@app.post("/embed")
async def embed(req: EmbedRequest):
    # Tuyệt đối không log req.texts vì có thể chứa mô tả triệu chứng y tế nhạy cảm.
    cleaned = [t.strip() for t in req.texts]
    if any(not t for t in cleaned):
        return JSONResponse(
            status_code=400,
            content={
                "statusCode": 400,
                "code": "INVALID_EMBEDDING_INPUT",
                "message": "Mỗi chuỗi cần nhúng không được để trống",
                "details": [],
            },
        )

    try:
        vectors = await run_in_threadpool(_encode, cleaned, req.input_type)
    except Exception:
        return JSONResponse(
            status_code=503,
            content={
                "statusCode": 503,
                "code": "EMBEDDING_MODEL_UNAVAILABLE",
                "message": "Model nhúng văn bản hiện chưa sẵn sàng",
                "details": [],
            },
        )

    return {
        "vectors": vectors,
        "dimension": len(vectors[0]) if vectors else (_model_dimension or 0),
        "model": MODEL_NAME,
    }
