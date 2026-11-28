# react_messenger_interactions_6

Adds working message and chat actions to the Niti messenger:

- Right-click a message to reply or forward it.
- Right-click empty space in the conversation to create a poll.
- Polls and votes are stored on the messenger server and update live.
- Click your selected poll option again to withdraw your vote.
- Poll creation starts with no answer options; add 2 to 10 options using the
  “Добавить вариант” button.
- Right-click a conversation to open the profile, pin/unpin it, block/unblock
  the person, or hide that conversation from your own list.
- Set or remove your account avatar using PNG, JPEG, or WebP images up to 3 MB.
- Replies, forwarded messages, poll votes, avatars, blocks, and chat settings
  are supported by the server API and existing databases are migrated in place.

## Apply

1. Stop the messenger server (`Ctrl+C` in its console).
2. Extract this archive into a folder inside the project, or into the project
   root. Keep the archive's `patch.js` and `APPLY.md` together.
3. Open PowerShell in the project root (the folder containing `package.json`)
   and run the installer from the extracted folder. For example:

   ```powershell
   node .\patch-output\react_messenger_interactions_6\patch.js
   ```

   If extracted elsewhere, replace that path with the actual location of
   `patch.js`. Do not run the older root-level `.\patch.js`.
4. Confirm the output says
   `PATCH react_messenger_interactions_6 APPLIED SUCCESSFULLY`.
5. Build and restart:

   ```powershell
   npm run build
   npm start
   ```

The patch keeps existing messages and accounts. Deleting a chat hides it only
from the account that deleted it; it does not erase the other person's history.
Blocking prevents messages, polls, forwarding, and votes between the two
accounts. Avatar image files are private to authenticated users.
