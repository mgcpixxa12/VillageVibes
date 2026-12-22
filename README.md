# Village Vibes — project rules and release checklist

**Read this file before making any change.** These are standing project instructions from the owner; carry them forward in every complete and update-only release. Update this README when the owner establishes another rule.

## Configuration and security
- Never hardcode editable names, descriptions, artwork, classroom/location data, permissions, categories, or other content. Use the appropriate Firestore record and existing admin editing screen. Defaults and packaged seed assets are allowed ONLY to initialize missing configuration; never make a seed a permanent rendering fallback or overwrite a saved customization.
- Every implemented home tool belongs in `tool-catalog.js` and the System Admin → Permissions catalog. Provide a global Active/Hidden control, a configurable role access control, and any appropriate granular role/position permissions. New tools must not be invisibly omitted from that screen. Keep routing keys stable.
- Actual system admins can see and open all home tools, including globally hidden tools. Role preview behaves like the previewed role; normal users see only allowed and active tools. Personal hide/pin and shared tool rollout are separate. Disabling a tool must also exclude it from navigation/shortcuts, not just the home tile.
- UI visibility is not data authorization. Keep Firebase rules aligned with real write/read privileges; preserve school/location and account boundaries. Never grant editing/admin powers merely by giving access to a tool. Do not deploy Firebase rules or change live data without the owner's request; clearly identify rules changes and migration behavior.
- Preserve existing records, selections, saved versions, roles and customizations. Migrations fill gaps, do not replace initialized data, and should be safe to retry. Avoid excess Firebase reads, subscriptions and writes.

## Interface
- Use compact, polished OVA-themed controls and the available screen space. Avoid unnecessary scrolling and browser alerts, prompts or confirms; use in-app dialogs.
- Tab favorite stars are hidden by default. Show them only in explicitly enabled Save favorites mode; retain already saved shortcuts when turning the mode off.
- Hidden tools belong in an in-app popup opened by a button. Filter the existing rows in place; never rerender the entire app on each search keystroke.
- Floating menus, including shortcut folders, must remain inside the viewport. Flip or clamp to available horizontal/vertical space, including mobile and resizing.
- Keep map UI and printing behavior intact: snap settings do not reposition existing objects, unsaved work is protected, and saved versions remain editable/printable. Prefer the most recent saved map when switching spaces.

## Release checklist
1. Read this README and inspect the current app version. Use that version as the base; do not resurrect old files.
2. Check every affected route, permissions entry, admin/regular/preview visibility, and persisted configuration. Verify old custom art and overrides survive.
3. Test relevant flows, including failure cases, and check responsive menus. Run JavaScript syntax checks and existing regression checks where available; disclose what was not tested live.
4. Increment the app and changed asset/module cache versions. Keep all unchanged files and directory paths intact.
5. Release a clean complete ZIP and a small update ZIP with only changed/new files plus this README. Exclude reference photos, old builds, caches, developer scratch files and duplicate zips. Verify the archive is valid and compare against the last release; no accidental deletions.
6. Tell the owner exactly what to replace and whether Firebase rules need publishing. For browser GitHub uploads, extract into the existing repository, keep project-relative paths, and do not replace the whole repository with a partial update.
