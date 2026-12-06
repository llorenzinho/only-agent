import asyncio

import pulumi
import pytest


class Mocks(pulumi.runtime.Mocks):
    def new_resource(self, args: pulumi.runtime.MockResourceArgs):
        outputs = dict(args.inputs)
        if args.typ == 'gcp:serviceaccount/account:Account':
            outputs['email'] = f'{args.inputs["accountId"]}@p.iam.gserviceaccount.com'
            outputs['member'] = f'serviceAccount:{outputs["email"]}'
        if args.typ == 'gcp:secretmanager/secretVersion:SecretVersion':
            outputs['version'] = '1'
        return f'{args.name}-id', outputs

    def call(self, args: pulumi.runtime.MockCallArgs):
        return {}, None


# Python 3.14 no longer creates a loop implicitly; Pulumi's mocks expect one.
asyncio.set_event_loop(asyncio.new_event_loop())
pulumi.runtime.set_mocks(Mocks(), preview=False)

from infra import stack  # noqa: E402

DIGEST = 'europe-west1-docker.pkg.dev/p/r/only-agent@sha256:' + 'a' * 64
GATEWAY = ['serviceAccount:gateway@p.iam.gserviceaccount.com']


@pulumi.runtime.test
def test_service_runs_the_digest_with_secrets_from_secret_manager():
    service = stack(
        region='europe-west1',
        image_ref=DIGEST,
        invokers=GATEWAY,
        secrets={'GOOGLE_API_KEY': 'k', 'DATABASE_URL': 'u', 'LOGFIRE_TOKEN': ''},
        env={'LLM_MODEL': 'm'},
    )

    def check(template):
        (container,) = template['containers']
        assert container['image'] == DIGEST
        envs = {e['name']: e for e in container['envs']}
        assert envs['LLM_MODEL']['value'] == 'm'
        for name in ('GOOGLE_API_KEY', 'DATABASE_URL'):
            assert 'value' not in envs[name] or not envs[name]['value']
            assert envs[name]['value_source']['secret_key_ref']['version'] == '1'
        assert 'LOGFIRE_TOKEN' not in envs  # empty optional secret: not created

    return service.template.apply(check)


@pytest.mark.parametrize('image', ['r/only-agent:v1.0.0', 'r/only-agent:latest'])
def test_refuses_a_tag(image: str):
    with pytest.raises(ValueError, match='digest'):
        stack(region='r', image_ref=image, invokers=GATEWAY, secrets={}, env={})


@pytest.mark.parametrize('invokers', [[], ['allUsers'], [*GATEWAY, 'allAuthenticatedUsers']])
def test_refuses_public_or_missing_invokers(invokers: list[str]):
    with pytest.raises(ValueError, match='invokers'):
        stack(region='r', image_ref=DIGEST, invokers=invokers, secrets={}, env={})
