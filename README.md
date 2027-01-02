# Petition OCR

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="launch-still.webp">
  <img src="launch.webp" width="100%" alt="Petition OCR. Check each line before export.">
</picture>


Turn scanned petition sheets into a spreadsheet, one checked line at a time. The app runs in a browser on your computer. The download includes English and Spanish OCR, a PDF reader and a fictional practice sheet. No account, server or API key is needed.

**[Download the offline app](https://github.com/jaselton/petition-ocr/releases/latest/download/Petition-OCR.html)** · [Irving ten-row guide](docs/irving.md) · [Batch checks and assistant workflow](docs/tools.md)

Open the downloaded HTML file in a recent desktop Chrome or Edge browser. You can disconnect from the internet before opening a scan.

**Handwriting needs human review.** OCR works best on clear print. It can invent text on a blank row or miss an entire handwritten entry. Each row starts pending. A reviewed row records a transcription check. The software cannot verify identity, authenticate signatures, determine eligibility or certify a filing.

![Sample review screen showing a fictional original line, editable OCR fields and a possible repeat](docs/demo.png)

## Try it in two minutes

1. Choose **Try a sample sheet**, then **Read this page**. Compare the first line with the enlarged scan. Notice the possible repeat on line 4.
2. Set **Signature mark** to **Present** for the practice X. Select **Reviewed**. Go to line 3 and use **Check again** for the missing date. Open **Second reading** to compare an independent reading without showing the draft first.
3. Choose **Sheet register** to see open work. **Export** offers a totals file, a page-and-line checklist and two detailed private CSVs.
4. Click the **Petition OCR** logo to leave the sample. Start a separate project for real work.

## Process your own form

- **Open scans** accepts PDFs, JPG, PNG and WebP. Keep original scans separately. Work in small batches, up to 100 pages and 96 MB of encoded previews per project. Input files are limited to 200 MB each.
- **Irving · 10 rows** fits the landscape charter amendment sheet. It skips signatures, the preprinted city and birth date or voter number by default. A reviewer can record whether a mark or ID is present without transcribing it. [Follow the packet guide](docs/irving.md) for duplex scans.
- **General grid** is editable for other petitions. Use **Find grid** on a straight ruled sheet or drag the corners to fit the writing area. Set 1–60 equally spaced rows, adjust up to 12 column labels and dividers, and choose **Skip** for unused columns. Use one row and one field for a single block of text. Crop or straighten skewed images before import.
- **Save layout** exports just the grid, field labels and skip choices. **Reuse grid** applies it to unstarted signer pages. Confirm alignment before bulk OCR. Use **Enter lines manually** for difficult writing. Tap a line image to zoom.
- **Save project** downloads a dated working copy. There is no autosave. Check that the file exists before closing the tab. Use **Resume project** to reopen it. Only one person should edit the working copy at a time.

## Choose what leaves your computer

| File | Contents |
| --- | --- |
| Totals only | Workload counts, including repeat pages. No filenames, text or identifiers. |
| Page and line checklist | Page positions and check reasons. No names, sheet IDs or notes. |
| Private checklist | Flagged rows and rows on flagged sheets, including personal information. |
| Private register | All physical rows, status, selected fields, notes, source page and file fingerprint. Empty and struck lines retain their position with transcribed fields suppressed. |
| Project JSON | **Sensitive, unencrypted.** Full page previews, including skipped areas, original OCR, corrections and notes. |
| Layout JSON | Coordinates, labels and skip settings. Keep personal data out of labels. |

The app processes files locally and has no upload function. It uses a browser policy that blocks outbound connections. A managed browser, extensions or a synced download folder can still expose data. Keep scans, working copies and detailed exports in restricted storage outside this repo. Never put real petition data in an issue, screenshot, chat prompt or pull request.

## Review across batches

The register flags exact repeats of a source file and page, repeated sheet IDs, and matching normalized name and address pairs. It also points out empty fields, open readings, and discrepancies between declared and observed marks. No row is automatically removed. A re-photographed sheet can have a different file fingerprint.

The [optional tools](docs/tools.md) include a Python checker for multiple CSV, TSV and XLSX registers and a macOS Apple Vision helper for printed anchors. They adapt lessons from the McKinney intake workflow and tools from [Institutional Integrity Audit](https://github.com/jaselton/institutional-integrity-audit). The [upstream license](tools/integrity_audit/LICENSE) accompanies the reused code.

For Claude Code or Codex, open the clone and ask for the **petition-review** skill. For chat, start with the [guided prompt](CHAT_PROMPT.md) and a checklist with no signer data.

## Build and test

Use Node.js 24 and Python 3.10 or later. Installing dependencies requires internet access. The built app runs offline.

```sh
npm ci
npm run build
npm test
python3 -m unittest discover -s tests
npx playwright install chromium
npm run test:browser
```

Open `dist/Petition-OCR.html`. Browser tests use a disconnected context and synthetic data. To run them against installed Google Chrome, use `CHROME=1 npm run test:browser` on macOS or Linux. The app footer includes the license and third-party notices.

## License

Petition OCR is available under the [MIT License](LICENSE). The [Institutional Integrity Audit tools](tools/integrity_audit/LICENSE) retain their original MIT copyright notice.
