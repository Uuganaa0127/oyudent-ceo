# Manager files and employee planning

Use the same release on both computers. Each computer needs Python 3.9 or later with SQLite and SSL, plus a current browser. No shared network or cloud service is needed. The CEO controls the master copy. The manager works offline in a separate database.

## 1. CEO creates a team file

1. Open `Protected-Mac.command` or `Protected-Windows.cmd`. Sign in and open **Manager files**.
2. Enter the manager's name. Choose an existing department, **+ New department** for a new team, or **All departments**. The last option shares records across the company.
3. Leave **Include pay rates** off unless the manager needs to see and propose changes to salary and overtime rates. The pay basis and expected monthly hours are always shared.
4. Select **Prepare team file**, review the scope and choose **Download team file**. Save the code before closing. Give the manager the encrypted `.oyudent` file and send the code separately. Each download gets its own code. Verify the recipient directly.
5. Arrange for the return and import before the 90-day expiration shown in the app. Issue an individual file per manager. Never give anyone your CEO password or the CEO data folder.

## 2. Manager prepares the records

1. On the manager computer, open `Manager-Mac.command` or `Manager-Windows.cmd`. Create a separate local account the first time. If a launcher cannot open, run `python3 -I server.py --manager --open` on Mac or `py -3 -I server.py --manager --open` on Windows from the extracted folder.
2. In **Manager files**, select the CEO's file and enter its code. Select **Review team file** and **Load team file** after checking the department and manager.
3. Open a page below. Save work on the manager computer as you go.

| Page | Work you can do |
| --- | --- |
| [Employees](EMPLOYEES.md) | Add new employees, [import a roster](ROSTER.md), update contracts and titles, and request leave. Existing names and departments stay fixed. Use zero rates for a roster if rates are excluded. |
| Staff planner | Schedule shifts with breaks, track training, onboarding, check-ins and certificates. Check upcoming deadlines and expiring certificates. Export a filtered CSV. Split overnight shifts across dates. |
| [Timesheets](TIMESHEETS.md) | Enter or upload hours worked. Approved hours can feed a payroll draft after CEO review. Scheduled shifts never change pay automatically. |
| [Upload budget](BUDGET-IMPORT.md) | Enter expense lines manually or upload a spreadsheet. Review totals in MNT and save the request for export. |
| Budgets & spending | Open an approved budget, record the amount, payee and purpose, and attach a new receipt if available. |

4. Return to **Manager files** and choose **Export all data**. This saves one encrypted file containing the full assigned team records and newly attached receipts. Check that the download completed, save the new code and give both to the CEO separately. Nothing is sent automatically. Keep the working copy until the CEO confirms the import.

## 3. CEO checks what changed

1. On the original CEO installation, open **Manager files**, choose the manager's return file, enter its code and select **Review changes**. Previewing leaves business records unchanged.
2. Search by person or department, filter by type, and expand a row to see **Current** and **Incoming** values. Check receipt downloads and the selected MNT totals for requests and actual spending separately.
3. Select individual changes or **Select eligible matches**. Selecting work for a new hire includes the employee record. The confirmation lists the selected rows across all pages and filters. Choose **Apply selected** and confirm.
4. Review new budgets, leave requests and timesheets through their normal approval pages. **Selected expenses post immediately to approved budgets.** New hires without pay rates need the CEO to enter rates before preparing payroll.
5. Check **Import history** for the last 100 batches. Open **Version history** to inspect individual records. Send a fresh team file when the manager needs current decisions or a returned timesheet.

| Review result | What happens |
| --- | --- |
| New or changed | You decide what to apply. Anything unselected stays as it was. |
| Conflict | The row is blocked. Check the reason, keep the local record or reconcile manually, then issue a current team file. |
| Already imported | Reopening the same file does not duplicate records or charges. Use the newest export if a later batch has been imported. |
| Unchanged or missing | Your records stay in place, including decisions made after you sent the team file. The import never deletes them. |

## Protect both copies

- The package contains active staff in scope, current timesheets and leave, planner records, budgets and spending details. Planner notes, leave notes, budget comments and line prices are visible within that scope. Keep private information out of shared fields.
- Credentials, CEO employee notes, payslips, unrelated company modules and previous receipt files stay with the CEO. If pay rates are excluded, importing an edit preserves the CEO's existing rates.
- Protect the devices, downloads and backups. The transfer file is encrypted. The local SQLite folders `~/.oyudent-budget` and `~/.oyudent-manager` have no separate app-level encryption. Use separate computer accounts for different managers. A file and its code together grant access to the contents. The manager name labels the assignment and does not verify who sent the file.
- The manager runs locally on port 8734. Use the app on the host computer or over HTTPS for file exchange. A team file is limited to 15,000 records and 22 MiB before encryption, including encoded receipts. Each receipt can be up to 3 MiB. If near the limit, export and import the current work before continuing with a fresh or smaller team.
- **Revoke** blocks future imports for a team file. It cannot erase a manager's offline copy. Expired files are also blocked. Finish each exchange before the deadline. If an assignment has already expired, keep the old workspace for reference and reconcile outstanding work with the CEO before clearing it.
- After confirming the CEO has received and applied the work, use **Start with a new team file** → **Clear workspace** on the manager computer. Type the assigned manager name to confirm. Clearing removes that local working set, keeps the manager login and leaves the CEO database untouched. Only clear it when no records are still needed. Load the next team file.

## Монгол заавар

1. **Захирал** өөрийн компьютер дээр `Protected-Mac.command` эсвэл `Protected-Windows.cmd` файлыг нээнэ. **Менежерийн файл** хэсэгт менежерийн нэрийг бичиж, нэг хэлтэс эсвэл бүх хэлтсийг сонгоно. Цалингийн тарифыг зөвхөн шаардлагатай үед оруулна.
2. **Багийн файл бэлтгэх** → **Багийн файл татах** товчийг дарна. Шифрлэсэн `.oyudent` файл болон кодыг тусдаа сувгаар дамжуулна. Захирлын нууц үгийг өгөх шаардлагагүй.
3. **Менежер** өөрийн компьютер дээр `Manager-Mac.command` эсвэл `Manager-Windows.cmd` файлыг нээж тусдаа эрх үүсгэнэ. Файл болон кодыг оруулж **Багийн файл шалгах** → **Багийн файл нээх** товчийг дарна.
4. Ажилтны мэдээлэл, чөлөө, цагийн бүртгэл, ээлж, сургалт, гэрчилгээний хугацаа, төсөв, зарцуулалт, баримтыг бүртгэнэ. Ажлаа дуусмагц **Менежерийн файл** → **Бүх мэдээллийг экспортлох** товчийг дарна. Буцаах файл болон шинэ кодыг захиралд тусад нь өгнө.
5. **Захирал** буцаасан файл болон кодыг оруулж **Өөрчлөлт хянах** товчийг дарна. Мөр бүрийг нээж хуучин болон шинэ утгыг харьцуулна. Хэрэгтэй мөрөө сонгоод **Сонгосныг оруулах** товчийг дарж баталгаажуулна. Зөрчилтэй мөрийг оруулахгүй. Файлд байхгүй бүртгэлийг устгахгүй.
6. Шинэ төсөв, чөлөө, цагийн бүртгэлийг тусад нь батална. Сонгосон зарлага батлагдсан төсөвт шууд бүртгэгдэнэ. **Импортын түүх** хэсгээс оруулсан өөрчлөлтөө шалгана.
7. Файл үүссэнээс хойш 90 хоногийн дотор импортоо дуусгана. Захирал өөрчлөлтөө оруулснаа баталгаажуулсны дараа л менежер хуучин ажлын хуулбараа цэвэрлэж, шинэ файл нээнэ.
