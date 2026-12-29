# Employees and version history

## First setup

Use **Demo** to try the workflow with fictional data. For real records, open **Start** on the host and sign in as CEO. Use [office HTTPS](START-HERE.md#english) to connect staff computers. In Survey LAN mode only the host can reach the employee tools.

| Task | Where to start |
| --- | --- |
| Add HR information for existing employees | **Employees → Set up** beside their current account |
| Add a new employee without a login | **Employees → Add employee** |
| Import multiple new hires | **Employees → Import roster → CSV template** |
| Link a new employee to a login | **Employees → View → Create invitation** |
| Employee submits hours | **Timesheets → New timesheet** |
| Employee requests leave | **My work → Request leave** |
| CEO reviews leave | **Employees → Leave requests** |
| Upload expenses for a planned course or another project | **Upload budget → CSV template** |
| Check previous settings | **Employees → View → History** |

The CEO can assign an employee code, private job title, contract type, start and end dates, hourly rate or monthly salary, scheduled hours, overtime rate and notes. Set a rate of zero if undecided. Confirm the actual schedule and rates for each pay period. The organization chart has a separate shared job title and reporting line. A contract end date flags the record for review without automatically revoking access.

Use a unique code for each employee. Use **Set up** for an existing account or previous payroll-only worker to keep the same identity. The directory export omits pay amounts and private notes. Use the contract filter to find expired contracts or contracts ending in the next 30 days.

A new private record can be used immediately for hours and payroll. To let the person sign in, open that record and issue a single-use invitation. Check the address carefully. Give the code and office address privately to the intended employee. They choose **Use an invitation code** and supply their email, code, name and new password. The account takes its name and department from the linked record and retains existing time entries. No email is sent automatically. Use **Departments** to revoke a pending invitation or disable an existing account. In the HR editor, the active switch applies to employees without an account or active invitation.

## Monthly review

1. Download a [timesheet template](TIMESHEETS.md) and replace the example with actual work dates and decimal hours. Each employee can submit their own sheet. The CEO can also enter or upload hours for any active worker. Split hours across approved or closed department budgets as needed.
2. Check the breakdown, then approve it or return it with an explanation. Returned sheets can be corrected and resubmitted. Approved sheets are locked.
3. Choose **Review in payroll**. Confirm the employee, month, normal hours, overtime and rates. Linked hours must match the approved sheet. Regular hours on course and event rows suggest private allocations. Review allocations before saving. They do not add expenses to a shared budget.
4. Enter verified bonuses and deductions. Save a draft, review the totals, then lock the payslip when ready. A manual payroll entry is also possible. Only the CEO can view payroll. No money is transferred and no tax filings are made.
5. Use [Upload budget](BUDGET-IMPORT.md) to submit an itemized spending plan separately. Actual spending and receipts stay in **Spending & results**. Avoid counting the same cost twice.

Leave dates are inclusive. Overlapping pending or approved requests are blocked. The employee can cancel a pending request. The CEO can reject with a reason or cancel approved leave. Leave is tracked separately from paid hours, so reconcile the timesheet before approval. Keep health details out of notes.

## Compare and restore

Open **Version history** as the CEO. Select a record type and choose a saved event. Compare the values with the preceding version or the current version. **Only this record** narrows the list. Older employee records offer **Review restore** followed by **Confirm restore**. This writes a new version of the contract, title, code, pay defaults and notes. Identity, department, active status, issued invitations, access, hours and previously calculated pay stay unchanged. Refresh if another edit was made during review.

The history covers employee records, leave, hours, payroll, budgets, project activity and goals. Older data begins with a starting snapshot when upgraded. Earlier changes cannot be reconstructed. Budget decisions and locked pay records are view-only here. A deleted payroll draft remains visible in CEO history. These local snapshots are not a substitute for a separate backup.

## Upgrade and recovery

Stop the old server with Ctrl+C. Copy the whole hidden `.oyudent-budget` folder in your home directory to protected storage. Extract the new software into a different folder. Start it as the same computer user, reusing the same `--data-dir` if customized. Verify your account, requests and pay register after sign-in.

On first upgrade of a populated database, the app writes a verified SQLite copy under `backups` in the data directory before updating the schema. Backups contain the complete private database, including old sessions and receipt files. Protect them like the original. Keep these files outside the code folder and GitHub.

To inspect an old backup without replacing current records, copy the backup to a new private directory as `oyudent.sqlite3`. Use the matching prior software and start it locally with `python3 -I server.py --data-dir "/path/to/new-directory" --port 8740 --open` or `py -3 -I server.py --data-dir "C:\\Private\\Recovery" --port 8740 --open`. Check the records before deciding whether to switch data directories. Later changes are absent from an old backup.

## Монгол заавар

**Ажилтны бүртгэл** хэсэгт одоо байгаа ажилтныг **Тохируулах** товчоор бүртгэнэ. Олон шинэ ажилтан нэмэх бол [жагсаалт оруулах](ROSTER.md) зааврыг үзнэ үү. Ажилтны код, гэрээний хугацаа, сарын цалин эсвэл цагийн хөлс, илүү цагийн тарифыг захирал тохируулна. Ажилтан нэвтрэх шаардлагатай бол тухайн бүртгэлээс урилга үүсгэнэ.

Ажилтан **Миний ажил** хэсгээс чөлөө хүснэ. [Цагийн бүртгэл](TIMESHEETS.md) хэсэгт сарын цагийг файл эсвэл гараар оруулж батлуулахаар илгээнэ. Баталсан цагийг цалингийн ноорогт ашиглаж, суутгал болон хуваарилалтыг шалгаад цалинг тусад нь батална. Чөлөө нь цалинд автоматаар нөлөөлөхгүй. [Төсөв оруулах](BUDGET-IMPORT.md) хэсэгт зардлын задаргаагаа урьдчилан шалгаж, захиралд илгээнэ.

**Хувилбарын түүх** хэсгээс өмнөх өөрчлөлтүүдийг харьцуулна. Ажилтны өмнөх тохиргоог сэргээхэд шинэ хувилбар үүснэ. Нэвтрэх эрх болон баталсан цалин өөрчлөгдөхгүй. Шинэчлэхээс өмнө серверээ зогсоож, `.oyudent-budget` хавтсаа бүхэлд нь нөөцлөөрэй.
