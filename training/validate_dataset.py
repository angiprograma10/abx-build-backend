#!/usr/bin/env python3
"""Validate MEGA specialist chat examples before publishing or training."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path

SPECIALISTS = {
    "mega-chat", "mega-director", "mega-build", "mega-scripting",
    "mega-ui", "mega-fx", "mega-gameplay", "qa", "mega-qa",
}
SECRET_PATTERNS = [
    re.compile(r"hf_[A-Za-z0-9]{20,}"),
    re.compile(r"AIza[0-9A-Za-z_\-]{25,}"),
    re.compile(r"sk-[A-Za-z0-9_\-]{20,}"),
]


def validate(path: Path) -> dict:
    errors, warnings = [], []
    ids, signatures = set(), set()
    specialist_counts = Counter()
    total = verified = 0

    with path.open("r", encoding="utf-8") as handle:
        for line_no, raw in enumerate(handle, start=1):
            if not raw.strip():
                continue
            total += 1
            try:
                row = json.loads(raw)
            except json.JSONDecodeError as exc:
                errors.append(f"Line {line_no}: invalid JSON ({exc.msg}).")
                continue
            if not isinstance(row, dict):
                errors.append(f"Line {line_no}: row must be a JSON object.")
                continue

            specialist = row.get("specialist")
            if specialist not in SPECIALISTS:
                errors.append(f"Line {line_no}: unsupported specialist '{specialist}'.")
            else:
                specialist_counts[specialist] += 1

            source_id = row.get("source_id")
            if source_id is not None:
                if not isinstance(source_id, str) or not source_id.strip():
                    errors.append(f"Line {line_no}: source_id must be a non-empty string.")
                elif source_id in ids:
                    errors.append(f"Line {line_no}: duplicate source_id '{source_id}'.")
                else:
                    ids.add(source_id)

            license_name = row.get("license")
            if not isinstance(license_name, str) or not license_name.strip():
                errors.append(f"Line {line_no}: missing license/provenance.")
            if "verified" in row and not isinstance(row["verified"], bool):
                errors.append(f"Line {line_no}: verified must be boolean.")
            elif row.get("verified") is True:
                verified += 1
            else:
                warnings.append(f"Line {line_no}: not marked verified; excluded from training by default.")

            messages = row.get("messages")
            if not isinstance(messages, list) or len(messages) < 2:
                errors.append(f"Line {line_no}: messages must contain at least two turns.")
                continue

            roles, normalized = [], []
            for index, item in enumerate(messages):
                if not isinstance(item, dict):
                    errors.append(f"Line {line_no}: message {index} must be an object.")
                    continue
                role, content = item.get("role"), item.get("content")
                if role not in {"system", "user", "assistant"}:
                    errors.append(f"Line {line_no}: message {index} has an invalid role.")
                if not isinstance(content, str) or not content.strip():
                    errors.append(f"Line {line_no}: message {index} has empty content.")
                    continue
                for pattern in SECRET_PATTERNS:
                    if pattern.search(content):
                        errors.append(f"Line {line_no}: possible credential/token detected.")
                        break
                roles.append(role)
                normalized.append({"role": role, "content": content.strip()})

            if "user" not in roles or "assistant" not in roles:
                errors.append(f"Line {line_no}: example requires user and assistant turns.")
            if roles and roles[-1] != "assistant":
                errors.append(f"Line {line_no}: final turn must be assistant output.")

            fingerprint = json.dumps(
                {"specialist": specialist, "messages": normalized},
                ensure_ascii=False,
                sort_keys=True,
            )
            if fingerprint in signatures:
                errors.append(f"Line {line_no}: duplicate conversation for the same specialist.")
            signatures.add(fingerprint)

            # All creation/engineering targets must be explicit structured JSON.
            for item in messages:
                if isinstance(item, dict) and item.get("role") == "assistant":
                    try:
                        parsed = json.loads(item.get("content", ""))
                    except (TypeError, json.JSONDecodeError):
                        errors.append(f"Line {line_no}: assistant answer is not valid JSON.")
                        break
                    if not isinstance(parsed, dict) or not isinstance(parsed.get("reply"), str):
                        errors.append(f"Line {line_no}: assistant JSON must contain reply:string.")
                        break
                    if specialist == "mega-director":
                        if not isinstance(parsed.get("tasks"), list):
                            errors.append(f"Line {line_no}: Director answer must contain tasks:array.")
                            break
                    elif not isinstance(parsed.get("actions"), list):
                        errors.append(f"Line {line_no}: specialist answer must contain actions:array.")
                        break

    if total == 0:
        errors.append("Dataset contains no examples.")
    if verified == 0:
        warnings.append("No verified examples yet; do not start fine-tuning.")

    return {
        "file": str(path),
        "total": total,
        "verified": verified,
        "unverified": total - verified,
        "specialists": dict(specialist_counts),
        "errors": errors,
        "warnings": warnings,
        "valid": not errors,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    report = validate(args.dataset)
    rendered = json.dumps(report, ensure_ascii=False, indent=2)
    print(rendered)
    if args.report:
        args.report.write_text(rendered + "\n", encoding="utf-8")
    return 0 if report["valid"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
