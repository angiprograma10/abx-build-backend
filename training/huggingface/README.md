# MEGA — Hugging Face dataset workspace

This repository stores MEGA's reviewed Roblox specialist examples and versioned datasets. It is now intended for training MEGA's own open-model adapter, not for modifying Gemini weights.

## Data and model boundary

- Hugging Face Hub stores and versions datasets and model checkpoints.
- The MEGA model will start from an open code model and learn Roblox-specific behavior through a LoRA adapter trained on verified MEGA examples.
- The MEGA inference Space loads the base model plus that adapter.
- Gemini is a temporary fallback during the migration and is not the target model.

Hugging Face Inference Providers are metered. Do not enable routed provider inference without explicit billing authorization. Free ZeroGPU usage is limited and should be treated as an experimental evaluation resource, not an all-day production service.

## Dataset rules

Each training example follows `training/dataset.schema.json` and has:
- `specialist`: MEGA role responsible for the response.
- `source_id`: traceable original example identifier.
- `license`: source/license record.
- `verified`: boolean; only verified examples are eligible for training.
- `messages`: system/user/assistant chat.

Keep training, validation and test data separated by project/source. Never train on the held-out test set.

## Upload

The historical default dataset repository is `Angiblox/mega-gemini-data`; its name is retained for compatibility. The uploader now publishes raw examples, legacy Gemini exports and MEGA SFT exports into separate folders so they cannot be confused.

Run the GitHub Actions workflow **Publish MEGA dataset to Hugging Face**. The `HF_TOKEN` secret must be set in repository Actions secrets. Do not paste the token into code or chat. Dataset publication remains private by default.

## Training

Prepare the supervised fine-tuning dataset:

```bash
python training/validate_dataset.py training/mega-build-pilot.jsonl
python training/prepare_sft.py --input training/mega-build-pilot.jsonl --output training/sft/mega-roblox-sft.jsonl
```

Only examples with `verified: true` are selected by default. Current pilot examples are format samples and must be reviewed before training.

Train a LoRA adapter only on an available GPU:

```bash
python training/train_lora.py --dataset training/sft/mega-roblox-sft.jsonl --output-dir ./mega-roblox-lora
```

The training script defaults to `Qwen/Qwen2.5-Coder-1.5B-Instruct` as a candidate base. It does not claim this is the final choice and it does not push the adapter unless `--push-to-hub` is specified.

## Links

- https://huggingface.co/docs/hub/storage-limits
- https://huggingface.co/docs/hub/spaces-zerogpu
- https://huggingface.co/docs/hub/spaces-overview
