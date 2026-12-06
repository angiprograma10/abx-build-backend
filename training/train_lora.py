#!/usr/bin/env python3
"""Fine-tune an open code model with a verified MEGA Roblox LoRA dataset."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import torch
from datasets import load_dataset
from peft import LoraConfig, get_peft_model
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    DataCollatorForSeq2Seq,
    Trainer,
    TrainingArguments,
)


def load_jsonl(path: Path):
    rows = []
    with path.open("r", encoding="utf-8") as handle:
        for line_no, raw in enumerate(handle, start=1):
            if not raw.strip():
                continue
            row = json.loads(raw)
            if row.get("verified") is not True:
                continue
            if (
                not isinstance(row.get("specialist"), str)
                or not isinstance(row.get("messages"), list)
                or not isinstance(row.get("license"), str)
                or not row.get("license", "").strip()
            ):
                raise ValueError(f"Invalid SFT row or missing provenance on line {line_no}.")
            rows.append(row)
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", required=True, help="Verified SFT JSONL file.")
    parser.add_argument("--base-model", default="Qwen/Qwen2.5-Coder-1.5B-Instruct")
    parser.add_argument("--output-dir", default="./mega-roblox-lora")
    parser.add_argument("--max-seq-length", type=int, default=4096)
    parser.add_argument("--epochs", type=float, default=1.0)
    parser.add_argument("--learning-rate", type=float, default=1e-4)
    parser.add_argument("--push-to-hub", help="Optional model repo, e.g. Angiblox/mega-roblox-core.")
    parser.add_argument("--public", action="store_true", help="Publish the adapter publicly; private is default.")
    args = parser.parse_args()

    if not torch.cuda.is_available():
        raise SystemExit(
            "No CUDA GPU detected. This script requires an available GPU. "
            "It does not pretend that Hugging Face Dataset storage performs training."
        )

    rows = load_jsonl(Path(args.dataset))
    if not rows:
        raise SystemExit("No verified training examples found.")
    dataset = load_dataset("json", data_files=args.dataset, split="train")
    dataset = dataset.filter(lambda row: row.get("verified") is True)

    tokenizer = AutoTokenizer.from_pretrained(args.base_model)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    def tokenize_row(row):
        messages = row["messages"]
        input_ids = tokenizer.apply_chat_template(
            messages,
            tokenize=True,
            add_generation_prompt=False,
        )
        if hasattr(input_ids, "input_ids"):
            input_ids = input_ids.input_ids
        input_ids = list(input_ids)
        labels = [-100] * len(input_ids)

        # Learn from MEGA's verified assistant answers, not from user prompts
        # or system instructions. Each assistant answer includes its end marker.
        for index, message in enumerate(messages):
            if message.get("role") != "assistant":
                continue

            prefix_ids = tokenizer.apply_chat_template(
                messages[:index],
                tokenize=True,
                add_generation_prompt=True,
            )
            completed_ids = tokenizer.apply_chat_template(
                messages[:index + 1],
                tokenize=True,
                add_generation_prompt=False,
            )
            if hasattr(prefix_ids, "input_ids"):
                prefix_ids = prefix_ids.input_ids
            if hasattr(completed_ids, "input_ids"):
                completed_ids = completed_ids.input_ids
            prefix_ids = list(prefix_ids)
            completed_ids = list(completed_ids)

            start = len(prefix_ids)
            end = len(completed_ids)
            if input_ids[:end] != completed_ids:
                raise ValueError(
                    "The tokenizer chat template changed across assistant-turn boundaries. "
                    "Use a model tokenizer with a stable chat template."
                )
            if end <= start:
                raise ValueError("Empty assistant completion in a training example.")
            labels[start:end] = input_ids[start:end]

        if not any(token != -100 for token in labels):
            raise ValueError("No assistant target tokens found in a verified training example.")

        # Keep the most recent portion so a long request does not truncate the
        # assistant completion at the right edge.
        if len(input_ids) > args.max_seq_length:
            input_ids = input_ids[-args.max_seq_length:]
            labels = labels[-args.max_seq_length:]
        if not any(token != -100 for token in labels):
            raise ValueError(
                "The sequence limit removed every assistant target token. "
                "Increase --max-seq-length for this example."
            )

        return {
            "input_ids": input_ids,
            "attention_mask": [1] * len(input_ids),
            "labels": labels,
        }

    tokenized = dataset.map(
        tokenize_row,
        remove_columns=dataset.column_names,
        desc="Tokenizing verified MEGA examples",
    )

    dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    model = AutoModelForCausalLM.from_pretrained(
        args.base_model,
        torch_dtype=dtype,
        low_cpu_mem_usage=True,
    )
    model.config.use_cache = False
    model.gradient_checkpointing_enable()
    model.enable_input_require_grads()

    lora = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=[
            "q_proj", "k_proj", "v_proj", "o_proj",
            "gate_proj", "up_proj", "down_proj",
        ],
    )
    model = get_peft_model(model, lora)
    model.print_trainable_parameters()

    training_args = TrainingArguments(
        output_dir=args.output_dir,
        num_train_epochs=args.epochs,
        per_device_train_batch_size=1,
        gradient_accumulation_steps=8,
        learning_rate=args.learning_rate,
        warmup_ratio=0.03,
        logging_steps=5,
        save_strategy="epoch",
        save_total_limit=2,
        bf16=dtype == torch.bfloat16,
        fp16=dtype == torch.float16,
        gradient_checkpointing=True,
        optim="adamw_torch",
        report_to="none",
        remove_unused_columns=False,
    )
    trainer = Trainer(
        model=model,
        args=training_args,
        train_dataset=tokenized,
        data_collator=DataCollatorForSeq2Seq(
            tokenizer=tokenizer,
            padding=True,
            label_pad_token_id=-100,
        ),
    )
    trainer.train()
    trainer.save_model(args.output_dir)
    tokenizer.save_pretrained(args.output_dir)

    if args.push_to_hub:
        trainer.model.push_to_hub(args.push_to_hub, private=not args.public)
        tokenizer.push_to_hub(args.push_to_hub, private=not args.public)

    print(f"MEGA LoRA adapter saved to {args.output_dir}")
    print(f"Base model: {args.base_model}")
    print(f"Verified training examples: {len(rows)}")


if __name__ == "__main__":
    main()
