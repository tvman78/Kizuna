# build

Build resources for the Windows installer.

- `icon.png` — app and installer icon, used by electron-builder (transparent background)
- `icon-mobile.png` — Android/iOS icon source: full square, emblem inside the adaptive-icon safe zone
- `logo-source.svg` — editable source of the 3D logo (also rendered to app/logo.png and app/icon.png)

Local-only folders (not in the repository): `build/node/` holds the portable Node.js used by `Build-Installer.bat` and `Publish-Update.bat`.
