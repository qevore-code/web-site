# react_messenger_poll_options_7

Adjusts poll creation so it opens with the question field and no answer options.
Use the small **+** button to add options as needed, up to 10. The button
disappears at 10, and the server also rejects any poll with more than 10.
At least two non-empty options are required to create a poll.

## Apply

1. Stop the messenger server with `Ctrl+C`.
2. Keep the archive in `patch-output` and extract it into its own versioned
   folder. Do not extract `patch.js` over the older root-level `patch.js`.
3. In PowerShell, from the project root, run:

   ```powershell
   Expand-Archive -LiteralPath .\patch-output\react_messenger_poll_options_7.zip -DestinationPath .\patch-output\react_messenger_poll_options_7 -Force
   node .\patch-output\react_messenger_poll_options_7\patch.js
   ```

4. Confirm the output says
   `PATCH react_messenger_poll_options_7 APPLIED SUCCESSFULLY`.
5. Build and restart the messenger:

   ```powershell
   npm run build
   npm start
   ```

This patch requires the prior messenger interactions patch to already be
installed. It changes only poll-option defaults, add-button appearance, and
the maximum option count.
