"""Pinned, CPU-compatible local model choices for optional provisioning."""

from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class OllamaAsset:
    model: str
    tag: str
    purpose: str
    min_usable_gib: int
    bytes: int
    manifest_sha256: str

    @property
    def name(self):
        return self.model + ":" + self.tag


OLLAMA_ASSETS = [
    OllamaAsset("qwen2.5", "0.5b", "Essential text and captions", 6, 397821319,
                 "a8b0c51577010a279d933d14c2a8ab4b268079d44c5c8830c0a93900f1827c67"),
    OllamaAsset("qwen2.5", "1.5b", "Lightweight daily drafts", 15, 986061892,
                 "65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b"),
    OllamaAsset("qwen2.5", "7b-instruct-q4_K_M", "Longer reasoning and drafting", 15, 4683087332,
                 "845dbda0ea48ed749caafd9e6037047aa19acfcfd82e704d7ca97d631a0b697e"),
    OllamaAsset("nomic-embed-text", "v1.5", "Local embeddings in Ollama", 15, 274302450,
                 "0a109f422b47e3a30ba2b10eca18548e944e8a23073ee3f3e947efcf3c45e59f"),
    OllamaAsset("qwen2.5", "14b-instruct-q4_K_M", "Larger offline reasoning", 30, 8988124069,
                 "7cdf5a0187d5c58cc5d369b255592f7841d1c4696d45a8c8a9489440385b22f6"),
]
SPEECH = ("Kokoro INT8 voice", "Whisper tiny INT8 transcription")


def select(ram_bytes, threads, *, essentials_only=False):
    gib = ram_bytes / (1024 ** 3)
    if gib < 6 or threads < 2:
        return "remote_only", [], False
    ceiling = 6
    name = "essentials"
    if not essentials_only and gib >= 15 and threads >= 4:
        ceiling, name = 15, "balanced"
    if not essentials_only and gib >= 30 and threads >= 8:
        ceiling, name = 30, "expanded"
    return name, [asset for asset in OLLAMA_ASSETS if asset.min_usable_gib <= ceiling], True


def plan(ram_bytes, threads, *, essentials_only=False):
    profile, assets, speech = select(ram_bytes, threads, essentials_only=essentials_only)
    return {
        "profile": profile,
        "ollama": [{**asdict(item), "name": item.name, "license": "Apache-2.0",
                    "source": "https://ollama.com/library/" + item.name} for item in assets],
        "speech": list(SPEECH) if speech else [],
        "gpu_models_auto_install": False,
    }
