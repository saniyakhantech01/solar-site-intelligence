FROM python:3.13-slim
WORKDIR /srv/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m solar && chown solar /srv/backend
COPY backend/app app
COPY frontend/public/demo.json /srv/frontend/public/demo.json
USER solar
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
