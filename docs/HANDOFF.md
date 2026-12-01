# Handoff & New-Machine Setup Guide (`HANDOFF.md`)

Use this checklist whenever moving to a new computer or handing off to a new AI agent.

## 1. Prerequisites
- **Node.js** `>= 20` (tested on `v24.11.0`)
- **Git** (`>= 2.40`)
- **GitHub CLI (`gh`)** (optional, for managing Issues/PRs/Releases from CLI)
- **Android Platform Tools (`adb`)** (only needed for live Samsung Tab S11 testing)

## 2. Clone & Verify Locally
```powershell
git clone https://github.com/allen2123231/obsidian-canvas-2d.git
cd obsidian-canvas-2d
# If npm hits UNABLE_TO_VERIFY_LEAF_SIGNATURE on Windows corporate/antivirus CA, run:
# $env:NODE_OPTIONS='--use-system-ca'
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```
Expected result: `typecheck` exits 0, all Vitest suites pass, and `main.js` is generated in the repo root.

## 3. Connect Samsung Tab S11 Over Wireless ADB
1. On Tab S11: **Settings → Developer options → Wireless debugging** (ensure PC and tablet are on the same Wi-Fi).
2. First time on a new PC only — pair once:
   ```powershell
   adb pair <TABLET_IP>:<PAIRING_PORT> <6_DIGIT_CODE>
   ```
3. Connect using the port shown on the Wireless debugging main screen:
   ```powershell
   adb connect <TABLET_IP>:<CONNECT_PORT>
   adb devices
   ```

## 4. Deploy & Test on Tab S11
```powershell
powershell -ExecutionPolicy Bypass -File scripts/deploy-adb.ps1 -RestartObsidian
```
- Target vault path defaults to `/sdcard/Documents/McpToolkit` (override with `-VaultPath "/sdcard/Documents/YourVault"`).
- Remember to enable **Canvas 2D Pro** in Obsidian **Settings → Community plugins** the first time you deploy to a vault.

## 5. Measure 120Hz Canvas Performance on Tab S11
```powershell
adb shell dumpsys gfxinfo md.obsidian reset
# Perform 3-5 seconds of panning & pinch-zooming on MCP Toolkit 總覽.canvas
adb shell "dumpsys gfxinfo md.obsidian | grep -E 'Total frames|Janky frames|50th percentile|90th percentile|95th percentile'"
```
Target for 120Hz smoothness: **90th percentile < 8.3ms**, **Janky frames < 1%**.

## 6. Release Process (BRAT-Compatible)
1. Update `CHANGELOG.md` and `docs/DEVLOG.md`.
2. Prepare the version on a feature branch, commit and merge through a green PR. Ensure package/lockfile/manifest versions match and `versions.json` contains the release version even when minimum Obsidian stays unchanged. Tag the verified main commit:
   ```powershell
   git tag 0.3.0
   git push origin 0.3.0
   ```
3. GitHub Actions `.github/workflows/release.yml` automatically verifies/builds and attaches `main.js`, `manifest.json`, and `styles.css` to the GitHub Release. Use an unprefixed tag matching `manifest.version` for BRAT. Wait for the workflow, then read back the release and verify all three asset hashes before closing the release task.

## 7. Prompt Snippet for Handing Off to Another AI
> Read `AGENTS.md`, `docs/DEVLOG.md`, and `docs/DECISIONS.md` first, check open GitHub Issues under the active Milestone, run `npm.cmd test`, and continue from the next item in `AGENTS.md §2`.
