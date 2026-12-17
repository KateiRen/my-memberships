# Architecture

## Product priority: mobile first

The primary experience is using a phone at the store, either in a mobile browser or as an installed PWA. Every feature specification and implementation milestone must define and validate its mobile flow first. Desktop remains usable and accessible, but is a secondary experience, not the optimization target.

- Design narrow-screen, touch-first layouts with primary actions reachable one-handed, touch targets at least 44 by 44 CSS pixels, and no hover-only interactions. Preserve keyboard and screen-reader access.
- Prioritize opening the wallet, finding a card, and displaying a large, unobstructed, scannable barcode with minimal interaction. Do not make card access wait for location lookup, cloud sync, or decorative artwork.
- Account for phone safe areas, browser chrome, the on-screen keyboard, text enlargement, and orientation changes. Core flows must not require horizontal page scrolling.
- Keep startup and interactions responsive on mid-range phones and constrained networks. After the first successful load, the core wallet must remain usable offline.
- Validate on representative iOS Safari and Android Chrome devices, in browser and installed modes where supported. Test mobile file pickers and share sheets, permission prompts, and camera flows on devices rather than relying solely on desktop viewport emulation.
- Provide responsive desktop layouts and keyboard operation without introducing desktop-only dependencies into core flows. Apply these priorities to future import, nearby-card, and sync specifications as well.

## Agreed MVP scope

- Manual card creation, editing, and deletion; a wallet with name/category search and locale-aware ordering; and a card detail view with barcode display. Large cards hide categories; small cards and list rows group cards under category headings (including a localized heading for uncategorized cards), sorting categories and their cards by locale. All three views apply to nearby and complete card sections without category filter buttons.
- IndexedDB persistence, an offline app shell, PWA installation where supported, and the app's own JSON backup/restore. Opt-in nearby ordering and local camera scanning are implemented enhancements. Other-wallet imports, nearby-business discovery, and cloud sync remain later features.
- English and German interfaces from the first release. Keep UI strings translatable and use locale-aware sorting and date display; do not translate user-entered card data.
- An optional user-entered category with suggestions from categories already in the wallet. Dedicated category management, favorites, and custom ordering are deferred.
- Store the three-way display preference locally in IndexedDB, separately from wallet backups. Default to large cards and honor the previous compact-preview preference when no new display preference exists.
- Optional saved locations captured from the device when viewing a saved card with location enabled. No manual coordinate entry. Labels remain editable and saved locations can be removed. Map selection and address search are deferred; creating a card must not require a location or location permission.
- Manual barcode entry with an explicit format selector. Support Code 128, Code 39, ITF (Interleaved 2 of 5), EAN-13, EAN-8, QR, and Aztec. Default the barcode value to the membership number while allowing a separate value. Show a responsive code preview when creating or editing a card, updating it when the format or effective value changes. Invalid values replace the preview with a localized validation hint; selecting no barcode hides it. Validate the selected format rather than guessing it or silently substituting another format. Cards without a barcode remain valid.

## Decision: local-first PWA

Serve a static web app over HTTPS on a stable origin. No app server, wallet database, or My Memberships login is required. The host serves the app assets; reading, editing, and displaying cards happen on the device. A web app manifest and icons support installation where the browser offers it. A service worker caches the app shell for offline use after the first successful load; it does not cache wallet data, cloud API responses, or tokens.

## Decision: GitHub Pages and automated deployment

Host production on this repository's GitHub Pages site at `https://kateiren.github.io/my-memberships/`. Use GitHub Actions runners for build and deployment automation; they are not an application backend.

- Automatically build, run required checks, and deploy on every push to `main`, without path filters that skip commits. Only publish a successfully validated build; failed checks must leave the existing deployment intact.
- Pull requests and other branches must not deploy to production.
- Configure Pages to deploy through GitHub Actions, using a Pages artifact and the official Pages deployment actions. Restrict deployment permissions to the deployment job and use the `github-pages` environment.
- Serialize production deployments so an older build cannot replace a newer deployed commit.
- Configure asset URLs, navigation, manifest start URL and scope, and service-worker registration and scope for the `/my-memberships/` base path, not the domain root. Use navigation compatible with static Pages hosting; do not assume server-side SPA rewrites.
- Verify the deployed site, installation, and offline behavior at the actual Pages URL. Publishing a new version must not clear the local wallet; already-installed clients follow the service-worker update flow rather than receiving an immediate forced reload.

The workflow is implemented in [pages.yml](.github/workflows/pages.yml). It runs unit and production-browser tests before uploading an artifact, and skips publishing a commit superseded on `main`. Repository Pages settings must use GitHub Actions before the first deployment. A successful local build does not verify a production deployment.

## Wallet storage

- Use **IndexedDB** for structured, transactional storage. Cookies are small and sent with requests; `localStorage` is synchronous and not a good fit for a wallet. A browser file picker requires user interaction and is useful for backup, not as the primary store.
- Each card stores a stable ID and the following details:
  - Issuer or display name.
  - Membership number as a string, preserving leading zeros.
  - Description and category.
  - Date added, recorded at creation and preserved through edits, backup, and restore.
  - Two brand colors.
  - A list of saved locations, each with coordinates and an optional label or address. Allow multiple locations per card; these are inputs to opt-in nearby-card suggestions.
  - Optional barcode format and value.
- Render supported barcodes locally. Use a versioned database schema with migrations and keep storage logic separate from the UI. Include all card details and saved locations in the versioned backup format.
- Storage belongs to the browser profile and origin. Different devices, browsers, or origins do not automatically share a wallet. Request persistent storage when supported, but explain that clearing site data, browser eviction, or losing a device can still erase cards. Installing the PWA is not a backup.

## MVP: file backup and restore

Export a JSON snapshot with a format version and a cards array (suggested filename: `wallet.memberships.json`). Download it or use the system share/save UI when available. Users can move the file to Google Drive, OneDrive, or iCloud Drive using their device's files app or the provider's website, then select it with the app's standard file picker to restore it. No provider SDK, credentials, or account setup is required by the app. A cloud folder can sync the backup **file**, not the browser's live wallet.

On restore, validate the version, size, and card fields before writing anything. Show a preview and ask before replacing an existing wallet; apply the replacement atomically so a failed import leaves the existing wallet intact. Treat imported values as data, not HTML. Tell users that exports are readable JSON containing their membership numbers and barcodes; do not log or send those values to analytics. Keep third-party scripts out of the core app and use a restrictive Content Security Policy.

## Camera capture and later other-wallet imports

Adding a new card opens a rear-facing, video-only camera preview while retaining manual entry. Request 1920×1080 capture where supported. Start at 2× digital zoom with a touch-accessible 1×–3× slider and a centered, high-contrast target rectangle. Localized guidance asks users to fit the complete code inside the frame and hold the card steady at a comfortable focusing distance. Match decoding to the preview's centered cover crop and current zoom, including after viewport or orientation changes; crop before scaling so small codes do not lose detail through full-frame downsampling. Digital zoom does not add optical detail. A lazily loaded local ZXing decoder recognizes QR, Aztec, Code 128, Code 39, ITF (Interleaved 2 of 5), EAN-13, and EAN-8. Decode at most every 250 ms with cropped frames scaled to a maximum dimension of 1,280 pixels, without upscaling. Validate that the payload can be rendered with the detected symbology before filling the editor; never infer the format from the decoded text. Stop capture on detection, manual entry, editing, route changes, or app hiding, and release streams that arrive after cancellation. Camera permission/startup errors and paused capture have localized status messages and manual fallback. Hide the preview, guide, and zoom control together when capture stops.

The scanned payload and format remain separate from the membership number. Do not strip payload whitespace in model validation or restore. Whitespace removal belongs only to the editor's explicitly selected "use membership number" option. A textarea supports multiline payloads; the editor retains the original CR/LF representation for unchanged scanned/stored values despite textarea newline normalization. Membership numbers remain limited to 200 characters; longer scanned payloads leave that required field for the user to fill. Saving still requires explicit review and a revision-checked wallet transaction. Backup/database schemas are unchanged.

Camera-specific UI, translations, and decoder code are cached for offline use but dynamically imported only for scanning. Core shared dependencies must not be folded into the scanner chunk, which would force decoder loading at wallet startup. Browser-native module loading is used without generated preload scaffolding to meet the core asset budget.

Importing Stocard backups and supported exports from other wallets remains deferred and separate from the app's own JSON backup restore. Verify available export formats and compatibility before claiming support. Map source fields into the card model, preserve the original date added when provided, and record the import date otherwise. Preview imports and resolve duplicates with the user rather than silently replacing existing cards.

## Saved-location suggestions

Nearby suggestions are opt-in through an **Enable nearby cards** action in the wallet and settings. There is no automatic browser permission prompt at startup. When the browser reports existing geolocation permission as granted and the feature is not explicitly disabled, request a foreground position when opening or returning to the app, or opening a card with an expired fix. Location reads must not block opening cards or editing. If permission queries are unavailable or fail, explain that manual activation is required for that visit rather than triggering an unexpected prompt.

Use the same **200-metre inclusive great-circle-distance threshold** for matching saved locations and detecting an already-saved area. A fix is usable only when its accuracy is at most 200 metres and it is no more than 60 seconds old. Use a temporary high-accuracy geolocation watch with no cached positions and a 15-second overall deadline. Keep waiting through approximate initial readings and transient unavailable/timeout callbacks, allowing the phone's location to improve. Stop the watch and deadline timer immediately on an acceptable fix, permission denial, app hiding, or deadline expiry. If no acceptable fix arrives, report imprecision, unavailability, or timeout as appropriate. Denied, unavailable, imprecise, and timed-out positioning are explained, clear suggestions, and retain alphabetical ordering. Discard the in-memory position when hidden, expired, disabled, or permission is revoked; ignore late callbacks after revocation or hiding. Do not retain position history or continuously watch location.

Display matching cards in a separate **Nearby** / **In der Nähe** section above the complete **All cards** / **Alle Karten** alphabetical list. Keep the matching cards in the full list too, using the same card rendering and navigation in both sections. Sort each section using the existing locale-aware alphabetical ordering and apply name filtering to both. Omit the nearby section entirely if no filtered cards match or no usable position is available, including when disabled or denied. Never write temporary suggestions into wallet order. Multiple saved locations and multiple matching cards are supported, including offline use when the device can supply a position. No place-data service or network business lookup is used.

On the card detail screen, show a location-pin action with visible text and a minimum 44-by-44-pixel touch target whenever location access is enabled and the card has no saved locations. Do not wait for a usable fix before showing the action. On activation, read the device position (joining a pending lookup where applicable), display progress, and save an unlabeled coordinate pair only after obtaining a sufficiently accurate fresh fix. Disable repeated activation while saving and explain lookup failures without hiding the retry action. Cards with any existing location do not offer capture, regardless of distance. Use the normal revision-checked wallet transaction and report success only after persistence. Card details, barcode data, and date added stay unchanged. Coordinates are read-only; the editor allows labeling and removing saved points, preserving the original coordinates and multiple imported locations in the existing backup format.

Store explicit nearby opt-in or refusal as a boolean under `nearby-enabled` in the existing IndexedDB preferences store, separately from language and wallet snapshots; no database or backup schema version change is needed. A successful restore containing saved locations offers nearby suggestions if the user has not made a decision and browser permission is not already granted or denied. Accepting saves opt-in and requests browser permission; refusal is persisted without requesting browser location. Native permission denial also disables nearby suggestions. Repeated restores must not repeat a declined prompt, and restoring a backup must not overwrite this device's preference. Settings allow re-enabling or disabling the feature; disabled means no automatic reads even with browser permission still granted.

Physical Android and iOS checks remain necessary for GPS accuracy, permission prompts and revocation, app resume, narrow-screen touch targets, and installed-PWA behavior.

Settings display an explicit enabled, app-disabled, not-yet-enabled, or browser-blocked location indicator. Allow disabling active suggestions and requesting permission again after refusal. Browsers cannot be forced to repeat a blocked native prompt; explain how to allow location through browser site settings before retrying.

## Later: nearby-business discovery

Optionally extend saved-location matching with a lookup of nearby stores or businesses associated with cards already in the wallet. Bring matching cards to the very top without adding unrelated cards or permanently changing the user's normal ordering.

Use the browser's foreground geolocation API; do not require background tracking or retain a position history. If permission is denied, location is unavailable, or a nearby-place lookup fails, explain the issue and keep the normal wallet ordering usable. Saved-location matching can work without a place-service request when a position is available; discovering nearby businesses may require network access.

Before implementation, select a place-data source compatible with the static-app architecture, verify browser access and credential requirements, and disclose any position data sent to that service. Define and test proximity thresholds, business-to-card matching, and ordering when multiple cards match before rollout.

## Later: opt-in cloud sync

Keep IndexedDB as the working copy. If a user connects a provider, a separate adapter transfers a versioned wallet snapshot directly between the browser and that provider. The provider account is only for sync; local editing and manual backup work without it.

| Provider | Proposed integration |
| --- | --- |
| Google Drive | Use [Google Identity Services' browser token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model) and the [Drive API application data folder](https://developers.google.com/workspace/drive/api/guides/appdata) (`appDataFolder`, `drive.appdata` scope). The folder is hidden from the Drive UI, so retain manual export as a separate feature. |
| OneDrive | Register a single-page app and use [authorization code with PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) and the [Microsoft Graph app folder](https://learn.microsoft.com/en-us/graph/onedrive-sharepoint-appfolder) with delegated `Files.ReadWrite.AppFolder`. Verify permission and account-type support before rollout. |
| iCloud Drive | Keep manual import/export. CloudKit is app-scoped storage, not a web API for reading and writing a user's general iCloud Drive files. |

Register each provider integration with production and development origins or redirect URIs as required. Public client IDs may ship in the browser; client secrets must not. Use supported provider libraries, request only app-folder permissions, and do not store tokens in the wallet database, backups, or service worker cache. Start with foreground sync and prompt for reauthorization when needed rather than promising unattended background sync.

Track the last successfully synced snapshot and remote revision per connected account. On initial connection, ask which wallet to keep if both have data. After that, upload local-only changes and apply remote-only changes. If both changed, preserve both versions and ask the user which to keep; do not silently overwrite or resurrect deleted cards by merging arrays. Use conditional writes against the remote revision where supported. Validate safe concurrency handling before enabling automatic writes for a provider; otherwise keep it a manual backup option. Offline edits stay local and pending until sync succeeds. Disconnecting stops sync without deleting the local wallet or provider backup.

## Implementation milestones

1. **Wallet:** build the mobile-first web UI, IndexedDB storage for all planned card details (including two brand colors and multiple locations), and barcode display. Verify that card creation, editing, and deletion survive reloads without an account or network requests for card data. Validate touch operation, narrow-screen layouts, accessibility, and barcode scanning from a phone display; also check desktop usability.
2. **PWA and backup:** add installation, offline app shell, and export/restore. Test a first online load followed by offline use, a restore in a clean browser profile, and invalid imports leaving the existing wallet untouched. Prioritize installation, file selection, and export/share flows on Android and iOS devices, with secondary desktop compatibility checks.
3. **Cloud sync:** prototype one provider at a time. Verify account consent, token expiry, offline edits, conflicts between two devices, and disconnect/reconnect before rollout. Review whether users should be able to encrypt cloud snapshots before enabling sync.

Additional later milestones:

- **Card imports:** camera scanning is implemented; Stocard backup import and other-wallet adapters remain deferred. Test camera denial, unsupported barcodes and formats, field mapping, duplicate handling, and malformed files without changing existing cards.
- **Nearby businesses:** extend implemented saved-location matching with a separately approved nearby-business lookup. Test lookup failures, false business matches, and ordering when local and external suggestions overlap.

## MVP implementation choices

- **Toolchain:** TypeScript with strict checking and Vite, without a UI framework. `idb` provides transactional IndexedDB access; named `bwip-js/generic` renderers generate only the supported barcode formats as SVG, without network requests or unused browser canvas drawing code. Vitest and fake IndexedDB cover the data layer; Playwright covers production browser flows. Vite PWA/Workbox generates the offline app shell. Sharp derives icons and optimized artwork from the original branding images. The Workbox build dependency's `glob` is overridden to a patched release; production generation and offline tests exercise that integration.
- **Data contract:** database schema version 1 and backup format `{ "format": "my-memberships", "version": 1, "cards": [...] }`. Names (100 characters) and membership numbers (200) are required. Description (2,000) and category (60) default to empty strings. Colors default to `#c5ed76` and `#275c4b` and must be six-digit hex values. IDs are unique, URL-safe strings of up to 100 characters; newly created IDs are UUIDs. The creation timestamp is a canonical UTC ISO string and is immutable in the editor.
- **Limits:** at most 2,000 cards, 50 locations per card, and 5 MiB of UTF-8 JSON for either a wallet snapshot or an imported file. Backups use two-space indentation and a final newline; count that formatting toward the snapshot limit on writes so every saved wallet remains exportable. Location labels are at most 150 characters; latitude and longitude must be finite numbers in `[-90, 90]` and `[-180, 180]`. Imports reject duplicate IDs, unsupported versions, malformed fields, and invalid barcodes before opening a write transaction.
- **Barcodes:** EAN values include their check digit and must pass checksum validation. Code 128 accepts up to 80 printable ASCII characters; standard Code 39 accepts up to 500 characters consisting of uppercase A-Z, digits, spaces, and `-.$/+%`, without an optional checksum. Lowercase and unsupported characters are rejected rather than converted. ITF (stored as `interleaved2of5`) accepts an even number of ASCII digits from 2 to 500, preserves leading zeros, and adds neither padding nor a check digit automatically. QR and Aztec each accept up to 1,024 UTF-8 bytes and use a square display layout. Aztec is a separate 2D symbology, not a QR variant. A new card starts without a barcode. When enabling one, its value follows the membership number without whitespace while the editor's checkbox is selected; deselect it to enter an independent value. Membership numbers retain their original spacing in storage and display. When reopening the editor, values matching the whitespace-free membership number start linked, differing values start independent. No barcode format is inferred or silently changed.
- **Interaction:** empty and no-results states, category suggestions, explicit delete confirmation, and unsaved-edit warnings on in-app navigation and browser unload where supported. Browser unload prompts are not a guarantee on mobile; only a successful save persists edits. User-selected colors decorate the card; important text stays on a contrasting fixed background. English/German selection is persisted in IndexedDB, initially following the browser language with English fallback.
- **Concurrency and errors:** each whole-wallet write checks a revision within one read/write transaction. A stale tab cannot overwrite newer data, including during restore. Cross-tab notifications ask the user to reload; conflicting saves preserve the unsaved form. Storage and quota errors remain visible, and the UI reports success only after transaction completion. Database upgrade blocking/termination prompts recovery rather than silently switching to volatile storage. Future schema changes require migrations before raising the database version.
- **PWA updates:** precache only static app assets under `/my-memberships/`, with no runtime cloud caching. Offer an explicit update/reload action for a waiting worker; do not activate it automatically while editing. Warn about unsaved changes and other open tabs before applying an update. Hash-based navigation avoids a dependency on server-side rewrites.

## Remaining release validation

- Test current and previous major iOS Safari and Android Chrome releases on physical phones, including installed mode where offered. Desktop compatibility targets current Chrome, Firefox, Edge, and Safari. Automated Chromium/WebKit mobile emulation is not device or full-browser certification.
- Verify that store scanners can read each supported barcode format from real phone displays, and test installation, safe areas, keyboard interaction, screen-reader use, text enlargement, backup downloads/file selection, storage denial/quota errors, and an update with an unsaved form and another tab open.
- Asset budgets: core JavaScript at most 100 KiB gzip, on-demand scanner JavaScript at most 50 KiB gzip, CSS at most 10 KiB gzip, and total static assets at most 1.25 MiB uncompressed. The dedicated scanner and larger offline-asset limits were approved for cross-browser camera capture. Measure cold wallet usability within 3 seconds on a representative mid-range phone over a constrained connection and saved-card opening within 200 ms; these device timing targets still need measurement.
- Enable Pages with GitHub Actions, publish the first validated commit, and verify installation, asset paths, updates, and offline reloads at the actual production URL. No production deployment has been verified yet.
