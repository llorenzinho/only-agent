"""Global daily free-token budget, persisted with SQLModel."""

from datetime import UTC, date, datetime, time, timedelta
from typing import Any, cast

from sqlalchemy import CursorResult, update
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlmodel import Field, SQLModel, col
from sqlmodel.ext.asyncio.session import AsyncSession


class TokenUsage(SQLModel, table=True):
    day: date = Field(primary_key=True)
    tokens: int = 0


def today() -> date:
    return datetime.now(UTC).date()


def resets_at() -> datetime:
    return datetime.combine(today() + timedelta(days=1), time(), UTC)


class Budget:
    def __init__(self, database_url: str, limit: int):
        # Supabase's transaction pooler (pgbouncer) breaks asyncpg prepared statements.
        args = {'statement_cache_size': 0} if database_url.startswith('postgresql+asyncpg') else {}
        self.engine: AsyncEngine = create_async_engine(database_url, connect_args=args, pool_pre_ping=True)
        self.limit = limit

    async def create_tables(self) -> None:
        async with self.engine.begin() as conn:
            await conn.run_sync(SQLModel.metadata.create_all)

    async def used(self) -> int:
        async with AsyncSession(self.engine) as s:
            row = await s.get(TokenUsage, today())
            return row.tokens if row else 0

    async def is_exhausted(self) -> bool:
        return await self.used() >= self.limit

    async def add(self, tokens: int) -> None:
        # shortcut: checked before a run and added after, so parallel runs can overshoot a little; fine for a free tier.
        day = today()
        async with AsyncSession(self.engine) as s:
            stmt = update(TokenUsage).where(col(TokenUsage.day) == day).values(tokens=col(TokenUsage.tokens) + tokens)
            # sqlmodel's exec() is typed for SELECT only; UPDATE returns a CursorResult at runtime.
            res = cast(CursorResult[Any], await s.exec(stmt))  # pyright: ignore[reportCallIssue, reportArgumentType]
            if res.rowcount == 0:
                s.add(TokenUsage(day=day, tokens=tokens))
            await s.commit()

    async def exhaust(self) -> None:
        """Provider said we're out (429): mark today as spent."""
        await self.add(max(self.limit - await self.used(), 0))
