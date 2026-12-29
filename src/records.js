export const MAX_PAGES = 100,
  MAX_BYTES = 96_000_000;
export const statuses = [
  "Pending",
  "Reviewed",
  "Check again",
  "Blank",
  "Struck through",
];
export const marks = [
  "Unchecked",
  "Present",
  "Unclear",
  "Missing",
  "Not applicable",
];
export const attestations = [
  "Unchecked",
  "Pending execution",
  "Seen",
  "Needs check",
  "Not applicable",
];
export const template = () => ({
  left: 0.07,
  top: 0.24,
  right: 0.93,
  bottom: 0.79,
  count: 10,
  columns: [
    { label: "Printed name", end: 0.26 },
    { label: "Address", end: 0.62 },
    { label: "Date signed", end: 0.8 },
    { label: "Signature", end: 1, skip: true },
  ],
});
// Calibrate to writing cells, excluding the header and the affidavit.
// Normalized coordinates let the two grids scale with scan resolution.
export function irving(earlier = false) {
  const edges = earlier
    ? [96, 237, 560, 913, 1362, 1513, 1676, 1946]
    : [73, 219.5, 550, 913.5, 1375.5, 1530.5, 1697.5, 1974];
  const width = edges.at(-1) - edges[0];
  const labels = [
    "Date signed",
    "Signature",
    "Printed name",
    "Residence address",
    "City / state",
    "ZIP code",
    "DOB or voter number",
  ];
  return {
    left: edges[0] / 2048,
    right: edges.at(-1) / 2048,
    top: earlier ? 380 / 1250 : 319.5 / 1243,
    bottom: earlier ? 903 / 1250 : 888 / 1243,
    count: 10,
    columns: edges.slice(1).map((x, i) => ({
      label: labels[i],
      end: (x - edges[0]) / width,
      skip: [1, 4, 6].includes(i),
    })),
  };
}
export function newPage(image, source, number, layout = template()) {
  return {
    image,
    source,
    number,
    layout,
    batch: "",
    paper: "",
    attestation: "Unchecked",
    declared: "",
    notes: "",
    reference: false,
    circulator: "",
    sequence: "",
    rows: [],
    engine: "",
  };
}
export function manualRows(layout) {
  return Array.from({ length: layout.count }, () => ({
    values: layout.columns.map(() => ""),
    raw: layout.columns.map(() => ""),
    scores: layout.columns.map(() => null),
    status: "Pending",
    mark: "Unchecked",
    idMark: "Unchecked",
    note: "",
  }));
}
export const normalize = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const active = (r) =>
  r.status !== "Blank" && r.status !== "Struck through";
export const waiting = (r) =>
  r.status === "Pending" || r.status === "Check again";
export const hasIdBox = (l) =>
  l.columns.some((c) => c.label === "DOB or voter number");
export const readable = (l) => l.columns.some((c) => !c.skip);
export function checkLayout(l) {
  if (
    !l ||
    ![l.left, l.right, l.top, l.bottom].every(
      (n) => Number.isFinite(n) && n >= 0 && n <= 1,
    ) ||
    l.right - l.left < 0.049 ||
    l.bottom - l.top < 0.019 ||
    !Number.isInteger(l.count) ||
    l.count < 1 ||
    l.count > 60 ||
    !Array.isArray(l.columns) ||
    !l.columns.length ||
    l.columns.length > 12
  )
    return false;
  const labels = new Set();
  let last = 0;
  for (const c of l.columns) {
    if (
      !c ||
      typeof c.label !== "string" ||
      !normalize(c.label) ||
      c.label.length > 60 ||
      labels.has(normalize(c.label)) ||
      !Number.isFinite(c.end) ||
      c.end - last < 0.014 ||
      (c.skip !== undefined && typeof c.skip !== "boolean")
    )
      return false;
    labels.add(normalize(c.label));
    last = c.end;
  }
  return last === 1 && readable(l);
}
export function checkProject(data) {
  const validString = (s) => typeof s === "string" && s.length <= 20000;
  if (
    data?.format !== "petition-ocr/1" ||
    !Array.isArray(data.pages) ||
    !data.pages.length ||
    data.pages.length > MAX_PAGES
  )
    return false;
  return data.pages.every(
    (p) =>
      p &&
      (!p.digest ||
        (typeof p.digest === "string" && /^[a-f0-9]{64}$/.test(p.digest))) &&
      checkLayout(p.layout) &&
      typeof p.image === "string" &&
      p.image.startsWith("data:image/jpeg;base64,/9j/") &&
      Number.isInteger(p.number) &&
      p.number >= 1 &&
      [
        p.source,
        p.batch,
        p.paper,
        p.engine,
        p.notes,
        p.declared,
        p.sequence,
        p.circulator,
      ].every(validString) &&
      attestations.includes(p.attestation) &&
      typeof p.reference === "boolean" &&
      Array.isArray(p.rows) &&
      (!p.reference || !p.rows.length) &&
      (!p.rows.length || p.rows.length === p.layout.count) &&
      p.rows.every(
        (r) =>
          r &&
          statuses.includes(r.status) &&
          marks.includes(r.mark) &&
          marks.includes(r.idMark) &&
          validString(r.note) &&
          [r.values, r.raw, r.scores].every(
            (a) => Array.isArray(a) && a.length === p.layout.columns.length,
          ) &&
          r.raw.every(validString) &&
          r.values.every(validString) &&
          r.scores.every((x) => x === null || Number.isFinite(x)),
      ),
  );
}
function add(map, key, val) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(val);
}
export function audit(pages) {
  const serials = new Map(),
    people = new Map(),
    scans = new Map();
  const reports = pages.map((p, i) => {
    const flags = [];
    if (p.digest) add(scans, p.digest + "-" + p.number, i);
    if (p.reference) return { flags, present: 0, lines: [] };
    if (!p.paper.trim()) flags.push("Check sheet ID");
    else add(serials, p.paper.trim().toLowerCase(), i);
    if (["Unchecked", "Needs check"].includes(p.attestation))
      flags.push("Check attestation");
    if (p.attestation === "Pending execution")
      flags.push("Follow up after execution");
    if (!p.rows.length) flags.push("Layout pending");
    const present = p.rows.filter(
      (r) => active(r) && r.mark === "Present",
    ).length;
    if (p.declared !== "" && Number(p.declared) !== present)
      flags.push("Declared count differs from marks present");
    const nameIndex = p.layout.columns.findIndex(
      (c) =>
        !c.skip &&
        /^(printed name|full name|name|nombre|nombre completo)$/.test(
          normalize(c.label),
        ),
    );
    const addrIndex = p.layout.columns.findIndex(
      (c) =>
        !c.skip &&
        /^(street address|residence address|address|dirección|direccion)$/.test(
          normalize(c.label),
        ),
    );
    const lines = p.rows.map((r, j) => {
      const warnings = [];
      if (!active(r)) return warnings;
      if (waiting(r)) warnings.push(r.status);
      if (["Missing", "Unclear", "Unchecked"].includes(r.mark))
        warnings.push("Signature " + r.mark.toLowerCase());
      if (
        hasIdBox(p.layout) &&
        ["Unchecked", "Unclear", "Missing"].includes(r.idMark)
      )
        warnings.push("DOB or voter number " + r.idMark.toLowerCase());
      if (p.layout.columns.some((c, k) => !c.skip && !r.values[k].trim()))
        warnings.push("Empty field");
      const name = normalize(r.values[nameIndex] || ""),
        addr = normalize(r.values[addrIndex] || "");
      if (name && addr) add(people, JSON.stringify([name, addr]), [i, j]);
      return warnings;
    });
    return { flags, present, lines };
  });
  for (const group of scans.values())
    if (group.length > 1)
      for (const i of group)
        reports[i].flags.push(
          "Identical source page (pages " +
            group.map((n) => n + 1).join(", ") +
            ")",
        );
  for (const group of serials.values())
    if (group.length > 1)
      for (const i of group)
        reports[i].flags.push(
          "Repeated sheet ID (pages " +
            group.map((n) => n + 1).join(", ") +
            ")",
        );
  for (const group of people.values())
    if (group.length > 1)
      for (const [i, j] of group) {
        const [pi, pj] = group.find(([a, b]) => a !== i || b !== j);
        reports[i].lines[j].push(
          "Same name and address as page " + (pi + 1) + ", line " + (pj + 1),
        );
      }
  return reports;
}

// Treat user text and machine readings as untrusted spreadsheet input.
export function csv(rows) {
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map((value) => {
            let s = String(value ?? "").replace(/\0/g, "");
            if (/^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(s)) s = "'" + s;
            return '"' + s.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n") +
    "\r\n"
  );
}
export function exportData(pages, kind) {
  const reports = audit(pages);
  if (kind === "totals")
    return csv([
      [
        "pages",
        "reference_pages",
        "not_started",
        "lines_started",
        ...statuses,
        "signature_marks_present",
        "pages_with_flags",
        "lines_with_flags",
      ],
      [
        pages.length,
        pages.filter((p) => p.reference).length,
        pages.filter((p) => !p.reference && !p.rows.length).length,
        pages.reduce((n, p) => n + p.rows.length, 0),
        ...statuses.map((s) =>
          pages.reduce(
            (n, p) => n + p.rows.filter((r) => r.status === s).length,
            0,
          ),
        ),
        reports.reduce((n, r) => n + r.present, 0),
        reports.filter((r) => r.flags.length).length,
        reports.reduce((n, r) => n + r.lines.filter((a) => a.length).length, 0),
      ],
    ]);
  if (kind === "queue") {
    const queue = [["page", "line", "check"]];
    reports.forEach(({ flags, lines }, i) => {
      for (const f of flags) queue.push([i + 1, "", f]);
      lines.forEach((items, j) => {
        for (const f of items) queue.push([i + 1, j + 1, f]);
      });
    });
    return csv(queue);
  }
  const headings = [
    ...new Set(
      pages.flatMap((p) =>
        p.layout.columns.filter((c) => !c.skip).map((c) => c.label.trim()),
      ),
    ),
  ];
  const rows = [
    [
      "page",
      "source",
      "source_page",
      "source_sha256",
      "batch",
      "sheet_id",
      "circulator",
      "page_of",
      "attestation",
      "declared_marks",
      "marks_present",
      "sheet_notes",
      "sheet_flags",
      "line",
      "review",
      "signature_check",
      "id_box_check",
      "line_flags",
      "notes",
      ...headings.map((h) => "field: " + h),
    ],
  ];
  pages.forEach((p, i) => {
    const a = reports[i],
      prefix = [
        i + 1,
        p.source,
        p.number,
        p.digest || "",
        p.batch,
        p.paper,
        p.circulator,
        p.sequence,
        p.attestation,
        p.declared,
        a.present,
        p.notes,
        a.flags.join(" | "),
      ];
    if (!p.rows.length && (!p.reference || kind === "full" || a.flags.length))
      rows.push([
        ...prefix,
        "",
        p.reference ? "Reference" : "Not started",
        "",
        "",
        "",
        "",
        ...headings.map(() => ""),
      ]);
    p.rows.forEach((r, j) => {
      if (kind === "checks" && !a.flags.length && !a.lines[j].length) return;
      const fields = new Map();
      if (active(r))
        p.layout.columns.forEach((c, k) => {
          if (!c.skip) fields.set(c.label.trim(), r.values[k]);
        });
      rows.push([
        ...prefix,
        j + 1,
        r.status,
        active(r) ? r.mark : "",
        active(r) && hasIdBox(p.layout) ? r.idMark : "",
        a.lines[j].join(" | "),
        r.note,
        ...headings.map((h) => fields.get(h) ?? ""),
      ]);
    });
  });
  return csv(rows);
}
