# react_messenger_poll_remove_option_8

Adds a small `-` button immediately to the left of `+` in the poll form.
It appears after the first option is added and removes the last option when
clicked. The existing empty initial state and maximum of 10 options are
unchanged.

## Apply

1. Stop the messenger server with `Ctrl+C`.
2. From the project root in PowerShell, extract the archive into its own
   versioned folder and run the patch:

   ```powershell
   Expand-Archive -LiteralPath .\patch-output\react_messenger_poll_remove_option_8.zip -DestinationPath .\patch-output\react_messenger_poll_remove_option_8 -Force
   node .\patch-output\react_messenger_poll_remove_option_8\patch.js
   ```

3. Confirm the output says
   `PATCH react_messenger_poll_remove_option_8 APPLIED SUCCESSFULLY`.
4. Build and restart the messenger:

   ```powershell
   npm run build
   npm start
   ```

This patch requires poll-options patch 7 to be installed.
