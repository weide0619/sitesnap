# SiteSnap

[![CI](https://github.com/weide0619/sitesnap/actions/workflows/ci.yml/badge.svg)](https://github.com/weide0619/sitesnap/actions/workflows/ci.yml)

An offline HVAC service report app. A technician can see which of 100 required photos is missing, go straight to the equipment, mark the repair and generate a signed PDF on the device.

[Desktop](docs/desktop.png) · [Phone layout](docs/mobile.png) · [Decisions and acceptance checks](docs/engineering-decisions.md)

![Inspecting unit AC-17 and comparing service visits](docs/demo.gif)

## Try the field workflow

Use Node 22, then run the production preview. A service worker is registered in the production build.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4175
```

1. Open [SiteSnap](http://127.0.0.1:4175) and wait for **Offline ready**. Disconnect, close the tab and reopen the same address.
2. Choose **Load demo job**. The seeded job has 25 units with one missing photo. Click **1 missing · AC-17 / After**.
3. Add a photo, select it and compare with the previous visit. Draw a circle and arrow, then **Save notes**.
4. Sign as the technician and client. Choose English, 中文 or Bahasa Melayu and the 5 MB limit. Export the PDF.
5. Select **Snapshot** to copy all jobs, original files and notes. Drop the archive into a second browser or use **Import**. Confirming a restore replaces the destination workspace.

For your own jobs, enter a site, a unique code, date, technician and number of units. Choose the same client on a later visit for photo history. SiteSnap stores files under the current browser origin. Export a snapshot before clearing browser data or switching devices. Use HTTPS when hosting outside localhost.

## Engineering

- Vite, React 19, strict TypeScript, Tailwind CSS v4 and a Workbox precache.
- Dexie over IndexedDB with unique compound indexes per work order and photo slot. Extra photos have their own table.
- Canvas pointer input and proportional coordinates. The original photo remains intact.
- jsPDF generates the document in the browser. Noto Sans SC and Inter are packaged locally. Free-form notes are preserved in their original language.
- JSZip carries a versioned manifest and binary files. A restore checks image lengths, SHA-256 and record references before swapping records in one transaction.

The HVAC illustrations and example signatures are synthetic test data. No client records or external photo service are required.

## Verify

```sh
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

Windows tests use installed Chrome. Linux CI uses Playwright Chromium. The browser test saves its PDF files, screenshots and transferable snapshot under `test-results/delivery/`. The size check reads the final downloaded file. PDF.js checks every page and the Chinese field note, including in the English and Malay reports.

## Typography

The bundled Noto Sans SC regular face is instantiated at weight 400 from [Google Fonts](https://github.com/google/fonts/tree/main/ofl/notosanssc). Its SIL Open Font License is in [public/OFL.txt](public/OFL.txt). The interface uses Inter from Fontsource under [its included license](public/Inter-license.txt).

Local verification passed 5 unit tests and 2 browser tests. Each language produced a 26-page PDF under 5 MB. To recover from missing evidence, jump to AC-17, add the missing after photo and reopen the job offline. [Measured output](docs/engineering-decisions.md) · [Architecture](docs/architecture.md)
