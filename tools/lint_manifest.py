#!/usr/bin/env python3
"""Validate manifest.yml against the rules that actually bite at deploy time.

`forge lint` is the authority; this script exists because lint needs a logged-in
CLI, and because three of the checks below are the ones most likely to cost a
submission:

  * app.rovo is required for rovo:mcp / rovo:skill from 5 Jan 2027 — inside the
    judging window, so an app that deploys in December can fail to deploy in January.
  * every action's `function` key must exist, and its handler must be exported by
    the named file, or deployment fails with a message that does not name the file.
  * a rovo:skill directory's SKILL.md frontmatter `name` must equal the directory
    name, and `allowed-tools` must cover every dependency tool.

Run: python3 tools/lint_manifest.py [--root .]
Exit code 0 when clean, 1 when any check fails.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

import yaml

APP_ROVO_REQUIRED_FROM = "2027-01-05"

# Object type → the Teamwork Graph scope that object type needs. Taken from the definitive
# scope reference on developer.atlassian.com/platform/teamwork-graph/scopes (a missing
# scope does not raise an error; the object type is simply unreadable and the rows vanish,
# so a forgotten scope shows up as a rule that never fires).
GRAPH_SCOPE_OF_TYPE = {
    "JiraWorkItem": "read:graph:issue:jira",
    "JiraWorkItemStatus": "read:graph:issue-status:jira",
    "JiraWorkItemComment": "read:graph:issue-comment:jira",
    "JiraWorkItemPriority": "read:graph:priority:jira",
    "JiraWorkItemRemoteLink": "read:graph:issue-remote-link:jira",
    "JiraWorklog": "read:graph:issue-worklog:jira",
    "JiraSpace": "read:graph:project:jira",
    "JiraBoard": "read:graph:board:jira",
    "JiraSprint": "read:graph:sprint:jira",
    "JiraVersion": "read:graph:version:jira",
    "AtlassianUser": "read:graph:user:atlassian",
    "AtlassianTeam": "read:graph:team:atlassian",
    "AtlassianGoal": "read:graph:goal:atlassian",
    "AtlassianProject": "read:graph:project:atlassian",
    "ExternalPullRequest": "read:graph:pull-request:external",
    "ExternalCommit": "read:graph:commit:external",
    "ExternalBuild": "read:graph:build:external",
    "ExternalDeployment": "read:graph:deployment:external",
    "ExternalRepository": "read:graph:repository:external",
    "ExternalBranch": "read:graph:branch:external",
    "ExternalWorkItem": "read:graph:work-item:external",
}


class Problems:
    def __init__(self) -> None:
        self.items: list[str] = []
        self.warnings: list[str] = []

    def add(self, message: str) -> None:
        self.items.append(message)

    def warn(self, message: str) -> None:
        self.warnings.append(message)

    def ok(self) -> bool:
        return not self.items


def load_manifest(root: Path) -> dict:
    path = root / "manifest.yml"
    if not path.exists():
        raise SystemExit(f"manifest.yml not found under {root}")
    with path.open(encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def check_top_level(manifest: dict, problems: Problems) -> None:
    for key in ("app", "modules", "permissions"):
        if key not in manifest:
            problems.add(f"manifest: missing required top-level key '{key}'")
    if not isinstance(manifest.get("modules"), dict) or not manifest["modules"]:
        problems.add("manifest: 'modules' must be a non-empty mapping")


def check_app(manifest: dict, problems: Problems) -> None:
    app = manifest.get("app") or {}
    runtime = app.get("runtime") or {}
    if not runtime.get("name"):
        problems.add("app.runtime.name is required")
    elif runtime["name"] not in {"nodejs26.x", "nodejs24.x", "nodejs22.x"}:
        problems.add(f"app.runtime.name '{runtime['name']}' is not a known runtime")
    if not app.get("id"):
        problems.add("app.id is required (supplied by 'forge create')")
    elif "00000000-0000-0000-0000-000000000000" in str(app["id"]):
        problems.warn(
            "app.id is still the placeholder. Run 'forge create' (or 'forge register') and paste the id it writes. "
            "Expected before registration; a submission must not ship this value."
        )

    modules = manifest.get("modules") or {}
    needs_rovo = "rovo:mcp" in modules or "rovo:skill" in modules
    rovo = app.get("rovo")
    if needs_rovo and not rovo:
        problems.add(
            "app.rovo is required when rovo:mcp or rovo:skill is defined "
            f"(enforced from {APP_ROVO_REQUIRED_FROM}, which falls inside the judging window)"
        )
        return
    if not rovo:
        return

    tag = str(rovo.get("tag", ""))
    if not tag:
        problems.add("app.rovo.tag is required")
    elif len(tag) > 8:
        problems.add(f"app.rovo.tag '{tag}' is {len(tag)} characters (max 8)")

    description = str(rovo.get("description", ""))
    if not description:
        problems.add("app.rovo.description is required")
    elif len(description) > 100:
        problems.add(f"app.rovo.description is {len(description)} characters (max 100)")

    keywords = rovo.get("keywords") or []
    if not keywords:
        problems.add("app.rovo.keywords is required")
    else:
        joined = sum(len(str(k)) for k in keywords)
        if joined > 50:
            problems.add(f"app.rovo.keywords total {joined} characters (max 50 combined)")


def check_modules(manifest: dict, root: Path, problems: Problems) -> None:
    modules = manifest.get("modules") or {}
    actions = modules.get("action") or []
    functions = modules.get("function") or []

    action_keys = [a.get("key") for a in actions]
    duplicates = {k for k in action_keys if action_keys.count(k) > 1}
    for key in duplicates:
        problems.add(f"action key '{key}' is defined more than once")

    function_keys = {f.get("key") for f in functions}

    for action in actions:
        key = action.get("key", "<no key>")
        if not action.get("actionVerb"):
            problems.add(f"action '{key}' has no actionVerb")
        if not action.get("description"):
            problems.add(f"action '{key}' has no description (agents rely on it)")
        fn = action.get("function")
        if not fn:
            problems.add(f"action '{key}' has no function")
        elif fn not in function_keys:
            problems.add(f"action '{key}' points at function '{fn}', which is not declared")
        for input_name, spec in (action.get("inputs") or {}).items():
            if not isinstance(spec, dict):
                problems.add(f"action '{key}' input '{input_name}' is not a mapping")
                continue
            if "type" not in spec:
                problems.add(f"action '{key}' input '{input_name}' has no type")
            if not spec.get("description"):
                problems.add(f"action '{key}' input '{input_name}' has no description")

    for function in functions:
        handler = function.get("handler") or ""
        key = function.get("key", "<no key>")
        if "." not in handler:
            problems.add(f"function '{key}' handler '{handler}' is not 'file.export'")
            continue
        file_part, export = handler.split(".", 1)
        candidates = [root / f"{file_part}.js", root / f"{file_part}.mjs", root / "src" / f"{file_part}.js"]
        resolved = next((c for c in candidates if c.exists()), None)
        if resolved is None:
            problems.add(f"function '{key}' handler '{handler}': no {file_part}.js found")
            continue
        source = resolved.read_text(encoding="utf-8")
        patterns = [
            rf"export\s+(?:async\s+)?(?:function|const|let|var)\s+{re.escape(export)}\b",
            # `export { x }` and `export { x } from './y.js'` are both valid ESM exports; a
            # re-export is exactly how the panel resolver stays out of a circular import.
            rf"export\s*\{{[^}}]*\b{re.escape(export)}\b[^}}]*\}}",
        ]
        if not any(re.search(pattern, source) for pattern in patterns):
            problems.add(f"function '{key}': '{resolved.name}' does not export '{export}'")

    for mcp in modules.get("rovo:mcp") or []:
        name = str(mcp.get("name", ""))
        if len(name) > 30:
            problems.add(f"rovo:mcp name '{name}' is {len(name)} characters (max 30)")
        tools = mcp.get("tools") or []
        if not tools:
            problems.add(f"rovo:mcp '{mcp.get('key')}' exposes no tools")
        for tool in tools:
            if tool not in action_keys:
                problems.add(f"rovo:mcp '{mcp.get('key')}' references unknown action '{tool}'")

    skill_keys = {s.get("key") for s in modules.get("rovo:skill") or []}
    for agent in modules.get("rovo:agent") or []:
        name = str(agent.get("name", ""))
        if len(name) > 30:
            problems.add(f"rovo:agent name '{name}' is {len(name)} characters (max 30)")
        for action in agent.get("actions") or []:
            if action not in action_keys:
                problems.add(f"rovo:agent '{agent.get('key')}' references unknown action '{action}'")
        for skill in agent.get("skills") or []:
            if skill not in skill_keys:
                problems.add(f"rovo:agent '{agent.get('key')}' references unknown skill '{skill}'")
        prompt = str(agent.get("prompt", ""))
        if prompt.startswith("resource:"):
            resource_key = prompt.split(":", 1)[1].split(";", 1)[0]
            resource = next(
                (r for r in manifest.get("resources") or [] if r.get("key") == resource_key),
                None,
            )
            if resource is None:
                problems.add(f"rovo:agent prompt references unknown resource '{resource_key}'")
            else:
                # `resource:<key>;<path inside the resource>` — the second half must exist,
                # or the agent deploys with a prompt it cannot read.
                inner = prompt.split(";", 1)[1] if ";" in prompt else ""
                if inner:
                    target = root / str(resource.get("path", "")) / inner
                    if not target.exists():
                        problems.add(
                            f"rovo:agent '{agent.get('key')}' prompt resource file does not exist: "
                            f"{resource.get('path')}/{inner}"
                        )

    for skill in modules.get("rovo:skill") or []:
        check_skill(skill, root, action_keys, problems)

    for resource in manifest.get("resources") or []:
        path = root / str(resource.get("path", ""))
        if not path.exists():
            problems.add(f"resource '{resource.get('key')}' path does not exist: {resource.get('path')}")


def check_skill(skill: dict, root: Path, action_keys: list, problems: Problems) -> None:
    key = skill.get("key", "<no key>")
    directory = root / str((skill.get("source") or {}).get("dir", ""))
    if not directory.is_dir():
        problems.add(f"rovo:skill '{key}': source.dir '{directory.name}' is not a directory")
        return

    skill_md = directory / "SKILL.md"
    if not skill_md.exists():
        problems.add(f"rovo:skill '{key}': {directory.name}/SKILL.md is missing")
        return

    text = skill_md.read_text(encoding="utf-8")
    if not text.startswith("---"):
        problems.add(f"rovo:skill '{key}': SKILL.md needs YAML frontmatter")
        return
    parts = text.split("---", 2)
    if len(parts) < 3:
        problems.add(f"rovo:skill '{key}': SKILL.md frontmatter is not closed")
        return
    try:
        meta = yaml.safe_load(parts[1]) or {}
    except yaml.YAMLError as exc:  # pragma: no cover - malformed input
        problems.add(f"rovo:skill '{key}': SKILL.md frontmatter is not valid YAML ({exc})")
        return

    name = str(meta.get("name", ""))
    if name != directory.name:
        problems.add(f"rovo:skill '{key}': SKILL.md name '{name}' must equal directory '{directory.name}'")
    if len(name) > 55:
        problems.add(f"rovo:skill '{key}': name is {len(name)} characters (max 55)")
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", name):
        problems.add(f"rovo:skill '{key}': name '{name}' must be lowercase letters, digits and single hyphens")

    description = str(meta.get("description", ""))
    if len(description) < 50:
        problems.add(f"rovo:skill '{key}': description is {len(description)} characters (at least 50)")

    dependencies = ((skill.get("dependencies") or {}).get("tools")) or []
    for tool in dependencies:
        if tool not in action_keys:
            problems.add(f"rovo:skill '{key}' depends on unknown action '{tool}'")

    allowed = str(meta.get("allowed-tools", "")).split()
    missing = [t for t in dependencies if t not in allowed]
    if missing:
        problems.add(f"rovo:skill '{key}': allowed-tools is missing {', '.join(missing)}")

    body_lines = parts[2].strip().splitlines()
    if len(body_lines) > 500:
        problems.add(f"rovo:skill '{key}': SKILL.md body is {len(body_lines)} lines (max 500)")


def check_scope_coverage(manifest: dict, root: Path, problems: Problems) -> None:
    """Every object type the GraphQL documents name must have its scope declared.

    A missing graph scope is not an error at runtime — the object type is unreadable and
    the rows are silently absent — so a forgotten scope looks exactly like "nothing to
    report". This is the one check that catches it before a judge does.
    """
    scopes = {str(s) for s in ((manifest.get("permissions") or {}).get("scopes") or [])}
    sources: list[Path] = []
    for directory in (root / "src", root / "tools"):
        if directory.is_dir():
            sources.extend(directory.rglob("*.js"))
    named: dict[str, set[str]] = {}
    for path in sources:
        text = path.read_text(encoding="utf-8")
        for type_name in re.findall(r"\.\.\.\s*on\s+([A-Za-z][A-Za-z0-9_]*)", text):
            if type_name in GRAPH_SCOPE_OF_TYPE:
                named.setdefault(GRAPH_SCOPE_OF_TYPE[type_name], set()).add(type_name)

    for scope in sorted(named):
        if scope not in scopes:
            types = ", ".join(sorted(named[scope]))
            problems.add(
                f"graph scope '{scope}' is missing but {types} is queried — "
                "a missing scope returns empty rows, so the rule would never fire"
            )


def check_permissions(manifest: dict, problems: Problems) -> None:
    scopes = ((manifest.get("permissions") or {}).get("scopes")) or []
    if not scopes:
        problems.add("permissions.scopes is empty; the app will not be able to read anything")
    for scope in scopes:
        if not isinstance(scope, str):
            problems.add(f"permissions.scopes entry {scope!r} is not a string")
        elif scope.startswith("read:graph:") and scope.count(":") < 3:
            problems.add(f"graph scope '{scope}' does not follow read:graph:<object>:<product>")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".", help="directory containing manifest.yml")
    parser.add_argument("--strict", action="store_true", help="treat warnings (such as an unregistered app.id) as failures")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    problems = Problems()
    try:
        manifest = load_manifest(root)
    except SystemExit as exc:
        print(exc)
        return 1

    check_top_level(manifest, problems)
    check_app(manifest, problems)
    check_modules(manifest, root, problems)
    check_permissions(manifest, problems)
    check_scope_coverage(manifest, root, problems)

    for warning in problems.warnings:
        print(f"warning: {warning}")

    if problems.ok() and not (args.strict and problems.warnings):
        print("manifest OK")
        print(
            "  checks: top-level keys, runtime, app.rovo limits, action→function, "
            "function exports, rovo:mcp/agent references, prompt resource paths, "
            "SKILL.md frontmatter, scopes, query→scope coverage"
        )
        return 0

    if not problems.ok():
        print(f"manifest FAILED with {len(problems.items)} problem(s):")
        for item in problems.items:
            print(f"  - {item}")
    else:
        print(f"manifest FAILED in --strict mode with {len(problems.warnings)} warning(s)")
    return 1


if __name__ == "__main__":
    sys.exit(main())
