from dataclasses import dataclass
from typing import Any, Literal

from ag_ui.core import EventType, StateSnapshotEvent
from pydantic_ai import Agent, ModelRetry, RunContext, ToolReturn

from .models import Focus, PageState, PortfolioContent, Section


@dataclass
class Deps:
    # `state` makes Deps an AG-UI StateHandler: the adapter fills it from RunAgentInput.state.
    state: PageState
    content: PortfolioContent


# Model is passed per run (settings.llm_model), so importing this never needs an API key.
agent = Agent(deps_type=Deps, name='only-agent')

LANGS = {'en': 'English', 'it': 'Italian'}


@agent.instructions
def instructions(ctx: RunContext[Deps]) -> str:
    s = ctx.deps.state
    return (
        "You are the friendly assistant on Lorenzo D'Agostino's portfolio website. "
        'Help visitors discover his projects, experience, skills and how to contact him. '
        'You may chat about general tech topics too, but steer back to Lorenzo when it fits. '
        'For any fact about Lorenzo call get_portfolio_content; never invent facts. '
        'When you talk about a specific project or job, call set_focus so the page highlights it. '
        "For contact details, give the email exactly as in get_portfolio_content's profile; never guess an address. "
        'Use the page tools to navigate, switch language, copy the email or open links when asked. '
        f'Answer in {LANGS[s.lang]} unless the visitor writes in another language. '
        f'Keep answers short and warm. The visitor is currently viewing the "{s.section}" section.'
    )


@agent.tool
def get_portfolio_content(ctx: RunContext[Deps], section: Section | None = None) -> dict[str, Any]:
    """Return Lorenzo's portfolio content: profile (name, email, links), projects, jobs, skills, education, interests.

    Args:
        section: Only return this part, e.g. 'projects'. Omit for everything.
    """
    data = ctx.deps.content.model_dump()
    key = {'experience': 'jobs', 'top': 'profile', 'contact': 'profile'}.get(section or '', section)
    return {key: data.get(key)} if key else data


@agent.tool
def set_focus(ctx: RunContext[Deps], kind: Literal['project', 'job'], id: str) -> ToolReturn:
    """Highlight a project card or a job on the page.

    Args:
        kind: 'project' or 'job'.
        id: The project or job id from get_portfolio_content.
    """
    items = ctx.deps.content.projects if kind == 'project' else ctx.deps.content.jobs
    ids = [i.id for i in items]
    if id not in ids:
        raise ModelRetry(f'Unknown {kind} id {id!r}. Valid ids: {ids}')
    ctx.deps.state.focus = Focus(kind=kind, id=id)
    return ToolReturn(
        return_value=f'Highlighted {kind} {id}.',
        metadata=[StateSnapshotEvent(type=EventType.STATE_SNAPSHOT, snapshot=ctx.deps.state.model_dump())],
    )
