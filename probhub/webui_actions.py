"""Allowlisted, bounded CLI action runner for the local ProbHub WebUI."""

from __future__ import annotations

import copy
import json
import math
import os
import re
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path, PureWindowsPath

from .errors import ProbHubError
from .mutation_config import MUTATION_OPERATORS
from .process_control import PROCESS_CLEANUP_FAILED, spawn_managed
from .remediation import KNOWN_ACTION_CODES
from .webui_tasks import (
    ACTIVE_TASK_STATUSES,
    BoundedUtf8Log,
    prune_job_registry,
    public_job_payload,
)
from .workspace import problem_entries, resolve_problem_dir


ALLOWED_WEBUI_ACTIONS = frozenset({
    "remediation",
    "lint",
    "judge",
    "judge-qa",
    "sample-check",
    "gen",
    "stress",
    "mutation",
    "seal",
    "assemble",
    "package",
    "verify-package",
})

_SAFE_TOKEN_RE = re.compile(r"^[A-Za-z0-9._/@:+-]{1,128}$")
_SAFE_CASE_RE = re.compile(r"^[A-Za-z0-9._-]{1,128}$")
_SAFE_ARTIFACT_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
_SKIP_SCAN_DIRS = frozenset({".git", ".probhub", "node_modules", "__pycache__", ".venv", "venv", "data"})
DEFAULT_ACTION_OUTPUT_BYTES = 16 * 1024 * 1024
MAX_STRESS_ARTIFACT_READ_BYTES = 2 * 1024 * 1024


def _valid_problem_ids(workspace):
    return [
        str(entry["id"])
        for entry in problem_entries(workspace)
        if isinstance(entry, dict) and isinstance(entry.get("id"), str) and entry["id"]
    ]


def _require_problem_id(workspace, problem_id):
    valid = _valid_problem_ids(workspace)
    if not isinstance(problem_id, str) or problem_id not in valid:
        raise ProbHubError(
            f"unknown Schema v1 problem id: {problem_id!r}",
            code="unknown_problem",
        )
    return problem_id


def _optional_problem_id(workspace, problem_id):
    if problem_id is None or problem_id == "":
        return None
    return _require_problem_id(workspace, problem_id)


def _bounded_int(value, name, *, minimum, maximum, default=None):
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        raise ProbHubError(f"{name} must be an integer", code="invalid_action_params")
    try:
        parsed = int(value)
    except (TypeError, ValueError) as exc:
        raise ProbHubError(f"{name} must be an integer", code="invalid_action_params") from exc
    if parsed < minimum or parsed > maximum:
        raise ProbHubError(
            f"{name} must be between {minimum} and {maximum}",
            code="invalid_action_params",
        )
    return parsed


def _bounded_float(value, name, *, minimum, maximum, default=None):
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        raise ProbHubError(f"{name} must be a number", code="invalid_action_params")
    try:
        parsed = float(value)
    except (TypeError, ValueError) as exc:
        raise ProbHubError(f"{name} must be a number", code="invalid_action_params") from exc
    if not math.isfinite(parsed) or parsed < minimum or parsed > maximum:
        raise ProbHubError(
            f"{name} must be between {minimum} and {maximum}",
            code="invalid_action_params",
        )
    return parsed


def _safe_token(value, name, *, pattern=_SAFE_TOKEN_RE):
    if (
        not isinstance(value, str)
        or not pattern.fullmatch(value)
        or ".." in value
        or value in {".", ".."}
        or value.startswith(("/", "\\", "-"))
        or ":" in value
    ):
        raise ProbHubError(f"invalid {name}", code="invalid_action_params")
    return value


def _safe_workspace_zip(root, zip_path):
    if not isinstance(zip_path, str) or not zip_path.strip():
        raise ProbHubError("zip_path is required", code="invalid_action_params")
    raw = zip_path.strip()
    if (
        os.path.isabs(raw)
        or Path(raw).is_absolute()
        or PureWindowsPath(raw).is_absolute()
        or raw.startswith(("/", "\\"))
        or ":" in raw
    ):
        raise ProbHubError(
            "zip_path must be a relative path inside the workspace",
            code="invalid_zip_path",
        )
    rel_parts = [part for part in PureWindowsPath(raw.replace("\\", "/")).parts if part not in ("", ".")]
    if not rel_parts or any(part == ".." for part in rel_parts):
        raise ProbHubError(
            "zip_path must be a relative path inside the workspace",
            code="invalid_zip_path",
        )
    base = Path(root).resolve()
    current = base
    for part in rel_parts:
        current = current / part
        if current.is_symlink():
            raise ProbHubError(
                "zip_path must refer to a non-symlink .zip file inside the workspace",
                code="invalid_zip_path",
            )
    candidate = current.resolve()
    if (
        candidate == base
        or base not in candidate.parents
        or candidate.suffix.lower() != ".zip"
        or not candidate.is_file()
        or candidate.is_symlink()
    ):
        raise ProbHubError(
            "zip_path must refer to an existing .zip file inside the workspace",
            code="invalid_zip_path",
        )
    return candidate.relative_to(base).as_posix()


def list_workspace_packages(root, *, max_items=64):
    """Return read-only list of existing .zip archives inside the workspace."""
    base = Path(root).resolve()
    results = []
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = sorted(d for d in dirnames if d not in _SKIP_SCAN_DIRS)
        for name in sorted(filenames):
            if not name.lower().endswith(".zip"):
                continue
            full = Path(dirpath) / name
            if full.is_symlink():
                continue
            resolved = full.resolve()
            if base not in resolved.parents or not resolved.is_file():
                continue
            stat = resolved.stat()
            results.append({
                "path": resolved.relative_to(base).as_posix(),
                "name": name,
                "size_bytes": stat.st_size,
                "mtime": int(stat.st_mtime),
            })
            if len(results) >= max_items:
                return results
    return results


def _stress_root_for_problem(root, workspace, problem_id):
    pid = _require_problem_id(workspace, problem_id)
    entry = next(
        (
            item
            for item in problem_entries(workspace)
            if isinstance(item, dict) and str(item.get("id")) == pid
        ),
        None,
    )
    if entry is None:
        raise ProbHubError(f"unknown Schema v1 problem id: {problem_id!r}", code="unknown_problem")
    base = Path(root).resolve()
    problem_dir = resolve_problem_dir(base, entry).resolve()
    probhub_dir = problem_dir / ".probhub"
    stress_dir = probhub_dir / "stress"
    if probhub_dir.is_symlink() or stress_dir.is_symlink():
        raise ProbHubError("stress artifact directory must not be a symlink", code="invalid_artifact_path")
    return base, problem_dir, stress_dir


def _read_bounded_json_file(path, *, max_bytes=MAX_STRESS_ARTIFACT_READ_BYTES):
    target = Path(path)
    if target.is_symlink() or not target.is_file():
        return None
    try:
        size = target.stat().st_size
        if size > int(max_bytes):
            return None
        with target.open("rb") as stream:
            raw = stream.read(int(max_bytes) + 1)
        if len(raw) > int(max_bytes):
            return None
        parsed = json.loads(raw.decode("utf-8", errors="replace"))
    except (OSError, ValueError, json.JSONDecodeError):
        return None
    return parsed if isinstance(parsed, dict) else None


def list_stress_counterexamples(root, workspace, problem_id, *, max_items=16):
    """Return read-only summaries of recent stress counterexamples for one problem."""
    base, problem_dir, stress_dir = _stress_root_for_problem(root, workspace, problem_id)
    if not stress_dir.is_dir():
        return []
    resolved_stress = stress_dir.resolve()
    if problem_dir not in resolved_stress.parents:
        raise ProbHubError("stress artifact directory escaped problem directory", code="invalid_artifact_path")
    items = []
    for child in stress_dir.iterdir():
        name = child.name
        if not _SAFE_ARTIFACT_NAME_RE.fullmatch(name):
            continue
        if child.is_symlink() or not child.is_dir():
            continue
        resolved = child.resolve()
        if resolved_stress not in resolved.parents:
            continue
        meta = _read_bounded_json_file(resolved / "metadata.json", max_bytes=256 * 1024) or {}
        try:
            mtime = int(resolved.stat().st_mtime)
        except OSError:
            mtime = 0
        items.append({
            "artifact": name,
            "path": resolved.relative_to(base).as_posix(),
            "created_at": meta.get("created_at") or "",
            "mtime": mtime,
            "kind": meta.get("kind") or "counterexample",
            "reason": meta.get("reason") or "",
            "message": meta.get("message") or "",
            "judge_type": meta.get("judge_type") or "",
            "seed": meta.get("seed"),
            "round": meta.get("round"),
            "replayable": bool(meta.get("replayable", True)),
            "brute": meta.get("brute"),
            "has_accepted_transcript": (resolved / "accepted.transcript.json").is_file() and not (resolved / "accepted.transcript.json").is_symlink(),
            "has_brute_transcript": (resolved / "brute.transcript.json").is_file() and not (resolved / "brute.transcript.json").is_symlink(),
        })
    items.sort(key=lambda item: (str(item.get("created_at") or ""), int(item.get("mtime") or 0), item["artifact"]), reverse=True)
    return items[: max(int(max_items), 0)]


def load_stress_counterexample(root, workspace, problem_id, artifact_name):
    """Return read-only metadata and bounded transcripts for one saved stress counterexample."""
    if not isinstance(artifact_name, str) or not _SAFE_ARTIFACT_NAME_RE.fullmatch(artifact_name):
        raise ProbHubError("invalid stress artifact name", code="invalid_artifact_path")
    base, problem_dir, stress_dir = _stress_root_for_problem(root, workspace, problem_id)
    if not stress_dir.is_dir():
        raise ProbHubError("stress artifact not found", code="artifact_not_found")
    resolved_stress = stress_dir.resolve()
    if problem_dir not in resolved_stress.parents:
        raise ProbHubError("stress artifact directory escaped problem directory", code="invalid_artifact_path")
    candidate = stress_dir / artifact_name
    if candidate.is_symlink() or not candidate.is_dir():
        raise ProbHubError("stress artifact not found", code="artifact_not_found")
    resolved = candidate.resolve()
    if resolved_stress not in resolved.parents:
        raise ProbHubError("stress artifact path escaped stress directory", code="invalid_artifact_path")
    meta = _read_bounded_json_file(resolved / "metadata.json", max_bytes=256 * 1024) or {}
    accepted_transcript = _read_bounded_json_file(resolved / "accepted.transcript.json")
    brute_transcript = _read_bounded_json_file(resolved / "brute.transcript.json")
    return {
        "artifact": artifact_name,
        "path": resolved.relative_to(base).as_posix(),
        "metadata": meta,
        "accepted_transcript": accepted_transcript,
        "brute_transcript": brute_transcript,
    }


def build_action_command(root, workspace, action, *, problem_id=None, params=None):
    """Validate an allowlisted WebUI action and construct the exact CLI argv."""
    if not isinstance(action, str) or action not in ALLOWED_WEBUI_ACTIONS:
        raise ProbHubError(f"unsupported WebUI action: {action!r}", code="unsupported_action")
    params = params if isinstance(params, dict) else {}
    root_str = str(Path(root).resolve())
    base_cmd = [sys.executable, "-m", "probhub", "--json", "--workspace", root_str]
    display_cmd = ["probhub"]

    if action == "remediation":
        action_code = params.get("action_code")
        if action_code not in KNOWN_ACTION_CODES:
            raise ProbHubError(
                f"unknown remediation action_code: {action_code!r}",
                code="unknown_remediation",
            )
        pid = _require_problem_id(workspace, problem_id)
        if action_code == "refresh_calibration_evidence":
            sub = ["judge", pid, "--no-cache"]
        elif action_code in {"review_constraint_contract", "repair_judge_qa_fixtures"}:
            sub = ["lint", pid]
        elif action_code == "refresh_judge_qa_evidence":
            sub = ["judge-qa", pid, "--no-cache"]
        elif action_code == "refresh_sealed_revision":
            sub = ["seal", pid, "--no-cache", "--seed", "12345"]
        else:
            raise ProbHubError(f"unmapped remediation: {action_code}", code="unknown_remediation")
        return base_cmd + sub, {
            "action": action,
            "action_code": action_code,
            "problem_id": pid,
            "display_command": " ".join(display_cmd + sub),
        }

    if action in {"lint", "judge", "judge-qa", "sample-check"}:
        pid = _optional_problem_id(workspace, problem_id)
        sub = [action]
        if pid:
            sub.append(pid)
        if action != "lint" and bool(params.get("no_cache")):
            sub.append("--no-cache")
        return base_cmd + sub, {
            "action": action,
            "problem_id": pid,
            "display_command": " ".join(display_cmd + sub),
        }

    if action == "gen":
        pid = _require_problem_id(workspace, problem_id)
        sub = ["gen", pid]
        if bool(params.get("apply")):
            sub.append("--apply")
        raw_cases = params.get("cases")
        if isinstance(raw_cases, str) and raw_cases.strip():
            raw_cases = [c.strip() for c in raw_cases.split(",") if c.strip()]
        if isinstance(raw_cases, list):
            for case_name in raw_cases[:32]:
                sub.extend(["--case", _safe_token(case_name, "case", pattern=_SAFE_CASE_RE)])
        return base_cmd + sub, {
            "action": action,
            "problem_id": pid,
            "display_command": " ".join(display_cmd + sub),
        }

    if action == "stress":
        pid = _require_problem_id(workspace, problem_id)
        sub = ["stress", pid]
        rounds = _bounded_int(params.get("rounds"), "rounds", minimum=1, maximum=10000)
        if rounds is not None:
            sub.extend(["--rounds", str(rounds)])
        seed = _bounded_int(params.get("seed"), "seed", minimum=0, maximum=2**31 - 1)
        if seed is not None:
            sub.extend(["--seed", str(seed)])
        against_val = params.get("against").strip() if isinstance(params.get("against"), str) else ""
        replay_val = params.get("replay").strip() if isinstance(params.get("replay"), str) else ""
        fixate_val = params.get("fixate").strip() if isinstance(params.get("fixate"), str) else ""
        if fixate_val and not against_val:
            raise ProbHubError("--fixate requires --against", code="invalid_action_params")
        if fixate_val and replay_val:
            raise ProbHubError("--fixate cannot be combined with --replay", code="invalid_action_params")
        if against_val:
            sub.extend(["--against", _safe_token(against_val, "against")])
        if replay_val:
            sub.extend(["--replay", _safe_token(replay_val, "replay")])
        group = params.get("group")
        group_val = _safe_token(group.strip(), "group", pattern=_SAFE_CASE_RE) if isinstance(group, str) and group.strip() else ""
        if fixate_val:
            sub.extend(["--fixate", _safe_token(fixate_val, "fixate", pattern=_SAFE_CASE_RE)])
            if group_val:
                sub.extend(["--group", group_val])
        return base_cmd + sub, {
            "action": action,
            "problem_id": pid,
            "display_command": " ".join(display_cmd + sub),
        }

    if action == "mutation":
        pid = _require_problem_id(workspace, problem_id)
        sub = ["mutation", pid]
        max_mutants = _bounded_int(params.get("max_mutants"), "max_mutants", minimum=1, maximum=256)
        if max_mutants is not None:
            sub.extend(["--max-mutants", str(max_mutants)])
        jobs = _bounded_int(params.get("jobs"), "jobs", minimum=1, maximum=2)
        if jobs is not None:
            sub.extend(["--jobs", str(jobs)])
        timeout = _bounded_float(params.get("timeout"), "timeout", minimum=5.0, maximum=1800.0)
        if timeout is not None:
            sub.extend(["--timeout", str(timeout)])
        if bool(params.get("no_cache")):
            sub.append("--no-cache")
        operators = params.get("operators")
        if isinstance(operators, list):
            if len(operators) > 16:
                raise ProbHubError("too many mutation operators", code="invalid_action_params")
            for op in dict.fromkeys(operators):
                if op not in MUTATION_OPERATORS:
                    raise ProbHubError(f"invalid mutation operator: {op!r}", code="invalid_action_params")
                sub.extend(["--operator", op])
        return base_cmd + sub, {
            "action": action,
            "problem_id": pid,
            "display_command": " ".join(display_cmd + sub),
        }

    if action == "seal":
        pid = _require_problem_id(workspace, problem_id)
        sub = ["seal", pid]
        if bool(params.get("no_cache")):
            sub.append("--no-cache")
        rounds = _bounded_int(params.get("rounds"), "rounds", minimum=1, maximum=10000)
        if rounds is not None:
            sub.extend(["--rounds", str(rounds)])
        seed = _bounded_int(params.get("seed"), "seed", minimum=0, maximum=2**31 - 1)
        if seed is not None:
            sub.extend(["--seed", str(seed)])
        return base_cmd + sub, {
            "action": action,
            "problem_id": pid,
            "display_command": " ".join(display_cmd + sub),
        }

    if action == "assemble":
        sub = ["assemble"]
        return base_cmd + sub, {
            "action": action,
            "problem_id": None,
            "display_command": " ".join(display_cmd + sub),
        }

    if action == "package":
        pid = _optional_problem_id(workspace, problem_id)
        sub = ["package"]
        if pid:
            sub.append(pid)
        if bool(params.get("allow_missing_pdf")):
            sub.append("--allow-missing-pdf")
        return base_cmd + sub, {
            "action": action,
            "problem_id": pid,
            "display_command": " ".join(display_cmd + sub),
        }

    if action == "verify-package":
        rel_zip = _safe_workspace_zip(root, params.get("zip_path"))
        sub = ["verify-package", rel_zip]
        if bool(params.get("require_pdf")):
            sub.append("--require-pdf")
        pid = _optional_problem_id(workspace, problem_id)
        if pid:
            sub.extend(["--problem", pid])
        return base_cmd + sub, {
            "action": action,
            "problem_id": pid,
            "zip_path": rel_zip,
            "display_command": " ".join(display_cmd + sub),
        }

    raise ProbHubError(f"unsupported WebUI action: {action!r}", code="unsupported_action")


def _summarize_result_for_log(parsed_result):
    if not isinstance(parsed_result, dict):
        return ""
    lines = []
    if parsed_result.get("ok") is False:
        code = parsed_result.get("code")
        err = parsed_result.get("error") or parsed_result.get("message") or "action failed"
        lines.append(f"[error]{f' ({code})' if code else ''}: {err}")
    else:
        lines.append("[ok] action completed")
    # Include compact key summary if present
    summary_keys = ("problem", "status", "verdict", "revision_id", "zip", "batch_id", "killed", "total", "survived")
    extras = [f"{k}={parsed_result[k]}" for k in summary_keys if k in parsed_result and parsed_result[k] is not None]
    if extras:
        lines.append("summary: " + ", ".join(extras))
    return "\n".join(lines)


class WebUiActionService:
    """Bounded in-process runner for allowlisted ProbHub CLI actions."""

    def __init__(
        self,
        *,
        executor,
        result_ttl=3600.0,
        max_completed=32,
        execution_deadline=1800.0,
        log_bytes=256 * 1024,
        max_output_bytes=DEFAULT_ACTION_OUTPUT_BYTES,
    ):
        self.executor = executor
        self.result_ttl = float(result_ttl)
        self.max_completed = int(max_completed)
        self.execution_deadline = float(execution_deadline)
        self.log_bytes = int(log_bytes)
        self.max_output_bytes = int(max_output_bytes)
        self.jobs = {}
        self.lock = threading.Lock()
        self.processes = {}
        self.cancel_events = {}

    def enqueue(self, root, command, meta, *, task_slot=None):
        job_id = uuid.uuid4().hex
        now = time.time()
        slot_released = False
        slot_lock = threading.Lock()

        def _release_slot():
            nonlocal slot_released
            if task_slot is None:
                return
            with slot_lock:
                if slot_released:
                    return
                slot_released = True
            try:
                task_slot.release()
            except ValueError:
                pass

        with self.lock:
            prune_job_registry(
                self.jobs,
                result_ttl=self.result_ttl,
                max_completed=self.max_completed,
                now=now,
            )
            self.jobs[job_id] = {
                "job_id": job_id,
                "status": "queued",
                "action": meta.get("action"),
                "action_code": meta.get("action_code"),
                "problem_id": meta.get("problem_id"),
                "display_command": meta.get("display_command", ""),
                "created_at": now,
                "started_at": None,
                "finished_at": None,
                "exit_code": None,
                "logs": "",
                "logs_truncated": False,
                "result": None,
                "cancel_requested": False,
            }

        def _on_discard(reason):
            _release_slot()
            with self.lock:
                job = self.jobs.get(job_id)
                if job and job.get("status") in ACTIVE_TASK_STATUSES:
                    cancelled = reason in {"cancelled", "shutdown"} or job.get("cancel_requested")
                    job["status"] = "cancelled" if cancelled else "failed"
                    job["logs"] = "task cancelled before start" if cancelled else "task queue timeout"
                    job["finished_at"] = time.time()

        def _wrapped():
            try:
                self._run_job(job_id, Path(root), command, release_slot=_release_slot)
            finally:
                _release_slot()

        try:
            accepted = self.executor.submit(
                job_id,
                _wrapped,
                on_discard=_on_discard,
                queue_timeout=300.0,
            )
        except Exception:
            _release_slot()
            with self.lock:
                self.jobs.pop(job_id, None)
            raise

        if not accepted:
            _release_slot()
            with self.lock:
                self.jobs.pop(job_id, None)
            return False, None
        return True, job_id

    def get(self, job_id):
        with self.lock:
            prune_job_registry(
                self.jobs,
                result_ttl=self.result_ttl,
                max_completed=self.max_completed,
            )
            job = self.jobs.get(job_id)
            return public_job_payload(job) if job is not None else None

    def cancel(self, job_id):
        cancel_event = None
        was_queued = False
        with self.lock:
            job = self.jobs.get(job_id)
            if job is None:
                return None
            if job["status"] not in ACTIVE_TASK_STATUSES:
                return {"status": job["status"], "cancelled": job["status"] == "cancelled"}
            job["cancel_requested"] = True
            was_queued = job["status"] == "queued"
            job["status"] = "cancelling"
            cancel_event = self.cancel_events.get(job_id)
        if was_queued and self.executor.cancel_pending(job_id):
            return {"status": "cancelled", "cancelled": True}
        if cancel_event is not None:
            cancel_event.set()
        return {"status": "cancelling", "cancelled": True}

    def shutdown(self):
        pending_ids = []
        events = []
        with self.lock:
            for job_id, job in self.jobs.items():
                if job.get("status") not in ACTIVE_TASK_STATUSES:
                    continue
                job["cancel_requested"] = True
                if job.get("status") == "queued":
                    pending_ids.append(job_id)
                job["status"] = "cancelling"
                ev = self.cancel_events.get(job_id)
                if ev is not None:
                    events.append(ev)
        for job_id in pending_ids:
            self.executor.cancel_pending(job_id)
        for ev in events:
            ev.set()

    def _run_job(self, job_id, root, command, *, release_slot=None):
        cancel_event = threading.Event()
        with self.lock:
            job = self.jobs.get(job_id)
            if not job or job.get("cancel_requested"):
                aborted = True
            else:
                aborted = False
                job["status"] = "running"
                job["started_at"] = time.time()
                self.cancel_events[job_id] = cancel_event
        if aborted:
            if release_slot is not None:
                release_slot()
            with self.lock:
                job = self.jobs.get(job_id)
                if job:
                    job["status"] = "cancelled"
                    job["logs"] = job.get("logs") or "task cancelled before start"
                    job["finished_at"] = time.time()
            return

        log_buf = BoundedUtf8Log(self.log_bytes)
        stdout_buf = bytearray()
        stdout_truncated = False
        managed = None
        proc = None
        deadline = time.monotonic() + self.execution_deadline
        timed_out = False
        cleanup_failed = False
        cleanup_error = None
        last_sample = 0.0
        terminal_update = None

        def _record_cleanup(cleanup):
            nonlocal cleanup_failed, cleanup_error
            if isinstance(cleanup, dict) and not cleanup.get("ok", False):
                cleanup_failed = True
                errors = cleanup.get("errors") or ()
                cleanup_error = (
                    str(errors[0])
                    if errors
                    else "process tree cleanup could not be confirmed"
                )

        try:
            env = dict(os.environ)
            env["PYTHONUTF8"] = "1"
            package_root = str(Path(__file__).resolve().parents[1])
            existing_py_path = env.get("PYTHONPATH", "")
            env["PYTHONPATH"] = (
                package_root + os.pathsep + existing_py_path
                if existing_py_path
                else package_root
            )
            managed = spawn_managed(
                command,
                cwd=str(root),
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            proc = managed.proc
            with self.lock:
                self.processes[job_id] = managed

            def _drain_stderr():
                assert proc.stderr is not None
                for raw in iter(proc.stderr.readline, b""):
                    text = raw.decode("utf-8", errors="replace").rstrip("\r\n")
                    log_buf.append(text)
                    with self.lock:
                        j = self.jobs.get(job_id)
                        if j:
                            j["logs"] = log_buf.text
                            j["logs_truncated"] = log_buf.truncated

            def _drain_stdout():
                nonlocal stdout_truncated
                assert proc.stdout is not None
                while True:
                    chunk = proc.stdout.read(4096)
                    if not chunk:
                        break
                    remaining = self.max_output_bytes - len(stdout_buf)
                    if remaining > 0:
                        stdout_buf.extend(chunk[:remaining])
                        if len(chunk) > remaining:
                            stdout_truncated = True
                    else:
                        stdout_truncated = True

            stderr_thread = threading.Thread(target=_drain_stderr, daemon=True)
            stdout_thread = threading.Thread(target=_drain_stdout, daemon=True)
            stderr_thread.start()
            stdout_thread.start()

            # Non-blocking supervision loop so deadline & cancel trigger immediately
            terminated_by_supervisor = False
            while proc.poll() is None:
                now_mono = time.monotonic()
                if now_mono - last_sample >= 0.05:
                    managed.sample()
                    last_sample = now_mono
                if now_mono > deadline:
                    timed_out = True
                    _record_cleanup(managed.terminate())
                    terminated_by_supervisor = True
                    break
                with self.lock:
                    cancelled = bool(self.jobs.get(job_id, {}).get("cancel_requested"))
                if cancelled or cancel_event.is_set():
                    _record_cleanup(managed.terminate())
                    terminated_by_supervisor = True
                    break
                cancel_event.wait(timeout=0.05)

            try:
                proc.wait(timeout=5.0)
            except subprocess.TimeoutExpired:
                _record_cleanup(managed.terminate())
                terminated_by_supervisor = True
                try:
                    proc.wait(timeout=2.0)
                except subprocess.TimeoutExpired:
                    cleanup_failed = True
                    cleanup_error = cleanup_error or "process did not exit after termination"

            if not terminated_by_supervisor:
                _record_cleanup(managed.terminate())

            stderr_thread.join(timeout=2.0)
            stdout_thread.join(timeout=2.0)

            stdout_text = stdout_buf.decode("utf-8", errors="replace").strip()
            parsed_result = None
            if stdout_text and not stdout_truncated:
                try:
                    parsed_result = json.loads(stdout_text)
                except json.JSONDecodeError:
                    log_buf.append(stdout_text)
            elif stdout_truncated:
                log_buf.append("[actions] stdout exceeded maximum output budget and was truncated")

            if parsed_result is not None:
                summary = _summarize_result_for_log(parsed_result)
                if summary:
                    log_buf.append(summary)

            with self.lock:
                cancelled = bool(self.jobs.get(job_id, {}).get("cancel_requested"))
            rc = proc.returncode
            logs_truncated = log_buf.truncated or stdout_truncated
            final_logs = log_buf.text
            failure_code = None
            if cleanup_failed:
                final_status = "failed"
                failure_code = PROCESS_CLEANUP_FAILED
                msg = cleanup_error or "process tree cleanup could not be confirmed"
                final_logs = (final_logs + f"\n[actions] process cleanup failed: {msg}").strip()
            elif cancelled:
                final_status = "cancelled"
            elif timed_out:
                final_status = "failed"
                failure_code = "task_deadline_exceeded"
                final_logs = (final_logs + "\n[actions] execution deadline exceeded").strip()
            elif rc == 0 and (not isinstance(parsed_result, dict) or parsed_result.get("ok", True) is not False):
                final_status = "success"
            else:
                final_status = "failed"

            terminal_update = {
                "exit_code": rc,
                "result": copy.deepcopy(parsed_result),
                "logs": final_logs,
                "logs_truncated": logs_truncated,
                "status": final_status,
                "finished_at": time.time(),
            }
            if failure_code is not None:
                terminal_update["failure_code"] = failure_code
        except Exception as exc:
            terminal_update = {
                "status": "failed",
                "logs": (log_buf.text + f"\n[actions] error: {exc}").strip(),
                "finished_at": time.time(),
            }
        finally:
            with self.lock:
                self.cancel_events.pop(job_id, None)
                self.processes.pop(job_id, None)
            if proc is not None:
                for stream in (proc.stdout, proc.stderr):
                    if stream is not None:
                        try:
                            stream.close()
                        except OSError:
                            pass
            if managed is not None:
                try:
                    managed.close()
                except OSError:
                    pass
            if release_slot is not None:
                release_slot()
            if terminal_update is not None:
                with self.lock:
                    job = self.jobs.get(job_id)
                    if job:
                        job.update(terminal_update)
