import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from importlib.metadata import version
from typing import Any

from ag_ui.core import BaseEvent, RunAgentInput
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ValidationError
from pydantic_ai.ui.ag_ui import AGUIAdapter
from pydantic_ai.usage import RunUsage, UsageLimits

from . import quota
from .agent import Deps, agent
from .budget import Budget, resets_at
from .models import PageState, PortfolioContent
from .settings import Settings, get_settings


class QuotaStatus(BaseModel):
    exhausted: bool
    resets_at: datetime


def validate_input(ri: RunAgentInput, s: Settings) -> tuple[PortfolioContent, PageState]:
    """Trust boundary: everything in RunAgentInput comes from the browser."""
    if len(ri.messages) > s.max_messages:
        raise ValueError(f'Too many messages (max {s.max_messages}).')
    if len(ri.tools or []) > s.max_tools:
        raise ValueError(f'Too many tools (max {s.max_tools}).')
    for m in ri.messages:
        if m.role not in ('user', 'assistant', 'tool'):  # system/developer would rewrite the agent's instructions
            raise ValueError(f'Message role not allowed: {m.role}.')
        if m.role == 'user' and len(str(m.content)) > s.max_message_chars:
            raise ValueError(f'Message too long (max {s.max_message_chars} chars).')
    raw = next((c.value for c in ri.context or [] if c.description == 'portfolio'), '{}')
    if len(raw.encode()) > s.max_context_bytes:
        raise ValueError(f'Context too large (max {s.max_context_bytes} bytes).')
    return PortfolioContent.model_validate_json(raw), PageState.model_validate(ri.state or {})


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    budget = Budget(settings.database_url, settings.daily_token_budget)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await budget.create_tables()  # it's a sample: no migrations tool
        yield
        await budget.engine.dispose()

    app = FastAPI(title='only-agent', lifespan=lifespan)
    app.state.budget = budget

    if settings.logfire_token:
        import logfire

        logfire.configure(token=settings.logfire_token.get_secret_value(), service_name='only-agent')
        logfire.instrument_pydantic_ai()
        logfire.instrument_fastapi(app)

    if settings.allowed_origins:  # dev only; in prod goserve serves everything same-origin
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.allowed_origins,
            allow_methods=['GET', 'POST'],
            allow_headers=['content-type', 'accept'],
        )

    @app.middleware('http')
    async def widget_cache(request: Request, call_next: Any) -> Response:
        response = await call_next(request)
        if request.url.path.startswith('/widget/') and response.status_code == 200:
            response.headers['Cache-Control'] = 'public, max-age=300'
        return response

    @app.get('/healthz')
    async def healthz() -> dict[str, str]:
        return {'status': 'ok', 'version': version('only-agent')}

    @app.get('/quota')
    async def quota_status(response: Response) -> QuotaStatus:
        response.headers['Cache-Control'] = 'public, max-age=60'
        return QuotaStatus(exhausted=await budget.is_exhausted(), resets_at=resets_at())

    @app.post('/run')
    async def run(request: Request) -> Response:
        # Caps everything the client sends (history, tools, context), not just the visitor's own messages.
        if int(request.headers.get('content-length') or 0) > settings.max_body_bytes or (
            len(await request.body()) > settings.max_body_bytes
        ):
            raise HTTPException(413, f'Request too large (max {settings.max_body_bytes} bytes).')
        try:
            adapter = await AGUIAdapter[Deps, str].from_request(request, agent=agent)
            content, state = validate_input(adapter.run_input, settings)
        except ValidationError as e:
            raise HTTPException(422, e.errors(include_url=False, include_context=False, include_input=False)) from None
        except ValueError as e:
            raise HTTPException(422, str(e)) from None

        if await budget.is_exhausted():
            return adapter.streaming_response(quota.exhausted_stream(adapter.run_input, state.lang))

        usage = RunUsage()  # filled in by the run as each model request finishes
        events = adapter.run_stream(
            deps=Deps(state=state, content=content),
            model=settings.llm_model,
            usage_limits=UsageLimits(request_limit=settings.request_limit),
            timeout=settings.run_timeout_s,
            usage=usage,
        )

        async def counted() -> AsyncIterator[BaseEvent]:
            try:
                async for e in quota.guard(events, adapter.run_input, state.lang):
                    yield e
            finally:
                # Every exit spends the budget: success, error, usage limit, timeout, client gone.
                if usage.total_tokens:
                    await asyncio.shield(budget.add(usage.total_tokens))

        return adapter.streaming_response(counted())

    app.mount('/widget', StaticFiles(directory=settings.widget_dir, check_dir=False), name='widget')
    return app
