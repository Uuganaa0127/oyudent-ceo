# Oyudent CEO 3.0.0

Manage courses, events, budgets, payroll, projects and customer surveys from one Windows PC or Mac. Choose English or Mongolian in the app. Records stay in a SQLite database on the host. All financial totals use MNT.

## Use the same Live records on three computers

Follow [Oyudent Link](OYUDENT-LINK.md) for the Mac host, two Windows browsers, private desktop profiles and AI workers.

Install **Oyudent Link** on Apple Silicon to run Live with its bundled runtime. On Windows x64, use **Oyudent Link Setup** to connect to the same records. See the private setup steps above.

## Start from source

Keep the entire application folder together. The host needs Python 3.9 or newer with SQLite and SSL and a current browser. The browser interface and QR generator are included. No package installation or AI service is required to run the app.

| What you want to do | Windows | macOS |
| --- | --- | --- |
| Start empty on first launch and keep records on this computer | `Live-Windows.cmd` | `Live-Mac.command` |
| Open prior saved records without a password on this device | `Start-Windows.cmd` | `Start-Mac.command` |
| Try fictional data, reset on exit | `Demo-Windows.cmd` | `Demo-Mac.command` |
| Create the CEO account and work locally | `Protected-Windows.cmd` | `Protected-Mac.command` |
| Work offline as a manager | `Manager-Windows.cmd` | `Manager-Mac.command` |
| Collect survey answers from phones | `Survey-LAN-Windows.cmd` | `Survey-LAN-Mac.command` |

**Live** opens [the saved live workspace](http://127.0.0.1:8736/) without a password on this computer. It starts empty on first use and reopens the same records in `~/.oyudent-ceo-live/oyudent.sqlite3` on subsequent launches. Use the **Live** launcher each time. Stop the app before backing up the entire `.oyudent-ceo-live` folder. The **Start** and **Demo** launchers use separate records.

**Start** opens [your local workspace](http://127.0.0.1:8735/) without a password. Reopen the same launcher after a restart. Saved records live in `~/.oyudent-ceo-local/oyudent.sqlite3`. Anyone using this computer can access the workspace while it runs. Stop the app before backing up the entire `.oyudent-ceo-local` folder.

1. Open **Employees** and choose **Add employee**. Assign a company and department.
2. Open [Monthly tasks](MONTHLY.md) to assign work to a company or an employee, track completion and carry unfinished tasks forward.
3. In **Salary → Payroll**, select the month and save a pay entry. For daily lines, approve the employee’s timesheet first and choose **Use hours**. Choose **Monthly Excel** for the month or **Excel** beside one employee for their payslip. Use the arrow beside **Monthly Excel** for locked-only exports. Select a name on the summary to see that employee’s payslip. Daily attendance prints separately when linked. The export uses the saved pay amounts and verified deductions. To deduct fixed advances automatically, schedule them under **Monthly to-do → Salary advance** and record the amount paid there. Do not enter that payment a second time in Payroll.

**Protected** opens the original password-protected workspace on port 8732. Protected and Survey LAN modes use the same data in `~/.oyudent-budget`. Demo uses a separate temporary database. If upgrading from Oyudent Budget 1.0 or CEO 2.0–2.2, stop the previous server and back up the full `.oyudent-budget` directory before starting. See the [setup and backup guide](START-HERE.md) for terminal commands, custom storage, staff access and HTTPS.

## Plan work in the app

- **Command** opens the company map beside your personal tasks. Open **Apps**, then select an app and a function. On smaller screens use the menu button. English and Mongolian are available throughout.
- **Projects → Start project** needs only a title. Select **Add task**. Assign an active employee, set an optional date and enter one checklist step per line. A plain task counts as one step. The project percentage is the number of completed steps divided by all steps. Closing the project is a separate review.
- **Projects → Project tasks** shows project work. **Home → All tasks** filters work across departments by assignee, source and due status. Expand a checklist to tick individual steps. Changes update the original task. Employee profiles also link to each person's assignments.
- **Courses → Year plan** shows all twelve months. Choose the year and month, then **Plan course**. Keep the optional four-task checklist for planning, registration, setup and follow-up. Select **Start plan** on an existing course budget to link it.
- **Courses → Course budget** tracks estimates and amounts paid for each expense, expected income, receipts and net cash. **Courses → Results** compares courses. [Learn how to enter payments](WORKFLOW.md).
- **Courses → Overseas agreements** creates an individual teaching or staff agreement. Pick an employee or enter an external name. Save a draft, review the duties and print or download Word. [Read the bilingual agreement guide](TRAVEL.md).
- **Events → Year plan** opens a separate calendar for conferences, exhibitions, open days and other events. Enter the date, venue, expected attendance and owner. The optional checklist covers preparation and follow-up.
- **After-course report** and **After-event report** save the attendance, financial summary and next steps. Select **Ready for review** to list a report in **AI agents → Report inbox**. The intended recipient is for your reference. The app sends no messages. [See the reporting guide](REPORTS.md).
- **Monthly to-do → Monthly tasks** lets you repeat a task each month. Enter the planned cost and the total paid so far. Every month has its own payment and completion status. [See examples](MONTHLY.md).
- **Monthly to-do → Month comparison** shows completed, open and scheduled tasks, expenses paid, gross pay and net pay for two months. Choose a company or employee and switch to locked payroll to exclude drafts.
- **Finance → Bank slips** accepts statements and payment slips for review. Check each outgoing payment, category and amount before saving. **Expense map** opens the corresponding branch on the Command map. [See the guide](BANK-INPUT.md).
- **Finance → Cost tracker** shows monthly tasks, courses and events by month. Check the remaining balances and any overages before exporting CSV.
- **AI agents → Connect & report** passes one agent’s findings to a second agent. A Report agent combines both reviews. See the [activity and export guide](AGENT-REPORTS.md).
- **Social media → Social planner** keeps brand, channel, owner, date and local Ulaanbaatar time together with a draft. Link a project, course or event, review the caption, approve and schedule. This calendar stores plans locally. Publish manually on the chosen channel, then mark the item posted. No automatic posting or background reminders.
- **AI agents → Command center** runs seven built-in reviews without any model. Each app opens its own review from the header. Choose **Find local models** for an optional Apple Intelligence model in English on supported Macs with Swift tools, or a locally installed Ollama model. Discovery checks Apple availability using a generic greeting. Custom questions and captions run locally only. The selected model receives the request and aggregate facts, plus limited post details for social drafts. Check suggestions before acting. No model can post, approve or change work on your behalf.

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

- **Command map** opens the main branches. Select a branch to inspect its records, drag branches, zoom, or switch to the list. Use **Topic** to add private subtopics up to six levels deep. Connect related topics and mark work complete. Resetting positions preserves the topics. Use **Ctrl+K** or **⌘K** to find records and actions.
- **[Proposals and projects](WORKFLOW.md)** support department reviewers, CEO decisions, revisions, project tasks, meeting minutes and unsigned agreement drafts. Approving a proposal creates a project. Spending requires a separate budget decision.
- **Course budgets** compare planned and actual instructor fees, work hours, meals, travel and other costs against attendance, revenue, margin and contact targets. Attach receipts and review variances.
- **[People and payroll](USER-GUIDE.md)** cover the org chart, strategy, weekly forecasts, monthly and hourly pay. The CEO enters verified rates and deductions and reviews the calculation before locking a payslip. The app does not file taxes or send payments.
- **[Survey studio](SURVEYS.md)** provides phone forms, QR printing, response summaries and optional customer feedback and course links.
- **[Local AI](START-HERE.md#local-ollama-reports)** exports a summary for a local Ollama model. The export excludes payroll, names, receipt files and raw comments.

## Монгол заавар

Файлыг задлаад **Demo** дээр жишээ мэдээлэлтэй танилцана. **Start** горимд нууц үггүйгээр ажиллана. Нууц үгтэй орчин үүсгэх бол **Protected** горимыг сонгоно. Утаснаас санал авахдаа **Survey LAN** горимыг ажиллуулж, **Судалгаа үүсгэх** хэсэгт асуултаа бэлтгээд нийтэлнэ. Оролцогчид ижил Wi-Fi сүлжээнд холбогдон QR код уншуулж хариулна. [Судалгааны заавар](SURVEYS.md) болон [төслийн заавар](WORKFLOW.md) монгол хэлээр бий.

## Development

Run `python3 -B -m unittest discover -q` in the project directory. See [development notes](DEVELOPMENT.md) and [third-party notices](LICENSES.txt). Keep private databases, exports, credentials and receipts outside the repository.
