# Kool Speed Dial

A fast, bloat-free Manifest V3 Chrome New Tab extension inspired by Apple Safari's 3D curved Top Sites wall.

## Features
- **Two Switchable Visual Styles**: **Modern Glass 3D** (frosted translucent Apple glass) and **Retro Safari Classic** (OS X Snow Leopard glossy pills + mirror floor reflection).
- **3D Curved Top Sites Wall**: Concave cylindrical 3D perspective with wall-wide dial sizing (**Small 5×4**, **Medium 4×3**, **Large 3×2**) and drag-and-drop reordering.
- **Top Segmented Folder Bar**: Organize dials into user-defined folders with full CRUD (Create, Rename, Reorder, Delete).
- **Editable Speed Dials**: Edit name, URL, folder, and custom Thumbnail URL (auto-fetches live website previews with a clean favicon + branded card fallback).
- **Curated Categorized Backgrounds**: Classic offline stages plus Nature, Minimal, Dark, Architecture, and Space photography, or any custom image URL.
- **Quick Search**: Instant filtering by name, URL, or folder (`/` or `Ctrl/Cmd+K` to focus, `Enter` to open first match).
- **Chrome Profile Sync**: Zero-setup `chrome.storage.sync` tied to your signed-in Chrome profile, auto-restoring saved dials upon installation, plus explicit **Backup**, **Restore**, and **JSON Export/Import** controls.

## Load Unpacked in Chrome
1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder (`Kool Speed Dial`).
4. Open a new tab to launch Kool Speed Dial.

## Run Tests
```bash
node --test tests/sync-store.test.mjs
```
