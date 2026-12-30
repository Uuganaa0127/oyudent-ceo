# Oyudent Link 3.0.0

## Where records live

Use **one Mac** for the Live database. Both Windows PCs use an authenticated browser view of those exact records. Leave the Mac awake and online. If it is offline, remote work pauses. You can still use Live locally on the Mac without the network.

Both authorized browsers have **owner access**, including payroll, staff information, personal to-dos and edits. Use these steps only on your own trusted PCs. Use a separate account with suitable permissions for staff. Files that you export or download stay on the computer where you downloaded them.

Do not sync the live SQLite file, its journal files, the private data directory, or backups between machines. Do not copy a separate Live database over another. Existing databases on the PCs are separate and are not merged by Link.

## Moving from 2.9

Save drafts and finish any active worker or PC session. Quit the previous Oyudent Link on the Mac, then open the new app. Check **3.0.0** under your initials. The Live database stays in place and receives a verified pre-upgrade copy. Close old browser tabs after saving your work and use **Open Command** in this app.

## First setup

1. On an Apple Silicon Mac with macOS 13 or newer, extract **Oyudent-Link-3.0.0-Mac-arm64.zip**. Open **Oyudent Link**. It copies itself to your own Applications folder. Open **Command** to check your records. A populated Live database gets a backup before its first upgrade. Save work in any older tabs and use the new window for edits.
2. Choose **Pair PCs** in the Mac app or **Apps → AI agents → Computers** in Command. Install [Tailscale](https://tailscale.com/download) separately on all three machines and sign in to the same owner account on each. Use your own untagged computers, a private network restricted to these devices, and a plan suitable for business use.
3. On the Mac, choose **Check again → Enable private sharing**. Review any HTTPS approval requested by [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve). An issued HTTPS certificate can make the machine name visible in public certificate logs. Use a neutral name. The app checks that private HTTPS port 443 is free. It uses only the identity-checked local gateway on port 8766. Never publish the Live port or enable Funnel for this workspace.
4. On Windows x64, open **Oyudent-Link-3.0.0-Setup-x64.exe** once. It installs for your current user and creates a desktop shortcut. Match the suggested Mac hostname against the private address on the Mac or copy the address into the Windows launcher. Choose **Open workspace**.
5. On the Mac select **Pair a PC**. Enter the six digits in the Windows browser. Name the computer and optionally choose **Remember this private PC for 7 days**. Repeat for the other PC. Each code works once, expires in five minutes and replaces any unused browser code. After five mistakes, create a new code. Both PCs get owner access. Use your own PCs only.
6. Check the automatic sync with a harmless to-do. Saved changes appear on idle screens, usually within five seconds. See the last check under your initials. If a form is busy or another computer saved first, copy your draft before refreshing, compare both versions and save again. Reconnect to the host to continue after an outage.

The Mac build has a local ad hoc signature and is not notarized. The Windows build is unsigned. Follow your device policy for installing local apps.

## Staying connected

- Temporary browser sessions expire after 30 idle minutes or eight hours total. A trusted browser can reconnect for seven days on its original private address. Choose **Disconnect** beside a browser on the Mac or **Disconnect from Mac** in the browser to end its access.
- **Resume on launch and after a connection loss** is optional and checks for the original network account and hostname. Connect Tailscale first. **Stop sharing** disables automatic startup. Use **Sign out all** to forget every trusted browser. When sharing is off, use **Manage saved access → Forget all browsers**.
- Closing the Mac window keeps the host running. Quit Oyudent Link to stop the host it started. If the app reopened a previously running server, stop that server in its original window.

## Command and daily work

Open **Daily briefing** above your personal tasks and mind map. Select the overdue count, the tasks due today, or this month’s unpaid amount to open the matching list. The agenda includes meetings, courses and events. The previous day uses Ulaanbaatar time. The month comparison separates task costs, advances, net amounts on final payslips and bank payments. Some bank payments may cover the same costs, so these totals should not be added together.

Choose **Approvals** to review budgets, proposals, leave requests, timesheets, corrections and social posts. Opening a request leaves it pending. Decisions use the existing business rules. Timesheet changes open the original comparison screen. Approval of a post does not send it to an external service.

## Live backups

Choose **Backups** from the Mac launcher, your initials or **Apps → Command**. While Live is running the host keeps one verified snapshot each Ulaanbaatar day. It catches up on the next check after sleep. The 14 most recent valid daily copies are retained. **Back up now** creates a manual copy. Manual copies and snapshots taken just before a restore are retained separately.

Snapshots are stored under `~/.oyudent-ceo-live/backups/live` on the host. They cannot protect against theft, loss of the device or disk failure. Keep an independent private backup of your data.

To recover, finish all edits in other tabs and older versions first. Stop private sharing and worker access. Choose a verified snapshot by date and type, review its details, then type **RESTORE** to replace business records. The app verifies the copy and creates a safety snapshot before applying changes. To undo a restore, choose its **Before restore** snapshot. Device pairing, accounts and sign-in credentials are separate. Check employee PINs and survey links after recovery. Reopen sharing only when ready.

## Optional AI receiver

On the Mac choose **Create AI pairing code** for Home PC or Work PC. In the Windows launcher choose **AI receiver**. Enter the separate six-digit code and press **Start**. Each new invitation replaces the last unused AI code. Leave the model field empty for built-in summaries, or enter the exact name of an already installed Ollama model for questions. Keep the Windows app open. Choose **Save pairing and reconnect on launch** to retain the receiver credential in Windows Credential Manager. To remove it use **Stop → Forget**.

Use **Refresh** on Computers, then **Send task** to one PC. Choose the review, language and optional question. Refresh the task history for the answer. **Unpair** on the Mac invalidates the receiver and expires its pending tasks. Use this before pairing again after a temporary session. Browser access and AI access are independent.

A request carries a snapshot of selected counts and your question. Employee names, bank amounts, raw records and source files are excluded from automatic summaries. Keep sensitive information out of questions. Each task goes to exactly one receiver. Jobs expire after 24 hours. A delivered job is not automatically repeated if a PC stops midway. Verify its status before resending. The receiver only produces text. Review the answer before making business decisions.

## Remote desktop is optional

Link generates a connection file for a desktop client. It does not change security settings, install a screen server or store desktop passwords. Keep desktop services restricted to trusted devices and private network interfaces. Your operating system's sharing settings can also allow access from other networks. Check firewall rules before enabling access.

- **Mac to Windows**. On the PC, check [Remote Desktop hosting support](https://learn.microsoft.com/en-us/windows-server/remote/remote-desktop-services/clients/remote-desktop-allow-access). Windows Pro, Enterprise and Education support hosting. Windows Home can still use the shared records and AI receiver. If you enable Remote Desktop, keep Network Level Authentication on and allow only your account. On the Mac, use [Windows App](https://learn.microsoft.com/en-us/windows-app/get-started-connect-devices-desktops-apps). Save the PC's private Tailscale IPv4 address under **Computers**, choose **Remote desktop**, then open the downloaded RDP profile. If your client needs a manual entry, add the same private address.
- **Windows to Mac**. Configure [Mac Screen Sharing](https://support.apple.com/guide/mac-help/mh11848/mac) for only the intended users. A compatible VNC viewer may require the separate VNC password setting. Use a unique password, never your Mac login password. Restrict reachability to the intended private devices. In Computers on the Mac, add the Mac's Tailscale IPv4 address. Download **Profile for PCs** in advance if you need your Mac screen to read a new sign-in code while away. On the PC open the profile with [TigerVNC Viewer](https://tigervnc.org/doc/vncviewer.html) or enter the Mac's Tailscale address directly. You can also download the same profile from a connected browser.
- **Windows to Windows**. Open the other PC's RDP profile in the Windows Remote Desktop client on the initiating PC.

Check destination identities before signing in. If a certificate or identity warning appears, verify it independently. Browser codes, receiver pairing codes and desktop credentials are separate. Stop desktop sharing on each operating system when no longer required.

## Troubleshooting

- If the page says to restart, start the matching Live version on the Mac first. Use its current folder, then start the matching Link launcher.
- If you see Access denied, check the exact private address, your login and device identity. Check that both devices are online in the same Tailscale network. Use a current browser and an updated Tailscale client.
- If a task stays queued, check the receiver window, its code and both computers' clocks. After changing models, refresh Computers. Work PC and Home PC need separate codes.
- The host keeps workspace data in `~/.oyudent-ceo-live/oyudent.sqlite3` and local Link settings and job history in `~/.oyudent-ceo-live/link.sqlite3`. Keep this folder private. Stop both Live and Link before making a filesystem backup.


## Source launchers

The desktop installers include everything required for Oyudent itself. For source use, run **Live-Mac.command** with Python 3.9 or newer. Manage sharing on the Computers page. The manual fallback **Link-Mac.command** needs a separate private Serve route to http://127.0.0.1:8766 and the owner login. Never use two gateways at once. In that terminal press Enter to create one code per free browser slot. Type **lock** to clear all browser sessions and codes until Enter is pressed again. The older Python Windows receiver keeps its AI credential for the current process only.
