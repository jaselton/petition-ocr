"""Read-only checks across private petition registers. Python 3.10+, no pip."""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import unicodedata
import zipfile
from collections import defaultdict
from pathlib import Path
from xml.etree.ElementTree import ParseError

from integrity_audit.errors import AuditError
from integrity_audit.review import _flag, file_sha256, format_flags, read_csv_rows
from integrity_audit.xlsx import list_xlsx_sheets, read_xlsx_grid, table_from_grid


def normalize(value):
    return " ".join(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", value).lower()))


def tables(path, label, warn):
    if path.suffix.lower() in {".csv", ".tsv", ".tab"}:
        yield label, *read_csv_rows(path), 2
        return
    if path.suffix.lower() != ".xlsx":
        raise AuditError("Choose CSV, TSV, or XLSX register files.")
    with zipfile.ZipFile(path) as archive:
        if sum(info.file_size for info in archive.infolist()) > 200_000_000:
            raise AuditError("Export large workbooks to CSV first.")
    for n, name in enumerate(list_xlsx_sheets(path), 1):
        source = f"{label} sheet {n}"
        grid = read_xlsx_grid(path, name)
        if grid["hidden"] != "visible" or grid["hidden_rows"] or grid["hidden_cols"]:
            warn(source, "hidden content", "Inspect the full worksheet including hidden cells.")
        if grid["formulas"]:
            warn(source, "formulas", "Check the original export. Cached results may be missing or stale.")
        if not grid["cells"]:
            warn(source, "empty tab", "Confirm that the tab is intentionally empty.")
            continue
        if grid["max_row"] * grid["max_col"] > 4_000_000:
            raise AuditError("Export sparse or very large sheets to CSV first.")
        yield source, *table_from_grid(grid, path)


def check(paths, expected=None):
    groups = defaultdict(list)
    by_paper = defaultdict(set)
    page_ids = defaultdict(set)
    known_files = {}
    flags = []
    row_count = reviewed = present = tables_read = 0

    def warn(where, reason, action, result="review", threshold="manual check"):
        flags.append(_flag(where, reason, result, threshold, action, alert=True))

    for index, path in enumerate(paths, 1):
        label = f"file {index}"
        digest = file_sha256(path)
        if digest in known_files:
            warn(label, "identical file", "Compare inputs before combining counts.",
                 f"same bytes as {known_files[digest]}", "distinct inputs")
        known_files[digest] = label
        for source, header, rows, first in tables(path, label, warn):
            names = [normalize(h.removeprefix("field: ")) for h in header]
            if len(set(names)) != len(names):
                raise AuditError(f"{source} has ambiguous column names. Rename repeated headings.")
            if not set(names).intersection({"sheet id", "petition paper", "paper", "serial"}) or not set(names).intersection({"row", "line"}):
                warn(source, "skipped tab", "Supply the full register with sheet ID and line columns.")
                continue
            tables_read += 1
            for n, values in enumerate(rows, first):
                if not any(v.strip() for v in values):
                    continue
                rec = dict(zip(names, values))
                def get(*keys):
                    return next((rec[k].strip() for k in keys if rec.get(k, "").strip()), "")
                loc = f"{source} row {n}"
                status = get("review").lower()
                if status == "reference":
                    continue
                if status == "not started":
                    warn(loc, "unstarted page", "Inspect this page before reporting totals.")
                    continue
                row_count += 1
                paper = get("sheet id", "petition paper", "paper", "serial").lower()
                line = get("line", "row")
                if not paper:
                    warn(loc, "missing sheet ID", "Check the paper or assign a unique tracking ID.")
                if not re.fullmatch(r"[0-9]{1,4}", line) or int(line) < 1:
                    warn(loc, "missing or unreadable line number", "Compare the line with the source.")
                elif paper:
                    number = int(line)
                    groups["same sheet and line", paper, number].append(loc)
                    by_paper[paper].add(number)
                    page_ids[paper].add((source, get("page")))
                if status in {"blank", "struck through"}:
                    continue
                reviewed += status == "reviewed"
                present += get("signature check").lower() == "present"
                name = normalize(get("name", "printed name", "full name", "nombre", "nombre completo"))
                address = normalize(get("address", "address raw", "residence address", "street address", "dirección", "direccion"))
                if name and address:
                    groups["same name and address", name, address].append(loc)
                if status in {"check again", "pending"}:
                    warn(loc, "open line", "Read the original line before closing review.")

    if not tables_read:
        raise AuditError("No compatible register. Use a full register with sheet_id and line, or paper and row.")
    for (reason, _, _), locations in groups.items():
        if len(locations) > 1:
            warn(", ".join(locations), reason, "Compare the originals. Never merge on this signal alone.",
                 f"{len(locations)} occurrences", "one expected")
    for paper, seen in by_paper.items():
        first = groups["same sheet and line", paper, min(seen)][0]
        if len(page_ids[paper]) > 1:
            warn(first, "sheet ID on multiple pages", "Check for a rescan or a reused tracking ID.")
        missing = sorted(set(range(1, (expected or max(seen)) + 1)) - seen)
        if missing:
            warn(first, "line gaps", "Check empty lines and omitted rows.", str(missing), "continuous numbering")
        if expected and max(seen) > expected:
            warn(first, "extra lines", "Check the grid and row numbering.", str(max(seen)), str(expected))
    return {
        "flags": [dict(flag, decision=i) for i, flag in enumerate(flags, 1)],
        "data_notes": [
            "File numbers follow argument order. Row numbers include the header.",
            "Totals include repeated inputs and are workload measures only.",
            f"{len(paths)} files, {tables_read} tables, {len(by_paper)} distinct sheet IDs with lines",
            f"{row_count} line records, {reviewed} reviewed, {present} marks present, {len(flags)} review flags",
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("registers", type=Path, nargs="+")
    parser.add_argument("--rows", type=int, help="expected physical lines per paper, including blanks")
    parser.add_argument("--json", action="store_true", help="emit machine-readable flags")
    args = parser.parse_args()
    if args.rows is not None and not 1 <= args.rows <= 9999:
        parser.error("Expected rows must be between 1 and 9999.")
    try:
        report = check(args.registers, args.rows)
        print(json.dumps(report, indent=2) if args.json else format_flags(report))
    except AuditError as exc:
        sys.exit(exc.format())
    except (ValueError, OSError, KeyError, csv.Error, ParseError, zipfile.BadZipFile):
        sys.exit("Could not read a register. Check the paths or export a UTF-8 CSV.")


if __name__ == "__main__":
    main()
