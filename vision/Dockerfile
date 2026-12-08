FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY vision/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && mkdir /snapshots && chown nobody /snapshots
ADD --checksum=sha256:427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7 https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_tiny.onnx /app/models/yolox_tiny.onnx
RUN chmod 0644 /app/models/yolox_tiny.onnx
COPY libs/motionkit ./src/motionkit
COPY vision/src ./src
ENV PYTHONPATH=/app/src
USER nobody
CMD ["python", "-m", "vision"]
