# syntax=docker/dockerfile:1

# 1. Widget bundle -> /src/agent/static/widget/v1/widget.js (Vite outDir)
FROM node:26-slim AS widget
RUN npm install -g pnpm@11.5.2
WORKDIR /src/widget
COPY widget/package.json widget/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY widget/ ./
RUN pnpm build

# 2. Python environment (no dev deps, project installed non-editable)
FROM python:3.14-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.13 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY agent/pyproject.toml agent/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY agent/src ./src
RUN uv sync --frozen --no-dev --no-editable

# 3. Runtime
FROM python:3.14-slim AS runtime
RUN useradd --system --uid 10001 app
WORKDIR /app
COPY --from=build /app/.venv ./.venv
COPY --from=widget /src/agent/static/widget ./static/widget
USER 10001
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn only_agent.app:create_app --factory --host 0.0.0.0 --port ${PORT:-8080}"]
