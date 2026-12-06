from typing import Literal

from pydantic import BaseModel, ConfigDict

Section = Literal['top', 'projects', 'experience', 'skills', 'education', 'interests', 'contact']
Lang = Literal['en', 'it']


class Focus(BaseModel):
    kind: Literal['project', 'job']
    id: str


class PageState(BaseModel):
    """AG-UI shared state: what the visitor is looking at."""

    section: Section = 'top'
    lang: Lang = 'en'
    focus: Focus | None = None


class _Open(BaseModel):
    # The host owns the content shape; we only pin what the tools rely on.
    model_config = ConfigDict(extra='allow')


class Project(_Open):
    id: str
    name: str


class Job(_Open):
    id: str
    company: str


class PortfolioContent(_Open):
    """Sent by the host as AG-UI context `portfolio` (JSON). Untrusted: exposed to the model only as tool data."""

    projects: list[Project] = []
    jobs: list[Job] = []
