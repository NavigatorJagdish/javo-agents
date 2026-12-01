# Local AI setup

## Adaptive model provisioning

The setup wizard shows the recommended set using measured RAM and CPU.
With this checkout's Python environment, preview the set first:

```powershell
python scripts/provision-local-models.py --model-root "$env:LOCALAPPDATA\JavoAgents\models"
```

Add `--apply` to download or verify the models. Windows development setup accepts
`-InstallLocalModels` to also install the pinned Ollama CPU runtime and an optional
`-ModelRoot`. `-OllamaArchive` accepts a cached official archive. Add `--essentials` to the Python
command for the smaller set. Use a dedicated cache outside the source
repository. The installer checks SHA-256 and leaves a 2 GiB disk reserve.

| Measured usable RAM and CPU | Selected set |
| --- | --- |
| 6 GiB and 2 threads or more | Qwen2.5 0.5B, Kokoro INT8, Whisper tiny INT8 |
| 15 GiB and 4 threads or more | Essentials plus Qwen2.5 1.5B and 7B Q4, and Nomic embeddings |
| 30 GiB and 8 threads or more | Balanced plus Qwen2.5 14B Q4. This covers nominal 32 GB systems with typical OS reservations. |
| Below the Essentials threshold | Optional configured cloud providers |

Windows setup defaults to `%LOCALAPPDATA%\JavoAgents\models`. When using a custom
root, set `JAVO_LOCAL_AI_ROOT` to that folder before starting Javo. In Dashboard,
**Prepare Local Ollama** starts the managed loopback service and checks the model
inventory before offering it for chat. A standalone Ollama service can use the same
cache via `OLLAMA_MODELS`. Speech uses the installed directories under `speech`
unless the saved Voice Studio configuration selects other paths. Keep one model loaded and
benchmark context length before increasing concurrency. GPU image/video
weights and vector-store activation have separate compatibility checks.

GitHub stores the complete pinned catalog for this installer, provisioning
code and source references. Verified upstream weights live in the chosen
local cache and retain their own licenses. Review redistribution terms
and storage costs before creating a separate GitHub mirror of weights.

## Historical setup notes

Javo Agents runs **100% locally at $0 API cost** using Ollama for text/reasoning, `whisper.cpp` for Speech-to-Text, and `Piper` for Text-to-Speech. Refer to `models/manifests/ollama-8gb-profiles.json` for hardware-specific profiles.

---

## 1. Ollama Setup

1. Install Ollama for Windows from [ollama.com](https://ollama.com).
2. Pull the model recommended for your RAM tier:

| RAM Tier | Recommended Model | Footprint | Command |
| :--- | :--- | :--- | :--- |
| **8 GB (CPU-only)** | `qwen2.5:3b-instruct-q4_K_M` | ~2.3 GB | `ollama pull qwen2.5:3b-instruct-q4_K_M` |
| **8 GB Ultra-Light** | `gemma2:2b-instruct-q4_K_M` | ~1.7 GB | `ollama pull gemma2:2b-instruct-q4_K_M` |
| **16 GB (CPU/Hybrid)** | `qwen2.5:7b-instruct-q4_K_M` | ~4.9 GB | `ollama pull qwen2.5:7b-instruct-q4_K_M` |
| **32 GB+ (GPU)** | `qwen2.5:14b-instruct-q4_K_M` | ~9.2 GB | `ollama pull qwen2.5:14b-instruct-q4_K_M` |

---

## 2. 8 GB RAM Tuning Checklist

If your Windows PC has 8 GB RAM:
1. Set `JAVO_MAX_CONCURRENT_AGENTS=1` (or `2` max) in `services/local-runtime/.env`.
2. Set Ollama keep-alive short so memory frees quickly between tasks:
   ```powershell
   $env:OLLAMA_KEEP_ALIVE = "2m"
   $env:OLLAMA_NUM_PARALLEL = "1"
   ```
3. Close heavy browser tabs when running long video transcription + LLM generation simultaneously.
4. Use `q4_K_M` quantized models only; avoid `7b`+ models on 8 GB CPU-only machines.

---

## 3. Local Voice: whisper.cpp & Piper TTS

- **Speech-to-Text (`whisper.cpp`)**:
  - Recommended 8 GB model: `ggml-tiny.en-q5_1` (~140 MB) or `ggml-base-q5_1` for Hindi/Hinglish recognition.
- **Text-to-Speech (`Piper`)**:
  - Recommended voices: `en_US-lessac-medium` (English) and `hi_IN-rohan-medium` / `hi_IN-pratham-medium` (Hindi).
  - Configure paths in **Dashboard → Settings → Voice**.
