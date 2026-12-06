"""Values come from Pulumi.<stack>.yaml (gitignored) and from env set by `task deploy:*` (deploy/.env.local)."""

import os

import pulumi

from infra import stack

cfg = pulumi.Config()
service = stack(
    region=pulumi.Config('gcp').require('region'),
    image_ref=os.environ['IMAGE_REF'],
    invokers=cfg.require_object('invokers'),
    secrets={
        'GOOGLE_API_KEY': os.environ['ONLY_AGENT_GOOGLE_API_KEY'],
        'DATABASE_URL': os.environ['ONLY_AGENT_DATABASE_URL'],
        'LOGFIRE_TOKEN': os.environ.get('ONLY_AGENT_LOGFIRE_TOKEN', ''),
    },
    env={
        'LLM_MODEL': cfg.get('llmModel') or 'google:gemini-3.5-flash-lite',
        'DAILY_TOKEN_BUDGET': cfg.get('dailyTokenBudget') or '500000',
    },
)
pulumi.export('url', service.uri)
