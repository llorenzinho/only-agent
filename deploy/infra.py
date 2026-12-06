"""The only-agent stack: a private Cloud Run service, its runtime identity and its secrets."""

from collections.abc import Mapping, Sequence

import pulumi
import pulumi_gcp as gcp

PUBLIC = {'allUsers', 'allAuthenticatedUsers'}


def stack(
    *,
    region: str,
    image_ref: str,
    invokers: Sequence[str],
    secrets: Mapping[str, str],
    env: Mapping[str, str],
) -> gcp.cloudrunv2.Service:
    """`secrets` maps an app env var (GOOGLE_API_KEY) to its value; empty values are skipped."""
    if '@sha256:' not in image_ref:
        raise ValueError(f'deploy an image by digest, got {image_ref!r}')
    if not invokers or PUBLIC & set(invokers):
        raise ValueError('invokers must name the gateway, and never allUsers/allAuthenticatedUsers')

    sa = gcp.serviceaccount.Account('run', account_id='only-agent-run', display_name='only-agent Cloud Run')

    envs = [gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(name=k, value=v) for k, v in env.items()]
    for name, value in secrets.items():
        if not value:
            continue
        slug = name.lower().replace('_', '-')
        secret = gcp.secretmanager.Secret(
            slug,
            secret_id=f'only-agent-{slug}',
            replication=gcp.secretmanager.SecretReplicationArgs(auto=gcp.secretmanager.SecretReplicationAutoArgs()),
        )
        version = gcp.secretmanager.SecretVersion(slug, secret=secret.id, secret_data=pulumi.Output.secret(value))
        gcp.secretmanager.SecretIamMember(
            slug, secret_id=secret.id, role='roles/secretmanager.secretAccessor', member=sa.member
        )
        envs.append(
            gcp.cloudrunv2.ServiceTemplateContainerEnvArgs(
                name=name,
                value_source=gcp.cloudrunv2.ServiceTemplateContainerEnvValueSourceArgs(
                    secret_key_ref=gcp.cloudrunv2.ServiceTemplateContainerEnvValueSourceSecretKeyRefArgs(
                        secret=secret.secret_id, version=version.version
                    )
                ),
            )
        )

    service = gcp.cloudrunv2.Service(
        'service',
        name='only-agent',
        location=region,
        ingress='INGRESS_TRAFFIC_ALL',  # reached by the gateway over the internet; IAM keeps it private
        template=gcp.cloudrunv2.ServiceTemplateArgs(
            service_account=sa.email,
            timeout='60s',
            max_instance_request_concurrency=40,
            scaling=gcp.cloudrunv2.ServiceTemplateScalingArgs(min_instance_count=0, max_instance_count=1),
            containers=[
                gcp.cloudrunv2.ServiceTemplateContainerArgs(
                    image=image_ref,
                    ports=gcp.cloudrunv2.ServiceTemplateContainerPortsArgs(container_port=8080),
                    resources=gcp.cloudrunv2.ServiceTemplateContainerResourcesArgs(
                        limits={'cpu': '1', 'memory': '512Mi'}, cpu_idle=True
                    ),
                    envs=envs,
                    startup_probe=gcp.cloudrunv2.ServiceTemplateContainerStartupProbeArgs(
                        http_get=gcp.cloudrunv2.ServiceTemplateContainerStartupProbeHttpGetArgs(path='/healthz')
                    ),
                )
            ],
        ),
    )
    for i, member in enumerate(invokers):
        gcp.cloudrunv2.ServiceIamMember(
            f'invoker-{i}', name=service.name, location=service.location, role='roles/run.invoker', member=member
        )
    return service
