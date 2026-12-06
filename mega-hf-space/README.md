---
title: MEGA Roblox Brain
emoji: 🧠
colorFrom: blue
colorTo: orange
sdk: gradio
sdk_version: 6.0.0
app_file: app.py
pinned: false
---

# MEGA Roblox Brain — inference service

This Space exposes an OpenAI-compatible `POST /v1/chat/completions` endpoint for the MEGA backend.

## Important status

The default model is an open code-model checkpoint used only as a **bootstrap baseline**. It is not a MEGA-trained checkpoint. Set `MEGA_LORA_ADAPTER_ID` to the published MEGA LoRA adapter after training and evaluation.

## Space secrets

Set these in **Settings → Secrets**:

- `MEGA_SPACE_API_KEY`: long random secret shared with Render as `MEGA_INFERENCE_API_KEY`.
- `HF_TOKEN`: only if the base model or adapter repository is private.

## Variables

- `MEGA_BASE_MODEL_ID`: defaults to `Qwen/Qwen2.5-Coder-1.5B-Instruct`.
- `MEGA_LORA_ADAPTER_ID`: optional Hugging Face model repository containing a PEFT LoRA adapter.
- `MEGA_MAX_NEW_TOKENS`: output cap, default 1024 and hard maximum 2048.

## Hardware and limits

Choose ZeroGPU in the Space hardware settings if available to the account. Free ZeroGPU usage is limited and queue-based; it is suitable for controlled experiments, not dependable all-day production. A production runtime will need a reliable inference host.

## Backend configuration

After the Space is running, configure Render:

```env
MEGA_INFERENCE_MODE=custom
MEGA_INFERENCE_URL=https://<your-space-subdomain>.hf.space/v1/chat/completions
MEGA_MODEL_ID=Angiblox/mega-roblox-core
MEGA_INFERENCE_API_KEY=<same value as MEGA_SPACE_API_KEY>
MEGA_ALLOW_GEMINI_FALLBACK=true
```

Do not place tokens in source code or commit them.

The backend marks each specialist response with its actual inference provider. Keep Gemini fallback enabled only during migration; set `MEGA_ALLOW_GEMINI_FALLBACK=false` after the MEGA model passes the acceptance benchmark.
