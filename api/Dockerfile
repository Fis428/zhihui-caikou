FROM python:3.13-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
ENV PHOTO_DIR=/data/photos EXPORT_DIR=/data/exports
EXPOSE 8000
# 只有 Caddy 連得到這裡，所以相信它轉來的來源 IP（登入次數限制要用）
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
