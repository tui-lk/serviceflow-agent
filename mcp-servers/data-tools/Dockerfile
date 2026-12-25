FROM python:3.13-slim

WORKDIR /app

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY server.py /app/server.py
COPY knowledge /app/knowledge

ENV SERVICEFLOW_MCP_HOST=0.0.0.0
ENV SERVICEFLOW_MCP_PORT=8765
EXPOSE 8765

CMD ["python", "/app/server.py"]
