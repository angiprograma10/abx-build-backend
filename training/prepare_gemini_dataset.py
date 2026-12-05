#!/usr/bin/env python3
"""Convert MEGA's reviewed examples to Gemini supervised-tuning JSONL.

This script only prepares data. It does not call Gemini, create a tuning job,
or train model weights. Gemini tuning is performed separately on Google Cloud.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ALLOWED_SPECIALISTS = {
    "mega-build", "mega-scripting", "mega-ui", "mega-fx",
    "mega-gameplay", "mega-director", "mega-qa",
}


def convert_row(row: dict, line_number: int) -> dict:
    specialist = row.get("specialist")
    if specialist not in ALLOWED_SPECIALISTS:
        raise ValueError(f"Line {line_number}: unknown specialist {specialist!r}")

    messages = row.get("messages")
    if not isinstance(messages, list) or len(messages) < 2:
        raise ValueError(f"Line {line_number}: messages must contain at least two entries")

    system_parts: list[str] = []
    contents: list[dict] = []
    saw_user = False
    saw_model = False

    for message in messages:
        role = message.get("role")
        content = message.get("content")
        if not isinstance(content, str) or not content.strip():
            raise ValueError(f"Line {line_number}: message content must be non-empty text")
        if role == "system":
            system_parts.append(content.strip())
        elif role == "user":
            contents.append({"role": "user", "parts": [{"text": content.strip()}]})
            saw_user = True
        elif role == "assistant":
            try:
                answer = json.loads(content)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Line {line_number}: assistant output is not JSON: {exc}") from exc
            if not isinstance(answer.get("reply"), str) or not isinstance(answer.get("actions"), list):
                raise ValueError(f"Line {line_number}: assistant JSON must contain reply and actions")
            contents.append({"role": "model", "parts": [{"text": json.dumps(answer, ensure_ascii=False)}]})
            saw_model = True
        else:
            raise ValueError(f"Line {line_number}: unsupported role {role!r}")

    if not saw_user or not saw_model:
        raise ValueError(f"Line {line_number}: each example needs user and assistant messages")

    result = {"contents": contents}
    if system_parts:
        result["systemInstruction"] = {
            "role": "system",
            "parts": [{"text": "\n\n".join(system_parts)}],
        }
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare Gemini tuning JSONL from MEGA examples.")
    parser.add_argument("--input", default="training/mega-build-pilot.jsonl")
    parser.add_argument("--output", default="training/exports/mega-build-gemini.jsonl")
    parser.add_argument("--min-examples", type=int, default=1,
                        help="Minimum examples required; use 100 before a serious tuning run.")
    args = parser.parse_args()

    source = Path(args.input)
    destination = Path(args.output)
    rows = []
    for line_number, line in enumerate(source.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            rows.append(convert_row(json.loads(line), line_number))
        except json.JSONDecodeError as exc:
            raise SystemExit(f"Invalid JSON on line {line_number}: {exc}") from exc

    if len(rows) < args.min_examples:
        raise SystemExit(f"Only {len(rows)} examples found; minimum required is {args.min_examples}.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("w", encoding="utf-8", newline="\n") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")

    print(f"Prepared {len(rows)} Gemini examples: {destination}")
    if len(rows) < 100:
        print("WARNING: pilot dataset only. Google recommends starting with at least 100 examples.")
    print("No model was trained and no paid cloud job was started.")


if __name__ == "__main__":
    main()
