import json
from collections.abc import AsyncIterator, Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic_ai import ModelMessage, ModelResponse, TextPart, ToolCallPart
from pydantic_ai.models.function import AgentInfo, DeltaToolCall, DeltaToolCalls, FunctionModel

from only_agent.app import create_app
from only_agent.settings import Settings

CONTENT = {
    'profile': {
        'name': "Lorenzo D'Agostino",
        'email': 'lorenzo@example.com',
        'github': 'https://github.com/llorenzinho',
    },
    'projects': [{'id': 'kargo', 'name': 'kargo-patterns', 'tags': ['Kargo', 'Argo CD']}],
    'jobs': [{'id': 'recrytera', 'company': 'Recrytera S.R.L.', 'start': '2025-04'}],
}

SCROLL_TOOL = {
    'name': 'scroll_to_section',
    'description': 'Scroll the page to a section',
    'parameters': {'type': 'object', 'properties': {'id': {'type': 'string'}}, 'required': ['id']},
}


def run_input(messages: list[dict[str, Any]], **overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        'threadId': 't1',
        'runId': 'r1',
        'state': {'section': 'top', 'lang': 'en'},
        'messages': messages,
        'tools': [SCROLL_TOOL],
        'context': [{'description': 'portfolio', 'value': json.dumps(CONTENT)}],
        'forwardedProps': {},
    }
    return body | overrides


def user(text: str, id: str = 'u1') -> dict[str, Any]:
    return {'id': id, 'role': 'user', 'content': text}


def sse_events(text: str) -> list[dict[str, Any]]:
    return [json.loads(line[6:]) for line in text.splitlines() if line.startswith('data: ')]


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        database_url=f'sqlite+aiosqlite:///{tmp_path}/t.db', widget_dir=tmp_path / 'widget', daily_token_budget=1000
    )


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings)) as c:
        yield c


def streamed(fn: Callable[[list[ModelMessage], AgentInfo], ModelResponse]) -> FunctionModel:
    """Wrap a plain FunctionModel function so it streams (the AG-UI adapter only streams)."""

    async def stream(messages: list[ModelMessage], info: AgentInfo) -> AsyncIterator[str | DeltaToolCalls]:
        for i, p in enumerate(fn(messages, info).parts):
            if isinstance(p, TextPart):
                yield p.content
            elif isinstance(p, ToolCallPart):
                yield {i: DeltaToolCall(name=p.tool_name, json_args=p.args_as_json_str(), tool_call_id=p.tool_call_id)}

    return FunctionModel(stream_function=stream)
