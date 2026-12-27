# backend/Dockerfile — referensi (belum diuji)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Salin definisi dependensi lebih dulu agar layer pip ter-cache
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Salin kode aplikasi (tanpa .venv/.env/cache berkat .dockerignore)
COPY . .

# Folder upload dibuat di dalam image; ditimpa bind mount saat runtime
RUN mkdir -p /app/uploads

EXPOSE 8000

# 1 worker untuk MVP; di dalam kontainer harus bind 0.0.0.0
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
