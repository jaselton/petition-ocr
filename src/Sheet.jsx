import { useState, useRef, useEffect } from "react";
import {
  ArrowClockwise,
  Plus,
  Minus,
  Eye,
  EyeSlash,
  Scan,
  Crosshair,
  CaretLeft,
  CaretRight,
  Flag,
  Rows,
  ArrowRight,
  ArrowsOut,
  X,
  Warning,
} from "@phosphor-icons/react";
import {
  hasIdBox,
  irving,
  template,
  checkLayout,
  attestations,
  marks,
  waiting,
  active,
} from "./records.js";
import { detect, irvingForScan, rotate, imageOf, crop } from "./scans.js";

const pct = (x) => x * 100 + "%";
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
export function Select({ label, value, set, options }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}
export function Info({ p, patch }) {
  return (
    <>
      <div className="pair">
        <label>
          Batch
          <input
            placeholder="Optional"
            value={p.batch}
            onChange={(e) => patch({ batch: e.target.value })}
          />
        </label>
        <label>
          Sheet ID
          <input
            placeholder="Unique tracking ID"
            value={p.paper}
            onChange={(e) => patch({ paper: e.target.value })}
          />
        </label>
      </div>
      <div className="pair">
        <label>
          Circulator
          <input
            placeholder="Optional code"
            value={p.circulator}
            onChange={(e) => patch({ circulator: e.target.value })}
          />
        </label>
        <label>
          Page of set
          <input
            placeholder="e.g. 1 of 3"
            value={p.sequence}
            onChange={(e) => patch({ sequence: e.target.value })}
          />
        </label>
      </div>
    </>
  );
}
export function SheetInfo({ p, patch, report }) {
  return (
    <>
      <Info p={p} patch={patch} />
      <div className="pair">
        <Select
          label="Attestation"
          value={p.attestation}
          set={(attestation) => patch({ attestation })}
          options={attestations}
        />
        <label>
          Declared marks
          <input
            type="number"
            min="0"
            max="999"
            placeholder="If printed"
            value={p.declared}
            onChange={(e) => patch({ declared: e.target.value })}
          />
        </label>
      </div>
      <label>
        Sheet notes
        <input
          placeholder="Circulator, rescan, source…"
          value={p.notes}
          onChange={(e) => patch({ notes: e.target.value })}
        />
      </label>
      {report.flags.length > 0 && (
        <p className="alert">{report.flags.join(" · ")}</p>
      )}
    </>
  );
}

function Grid({ layout: l, change }) {
  const drag = useRef(null);
  const coords = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  function start(e) {
    e.preventDefault();
    const handle = e.target.dataset.handle;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { handle, pos: coords(e), old: l };
  }
  function move(e) {
    if (!drag.current) return;
    const {
      handle,
      pos: [x0, y0],
      old,
    } = drag.current;
    const [x, y] = coords(e);
    if (handle === "move") {
      const dx = clamp(x - x0, -old.left, 1 - old.right),
        dy = clamp(y - y0, -old.top, 1 - old.bottom);
      change({
        ...old,
        left: old.left + dx,
        right: old.right + dx,
        top: old.top + dy,
        bottom: old.bottom + dy,
      });
    } else if (handle?.startsWith("col")) {
      const i = Number(handle.slice(3)),
        columns = old.columns.slice();
      columns[i] = {
        ...columns[i],
        end: clamp(
          (x - old.left) / (old.right - old.left),
          (columns[i - 1]?.end || 0) + 0.02,
          columns[i + 1].end - 0.02,
        ),
      };
      change({ ...old, columns });
    } else if (handle) {
      const h = handle.includes("l") ? "left" : "right",
        v = handle.includes("t") ? "top" : "bottom";
      change({
        ...old,
        [h]:
          h === "left"
            ? clamp(x, 0, old.right - 0.05)
            : clamp(x, old.left + 0.05, 1),
        [v]:
          v === "top"
            ? clamp(y, 0, old.bottom - 0.02)
            : clamp(y, old.top + 0.02, 1),
      });
    } else if (Math.abs(x - x0) > 0.05 && Math.abs(y - y0) > 0.02) {
      change({
        ...old,
        left: clamp(Math.min(x, x0), 0, 1),
        top: clamp(Math.min(y, y0), 0, 1),
        right: clamp(Math.max(x, x0), 0, 1),
        bottom: clamp(Math.max(y, y0), 0, 1),
      });
    }
  }
  return (
    <div
      className="overlay"
      onPointerDown={start}
      onPointerMove={move}
      onLostPointerCapture={() => (drag.current = null)}
    >
      <div
        data-handle="move"
        className="grid"
        style={{
          left: pct(l.left),
          width: pct(l.right - l.left),
          top: pct(l.top),
          height: pct(l.bottom - l.top),
        }}
      >
        {Array.from({ length: Math.max(l.count - 1, 0) }, (_, i) => (
          <i key={i} style={{ top: pct((i + 1) / l.count) }} />
        ))}
        {l.columns.map((c, i) => (
          <div
            className={"band " + (c.skip ? "skip" : "")}
            key={i}
            style={{
              left: pct(l.columns[i - 1]?.end || 0),
              width: pct(c.end - (l.columns[i - 1]?.end || 0)),
            }}
          >
            <b>{i + 1}</b>
          </div>
        ))}
        {l.columns.slice(0, -1).map((c, i) => (
          <span
            key={i}
            data-handle={"col" + i}
            className="divider"
            style={{ left: pct(c.end) }}
          />
        ))}
        {["tl", "tr", "bl", "br"].map((h) => (
          <div className={"corner " + h} key={h} data-handle={h} />
        ))}
      </div>
    </div>
  );
}
export function Layout({
  p,
  patch,
  run,
  read,
  manual,
  n,
  language,
  setLanguage,
  reuse,
  saveLayout,
  loadLayout,
}) {
  const l = p.layout,
    valid = checkLayout(l);
  const change = (layout) => patch({ layout });
  const update = (i, part) =>
    change({
      ...l,
      columns: l.columns.map((col, k) => (i === k ? { ...col, ...part } : col)),
    });
  function resize(delta) {
    const cols = l.columns.slice();
    if (delta > 0) cols.push({ label: "Field " + (cols.length + 1) });
    else cols.pop();
    change({
      ...l,
      columns: cols.map((c, i) => ({ ...c, end: (i + 1) / cols.length })),
    });
  }
  const [zoom, setZoom] = useState(false);
  if (p.reference)
    return (
      <div className="workspace">
        <img className="back" alt="Reference page" src={p.image} />
        <section className="controls">
          <small>REFERENCE ONLY</small>
          <h2>Back or insert</h2>
          <p>Kept with the project and excluded from line counts and OCR.</p>
          <Info p={p} patch={patch} />
          <label>
            Reference notes
            <input
              value={p.notes}
              onChange={(e) => patch({ notes: e.target.value })}
            />
          </label>
          <button onClick={() => patch({ reference: false })}>
            Use as signer page
          </button>
        </section>
      </div>
    );
  return (
    <div className="workspace">
      <section className="stage">
        <div className="toolbar">
          <button
            onClick={() =>
              run(async () => {
                const layout = await detect(p.image, l);
                if (!checkLayout(layout))
                  throw Error("Adjust the grid manually.");
                change(layout);
              })
            }
          >
            <Crosshair />
            Find grid
          </button>
          <button
            onClick={() =>
              run(async () => patch({ image: await rotate(p.image) }))
            }
          >
            <ArrowClockwise />
            Rotate
          </button>
          <button onClick={() => setZoom(!zoom)}>
            {zoom ? <Minus /> : <Plus />}
            {zoom ? "Fit" : "Zoom"}
          </button>
        </div>
        <div className="scroll">
          <div className={"paper " + (zoom ? "zoom" : "")}>
            <img
              src={p.image}
              draggable="false"
              alt="Page with adjustable grid"
            />
            <Grid layout={l} change={change} />
          </div>
        </div>
      </section>
      <section className="controls">
        <small>01 &nbsp; / &nbsp; LAYOUT</small>
        <h2>Set the writing area</h2>
        <div className="row">
          <button
            className="preset"
            onClick={() =>
              run(async () => change(await irvingForScan(p.image)))
            }
          >
            Irving · 10 rows
          </button>
          <button onClick={() => change(template())}>General grid</button>
        </div>
        {hasIdBox(l) && (
          <div>
            <p className="hint">
              Check the first and last rows. OCR skips the signature, city and
              ID by default.
            </p>
            <button
              className="link"
              onClick={() => change(irving(l.top < 0.28))}
            >
              {l.top < 0.28
                ? "Use earlier Irving grid"
                : "Use current Irving grid"}
            </button>
          </div>
        )}
        <p>
          Drag the corners around the rows, excluding headers. Move the vertical
          dividers to match the fields. Give each paper a unique ID.
        </p>
        <Info p={p} patch={patch} />
        <div className="pair">
          <label>
            Rows
            <input
              type="number"
              min={1}
              max={60}
              value={l.count || ""}
              onChange={(e) =>
                change({
                  ...l,
                  count: clamp(Math.floor(Number(e.target.value)), 0, 60),
                })
              }
            />
          </label>
          <label>
            OCR language
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              <option value="eng">English</option>
              <option value="spa">Spanish</option>
            </select>
          </label>
        </div>
        <div className="row spread">
          <strong>Columns</strong>
          <div className="row">
            <button
              className="square"
              aria-label="Remove last column"
              disabled={l.columns.length === 1}
              onClick={() => resize(-1)}
            >
              <Minus />
            </button>
            <button
              className="square"
              aria-label="Add column"
              disabled={l.columns.length >= 12}
              onClick={() => resize(1)}
            >
              <Plus />
            </button>
          </div>
        </div>
        {l.columns.map((c, i) => (
          <div key={i} className="fieldrow">
            <small>{i + 1}</small>
            <input
              value={c.label}
              maxLength={60}
              aria-label={"Column " + (i + 1)}
              onChange={(e) => update(i, { label: e.target.value })}
            />
            <button
              className={c.skip ? "muted" : ""}
              aria-label={"Toggle OCR for column " + (i + 1)}
              onClick={() => update(i, { skip: !c.skip })}
            >
              {c.skip ? <EyeSlash /> : <Eye />}
              {c.skip ? "Skip" : "Read"}
            </button>
          </div>
        ))}
        <p className="hint">
          Skip signatures and any fields you don’t need. Handwriting requires a
          visual check.
        </p>
        {!valid && (
          <p className="alert">
            Use 1–60 rows, distinct labels and at least one readable field.
          </p>
        )}
        <button
          className="primary full"
          disabled={!valid}
          onClick={() => read(false)}
        >
          <Scan />
          Read this page
        </button>
        {n > 1 && (
          <button className="full" disabled={!valid} onClick={() => read(true)}>
            Read {n} unstarted pages with this grid
          </button>
        )}
        <button className="full" disabled={!valid} onClick={manual}>
          <Rows />
          Enter lines manually
        </button>
        <button className="full" onClick={() => patch({ reference: true })}>
          Keep as back or insert
        </button>
        <div className="row spread">
          <button className="link" disabled={!valid} onClick={saveLayout}>
            Save layout
          </button>
          <button className="link" onClick={loadLayout}>
            Load layout
          </button>
          {n > 1 && (
            <button className="link" disabled={!valid} onClick={reuse}>
              Reuse grid
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
function LineCrop({ p, j }) {
  const ref = useRef(null);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    let live = true;
    const el = ref.current;
    el.width = 1;
    el.height = 1;
    imageOf(p.image).then((img) => {
      if (!live) return;
      const c = crop(img, p.layout, j);
      el.width = c.width;
      el.height = c.height;
      el.getContext("2d").drawImage(c, 0, 0);
    });
    return () => {
      live = false;
    };
  }, [p.image, p.layout, j]);
  return (
    <div
      className="strip"
      onClick={() => setZoom(!zoom)}
      title="Click to zoom or fit"
    >
      <canvas ref={ref} style={{ width: zoom ? "200%" : "100%" }} />
    </div>
  );
}
function SecondRead({ p, j, row, apply }) {
  const modal = useRef(null);
  const [values, setValues] = useState([]);
  const [compare, setCompare] = useState(false);
  const same = (a, b) => a.trim() === b.trim();
  const changed = p.layout.columns.filter(
    (c, k) =>
      !c.skip && values[k] !== undefined && !same(row.values[k], values[k]),
  );
  return (
    <>
      <button
        onClick={() => {
          setCompare(false);
          setValues(row.values.map(() => ""));
          modal.current.showModal();
        }}
      >
        Second reading
      </button>
      <dialog
        className="second"
        ref={modal}
        onClose={() => {
          setCompare(false);
          setValues([]);
        }}
      >
        {values.length > 0 && (
          <>
            <div className="row spread">
              <h2>Second reading · line {j + 1}</h2>
              <button
                className="square"
                aria-label="Close second reading"
                onClick={() => modal.current.close()}
              >
                <X />
              </button>
            </div>
            <p>
              {compare
                ? "Compare each difference against the scan. Apply only readings you confirmed."
                : "Read the image independently. Leave unclear fields empty. This draft is temporary."}
            </p>
            <LineCrop p={p} j={j} />
            <div className="pair fields">
              {p.layout.columns.map((c, k) =>
                c.skip ? null : (
                  <label key={k}>
                    {c.label}
                    <input
                      autoComplete="off"
                      value={values[k] ?? ""}
                      onChange={(e) =>
                        setValues(
                          values.map((v, i) => (i === k ? e.target.value : v)),
                        )
                      }
                    />
                    {compare &&
                      (same(row.values[k], values[k]) ? (
                        <span className="ocrtext">Same reading</span>
                      ) : (
                        <span className="alert">
                          Current entry · {row.values[k] || "(empty)"}
                        </span>
                      ))}
                  </label>
                ),
              )}
            </div>
            <div className="row spread">
              {compare ? (
                <>
                  <strong>{changed.length} differences</strong>
                  <button
                    disabled={!changed.length}
                    className="primary"
                    onClick={() => {
                      if (
                        confirm(
                          "Replace all differing entries, including any you left empty? The line will reopen for review.",
                        )
                      ) {
                        apply(values);
                        modal.current.close();
                      }
                    }}
                  >
                    Apply second reading
                  </button>
                </>
              ) : (
                <button className="primary" onClick={() => setCompare(true)}>
                  Compare readings
                </button>
              )}
              <button onClick={() => modal.current.close()}>
                Keep current entries
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}

export function Review({ p, patch, j, setJ, report, goNext, reset }) {
  const r = p.rows[j],
    l = p.layout,
    dialog = useRef(null);
  const edit = (part) =>
    patch({
      rows: p.rows.map((row, i) => (i === j ? { ...row, ...part } : row)),
    });
  function finish(status) {
    edit({ status });
    if (j + 1 < p.rows.length) setJ(j + 1);
    else goNext();
  }
  const finished = p.rows.filter((x) => !waiting(x)).length;
  const selected = report.lines[j].filter((w) => w !== "Pending");
  return (
    <div className="workspace reviewing">
      <section className="transcribe">
        <div className="row spread">
          <div>
            <small>02 &nbsp; / &nbsp; REVIEW</small>
            <h2>
              Line {j + 1} of {l.count}
            </h2>
          </div>
          <div className="row">
            {active(r) && (
              <SecondRead
                key={j}
                p={p}
                j={j}
                row={r}
                apply={(values) => edit({ values, status: "Pending" })}
              />
            )}
            <button onClick={() => dialog.current.showModal()}>
              <ArrowsOut />
              Full page
            </button>
            <button
              className="square"
              aria-label="Previous line"
              disabled={j === 0}
              onClick={() => setJ(j - 1)}
            >
              <CaretLeft />
            </button>
            <button
              className="square"
              aria-label="Next line"
              disabled={j === l.count - 1}
              onClick={() => setJ(j + 1)}
            >
              <CaretRight />
            </button>
          </div>
        </div>
        <LineCrop p={p} j={j} />
        <div className="row spread">
          <p className="hint">
            Click the scan to zoom. Copy only what’s on the paper.
          </p>
          <strong>{r.status}</strong>
        </div>
        {selected.length > 0 && (
          <p className="alert">
            <Warning />
            {selected.join(" · ")}
          </p>
        )}
        <div className="pair fields">
          {l.columns.map((c, i) =>
            c.skip ? null : (
              <label key={i}>
                {c.label}
                <input
                  disabled={!active(r)}
                  value={r.values[i]}
                  onChange={(e) => {
                    const values = r.values.slice();
                    values[i] = e.target.value;
                    edit({ values, status: "Pending" });
                  }}
                />
                <span className="ocrtext">
                  {r.scores[i] !== null
                    ? "OCR " + r.scores[i] + " · " + r.raw[i]
                    : p.engine === "Manual"
                      ? "Manual entry"
                      : "No text read"}
                </span>
              </label>
            ),
          )}
          {hasIdBox(l) && (
            <Select
              label="DOB or voter number present?"
              value={r.idMark}
              set={(idMark) => edit({ idMark, status: "Pending" })}
              options={marks}
            />
          )}
          <Select
            label="Signature mark"
            value={r.mark}
            set={(mark) => edit({ mark, status: "Pending" })}
            options={marks}
          />
        </div>
        <label>
          Review notes
          <input
            placeholder="Unclear digit, second reading, source…"
            value={r.note}
            onChange={(e) => edit({ note: e.target.value })}
          />
        </label>
        <div className="row decisions">
          <button onClick={() => finish("Blank")}>Blank</button>
          <button onClick={() => finish("Struck through")}>
            Struck through
          </button>
          <button onClick={() => finish("Check again")}>
            <Flag />
            Check again
          </button>
          <button
            className="primary"
            disabled={!active(r)}
            onClick={() => finish("Reviewed")}
          >
            Reviewed <ArrowRight />
          </button>
        </div>
        {!active(r) && (
          <button className="link" onClick={() => edit({ status: "Pending" })}>
            Reopen line
          </button>
        )}
        <p className="hint">
          Reviewed means the transcription was checked. It says nothing about
          eligibility.
        </p>
        <dialog ref={dialog}>
          <button className="close" onClick={() => dialog.current.close()}>
            <X />
            Close
          </button>
          <img src={p.image} alt="Full petition sheet" />
        </dialog>
      </section>
      <section className="controls">
        <div className="row spread">
          <strong>Sheet progress</strong>
          <small>
            {finished} / {l.count}
          </small>
        </div>
        <div className="lines">
          {p.rows.map((line, i) => (
            <button
              key={i}
              title={line.status}
              aria-label={"Line " + (i + 1)}
              className={
                "square " +
                (line.status === "Reviewed"
                  ? "done"
                  : waiting(line)
                    ? ""
                    : "muted") +
                (j === i ? " current" : "") +
                (line.status === "Check again" ? " flag" : "")
              }
              onClick={() => setJ(i)}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <p className="hint">
          {report.present} marked present · {p.engine}
        </p>
        <hr />
        <SheetInfo p={p} patch={patch} report={report} />
        <button className="link" onClick={reset}>
          Reset layout and readings
        </button>
      </section>
    </div>
  );
}
