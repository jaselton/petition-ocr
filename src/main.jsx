import { useState, useRef, useMemo, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Scan,
  LockSimple,
  FolderOpen,
  FilePlus,
  ArrowRight,
  CaretLeft,
  CaretRight,
  Download,
  FloppyDisk,
  FileArrowUp,
  Table,
  Trash,
  X,
  ArrowLeft,
  CheckCircle,
} from "@phosphor-icons/react";
import { Layout, Review } from "./Sheet.jsx";
import { readFiles, makeWorker, scan, demo, imageOf } from "./scans.js";
import {
  audit,
  waiting,
  manualRows,
  checkProject,
  exportData,
  checkLayout,
  MAX_BYTES,
} from "./records.js";

function download(name, content, type = "application/json") {
  const a = document.createElement("a"),
    url = URL.createObjectURL(new Blob([content], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const stamp = () =>
  new Date().toISOString().replace(/[.:]/g, "-").slice(0, 19) + "Z";

function Welcome({ open, resume, practice }) {
  const sample = useMemo(() => demo(), []);
  return (
    <main className="welcome">
      <article>
        <small>LOCAL DOCUMENT READER</small>
        <h1>
          Petition sheets,
          <br />
          <em>line by line.</em>
        </h1>
        <p>
          Turn scans into a spreadsheet you can check. Fit the grid to your
          form, review each reading against the paper, and flag anything
          uncertain.
        </p>
        <div className="row">
          <button className="primary" onClick={open}>
            <FileArrowUp />
            Open scans
          </button>
          <button onClick={resume}>
            <FolderOpen />
            Resume project
          </button>
        </div>
        <p className="hint">
          PDF, JPG, PNG or WebP · Up to 100 pages per project
        </p>
        <button className="link practice" onClick={() => practice(sample)}>
          Try a sample sheet <ArrowRight />
        </button>
      </article>
      <aside className="illustration" aria-hidden="true">
        <div className="preview">
          <img src={sample.image} alt="" />
          <div className="capture">
            <span>01</span>
          </div>
        </div>
        <div className="callout">
          <CheckCircle weight="fill" />
          <div>
            <small>PRINTED NAME</small>
            <b>Mira Finch</b>
          </div>
          <div>
            <small>ADDRESS</small>
            <b>17 Sample Lane</b>
          </div>
        </div>
      </aside>
    </main>
  );
}
function Register({ pages, reports, jump, remove, markBacks }) {
  const rows = pages.flatMap((p) => p.rows);
  return (
    <section className="register">
      <small>03 &nbsp; / &nbsp; REGISTER</small>
      <h2>Sheet register</h2>
      <p>
        Use the paper ID to check for repeat photos. A hold for execution is a
        follow-up, and a repeat is a reason to compare the originals.
      </p>
      {pages.length > 1 && (
        <div className="row">
          <button onClick={markBacks}>Identify even PDF pages as backs</button>
          <p className="hint">For front-first duplex scans only</p>
        </div>
      )}
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              {[
                "Page",
                "Paper / batch",
                "Reviewed",
                "Present",
                "Follow-up",
                "",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pages.map((p, i) => {
              const flags = reports[i].flags,
                alerts = reports[i].lines,
                pending = p.rows.findIndex(waiting);
              return (
                <tr key={i}>
                  <td>
                    <button
                      className="link"
                      onClick={() => jump(i, Math.max(0, pending))}
                    >
                      {i + 1} · {p.source} / {p.number}
                    </button>
                  </td>
                  <td>
                    {p.reference ? "Reference" : p.paper || "No ID"}
                    <p className="hint">{p.batch}</p>
                  </td>
                  <td>
                    {p.rows.filter((r) => r.status === "Reviewed").length} /{" "}
                    {p.rows.length || "–"}
                  </td>
                  <td>{reports[i].present}</td>
                  <td>
                    <div>{flags.join(" · ")}</div>
                    <div className="row">
                      {alerts.map((a, j) =>
                        a.length > 0 ? (
                          <button
                            key={j}
                            className="link"
                            title={a.join(" · ")}
                            onClick={() => jump(i, j)}
                          >
                            L{j + 1}
                          </button>
                        ) : null,
                      )}
                    </div>
                  </td>
                  <td>
                    <button
                      aria-label={"Remove page " + (i + 1)}
                      className="square"
                      onClick={() => remove(i)}
                    >
                      <Trash />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="totals">
        {pages.length} pages ·{" "}
        {pages.filter((p) => !p.reference && !p.rows.length).length} unstarted ·{" "}
        {rows.filter((r) => r.status === "Reviewed").length} reviewed lines ·{" "}
        {rows.filter(waiting).length} lines open ·{" "}
        {reports.reduce((n, r) => n + r.present, 0)} marks present
      </div>
      <p className="hint">
        Raw workload totals include repeated sheets. These are not verified or
        unique signer counts.
      </p>
    </section>
  );
}
function App() {
  const [pages, setPages] = useState([]),
    [i, setI] = useState(0),
    [j, setJ] = useState(0),
    [lang, setLang] = useState("eng");
  const [register, setReg] = useState(false),
    [saved, setSaved] = useState(null),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [canStop, setCanStop] = useState(false);
  const input = useRef(null),
    project = useRef(null),
    layoutFile = useRef(null),
    dialog = useRef(null),
    cancel = useRef(false);
  const p = pages[i],
    reports = useMemo(() => audit(pages), [pages]),
    dirty = pages.length > 0 && saved !== pages;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function jump(index, line = 0) {
    setReg(false);
    setI(index);
    setJ(line);
    setError("");
    window.scrollTo(0, 0);
  }
  function patch(data) {
    setPages((prev) => prev.map((x, k) => (k === i ? { ...x, ...data } : x)));
  }
  function clear() {
    setPages([]);
    setSaved(null);
    jump(0);
  }
  function remove(index) {
    if (
      !confirm(
        "Remove this page and any readings from this project? The original file stays on disk.",
      )
    )
      return;
    if (pages.length === 1) clear();
    else {
      setPages(pages.filter((_, k) => index !== k));
      setI(0);
      setJ(0);
    }
  }
  async function run(fn) {
    setError("");
    setBusy("Preparing…");
    cancel.current = false;
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? "Invalid file format. Check your saved copy."
          : e?.message ||
              "Could not read this file. Use another scan or enter the lines manually.",
      );
    } finally {
      setBusy("");
      setCanStop(false);
    }
  }
  function choose(ref) {
    ref.current.click();
  }
  function picker(ref, accept, multiple, fn) {
    return (
      <input
        type="file"
        hidden
        ref={ref}
        multiple={multiple}
        accept={accept}
        onChange={(e) => {
          const files = Array.from(e.target.files);
          e.target.value = "";
          if (files.length) run(() => fn(files));
        }}
      />
    );
  }
  async function add(files) {
    const incoming = await readFiles(files, pages, setBusy);
    if (!incoming.length) throw Error("No pages to add.");
    setPages([...pages, ...incoming]);
    jump(pages.length);
  }
  async function resume([file]) {
    if (file.size > MAX_BYTES + 32_000_000)
      throw Error("Project exceeds the import limit.");
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw Error("Unable to parse this project. Try an earlier dated backup.");
    }
    if (!checkProject(data))
      throw Error("Choose a project saved by Petition OCR.");
    for (const x of data.pages) await imageOf(x.image);
    setSaved(data.pages);
    setPages(data.pages);
    jump(0);
    setReg(true);
  }
  function save() {
    const data = { format: "petition-ocr/1", pages };
    if (!checkProject(data)) {
      setError("Check the grid, row count and column labels before saving.");
      return;
    }
    const text = JSON.stringify(data);
    if (new Blob([text]).size > MAX_BYTES + 32_000_000) {
      setError(
        "This project exceeds the restore limit. Export the private register before reducing the number of pages.",
      );
      return;
    }
    download("private-project-" + stamp() + ".petition.json", text);
    setSaved(pages);
  }
  function reuse() {
    if (
      confirm(
        "Replace the grid on all unstarted pages with the current layout? Pages with readings will stay unchanged.",
      )
    )
      setPages(
        pages.map((x) =>
          x.reference || x.rows.length ? x : { ...x, layout: p.layout },
        ),
      );
  }
  function read(all) {
    if (
      all &&
      !confirm(
        "Use this grid on all unstarted pages? Check that the scans have the same orientation and margins first.",
      )
    )
      return;
    run(async () => {
      setBusy("Starting offline OCR…");
      setCanStop(true);
      const worker = await makeWorker(lang);
      let first;
      try {
        for (const [k, x] of pages.entries()) {
          if (x.reference || x.rows.length || (!all && k !== i)) continue;
          const sheet = { ...x, layout: p.layout };
          const rows = await scan(
            sheet,
            worker,
            (line) =>
              setBusy(
                "Reading page " +
                  (k + 1) +
                  " · line " +
                  line +
                  " of " +
                  p.layout.count,
              ),
            cancel,
          );
          if (!rows) break;
          setPages((prev) =>
            prev.map((q, ix) =>
              ix === k
                ? {
                    ...sheet,
                    rows,
                    engine: lang === "eng" ? "English OCR" : "Spanish OCR",
                  }
                : q,
            ),
          );
          first ??= k;
        }
      } finally {
        await worker.terminate();
      }
      if (first !== undefined) jump(first);
    });
  }
  const startSample = (sample) => {
    setPages([sample]);
    jump(0);
  };
  return (
    <>
      <div inert={Boolean(busy)} spellCheck={false}>
        {picker(input, ".pdf,.jpeg,.jpg,.png,.webp", true, add)}
        {picker(project, ".json", false, resume)}
        {picker(layoutFile, ".json", false, async ([file]) => {
          if (file.size > 20000)
            throw Error("Choose a saved layout, not a project.");
          const layout = JSON.parse(await file.text());
          if (!checkLayout(layout)) throw Error("Invalid grid layout.");
          patch({ layout });
        })}
        <header>
          <div className="bar">
            <button
              className="brand"
              onClick={() => {
                if (
                  !p ||
                  !dirty ||
                  confirm("Leave this project and discard any unsaved changes?")
                )
                  clear();
              }}
            >
              <span>
                <Scan weight="bold" />
              </span>
              Petition OCR
            </button>
            <div className="row">
              {!p ? (
                <span className="privacy">
                  <LockSimple />
                  Offline processing
                </span>
              ) : (
                <>
                  <span className="privacy">
                    {dirty ? "Unsaved changes" : "Project loaded or downloaded"}
                  </span>
                  <button onClick={() => choose(input)}>
                    <FilePlus />
                    Add pages
                  </button>
                  <button onClick={save}>
                    <FloppyDisk />
                    Save project
                  </button>
                  <button
                    className="primary"
                    onClick={() => dialog.current.showModal()}
                  >
                    <Download />
                    Export
                  </button>
                </>
              )}
            </div>
          </div>
        </header>
        {error && (
          <div role="alert" className="error">
            <span>{error}</span>
            <button
              className="square"
              aria-label="Dismiss"
              onClick={() => setError("")}
            >
              <X />
            </button>
          </div>
        )}
        {!p ? (
          <Welcome
            open={() => choose(input)}
            resume={() => choose(project)}
            practice={startSample}
          />
        ) : (
          <main className="desk">
            <div className="nav">
              <div className="row">
                <button
                  className="square"
                  aria-label="Previous page"
                  disabled={!i}
                  onClick={() => jump(i - 1)}
                >
                  <CaretLeft />
                </button>
                <select
                  aria-label="Page"
                  value={i}
                  onChange={(e) => jump(Number(e.target.value))}
                >
                  {pages.map((x, k) => (
                    <option value={k} key={k}>
                      Page {k + 1} of {pages.length} · {x.paper || x.source} /{" "}
                      {x.number}
                    </option>
                  ))}
                </select>
                <button
                  className="square"
                  aria-label="Next page"
                  disabled={i === pages.length - 1}
                  onClick={() => jump(i + 1)}
                >
                  <CaretRight />
                </button>
              </div>
              <button onClick={() => setReg(!register)}>
                {register ? (
                  <>
                    <ArrowLeft />
                    Back to page
                  </>
                ) : (
                  <>
                    <Table />
                    Sheet register
                  </>
                )}
              </button>
            </div>
            {register ? (
              <Register
                pages={pages}
                reports={reports}
                jump={jump}
                remove={remove}
                markBacks={() => {
                  const isBack = (x) =>
                    /\.pdf$/i.test(x.source) &&
                    x.number % 2 === 0 &&
                    !x.rows.length &&
                    !x.reference;
                  const n = pages.filter(isBack).length;
                  if (!n) {
                    setError("No unstarted even PDF pages found.");
                    return;
                  }
                  if (
                    confirm(
                      "Keep " +
                        n +
                        " even PDF pages as reference only? Verify the order first. You can change each back separately.",
                    )
                  )
                    setPages(
                      pages.map((x) =>
                        isBack(x) ? { ...x, reference: true } : x,
                      ),
                    );
                }}
              />
            ) : p.rows.length ? (
              <Review
                p={p}
                patch={patch}
                j={j}
                setJ={setJ}
                report={reports[i]}
                goNext={() => {
                  const next = pages.findIndex(
                    (item, k) => k > i && !item.reference,
                  );
                  if (next >= 0) jump(next);
                  else setReg(true);
                }}
                reset={() => {
                  if (
                    confirm(
                      "Clear this page’s readings, corrections and line notes so you can refit its grid? Save a project copy first if you need them.",
                    )
                  ) {
                    patch({ rows: [], engine: "" });
                    setJ(0);
                  }
                }}
              />
            ) : (
              <Layout
                key={i}
                p={p}
                patch={patch}
                run={run}
                read={read}
                n={pages.filter((x) => !x.reference && !x.rows.length).length}
                manual={() =>
                  patch({ rows: manualRows(p.layout), engine: "Manual" })
                }
                language={lang}
                setLanguage={setLang}
                reuse={reuse}
                loadLayout={() => choose(layoutFile)}
                saveLayout={() => {
                  const { left, top, right, bottom, count, columns } = p.layout;
                  download(
                    "layout.json",
                    JSON.stringify({
                      left,
                      top,
                      right,
                      bottom,
                      count,
                      columns: columns.map(({ label, end, skip }) => ({
                        label,
                        end,
                        skip,
                      })),
                    }),
                  );
                }}
              />
            )}
            <p className="hint footnote">
              No autosave. Save dated project copies to a private folder. They
              include every page image and your notes.
            </p>
          </main>
        )}
        <footer>
          <span>
            <LockSimple />
            Files are processed in this tab. No uploads.
          </span>
          <button
            className="link"
            onClick={() =>
              download(
                "Petition-OCR-licenses.txt",
                document.getElementById("notices").textContent,
                "text/plain",
              )
            }
          >
            License and notices
          </button>
        </footer>
        <dialog ref={dialog} className="exports">
          <div className="row spread">
            <h2>Export CSV</h2>
            <button
              className="square"
              aria-label="Close"
              onClick={() => dialog.current.close()}
            >
              <X />
            </button>
          </div>
          <p>
            Detailed exports include unverified readings and private
            information. Import columns as text to keep leading zeros.
          </p>
          {[
            [
              "totals",
              "Totals only",
              "Counts without names, file details or notes.",
            ],
            [
              "queue",
              "Page and line checklist",
              "Locations and check reasons only. No names or notes.",
            ],
            [
              "checks",
              "Private checklist",
              "Flagged lines and sheets that need follow-up.",
            ],
            [
              "full",
              "Private register",
              "All lines, statuses and corrected fields.",
            ],
          ].map(([key, title, desc]) => (
            <button
              className="export"
              key={key}
              onClick={() => {
                download(
                  "petition-" + key + "-" + stamp() + ".csv",
                  exportData(pages, key),
                  "text/csv;charset=utf-8",
                );
                dialog.current.close();
              }}
            >
              <span>
                {title}
                <p className="hint">{desc}</p>
              </span>
              <Download />
            </button>
          ))}
        </dialog>
      </div>
      {busy && (
        <div className="busy" role="status">
          <Scan size={38} />
          <strong>{busy}</strong>
          {canStop && (
            <button
              onClick={() => {
                cancel.current = true;
                setBusy("Stopping after the current field…");
              }}
            >
              Stop OCR
            </button>
          )}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
