"""Regression tests for interactive and multi-pass stress, transcripts, replay, and fixate."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from probhub.io import read_yaml, write_yaml
from probhub.linting import lint_problem
from probhub.stressing import stress_problem
from probhub.workspace import load_workspace, select_entries


def _write_problem_md(problem_dir: Path, title: str) -> None:
    (problem_dir / "problem.md").write_text(
        f"# {title}\n\n"
        "## 题目描述\n\n给定一个正整数 $n$。\n\n"
        "## 输入格式\n\n一行一个整数 $n$。\n\n"
        "## 输出格式\n\n按协议交互或输出。\n",
        encoding="utf-8",
    )


def _create_base_workspace(root: Path, problem_id: str, config: dict) -> Path:
    (root / ".probhub").mkdir(parents=True, exist_ok=True)
    (root / "typst-statement" / "Contest").mkdir(parents=True, exist_ok=True)
    (root / "typst-statement" / "Contest" / "main.typ").write_text("// stub\n", encoding="utf-8")
    write_yaml(
        root / ".probhub" / "workspace.yaml",
        {
            "schema_version": 1,
            "contest": {"title": "Stress Suite", "subtitle": "Contest"},
            "typst": {"directory": "typst-statement/Contest"},
            "problems": [{"id": problem_id, "directory": problem_id}],
        },
    )
    problem_dir = root / problem_id
    (problem_dir / "code").mkdir(parents=True, exist_ok=True)
    (problem_dir / "data" / "sample").mkdir(parents=True, exist_ok=True)
    (problem_dir / "data" / "secret").mkdir(parents=True, exist_ok=True)
    (problem_dir / "data" / "sample" / "1.in").write_text("5\n", encoding="utf-8")
    (problem_dir / "data" / "sample" / "1.ans").write_text("", encoding="utf-8")
    (problem_dir / "data" / "secret" / "01.in").write_text("7\n", encoding="utf-8")
    (problem_dir / "data" / "secret" / "01.ans").write_text("", encoding="utf-8")
    _write_problem_md(problem_dir, problem_id)
    write_yaml(problem_dir / "probhub.yaml", config)
    return problem_dir


class InteractiveAndMultiPassStressTests(unittest.TestCase):
    def _build_interactive_problem(self, root: Path, problem_id: str = "I01") -> tuple[Path, dict]:
        config = {
            "schema_version": 1,
            "id": problem_id,
            "name": "Interactive Guess",
            "limits": {"time": 1, "memory": 256, "output": 8, "processes": 32},
            "judge": {
                "type": "interactive",
                "validator": "code/validator.py",
                "interactor": "code/interactor.py",
                "interactive": {"idle_limit": 0.4, "transcript_limit": 4096},
            },
            "solutions": {
                "accepted": ["code/std.py"],
                "wrong": [
                    {
                        "file": "code/wrong.py",
                        "expected": {"status": ["WA"], "forbid": ["FAIL"]},
                    }
                ],
            },
            "stress": {
                "generator": "code/gen.py",
                "args": ["{seed}", "{round}"],
                "rounds": 5,
                "time_limit": 2.0,
                "tool_timeout": 5.0,
            },
        }
        problem_dir = _create_base_workspace(root, problem_id, config)
        code = problem_dir / "code"
        (code / "gen.py").write_text(
            "import sys\n"
            "seed = int(sys.argv[1])\n"
            "print((seed % 10) + 1)\n",
            encoding="utf-8",
        )
        (code / "validator.py").write_text(
            "import sys\n"
            "n = int(sys.stdin.read().strip())\n"
            "assert 1 <= n <= 100\n",
            encoding="utf-8",
        )
        (code / "interactor.py").write_text(
            "import sys\n"
            "from pathlib import Path\n"
            "secret = int(Path(sys.argv[1]).read_text(encoding='utf-8').strip())\n"
            "print(secret, flush=True)\n"
            "line = sys.stdin.readline()\n"
            "if not line:\n"
            "    sys.stderr.write('unexpected eof\\n')\n"
            "    sys.exit(43)\n"
            "ans = int(line.strip())\n"
            "if ans == secret * 2:\n"
            "    sys.exit(42)\n"
            "sys.stderr.write(f'expected {secret * 2}, got {ans}\\n')\n"
            "sys.exit(43)\n",
            encoding="utf-8",
        )
        (code / "std.py").write_text(
            "import sys\n"
            "x = int(sys.stdin.readline().strip())\n"
            "print(x * 2, flush=True)\n",
            encoding="utf-8",
        )
        (code / "wrong.py").write_text(
            "import sys\n"
            "x = int(sys.stdin.readline().strip())\n"
            "print(x * 2 + (1 if x >= 4 else 0), flush=True)\n",
            encoding="utf-8",
        )
        return problem_dir, config

    def test_interactive_single_solution_pass_and_lint_allows_optional_brute(self):
        with tempfile.TemporaryDirectory(prefix="probhub-istress-pass-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._build_interactive_problem(root)
            _, ws = load_workspace(root)
            entry = select_entries(ws, [problem_dir.name])[0]
            lint = lint_problem(root, ws, entry)
            self.assertTrue(lint["ok"], lint["errors"])

            result = stress_problem(root, problem_dir, config, rounds=5, master_seed=1)
            self.assertTrue(result["ok"], result)
            self.assertEqual(result["status"], "passed")
            self.assertEqual(result["rounds_completed"], 5)

    def test_interactive_wa_persists_transcript_and_replays_cleanly(self):
        with tempfile.TemporaryDirectory(prefix="probhub-istress-wa-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._build_interactive_problem(root)
            # Break std on x >= 4
            (problem_dir / "code" / "std.py").write_text(
                "import sys\n"
                "x = int(sys.stdin.readline().strip())\n"
                "print(x * 2 + (1 if x >= 4 else 0), flush=True)\n",
                encoding="utf-8",
            )
            result = stress_problem(root, problem_dir, config, rounds=10, master_seed=1)
            self.assertFalse(result["ok"])
            self.assertEqual(result["status"], "counterexample")
            self.assertEqual(result["reason"], "accepted_wa")
            self.assertIsNotNone(result["counterexample"])
            self.assertIsNotNone(result["replay_command"])

            view = result["accepted"]["transcript_view"]
            self.assertEqual(view["mode"], "interactive")
            self.assertEqual(view["status"], "WA")
            self.assertEqual(len(view["rounds"]), 1)
            directions = [e["direction"] for e in view["rounds"][0]["entries"]]
            self.assertIn("interactor_to_solution", directions)
            self.assertIn("solution_to_interactor", directions)

            artifact_dir = root / result["counterexample"]
            transcript_file = artifact_dir / "accepted.transcript.json"
            self.assertTrue(transcript_file.is_file())
            saved_view = json.loads(transcript_file.read_text(encoding="utf-8"))
            self.assertEqual(saved_view["mode"], "interactive")
            self.assertEqual(saved_view["status"], "WA")

            # Replay still fails before fix
            replay_fail = stress_problem(root, problem_dir, config, replay="latest")
            self.assertFalse(replay_fail["ok"])
            self.assertEqual(replay_fail["status"], "counterexample")
            self.assertEqual(replay_fail["reason"], "accepted_wa")

            # Fix std and replay passes
            (problem_dir / "code" / "std.py").write_text(
                "import sys\n"
                "x = int(sys.stdin.readline().strip())\n"
                "print(x * 2, flush=True)\n",
                encoding="utf-8",
            )
            replay_ok = stress_problem(root, problem_dir, config, replay="latest")
            self.assertTrue(replay_ok["ok"], replay_ok)
            self.assertEqual(replay_ok["status"], "passed")

    def test_interactive_idle_timeout_sets_timeout_kind_in_transcript(self):
        with tempfile.TemporaryDirectory(prefix="probhub-istress-idle-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._build_interactive_problem(root)
            # Solution forgets to flush / stalls waiting
            (problem_dir / "code" / "std.py").write_text(
                "import sys, time\n"
                "x = int(sys.stdin.readline().strip())\n"
                "time.sleep(3)\n",
                encoding="utf-8",
            )
            result = stress_problem(root, problem_dir, config, rounds=2, master_seed=1)
            self.assertFalse(result["ok"])
            self.assertEqual(result["status"], "counterexample")
            self.assertEqual(result["reason"], "accepted_tle")
            self.assertEqual(result["accepted"]["timeout_kind"], "idle")
            view = result["accepted"]["transcript_view"]
            self.assertEqual(view["timeout_kind"], "idle")
            saved = json.loads(
                (root / result["counterexample"] / "accepted.transcript.json").read_text(encoding="utf-8")
            )
            self.assertEqual(saved["timeout_kind"], "idle")

    def test_interactive_interactor_fail_is_infrastructure_never_killer(self):
        with tempfile.TemporaryDirectory(prefix="probhub-istress-infra-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._build_interactive_problem(root)
            (problem_dir / "code" / "interactor.py").write_text(
                "import sys\n"
                "sys.stderr.write('internal interactor crash\\n')\n"
                "sys.exit(7)\n",
                encoding="utf-8",
            )
            result = stress_problem(
                root,
                problem_dir,
                config,
                rounds=2,
                master_seed=1,
                against="code/wrong.py",
            )
            self.assertFalse(result["ok"])
            self.assertEqual(result["status"], "infrastructure")
            self.assertEqual(result["reason"], "interactor_failed")

    def test_interactive_against_and_fixate_writes_empty_ans_and_passes_lint(self):
        with tempfile.TemporaryDirectory(prefix="probhub-istress-fixate-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._build_interactive_problem(root)
            result = stress_problem(
                root,
                problem_dir,
                config,
                rounds=10,
                master_seed=1,
                against="code/wrong.py",
                fixate="hack_inter_01",
                fixate_group="hack_interactive",
            )
            self.assertTrue(result["ok"], result)
            self.assertEqual(result["status"], "killer_found")
            self.assertEqual(result["reason"], "brute_wa")
            self.assertIn("fixated", result)
            self.assertEqual(result["fixated"]["case"], "hack_inter_01")
            self.assertEqual(result["fixated"]["group"], "hack_interactive")

            in_file = problem_dir / "data" / "secret" / "hack_inter_01.in"
            ans_file = problem_dir / "data" / "secret" / "hack_inter_01.ans"
            self.assertTrue(in_file.is_file())
            self.assertTrue(ans_file.is_file())
            self.assertEqual(ans_file.read_bytes(), b"")
            self.assertTrue((root / result["counterexample"] / "brute.transcript.json").is_file())

            live = read_yaml(problem_dir / "probhub.yaml")
            self.assertTrue(any(r.get("case") == "hack_inter_01" for r in live["data"]["recipes"]))
            self.assertTrue(any(g.get("name") == "hack_interactive" for g in live["data"]["groups"]))

            _, ws = load_workspace(root)
            entry = select_entries(ws, [problem_dir.name])[0]
            lint = lint_problem(root, ws, entry)
            self.assertTrue(lint["ok"], lint["errors"])

    def _build_multipass_problem(
        self, root: Path, *, interactive: bool, problem_id: str = "M01"
    ) -> tuple[Path, dict]:
        config = {
            "schema_version": 1,
            "id": problem_id,
            "name": "Multi-Pass Comm",
            "limits": {"time": 1, "memory": 256, "output": 8, "processes": 32},
            "judge": {
                "type": "multi-pass",
                "validator": "code/validator.py",
                "output_validator": "code/output_validator.py",
                "multi_pass": {"max_passes": 3, "interactive": interactive},
                "interactive": {"idle_limit": 0.5, "transcript_limit": 4096},
            },
            "solutions": {
                "accepted": ["code/std.py"],
                "wrong": [
                    {
                        "file": "code/wrong.py",
                        "expected": {"status": ["WA"], "forbid": ["FAIL"]},
                    }
                ],
            },
            "stress": {
                "generator": "code/gen.py",
                "args": ["{seed}", "{round}"],
                "rounds": 5,
                "time_limit": 2.0,
                "tool_timeout": 5.0,
            },
        }
        problem_dir = _create_base_workspace(root, problem_id, config)
        code = problem_dir / "code"
        (code / "gen.py").write_text(
            "import sys\n"
            "seed = int(sys.argv[1])\n"
            "print((seed % 8) + 1)\n",
            encoding="utf-8",
        )
        (code / "validator.py").write_text(
            "import sys\n"
            "n = int(sys.stdin.read().strip())\n"
            "assert 1 <= n <= 100\n",
            encoding="utf-8",
        )
        if interactive:
            (code / "output_validator.py").write_text(
                "import sys\n"
                "from pathlib import Path\n"
                "in_path = Path(sys.argv[1])\n"
                "fb = Path(sys.argv[3])\n"
                "state = fb / 'step.txt'\n"
                "step = int(state.read_text(encoding='utf-8')) if state.is_file() else 1\n"
                "val = int(in_path.read_text(encoding='utf-8').strip())\n"
                "print(f'{step} {val}', flush=True)\n"
                "line = sys.stdin.readline().strip()\n"
                "if not line or int(line) != val + step:\n"
                "    (fb / 'judgemessage.txt').write_text(f'bad pass {step}', encoding='utf-8')\n"
                "    sys.exit(43)\n"
                "if step < 3:\n"
                "    state.write_text(str(step + 1), encoding='utf-8')\n"
                "    (fb / 'nextpass.in').write_text(f'{val + step}\\n', encoding='utf-8')\n"
                "sys.exit(42)\n",
                encoding="utf-8",
            )
            (code / "std.py").write_text(
                "import sys\n"
                "step, val = map(int, sys.stdin.readline().split())\n"
                "print(val + step, flush=True)\n",
                encoding="utf-8",
            )
            (code / "wrong.py").write_text(
                "import sys\n"
                "step, val = map(int, sys.stdin.readline().split())\n"
                "print(val + step + (1 if step == 3 and val >= 5 else 0), flush=True)\n",
                encoding="utf-8",
            )
        else:
            (code / "output_validator.py").write_text(
                "import sys\n"
                "from pathlib import Path\n"
                "in_path = Path(sys.argv[1])\n"
                "fb = Path(sys.argv[3])\n"
                "state = fb / 'step.txt'\n"
                "step = int(state.read_text(encoding='utf-8')) if state.is_file() else 1\n"
                "val = int(in_path.read_text(encoding='utf-8').strip())\n"
                "out = sys.stdin.read().strip()\n"
                "if not out or int(out) != val + 10:\n"
                "    (fb / 'judgemessage.txt').write_text(f'bad offline pass {step}', encoding='utf-8')\n"
                "    sys.exit(43)\n"
                "if step < 2:\n"
                "    state.write_text(str(step + 1), encoding='utf-8')\n"
                "    (fb / 'nextpass.in').write_text(f'{val + 10}\\n', encoding='utf-8')\n"
                "sys.exit(42)\n",
                encoding="utf-8",
            )
            (code / "std.py").write_text(
                "import sys\n"
                "val = int(sys.stdin.read().strip())\n"
                "print(val + 10)\n",
                encoding="utf-8",
            )
            (code / "wrong.py").write_text(
                "import sys\n"
                "val = int(sys.stdin.read().strip())\n"
                "print(val + (9 if val >= 14 else 10))\n",
                encoding="utf-8",
            )
        return problem_dir, config

    def test_multipass_offline_stress_transcript_rounds_replay_and_fixate(self):
        with tempfile.TemporaryDirectory(prefix="probhub-mp-offline-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._build_multipass_problem(root, interactive=False)
            # Single-solution pass
            passed = stress_problem(root, problem_dir, config, rounds=4, master_seed=1)
            self.assertTrue(passed["ok"], passed)
            self.assertEqual(passed["status"], "passed")

            # Hunt wrong solution failing on pass 2 (val >= 14 -> initial seed >= 4) + fixate
            hunt = stress_problem(
                root,
                problem_dir,
                config,
                rounds=10,
                master_seed=1,
                against="code/wrong.py",
                fixate="mp_hack_01",
                fixate_group="mp_hack",
            )
            self.assertTrue(hunt["ok"], hunt)
            self.assertEqual(hunt["status"], "killer_found")
            self.assertEqual(hunt["reason"], "brute_wa")
            view = hunt["brute"]["transcript_view"]
            self.assertEqual(view["mode"], "multi-pass")
            self.assertEqual(view["status"], "WA")
            self.assertEqual(len(view["rounds"]), 2)
            self.assertEqual(view["rounds"][0]["status"], "AC")
            self.assertEqual(view["rounds"][1]["status"], "WA")
            self.assertGreater(view["transcript_bytes"], 0)
            self.assertTrue(view["rounds"][0]["entries"])
            self.assertEqual((problem_dir / "data" / "secret" / "mp_hack_01.ans").read_bytes(), b"")

            # Replay confirms killer
            replay = stress_problem(
                root,
                problem_dir,
                config,
                against="code/wrong.py",
                replay="latest",
            )
            self.assertTrue(replay["ok"], replay)
            self.assertEqual(replay["status"], "killer_confirmed")

            # Output validator crash is infrastructure
            (problem_dir / "code" / "output_validator.py").write_text("import sys; sys.exit(99)\n", encoding="utf-8")
            infra = stress_problem(root, problem_dir, config, rounds=2, master_seed=1, against="code/wrong.py")
            self.assertFalse(infra["ok"])
            self.assertEqual(infra["status"], "infrastructure")
            self.assertEqual(infra["reason"], "output_validator_failed")

    def test_multipass_interactive_three_pass_stress_captures_all_rounds(self):
        with tempfile.TemporaryDirectory(prefix="probhub-mp-inter-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._build_multipass_problem(root, interactive=True, problem_id="M02")
            passed = stress_problem(root, problem_dir, config, rounds=3, master_seed=1)
            self.assertTrue(passed["ok"], passed)

            hunt = stress_problem(
                root,
                problem_dir,
                config,
                rounds=10,
                master_seed=1,
                against="code/wrong.py",
            )
            self.assertTrue(hunt["ok"], hunt)
            self.assertEqual(hunt["status"], "killer_found")
            view = hunt["brute"]["transcript_view"]
            self.assertEqual(view["mode"], "multi-pass-interactive")
            self.assertEqual(view["status"], "WA")
            self.assertEqual(len(view["rounds"]), 3)
            self.assertEqual([r["status"] for r in view["rounds"]], ["AC", "AC", "WA"])
            self.assertTrue((root / hunt["counterexample"] / "brute.transcript.json").is_file())


if __name__ == "__main__":
    unittest.main()
