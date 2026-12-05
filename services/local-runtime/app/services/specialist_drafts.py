"""Scope specialist reports to a supplied brief and one API response."""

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
    "orchestrator": (
        "Team handoff plan",
        "Turn the brief into ordered specialist assignments. Include the input, expected output and review point for each handoff.",
    ),
    "smart_memory": (
        "Workspace notes",
        "Summarize the supplied notes into decisions, preferences and open questions. Mark facts needing confirmation.",
    ),
    "self_upgrading_engineer": (
        "Maintenance review",
        "Prioritize the supplied maintenance findings. Propose small reversible fixes and ways to verify them.",
    ),
    "telegram_agent": (
        "Telegram setup review",
        "Use the supplied status to identify the next Telegram pairing or troubleshooting steps. Never request a token.",
    ),
    "brand_manager": (
        "Brand consistency review",
        "Compare the supplied draft against the given brand rules. Flag specific inconsistencies and propose edits.",
    ),
    "voice_agent": (
        "Voice direction",
        "Write a short narration and give pronunciation, pace and tone notes for the supplied audience.",
    ),
    "api_integration": (
        "API connection review",
        "Assess the supplied connection status, permissions and errors. Give a verification checklist and never request secrets.",
    ),
    "content_publisher": (
        "Publication readiness review",
        "Check the supplied caption, asset description, destination and timing. Flag missing approvals and format information.",
    ),
    "account_guardian": (
        "Account readiness review",
        "Review the supplied account settings and connection evidence. Identify missing proof and suggest safe owner checks.",
    ),
    "resource_optimizer": (
        "Resource usage review",
        "Interpret supplied CPU, memory or queue measurements and suggest practical ways to reduce load.",
    ),
    "approval_manager": (
        "Approval checklist",
        "Summarize the exact action described and list the details an owner should verify before deciding.",
    ),
    "recovery_agent": (
        "Recovery plan",
        "Turn the supplied incident and backup information into ordered recovery checks. Call out missing backup proof and uncertain outcomes.",
    ),
    "plugin_trust": (
        "Integration due diligence",
        "Review the supplied integration version, permissions and license evidence. List gaps and conditions for owner review.",
    ),
    "security_guardian": (
        "Defensive security review",
        "Review the supplied defensive settings or audit findings. Recommend fixes and safe verification. Do not provide attack or exploit steps.",
    ),
    "workflow_automation": (
        "Workflow design",
        "Plan a workflow using the supplied inputs, supported steps and review requirements. Identify missing dependencies.",
    ),
    "reporting_agent": (
        "Client status report",
        "Turn the supplied results into a client-facing summary with delivered work, evidence, blockers and decisions needed.",
    ),
    "release_agent": (
        "Release readiness review",
        "Review the supplied changes and test evidence. Draft release notes and identify blockers or items awaiting validation.",
    ),
    "device_sync_agent": (
        "Device sync review",
        "Compare the supplied state of the two devices. Identify conflicting records and checks to perform before reconciling them.",
    ),
    "ux_assistant": (
        "Usability review",
        "Review the supplied screen description and user journey. Identify where a new user may get stuck and propose actionable fixes.",
    ),
    "compliance_agent": (
        "Disclosure and privacy checklist",
        "Review the supplied content for potential privacy or sponsorship disclosures. Identify checks for a human reviewer and avoid a legal determination.",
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
