# Tender Management System - Bug Report App (Local Network)

## Start the app

Double-click `START.cmd`. Or run this command in this folder:

```bash
node server.js
```

The app shows two addresses:

- This computer: `http://127.0.0.1:4173`
- Office network: `http://YOUR-IP:4173` (example: `http://192.168.1.20:4173`)

Give the office network address to your colleagues. Their computers and phones must be on the same network.

Keep the black window open. Press `Ctrl+C` to stop the app.

If Windows asks for firewall permission, allow Node.js on private networks. A firewall is a Windows security wall for network programs.

## Login (name once) and Unit

- The accounts from the main website are already in this app, with their unit, from the file `unit data/DATA/passwd.json`. Log in with the website username and password. Your **Unit** shows in the form, on each bug card, and in the CSV.
- New users: click **Create account**, write your name once, and choose a username and password (at least 6 signs). If the username is a website user, the unit comes from the website list automatically; other new users get `Platform (no unit)`.
- There is no Created At field any more, in the form, on the cards, in the saved data, or in the CSV.
- After that: **Log in** with the username and password. The app remembers the login for 30 days on that device.
- The name from the account goes on every new report. You do not write it again.
- Use **Log out** in the top bar when you share a computer.
- Accounts save in `data/users.json` with a safe scrambled password (hash). Never share `data/secret.key` and never share your password. If `secret.key` is lost, users only need to log in again; no accounts are lost.
- This login is simple and is for the office network only. Do not open this app to the internet.

## Find bugs: filter and sort

Above the list you can filter by Severity, Priority, Type, Status, **User**, and **Unit**, search by text, tick **My bugs only**, and sort by newest, oldest, severity (Blocker first), priority (Critical first), or title. Filters stay saved on your device. **Clear filters** resets them. The CSV download exports only the bugs you see.

## Edit, expand, shrink

- Each bug starts shrunk. Use **Expand** to see the full report and photos, and **Shrink** to close it. **Expand all** / **Shrink all** work on the bugs you see. Your expand choices stay saved.
- **Edit** and **Delete** show only on your own bugs. Edit fills the form at the top; tick a photo to remove it, add new photos, then **Save changes**. **Cancel edit** stops without a save.
- Any logged-in user can change a bug Status.
- Your new-report draft saves by itself on your device, so a closed page does not lose your text.

## Fields (from your template)

BUG_ID (auto), Bug_Title, Description, Preconditions, Steps To Reproduce, Expected Results, Actual Results, Priority, Severity, Type, Attachment (photos).

Extra fields: Module / Screen, Status, User, Unit.

## Photos

- Max 5 photos for one report in total.
- Max 10 MB for one photo.
- Types: PNG, JPG, GIF, WEBP.
- Photos save in the `uploads` folder.
- Data saves in `data/bugs.json`.

## Export

Click `Download CSV (Bug_Report.csv)`. The file has the same columns as your template, and it follows the filters above the list.

## Stop / backup / versions

- Stop: press `Ctrl+C`.
- Backup: copy the `bug-report-app` folder (it holds reports, accounts, photos, and the secret key).
- Versions: before each save, the app keeps a copy of `data/bugs.json` in `data/backups/` (folder name: `backups`). It keeps the last 50 copies. If something goes wrong, stop the app, copy the good file back to `data/bugs.json`, then start the app again.

## Good next steps (not built yet)

- Password reset by an admin, and an admin role that can edit or delete all bugs.
- A count bar at the top (for example: 3 Blockers open) so the team sees urgent bugs first.
- Email or Slack alerts for new Blocker bugs.
- Do not store passwords or reports beyond this office network.
