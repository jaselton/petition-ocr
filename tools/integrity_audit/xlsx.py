"""Minimal XLSX reader using only the standard library."""

from __future__ import annotations

import re
import zipfile
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

from integrity_audit.errors import AuditError

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL_NS = {"r": "http://schemas.openxmlformats.org/package/2006/relationships"}
OFFICE_REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def list_xlsx_sheets(path: str | Path) -> list[str]:
    return [entry["name"] for entry in list_xlsx_sheet_entries(path) if entry["kind"] == "worksheet"]


def list_xlsx_sheet_entries(path: str | Path) -> list[dict[str, str]]:
    file_path = Path(path)
    archive = _open_xlsx(file_path)
    with archive:
        return _sheet_entries(archive)


def read_xlsx_grid(path: str | Path, sheet: str | None = None) -> dict[str, object]:
    """Return every cell keyed by its real spreadsheet row and column.

    Row 1 is included. Blank rows omitted from the XML keep their row numbers.
    Formulas, hidden rows and hidden columns are included when present.
    """
    file_path = Path(path)
    archive = _open_xlsx(file_path)
    with archive:
        entry = _choose_sheet(archive, sheet)
        if entry["kind"] != "worksheet":
            return {
                "name": entry["name"],
                "kind": entry["kind"],
                "hidden": entry.get("hidden", "visible"),
                "cells": {},
                "formulas": {},
                "hidden_rows": [],
                "hidden_cols": [],
                "max_row": 0,
                "max_col": 0,
                "empty": True,
            }
        shared = _shared_strings(archive)
        root = ET.fromstring(archive.read(entry["path"]))
        cells: dict[tuple[int, int], str] = {}
        formulas: dict[tuple[int, int], str] = {}
        hidden_rows: set[int] = set()
        hidden_cols = _hidden_columns(root)
        shared_formulas: dict[str, dict[str, Any]] = {}
        pending_shared: list[tuple[int, int, str]] = []
        max_row = 0
        max_col = 0
        next_row = 1
        for row in root.findall("m:sheetData/m:row", NS):
            row_number = _row_number(row.get("r"), next_row)
            next_row = row_number + 1
            if _is_hidden(row.get("hidden")):
                hidden_rows.add(row_number)
            for cell in row.findall("m:c", NS):
                ref = cell.get("r") or ""
                col = _col_index(ref) + 1
                formula, shared_index, is_master = _cell_formula(cell, shared_formulas, row_number, col)
                if shared_index and not is_master:
                    pending_shared.append((row_number, col, shared_index))
                    max_row = max(max_row, row_number)
                    max_col = max(max_col, col)
                elif formula:
                    formulas[(row_number, col)] = formula
                    max_row = max(max_row, row_number)
                    max_col = max(max_col, col)
                value = _cell_value(cell, shared)
                if value == "":
                    continue
                cells[(row_number, col)] = value
                max_row = max(max_row, row_number)
                max_col = max(max_col, col)
        for row_number, col, shared_index in pending_shared:
            master = shared_formulas.get(shared_index)
            if not master:
                continue
            formulas[(row_number, col)] = translate_shared_formula(
                master["formula"],
                master["row"],
                master["col"],
                row_number,
                col,
            )
        return {
            "name": entry["name"],
            "kind": "worksheet",
            "hidden": entry.get("hidden", "visible"),
            "cells": cells,
            "formulas": formulas,
            "hidden_rows": sorted(hidden_rows),
            "hidden_cols": sorted(hidden_cols),
            "max_row": max_row,
            "max_col": max_col,
            "empty": not cells and not formulas,
        }


def table_from_grid(grid: dict[str, object], path: str | Path = "") -> tuple[list[str], list[list[str]], int]:
    """Return the header, body, and first data-row number from an already read grid."""
    if grid["kind"] != "worksheet":
        raise AuditError(
            f"sheet {grid['name']!r} is not a worksheet.",
            hint="Pass a worksheet name, or omit --sheet to check every worksheet.",
        )
    cells: dict[tuple[int, int], str] = grid["cells"]  # type: ignore[assignment]
    if not cells:
        raise AuditError(f"{path or grid['name']} has no rows.", hint="The first row should be a header.")
    max_row = int(grid["max_row"])
    max_col = int(grid["max_col"])
    header_row = min(row for row, _col in cells)
    header_cells = [cells.get((header_row, col), "") for col in range(1, max_col + 1)]
    header = [cell.strip() or f"column_{i+1}" for i, cell in enumerate(header_cells)]
    body = [
        [cells.get((row, col), "") for col in range(1, len(header) + 1)]
        for row in range(header_row + 1, max_row + 1)
    ]
    return header, body, header_row + 1


def read_xlsx(path: str | Path, sheet: str | None = None) -> tuple[list[str], list[list[str]]]:
    header, body, _first_data_row = table_from_grid(read_xlsx_grid(path, sheet=sheet), path)
    return header, body


def read_xlsx_table(path: str | Path, sheet: str | None = None) -> tuple[list[str], list[list[str]], int]:
    """Return the header, body, and the spreadsheet row number of the first data row."""
    return table_from_grid(read_xlsx_grid(path, sheet=sheet), path)


def _open_xlsx(file_path: Path) -> zipfile.ZipFile:
    if not file_path.exists():
        raise AuditError(f"file not found: {file_path}", hint="Pass an .xlsx workbook.")
    try:
        return zipfile.ZipFile(file_path)
    except zipfile.BadZipFile as exc:
        raise AuditError(
            f"{file_path} is not a readable .xlsx file.",
            hint="Export the sheet as CSV and rerun `integrity-audit sheets`.",
        ) from exc


def _shared_strings(archive: zipfile.ZipFile) -> list[str]:
    try:
        root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
    except KeyError:
        return []
    strings = []
    for item in root.findall("m:si", NS):
        texts = [node.text or "" for node in item.findall(".//m:t", NS)]
        strings.append("".join(texts))
    return strings


def _sheet_entries(archive: zipfile.ZipFile) -> list[dict[str, str]]:
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    sheets = workbook.findall("m:sheets/m:sheet", NS)
    if not sheets:
        raise AuditError("workbook has no sheets.", hint="Export a sheet as CSV.")
    rels = {
        rel.get("Id"): rel
        for rel in ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    }
    entries = []
    for index, sheet in enumerate(sheets, start=1):
        name = sheet.get("name") or f"sheet_{index}"
        rel = rels.get(sheet.get(OFFICE_REL))
        target = (rel.get("Target") if rel is not None else "") or ""
        rel_type = (rel.get("Type") if rel is not None else "") or ""
        if target.startswith("/"):
            path = target.lstrip("/")
        elif target:
            path = "xl/" + target.lstrip("/")
        else:
            path = f"xl/worksheets/sheet{index}.xml"
        kind = "worksheet"
        if "chartsheet" in rel_type or path.startswith("xl/chartsheets/"):
            kind = "chartsheet"
        elif rel_type and "worksheet" not in rel_type:
            kind = "other"
        hidden = (sheet.get("state") or "visible").strip() or "visible"
        entries.append({"name": name, "kind": kind, "path": path, "hidden": hidden})
    return entries


def _choose_sheet(archive: zipfile.ZipFile, sheet: str | None) -> dict[str, str]:
    entries = _sheet_entries(archive)
    if sheet:
        match = next((entry for entry in entries if entry["name"] == sheet), None)
        if match is None:
            names = ", ".join(entry["name"] for entry in entries)
            raise AuditError(
                f"sheet {sheet!r} not found.",
                hint=f"Available sheets: {names}",
            )
        return match
    worksheet = next((entry for entry in entries if entry["kind"] == "worksheet"), None)
    return worksheet or entries[0]


def _row_number(raw: str | None, fallback: int) -> int:
    if raw and raw.isdigit():
        return int(raw)
    return fallback


def _is_hidden(raw: str | None) -> bool:
    return (raw or "").strip().lower() in {"1", "true"}


def _hidden_columns(root: ET.Element) -> set[int]:
    hidden: set[int] = set()
    for col in root.findall("m:cols/m:col", NS):
        if not _is_hidden(col.get("hidden")):
            continue
        try:
            start = int(col.get("min") or "0")
            end = int(col.get("max") or start)
        except ValueError:
            continue
        if start < 1:
            continue
        hidden.update(range(start, end + 1))
    return hidden


F_TAG = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}f"
V_TAG = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}v"


def _child(cell: ET.Element, tag: str) -> ET.Element | None:
    for child in cell:
        if child.tag == tag:
            return child
    return None


def _cell_formula(
    cell: ET.Element,
    shared_formulas: dict[str, dict[str, Any]],
    row: int,
    col: int,
) -> tuple[str, str, bool]:
    node = _child(cell, F_TAG)
    if node is None:
        return "", "", False
    text = (node.text or "").strip()
    formula_type = (node.get("t") or "").strip().lower()
    shared_index = node.get("si") or ""
    if formula_type == "shared" and shared_index:
        if text:
            shared_formulas[shared_index] = {"formula": text, "row": row, "col": col}
            return text, shared_index, True
        return "", shared_index, False
    return text, "", False


FORMULA_REF = re.compile(
    r"(?P<sheet>(?:'[^']+'|[A-Za-z_][A-Za-z0-9_.]*)!)?"
    r"(?P<col_abs>\$?)(?P<col>[A-Za-z]{1,3})"
    r"(?P<row_abs>\$?)(?P<row>\d+)(?![A-Za-z0-9_(])"
)
FUNCTION_TOKENS = {"LOG10", "ATAN2"}


def translate_shared_formula(
    formula: str,
    master_row: int,
    master_col: int,
    row: int,
    col: int,
) -> str:
    drow = row - master_row
    dcol = col - master_col

    def replace(match: re.Match[str]) -> str:
        token = f"{match.group('col')}{match.group('row')}".upper()
        if token in FUNCTION_TOKENS:
            return match.group(0)
        next_col = _col_index(match.group("col") + "1") + 1
        next_row = int(match.group("row"))
        if not match.group("col_abs"):
            next_col += dcol
        if not match.group("row_abs"):
            next_row += drow
        if next_col < 1 or next_row < 1:
            return match.group(0)
        return (
            f"{match.group('sheet') or ''}"
            f"{match.group('col_abs')}{column_letter(next_col)}"
            f"{match.group('row_abs')}{next_row}"
        )

    return FORMULA_REF.sub(replace, formula)


def _cell_value(cell: ET.Element, shared: list[str]) -> str:
    cell_type = cell.get("t")
    if cell_type == "inlineStr":
        texts = [node.text or "" for node in cell.findall(".//m:t", NS)]
        return "".join(texts)
    value_node = _child(cell, V_TAG)
    if value_node is None or value_node.text is None:
        return ""
    raw = value_node.text
    if cell_type == "s":
        try:
            return shared[int(raw)]
        except (ValueError, IndexError):
            return raw
    return raw


def column_letter(index: int) -> str:
    """Return the spreadsheet column letter for a 1-based column index."""
    letters = ""
    current = index
    while current:
        current, remainder = divmod(current - 1, 26)
        letters = chr(65 + remainder) + letters
    return letters or "A"


def cell_ref(row: int, col: int) -> str:
    return f"{column_letter(col)}{row}"


def range_ref(row1: int, col1: int, row2: int, col2: int) -> str:
    start = cell_ref(row1, col1)
    end = cell_ref(row2, col2)
    return start if start == end else f"{start}:{end}"


def _col_index(ref: str) -> int:
    index = 0
    for ch in ref:
        if ch.isdigit():
            break
        if "A" <= ch <= "Z" or "a" <= ch <= "z":
            index = index * 26 + (ord(ch.upper()) - 64)
    return index - 1 if index else 0
