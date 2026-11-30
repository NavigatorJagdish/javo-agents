import pytest

from app.services.local_model_policy import plan


@pytest.mark.parametrize(("ram", "threads", "profile", "count"), [
    (4, 4, "remote_only", 0),
    (7.82, 8, "essentials", 1),
    (15.5, 8, "balanced", 4),
    (31.5, 8, "expanded", 5),
    (31.5, 4, "balanced", 4),
])
def test_profile_uses_detected_capacity_without_gpu_assumptions(ram, threads, profile, count):
    chosen = plan(ram * 1024**3, threads)
    assert chosen["profile"] == profile
    assert len(chosen["ollama"]) == count
    assert bool(chosen["speech"]) == bool(count)
    assert not chosen["gpu_models_auto_install"]
    assert all(len(row["manifest_sha256"]) == 64 for row in chosen["ollama"])


def test_essentials_flag_never_raises_hardware_requirements():
    assert plan(32 * 1024**3, 16, essentials_only=True)["profile"] == "essentials"
    assert plan(4 * 1024**3, 2, essentials_only=True)["profile"] == "remote_only"
