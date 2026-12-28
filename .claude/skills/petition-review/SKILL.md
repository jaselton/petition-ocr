---
name: petition-review
description: Set up Petition OCR for a paper form, reconcile local transcription batches, or prepare a second reading of flagged lines. Use for intake and review, not eligibility rulings.
---

# Petition sheet review

Use the repository's offline app for scans. Prefer synthetic examples and the page-and-line checklist for assistant work. A hosted assistant can transmit anything it reads. Keep actual scans, project JSON, voter lists, individual transcriptions and signature images outside the repository and out of model context unless the operator has expressly authorized that specific processing.

## Fit and record

- Check orientation, side, row count, column order and ID source. For the ten-row landscape Irving charter sheet, follow docs/irving.md. Use a new layout for a different edition. Never carry over a deadline, voter district, serial range or threshold from another drive.
- Check the printed serial against the original. If page numbers repeat within circulator packets, assign a unique tracking ID in the private register and preserve the written page number separately. Keep reverse pages as references.
- Store an early photo as pending execution when appropriate. Read dates, marks, affidavit count and ID by eye. Check for a dropped leading digit. A faint stamp or preprinted city is insufficient evidence of a filled line.
- Keep one line per physical row, including blanks and strikeouts. Transcribe the paper exactly, keeping possible corrections or external observations in a note. Never fill a missing field from another record. For unclear writing, get an independent reading before showing the first draft.

## Reconcile

Use the read-only checker from the repository root on full registers. Pass paths as arguments to the local command. For the Irving layout, use this command.

    python3 tools/check_batches.py --rows 10 "$BATCH_A" "$BATCH_B"

For mixed layouts, omit the row count. Check flags in the original files using the indicated file order, tab, and spreadsheet row. A block of repeated lines may be a rescan or a mislabeled paper. Compare both images before consolidating. A shared household or similar surname does not establish a duplicate. Record the reason and preserve the prior version.

Designate one person to update the working copy. Return a short checklist of page and line locations, the check needed, and unresolved items. End with counts for pages, reference pages, reviewed lines, marks seen, and work remaining when available. Label unknowns. Never report these as a certified signature count.
