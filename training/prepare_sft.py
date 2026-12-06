#!/usr/bin/env python3
"""Convert reviewed MEGA examples into a normalized chat SFT JSONL file."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

ALLOWED_SPECIALISTS = {
    "mega-chat", "mega-director", "mega-build", "mega-scripting",
    "mega-ui", "mega-fx", "mega-gameplay", "qa", "mega-qa",
}


def normalize(row: dict, line_number: int, include_unverified: bool) -> dict | None:
    specialist = row.get("specialist")
    if specialist not in ALLOWED_SPECIALISTS:
        raise ValueError(f"Line {line_number}: unknown specialist {specialist!r}")

    license_record = row.get("license")
    if not isinstance(license_record, str) or not license_record.strip():
        raise ValueError(f"Line {line_number}: missing provenance/license record.")

    if row.get("verified") is not True and not include_unverified:
        return None

    messages = row.get("messages")
    if not isinstance(messages, list):
        # Support the old Gemini JSONL export, but only when specialist metadata
        # is present in the row; the legacy export does not always preserve it.
        contents = row.get("contents")
        if not isinstance(contents, list):
            raise ValueError(f"Line {line_number}: messages[] is required.")
        messages = []
        system_instruction = row.get("systemInstruction")
        if isinstance(system_instruction, dict):
            system_text = "\n".join(
                part.get("text", "")
                for part in system_instruction.get("parts", [])
                if isinstance(part, dict) and isinstance(part.get("text"), str)
            ).strip()
            if system_text:
                messages.append({"role": "system", "content": system_text})
        for item in contents:
            if not isinstance(item, dict):
                continue
            role = "assistant" if item.get("role") == "model" else item.get("role")
            if role not in {"user", "assistant"}:
                continue
            content = "\n".join(
                part.get("text", "")
                for part in item.get("parts", [])
                if isinstance(part, dict) and isinstance(part.get("text"), str)
            ).strip()
            if content:
                messages.append({"role": role, "content": content})

    clean = []
    for item in messages:
        if not isinstance(item, dict):
            raise ValueError(f"Line {line_number}: message must be an object.")
        role, content = item.get("role"), item.get("content")
        if role not in {"system", "user", "assistant"} or not isinstance(content, str) or not content.strip():
            raise ValueError(f"Line {line_number}: invalid role or empty message.")
        clean.append({"role": role, "content": content.strip()})

    if not any(item["role"] == "user" for item in clean) or clean[-1]["role"] != "assistant":
        raise ValueError(f"Line {line_number}: conversation must have a user turn and end with assistant.")

    try:
        answer = json.loads(clean[-1]["content"])
    except json.JSONDecodeError as exc:
        raise ValueError(f"Line {line_number}: final assistant answer is not JSON.") from exc
    if not isinstance(answer, dict) or not isinstance(answer.get("reply"), str):
        raise ValueError(f"Line {line_number}: assistant JSON must include reply:string.")
    if specialist == "mega-director":
        if not isinstance(answer.get("tasks"), list):
            raise ValueError(f"Line {line_number}: Director JSON must include tasks:array.")
    elif not isinstance(answer.get("actions"), list):
        raise ValueError(f"Line {line_number}: specialist JSON must include actions:array.")

    return {
        "specialist": specialist,
        "source_id": row.get("source_id", f"line-{line_number}"),
        "license": license_record.strip(),
        "verified": row.get("verified") is True,
        "messages": clean,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", action="append", required=True, help="Input JSONL; repeat for multiple files.")
    parser.add_argument("--output", default="training/sft/mega-roblox-sft.jsonl")
    parser.add_argument("--include-unverified", action="store_true", help="Only for experiments; not for accepted training.")
    args = parser.parse_args()

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    seen, written, skipped = set(), 0, 0
    with output.open("w", encoding="utf-8", newline="\n") as destination:
        for input_name in args.input:
            source = Path(input_name)
            for line_number, raw in enumerate(source.read_text(encoding="utf-8").splitlines(), 1):
                if not raw.strip():
                    continue
                row = json.loads(raw)
                normalized = normalize(row, line_number, args.include_unverified)
                if normalized is None:
                    skipped += 1
                    continue
                signature = json.dumps(
                    {"specialist": normalized["specialist"], "messages": normalized["messages"]},
                    ensure_ascii=False,
                    sort_keys=True,
                )
                if signature in seen:
                    skipped += 1
                    continue
                seen.add(signature)
                destination.write(json.dumps(normalized, ensure_ascii=False) + "\n")
                written += 1

    print(json.dumps({"written": written, "skipped": skipped, "output": str(output)}, indent=2))
    if written == 0:
        raise SystemExit("No eligible examples. Review data and mark human-approved rows verified:true.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
