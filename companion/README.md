## One-line folder toolbar (0.1.24)

The current browsed folder replaces the Quick Actions heading. Home, shortcuts, parent, folder controls and show/hide files share one compact row on desktop and mobile. The folder controls menu exposes the full path, follow/pin, and back/forward. Long folder titles truncate on narrow screens rather than forcing another row; all buttons retain accessible names.

## Finder folder browsing (0.1.21)

On desktop, **Browse This Folder** opens the sidebar’s browsed or pinned folder in Finder (the system file manager on other desktops). **Browse folder** under Current note actions opens the current note’s containing folder, even when the sidebar is pinned elsewhere. **Reveal in Finder** still selects the actual current file. Mobile retains in-app browsing.

## Safe file deletion (0.1.20)

**Delete file** in Current note actions and the VCC Quick Actions menu confirms the exact file before moving it to the recoverable vault `.trash` folder. Folder-only selections never offer deletion. Update VCC to 0.3.90 for its reader integration.

## Reading-first sidebar (0.1.19)

Desktop expanded action groups now use naturally sized rows and a single scrollable panel rather than competing for a clipped footer. Mobile retains two-row snapping.

Desktop Folder actions now offers **Folder System Path** for the browsed folder. Current note actions labels its system-path action **File System Path** or **Folder System Path** according to the selection; relative path actions remain unchanged.

The Vault Control Center header and reading-view Quick Actions button, ribbon, and existing Quick Actions command now toggle the native sidebar. If another sidebar tab is selected, the first press reveals Quick Actions; the next press collapses the dock without detaching the view or clearing its state.

Mobile shortcuts, folder actions, and current-note actions use matching compact icon cards with a two-row viewport and scroll snapping. Expanded sections retain their full page rather than competing for a clipped footer.


Mobile file rows now grow with wrapped filenames, even under fixed-height native button styles. Short single-line rows retain compact 44px touch targets.


Expanded action sections stay grouped without large blank gaps. Section visibility survives switching shortcuts and remounting the sidebar during the session; current-note actions remain in place even without a selection, with a clear empty state. Removed container-level hover bubbles without removing accessible control labels.

Quick Actions follows the current VCC preview or ordinary Obsidian note, including across folders. The folder list is visible by default and expands into remaining sidebar space with independent scrolling; the compact labeled shortcut grid remains available above it (shortcuts start collapsed at every sidebar size; Show shortcuts restores all labels). Shortcuts (including Quick Capture), the folder browser, folder actions, and current-note actions collapse independently. Home remains accessible even when shortcuts are collapsed. Only the file browser starts expanded; shortcuts, folder and current-note actions start collapsed and can be expanded independently. The folder browser retains its browse/filter state when collapsed, and follows the active note even while hidden. The global **New note · active** uses the active note/selected VCC folder (or vault root); **New note here** uses the browsed folder, including when pinned; both expose their exact target path. Follow active note and Pin folder distinguish automatic context from independent browsing. Filter, Up, Back and Forward browse without opening a note or changing the dashboard. The folder toolbar is one row with the folder name, Home, shortcuts, parent button, Folder controls menu and hide/show files button. Full path, follow/pin and Back/Forward are folded into Folder controls, leaving file space front and center. Folder and current-note actions remain available below the list. All global shortcuts remain mounted, with an optional compact collapse. VCC 0.3.83 opens the persistent sidebar and preserves reading width and dashboard/homepage history when picking files. The explicit Reveal in Vault Center action is still available for the legacy split browser.

# FJG Vault Center Companion (0.1.7)

Optional Obsidian community plugin. Requires **Vault Control Center 0.3.58 or newer** for the in-dashboard button (the standalone sidebar works with 0.3.55+). Objective Manager is only required for Quick Capture. **Vault Control Center Home** requires Vault Control Center 0.3.72 or newer.

- **Vault Control Center Home** stays at the top of the sidebar and is available in the Quick Actions menu and companion Omnisearch. It returns to the dashboard Home instead of restoring the last view.
- Desktop and mobile: choose **Vault Center Quick Actions** in Obsidian’s left sidebar view selector (alongside Files and File Focus Duo). The ribbon icon and **FJG Vault Center Companion: Toggle Quick Actions** command toggle this same persistent view. It remains registered when you open notes or switch tabs.
- Mac and mobile: choose **Quick Actions** in the dashboard header or the compact reading controls. The menu has Browse This Folder, Omnisearch, Agenda Center, Copy Relative Path, and Quick Capture. This optional sheet is separate from the persistent sidebar view.
- Anywhere: use **FJG Vault Center Companion: Open Vault Quick Actions menu**. The persistent shortcut toolbar works from any tab. Vault Control Center 0.3.74 or later is required for global shortcut routing. Search and Omnisearch use the dashboard; New note uses the last dashboard folder or vault root, never an unrelated editor. Recent and Bookmarks open the dashboard views. Folder Navigator opens at vault root and routes file picks to Vault Control Center. With Vault Control Center 0.3.76+, the left pane follows the selected file’s exact containing folder, expands its top-level file list, and highlights the selected file.
- The menu shows the exact file or folder selected in the invoking Vault Control Center tab; the Mac sidebar continues to follow the last-focused dashboard. Neither uses an unrelated editor tab. **Copy Relative Path** copies the selected vault-relative file or folder path, not a link.
- **Browse folder** opens the current note’s containing folder in Finder on Mac (the system file manager on other desktops); on mobile it shows siblings in Quick Actions. **Up**, **Back**, and **Forward** work within the companion’s open folder list. Clicking a file opens it inside the same Vault Control Center preview.
- **Reveal in Vault Center** selects the enclosing folder in Vault Control Center’s Documents view and leaves the preview mounted. On a narrow screen the preview may still cover the Documents view; use the persistent Quick Actions folder list to browse without closing it.
- **Reveal in Finder** (Mac) opens the selected local folder in Finder, or shows the selected file in its enclosing Finder folder. It sits beside Copy Relative Path in the sidebar and in the desktop Quick Actions sheet. On other desktop systems the label is Reveal in File Manager. The button is omitted on mobile, where Finder is not available.
- **Copy link** copies a vault-relative link to the exact file; folders copy their path. **More paths** has item, parent, and (on desktop) full path actions.
- **Quick Capture** opens Objective Manager’s existing capture form. Choose the destination in that form; the companion does not pre-link the selection, create a task, or share any data.

Install or update the companion using BRAT: add `jajuangarrett-ctrl/fjg-vault-center-companion` and choose Latest. The existing plugin ID is unchanged, so BRAT updates the existing install in place. Update Vault Control Center separately. On a synced device, both community plugins must be installed and enabled there. The ZIP on the Vault Control Center release remains a fallback. For maintainers: after testing and committing a new Companion version, run `scripts/publish-companion-brat.sh` with an authenticated GitHub CLI. This publishes the dedicated BRAT release without overwriting existing versions.

### Shortcuts

- **Omnisearch** uses the enabled Omnisearch plugin's local index and opens selected results in the originating Vault Control Center preview.
- **Browse This Folder** uses FJG Note Navigator Toolbar **0.1.38 or newer**. Starts in the dashboard's selected folder and opens picked files in its preview.
- **Agenda Center** uses the existing Agenda Capture open command. It does not publish the agenda or capture an item.
- If an optional dependency is disabled, its button is shown disabled.

Build from the Vault Control Center checkout with `npm run build:companion`. The bridge is versioned in `src/companion-contract.ts`. The companion never calls the core file explorer or File Focus, and Reveal in Finder uses only the selected local file or folder through the desktop operating system.
