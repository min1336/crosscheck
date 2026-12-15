#!/usr/bin/env python3
"""Negative test for tools/lint_manifest.py: each mutation must be caught.

A linter that never fails is worse than no linter, so the checks are proven by
breaking a copy of the manifest in the ways that actually cost a submission, and
expecting a non-zero exit each time.

Run: python3 tools/selftest.py
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LINT = ROOT / "tools" / "lint_manifest.py"


def run_lint(workdir: Path, *extra: str) -> tuple[int, str]:
    result = subprocess.run(
        [sys.executable, str(LINT), "--root", str(workdir), *extra],
        capture_output=True,
        text=True,
        check=False,
    )
    return result.returncode, result.stdout + result.stderr


def mutate(workdir: Path, old: str, new: str, filename: str = "manifest.yml") -> None:
    target = workdir / filename
    text = target.read_text(encoding="utf-8")
    if old not in text:
        raise SystemExit(f"selftest cannot find text to mutate in {filename}: {old!r}")
    target.write_text(text.replace(old, new, 1), encoding="utf-8")


CASES = [
    (
        "rovo:mcp without app.rovo",
        lambda d: mutate(d, "\n  rovo:\n", "\n  rovoMetadata:" ),
    ),
    (
        "app.rovo tag too long",
        lambda d: mutate(d, "    tag: crosschk", "    tag: crosscheck"),
    ),
    (
        "rovo:mcp name over 30 characters",
        lambda d: mutate(d, "name: Crosscheck MCP", "name: Crosscheck Contradiction Server"),
    ),
    (
        "action points at a function that is not declared",
        lambda d: mutate(d, "function: auditMyWork", "function: auditMyWorkTypo"),
    ),
    (
        "skill directory name does not match SKILL.md name",
        lambda d: mutate(d, "name: crosscheck-auditor", "name: crosscheck-audit", "skills/crosscheck-auditor/SKILL.md"),
    ),
    (
        "allowed-tools misses a dependency",
        lambda d: mutate(
            d,
            "allowed-tools: audit-work-item audit-my-work post-finding-comment",
            "allowed-tools: audit-work-item",
            "skills/crosscheck-auditor/SKILL.md",
        ),
    ),
    (
        "graph scope with the wrong shape",
        lambda d: mutate(d, "read:graph:issue:jira", "read:graph:jira"),
    ),
    (
        "object type queried but its graph scope not declared",
        lambda d: mutate(d, "    - read:graph:pull-request:external\n", ""),
    ),
    (
        "agent prompt points at a resource file that does not exist",
        lambda d: mutate(d, "prompt: resource:agent-prompt;agent.md", "prompt: resource:agent-prompt;prompt.md"),
    ),
]


def main() -> int:
    failures = []
    with tempfile.TemporaryDirectory() as tmp:
        baseline = Path(tmp) / "baseline"
        shutil.copytree(ROOT, baseline, ignore=shutil.ignore_patterns("node_modules", ".git", "tests"))
        code, out = run_lint(baseline)
        if code != 0:
            failures.append(f"baseline should pass, got {code}:\n{out}")

        for name, apply_mutation in CASES:
            workdir = Path(tmp) / name.replace(" ", "-")
            shutil.copytree(baseline, workdir)
            apply_mutation(workdir)
            code, out = run_lint(workdir)
            if code == 0:
                failures.append(f"'{name}' was not caught:\n{out}")

    if failures:
        print(f"selftest FAILED ({len(failures)} case(s))")
        for failure in failures:
            print(f"  - {failure}")
        return 1

    print(f"selftest OK: baseline passes, {len(CASES)} mutations each rejected")
    return 0


if __name__ == "__main__":
    sys.exit(main())
