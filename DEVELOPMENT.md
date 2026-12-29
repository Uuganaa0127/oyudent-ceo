# Oyudent CEO 2.3.0

Run the full test suite in this directory with `python3 -B -m unittest discover -v`. The tests use temporary SQLite databases, a simulated HTTP connection and a mocked local model. No office data is needed. Use `python3 -I server.py --demo --port 8733 --open` for interactive checks.

The server serves the static files from public. The main application uses JavaScript, CSS and HTML without a separate build step. The original budget screens in budget.html run as a same-origin frame. Their React sources are in source. If changing those screens, install the versions in source/package.json and run `npm run build` from source. The budget bridge, CEO scripts and styles are maintained directly under public. Keep the dependency notices in LICENSES.txt.

The Python app uses a per-request SQLite connection with transactional writes. The modules strategy, feedback, payroll, executive, mindmap, workflow and forms supply additive schemas. Authorization is enforced on the server. The token-based public survey operations are separate from authenticated account actions. The AI reader validates the aggregate export before contacting the local model. A changed report format requires an updated schema version and reader. Do not place databases, export files, credentials or TLS keys in public.

The guest-only network mode restricts remote clients to the guest landing page, survey assets and the four public form operations. The dedicated tests in `test_lan.py` exercise this boundary using in-memory HTTP requests. For the optional QR decoding test run `python3 -B qr_test.py` on a development system with Node, librsvg, Cairo, GObject and ZBar. The test renders local QR SVGs and decodes their pixels. These libraries are only needed for this test.

The `source` package version refers to the original budget editor. The top-level release version is independent. When updating the application, keep the committed JavaScript bundle and source in sync.

## Releases and migrations

Set the app version in `versions.py`, add release notes in `public/versions.js` and `CHANGELOG.md`, then test the packaged app and a copy of the previous database. The server supplies the version used in the page title and sidebar. The original budget editor remains an independently versioned subpackage. The HR, timesheets, spreadsheet upload and revision modules require no external Python packages.

The history uses connection-local SQLite triggers in the same transaction as a write. Whitelisted tables are defined in `versions.TABLES`. Never add credentials, personal maps, invitations, survey tokens, raw files or model prompts to that list. Each supported record in an older database gets one baseline. The data directory is private and separate from the source checkout.


## Offline exchange

Run `python3 -B -m unittest test_exchange test_manager test_staffwork` and `node test_transferfile.js` for targeted checks. The Node test uses Web Crypto and needs a recent Node version. No Node installation is needed for normal use.

The manager mode has a separate SQLite workspace type, HTTP cookie and action allowlist. Keep the application checks in `exchange.py` even if the UI hides controls. Both the preview and apply paths run server validation under a savepoint. Only selected rows are replayed in the final transaction, preserving the approval workflow. A manager cannot sign off on requests through a file. Only the three inbound packet actions use the larger transfer route. See [MANAGER.md](MANAGER.md) for transfer scope and restrictions.
