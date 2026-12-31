# SiteSnap engineering decisions

## The offline test starts on a new page

An open tab can keep working from memory. The acceptance test waits for the service worker, sets the whole browser context offline, closes the original tab and opens another at the same origin. Demo generation, photo selection, comparison, annotations, signatures, PDF generation and ZIP export all happen after disconnection. The font and lazy PDF module are precached. The production precache is about 11.4 MiB, mostly the local CJK font.

## Count missing evidence by identity

Each unit has exactly four required views. A replacement updates the unique (unitId, slotKey) entry and replaces its stored binaries inside a transaction. Extra views never change completion. AC-17 lacks the after view in the current demo job. A separate earlier visit shares the client and unit code. Lookup requires both identifiers and an earlier service date.

## Keep edits reversible

Pointer positions are measured relative to the visible canvas and clamped to the unit square. Rendering maps x and y independently to the target bitmap. The editor and PDF use the same drawing routine. JSON annotations remain separate from the original binary. Captures in the test are generated HVAC illustrations, with the overview image reused as an upload fixture.

## Measure the deliverable

The encoder first tries a long edge of 1,280 px and JPEG quality 0.90. A binary search reduces both until the image fits its allowance. Each completed PDF is compared against the decimal byte limit. Oversize output gets a reduced image allowance and is rebuilt, up to four attempts. An oversized file is never downloaded. A unit test forces an oversize first build and another exercises the strict failure path.

The field report has one summary page and one page per unit, plus pages for optional photos. PDF.js checks the cover title, two signature images, every equipment code and four images per unit in the signed demo. Additional checks verify that Chinese notes survive all three report languages. The selectable language controls template strings only.

## Migration

Export reads all stores from one consistent transaction. Binary data and file metadata are separate ZIP entries. Import checks references and digests before replacement, with duplicate keys rejected by IndexedDB inside the write transaction. A second isolated browser context opens the archive and verifies the AC-17 annotations.

## Local checks

The local run used Windows, Node 22.24.0 and desktop Chrome. Responsive screenshots cover 390 and 1,440 px. The field-device camera and physical touchscreen have not been exercised. GitHub Actions is configured for Linux.

The local 5 MB run passed five Vitest checks and two Playwright flows. The demo delivered the following complete reports.

| Template | Pages | Actual bytes |
|---|---:|---:|
| English | 26 | 2,628,331 |
| Chinese | 26 | 2,633,624 |
| Malay | 26 | 2,628,601 |
