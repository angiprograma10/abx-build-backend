#!/usr/bin/env python3
"""Pilot LoRA SFT trainer for MEGA BUILD on openai/gpt-oss-20b.

Use a compatible CUDA GPU. This script follows the gpt-oss + Transformers/TRL
workflow and deliberately does not publish or deploy the resulting adapter.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import torch
from datasets import Dataset, load_dataset
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer, Mxfp4Config
from trl import SFTConfig, SFTTrainer

BASE_MODEL = "openai/gpt-oss-20b"
SPECIALIST = "mega-build"

# gpt-oss is a MoE model. The expert projection targets follow the official
# OpenAI gpt-oss LoRA cookbook example; test adapter serving compatibility
# before registering any trained adapter in production.
EXPERT_TARGETS = [
    "7.mlp.experts.gate_up_proj",
    "7.mlp.experts.down_proj",
    "15.mlp.experts.gate_up_proj",
    "15.mlp.experts.down_proj",
    "23.mlp.experts.gate_up_proj",
    "23.mlp.experts.down_proj",
]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train the MEGA BUILD pilot LoRA adapter.")
    parser.add_argument("--data", default="training/mega-build-pilot.jsonl")
    parser.add_argument("--output-dir", default="artifacts/mega-build-pilot")
    parser.add_argument("--model", default=BASE_MODEL)
    parser.add_argument("--epochs", type=float, default=1.0)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--gradient-accumulation", type=int, default=8)
    parser.add_argument("--max-length", type=int, default=4096)
    return parser.parse_args()


def validate_jsonl(path: Path) -> tuple[list[dict], str]:
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    rows: list[dict] = []
    for line_number, line in enumerate(raw.decode("utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON on line {line_number}: {exc}") from exc
        if row.get("specialist") != SPECIALIST:
            raise ValueError(f"Line {line_number}: expected specialist={SPECIALIST!r}")
        messages = row.get("messages")
        if not isinstance(messages, list) or len(messages) < 2:
            raise ValueError(f"Line {line_number}: messages must contain at least two entries")
        if not any(m.get("role") == "user" for m in messages):
            raise ValueError(f"Line {line_number}: missing user message")
        assistant = [m for m in messages if m.get("role") == "assistant"]
        if not assistant:
            raise ValueError(f"Line {line_number}: missing assistant answer")
        for answer in assistant:
            payload = json.loads(answer["content"])
            if not isinstance(payload.get("reply"), str) or not isinstance(payload.get("actions"), list):
                raise ValueError(f"Line {line_number}: assistant output must contain reply and actions")
            for action in payload["actions"]:
                if action.get("type") == "CREATE_MODEL_BLUEPRINT":
                    if not isinstance(action.get("objects"), list) or not action["objects"]:
                        raise ValueError(f"Line {line_number}: empty model blueprint")
        rows.append(row)
    if not rows:
        raise ValueError("Dataset is empty")
    return rows, digest


def main() -> None:
    args = parse_args()
    data_path = Path(args.data)
    rows, dataset_sha256 = validate_jsonl(data_path)
    print(f"Validated {len(rows)} {SPECIALIST} examples; SHA-256={dataset_sha256}")

    dataset = load_dataset("json", data_files=str(data_path), split="train")
    dataset = dataset.filter(lambda row: row["specialist"] == SPECIALIST)
    dataset = dataset.remove_columns([name for name in dataset.column_names if name != "messages"])
    if len(dataset) != len(rows):
        raise RuntimeError("Dataset filtering changed the validated example count")

    tokenizer = AutoTokenizer.from_pretrained(args.model)
    model = AutoModelForCausalLM.from_pretrained(
        args.model,
        torch_dtype=torch.bfloat16,
        attn_implementation="eager",
        quantization_config=Mxfp4Config(dequantize=True),
        use_cache=False,
        device_map="auto",
    )
    model.config.use_cache = False
    model.gradient_checkpointing_enable()

    lora_config = LoraConfig(
        r=8,
        lora_alpha=16,
        target_modules="all-linear",
        target_parameters=EXPERT_TARGETS,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
    )
    model = get_peft_model(model, lora_config)
    model.print_trainable_parameters()

    training_args = SFTConfig(
        output_dir=args.output_dir,
        learning_rate=2e-4,
        num_train_epochs=args.epochs,
        per_device_train_batch_size=args.batch_size,
        gradient_accumulation_steps=args.gradient_accumulation,
        gradient_checkpointing=True,
        logging_steps=1,
        save_strategy="epoch",
        save_total_limit=2,
        max_length=args.max_length,
        warmup_ratio=0.03,
        lr_scheduler_type="cosine",
        bf16=True,
        report_to="none",
        dataset_num_proc=1,
    )
    trainer = SFTTrainer(
        model=model,
        args=training_args,
        train_dataset=dataset,
        processing_class=tokenizer,
    )
    trainer.train()
    trainer.save_model(args.output_dir)
    tokenizer.save_pretrained(args.output_dir)

    metadata = {
        "specialist": SPECIALIST,
        "base_model": args.model,
        "dataset_path": str(data_path),
        "dataset_sha256": dataset_sha256,
        "examples": len(rows),
        "epochs": args.epochs,
        "max_length": args.max_length,
        "status": "pilot-only; requires held-out evaluation and serving-compatibility tests",
    }
    Path(args.output_dir, "mega-training-metadata.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Saved pilot adapter to {args.output_dir}. It has NOT been promoted to production.")


if __name__ == "__main__":
    main()
