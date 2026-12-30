# Saved folder homepages

VCC 0.3.81 provides an optional, local HTML homepage for an individual folder. It keeps the live overview available and changes no global folder defaults. No hosting, AI, API calls, source-document edits or automatic homepage generation are involved.

## Use

1. Open a folder in VCC, or use **Focus on folder** in the live tree. Choose **Create homepage** under the folder actions. The setup window shows the exact source folder.
2. Choose a new `.html` filename, title, introduction and Start here text. Existing filenames cannot be replaced.
3. Add highlighted folders and featured documents from that folder's actual tree. Set labels and descriptions, move cards up or down, unpin them, or reassign an unavailable card without moving its position.
4. Choose whether a VCC folder click opens the live overview or saved homepage. This preference belongs only to this folder. Explicit Focus remains available.
5. Use **Open homepage**, **Refresh homepage**, and **Customize homepage** from the folder controls. The command palette also provides **Refresh saved folder homepage**. All files includes root files, nested folders, empty folders and the visible inventory regardless of pinning or hidden homepage sections.

## Viewing and sync

The saved HTML contains its manifest, preferences, generated inventory and presentation in one file. Sync that HTML through the existing vault sync service; there is no separate device-local preferences file or absolute filesystem dependency. Source folder paths remain vault-relative. The VCC view resolves links using the current vault name, including when a receiving device uses a different vault name.

Use **Open homepage** in VCC or **Open saved VCC homepage** from the HTML file's context menu. VCC uses a native homepage view with style-isolated, inert controls on desktop and mobile. Folder navigation never navigates an iframe or invokes a custom URL from the embedded surface. It does not change extension associations or the existing HTML viewer. The installed HTML Viewer 0.2.4 rejects Obsidian app URLs; it is not the interactive entry point for these pages. If a separate reader blocks the page's buttons, return to VCC and use its controls. Exported HTML can also be read in a normal browser, with CSS-only sections and local Obsidian links.

Compact layouts expose a collapsible Sections control. Wide layouts start with navigation expanded. The persistent VCC-style toolbar provides Back, Up, Home and a tappable folder path. Back restores the previous section, scroll and expanded folders. Section and navigation history survive refresh and are included in Obsidian workspace state. Reload page and Live overview remain visible if an action fails; an unavailable saved page offers Reload page and Open VCC. Update VCC through BRAT on other devices. Actual receiving-device sync and physical Duo operation must be checked on that device; simulated widths do not establish either.

## Preview a file

Choose a featured document or any file in a folder, **All files** or **Recently updated**. VCC opens its regular preview in the originating dashboard. The browser shows the file’s containing folder and selection. A homepage displayed directly inside the dashboard stays in place and marks the selected file. Markdown has the usual **Edit** and **Preview** controls. PDF uses the embedded viewer, Word uses Docxer when enabled, and HTML follows VCC’s usual desktop source or mobile viewer behavior. Use **Open in tab** for a separate Obsidian tab.

**Back** retraces links followed inside a note, then returns to the same homepage section with its scroll position and expanded folders. The homepage toolbar’s **Back** continues through folders. These controls work with existing saved pages without regenerating them.

## Refresh and safety

- Refresh is manual. It scans metadata for this folder only: path, kind, modified time and size. It does not read source note bodies or send content anywhere. Unchanged metadata and preferences produce no write. Cached discovery is invalidated by candidate HTML metadata or a rename.
- Curated wording, pin ordering, section visibility and the folder-specific default remain in the HTML manifest. Recorded local renames within scope can follow pins; missing or cross-device-renamed pins stay in their positions as unavailable until reassigned. Deletions never cascade to source files.
- Writes use Obsidian `Vault.process` with an exact-content comparison and current folder/inventory checks. Repeated operations on a folder are serialized. Existing ordinary HTML, stale customization snapshots, edited generated markup, moved/renamed pages, missing folders and duplicate/conflict copies stop updates. No force-overwrite, auto-delete or auto-recreation path exists.
- A homepage moved or renamed outside VCC must be restored to its original location before refreshing, or recreated explicitly with a different filename. Keep any conflicting copies until their settings are reconciled in Obsidian. Offline concurrent edits across devices cannot be globally locked; wait for sync before editing on a second device and retain conflict copies.
- Use Customize to edit the page. Direct changes to generated HTML are detected and preserved rather than silently overwritten. The format version and deterministic renderer are part of the ownership contract; a future renderer change needs an explicit migration.
- Hidden/system/credential paths are omitted. Limits are 6,000 inventory entries, 60 pins per kind, and 6 MB generated HTML. Unsupported folders fail without changing files.
- Saved pages contain no JavaScript. VCC reconstructs only its validated, deterministic presentation in a shadow root, converts generated links to inert buttons and uses typed native callbacks. It never imports arbitrary saved markup or executes scripts. The exported document CSP also denies scripts, network, forms and external resources. The host accepts only exact generated homepage actions and inventory-file app URIs. There is no page-supplied command or JavaScript bridge. External `obsidian://vcc-homepage` links validate the vault, page, ID and action; Refresh requires a local confirmation.


## Content-aware review (0.3.99)

- Create a normal homepage as before, or choose **Create and analyze**. For a saved homepage, use **Analyze contents** in the VCC toolbar. This is a separate action from **Refresh homepage**, which still only updates the file inventory.
- Choose **Review all eligible files** for the first complete review including nested folders, or manually select a subset. Later choose **Refresh new or changed files**. All review runs batch new raw sources automatically (up to 12 and 4 MB per request), then consolidate bounded summaries into a single source-linked overview. The previous homepage stays intact until the entire run succeeds; stop or retry if a request fails. Markdown, plain text, CSV/TSV, and bounded PDF, Word, PowerPoint and Excel files are supported. PDF is submitted inline with low image detail; Office text extraction or spreadsheet row limits may omit embedded visuals or rows. Files above 80 KB for plain text or 2 MB for binary attachments, sensitive paths, Office lock files, and unsupported types are excluded, and the request caps newly read files at 4 MB total.
- The review uses **GPT-6.3 Astra with high reasoning effort**, through the existing FJG Objective Manager OpenAI key provider. Manual analysis sends selected content, including entire selected attachment files, plus the evidence records from still-current, previously approved files. No live task records are sent automatically. OpenAI charges apply; no background API calls, separate file uploads, or silent model fallback. Request state is disabled, and network, refusal, incomplete output, unsupported access, or stale file conflicts keep the previous homepage.
- Astra synthesizes the reviewed sources into an overview, themes, developments, decisions, open questions, risks and suggested next steps. Each finding must cite actual reviewed-file IDs; source links open inside VCC and the review labels documented statements, interpretations and recommendations separately. No AI-generated user task, deadline or status is written into Objective Manager. Recommendations are not assignments. Treat AI findings as a review, not proven fact.
- Review coverage is explicit. SHA-256 checks skip unchanged bodies and reuse bounded individual evidence summaries, so subsequent reviews compare cached evidence rather than send all old raw documents again. Larger inventories are consolidated in groups of up to 120 sources per request, not limited to 120 per folder. Existing 6,000-entry and 6 MB homepage bounds still apply. Review coverage is shown against the eligible file count, including excluded files. The next manual review excludes changed/deleted sources unless reselected; normal file-inventory refresh shows stale evidence. Prior results are embedded in the saved HTML and follow vault sync; never select confidential material or share the saved HTML without checking its contents.
- **Objectives and actions** is a separate live section inside the saved homepage. It queries Objective Manager's canonical index for the actual folder and its descendants, including topic task folders; displays statuses, people, When and Due, and calls the manager's native objective workspace or action modal by validated exact IDs. It does not open the underlying Markdown, invent objectives from checkbox notes, or change task records. **Refresh objectives** reloads that live section without an AI request or saving the HTML. Objective Manager 0.30.80 or later is recommended; absent/unsupported bridges show a clear unavailable message.
- Older homepages remain byte-identical until explicitly reviewed. Update VCC on every device before opening newly analyzed homepages; older plugin releases may reject the added review data. Existing custom title, introduction, pins, section order and default-view settings are preserved.

## Shift-click a source or file (0.3.98)

Normal file clicks still open in the VCC reader. **Shift-click** a source citation, featured document, recent file or file-index item to open the exact file in a native vertical editor split to the right of the current homepage. The homepage stays visible. Subsequent Shift-clicks reuse the right-hand pane created for that homepage if it is still on the right, unpinned and showing the previous file. Unrelated or pinned panes are not replaced. The modifier does not change objective/action links, folder navigation, or saved HTML; no new AI request is made.

## Validation

`npm test` and `npm run build` cover existing VCC behavior plus manifest, escaping, metadata, collision, stale-write, rename/delete/conflict and link-boundary cases. Run `tests/saved-homepage-browser.cjs` with an available Playwright installation and browser; optional environment variables are `PLAYWRIGHT_MODULE`, `BROWSER_EXECUTABLE`, and `HOMEPAGE_EVIDENCE`. Fixtures are synthetic. The browser check covers 390, 740, 1280 and 1920 px, sections, folder Back, links, overflow, touch targets and zero network requests.

`tests/saved-homepage-surface.cjs` runs the actual native surface in Chromium and WebKit at 390, 740 and 1280 px with synthetic inventory. It covers featured folders/files, nested paths, Back/Up/Home, scroll restoration, remount, repeated touch/click events, Refresh/Customize/Live overview callbacks and visible recovery. The same script reproduces the old parent-handler failure in a script-disabled iframe: WebKit calls the handler zero times; Chromium calls it once.

The surface test also exercises the production homepage controller with a simulated preview host. It checks folder tap isolation, repeat requests, file routing and scroll restoration. Native preview rendering is tested in Obsidian.

Run `python3 tests/saved-homepage-obsidian.py` with python-docx and reportlab to supply synthetic Word and PDF samples to `tests/saved-homepage-obsidian.js`. This runner targets only the named test vault with the test build and Docxer enabled. It creates a new synthetic folder, exercises Create, Open, Customize, Refresh, Live overview and both saved homepage modes, checks the real preview and editor, and compares workspace tabs and Back behavior. Repeat with Obsidian mobile emulation enabled.

## Release isolation

The 0.3.81 BRAT assets are built on `release/homepage-0.3.81` from the homepage-only 0.3.80 tag, whose baseline is released 0.3.78. Previously held Talk to Vault folder-context and new-folder work remains excluded from this release and installation. Source integration on main is separate from the release assets; future releases must respect any remaining hold.
