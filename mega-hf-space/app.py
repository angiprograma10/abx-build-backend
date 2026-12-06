"""MEGA's experimental Hugging Face ZeroGPU inference Space.

The Space should be PRIVATE. The Render backend calls its Gradio queue API with
an HF read token; do not expose the endpoint publicly or commit access tokens.
"""

import os
import time
import uuid
from typing import Any

# Import spaces before torch: ZeroGPU patches torch CUDA initialization.
import spaces
import torch
from gradio import Server
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer


BASE_MODEL_ID = os.getenv(
    "MEGA_BASE_MODEL_ID",
    "Qwen/Qwen2.5-Coder-1.5B-Instruct",
).strip()
ADAPTER_ID = os.getenv("MEGA_LORA_ADAPTER_ID", "").strip()
HF_TOKEN = os.getenv("HF_TOKEN", "").strip()
MAX_NEW_TOKENS = min(2048, max(128, int(os.getenv("MEGA_MAX_NEW_TOKENS", "2048"))))
MAX_INPUT_TOKENS = min(24576, max(1024, int(os.getenv("MEGA_MAX_INPUT_TOKENS", "16384"))))

app = Server()


def load_model():
    """Load once at module scope so ZeroGPU can pack and restore model weights."""
    tokenizer = AutoTokenizer.from_pretrained(
        BASE_MODEL_ID,
        token=HF_TOKEN or None,
        trust_remote_code=False,
    )
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL_ID,
        torch_dtype=torch.float16,
        low_cpu_mem_usage=True,
        token=HF_TOKEN or None,
        trust_remote_code=False,
    )
    if ADAPTER_ID:
        model = PeftModel.from_pretrained(
            model,
            ADAPTER_ID,
            token=HF_TOKEN or None,
        )
    model.eval()
    model.to("cuda")
    return model, tokenizer


MODEL, TOKENIZER = load_model()


@spaces.GPU(duration=120)
def generate_chat(
    messages: list[dict[str, str]],
    temperature: float = 0.15,
    top_p: float = 0.9,
    max_new_tokens: int = 1024,
) -> dict[str, Any]:
    """Gradio-queued OpenAI-compatible chat response, executed on ZeroGPU."""
    if not isinstance(messages, list) or not messages:
        raise ValueError("messages must be a non-empty array.")

    clean_messages = []
    for item in messages:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role not in {"system", "user", "assistant"}:
            continue
        if not isinstance(content, str) or not content.strip():
            continue
        clean_messages.append({"role": role, "content": content})

    if not clean_messages or not any(item["role"] == "user" for item in clean_messages):
        raise ValueError("At least one non-empty user message is required.")

    prompt = TOKENIZER.apply_chat_template(
        clean_messages,
        tokenize=False,
        add_generation_prompt=True,
    )
    encoded = TOKENIZER(
        prompt,
        return_tensors="pt",
        truncation=True,
        max_length=MAX_INPUT_TOKENS,
    )
    input_device = MODEL.get_input_embeddings().weight.device
    encoded = {key: value.to(input_device) for key, value in encoded.items()}
    input_tokens = int(encoded["input_ids"].shape[-1])

    token_budget = min(MAX_NEW_TOKENS, max(128, int(max_new_tokens)))
    generation = {
        "max_new_tokens": token_budget,
        "pad_token_id": TOKENIZER.pad_token_id or TOKENIZER.eos_token_id,
        "eos_token_id": TOKENIZER.eos_token_id,
        "use_cache": True,
    }
    if float(temperature) > 0:
        generation.update({
            "do_sample": True,
            "temperature": min(1.5, max(0.05, float(temperature))),
            "top_p": min(1.0, max(0.1, float(top_p))),
        })
    else:
        generation["do_sample"] = False

    with torch.inference_mode():
        output = MODEL.generate(**encoded, **generation)

    answer_ids = output[0][input_tokens:]
    answer = TOKENIZER.decode(answer_ids, skip_special_tokens=True).strip()
    return {
        "id": "chatcmpl-" + uuid.uuid4().hex,
        "object": "chat.completion",
        "created": int(time.time()),
        "model": ADAPTER_ID or BASE_MODEL_ID,
        "choices": [{
            "index": 0,
            "message": {"role": "assistant", "content": answer},
            "finish_reason": "stop",
        }],
        "usage": {
            "prompt_tokens": input_tokens,
            "completion_tokens": int(answer_ids.shape[-1]),
            "total_tokens": input_tokens + int(answer_ids.shape[-1]),
        },
    }


# Register the @spaces.GPU function with Gradio's API queue. Hugging Face's
# /gradio_api/call/generate_chat endpoint handles queuing and GPU allocation.
app.api(name="generate_chat")(generate_chat)


@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "MEGA Roblox Brain",
        "baseModel": BASE_MODEL_ID,
        "adapterConfigured": bool(ADAPTER_ID),
        "adapter": ADAPTER_ID or None,
        "maxNewTokens": MAX_NEW_TOKENS,
        "gpuMode": "ZeroGPU dynamic allocation",
    }


@app.get("/")
def home():
    return {
        "service": "MEGA Roblox Brain",
        "status": "ready",
        "health": "/health",
        "chatCompletions": "/gradio_api/call/generate_chat",
    }


if __name__ == "__main__":
    app.launch(show_error=False)
