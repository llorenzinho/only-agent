from datetime import date

import pytest
from fastapi.testclient import TestClient
from pydantic_ai import ModelMessage, ModelResponse, TextPart
from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.models.function import AgentInfo

from only_agent import budget as budget_mod
from only_agent.agent import agent
from only_agent.quota import JOKES

from .conftest import run_input, sse_events, streamed, user


def fail(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
    raise AssertionError('model must not be called when the budget is gone')


def test_usage_is_counted_then_jokes(client: TestClient) -> None:
    assert client.get('/quota').json()['exhausted'] is False

    def chatty(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        return ModelResponse(parts=[TextPart('word ' * 2000)])  # FunctionModel estimates usage from text

    with agent.override(model=streamed(chatty)):
        client.post('/run', json=run_input([user('hi')]))
    q = client.get('/quota')
    assert q.json()['exhausted'] is True
    assert q.headers['cache-control'] == 'public, max-age=60'

    with agent.override(model=streamed(fail)):
        ev = sse_events(client.post('/run', json=run_input([user('ciao')], state={'lang': 'it'})).text)
    assert [e['type'] for e in ev] == [
        'RUN_STARTED',
        'TEXT_MESSAGE_START',
        'TEXT_MESSAGE_CONTENT',
        'TEXT_MESSAGE_END',
        'CUSTOM',
        'RUN_FINISHED',
    ]
    assert ev[2]['delta'] in JOKES['it']
    assert ev[4]['name'] == 'quota_exhausted' and 'resets_at' in ev[4]['value']


def test_provider_429_becomes_joke(client: TestClient) -> None:
    def rate_limited(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        raise ModelHTTPError(429, 'gemini', {'error': 'RESOURCE_EXHAUSTED'})

    with agent.override(model=streamed(rate_limited)):
        ev = sse_events(client.post('/run', json=run_input([user('hi')])).text)
    kinds = [e['type'] for e in ev]
    assert 'RUN_ERROR' not in kinds and kinds[-1] == 'RUN_FINISHED'
    assert any(e['type'] == 'CUSTOM' and e['name'] == 'quota_exhausted' for e in ev)
    assert client.get('/quota').json()['exhausted'] is True


@pytest.mark.anyio
async def test_new_day_resets(settings, monkeypatch: pytest.MonkeyPatch) -> None:
    b = budget_mod.Budget(settings.database_url, limit=10)
    await b.create_tables()
    monkeypatch.setattr(budget_mod, 'today', lambda: date(2026, 1, 1))
    await b.add(6)
    await b.add(6)
    assert await b.used() == 12 and await b.is_exhausted()
    monkeypatch.setattr(budget_mod, 'today', lambda: date(2026, 1, 2))
    assert not await b.is_exhausted()
    await b.engine.dispose()


def test_widget_served_with_cache_header(client: TestClient, settings) -> None:
    (settings.widget_dir / 'v1').mkdir(parents=True)
    (settings.widget_dir / 'v1' / 'widget.js').write_text('console.log(1)')
    r = client.get('/widget/v1/widget.js')
    assert r.status_code == 200
    assert r.headers['cache-control'] == 'public, max-age=300'
