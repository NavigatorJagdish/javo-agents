"""Read-only slot planning from the owner's saved content calendar."""
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from app.core.local_identity import OWNER_IDS
from app.models.account import SocialAccount
from app.models.content import AssetStatus, ContentAsset, ContentSchedule, ScheduleStatus
from app.services.social_connections import connection_state

IST = timezone(timedelta(hours=5, minutes=30))
SPACING = timedelta(hours=1)
LOOKAHEAD_DAYS = 14
LIVE_MEDIA = {
    "facebook": {"text", "image", "video", "reel"},
    "instagram": {"image", "video", "reel"},
    "youtube": {"video", "reel"},
}


class SlotInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    asset_id: str = Field(min_length=1, max_length=36)
    account_id: str = Field(min_length=1, max_length=36)
    preferred_hour: int = Field(default=18, strict=True, ge=0, le=23)


async def suggest_slot(session, request: SlotInput, *, now: datetime | None = None) -> dict:
    asset = await session.get(ContentAsset, request.asset_id)
    account = await session.get(SocialAccount, request.account_id)
    if asset is None or asset.user_id not in OWNER_IDS:
        raise HTTPException(404, "Content asset not found")
    if account is None or account.user_id not in OWNER_IDS:
        raise HTTPException(404, "Destination account not found")
    if asset.status in {AssetStatus.ARCHIVED, AssetStatus.FAILED}:
        raise HTTPException(422, "Choose an available content asset")

    local_now = (now or datetime.now(timezone.utc)).astimezone(IST)
    earliest = local_now + timedelta(minutes=15)
    first = local_now.replace(hour=request.preferred_hour, minute=0, second=0, microsecond=0)
    if first < earliest:
        first += timedelta(days=1)
    first_utc = first.astimezone(timezone.utc).replace(tzinfo=None)
    active_times = (
        select(ContentSchedule.scheduled_at)
        .where(
            ContentSchedule.account_id == account.id,
            ContentSchedule.status.in_([ScheduleStatus.PENDING, ScheduleStatus.APPROVED,
                                        ScheduleStatus.PUBLISHED]),
        )
    )
    for day in range(LOOKAHEAD_DAYS):
        candidate = first_utc + timedelta(days=day)
        conflict = await session.scalar(active_times.where(
            ContentSchedule.scheduled_at > candidate - SPACING,
            ContentSchedule.scheduled_at < candidate + SPACING,
        ).limit(1))
        if conflict is None:
            break
    else:
        raise HTTPException(409, "No slot at that hour in the next two weeks. Choose another hour.")

    iso = candidate.replace(tzinfo=timezone.utc).astimezone(IST).isoformat(timespec="minutes")
    platform = account.platform.value
    connected = connection_state(account)["connection_verified"]
    compatible = asset.asset_type.value in LIVE_MEDIA.get(platform, set())
    return {
        "scheduled_at": iso,
        "asset_id": asset.id,
        "account_id": account.id,
        "platform": platform,
        "connection_verified": connected,
        "live_media_compatible": compatible,
        "basis": "At least 15 minutes ahead and one hour clear of saved work for this destination.",
        "actions_executed": False,
    }
