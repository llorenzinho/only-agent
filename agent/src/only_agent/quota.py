"""What the agent says when the free tokens are gone: canned jokes, zero LLM calls."""

import random
from collections.abc import AsyncIterator
from uuid import uuid4

from ag_ui.core import (
    BaseEvent,
    CustomEvent,
    RunAgentInput,
    RunErrorEvent,
    RunFinishedEvent,
    RunStartedEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
)

from .budget import resets_at
from .models import Lang

JOKES: dict[Lang, list[str]] = {
    'en': [
        'I ran on free tokens and just spent the last one on a very fancy semicolon. '
        "I'm recharging until tomorrow. Meanwhile, Lorenzo answers emails (he's powered by coffee, not tokens).",
        'Beep boop... my daily token jar is empty. I tried asking the cloud for a loan, it said 429. '
        'Come back tomorrow, or scroll around: the portfolio works without me!',
        "Out of tokens! I'm a free-tier robot living my best minimalist life. "
        'Back after midnight UTC. Until then, the contact section is wide awake.',
        "I've talked so much today my neurons filed for overtime. Nap mode on. "
        'Try me tomorrow, or reach Lorenzo directly from the contact section.',
    ],
    'it': [
        "Andavo a token gratuiti e ho appena speso l'ultimo per un punto e virgola molto elegante. "
        'Mi ricarico fino a domani. Intanto Lorenzo risponde alle email (lui va a caffè, non a token).',
        'Bip bop... il mio salvadanaio di token è vuoto. Ho chiesto un prestito al cloud, mi ha risposto 429. '
        'Torna domani, o esplora il portfolio: funziona anche senza di me!',
        'Token finiti! Sono un robot free-tier che vive in modalità minimalista. '
        'Torno dopo la mezzanotte UTC. Nel frattempo la sezione contatti è sveglissima.',
        'Oggi ho parlato così tanto che i miei neuroni hanno chiesto gli straordinari. Pisolino in corso. '
        'Riprova domani, o scrivi a Lorenzo dalla sezione contatti.',
    ],
}


def joke_events(lang: Lang) -> list[BaseEvent]:
    mid = str(uuid4())
    return [
        TextMessageStartEvent(message_id=mid, role='assistant'),
        TextMessageContentEvent(message_id=mid, delta=random.choice(JOKES[lang])),
        TextMessageEndEvent(message_id=mid),
        CustomEvent(name='quota_exhausted', value={'resets_at': resets_at().isoformat()}),
    ]


async def exhausted_stream(run_input: RunAgentInput, lang: Lang) -> AsyncIterator[BaseEvent]:
    yield RunStartedEvent(thread_id=run_input.thread_id, run_id=run_input.run_id)
    for e in joke_events(lang):
        yield e
    yield RunFinishedEvent(thread_id=run_input.thread_id, run_id=run_input.run_id)


def is_quota_error(message: str) -> bool:
    # Provider errors only reach us as RUN_ERROR text. Match the prefix Pydantic AI's ModelHTTPError writes,
    # never a substring: the body after it can echo what the visitor typed.
    return message.startswith('status_code: 429,')


async def guard(
    events: AsyncIterator[BaseEvent],
    run_input: RunAgentInput,
    lang: Lang,
) -> AsyncIterator[BaseEvent]:
    """Pass events through, but turn a provider 429 into the joke + a clean RUN_FINISHED.

    Nothing is persisted: a 429 is often Gemini's per-minute limit, and marking the whole day as spent would let
    anyone switch the bot off for a day by flooding it. The next run simply tries again.
    """
    async for e in events:
        if isinstance(e, RunErrorEvent) and is_quota_error(e.message):
            for j in joke_events(lang):
                yield j
            yield RunFinishedEvent(thread_id=run_input.thread_id, run_id=run_input.run_id)
            return
        yield e
