# Oyudent CEO 3.0.0 • Mac and Windows

## One Mac and two Windows PCs

Open **Oyudent Link** on your Mac, choose **Pair PCs** and follow [private setup](OYUDENT-LINK.md). Use **Oyudent Link Setup** on Windows to connect. The older Live-Windows launcher creates a separate database.

## Daily work

Choose **Daily briefing** to see the next seven days or compare the current and previous month. Use **Approvals** to decide requests. Choose **Backups** on the Live host to check the daily snapshot or create a manual recovery point.

## Start on Command

- **Command** opens the company mind map with **My to-do list** on the left. Select a branch to explore it. On a phone, tap **My to-do list** to jump below the map and the map icon beside the date to return.
- Type a private task, optionally choose a due date and press Enter. Click its title to edit or delete it. Check it to finish, or uncheck it under **Done** to reopen it. Anyone using the same Live owner window shares that account’s list.
- To link a task, select a map branch or private topic and choose **+ My task**. Enter the task and choose **Add**. Click the topic label under the task to return to the map. You can change or remove the link under **Map topic** when editing.
- Open the floating **Apps** button, choose an app and select a function. Or type a function name such as **Timesheets** and press Enter to open the first match. The left menu shows that app’s functions. On a phone, tap **Menu** to open it. Click **Command** to return home.
- Select the **bell** for deadlines and requests. Personal reminders appear up to seven days before the due date. Click your **initials** to refresh, change language or theme, or sign out when available.
- **Planning → All tasks** shows team assignments. **Planning → Calendar & progress** shows project summaries and the course calendar. Recurring costs stay in **Monthly to-do**.
- If Command asks for a restart, save work and close the previous Live server before running the new launcher. Restart worker access after signing back in.

## Try the new screens in Demo

- Open **Courses → Course budget**. Select the digital impressions workshop to compare its ₮2,100,000 plan with ₮1,400,000 paid. **Projects** has its own showroom project and checklist.
- Open **Courses → Overseas agreements** and select the digital impressions workshop. Review the fictional teacher and staff drafts. **Word** saves a copy you can edit. Check the host, language and duties before using a draft.
- Open **Events → Year plan** for the scanner open day. **AI agents → Report inbox** has the example after-event report and the combined agent report. The demo resets when you stop the demo server.
- Open **Monthly to-do** and move forward a month. A recurring bill retains its planned cost and starts with zero paid. Compare both months under **Finance → Cost tracker**.
- Under **Monthly to-do** compare the selected month with the previous month. Try **Locked only** to exclude draft pay. In **Finance → Bank slips** select **Expense map**, then choose Supplies & equipment to inspect the two payments. [Import instructions](BANK-INPUT.md).
- Open **AI agents → Connect & report**. Review the saved Courses → Finance → Report example, then choose two agents and create a fresh report. [Read the guide](AGENT-REPORTS.md).

## Start here

Extract the full folder. The host computer needs Python 3.9 or newer with SQLite and SSL, and a current browser. No Python packages, npm setup or paid service are needed to run the software. The app opens in the browser and keeps its records in SQLite on the host.

| Purpose | Mac | Windows |
| --- | --- | --- |
| Open the Live owner workspace | `Live-Mac.command` | `Live-Windows.cmd` |
| Try fictional examples | `Demo-Mac.command` | `Demo-Windows.cmd` |
| Save records locally without a password | `Start-Mac.command` | `Start-Windows.cmd` |
| Sign in to the protected workspace | `Protected-Mac.command` | `Protected-Windows.cmd` |
| Manage a team offline | `Manager-Mac.command` | `Manager-Windows.cmd` |
| Collect answers from phones on your Wi-Fi | `Survey-LAN-Mac.command` | `Survey-LAN-Windows.cmd` |

**Start** opens [the local app](http://127.0.0.1:8735/) without an account. Reopen the same launcher after restarting this computer. Use **Employees** for company and pay details, [Monthly tasks](MONTHLY.md) for to-do lists, and **Payroll → Monthly Excel** to export a month. Approve timesheets and choose **Use hours** for daily attendance rows.

Anyone using this computer can view and edit the local records while the app is running. Close the server before backing up the entire `~/.oyudent-ceo-local` folder. Protected accounts, demo records and manager files are separate. Use **Protected** to reopen existing password-protected records.

**New in 2.3** — [Manager files and staff planning](MANAGER.md) let a manager update a team offline and send the CEO one encrypted file for review. Launch Manager on the manager's computer. Use the Protected launcher on the CEO computer.

**Employee tools** — [Employees and leave](EMPLOYEES.md), [roster import](ROSTER.md), [timesheet approval](TIMESHEETS.md), [budget upload](BUDGET-IMPORT.md) and [version history](EMPLOYEES.md#compare-and-restore). A pre-upgrade backup is created for existing records. See [upgrade and recovery](EMPLOYEES.md#upgrade-and-recovery).

**Command map and surveys** — Open **Command map** to explore company records and connect personal topics. Use Ctrl+K or ⌘K to find a record. See [SURVEYS.md](SURVEYS.md) to publish a survey with a local QR code and [WORKFLOW.md](WORKFLOW.md) for proposals, projects, meetings and agreements. Survey LAN lets the host use the full dashboard and limits other devices to the survey pages. Stop one mode before opening another.

**Upgrading from Oyudent Budget 1.0 or Oyudent CEO 2.0–2.2** — Stop the old server first. Back up the entire hidden `.oyudent-budget` folder under your home directory. Start this version under the same computer account using the same storage path. Sign in with your existing owner account. New tables are added when you first start. If you see an unexpected account setup screen, stop and check the computer account and data directory before adding records. For a custom folder, reuse the same `--data-dir` option. Keep the database, backups, receipts, payroll exports and model reports in protected storage. The database has no separate app-level file encryption.

**Demo** — Use [port 8733](http://127.0.0.1:8733/) on the host. The demo is isolated from the office database. It signs in to a fictional owner account and discards changes on restart. Never enter real employee or customer data in the demo. Try opening a pending course, reviewing its expected cash profit and contact target, then approving it. Open **Courses & events** and expand a closed course to compare the plan with attendance, revenue, expenses, contacts and customer feedback. NPS combines responses from surveys linked to that budget. Allocations from locked payslips appear separately for the CEO. Record each actual payment only once.

**Live workflow** — See [USER-GUIDE.md](USER-GUIDE.md) for the payroll formulas, the org chart and survey imports. Start with **Departments**, **People & org chart** and **Strategy & goals**. Use **Weekly forecasts** to check participation and blockers. Use **Decisions & reviews** to log decisions, risks, business process assessments and follow-up dates. These notes are CEO-only. Add a shared priority separately when a colleague needs to see a task. Weekly forecasts are entered by each person. The app sends no external reminders. The overview refreshes every minute while visible. Reopen a page or use Refresh for the latest records. Finish editing before changing language, refreshing or leaving a form.

Live normally opens on port 8736. If an older release is running, the launcher can open a port from 8737 to 8740 with the same Live database. Use the latest window for all edits.

For timesheet corrections, open **Salary → Timesheets → Worker access** on the owner computer. Follow the [worker access guide](TIMESHEETS.md) to set a four-digit PIN for each employee. Workers use their employee code and PIN. Use the worker address displayed there on trusted office Wi-Fi. Keep the owner address private.

Only the owner sees the payroll register. Set the month's working days and hours per day under **Salary → Payroll**. In **Salary → Employees**, review the daily meal rate, tax setting and optional fixed month-end payment. Use **Salary → Advances** to record any advance already paid. Check the calculation base, withholding estimate, paid advances and take-home amount before locking. Payroll rounds pay components to whole MNT. Locking is permanent. The app sends no payments or tax filings.

**Launcher alternatives** — Open Terminal or a command prompt in the unzipped folder. For password-free access on macOS use `python3 -I server.py --open --personal`. On Windows use `py -3 -I server.py --open --personal`. Omit `--personal` to open the protected workspace. Add `--demo --port 8733` for the temporary demo. For office sharing use HTTPS as described below.

## Local Ollama reports

1. In **Local AI** select **Export JSON report**. The file contains aggregate totals for budgets, closed courses and events, company goals, the current week, customer scores and open actions. It excludes personal names, payroll, free text, receipts and survey links. Small teams and amounts may still be identifiable. Protect the file.
2. Start Ollama with an installed local text model on the host computer. For local-only operation, set `OLLAMA_NO_CLOUD=1` for the Ollama service and restart it. See [Ollama local settings](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). The app contacts only the host’s loopback service on port 11434. It does not download or train models. It excludes cloud-tagged models and models marked remote.
3. Use the selected report or load a previously exported JSON file. Click **Find local models**, choose a model, write a question and choose **Analyze report**. The report and your question go to that model. Avoid confidential prompts. Check the result against the ledger before decisions. The model cannot edit records.
4. For a separate AI PC, copy only `local_ollama.py` and your exported JSON there. Keep the database on the original host. Try these commands from the folder containing the files. Replace the sample filename and model name as needed. Use `py -3` on Windows.

```sh
python3 -I local_ollama.py example-CEO-report.json
python3 -I local_ollama.py --list
python3 -I local_ollama.py example-CEO-report.json --model "YOUR_INSTALLED_MODEL:TAG" --ask "Where did our events generate profit or connections?"
```

The first command only verifies and prints the report. The sample report contains fictional data. The model sees aggregate figures and cannot identify individual courses. Use **Courses & events** for a specific course.

## Эхлэх заавар

ZIP файлаа бүрэн задлаад дээрх хүснэгтээс өөрийн компьютерт тохирох файлыг нээнэ. **Demo** нь жишээ мэдээлэлтэй бөгөөд дахин асаахад өөрчлөлт арилна. **Start** нь нууц үггүйгээр [энэ компьютер дээр](http://127.0.0.1:8735/) нээгдэнэ. Мэдээлэл `~/.oyudent-ceo-local` хавтаст хадгалагдана. Дахин асаасны дараа **Start** файлыг нээнэ. Програм ажиллаж байх үед энэ компьютерийг ашиглаж буй хүн бүр мэдээллийг үзэж, өөрчилж чадна. **Ажилтан** хэсэгт компаниа сонгоод **Сарын ажлууд** хэсэгт ажил хуваарилна. Цалингийн бүртгэлээ хадгалсны дараа **Сарын Excel** товчийг дарна.

Хуучин нууц үгтэй бүртгэлд **Protected** хувилбараар нэвтэрнэ. Өмнөх Oyudent Budget хувилбарыг хааж, хэрэглэгчийн үндсэн хавтас дахь `.oyudent-budget` хавтсыг бүхэлд нь нөөцөлнө. Ижил компьютер, хэрэглэгчийн эрх, өгөгдлийн байршлаар шинэ хувилбарыг ажиллуулж хуучин эрхээрээ нэвтэрнэ.

**Сургалт, арга хэмжээ** хэсэгт төлөвлөсөн болон бодит ашиг, ирц, харилцагчдын тоо, саналын оноог харьцуулна. Баталсан цалингаас хуваарилсан дүнг захирал тусад нь харна. Нэг зардлыг давхар бүртгэхгүй. **Шийдвэр, үнэлгээ** хэсгийн тэмдэглэл зөвхөн захиралд харагдана. Багт хуваалцах ажлыг стратегийн хэсэгт оруулна. Цалин, бүтэц, санал асуулгын дэлгэрэнгүйг `USER-GUIDE.md` файлаас үзнэ үү.

**Дотоод AI** хэсгээс JSON тайлан татна. Тайланд нэр, цалин, сэтгэгдэл, баримт орохгүй. Үндсэн компьютер дээр дотоод загвар суусан Ollama-г ажиллуулна. Үүлэн үйлчилгээг хаахын тулд Ollama-ийн `OLLAMA_NO_CLOUD=1` тохиргоог хийж, дахин асаана. Тайлангаа сонгож, **Дотоод загвар хайх** товчийг дараад загвар сонгож, асуултаа бичиж **Шинжлэх** товч дарна. Өөр компьютер ашиглавал `local_ollama.py` болон JSON тайлангаа л хуулна. Хариултыг санхүүгийн бүртгэлтэй тулгаж шалгана уу.


## Protected setup in English

**Set up one host computer.** Extract the entire ZIP on the Mac or Windows PC that will hold the records. Install [Python 3.9 or newer](https://www.python.org/downloads/) if needed. Staff only need a browser.

1. Open `Protected-Mac.command` or `Protected-Windows.cmd`. These launchers allow access only on this computer. If the browser stays closed, visit [the local app](http://127.0.0.1:8732/).
2. Create the owner account with your name, email and a unique password of at least 10 characters. Keep this login private.
3. To use other devices, stop the server with **Ctrl+C**, then restart it on the same computer under the same user account using one of the network options below.
4. In **Departments**, enter a staff member’s department and email. Send that person the server’s network address and their single-use code privately. The code expires in 7 days. They join with that email, code, name and their own password. Each member sees their department’s budget records and company-wide strategy, priorities and profiles.
5. Staff submit a request. You approve or reject it. After approval, they log each payment, what it bought and an optional receipt. Reported spending comes from those entries.

**Private office network**

- **For real records**, use HTTPS. Have IT supply a trusted certificate and private key for the host. In the extracted folder, run the command below with your own file paths and matching host name. On Windows replace `python3` with `py -3`.
- **For testing only**, open `Office-LAN-Mac.command` or `Office-LAN-Windows.cmd` and confirm. This exposes the same database on all network interfaces over unencrypted HTTP. Use only test accounts and data on a trusted private network.

```sh
python3 server.py --lan --cert "CERT_PATH" --key "KEY_PATH" --host-name "HOST_NAME"
```

Use the network address printed by the server on staff devices. Keep the host awake and server window open. Restrict TCP port 8732 to the office network. Never forward this port to the internet. To back up, stop the server and copy the entire `.oyudent-budget` folder from the host user’s home folder to protected storage.

## Нууц үгтэй горимын тохиргоо

**Нэг үндсэн компьютер сонгоно уу.** Бүх бүртгэлийг хадгалах Mac эсвэл Windows компьютер дээр ZIP файлыг бүрэн задална. Шаардлагатай бол [Python 3.9 эсвэл түүнээс шинэ хувилбар](https://www.python.org/downloads/) суулгана. Ажилтнуудад зөвхөн вэб хөтөч хэрэгтэй.

1. `Protected-Mac.command` эсвэл `Protected-Windows.cmd` файлыг нээнэ. Энэ горимд зөвхөн тухайн компьютерээс хандана. Хөтөч автоматаар нээгдэхгүй бол [аппыг эндээс нээнэ үү](http://127.0.0.1:8732/).
2. Нэр, цахим шуудан, 10-аас доошгүй тэмдэгттэй нууц үгээр удирдлагын эрхээ үүсгэнэ. Нэвтрэх мэдээллээ бусдад бүү дамжуулаарай.
3. Бусад төхөөрөмжөөс хандахын тулд **Ctrl+C** дарж серверийг зогсооно. Үндсэн компьютерийнхээ ижил хэрэглэгчийн эрхээр доорх сүлжээний горимоос сонгон дахин асаана.
4. **Departments** хэсэгт ажилтны хэлтэс, цахим шуудангийн хаягийг оруулна. Серверийн сүлжээний хаяг болон 7 хоногийн хүчинтэй нэг удаагийн кодыг тухайн ажилтанд хувийн сувгаар илгээнэ. Ажилтан урилга авсан хаяг, код, нэр, өөрийн нууц үгээр бүртгүүлнэ. Ажилтан өөрийн хэлтсийн төсөв, компанийн стратеги, зорилт болон ажилтнуудын танилцуулгыг харна.
5. Ажилтны илгээсэн төсвийн хүсэлтийг та батлах эсвэл татгалзах боломжтой. Баталсны дараа ажилтан төлбөр бүрийн дүн, зориулалтыг бүртгэж, шаардлагатай бол баримт хавсаргана. Бодит зарцуулалтыг эдгээр бүртгэлээс тооцно.

**Байгууллагын дотоод сүлжээ**

- **Бодит мэдээлэлд HTTPS ашиглана.** Мэдээллийн технологийн ажилтнаас серверийн итгэмжлэгдсэн гэрчилгээ, хувийн түлхүүр авна. Дээрх командын `CERT_PATH`, `KEY_PATH`, `HOST_NAME` хэсэгт файлуудын зам болон гэрчилгээнд тохирох серверийн нэрийг оруулаад задалсан хавтас дотроос ажиллуулна. Windows дээр `python3`-ын оронд `py -3` хэрэглэнэ.
- **Зөвхөн туршилтад** `Office-LAN-Mac.command` эсвэл `Office-LAN-Windows.cmd` файлыг нээж баталгаажуулна. Энэ горимд ижил өгөгдлийн санд бүх сүлжээний холболтоор хандах боломжтой бөгөөд HTTP нь мэдээллийг шифрлэхгүй. Итгэмжлэгдсэн дотоод сүлжээнд зөвхөн туршилтын бүртгэл, мэдээлэл ашиглана.

Ажилтнууд серверийн цонхонд гарсан сүлжээний хаягаар хандана. Үндсэн компьютерийг унтуулахгүй, серверийн цонхыг нээлттэй байлгана. TCP 8732 портыг зөвхөн дотоод сүлжээнд зөвшөөрч, интернэтэд бүү нээгээрэй. Нөөцлөхдөө серверийг зогсоож, үндсэн компьютерийн хэрэглэгчийн хавтас дахь `.oyudent-budget` хавтсыг бүтнээр нь хамгаалалттай газар хуулна.

## Reviewing a course or event

For separate checklists, costs, agreements and outcome reports, use the [planning guide](WORKFLOW.md), [overseas agreements](TRAVEL.md) and [after-course and after-event reports](REPORTS.md).

For a formal spending request, use the following workflow.

1. Open **Finance → Budget requests → New request**, then select **Course** or **Event**. **Try an example** pre-fills a fictional two-day course. Replace its figures before submitting.
2. Enter paying attendees, free seats, the MNT fee per paying person and duration. Add a line for each instructor, employee or purchase. For a flat fee, set both multipliers to 1. For staff, multiply hours per day by days and hourly pay. For meals, check the number of diners, including staff, and the number of meals per person. Recheck all quantities after changing attendance or dates.
3. **Overseas travel** adds flights and hotel rooms. Enter room nights and use the supplier’s currency. Enter how many MNT equal one foreign currency unit. The app rounds each converted line to the nearest whole tugrik. Include any other costs you want reflected in profit.
4. Choose cash, connections, both or operations. For a relationship goal, record the number of new contacts you want, the intended partners, who will follow up and when. The app keeps relationship goals separate from cash profit.
5. Select **Submit request**. The manager sees it in **Budget requests**. This is an in-app inbox, refreshed about every 20 seconds while visible. No email, chat message or bank transfer is triggered. Request approval can cover all or part of the budget. Rejected requests keep the reason and can be duplicated for revision.
6. Open the approved budget and use **Add expense** for each payment. Link it to a planned line or mark it unplanned. Record the real amount in MNT, payee, date and use. An optional JPG, PNG or PDF receipt can be up to 3 MB. The manager can void mistakes with a reason and the team can add a corrected entry. **Spending & results** shows totals and supports CSV export.
7. Use **Finish & report results** to confirm attendance, cash actually collected, new contacts and follow-up outcomes. Only the manager can reopen a closed budget. Review expenses and note the previous outcome before reopening. Unsaved forms are lost on refresh or navigation.

**Reading the figures**

- Planned ticket revenue equals paid seats times the fee. Free seats count toward attendance. Profit equals revenue minus entered costs. Margin is profit divided by revenue. It is undefined when revenue is zero.
- **Test a different attendance** changes paid seats temporarily. Break-even seats round up the budget divided by the fee. Both calculations keep planned costs constant. If meals or materials change with attendance, update the cost lines to revise the plan.
- A free outreach event can have a cash loss. Net cost per target contact divides that shortfall by the target. It does not assign a sales value to a connection.
- Actual spending comes from recorded payments excluding voids. The remaining amount uses the approved limit, even when it is less than the request. Actual profit uses cash collected minus recorded payments.
- Department members share their team’s information, including staff cost lines. Use roles or initials for sensitive staff details. Each department name defines a separate access group. Select the same name for teammates.

## Сургалт, арга хэмжээний төсөв

1. **Сургалт төлөвлөх** товчийг дарж сургалт эсвэл арга хэмжээг сонгоно уу. Бусад зардалд **Шинэ хүсэлт** ашиглана. Жишээ дүнг илгээхээс өмнө бодит тооцоогоор солино.
2. Төлбөртэй болон үнэгүй оролцогчдын тоо, нэг хүний төлбөр, хоногийг оруулна. Багш, ажилтан бүрд тусдаа мөр нэмнэ. Ажилтны нэг өдрийн цагийг ажилласан хоног болон цагийн хөлсөөр үржүүлнэ. Хоолны тоонд багш, ажилтныг оруулах эсэхийг шалгана.
3. **Гадаад аялал** сонгож нислэг, буудлын зардлыг нэмнэ. Валютын нэг нэгж хэдэн төгрөгтэй тэнцэхийг оруулна. Нийт зардлыг төгрөгөөр харуулна.
4. Мөнгөн ашиг, харилцаа холбоо эсвэл хоёуланг сонгоно. Шинэ харилцагчийн тоо, зорилтот түнш, эргэж холбогдох хүн, хугацааг бичнэ. Шинэ холбоог орлогод тооцохгүй.
5. Илгээсэн хүсэлт удирдлагын **Хүсэлт** хэсэгт харагдана. Удирдлага бүтнээр эсвэл хэсэгчлэн батлах, шалтгаан бичиж татгалзах боломжтой. Имэйл, мөнгөн шилжүүлэг автоматаар хийгдэхгүй.
6. Батлагдсан хүсэлтэд **Зардал нэмэх** товчоор төлсөн дүн, хүлээн авагч, огноо, зориулалт болон баримтыг бүртгэнэ. **Дуусгаж тайлагнах** хэсэгт ирсэн хүний тоо, цуглуулсан төлбөр, шинэ харилцагч, үр дүнг оруулна.
7. Ашиг нь орлогоос бүртгэсэн зардлыг хассан дүн. Ашгийн хувийг орлогод харьцуулна. Орлогогүй үед энэ хувийг тооцохгүй. Зардлаа нөхөх хүний тоог нийт зардал тогтмол гэж тооцно. Хүний тоо өөрчлөгдөхөд хоол, материалын тоог дахин шалгана уу.
