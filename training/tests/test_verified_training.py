"""Regression tests: unreviewed MEGA examples must never enter LoRA training."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from train_specialist import load_jsonl, select_verified_rows, split_by_project


class VerifiedTrainingGateTests(unittest.TestCase):
    def test_only_human_verified_rows_are_selected(self):
        answer = json.dumps({"reply": "Created.", "actions": []})
        rows = [
            {
                "specialist": "mega-build",
                "source_id": "approved-001",
                "license": "CC0-1.0; original synthetic example",
                "verified": True,
                "project_id": "project-a",
                "messages": [
                    {"role": "system", "content": "You are MEGA BUILD."},
                    {"role": "user", "content": "Create one block."},
                    {"role": "assistant", "content": answer},
                ],
            },
            {
                "specialist": "mega-build",
                "source_id": "seed-001",
                "license": "CC0-1.0; original synthetic example",
                "verified": False,
                "project_id": "project-b",
                "messages": [
                    {"role": "system", "content": "You are MEGA BUILD."},
                    {"role": "user", "content": "Create a sphere."},
                    {"role": "assistant", "content": answer},
                ],
            },
        ]
        with tempfile.TemporaryDirectory() as directory:
            dataset = Path(directory) / "examples.jsonl"
            dataset.write_text("\n".join(json.dumps(row) for row in rows) + "\n", encoding="utf-8")
            loaded = load_jsonl(dataset)

        selected, excluded = select_verified_rows(loaded)
        self.assertEqual(len(selected), 1)
        self.assertEqual(selected[0].source, "approved-001")
        self.assertTrue(selected[0].verified)
        self.assertEqual(excluded, 1)

    def test_empty_approved_set_stays_empty(self):
        from train_specialist import Example
        rows = [Example(specialist="mega-ui", messages=[], verified=False)]
        selected, excluded = select_verified_rows(rows)
        self.assertEqual(selected, [])
        self.assertEqual(excluded, 1)

    def test_verified_rows_require_project_grouping_metadata(self):
        row = {
            "specialist": "mega-build",
            "source_id": "approved-no-project",
            "license": "CC0-1.0; original synthetic example",
            "verified": True,
            "messages": [
                {"role": "system", "content": "You are MEGA BUILD."},
                {"role": "user", "content": "Create one block."},
                {"role": "assistant", "content": json.dumps({"reply": "Created.", "actions": []})},
            ],
        }
        with tempfile.TemporaryDirectory() as directory:
            dataset = Path(directory) / "examples.jsonl"
            dataset.write_text(json.dumps(row) + "\\n", encoding="utf-8")
            with self.assertRaises(SystemExit):
                load_jsonl(dataset)

    def test_project_split_never_leaks_projects_between_train_and_validation(self):
        from train_specialist import Example
        rows = [
            Example(specialist="mega-build", messages=[], project_id=f"project-{index}")
            for index in range(10)
        ]
        train, validation = split_by_project(rows, seed=42, validation_ratio=0.2)
        train_projects = {row.project_id for row in train}
        validation_projects = {row.project_id for row in validation}
        self.assertTrue(train_projects)
        self.assertTrue(validation_projects)
        self.assertTrue(train_projects.isdisjoint(validation_projects))

    def test_project_split_rejects_too_few_independent_projects(self):
        from train_specialist import Example
        rows = [
            Example(specialist="mega-build", messages=[], project_id=f"project-{index}")
            for index in range(4)
        ]
        with self.assertRaises(SystemExit):
            split_by_project(rows, seed=42, validation_ratio=0.2)


if __name__ == "__main__":
    unittest.main()
