"""Adapted from Institutional Integrity Audit, commit b7c8fc9 (MIT, see LICENSE).

Keep the original CSV/TSV and file hashing helpers. Return only record locations
for duplicate groups and omit values, free text and paths from the flag report.
"""
from __future__ import annotations

import csv
import hashlib
from pathlib import Path
from typing import Any

from integrity_audit.errors import AuditError


def file_sha256(path: str | Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_csv_rows(path: str | Path) -> tuple[list[str], list[list[str]]]:
    file_path = Path(path)
    if not file_path.exists():
        raise AuditError(
            f"file not found: {file_path}",
            hint="Pass a CSV, TSV, or XLSX spreadsheet.",
        )
    delimiter = "\t" if file_path.suffix.lower() in {".tsv", ".tab"} else ","
    with file_path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.reader(handle, delimiter=delimiter)
        rows = [list(row) for row in reader]
    if not rows:
        raise AuditError(f"{file_path} is empty.", hint="The spreadsheet needs a header row.")
    header = [cell.strip() or f"column_{i+1}" for i, cell in enumerate(rows[0])]
    body = [row + [""] * (len(header) - len(row)) for row in rows[1:]]
    if any(len(row) > len(header) for row in body):
        raise AuditError("Extra columns detected. Check delimiters and quoted values.")
    return header, body


def _flag(
    source: str,
    check: str,
    result: str,
    threshold: str,
    action: str,
    *,
    alert: bool,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload = {
        "source": source,
        "check": check,
        "result": result,
        "threshold": threshold,
        "action": action,
        "alert": alert,
        "line": f"[{source}] {check}: {result} ({threshold}) -> {action}",
    }
    if extra:
        payload["extra"] = extra
    return payload


def format_flags(result: dict[str, Any]) -> str:
    lines = []
    for flag in result.get("flags") or []:
        prefix = f"{flag['decision']}. " if flag.get("decision") else ""
        lines.append(
            f"{prefix}[{flag['source']}] {flag['check']}: {flag['result']} "
            f"({flag['threshold']}) -> {flag['action']}"
        )
    lines.append("")
    lines.append("Data notes:")
    lines.extend(result.get("data_notes") or [])
    return "\n".join(lines) + "\n"
