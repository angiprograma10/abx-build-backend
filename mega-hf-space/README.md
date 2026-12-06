---
title: MEGA Roblox Brain
emoji: 🧠
colorFrom: blue
colorTo: orange
sdk: gradio
sdk_version: 6.33.0
app_file: app.py
pinned: false
---

# MEGA Roblox Brain — experimental ZeroGPU runtime

This Space loads an open base model and an optional MEGA LoRA adapter, then exposes a queued Gradio API endpoint. It is a prototype, not a deployed or trained production model.

## Space settings

- Visibility: **Private**. Do not expose this model runtime publicly while it is in development.
- Hardware: **ZeroGPU** (only for controlled tests; see the quota limitations below).

## Space variables

- `MEGA_BASE_MODEL_ID`: base checkpoint. Default: `Qwen/Qwen2.5-Coder-1.5B-Instruct`.
- `MEGA_LORA_ADAPTER_ID`: optional Hugging Face model repository with the trained PEFT LoRA adapter. Leave empty until a reviewed adapter exists.
- `MEGA_MAX_NEW_TOKENS`: response limit, capped at 2048 in the prototype.
- `MEGA_MAX_INPUT_TOKENS`: context limit, capped at 24576 in the prototype.

## Space secrets

- `HF_TOKEN`: only required when the base model or adapter repository is private. Use a read-only token.

The Space does not require a custom shared API key. Set the Space to Private and let the Render backend call it using an HF read token.

## Render environment

After creating the Space and confirming its health route is available, configure:

```env
MEGA_INFERENCE_MODE=custom
MEGA_INFERENCE_PROTOCOL=gradio-space
MEGA_INFERENCE_URL=https://<your-space-subdomain>.hf.space
MEGA_MODEL_ID=Angiblox/mega-roblox-core
MEGA_INFERENCE_API_KEY=<HF read token with access to the private Space>
MEGA_ALLOW_GEMINI_FALLBACK=true
```

Keep the HF token in Render's secret/environment settings, never in source code or the Roblox plugin. The model ID is a runtime label; the actual weights are chosen by MEGA_BASE_MODEL_ID and MEGA_LORA_ADAPTER_ID in the Space.

The backend calls the Gradio queue endpoint and polls its event result. Gradio provides the queue and ZeroGPU scheduling. The backend records whether each specialist used the MEGA Space or the temporary Gemini fallback.

## ZeroGPU limitations

Free Hugging Face accounts currently receive a small daily GPU quota (5 minutes) and each GPU call is limited to a maximum of 120 seconds. It is sufficient only for a few controlled tests, not reliable live service. First loads and long completions may be slow or fail. Do not treat a free Space as a production SLA.

Hugging Face Inference Providers are a different metered product. This Space route does not use the paid Inference Providers router.

## Training

The Space does not train weights. Train a verified LoRA adapter separately using training/train_lora.py, then publish it to a Hugging Face model repository and set MEGA_LORA_ADAPTER_ID.

Do not attach an unreviewed pilot dataset. Only examples with verified=true are eligible in the training pipeline.
