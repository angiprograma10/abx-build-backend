import os
import time
import uuid
import threading
from typing import Any

import gradio
import spaces
import torch
from fastapi import Header, HTTPException
from gradio import Server
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer


BASE_MODEL_ID = os.getenv(
    "MEGA_BASE_MODEL_ID",
    "Qwen/Qwen2.5-Coder-1.5B-Instruct",
).strip()
ADAPTER_ID = os.getenv("MEGA_LORA_ADAPTER_ID", "").strip()
SPACE_API_KEY = os.getenv("MEGA_SPACE_API_KEY", "").strip()
HF_TOKEN = os.getenv("HF_TOKEN", "").strip()
MAX_NEW_TOKENS = min(
    2048,
    max(64, int(os.getenv("MEGA_MAX_NEW_TOKENS", "1024"))),
)

_model = None
_tokenizer = None
_model_name = ADAPTER_ID or BASE_MODEL_ID
_model_lock = threading.Lock()

app = Server()


def _authorized(authorization: str | None) -> None:
    if not SPACE_API_KEY:
        raise HTTPException(status_code=503, detail="MEGA Space API key is not configured.")
    expected = "Bearer " + SPACE_API_KEY
    if authorization != expected:
        raise HTTPException(status_code=401, detail="Unauthorized")


def _load_model():
    global _model, _tokenizer
    if _model is not None and _tokenizer is not None:
        return _model, _tokenizer

    token = HF_TOKEN or None
    tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL_ID, token=token)
    dtype = torch.float16 if torch.cuda.is_available() else torch.float32
    model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL_ID,
        torch_dtype=dtype,
        device_map="auto",
        low_cpu_mem_usage=True,
        token=token,
    )
    if ADAPTER_ID:
        model = PeftModel.from_pretrained(model, ADAPTER_ID, token=token)
    model.eval()

    _tokenizer = tokenizer
    _model = model
    return _model, _tokenizer


@spaces.GPU(duration=120)
def _generate(messages: list[dict[str, str]], temperature: float, top_p: float, max_new_tokens: int) -> tuple[str, int, int]:
    if not torch.cuda.is_available():
        raise RuntimeError("This inference Space requires its ZeroGPU allocation.")
    model, tokenizer = _load_model()

    clean_messages = []
    for item in messages:
        role = item.get("role")
        content = item.get("content")
        if role not in {"system", "user", "assistant"} or not isinstance(content, str):
            continue
        if content.strip():
            clean_messages.append({"role": role, "content": content})

    if not clean_messages or not any(item["role"] == "user" for item in clean_messages):
        raise ValueError("At least one non-empty user message is required.")

    prompt = tokenizer.apply_chat_template(
        clean_messages,
        tokenize=False,
        add_generation_prompt=True,
    )
    encoded = tokenizer(
        prompt,
        return_tensors="pt",
        truncation=True,
        max_length=24576,
    )
    input_device = model.get_input_embeddings().weight.device
    encoded = {key: value.to(input_device) for key, value in encoded.items()}
    input_tokens = int(encoded["input_ids"].shape[-1])

    generation = {
        "max_new_tokens": min(MAX_NEW_TOKENS, max(64, int(max_new_tokens))),
        "pad_token_id": tokenizer.pad_token_id or tokenizer.eos_token_id,
        "eos_token_id": tokenizer.eos_token_id,
        "use_cache": True,
    }
    if temperature > 0:
        generation.update({
            "do_sample": True,
            "temperature": min(1.5, max(0.05, float(temperature))),
            "top_p": min(1.0, max(0.1, float(top_p))),
        })
    else:
        generation["do_sample"] = False

    with torch.inference_mode():
        output = model.generate(**encoded, **generation)
    answer_ids = output[0][input_tokens:]
    answer = tokenizer.decode(answer_ids, skip_special_tokens=True).strip()
    return answer, input_tokens, int(answer_ids.shape[-1])


@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "MEGA Roblox Brain",
        "baseModel": BASE_MODEL_ID,
        "adapterConfigured": bool(ADAPTER_ID),
        "adapter": ADAPTER_ID or None,
        "maxNewTokens": MAX_NEW_TOKENS,
        "gpuAvailableAtBoot": bool(torch.cuda.is_available()),
    }


@app.post("/v1/chat/completions")
def chat_completions(payload: dict[str, Any], authorization: str | None = Header(default=None)):
    _authorized(authorization)
    messages = payload.get("messages")
    if not isinstance(messages, list):
        raise HTTPException(status_code=400, detail="messages must be an array.")

    temperature = float(payload.get("temperature", 0.15))
    top_p = float(payload.get("top_p", 0.9))
    max_new_tokens = min(
        MAX_NEW_TOKENS,
        max(64, int(payload.get("max_tokens", MAX_NEW_TOKENS))),
    )

    try:
        # Serialize access so two requests cannot compete for a single ZeroGPU lease.
        with _model_lock:
            answer, input_tokens, output_tokens = _generate(
                messages,
                temperature,
                top_p,
                max_new_tokens,
            )
    except HTTPException:
        raise
    except Exception as exc:
        # Do not leak tracebacks, secrets, model paths or prompt contents.
        raise HTTPException(status_code=503, detail="MEGA inference is temporarily unavailable.") from exc

    return {
        "id": "chatcmpl-" + uuid.uuid4().hex,
        "object": "chat.completion",
        "created": int(time.time()),
        "model": _model_name,
        "choices": [{
            "index": 0,
            "message": {"role": "assistant", "content": answer},
            "finish_reason": "stop",
        }],
        "usage": {
            "prompt_tokens": input_tokens,
            "completion_tokens": output_tokens,
            "total_tokens": input_tokens + output_tokens,
        },
    }


@app.get("/")
def home():
    return {
        "service": "MEGA Roblox Brain",
        "status": "ready",
        "health": "/health",
        "chatCompletions": "/v1/chat/completions",
    }


if __name__ == "__main__":
    app.launch(show_error=False)
