# Field Journal — personal RDR2 companion

A separate, local-first companion for the original map in this repository. It uses the existing 705 map markers, original tiled map, and original category/species lists. The original application and `npm start` remain unchanged. All new files are separate except for two npm script entries, this guide's README link, and the database ignore rule.

## Start on your own computer

1. Select the `personal-companion` branch on GitHub and download/extract the repository, or clone it:
   ```sh
   git clone --branch personal-companion --single-branch https://github.com/lavanya021101/red-dead-redemption-2-map.git
   cd red-dead-redemption-2-map
   ```
2. Install Node.js 24 LTS if not installed. The companion uses Node's built-in SQLite module and has no additional npm dependencies; do not run the original app's `npm install` just to launch the companion.
3. Run:
   ```sh
   node companion-server.js
   ```
   Alternatively, run `npm run companion`.
4. Open http://localhost:3001 in your browser. Keep the terminal running while using the journal. Ctrl+C stops the server.

## Use from your phone or another computer

By default only the computer running the server can connect. On a **trusted private home network** or private VPN, explicitly enable listening on the network:

Windows PowerShell:
```powershell
$env:RDR2_HOST = "0.0.0.0"
node companion-server.js
```

macOS Terminal:
```sh
RDR2_HOST=0.0.0.0 node companion-server.js
```

Find your host computer's local IP using Windows `ipconfig` or macOS network settings. On another device connected to the same trusted network, open `http://HOST-IP:3001` (substitute the actual local IP). You may need to allow port 3001 on private networks in the host firewall. Do not forward the port on your router, publish this server to the internet, or use it on a shared/public Wi-Fi: there is no login or user-level access control. Anyone who can reach it can read and change your journal. Use a private VPN for remote access, not an internet-exposed port. To use another port set `RDR2_PORT`.

All connected browsers share saved data. Refresh the browser or use Settings → Reload shared progress to fetch a change saved on another device. It does not use live multiplayer sync or connect to the PS5. Conflicting edits to the same field are last-write-wins.

## What is included

- **Map:** original tile paths, seven zoom levels, pan, pinch/scroll zoom, selection and category/status/text filtering. Collected markers are translucent. Tap **+ Location**, then tap the map to add a custom pin. Custom pins can be edited and deleted; built-in pins remain intact.
- **Locations:** searchable, sortable, paginated records with discovered/collected status, notes, and journey planning. Animal, bird and fish locations have quality/sighting fields; plant locations have personal crafting-use notes.
- **Compendium:** animal/bird, fish and plant entries based on the source lists and marker names, independent of location completion. Flags and notes are manual; the source names are not normalized against an official in-game compendium, and not every flag applies to every species.
- **Journey:** mark outstanding locations as planned, select **Set journey start** on the map, and view the ordered list or numbered map route. Ordering uses nearest-neighbour straight-line map coordinates, not game pathfinding, real-world units, or a guaranteed globally shortest route.
- **Playthroughs:** create as many separate sessions as desired, select current chapter, and track progress independently.
- **Strict chapter filter:** source data does not contain verified unlock chapters. When on, unidentified unvisited locations are hidden, along with unrecorded compendium species. Discovered/collected entries remain visible. Assign an unlock chapter manually to a location to make it visible in the appropriate chapter. This is not a verified story spoiler database; turn the filter off with care.
- **Export:** download a JSON snapshot of the current playthrough for inspection. The full SQLite file is the authoritative backup.
- **Legacy progress:** Settings accepts an array of completed default marker IDs or the original browser's `rdr2` storage JSON. Import adds matching IDs to the current playthrough. It does not automatically migrate custom markers from the legacy `markers.json`.

## Data and backups

Default location data is immutable. Profiles, per-location progress, personal markers, species flags/notes and journey start are persisted in `personal-data/companion.sqlite` (ignored by Git). To move the journal, **stop the server**, copy the whole `personal-data` directory, and restore it on the new host before starting the server. `RDR2_DB` can override the database path. Never commit a real personal database to the public repository.

## Tests

```sh
npm run test:companion
```

Tests cover the real 705-marker catalog, persistence across restarts, profile isolation, marker creation/edit/deletion, progress/compendium updates, legacy import, export, request validation, static-file boundaries, chapter filtering, nearest-neighbour ordering and coordinate projection. The source is checked with `node --check`. Full desktop/mobile browser workflow verification is still pending because no browser engine was installed in the development environment.

The software's existing MIT notice and ATTRIBUTION.md remain in place. The map tiles and initial data are attributed to IGN by the original author; the companion does not scrape or redistribute additional map assets. Intended for personal use.
