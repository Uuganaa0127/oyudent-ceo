# Oyudent CEO 2.3.0

Run budgets, course reviews, payroll, projects and customer surveys from one Windows PC or Mac. Choose English or Mongolian in the app. Records stay in a SQLite database on the host. All financial totals use MNT.

## Start

[Download the ZIP](https://github.com/Uuganaa0127/oyudent-ceo/archive/refs/heads/main.zip) and extract the entire folder. The host needs Python 3.9 or newer with SQLite and SSL and a current browser. The browser interface and QR generator are included. No package installation or AI service is required to run the app.

| What you want to do | Windows | macOS |
| --- | --- | --- |
| Try fictional data, reset on exit | `Demo-Windows.cmd` | `Demo-Mac.command` |
| Create the CEO account and work locally | `Start-Windows.cmd` | `Start-Mac.command` |
| Work offline as a manager | `Manager-Windows.cmd` | `Manager-Mac.command` |
| Collect survey answers from phones | `Survey-LAN-Windows.cmd` | `Survey-LAN-Mac.command` |

Run one mode at a time. Finish setup on the host. Local and Survey LAN modes use the same data. Demo uses a separate temporary database. If upgrading from Oyudent Budget 1.0 or CEO 2.0–2.2, stop the previous server and back up the full `.oyudent-budget` directory before starting. See the [setup and backup guide](START-HERE.md) for terminal commands, custom storage, staff access and HTTPS.

## Exchange manager files

Open **Manager files** on the CEO computer to share one department or all departments. The manager opens the encrypted file in a separate workspace, updates staff records, plans shifts, submits hours and logs expenses. **Export all data** returns the assigned records to the CEO. Compare individual fields and choose which changes to apply. [Follow the step-by-step guide in English and Mongolian](MANAGER.md).

## Manage employee hours and budgets

1. Open [Employees](EMPLOYEES.md) to set up current staff or [import new hires](ROSTER.md). A private record can be linked to a staff login later.
2. With [Timesheets](TIMESHEETS.md), employees submit monthly hours and the CEO reviews them. Approved hours and optional course allocations can populate payroll drafts.
3. Use [Upload budget](BUDGET-IMPORT.md) to preview expenses in MNT before sending the request. All three upload tools include templates and accept XLSX, CSV and TSV files up to 2 MB. Use values only.
4. Open [Version history](EMPLOYEES.md#compare-and-restore) to track changes and restore prior employee settings. See [release notes](CHANGELOG.md) and [upgrade instructions](EMPLOYEES.md#upgrade-and-recovery).

## Run a survey at a course

1. Launch **Survey LAN** on the host. Sign in at [the local dashboard](http://127.0.0.1:8732/).
2. In **Survey studio**, enter a topic, select the language and length, and optionally link the course budget. Choose **Generate questions**. Offline templates cover courses, events, clinics, products, teams and general feedback.
3. Edit or reorder the questions, preview the form, save the draft and publish it.
4. In **Share & QR**, choose the host’s private Wi-Fi address. Scan the code from a phone on the same network. Keep the host awake and the server window open. The local dashboard address above only works on the host.
5. Open **Results** to review responses and export a CSV. Close the survey when finished.

Survey LAN gives phones access to published surveys by link. Management stays on the host. Use trusted private Wi-Fi for non-sensitive feedback. The default connection is unencrypted. Keep medical, payment and employee information off survey forms. Do not forward the server port to the internet. For department logins from other computers, use the separate [office network setup](START-HERE.md) with HTTPS.

## Explore the workspace

- **Command map** opens the six main branches. Select a branch to inspect its records, drag branches, zoom, or switch to the list. Use **Topic** to add private subtopics up to six levels deep. Connect related topics and mark work complete. Resetting positions preserves the topics. Use **Ctrl+K** or **⌘K** to find records and actions.
- **[Proposals and projects](WORKFLOW.md)** support department reviewers, CEO decisions, revisions, project tasks, meeting minutes and unsigned agreement drafts. Approving a proposal creates a project. Spending requires a separate budget decision.
- **Course budgets** compare planned and actual instructor fees, work hours, meals, travel and other costs against attendance, revenue, margin and contact targets. Attach receipts and review variances.
- **[People and payroll](USER-GUIDE.md)** cover the org chart, strategy, weekly forecasts, monthly and hourly pay. The CEO enters verified rates and deductions and reviews the calculation before locking a payslip. The app does not file taxes or send payments.
- **[Survey studio](SURVEYS.md)** provides phone forms, QR printing, response summaries and optional customer feedback and course links.
- **[Local AI](START-HERE.md#local-ollama-reports)** exports a summary for a local Ollama model. The export excludes payroll, names, receipt files and raw comments.

## Монгол заавар

Файлыг задлаад **Demo** дээр жишээ мэдээлэлтэй танилцана. **Start** горимд захирлын эрхээ үүсгэнэ. Утаснаас санал авахдаа **Survey LAN** горимыг ажиллуулж, **Судалгаа үүсгэх** хэсэгт асуултаа бэлтгээд нийтэлнэ. Оролцогчид ижил Wi-Fi сүлжээнд холбогдон QR код уншуулж хариулна. [Судалгааны заавар](SURVEYS.md) болон [төслийн заавар](WORKFLOW.md) монгол хэлээр бий.

## Development

Run `python3 -B -m unittest discover -q` in the project directory. See [development notes](DEVELOPMENT.md) and [third-party notices](LICENSES.txt). Keep private databases, exports, credentials and receipts outside the repository.
