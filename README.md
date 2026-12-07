# only-agent

A chat agent you embed in a single-page app with one `<script>` tag. It talks to the page through the [AG-UI protocol](https://docs.ag-ui.com).

- **Agent:** Python, [Pydantic AI](https://ai.pydantic.dev) behind FastAPI. Gemini free tier by default; any Pydantic AI model string works.
- **Widget:** React in a Shadow DOM custom element, shipped as one IIFE file. The agent service also serves the widget, so it doubles as its CDN.
- **Talking to the page:** the agent calls tools the page registers (scroll, switch language, open a link after the visitor allows it). It also reads the page's state and context, and pushes state back.
- **Free tier, on purpose:** a global daily token budget stops spending. When the budget is gone, the agent answers with a joke and the bubble shows a sleepy robot.

```
host page ──<script src=…/widget/v1/widget.js>──► widget (Shadow DOM)
   ▲  window.onlyAgent.register({tools, getState, onState, context})
   │                                   │ POST /run  (AG-UI RunAgentInput)
   │ frontend tool calls, STATE_SNAPSHOT ◄──── SSE ──── agent (FastAPI + Pydantic AI)
```

## Local development

Needs [mise](https://mise.jdx.dev). It installs python, uv, node, pnpm, task, pulumi and gitleaks at pinned versions.

```sh
task setup                         # tools + dependencies
cp agent/.env.example agent/.env   # add a free key from https://aistudio.google.com/apikey
task dev                           # agent on :8000, playground page on :5174
task check                         # lint, typecheck, test, build (agent, widget, deploy)
```

## Embedding

```html
<!-- async: a cold agent never blocks the page. -->
<script async src="https://your-host/agent/widget/v1/widget.js"></script>
```

The widget derives the agent URL from its own `src`: it strips `/widget/v1/widget.js`. Your app then registers the page with `window.onlyAgent.register(host)`, which returns an unregister function. The script is async, so if `window.onlyAgent` is still missing when your app starts, register on the `only-agent:ready` window event. `widget/src/host.ts` has the types, and `widget/src/playground.ts` is a working example.

`v1` changes only with breaking changes, and releases replace the file in place. So the tag carries no `integrity` hash; serve it from your own origin or a host you trust.

| Field | Purpose |
|---|---|
| `tools` | Frontend tools: `{name, description, parameters (JSON Schema), handler, confirm?}`. A `confirm` text makes the visitor allow the call first. |
| `getState()` | Sent as AG-UI `state` on every run, e.g. the visible section and the language. |
| `onState(s)` | Receives the agent's `STATE_SNAPSHOT`, e.g. which card to highlight. |
| `context` | Sent as AG-UI `context`, e.g. public page content the agent can look up. |

On phones (≤480px) the chat opens as a bottom sheet over the lower 55% of the screen. While it is open, the widget sets `--only-agent-inset` (its height in px) on `<html>`. Use it so that what the agent scrolls to lands above the sheet:

```css
html { scroll-padding-bottom: var(--only-agent-inset, 0px); }
```

Agent output is treated as untrusted: markdown is rendered without raw HTML.

## Releases

Commits follow [Conventional Commits](https://www.conventionalcommits.org).

1. On every push to `main`, [release-please](https://github.com/googleapis/release-please) opens or updates a Release PR.
2. Merging that PR tags `vX.Y.Z` and creates the GitHub Release.
3. The tag triggers `.github/workflows/image.yml`, which builds the image and pushes `only-agent:vX.Y.Z` to Artifact Registry. Auth uses Workload Identity Federation; the repo has no keys.

The workflows only read repository **variables**: `GCP_PROJECT`, `GCP_REGION`, `AR_REPOSITORY`, `IMAGE_NAME`, `WIF_PROVIDER`, `WIF_SERVICE_ACCOUNT`. CI never deploys.

## Deploying (maintainers)

The Pulumi stack in `deploy/` (Python) creates:

- a private Cloud Run service, invokable only by the service accounts you list (for example an API gateway);
- its own runtime service account;
- one Secret Manager secret per app secret.

```sh
cp deploy/.env.local.example deploy/.env.local      # backend, passphrase, registry, app secrets (gitignored)
cp deploy/Pulumi.example.yaml deploy/Pulumi.prod.yaml  # project, region, invokers (gitignored)
(cd deploy && set -a && . ./.env.local && pulumi stack init prod)

task deploy:preview            # last release; or TAG=v1.2.3
task deploy:up                 # shows the diff and asks before changing anything
```

`deploy:*` refuses to run when:

- a config file is missing or not git-ignored;
- a required value is empty;
- `TAG` is not a released `vX.Y.Z` tag, or the image for that tag does not exist (it deploys by digest);
- for `deploy:up`, the working tree has uncommitted changes.

There is no destroy task.

`task secrets:check` runs in CI. It fails if git tracks a secret (gitleaks) or a private cloud identifier.

## License

MIT
