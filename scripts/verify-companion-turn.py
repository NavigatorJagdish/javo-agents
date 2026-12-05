"""Verify an actual local Dashboard conversation and neural speech round trip."""

import argparse
import io
import json
from pathlib import Path
import time
import wave
from uuid import uuid4

from verification_runtime import isolated_runtime


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ollama-port", type=int, default=11434)
    parser.add_argument("--speech-root", type=Path, required=True)
    parser.add_argument("--managed-model-root", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    model = "qwen2.5:0.5b"
    config = {
        "tts_model_dir": str((args.speech_root / "kokoro-int8-multi-lang-v1_0").resolve()),
        "asr_model_dir": str((args.speech_root / "sherpa-onnx-whisper-tiny").resolve()),
    }
    with isolated_runtime(local_ai_root=args.managed_model_root) as (_, request):
        if args.managed_model_root:
            pending = request("/api/chat/local-status")
            assert pending["status"] == "installed", pending
            ready = request("/api/settings/ai-providers/ollama/check", {})
            assert ready["status"] == "available", ready
            capabilities = request("/api/voice/capabilities")
            assert capabilities["speech_to_text"] and capabilities["text_to_speech"]
        else:
            request("/api/settings/ai-providers/ollama", {
                "model": model, "base_url": f"http://127.0.0.1:{args.ollama_port}", "enabled": True,
            }, method="PUT")
            request("/api/voice/configuration", config, method="PUT")
        assert request("/api/security/autopilot-status")["paused"]
        began = time.monotonic()
        first_prompt = "Remember my project codename for this chat. It is Sunflower. Acknowledge in one short sentence."
        first = request("/api/chat/message", {"transcript": first_prompt, "provider": "ollama", "language": "en"})
        assert first["data"]["model"] == model and first["data"]["actions_executed"] is False
        response = request("/api/chat/command", {
            "transcript": "What was my project codename? Answer with the name only.",
            "history": [{"role": "user", "text": first_prompt}, {"role": "assistant", "text": first["response_text"]}],
            "provider": "ollama", "language": "en", "spoken_reply": True,
        })
        text = response["response_text"]
        assert response["intent"] == "assistant_text" and not response["action_taken"]
        assert "sunflower" in text.casefold(), f"The local model did not recall the test codename: {text!r}"
        print(f"REAL_LOCAL_CHAT_FOLLOW_UP_OK ({time.monotonic() - began:.2f}s)", flush=True)
        data = request("/api/voice/tts", {"text": text, "voice": "am_adam", "conversation": True}, raw=True)
        with wave.open(io.BytesIO(data)) as audio:
            assert audio.getnchannels() == 1 and audio.getnframes() > 1000
            duration = audio.getnframes() / audio.getframerate()
        boundary = f"javo-{uuid4()}"
        fields = (("language", "en"), ("conversation", "true"))
        form = "".join(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
                       for name, value in fields).encode()
        form += (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="reply.wav"\r\n'
                 'Content-Type: audio/wav\r\n\r\n').encode() + data + f"\r\n--{boundary}--\r\n".encode()
        heard = request("/api/voice/transcribe", form, content_type="multipart/form-data; boundary=" + boundary)
        assert heard["text"].strip() and heard["requires_review"] and not heard["actions_executed"]
        usage = request("/api/settings/ai-usage")
        assert usage["total_requests"] == 2 and usage["total_tokens"] > 0
        assert request("/api/security/autopilot-status")["paused"]
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_bytes(data)
        print(json.dumps({"result": "REAL_LOCAL_CHAT_KOKORO_WHISPER_OK", "model": model, "reply": text,
                          "transcript": heard["text"], "audio_seconds": round(duration, 2),
                          "elapsed_seconds": round(time.monotonic() - began, 2)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
