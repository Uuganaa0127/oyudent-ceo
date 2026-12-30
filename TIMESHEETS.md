# Timesheets / Цагийн бүртгэл

## Workers on the same Wi-Fi

1. Open **Salary → Timesheets → Worker access** on the owner computer. Select an employee with an employee code. Enter four digits and click **Save PIN**. Give the PIN to the worker privately. Leading zeros are valid. The PIN stays in effect after restarting the app.
2. Choose your trusted office network and select **Start worker access**. Keep the app open. Live uses unencrypted HTTP on port 8741. Keep the address private and use a PIN dedicated to these timesheets. Give employees the shared address or show the selected employee their QR. The QR fills in their employee code. They type their PIN.
3. Workers open **Review & edit** to correct times, the client, meal eligibility for home days or total other-branch days. They enter a reason and select **Compare changes → Send request**. Attendance and salary stay unchanged pending approval.
4. The owner opens **Change requests → Compare** to see both versions and the effect on linked draft pay. **Approve** saves a new approved timesheet version and recalculates linked draft pay. **Reject** requires a reply. Workers can see the result and submit another request. Manual payroll stays separate. Locked months are read-only.
5. **Other branch days** accepts the monthly total without dates or times. Include any individually marked branch dates in this number. A total of 3 with one dated branch record counts 3 days. No local hours, salary or meals are added.

**Change PIN** and **Remove PIN** both sign the worker out. **Stop access for all** ends all sessions and keeps PINs for next time. Only one device per employee can be signed in at a time. Sessions expire after eight hours. Five failed attempts for the same employee in ten minutes temporarily block sign-in. After an upgrade, stop sharing on the old server when employees have saved their work. Start sharing in the updated window.

## Ажилтны цагийн засвар

**Цалин → Цагийн бүртгэл → Ажилтны хандалт** хэсэгт оффисын дотоод сүлжээгээ сонгоно. Ажилтнаа сонгож 4 оронтой ПИН оруулаад **ПИН хадгалах** товчийг дарна. Ажилтан код, ПИН-ээрээ нэвтэрнэ. QR нь зөвхөн ажилтны кодыг бөглөнө. ПИН солих эсвэл устгахад өмнөх нэвтрэлт дуусна. Ажилтан цаг, харилцагч болон бусад салбарт ажилласан өдрийн тоог засах хүсэлт илгээж болно. **Өөрчлөлт харьцуулах → Хүсэлт илгээх** товчоор шалтгаанаа илгээнэ. Захирал эх бүртгэл, хүсэлт, цалингийн зөрүүг харьцуулж батлах эсвэл тайлбартайгаар татгалзана. Цалин баталж түгжсэн сард засвар хийхгүй.

## Record hours

1. Open **Timesheets → New timesheet** and choose the month. The CEO can select an employee, including someone without a login. Employees can only submit and view their own hours.
2. Enter rows manually or use **CSV template** to prepare a file. Replace the example row. Use **Choose file** to import an XLSX, UTF-8 CSV or TSV file up to 2 MB. The importer reads values locally. Remove formulas before importing. Selecting a valid file replaces the rows in the editor.
3. Check the name, month, total regular hours, overtime and daily work in the preview. Choose **Back to editing** to adjust entries or **Submit for approval** to save them. Closing or leaving the editor discards unsubmitted edits. The database retains the submitted values and revision history. The original file stays on your device.

| Column | Format |
| --- | --- |
| `date` | Required. Use YYYY-MM-DD in the selected month. |
| `hours` | Required. Enter regular hours only. Use 0 for overtime-only days. |
| `overtime` | Optional additional hours. An empty cell counts as 0. |
| `client` | Optional client or company name up to 120 characters. The column can also be named `Харилцагч`. Keep clinical information out. |
| `note` | Optional work description up to 500 characters. Keep patient details out. |
| `budgetId` | Optional. Copy the ID under **Budget IDs for spreadsheets** or select a budget in the editor. |

Use decimal hours up to two decimal places. For example, 7 hours and 30 minutes is 7.5. A month supports up to 124 work entries or a positive branch-day count on its own. Use one entry per date, budget and client. Different clients can share a workday and budget. Split the hours between the clients without overlapping clock times. Each date counts once for attendance and meal eligibility. If a client is entered, it appears on the attendance page of the salary workbook. Total daily hours cannot exceed 24. A budget must be approved or closed and in the employee's department. Linking it here records work context. It creates no spending entry.

## Monthly attendance from a time clock

1. Open **Salary → Attendance import**. Use **Choose file** for a UTF-8 or UTF-16 `.dat`, `.txt` or `.tsv` file up to 8 MB, or choose **Paste text**. Each line needs an employee ID and `YYYY-MM-DD HH:MM:SS`, optionally followed by device flags.
2. Enter the scheduled workdays and hours per day for this month here or in **Salary → Payroll**. Check the matches to employee codes. For any missing match, choose an employee or **Add employee**. After submission, this browser remembers the match for files with the same terminal prefix before `_attlog`. Check the name each month.
3. Review same-day shifts. Scans within 60 seconds of the first scan in a group count once. You can inspect the original seconds. The timesheet uses `HH:MM`. Adjust the 30-minute break as needed and enter any overtime manually.
4. Verify flagged days and select **Checked**. A missing or invalid time must be corrected before confirmation. Editing the shift resets its check. **Skip day** excludes that date. Hours beyond the schedule use the regular rate unless you assign them to overtime.
5. Choose **Add home day** for someone who worked remotely. Select the person and a date without another entry. Enter regular hours after breaks and any additional overtime. The meal checkbox starts on. Clear it to exclude the meal for that date. This works for an employee with no scans that month, too.
6. **Add branch day** counts a date paid at another branch as a worked day with no pay or meal allowance here. For a date that already has clock scans, select **Other branch** on the row. Clearing it restores those scans. The scheduled workdays you entered stay unchanged.
7. Review all matched salaries in **Salary preview**. **Pay settings** opens the employee's salary and tax details. If you paid an advance by hand, tick **Already paid** and verify the amount and date. Uncheck it to cancel the proposed deduction. Correct previously recorded payments in **Monthly to-do**.
8. **Review drafts → Approve & save drafts** approves the listed timesheets and creates editable payroll drafts. It records any checked payments without sending money. Unresolved employees stay in review. Uploading the same month again cannot duplicate a payslip. To submit one timesheet separately instead, use **Timesheet only → Submit for approval**.

Keep the original file. The raw log and unsubmitted edits stay in this tab's memory until you reload or close it. Importing again cannot overwrite an existing timesheet. Correct returned sheets in **Timesheets**.

## Review and correct

Select an entry to inspect its daily breakdown. The CEO can approve the hours or return them with a reason. On a returned sheet, choose **Correct and resubmit**. A month has one sheet per employee. **Version history** shows prior submissions, reviewers and reasons. Choose **CSV** to export the selected version. **Export register CSV** downloads totals for the filtered list.

Approval locks the sheet permanently. Check the employee and month before approving. The CEO can then choose **Review in payroll** to prepare pay separately. Review rates, overtime, allocations and deductions before locking the payslip. Approval by itself makes no payment.

## Монгол заавар

1. **Цагийн бүртгэл → Шинэ бүртгэл** хэсэгт сараа сонгоно. Ажилтан зөвхөн өөрийн цагаа бүртгэнэ. Захирал нэвтрэх эрхгүй ажилтны цагийг ч оруулж болно.
2. Мөр нэмж гараар оруулах эсвэл **CSV загвар** татаж жишээ мөрийг солино. **Файл сонгох** товчоор 2 МБ хүртэлх XLSX, UTF-8 CSV эсвэл TSV файл оруулна. Томьёог утгаар солино. Файл оруулахад засварлаж буй мөрүүд солигдоно.
3. Огноог ЖЖЖЖ-СС-ӨӨ хэлбэрээр бичнэ. Үндсэн болон илүү цагийг ялгаж, 7 цаг 30 минутыг 7.5 гэж оруулна. Нэг өдөр ижил төсөвт ажилласан цагийг нэг мөрөнд нэгтгэнэ. Өдрийн нийлбэр 24 цагаас хэтрэхгүй. Сард 124 хүртэл мөр оруулна. Төсөв заавал холбох шаардлагагүй.
4. Нэр, сар, цагийн нийлбэрээ шалгаад **Батлуулахаар илгээх** товчийг дарна. Илгээгээгүй мөрүүд хадгалагдахгүй. Буцаасан бүртгэлийг **Засаад дахин илгээх** товчоор засна. Өмнөх бүртгэлүүдийг **Өөрчлөлтийн түүх** хэсгээс харна.
5. Захирал тайлбартай буцаах эсвэл батална. Баталсан цаг түгжигдэх тул сайтар шалгана уу. Цалинг тусад нь бодож шалгана. Цаг батлахад мөнгө шилжихгүй.

### Төхөөрөмжөөс сарын ирц оруулах

1. **Хүний нөөц → Ирц оруулах** хэсэгт **Файл сонгох** товчоор 8 МБ хүртэлх UTF-8 эсвэл UTF-16 кодчилолтой `.dat`, `.txt`, `.tsv` файл оруулна. Эсвэл текстээ хуулж тавина. Мөр бүрд ажилтны дугаар, `YYYY-MM-DD HH:MM:SS` хэлбэрийн огноо, цаг байна. Араас нь төхөөрөмжийн нэмэлт кодууд байж болно.
2. Сар болон төхөөрөмжид бүртгэлтэй дугаарыг сонгоно. Дугаарыг тухайн ажилтантай холбох эсвэл **Ажилтан нэмэх** товчийг дарна. Илгээсний дараа энэ хөтөч файлын нэрийн `_attlog`-оос өмнөх хэсэг ижил бол холбоосыг санана. Сар бүр нэрийг шалгаарай.
3. Нэг өдөрт эхэлж дууссан ээлжийн цагийг шалгана. Эхний уншилтаас хойш 60 секундын дотор давтан уншуулсныг нэг удаад тооцно. Эх цагийг секундтэй нь харж болно. Цагийн бүртгэлд `HH:MM` хэлбэрээр оруулна. Шаардлагатай бол 30 минутын завсарлагыг өөрчилнө. Илүү цагийг гараар оруулна.
4. Анхааруулгатай өдрийн цагийг нягталж, шаардлагатай бол засаад шалгаснаа тэмдэглэх эсвэл тухайн өдрийг алгасахаар сонгоно. Ажилтан тус бүрд **Бүртгэл шалгах → Батлуулахаар илгээх** товчийг дарна.

Эх файлаа хадгалаарай. Хөтчийн энэ табыг дахин ачаалах эсвэл хаахад эх өгөгдөл болон илгээгээгүй засварууд арилна. Дахин файл оруулахад өмнөх бүртгэл солигдохгүй. Буцаасан бүртгэлийг **Цагийн бүртгэл** хэсэгт засна.
