"""SQLAlchemy async database setup for SQLite."""

from __future__ import annotations

from typing import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import event, inspect, text

from app.config import get_settings


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy models."""
    pass


def _get_engine():
    settings = get_settings()
    engine = create_async_engine(
        settings.database_url,
        echo=settings.database_echo,
        connect_args={"check_same_thread": False} if "sqlite" in settings.database_url else {},
    )
    if engine.dialect.name == 'sqlite':
        @event.listens_for(engine.sync_engine, 'connect')
        def protect_deleted_values(connection, record):
            cursor = connection.cursor()
            cursor.execute('PRAGMA secure_delete=ON')
            cursor.close()
    return engine


engine = None
async_session_factory = None


def init_engine():
    """Initialize the engine and session factory."""
    global engine, async_session_factory
    engine = _get_engine()
    async_session_factory = async_sessionmaker(
        engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """Dependency that yields an async database session."""
    if async_session_factory is None:
        init_engine()
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def create_tables():
    """Create all tables in the database."""
    if engine is None:
        init_engine()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if "publication_timers" in Base.metadata.tables:
            columns = await conn.run_sync(lambda sync: inspect(sync).get_columns("publication_timers"))
            if not any(column["name"] == "mode" for column in columns):
                await conn.execute(text(
                    "ALTER TABLE publication_timers ADD COLUMN mode VARCHAR(16) NOT NULL DEFAULT 'mock'"
                ))


async def close_db():
    """Close the database engine."""
    global engine, async_session_factory
    if engine:
        await engine.dispose()
        engine = None
        async_session_factory = None
