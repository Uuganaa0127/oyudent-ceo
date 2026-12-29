# Oyudent CEO 2.3.0 • Mac and Windows

## Start here

Extract the full folder. The host computer needs Python 3.9 or newer with SQLite and SSL, and a current browser. No Python packages, npm setup or paid service are needed to run the software. The app opens in the browser and keeps its records in SQLite on the host.

| Purpose | Mac | Windows |
| --- | --- | --- |
| Try fictional examples | `Demo-Mac.command` | `Demo-Windows.cmd` |
| Use real records on this computer | `Start-Mac.command` | `Start-Windows.cmd` |
| Manage a team offline | `Manager-Mac.command` | `Manager-Windows.cmd` |
| Collect answers from phones on your Wi-Fi | `Survey-LAN-Mac.command` | `Survey-LAN-Windows.cmd` |

**New in 2.3** — [Manager files and staff planning](MANAGER.md) let a manager update a team offline and send the CEO one encrypted file for review. Launch Manager on the manager's computer. Use the normal Start launcher on the CEO computer.

**Employee tools** — [Employees and leave](EMPLOYEES.md), [roster import](ROSTER.md), [timesheet approval](TIMESHEETS.md), [budget upload](BUDGET-IMPORT.md) and [version history](EMPLOYEES.md#compare-and-restore). A pre-upgrade backup is created for existing records. See [upgrade and recovery](EMPLOYEES.md#upgrade-and-recovery).

**Command map and surveys** — Open **Command map** to explore company records and connect personal topics. Use Ctrl+K or ⌘K to find a record. See [SURVEYS.md](SURVEYS.md) to publish a survey with a local QR code and [WORKFLOW.md](WORKFLOW.md) for proposals, projects, meetings and agreements. Survey LAN lets the host use the full dashboard and limits other devices to the survey pages. Stop one mode before opening another.

**Upgrading from Oyudent Budget 1.0 or Oyudent CEO 2.0–2.2** — Stop the old server first. Back up the entire hidden `.oyudent-budget` folder under your home directory. Start this version under the same computer account using the same storage path. Sign in with your existing owner account. New tables are added when you first start. If you see an unexpected account setup screen, stop and check the computer account and data directory before adding records. For a custom folder, reuse the same `--data-dir` option. Keep the database, backups, receipts, payroll exports and model reports in protected storage. The database has no separate app-level file encryption.

**Demo** — Use [port 8733](http://127.0.0.1:8733/) on the host. The demo is isolated from the office database. It signs in to a fictional owner account and discards changes on restart. Never enter real employee or customer data in the demo. Try opening a pending course, reviewing its expected cash profit and contact target, then approving it. Open **Courses & events** and expand a closed course to compare the plan with attendance, revenue, expenses, contacts and customer feedback. NPS combines responses from surveys linked to that budget. Allocations from locked payslips appear separately for the CEO. Record each actual payment only once.

**Live workflow** — See [USER-GUIDE.md](USER-GUIDE.md) for the payroll formulas, the org chart and survey imports. Start with **Departments**, **People & org chart** and **Strategy & goals**. Use **Weekly forecasts** to check participation and blockers. Use **Decisions & reviews** to log decisions, risks, business process assessments and follow-up dates. These notes are CEO-only. Add a shared priority separately when a colleague needs to see a task. Weekly forecasts are entered by each person. The app sends no external reminders. The overview refreshes every minute while visible. Reopen a page or use Refresh for the latest records. Finish editing before changing language, refreshing or leaving a form.

Only the owner sees the payroll register. Salary proration uses paid regular hours divided by scheduled hours. Enter overtime rates and verified tax, employee insurance and other deductions manually. Gross and net calculations round pay components to whole MNT. Review before locking. A locked record cannot be edited in this version. No bank or tax filing action is performed.

**Launcher alternatives** — Open Terminal or a command prompt in the unzipped folder. On macOS use `python3 -I server.py --open`. On Windows use `py -3 -I server.py --open`. Add `--demo --port 8733` for the temporary demo. For office sharing use HTTPS as described below.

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

ZIP файлаа бүрэн задлаад дээрх хүснэгтээс өөрийн компьютерт тохирох файлыг нээнэ. **Demo** нь жишээ мэдээлэлтэй бөгөөд дахин асаахад өөрчлөлт арилна. Бодит мэдээллээ **Start** хувилбарт оруулна уу. Өмнөх Oyudent Budget хувилбарыг хааж, хэрэглэгчийн үндсэн хавтас дахь `.oyudent-budget` хавтсыг бүхэлд нь нөөцөлнө. Ижил компьютер, хэрэглэгчийн эрх, өгөгдлийн байршлаар шинэ хувилбарыг ажиллуулж хуучин эрхээрээ нэвтэрнэ.

**Сургалт, арга хэмжээ** хэсэгт төлөвлөсөн болон бодит ашиг, ирц, харилцагчдын тоо, саналын оноог харьцуулна. Баталсан цалингаас хуваарилсан дүнг захирал тусад нь харна. Нэг зардлыг давхар бүртгэхгүй. **Шийдвэр, үнэлгээ** хэсгийн тэмдэглэл зөвхөн захиралд харагдана. Багт хуваалцах ажлыг стратегийн хэсэгт оруулна. Цалин, бүтэц, санал асуулгын дэлгэрэнгүйг `USER-GUIDE.md` файлаас үзнэ үү.

**Дотоод AI** хэсгээс JSON тайлан татна. Тайланд нэр, цалин, сэтгэгдэл, баримт орохгүй. Үндсэн компьютер дээр дотоод загвар суусан Ollama-г ажиллуулна. Үүлэн үйлчилгээг хаахын тулд Ollama-ийн `OLLAMA_NO_CLOUD=1` тохиргоог хийж, дахин асаана. Тайлангаа сонгож, **Дотоод загвар хайх** товчийг дараад загвар сонгож, асуултаа бичиж **Шинжлэх** товч дарна. Өөр компьютер ашиглавал `local_ollama.py` болон JSON тайлангаа л хуулна. Хариултыг санхүүгийн бүртгэлтэй тулгаж шалгана уу.


## English

**Set up one host computer.** Extract the entire ZIP on the Mac or Windows PC that will hold the records. Install [Python 3.9 or newer](https://www.python.org/downloads/) if needed. Staff only need a browser.

1. Open `Start-Mac.command` or `Start-Windows.cmd`. These launchers allow access only on this computer. If the browser stays closed, visit [the local app](http://127.0.0.1:8732/).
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

## Монгол

**Нэг үндсэн компьютер сонгоно уу.** Бүх бүртгэлийг хадгалах Mac эсвэл Windows компьютер дээр ZIP файлыг бүрэн задална. Шаардлагатай бол [Python 3.9 эсвэл түүнээс шинэ хувилбар](https://www.python.org/downloads/) суулгана. Ажилтнуудад зөвхөн вэб хөтөч хэрэгтэй.

1. `Start-Mac.command` эсвэл `Start-Windows.cmd` файлыг нээнэ. Энэ горимд зөвхөн тухайн компьютерээс хандана. Хөтөч автоматаар нээгдэхгүй бол [аппыг эндээс нээнэ үү](http://127.0.0.1:8732/).
2. Нэр, цахим шуудан, 10-аас доошгүй тэмдэгттэй нууц үгээр удирдлагын эрхээ үүсгэнэ. Нэвтрэх мэдээллээ бусдад бүү дамжуулаарай.
3. Бусад төхөөрөмжөөс хандахын тулд **Ctrl+C** дарж серверийг зогсооно. Үндсэн компьютерийнхээ ижил хэрэглэгчийн эрхээр доорх сүлжээний горимоос сонгон дахин асаана.
4. **Departments** хэсэгт ажилтны хэлтэс, цахим шуудангийн хаягийг оруулна. Серверийн сүлжээний хаяг болон 7 хоногийн хүчинтэй нэг удаагийн кодыг тухайн ажилтанд хувийн сувгаар илгээнэ. Ажилтан урилга авсан хаяг, код, нэр, өөрийн нууц үгээр бүртгүүлнэ. Ажилтан өөрийн хэлтсийн төсөв, компанийн стратеги, зорилт болон ажилтнуудын танилцуулгыг харна.
5. Ажилтны илгээсэн төсвийн хүсэлтийг та батлах эсвэл татгалзах боломжтой. Баталсны дараа ажилтан төлбөр бүрийн дүн, зориулалтыг бүртгэж, шаардлагатай бол баримт хавсаргана. Бодит зарцуулалтыг эдгээр бүртгэлээс тооцно.

**Байгууллагын дотоод сүлжээ**

- **Бодит мэдээлэлд HTTPS ашиглана.** Мэдээллийн технологийн ажилтнаас серверийн итгэмжлэгдсэн гэрчилгээ, хувийн түлхүүр авна. Дээрх командын `CERT_PATH`, `KEY_PATH`, `HOST_NAME` хэсэгт файлуудын зам болон гэрчилгээнд тохирох серверийн нэрийг оруулаад задалсан хавтас дотроос ажиллуулна. Windows дээр `python3`-ын оронд `py -3` хэрэглэнэ.
- **Зөвхөн туршилтад** `Office-LAN-Mac.command` эсвэл `Office-LAN-Windows.cmd` файлыг нээж баталгаажуулна. Энэ горимд ижил өгөгдлийн санд бүх сүлжээний холболтоор хандах боломжтой бөгөөд HTTP нь мэдээллийг шифрлэхгүй. Итгэмжлэгдсэн дотоод сүлжээнд зөвхөн туршилтын бүртгэл, мэдээлэл ашиглана.

Ажилтнууд серверийн цонхонд гарсан сүлжээний хаягаар хандана. Үндсэн компьютерийг унтуулахгүй, серверийн цонхыг нээлттэй байлгана. TCP 8732 портыг зөвхөн дотоод сүлжээнд зөвшөөрч, интернэтэд бүү нээгээрэй. Нөөцлөхдөө серверийг зогсоож, үндсэн компьютерийн хэрэглэгчийн хавтас дахь `.oyudent-budget` хавтсыг бүтнээр нь хамгаалалттай газар хуулна.

## Reviewing a course or event

1. Use **Plan a course**, then select **Course** or **Event**. Use **New request** for other purchases. **Try an example** pre-fills a fictional two-day course. Replace its figures before submitting.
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
