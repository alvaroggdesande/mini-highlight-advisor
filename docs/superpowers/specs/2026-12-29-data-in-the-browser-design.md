# Each painter's data in their own browser

**Status:** approved 2026-12-29. Needed before sharing the app with large groups.

**Why:** collection, projects and recipes sat in one server folder: every visitor saw, changed and could delete
everybody's, and the free host wipes it on restart. Imported project files could also write outside the folder.

- Collection and own recipes: localStorage. Projects with their photos: IndexedDB. The server only keeps built-in recipes.
- The server's save, list, load, delete, import and export endpoints are gone. Photos still go to the server to be worked on.
- If the server has forgotten a photo (restart), the browser sends it again and carries on.
- Files stay the same: old exports of projects (web version), collection and recipes can still be imported.
- Import several project files at once: they are saved, and a single one is also opened.
- The app says the data lives in this browser and that export makes a copy.
- Collection: "All" / "Mine" switch above the search. Swatches are never faded. A paint unticked in "Mine" stays
  listed until you leave, so a wrong tap can be undone.

**Known limits:** clearing the browser, private windows, or Safari after some 7 days without a visit can delete
the data; it does not follow the painter to another device. Accounts would fix that, but mean passwords,
personal data and a database: only if people ask for it.
