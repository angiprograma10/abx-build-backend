# MEGA — Hugging Face dataset workspace

This repository is intended to hold MEGA's reviewed, original training examples and versioned Gemini tuning exports.

## Important boundary

Hugging Face Hub is used here for dataset storage, version history and collaboration. **It does not fine-tune Google's proprietary Gemini models.** A Gemini supervised-tuning job must be submitted through Google's Gemini Enterprise Agent Platform / Vertex AI, using a Google Cloud Storage dataset URI. That training service may incur charges; do not start a job without checking the current billing and getting the account owner's approval.

The Hugging Face free plan has best-effort public storage and a stated 100 GB private-storage allowance. This is storage, not free GPU training. Gradio/Docker Spaces have additional plan and compute requirements; do not assume a free Space can run a training job.

## Files

- `mega-build-gemini.jsonl`: prepared Gemini-format examples for MEGA BUILD.
- Future specialist datasets should be separated by role and split into train/validation/test by project, not by near-duplicate row.

## Prepare and upload

From the project root:

```bash
python training/prepare_gemini_dataset.py --input training/mega-build-pilot.jsonl --output training/exports/mega-build-gemini.jsonl
```

Install the uploader dependency:

```bash
python -m pip install -r training/huggingface-requirements.txt
```

The uploader is preconfigured for `Angiblox/mega-gemini-data`. You can override it with `HF_DATASET_REPO` if needed. Set `HF_TOKEN` as a local environment variable, then run:

```bash
python training/publish_hf_dataset.py
```

Private is the default. Use `--public` only after checking that every example is original, safe to publish and contains no secrets or personal information. Never put a Hugging Face token, Gemini key, or Google Cloud credential in the repository.

## Gemini tuning path

1. Build at least 100 high-quality examples for a first experiment; the current three-example BUILD file is only a format pilot.
2. Review and split examples into train, validation and test sets by project/source.
3. Export to Gemini JSONL with `prepare_gemini_dataset.py`.
4. Upload the exported JSONL to Google Cloud Storage in the same project/region used for tuning.
5. Only if an adult project/account owner approves the billing setup, create a supervised-tuning job for a supported Gemini model in Google's platform.
6. Evaluate the tuned Gemini against a fixed holdout set before changing MEGA production.

Official references:
- https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/tuning/supervised-tuning
- https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/tuning/supervised-tuning/prepare-data
- https://huggingface.co/docs/hub/storage-limits
- https://huggingface.co/docs/hub/spaces-overview
