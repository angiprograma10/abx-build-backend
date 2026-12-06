#!/usr/bin/env python3
"""Publish versioned MEGA raw examples, SFT exports and specialist registry to Hugging Face."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

from huggingface_hub import HfApi


def upload_files(api: HfApi, repo_id: str, files: list[Path], prefix: str, message: str) -> int:
    uploaded = 0
    for file_path in sorted(files):
        api.upload_file(
            path_or_fileobj=str(file_path),
            path_in_repo=f"{prefix}/{file_path.name}",
            repo_id=repo_id,
            repo_type="dataset",
            commit_message=f"{message}: {file_path.name}",
        )
        print(f"Uploaded {prefix}/{file_path.name}")
        uploaded += 1
    return uploaded


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repo-id",
        default=os.getenv("HF_DATASET_REPO", "Angiblox/mega-gemini-data"),
        help="Existing dataset repository; historical name is kept for compatibility.",
    )
    parser.add_argument("--public", action="store_true", help="Create a public dataset. Private is default.")
    parser.add_argument("--root", default="training")
    args = parser.parse_args()

    token = os.getenv("HF_TOKEN", "").strip()
    if not token:
        raise SystemExit("Missing HF_TOKEN Actions secret. Do not paste the token into source code or chat.")
    if not args.repo_id or "/" not in args.repo_id:
        raise SystemExit("Set --repo-id or HF_DATASET_REPO to account/dataset-name.")

    root = Path(args.root)
    api = HfApi(token=token)
    api.create_repo(
        repo_id=args.repo_id,
        repo_type="dataset",
        private=not args.public,
        exist_ok=True,
    )

    total = 0
    # Original MEGA schema: role-labeled examples with specialist/source/license metadata.
    raw_files = list(root.glob("mega-*.jsonl"))
    total += upload_files(api, args.repo_id, raw_files, "raw", "Add original MEGA Roblox examples")

    # Verified SFT conversations are separate from unverified raw examples.
    sft_files = list((root / "sft").glob("*.jsonl")) if (root / "sft").exists() else []
    total += upload_files(api, args.repo_id, sft_files, "sft", "Add normalized MEGA SFT dataset")

    # Keep the former Gemini export for compatibility with the current RAG examples.
    legacy_files = list((root / "exports").glob("*.jsonl")) if (root / "exports").exists() else []
    total += upload_files(api, args.repo_id, legacy_files, "legacy-gemini", "Add legacy Gemini-format export")

    schema = root / "dataset.schema.json"
    if schema.exists():
        api.upload_file(
            path_or_fileobj=str(schema),
            path_in_repo="schema/mega-specialist-example.schema.json",
            repo_id=args.repo_id,
            repo_type="dataset",
            commit_message="Publish MEGA dataset schema",
        )
        total += 1

    readme = root / "huggingface" / "README.md"
    if readme.exists():
        api.upload_file(
            path_or_fileobj=str(readme),
            path_in_repo="README.md",
            repo_id=args.repo_id,
            repo_type="dataset",
            commit_message="Update MEGA dataset card",
        )
        total += 1

    agent_folder = root / "huggingface" / "agents"
    if agent_folder.exists():
        api.upload_folder(
            folder_path=str(agent_folder),
            path_in_repo="agents",
            repo_id=args.repo_id,
            repo_type="dataset",
            commit_message="Publish MEGA specialist registry and playbooks",
        )
        print("Uploaded agents/ specialist registry")
        total += 1

    print(f"Dataset repository updated: https://huggingface.co/datasets/{args.repo_id}")
    print(f"Upload operations completed: {total}")
    print("Raw data, verified SFT, legacy Gemini exports and agent specifications are stored separately.")
    print("This workflow publishes data only; it does not train or deploy a model.")


if __name__ == "__main__":
    main()
