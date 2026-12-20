FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m bmb && mkdir -p /var/lib/bmb && chown bmb:bmb /var/lib/bmb
COPY *.py notifications/
USER bmb
CMD ["python","-m","notifications.consumer"]
