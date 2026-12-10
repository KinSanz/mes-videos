# syntax=docker/dockerfile:1
FROM python:3.12-slim AS build
WORKDIR /src
COPY pyproject.toml ./
COPY src ./src
# Le secret "ca" (facultatif) sert uniquement aux builds derrière un proxy TLS d'entreprise.
RUN --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi; \
    pip install --no-cache-dir --prefix=/install .

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    DATA_DIR=/data \
    CONFIG_DIR=/app/config \
    KNOWLEDGE_DIR=/app/knowledge \
    TZ=Europe/Paris
RUN useradd --create-home --uid 10001 autohunter && mkdir -p /data && chown autohunter /data
COPY --from=build /install /usr/local
COPY config /app/config
COPY knowledge /app/knowledge
WORKDIR /app
USER autohunter
VOLUME ["/data"]
HEALTHCHECK --interval=2m --timeout=10s --start-period=2m --retries=3 \
    CMD ["python", "-m", "autohunter.sante"]
CMD ["autohunter"]
