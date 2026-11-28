# Statement of Intent — Kool Speed Dial

*Confirmed: 2026-11-29*

## Statement of Intent

- **Outcome:** A fast, bloat-free Manifest V3 Chrome New Tab extension (**Kool Speed Dial**) that recreates Apple Safari's 3D curved Top Sites wall with two switchable visual styles (**Modern Glass 3D** and **Retro Safari Classic**), top segmented folder pills with full folder CRUD, instant dial search, wall-wide dial sizing (Small 5×4 / Medium 4×3 / Large 3×2), editable dials (name, URL, custom thumbnail URL with auto-fetched live website preview screenshot + favicon fallback, folder assignment), and a curated, categorized background library (high-res photography + offline Classic/Gradient presets + custom URL).
- **User:** You (and Chrome users) wanting a clean, nostalgic-yet-refined Speed Dial daily driver.
- **Why now:** Replacing bloated Speed Dial extensions like FVD with a crisp, zero-clutter blend of classic Safari Top Sites and practical organization + sync.
- **Success:** Installing on a signed-in Chrome profile auto-fetches existing synced data; all dial, folder, size, theme, and background edits persist via `chrome.storage.sync` with explicit **Backup/Sync Now**, **Restore from Chrome Account**, and **JSON Export/Import** controls—and prompts unsigned users to set up a Chrome profile.
- **Constraint:** Zero-setup `chrome.storage.sync` (~100 KB quota, safely chunked across keys, storing URLs rather than base64 images); fast New Tab startup; strict Manifest V3 compliance.
- **Out of scope:** Google Cloud OAuth / Google Drive backend, ads/sponsored tiles/news/weather/to-do widgets, browser History tab, and per-dial irregular grid spans.

## Captured Design Decisions

- **Sync & Account:** Zero-setup `chrome.storage.sync` tied to the user's signed-in Chrome profile; auto-fetch existing synced data on installation; explicit **Backup/Sync Now**, **Restore from Chrome Account**, and **JSON Export/Import** controls; prompt unsigned users to sign into / set up a Chrome profile.
- **Visual Modes:** User-switchable between **Modern Glass 3D** (3D curved perspective wall + frosted translucent Apple glass pills, floating over curated backgrounds, optional floor reflection on dark themes) and **Retro Safari Classic** (authentic OS X Snow Leopard glossy skeuomorphic pills + strong mirror floor reflection, background behind the 3D stage). Both views preserve dedicated space for folder CRUD and quick dial search.
- **Folders:** Top centered segmented pill bar (replacing Safari's `Top Sites | History` toggle) showing user-defined folder tabs (`All`, custom folders, `+ New Folder`) with full folder CRUD (create, rename, reorder, delete).
- **Speed Dial Fields & Thumbnails:** Editable user-friendly name, URL, folder assignment, and custom Thumbnail URL. Default thumbnail auto-fetches a live website preview screenshot with a clean favicon + branded color card fallback if unavailable.
- **Dial Sizing:** Wall-wide dial size setting (**Small 5×4**, **Medium 4×3**, **Large 3×2**, inspired by classic Safari Edit mode), persisted to Chrome Sync.
- **Backgrounds:** Curated, categorized high-res photography (Nature, Minimal, Dark, Architecture, Space) via fast CDN URLs + built-in offline Classic/Gradient presets + custom background image URL option.
