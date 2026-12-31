## 0.4.7

- Keep the mobile homepage menu beside its right-edge button inside All Files without moving the dashboard or clipping the first actions.

## 0.4.6

- Start Home and saved homepages with a compact header. Show or hide header and tabs independently of Obsidian sidebars and file preview settings.

## 0.4.5

- Restore the native Obsidian header and sidebar toggles on mobile saved homepages. Keep the six VCC controls in the collapsible menu.

## 0.4.4

- Open saved homepage files from VCC lists and the sidebar in the full interactive homepage view. Collapse mobile drawers on entry. Ordinary HTML still uses the file preview.

## 0.4.3

- Move mobile saved homepage navigation into a collapsible right-edge menu and expose all six controls in the native pane menu. Keep desktop navigation unchanged.

## 0.4.2

- Make folder homepages an editorial dashboard with topic-specific offline illustrations, compact real inventory and reviewed-source metrics, and priority-ordered visual callouts with source links. Existing saved page data and legacy HTML remain valid; the new template applies in VCC immediately and on explicit save to portable HTML.
- Folder-homepage objectives and actions open the full native Objective Manager editors using the exact canonical ID and path (requires Objective Manager 0.30.81 or later for full objective editing). Live rows refresh from the manager when the editor closes; no Markdown or AI write fallback.

## 0.4.1

- Show last successful dashboard refresh and AI review run, including unchanged runs; persist a bounded detected file change history (added, modified, removed names). Existing pages remain readable and older timestamps are explicitly labeled.
- Retry an invalid Codex structured response once per failed request without rereading completed batches. Identify safe validation failures, keep last successful homepage on failure, and restore a scrollable file selector.

## 0.3.98 — Saved homepage file Shift-click

## 0.4.0

- Add Codex plan review as the Mac default (GPT-6 Astra High) using signed-in local CLI with no API key and restricted ephemeral review. Keep GPT-6.3 Astra High API as explicit alternative and mobile default. Local PDF and Office text extraction; source-linked consolidation and incremental refresh preserved.

## 0.3.99

- Review every eligible nested file in one manually approved workflow with automatic bounded batches and consolidated sources; refresh only new or changed files, with progress, cancellation, coverage and safe failure handling.

- Shift-click a file link (featured, recent, file index, or AI source) to open the exact file in a native Obsidian split immediately to the right of the homepage. Normal clicks still use VCC; a tracked, unpinned right pane is reused without replacing unrelated panes or writing the homepage.

## 0.3.97 — Content-aware saved folder homepages

- Add optional Astra High (GPT-6.3, high reasoning) source-linked folder analysis with explicit document selection, incremental review, coverage and stale indicators. Preserve older homepage bytes and custom layout.
- Add a separate live canonical Objective Manager objectives/actions section with native task detail links, status, people, When/Due and Refresh objectives. No Markdown fallback or AI task writes.
- Guard against malformed model responses, refused requests, unsupported sources, stale concurrent changes and scope/credential leakage. Synthetic API tests use no paid calls.

## 0.3.96 — Hide Office temporary lock files

- Hide Microsoft Office owner files (reserved `~$` prefix with an Office extension) from VCC, Quick Actions, search, path picker and new/refresh folder homepage inventories. Retain original documents and all temporary files on disk. Companion 0.1.22 applies the same rule independently.

## 0.3.93 — Connected object tabs in note reader

- Optional Capture & Relate reader toggle exposes linked captures and Objective Manager action views within the same preview. Preserve note reader/editor and existing navigation.

## 0.3.92 — Folders-only global search

- Add a compact Folders only toggle to the file/folder name and path field. Filter results immediately with the same query, remember the device-local choice, and keep Omnisearch and recent histories independent.

## 0.3.83 — Reading-first navigation

- Start in full-width preview when Quick Actions is available; Show files brings back the familiar split view. The main dashboard and saved folder homepages are unchanged.
- Quick Actions opens the persistent native sidebar. A new compatible bridge opens sidebar files without replacing dashboard or homepage history and exposes explicit folder actions.
- Companion 0.1.8 follows the exact current VCC or native note, with optional pinning, independent folder history, filtering and compact persistent shortcuts.
- Keep existing Talk to Vault and held New Folder work out of this release.

## 0.3.89 — New folder in the folder toolbar

- Add New folder immediately beside New note, before Talk to Folder, in live and focused folder overviews, plus ordinary folder browsing.
- Name the new subfolder in a local dialog that shows its destination. Reject unsafe or duplicate names and preserve the current folder context.

## 0.3.88 — Keep file links inside Vault Control Center

- Route File Review filenames and exact path links into the existing preview, validating live file identity.
- Render HTML and HTM pages in the sandboxed dashboard reader on desktop and mobile, including local document links and same-vault open links.
- Keep explicit Open in tab and external web links separate.

## 0.3.82 — Vault Duo dark palette

- Adds Vault Duo (Charcoal & Cyan) as an optional dark theme, sampled from the native Duo screenshot. Charcoal background, gray cards, cyan folder/link accents, deep teal selection fills, white text and subtle striped tables.
- Retains all existing palettes, light mode, shell coordination settings and saved homepage behavior; excludes held Talk to Vault and New Folder work.

## 0.3.81 — Preview saved homepage files inside VCC

- Open featured documents and file rows in VCC’s existing preview pane, with the selected file, folder context, Markdown editor and optional Open in tab action.
- Return through linked notes to the same homepage section, scroll position and expanded folders. Keep inline homepages in place.
- Prevent a touch on a folder from also activating a file beneath it after navigation.
- Keep the 0.3.80 homepage format and settings. This release excludes held Talk to Vault and New Folder work.

## 0.3.80 — Stable saved-homepage navigation on mobile

- Replace the iframe click dependency that WebKit blocks with style-isolated native controls and exact typed actions.
- Keep Back, Up, Home, folder breadcrumbs, Reload page and Live overview visible; restore folder scroll and expanded trees with Back.
- Preserve the saved view when opening documents, reopening, restoring workspace state and tapping repeatedly. Empty or unavailable pages show native recovery.
- Keep the existing saved HTML format, curated pins, source documents and per-folder settings unchanged.
- Build from homepage-only 0.3.79; held Talk to Vault and New Folder changes remain excluded.

## 0.3.79 — Optional saved folder homepages

- Add per-folder Create, Open, Refresh and Customize controls, including focused live folders.
- Preserve ordered folder/document pins, curated text, section choices and per-folder click defaults in one portable HTML file.
- Add a responsive, script-free homepage viewer with validated vault-file links and a narrow refresh protocol.
- Refuse collisions, stale writes, manual markup edits, moved pages and conflict copies.
- Build this release from 0.3.78, excluding previously held Talk to Vault changes.

## 0.3.78

- Adds Slate Blue, Eucalyptus, Dusty Plum, and Mineral Gray to Vault Control Center **Settings → Appearance → Dark theme palette** (also in the wider desktop header and native plugin settings). Original navy remains the default; light mode is unchanged and remembers the selected dark palette.
- Medium-dark surfaces, bright white text, accessible links and selection accents, coordinated optional Obsidian shell colors, and matching persistent Quick Actions. Changing the palette does not rebuild the open preview. Word pages retain their own white paper.
- Verified each palette and shell opt-out in real Obsidian desktop and mobile test vaults, with persisted settings and contrast tests.

## 0.3.77

- Preview Word (.docx) files directly in the dashboard using the installed Docxer plugin. Pages resize to the available pane width, and missing Docxer or unreadable documents show a safe inline fallback.

## 0.3.74

- Companion 0.1.4 adds a persistent File Focus Duo-style toolbar in Quick Actions. Search, New note, Home, Folders, Talk to Vault, Objectives, Recent, Bookmarks, Folder Navigator, Omnisearch and Agenda Center are available even from other tabs. Context-specific actions still respect the invoking dashboard.

## 0.3.73

- Adds separate Search All Folders (file/folder names and paths) and Omnisearch (indexed file content) fields to the dashboard. Both keep results and opening behavior inside Vault Control Center.

## 0.3.72

- Companion 0.1.3 adds a persistent Vault Control Center Home button in the Quick Actions sidebar, menu, and companion search. It reuses the current dashboard and exits file preview.
- Areas and Programs search results use a short folder trail and non-overlapping rows; the full path remains available on hover.

## 0.3.71

- Shift–Option–click a folder row in Browse Files or Folder Overview to copy its full system path without navigating. Shift-click by itself still focuses a folder in Folder Overview.

## 0.3.70

- Shift-click a subfolder in Folder Overview, or tap its focus icon, to see only that folder and its contents. Exit Focus restores your full overview and scroll position.

## 0.3.69

- Outline subfolder cards in Folder Overview with the existing gold accent. File rows and the top-level files section stay neutral.

## 0.3.68

- On wide mobile screens, scroll the folder list and note independently instead of using a sticky note beside a scrolling dashboard. Desktop and the narrow mobile preview keep their existing layout.

## 0.3.67

- Dismiss the keyboard by swiping down in the mobile Markdown editor or tapping Hide keyboard. The current note stays open in edit mode.

## 0.3.66

- Replace Refresh Summary with Talk to Folder. The existing Talk to Vault panel searches the selected folder and its subfolders, uses the existing OpenAI connection, and opens sources in Vault Control Center. Requires FJG File Focus Duo 0.1.43 or later.

## 0.3.65

- Show the live, collapsible Folder Overview for ordinary vault folders, including the vault root, without creating configuration notes. Keep the regular file browser available.
- Copy a complete nested file index as Markdown. Folder browsing and index generation are local and do not use AI. Existing program summary controls remain opt-in.

## 0.3.64

- Allow a Folder Home to opt into a live, collapsible view of its actual folders and files. Start Here links to the original Markdown guide; Back restores the expanded sections and scroll position.

## 0.3.63

- Back returns from a note link to its source preview and prior scroll position. The mobile button now shows its label.
- Keep the Basic Needs and CalWORKs Program Overview previews and file lists free of generated metadata.

## 0.3.62

- Add **New note** to the Areas, Programs, Tasks, and All Files folder toolbars and to Folder Homes. Create a Markdown file in the displayed folder and start editing inside Vault Control Center, without replacing an existing file.

## 0.3.61

- Keep the Windows-style split view with a narrower file panel, compact title bar, and more room for notes. On desktop, click the preview filename to reveal its full path and size.

## 0.3.58

## 0.3.60

- Folder Homes can refresh a source-linked AI summary from explicitly selected new or changed Markdown notes using Objective Manager’s existing OpenAI connection. Nothing is sent automatically.

## 0.3.59

- Added opt-in Folder Homes in Documents and Programs, with mobile-friendly cards, in-dashboard cross-links, and an editable Markdown source.
- Kept the normal browser one tap away, and left all unconfigured folders unchanged.

- Add a compact Quick Actions launcher in reading mode and on the dashboard for Mac and mobile when Companion 0.1.2 is enabled.
- Keep the desktop sidebar and add a shared five-action menu, including vault-relative Copy Path and Folder Navigator picks that return to the originating dashboard.

## 0.3.55

- Add a versioned integration for the separate **FJG Vault Center Companion**. Its left-panel file actions use the selected Vault Control Center pane and never open Obsidian’s file explorer.

## 0.3.54

- Keep the Markdown preview, open callouts and scroll position in place when saving checkboxes. The dashboard still updates, and changes made elsewhere can still refresh the preview.

## 0.3.53

- Save rapid preview checkbox changes in batches and wait for pending saves before rendering the same note again. If the note changed elsewhere, report the conflict instead of overwriting it.
- Open Comprehensive Email Triage directly from the Home signal strip.

## 0.3.52

- Keep the Dark Blue dashboard unchanged while restoring readable folder and file labels in the standard Obsidian file explorer. Dark callouts now use navy surfaces with softer accents in notes and Vault Control Center previews.

- Replace the Open tasks signal with a 📄 Documents shortcut to All Files.

## 0.3.51

- Preserve exact folder and file names when browsing, opening, or copying paths. Names with leading or trailing spaces no longer cause a false missing-file notice, and similar paths remain distinct.

## 0.3.50

- Add **Copy folder path** beside **Copy path** in the Areas, Programs, and Tasks folder toolbar. The new button copies the open folder’s full device path; the existing button still copies the vault-relative path. Narrow panes show both as compact buttons.

## 0.3.49

- Add optional **Glass Home cards** in Settings → Appearance. Soft static gradients, rounded borders, and subtle depth restyle the existing Home cards in dark and light modes without changing their spacing. File previews, other routes, and Obsidian chrome are unchanged.

## 0.3.48

- Use one slim file preview toolbar on mobile, including unfolded Duo layouts, with 44 px action targets. Tap the filename to reveal its path and size; tap again to return to reading. Desktop controls and document formatting are unchanged.

## 0.3.47

- Keep Talk to Vault usable if Obsidian cannot focus the dashboard tab during a mobile tap. The Duo provider can open against the visible workspace without switching tabs or falling through to a second provider.

## 0.3.46

- Handle Talk to Vault on the first mobile tap and use File Focus Duo's chat launcher directly when available. Keep Vault Control Center in view instead of switching to a previously visited note.
- Open the same chat from a file preview without going back to Home. Existing provider controls and sessions are reused; a compact workspace still uses the provider's compact layout.

## 0.3.45

- Open the chosen folder in place in narrow Programs, Areas, and Tasks panes rather than placing it below the folder picker. Back returns to the picker without changing the wide layout preference.
- Show direct files first in folders with both files and subfolders. Switch to **Subfolders** from the same header; a folder with only subfolders shows them immediately.

## 0.3.44

- Replace the stacked **All Files** breadcrumbs and repeated folder title with one compact row. Tap the arrow to go up one level, or tap the folder name to jump to any parent, including Vault root.

## 0.3.43

- Move the labeled **Hide header & tabs** / **Show header & tabs** control above the file area, out of the filename's way.
- Keep long preview titles at two lines in split view; the full filename remains in the path bar. Checkbox saving is unchanged.

## 0.3.42

- Check or uncheck standard Markdown tasks directly in the file preview. Saves only the selected checkbox in the original note. Use Edit for text and custom task statuses.
- Use **Hide dashboard controls** (top-panel icon) to reclaim reading space without closing the preview or changing your scroll position. The pane remembers your choice, and the dashboard remains visible when no file is open.

## 0.3.41

- Show the Today & Related overview on Home when Capture & Relate 0.0.7 or newer is enabled.

## 0.3.40

- Start with the left folder list closed in Areas, Programs, and opened Tasks folders. The Show/Hide choice stays in effect as you browse and is restored with the workspace. The Tasks folder picker and explicit Back to list remain available.

## 0.3.39

- Show only the top navigation tabs in phone portrait and reclaim the bottom dock space. Keep the existing landscape dock and Home capture controls.

## 0.3.38

- Add **Automations → Mail Cache Bridge → Sync Now** on iPhone and iPad. Obsidian Sync carries only an expiring refresh request and coarse status, no mail or export files.
- Enable **Mobile Mail Cache Sync** in Vault Control Center on one trusted Mac. Keep desktop Obsidian and the existing Mail Cache Bridge app running there. Desktop local controls still work as before.

## 0.3.37

- Replace the Automations tab with a dedicated Mail Cache Bridge Inbox sync dashboard. It shows local status, last sync, indexed count and **Sync Now** on the Mac running the opted-in companion app.
- On other devices, explain how to use the dashboard on the Mac without reading or forwarding mailbox information.
- Remove the scheduled processor, RAM, and remote Obsidian reload controls from this tab. Existing automations and saved preferences are untouched.

## 0.3.36

- Source the HTML tab from HTML Viewer 0.2.3+ rather than maintaining a separate vault-wide list. Viewer exclusions and updates carry through; if the plugin is disabled or too old, the tab explains what to do.
- Show compact mobile/Duo cards with lazy local PNG thumbnails, a clear placeholder when no saved preview matches, and paged search. Browsing the catalog does not open, execute or send HTML.
- Keep the existing click-to-open routing and explicit desktop preview generation for configured catalog home pages.

## 0.3.35

- Home → Talk to Vault returns to your exact previously active native Markdown tab on a wide mobile workspace when that tab is still open and a compatible provider is enabled. It does not choose a note from history, create another editor, or start a second session.
- Prefer File Focus Duo 0.1.20+ or Objective Manager 0.30.18+ for side-by-side launches. Compact, desktop, and older-provider launches still work as before.

## 0.3.34

- Add Home → Talk to Vault, a mobile-friendly shortcut to the existing FJG File Focus Duo or FJG Objective Manager voice experience. Leave all Home capture tiles in place.
- Keep voice credentials, microphone controls, and the session in the provider plugin; Vault Control Center only launches it.

## 0.3.33

- Replace the Home Program update tile with All Files. Browse the vault root and descend into regular folders, including empty folders. Filter the current folder and open files with the existing dashboard preview.
- Existing top-level tabs and Clipboard templates are unchanged.

## 0.3.32

- Exclude copied 08 Tasks trees, Artifacts archives, and Artifacts migration staging from the Tasks index. Inbox / Files remains first.
- Add the parent folder name to generic Tasks labels so active folders are easier to recognize. Vault contents and other tabs are unchanged.

## 0.3.31

- List top-level matching task containers, not the objectives or Subtasks folders inside them. Browse deeper folders from their container.
- Keep Inbox / Files as the only shortcut from 08 Tasks and the only row showing its vault path.

## 0.3.30

- Show Inbox / Files as the only index entry from 08 Tasks. Its contents remain browseable.
- Label Subtasks entries by objective name, without showing vault locations on other task rows. Tapping an objective opens its exact Subtasks folder, and search still accepts full paths.

## 0.3.29

- Add a Tasks tab after Programs for folders with “Tasks” in their names, with Inbox / Files listed first when it exists.
- Browse subfolders and preview files in the dashboard. Search by folder name or full path; the list follows changes in the vault.

## 0.3.28

- Add 00 Inbox and Wiki, including nested folders, to the Vault Control Center File Review tab. Select either folder or use the All review folders view.
- Keep the original three inboxes and manual Move controls. Large source groups display in batches of 50, with counts and search covering all matching files. Review does not run automations or remove files.

## 0.3.27

- Coalesce refresh requests while the dashboard is hidden and load fresh data when it becomes visible.
- Suspend hidden Automations memory polling and hidden File Review repainting; preserve explicit refresh commands.

## 0.3.26

- On mobile, Back to Areas/Programs opens a full-width roots list, even when already at the top. Selecting a root restores its detail view. Desktop split-view behavior is unchanged.

## 0.3.25

- Protect mobile dashboard buttons, including Back to Areas/Programs, folder rows, breadcrumbs and actions, from drawer swipe interception.
- Retain native click handlers and existing navigation tap deduplication; desktop buttons and non-button swipe surfaces are unchanged.

## 0.3.24

- Mobile only: add Back at every Areas and Programs folder depth, including Back to Areas/Programs at a root.
- Tapping the active Areas/Programs tab restores its folder list; switching tabs returns the actual scrolling dashboard host to the top.
- Keep mobile route buttons mounted during navigation and recognize completed touch taps while preserving scrolling, cancellation, and keyboard activation.
- Keep desktop navigation and the saved desktop folder-list preference unchanged.
- Validation: 216 unit tests and production build pass. Physical-phone verification is tracked separately from browser and Mac emulation checks.

## 0.3.23

- Mobile only: let the dashboard header and route tabs scroll away after selecting a folder, keeping sticky folder navigation unobscured.
- Reduce bottom dock height in short landscape windows while retaining 44px touch targets and every destination.
- Follow-up from the folded portrait/landscape screen recording; desktop styles are unchanged.

## 0.3.22

- Mobile only: selecting an Areas or Programs folder shows its contents without scrolling past the roots list. Compact panels temporarily collapse the list; Show list restores it without losing the selection.
- Use the dashboard panel width for mobile folder columns, overriding legacy viewport rules that stacked wide mobile layouts.
- Keep mobile folder controls and native sidebar toggle targets at least 44px. Preserve native toggle handlers.
- Share the selected mobile folder with File Focus Duo shortcuts without opening or changing sidebar visibility.
- Desktop navigation and saved folder-list preferences are unchanged.

## 0.3.21

- When moving an inbox Markdown note to an existing matching note outside the inboxes, archive the redundant inbox copy instead of blocking filing.
- Compare all content and metadata except the single scalar location property; differing or concurrently changed notes remain untouched.
- Preserve duplicate copies under the plugin artifact folder with original inbox paths and collision-safe suffixes.

## 0.3.20

- Give the live inbox filing queue its own File Review tab.
- Add Next to review previews, preserving filtered queue order after a move.
- Accept folder selections delivered after the picker close callback; verify destination identity before reporting a successful move.
- Refresh the queue and open preview after row moves, and use the view document when replacing the queue.
- Update the transitive busboy dependency to 3.2.3.

# Changelog

## 0.3.76

- Folder Navigator file picks and Search All Folders file selections now show the exact containing folder overview in the left dashboard pane, expand the top-level file section, and select the open file. Other preview entry points retain their existing behavior.

## 0.3.75

- Add a separate command to open Talk to Vault in Obsidian’s native right sidebar (requires File Focus Duo 0.1.44+). Existing main-workspace Talk to Vault and Talk to Folder remain unchanged.

## 0.3.19 — 2026-10-06

- Distribute the mobile HTML renderer through BRAT release assets; 0.3.18 was a local-only build and was not available from BRAT.
- Detect the native mobile app independently of its UI layout, so desktop-style mobile layouts still render HTML.
- Label mobile previews `HTML interactive · 0.3.19`, identifying the executing renderer even when synced plugin files arrive at different times.
- Desktop HTML opening and curation remain unchanged. Physical iPhone verification is still pending.


## 0.3.18 — 2026-10-06

- Mobile HTML tab discovers all synced `.html` and `.htm` files, including inboxes, archives, and templates; hidden, credential-like, and dependency paths remain excluded. Desktop retains its curated home-page list and registered viewer.
- Mobile previews embed local CSS (including nested quoted imports), scripts, images, media, and fonts into an in-memory HTML document. Original files and support assets are never rewritten.
- Preserve supported interactions in an opaque-origin sandbox, with per-page device-local storage, bounded read-only local JSON/CSV/TXT fetches, and relative HTML navigation.
- Report missing, oversized, online, and unsupported dependencies. Online services still require connectivity; server apps, raw JSX, multi-file module imports, IndexedDB, workers, and browser-only APIs are not made portable automatically.
- Avoid resetting the active mobile page on unrelated background refreshes.
- Focused validation: 196 automated tests, type-check/build, and a real-browser synthetic interaction fixture. Physical iOS/Android and native Obsidian command-driven verification remain outstanding.


## 0.3.17 — 2026-10-05 (local build)

- Add an individual **Move** control in the preview's upper-right action group beside Edit, Open in tab, and Hide files.
- Reuse the native searchable existing-folder picker and safe single-file rename; preserve all existing row and automation controls.
- Keep a 44 px minimum Move target and compact icon layout at narrow widths, with a descriptive accessible label.
- Guard repeated taps and selections; release the control on cancel/error and refresh the preview path and live queue after moving.
- Validation: 193 tests, TypeScript check, production bundle, and focused rendered desktop/mobile-width checks using disposable fixtures. No GitHub release or push.

## 0.3.16 — 2026-10-02

- Replace historical File review with a recursive live queue for Formatted Notes, Team Inbox and Owner Inbox, including files never recorded by a processor.
- Group and filter by current inbox; remove historical day, provenance, Locate and dismissal controls. Preserve exact file opening and safe native Move.
- Immediately update queue membership and counts on vault create, delete and rename, including folder moves and external filing; retain one current row for moves within or between inboxes.
- Add a dedicated **Refresh files** control that rescans the three live inbox roots without triggering automation jobs or status checks.
- Leave legacy journals, processing dashboards, automation controls and unrelated workflows unchanged.
- Validation: automated tests and production build, dependency audit, and focused desktop fixture checks.

## 0.3.15 — 2026-09-21

- Correct only the AINOTE/iFLYTEK automation card to weekdays at 11 a.m. Pacific on Always-On MacBook Air M2.
- Describe future-only converted-text intake, verified staging before the AINOTE Processed move, full-content date-first daily routing, and undated subject filing.
- Preserve all launch labels, manual-start checks, remote broker behavior, and unrelated automation entries. Status links distinguish migration checks from actual runs.
- Validation: targeted automation tests and production build; no live processor invoked.

## 0.3.14 — 2026-09-18

- Replace broad HTML-file discovery with an editable list of 30 audited, canonical home pages inside the existing safe gallery roots.
- Keep redirect shells, packaged copies, superseded dashboards, route helpers, mocks, references, and legacy HTML runtimes out of the gallery without moving or deleting any source files.
- Preserve exact canonical launch paths, searchable cards, reusable native-tab opening, and preview generation only for the retained pages.
- Validation: 208 tests, production build, canonical-path inventory reconciliation, and focused live Obsidian gallery checks.

## 0.3.13 — 2026-09-18

- Add reversible Dismiss from review for unresolved files and a separate Show dismissed view with Restore to review, search, workflow filters, processing history and day sections.
- Persist visibility independently of file location/fingerprint updates; hide every selected merged history while keeping future events and different output revisions discoverable.
- Exclude dismissed entries from active counts and fingerprint/recovery work. Preserve all source dashboards and actual files.
- Validation: 205 tests, production build and focused live disposable-record checks.

## 0.3.12 — 2026-09-18

- Recover unobserved moves using a saved SHA-256 baseline and a unique exact content match, with bounded incremental hashing and sensitive/archived exclusions. Ambiguity and missing baselines remain explicit.
- Add searchable native Locate file with cancellation, stale-file/history guards, combined-provenance correction, and persisted associations without moving or editing documents.
- Group files by latest authoritative processing day using accessible collapsible sections, filtered counts, and disclosure choices retained across ordinary refreshes.
- Keep current nine-dashboard membership and distinct output revisions, preserving history through event-key reuse.
- Validation: 198 automated tests and build; live disposable recovery/Locate and performance checks. Warm refreshes in the 7,410-file vault measured 26–32 ms with zero content reads.

## 0.3.11 — 2026-09-18

- Make the current document path in each File review row an underlined, focusable link that opens the exact file in Obsidian's reusable document tab, separately from the filename preview action.
- Support click and Enter activation, Unicode and meaningful folder spaces, and non-Markdown files through the native file API. Missing/relocated/replaced targets do not open a guessed file.
- Preserve dashboard-only membership, move corrections, Copy path, and existing Move protections.
- Validation: 183 tests and production build; live disposable Markdown/SVG path activation, keyboard focus/Enter, stale-link rejection and refreshed moved-path checks.


## 0.3.10 — 2026-09-18

- Make the nine current processing-dashboard output tables the sole File review membership source. Saved records no longer keep removed rows visible or contribute old filing-chain destinations.
- Preserve saved history and valid move corrections without deleting notes or prior records. A correction applies only to its matching currently listed output.
- Show the exact dashboard section, output column and recorded output path in each file's processing details, separately from its original input.
- Scope audit found every existing live event was already represented in the nine dashboards; the defect was future/cache-retained membership, now covered by regressions for removed/missing/malformed sources and cache-only chains.
- Focused validation: 179 tests, build and live source-to-row reconciliation; no real-note moves or processor execution.


## 0.3.9 — 2026-09-18

- Add Automations → File review for the nine synchronized processing dashboards, including Vocci and Mira independently of Run now availability.
- Show one row per resolved output file with vault-relative path, workflow/run provenance, filename search, workflow filtering, preview, and native searchable destination picker.
- Use Obsidian FileManager moves with cancellation, collision, concurrent-move, stale-selection, replacement, missing-folder, and missing-file protection; preserve native link-update behavior.
- Retain observed processing evidence and move locations in a compact synchronized vault JSON record; explicitly report missing/unrecognized history and never guess from recent edits or same-name files.
- Keep native modal keyboard input outside the dashboard slash shortcut. Preserve the v0.3.8 Copy path command and controls.
- Focused validation: 175 tests, production build, clean npm audit; live disposable-fixture cancel, collision, successful move/link update, stale selection, and missing-file checks. No real processor was started and no existing user note was moved.


## 0.3.8 — 2026-09-18

- Added a visible **Copy path** action to the Areas and Programs folder browser. It always copies the currently browsed folder as a vault-relative path suitable for Obsidian Clipper, never an absolute system path.
- Kept the copied value synchronized with child-folder drill-down, **Up**, and breadcrumb navigation, and added an availability-gated command for assigning a keyboard shortcut.
- Added regression coverage for Programs and Areas navigation, exact clipboard values, and rejection of absolute or non-folder paths.
- Updated affected test and transitive dependencies to clear the current package-audit advisories.

## 0.3.7 — 2026-09-05

- Focused the Automations tab on the ten workflows with implemented manual controls; continuous, disabled, and scheduler-only entries remain documented in the automation inventory rather than cluttering the action list.

## 0.3.6 — 2026-09-05

- Expanded the reviewed remote processor mappings to all ten once-daily vault workflows and corrected their displayed schedule.
- Added the full configured-automation inventory to the Automations tab, including meaningful visible states for persistent, disabled, and Codex-scheduler-only entries.

## 0.3.5 — 2026-09-05

- Fixed the always-on runner's Obsidian CLI capability probe on macOS. It now uses Node's direct executable-access API rather than the nonexistent `/usr/bin/test` executable, allowing an installed bundled CLI to enable the remote reload control.

## 0.3.4 — 2026-09-05

- Added a backward-compatible runner-capability marker so the remote reload control can distinguish an unrefreshed always-on runner from an installed runner whose bundled Obsidian CLI is unavailable.

## 0.3.3 — 2026-09-05

- Added a distinct, capability-gated **Reload Obsidian** control for the always-on Mac. It uses the bundled Obsidian CLI's fixed in-app reload command; it does not launch a vault processor or promise that Obsidian Sync has completed.
- Kept the six routine processor IDs as the complete remote **Run now** allowlist. The reload control is visibly labeled as an always-on-Mac application action and remains disabled until the authenticated executor reports support.
- Preserved the broker's fail-closed request schema, replay protection, claim locks, current-user runner boundary, and compatibility with earlier runner heartbeats while an executor update is pending.

## 0.3.0 — 2026-08-10

- Added an isolated authenticated Netlify queue for fixed-ID automation requests; request bodies reject commands, paths, arguments, environment variables, scripts, prompts, and unknown fields.
- Added short expirations, UUID replay protection, conditional atomic claims, per-job in-flight locks, bounded rate limits, sanitized request states, and a daily queue-retention function.
- Added a current-user macOS runner that reads its executor credential from Keychain, verifies the harmless executor sentinel and exact target label for every claim, refuses already-running jobs, and uses a fixed no-shell `launchctl kickstart` vector without `-k`.
- Prevented manual starts within two minutes of each fixed scheduled run and retained a local processed-request journal so network retries cannot duplicate a launch.
- Added remote executor health, ready-job availability, queued/rejected feedback, and sanitized always-on-Mac RAM status to the Automations route, while retaining the existing local-executor path unchanged.
- Restored the desktop Node bridge through runtime-only CommonJS loading, so live launchd checks, macOS memory pressure, and Quick Look remain available without breaking mobile plugin loading.
- Added Obsidian Secret Storage integration for the broker client credential. Only the selected secret identifier and non-secret HTTPS broker URL are stored in plugin settings.
- Kept status-only, service, high-impact, disabled, missing, unverified, and external entries non-runnable, and kept Services and Repository Sync absent from the dashboard.
- Added broker, runner, authentication-failure, unavailable-broker, executor-sentinel, target-load, replay, expiry, and no-shell regression coverage.

## 0.2.0 — 2026-08-10

- Added an in-dashboard **Edit** mode for Markdown notes backed by Obsidian's native `MarkdownView` and CodeMirror editor instead of a custom textarea.
- Kept the existing rendered preview, **Back**, **Hide files**, and reusable **Open in tab** flows; **Preview** closes the native view through Obsidian's save lifecycle before re-rendering the note.
- Prevented automatic vault refreshes and editor Escape handling from resetting native cursor, scroll, or transient editing state, and added lifecycle regression coverage.
- Replaced the Home taskboard feed with a local FJG Task Manager integration that reports open and total folder-based task workspaces, lists the eight **Do First** tasks due soonest, opens their `task.md` notes in the dashboard, and delegates the panel action to FJG Task Manager.
- Added a searchable HTML gallery for safe finished artifacts under configurable vault roots, using cached, concurrency-bounded title and description metadata. Selected artifacts use the registered desktop HTML viewer when available and fall back to a safe in-dashboard source preview elsewhere.
- Added explicit desktop-macOS **Update previews** generation through Quick Look. The action regenerates the current gallery so linked CSS, JavaScript, data, and asset changes are reflected; PNGs use stable vault-relative names, bounded concurrency, race-safe writes, and per-file failure isolation.
- Added an Automations route with a fixed inventory of local, synchronized, disabled, missing, and cloud jobs; status notes remain visible on any device while local launchd state is checked only by desktop Obsidian on macOS.
- Limited **Run now** to allowlisted routine jobs whose exact launchd labels are loaded on the confirmed executor Mac. Starts use a no-shell `launchctl kickstart` call without `-k`; continuous, high-impact, disabled, external, unverified, and already-starting jobs remain blocked.
- Added local RAM pressure and usage status for the confirmed automation executor Mac only, with an operating-system fallback when `memory_pressure` is unavailable; other devices show an unavailable state instead of their own RAM.
- Kept the Automations view focused on scheduled vault processors and external/cloud jobs by omitting the services and repository-sync section from the dashboard.

## 0.1.11 — 2026-07-19

- Changed **Open in tab** to preserve the dashboard while reusing one dedicated Obsidian editor tab, preventing a new tab from accumulating for every file.
- Created a fresh reusable editor tab when the prior one has been closed or pinned, so protected tabs are never overwritten.
- Added regression coverage for initial creation, repeated reuse, closed-tab recovery, and pinned-tab protection.

## 0.1.10 — 2026-07-16

- Rebalanced the normal desktop workspace to a measured 49/51 file-results-to-preview split, matching the annotated divider position without returning to the earlier oversized preview UX.
- Removed the preview Markdown's internal 78-character width cap so rendered notes use the full pane instead of leaving broad blank side margins.
- Allowed long search-result file names as well as paths to wrap safely beside their timestamps, and kept the Areas/Programs rail and detail browser side-by-side at medium desktop widths.
- Preserved the retracted-rail split, **Hide files** / **Show files**, **Back**, **Open in tab**, and the full-width mobile overlay; verified light/dark modes and the 760/759-pixel transition without horizontal overflow.

## 0.1.9 — 2026-07-15

- Changed nonblank search on Areas and Programs from folder-by-folder filtering to one route-wide list of every safe matching file, without requiring drill-down.
- Matched both file names and full folder paths, and deduplicated files repeated through the synthetic **All Areas** root while retaining same-named files at different paths.
- Preserved the selected root and nested folder while searching so **Clear search** returns to the exact pre-search folder view.
- Added explicit matching-file counts and no-results guidance; search-result clicks preview in the dashboard, and Back returns to the same query and result row.
- Kept long result paths wrapped and readable across desktop splits and mobile preview transitions, with deterministic coverage for multi-root results, clearing, privacy filtering, preview, and Back.

## 0.1.8 — 2026-07-15

- Added a collapsible Areas and Programs root-folder rail that preserves the selected root and folder while giving the detail and preview regions more room.
- Rebalanced the desktop split so the read-only note preview receives roughly 44% of the dashboard by default and roughly 55% when the folder rail is retracted; **Hide files** still expands the preview to nearly full width.
- Reduced **Back**, **Open in tab**, and **Hide files** / **Show files** to a compact single-row desktop toolbar, with icon-only controls in constrained panes and 44px touch targets on mobile.
- Persisted the folder-rail disclosure state in Obsidian workspace state and retained accessible labels, expanded-state semantics, focus, and responsive behavior.
- Added a dedicated Areas three-panel visual fixture and verified the default, retracted-rail, hidden-files, split-boundary, and mobile states without horizontal overflow or clipped note text.

## 0.1.7 — 2026-07-15

- Restored the v0.1.4 read-only preview workflow and original compact desktop split after the enlarged editable pane disrupted the dashboard UX.
- Removed in-dashboard note editing, draft recovery, conflict handling, and the enlarged default preview layout; native editing remains available through **Open in tab**.
- Retained **Hide files** / **Show files** so the left file browser can still collapse and give the read-only preview nearly the full dashboard width when needed.
- Constrained rendered Markdown to the pane's true inner width and made long preview titles and paths wrap, preventing text from being clipped at the right edge at larger display scales.

## 0.1.6 — 2026-07-15

- Kept **Back** and **Open in tab** visible while a note is in dashboard edit mode, so quick edits and full-tab editing remain part of one clear workflow.
- Protected unsaved dashboard edits by requiring them to be saved or discarded before the same note opens in a native Obsidian tab.

## 0.1.5 — 2026-07-15

- Made Markdown, TXT, CSV, HTML-source, and JSON previews editable inside the dashboard with explicit **Edit**, **Save**, and **Discard changes** actions plus Command/Ctrl+S.
- Added exact-source conflict protection so a vault file changed elsewhere is never overwritten by an older dashboard draft.
- Added one bounded temporary recovery draft for safe unsaved text edits, including close/reopen recovery, file-rename-safe cleanup, privacy/type/size revalidation, and automatic removal of unusable recovery records.
- Rebalanced the desktop preview to use roughly 63–73% of the available width and most of the available height; added **Hide files** / **Show files** so the note can expand to nearly the full dashboard.
- Kept compact mobile behavior below 760px, removed pane-height overflow, and prevented the preview header and path bar from shrinking into the note body.

## 0.1.4 — 2026-07-14

- Added a shared in-dashboard preview pane across Home, Areas, Programs, AI Team, Recent, Bookmarks, and People, so normal file clicks no longer replace or leave the dashboard.
- Added safe embedded previews for Markdown, text, CSV, HTML source, JSON, images, audio, video, PDF, and a bounded Canvas summary; Office and unsupported formats stay in the pane with an explicit native **Open in tab** action.
- Preserved route, folder, filter, query, scroll, and focus state while previewing; added Escape/Back behavior, selected-row state, internal Markdown-link routing, stale-render protection, and responsive mobile overlay behavior.
- Added dashboard preview history ahead of native/plugin open history so Recent accurately reflects files viewed inside Vault Control Center, while retaining only a capped list of safe paths in Obsidian workspace state.
- Expanded the live index to supported image, media, and JSON formats so those files are visible and previewable in Areas, Programs, queues, bookmarks, and Recent.
- Rebuilt dark and light themes around the supplied throwback Warriors palette: deep navy, royal blue, golden yellow, orange, and warm cream, including the optional coordinated Obsidian shell.

## 0.1.3 — 2026-07-14

- Corrected AI Team queue counts and lists so Owner Inbox and Team Inbox show every direct safe, supported file, without the former twelve-file display cap.
- Kept nested subfolders outside the active inbox queues so filed, grouped, or otherwise nested material does not inflate actionable queue counts.
- Changed Recent to follow Obsidian's actual file-open history across the vault, prioritizing the enabled Recent Files plugin's file-open sequence when available and appending Obsidian's native history.
- Retained modified-time activity from configured recent roots only as a fallback when no viewed-file history is available.

## 0.1.2 — 2026-07-14

- Added an Areas route between Home and Programs with a configurable vault-relative source.
- Indexed safe folders explicitly so empty Areas folders remain visible and navigable.
- Indexed every safe, supported file under Areas, including files stored directly at the root and files nested at any depth.
- Added top-level Area selection plus recursive folder drill-down, breadcrumbs, Up navigation, search, and native file opening.

## 0.1.1 — 2026-07-14

- Fixed Program subfolder controls so they drill down inside the dashboard instead of opening an arbitrary descendant file.
- Added recursive folder navigation with breadcrumbs, an Up action, direct-file lists, descendant counts, and current-folder Open Latest behavior.
- Removed the 12-file Program preview cap so every safe file remains available at any nesting depth.
- Added deep-tree, stale-path, boundary, privacy, and large-program regression coverage.

## 0.1.0 — 2026-07-13

- Replaced the HTML-launcher workflow with a native Obsidian `ItemView`.
- Added Home, Programs, AI Team, Recent, Bookmarks, People, Clipboard, and Settings views.
- Added live vault indexing, source-health states, search, filters, native file opening, and capture-command dispatch.
- Added coordinated navy/orange dark and light themes, optional shell theming, container-responsive layouts, and a mobile action dock.
- Added editable clipboard templates and an optional read-only taskboard summary.
- Added opt-in Secret Storage integration, HTTPS validation, remote-result caching, sensitive-path filtering, and bookmark URL sanitization.
- Added strict settings validation, automated data/security tests, and production build checks.
