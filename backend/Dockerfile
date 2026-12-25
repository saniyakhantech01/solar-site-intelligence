FROM python:3.13-slim
WORKDIR /srv/backend
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m solar && chown solar /srv/backend
COPY app app
USER solar
CMD exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
