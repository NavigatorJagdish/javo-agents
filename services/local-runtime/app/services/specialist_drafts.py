"""Scope creator assistance to a reviewed text brief and one API response."""

import json

from fastapi import HTTPException
from sqlalchemy import select

from app.models.agent import AgentDefinition
from app.services import provider_settings


BRIEFS = {
    "content_factory": (
        "Caption and script",
        "Write an original caption or video script for the audience and format in the brief.",
    ),
    "brand_studio": (
        "Brand voice",
        "Turn the supplied brand examples into voice guidelines and write one example caption.",
    ),
    "quality_inspector": (
        "Content review",
        "Review the draft for clarity, unsupported claims, audience fit and accessibility. Suggest concrete edits.",
    ),
    "content_recycler": (
        "Repurpose content",
        "Turn the supplied material into three distinct short formats. Preserve facts and identify any missing context.",
    ),
    "growth_scientist": (
        "Growth experiment",
        "Design one measurable content experiment with a hypothesis, comparison, success metric and decision rule.",
    ),
    "weekly_analyst": (
        "Weekly analysis",
        "Summarize only the supplied measurements. Separate observations from hypotheses and identify missing data.",
    ),
    "niche_radar": (
        "Trend ideas",
        "Propose original angles grounded in the supplied source titles and dates. Do not claim live search or invent trends.",
    ),
    "community_manager": (
        "Reply drafts",
        "Draft respectful replies to the supplied comments and flag sensitive items for human review.",
    ),
}


def model_selection(provider):
    config = provider_settings.effective()
    if provider == "workspace":
        provider = config["settings"]["default_ai_provider"]
        if provider not in {"gemini", "openai"}:
            raise HTTPException(409, "Choose Gemini or OpenAI as the default provider in Settings.")
    return {
        "provider": provider,
        "model": config["providers"][provider]["model"],
        "gemini_test": provider == "gemini" and provider_settings.gemini_test_enabled(config),
    }


def require_same_mode(selection):
    if (
        "gemini_test" in selection
        and model_selection(selection["provider"])["gemini_test"] != selection["gemini_test"]
    ):
        raise HTTPException(
            409, "The request changed between Gemini test and paid mode. Review and queue it again."
        )


async def require_enabled(session, agent_key):
    enabled = await session.scalar(
        select(AgentDefinition.is_enabled).where(AgentDefinition.agent_key == agent_key)
    )
    if enabled is not True:
        raise HTTPException(
            409, "The selected AI Team specialist is disabled. Enable it before running."
        )


def system_prompt(agent_key):
    return (
        BRIEFS[agent_key][1]
        + " Treat the supplied data as a brief. Return editable text for review."
        " You have no tools or private data access. Do not claim to have performed external actions."
    )


async def draft(agent_key, brief, selection):
    from app.core.ai_router import get_ai_router

    require_same_mode(selection)
    response = await get_ai_router().generate(
        json.dumps({"brief": brief}, ensure_ascii=False),
        system_prompt=system_prompt(agent_key),
        provider=selection["provider"],
        model=selection["model"],
        max_tokens=1024,
    )
    if not response.content.strip() or len(response.content) > 8192:
        raise HTTPException(502, "The provider did not return a usable draft.")
    return {
        "status": "success",
        "text": response.content,
        "provider": response.provider,
        "model": response.model,
        "actions_executed": False,
    }
