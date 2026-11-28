# react_messenger_profile_2

This patch adds a local, visual profile card to the existing messenger. Click
your account at the bottom of the conversation sidebar to open or close it.
Press Escape to dismiss it. The existing sample conversations and message
composer remain local demonstrations; this patch does not add a backend or
cross-user message delivery.

## Apply

1. Copy `patch.js` to the React project root (the folder containing
   `package.json`).
2. Open PowerShell in that folder.
3. Run:

   ```powershell
   node .\patch.js
   ```

The project uses `"type": "module"`, so `patch.js` uses Node.js ESM imports and
only built-in modules. It updates `src/Dashboard.tsx` and `src/index.css` after
checking that both files match the expected project structure.

## Verify

Run the production build:

```powershell
npm run build
```
