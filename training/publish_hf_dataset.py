#!/usr/bin/env python3
"""Publish reviewed MEGA Gemini tuning data to a Hugging Face Dataset repository.

The Hub stores/version-controls data. This script does NOT train Gemini.
Keep the dataset private by default; never put API keys or personal data in it.
"""
from __future__ import annotations

import argparse
import os
from pathlib import Path

from huggingface_hub import HfApi


def main() -> None:
    parser = argparse.ArgumentParser(description="Upload MEGA training data to Hugging Face Hub.")
    parser.add_argument("--repo-id", default=os.getenv("HF_DATASET_REPO", "Angiblox/mega-gemini-data"),
                        help="Dataset repo, e.g. account/mega-gemini-data")
    parser.add_argument("--input-dir", default="training/exports")
    parser.add_argument("--public", action="store_true",
                        help="Make the dataset public. Private is the default.")
    args = parser.parse_args()

    token = os.getenv("HF_TOKEN", "").strip()
    if not token:
        raise SystemExit("Missing HF_TOKEN. Set it locally; never paste the token into chat or commit it.")
    if not args.repo_id or "/" not in args.repo_id:
        raise SystemExit("Set --repo-id or HF_DATASET_REPO to your-account/dataset-name.")

    folder = Path(args.input_dir)
    files = sorted(folder.glob("*.jsonl"))
    if not files:
        raise SystemExit(f"No JSONL exports found in {folder}. Run prepare_gemini_dataset.py first.")

    api = HfApi(token=token)
    api.create_repo(
        repo_id=args.repo_id,
        repo_type="dataset",
        private=not args.public,
        exist_ok=True,
    )
    for file_path in files:
        api.upload_file(
            path_or_fileobj=str(file_path),
            path_in_repo=f"data/{file_path.name}",
            repo_id=args.repo_id,
            repo_type="dataset",
            commit_message=f"Add reviewed MEGA Gemini dataset: {file_path.name}",
        )
        print(f"Uploaded data/{file_path.name}")

    # Publish the specialist registry as a dedicated folder in the HF dataset.
    # These are role specifications and runtime references, not trained weights.
    agent_folder = Path("training/huggingface/agents")
    if agent_folder.exists():
        api.upload_folder(
            folder_path=str(agent_folder),
            path_in_repo="agents",
            repo_id=args.repo_id,
            repo_type="dataset",
            commit_message="Publish MEGA specialist registry",
        )
        print("Uploaded agents/ specialist registry")

    print(f"Dataset repository updated: https://huggingface.co/datasets/{args.repo_id}")
    print("Hugging Face stores the dataset; it has not trained or tuned Gemini.")


if __name__ == "__main__":
    main()
