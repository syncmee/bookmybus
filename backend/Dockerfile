FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m bmb
RUN mkdir -p /var/lib/bmb && chown bmb:bmb /var/lib/bmb
COPY *.py alembic.ini backend/
COPY migrations/ backend/migrations/
COPY repositories/ backend/repositories/
COPY services/ backend/services/
COPY schemas/ backend/schemas/
USER bmb
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/health/ready', timeout=3).close()"]
CMD ["python","-m","uvicorn","backend.main:app","--host","0.0.0.0","--port","8000"]
