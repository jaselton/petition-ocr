# Batch checks and assistant workflow

The downloaded app works on its own. The optional tools in the source repository are for teams reconciling more than one project. Keep all originals, working copies and exports outside this checkout.

## Compare registers without sending data anywhere

Use Python 3.10 or newer. The checker uses the standard library. From the project root, pass **full private registers** in the order you want them numbered.

```sh
python3 tools/check_batches.py --rows 10 "/private/folder/first.csv" "/private/folder/second.xlsx"
```

Substitute your actual local paths. On Windows use `py -3` in place of `python3`. Omit `--rows 10` for variable row counts. Add `--json` for structured output. With no expected row count, the checker can flag gaps through the highest recorded line but cannot detect missing rows at the end.

Use a separate run for each petition. Use one consistent ID for each physical front across batches. If numbering restarts with each packet, assign a unique compound ID in the register first. The checker compares IDs across files regardless of batch name.

| Signal | What to check |
| --- | --- |
| Identical file | The same bytes were supplied twice, even if filenames differ. |
| Same sheet and line | Compare the two transcriptions. Check whether this is a later scan of the same sheet. |
| Repeated full name and address | Confirm both original entries. Similar handwriting and shared addresses can mislead. |
| Missing lines | Compare with the original, including empty and crossed-out lines. |
| Hidden cells or formulas | Check the original export before relying on cached spreadsheet values. |
| Open line | Revisit pending or uncertain entries with another reader. |

The checker never merges, rewrites or deletes rows. The report numbers inputs by argument order, worksheets by worksheet order, and records by spreadsheet row including the header. It omits cell values, filenames and sheet names in successful reports. Keep diagnostic errors private because they can contain a file path. Review the counts at the bottom as work completed, including any repeated inputs.

### Input formats

- CSV and TSV need a header and UTF-8 text. XLSX reads each worksheet including hidden ones. Supply trusted, unencrypted files only. Formulas are not evaluated.
- Use the app's **Private register** or a table with `sheet_id` and `line`. The checker also accepts `paper` or `petition_paper` and `row`. Include blank rows with explicit line numbers for gap checks.
- For repeats, the checker recognizes common heading pairs including `printed_name` and `address_raw`, or `Printed name` and `Residence address`. It compares nonempty pairs after normalizing case, punctuation and spacing. A custom heading may disable that check. Different spellings, altered unit numbers and OCR errors can hide repeats.
- Import CSV columns as text. Spreadsheet date and number conversion can change IDs and erase leading zeros. The browser prefixes formula-like CSV cells with an apostrophe. Original OCR readings and edits remain separate in project JSON.

## Printed text on macOS

The optional Swift utility uses Apple Vision with language correction off, following the McKinney printed-header workflow. It reads **entire local images** and can output sensitive text, even from areas the browser skips. Store results privately. Use it to find a printed serial or check the form edition. Confirm each reading against the original.

```sh
swiftc -O tools/print_boxes.swift -o /tmp/print-boxes
/tmp/print-boxes "/private/folder/sheet.png" > "/private/folder/printed-boxes.jsonl"
```

Pass one or more PNG or JPEG files. Each JSON line has a one-based input number and text boxes with normalized coordinates from the top left. The command reports failed inputs by number and exits nonzero on a failure. Use a fresh output path each time.

## Claude Code and Codex

Open the source checkout and ask the assistant to use the petition-review skill. Start with the built-in sample or the **Page and line checklist**. Try the following request.

> Walk me through my first ten-row packet. I scanned both sides. Help me prepare a second reading for the open lines and reconcile the number of marks on each front. Use only the anonymous checklist.

A hosted assistant is separate from the offline app. Keep private files out of its context. Use the [chat prompt](../CHAT_PROMPT.md) for a guided walkthrough without repository access.

## Provenance

The form-independent procedure draws on a McKinney paper intake workflow. It preserves the original image reference, written fields, serial checks, pending execution, second reads and dated snapshots. No local voter database, private transcript, campaign tally or original signer sheet is bundled.

The [Institutional Integrity Audit source](https://github.com/jaselton/institutional-integrity-audit/tree/b7c8fc9cd899a22af4618ed11638f7a763de0f78/src/integrity_audit) supplies the worksheet reader and error class, plus the CSV and TSV parser, SHA-256 file helper and hygiene report functions. The duplicate-row and missing-sequence checks are adapted for page and line references. The [upstream MIT notice](../tools/integrity_audit/LICENSE) accompanies those tools.
