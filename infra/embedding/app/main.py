from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import List

app = FastAPI(
    title="Care Platform - Self-Hosted Embedding Service",
    description="Dịch vụ nhúng văn bản đa ngôn ngữ tự host (không ghi log nội dung yêu cầu)",
    version="0.1.0",
)


class EmbedRequest(BaseModel):
    texts: List[str]


@app.get("/health")
async def health():
    return {"status": "ok", "service": "embedding-service"}


@app.post("/embed")
async def embed(_req: EmbedRequest):
    # Lưu ý: tuyệt đối không log thân yêu cầu (_req.texts) vì chứa mô tả triệu chứng y tế nhạy cảm.
    return JSONResponse(
        status_code=501,
        content={
            "statusCode": 501,
            "code": "NOT_IMPLEMENTED",
            "message": "Chức năng nhúng văn bản chưa được cài đặt ở giai đoạn 0",
            "details": [],
        },
    )
