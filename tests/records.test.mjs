import test from "node:test";
import assert from "node:assert/strict";
import {
  audit,
  manualRows,
  newPage,
  checkProject,
  checkLayout,
  irving,
  template,
  exportData,
  csv,
} from "../src/records.js";

function sample(layout = template()) {
  const p = newPage(
    "data:image/jpeg;base64,/9j/",
    "private-source.jpg",
    1,
    layout,
  );
  p.paper = "007";
  p.attestation = "Seen";
  p.notes = "private-note";
  p.rows = manualRows(layout);
  return p;
}
test("grid boundaries, column names and file validation", () => {
  const p = sample(irving());
  assert.equal(p.rows.length, 10);
  assert.equal(p.layout.columns.length, 7);
  assert.deepEqual(
    p.layout.columns.filter((c) => c.skip).map((c) => c.label),
    ["Signature", "City / state", "DOB or voter number"],
  );
  const project = { format: "petition-ocr/1", pages: [p] };
  assert.ok(checkProject(project));
  p.image = "https://example.invalid/";
  assert.ok(!checkProject(project));
  for (const count of [0, 61, null, 2.5])
    assert.ok(!checkLayout({ ...template(), count }));
  const l = template();
  l.columns[1].label = "printed NAME";
  assert.ok(!checkLayout(l));
});
test("review is independent of a signature mark or an ID check", () => {
  const p = sample(irving());
  p.rows[0].status = "Reviewed";
  assert.equal(audit([p])[0].present, 0);
  assert.ok(audit([p])[0].lines[0].includes("DOB or voter number unchecked"));
  p.rows[0].idMark = "Present";
  p.rows[0].mark = "Present";
  p.declared = "15";
  assert.match(audit([p])[0].flags.join(" "), /Declared count/);
  p.rows[0].status = "Struck through";
  assert.equal(audit([p])[0].present, 0);
});
test("same address alone is insufficient, repeats are preserved", () => {
  const p = sample(),
    q = sample();
  p.rows[0].values = ["Mira Finch", "17 Sample Lane", "03/08/2026", ""];
  q.rows[0].values = ["A. Finch", "17 Sample Lane", "03/09/2026", ""];
  assert.doesNotMatch(audit([p, q])[0].lines[0].join(" "), /Same name/);
  q.rows[0].values[0] = "MIRA  FINCH";
  const before = JSON.stringify([p, q]);
  const result = audit([p, q]);
  assert.match(result[0].lines[0].join(" "), /page 2, line 1/);
  assert.match(result[1].flags.join(" "), /Repeated sheet/);
  assert.equal(JSON.stringify([p, q]), before);
});
test("redacted reports exclude metadata, free text, headings and readings", () => {
  const p = sample();
  p.rows[0].values[0] = "private-name";
  p.rows[0].note = "private-line-note";
  p.circulator = "private-code";
  p.layout.columns[1].label = "private-label";
  for (const kind of ["totals", "queue"])
    assert.doesNotMatch(exportData([p], kind), /private-|007/);
  assert.match(exportData([p], "full"), /private-name/);
  p.rows[0].status = "Blank";
  assert.doesNotMatch(exportData([p], "full"), /private-name/);
});
test("protect spreadsheet cells and quote embedded separators", () => {
  const out = csv([["=2+3", "  +5", "@site", "-8", 'A, "B"']]);
  assert.equal(out, '\ufeff"\'=2+3","\'  +5","\'@site","\'-8","A, ""B"""\r\n');
});
test("backs remain linked to their source and do not inflate counts", () => {
  const p = newPage("", "source", 2);
  p.reference = true;
  assert.deepEqual(audit([p])[0], { flags: [], lines: [], present: 0 });
  assert.match(exportData([p], "full"), /Reference/);
  assert.doesNotMatch(exportData([p], "checks"), /Reference/);
  assert.match(exportData([p], "totals"), /"1","1","0","0"/);
});
