# FJG Vault Center Companion (0.1.1)

Optional Obsidian community plugin. Requires **Vault Control Center 0.3.55 or newer**. Objective Manager is only required for Quick Capture.

- Desktop: open **Vault Center Quick Actions** in the left sidebar, click the companion’s ribbon icon, or use **FJG Vault Center Companion: Open quick actions** in the command palette.
- Mobile: use the same ribbon icon or command to open a compact Actions sheet.
- The heading shows the exact file being previewed in the last-focused Vault Control Center pane, or the selected folder when no file is open. It never falls back to another editor tab.
- **Browse folder** shows siblings; folders also navigate Vault Control Center’s Documents view. **Up**, **Back**, and **Forward** work within the companion’s open folder list. Clicking a file opens it inside the same Vault Control Center preview.
- **Reveal in Vault Center** selects the enclosing folder in Vault Control Center’s Documents view and leaves the preview mounted. On a narrow screen the preview may still cover the Documents view; use Browse folder to see the files without closing it.
- **Copy link** copies a vault-relative link to the exact file; folders copy their path. **More paths** has item, parent, and (on desktop) full path actions.
- **Quick Capture** opens Objective Manager’s existing capture form. Choose the destination in that form; the companion does not pre-link the selection, create a task, or share any data.

Install the companion ZIP from the Vault Control Center release: extract the `fjg-vault-center-companion` folder into the vault’s `.obsidian/plugins` directory, reload Obsidian, then enable **FJG Vault Center Companion** under Community plugins. Update Vault Control Center separately. On a synced device, both community plugins must be installed and enabled there.

### Shortcuts

- **Omnisearch** uses the enabled Omnisearch plugin's local index and opens selected results in the originating Vault Control Center preview.
- **Folder Navigator** uses FJG Note Navigator Toolbar **0.1.38 or newer**. Starts in the dashboard's selected folder and opens picked files in its preview.
- **Agenda Center** uses the existing Agenda Capture open command. It does not publish the agenda or capture an item.
- If an optional dependency is disabled, its button is shown disabled.

Build from the Vault Control Center checkout with `npm run build:companion`. The bridge is versioned in `src/companion-contract.ts`. The companion never calls the core file explorer, File Focus, or a network service.
