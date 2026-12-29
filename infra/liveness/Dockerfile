FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HOME=/root/.cache/huggingface
RUN pip install --no-cache-dir torch==2.8.0+cpu --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir fastapi==0.115.12 uvicorn==0.34.2 pillow==11.3.0 numpy==2.2.6
COPY models.py .
RUN python models.py
COPY main.py .
USER 65534
RUN python -c "import main"
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8081","--no-access-log","--limit-concurrency","8"]
