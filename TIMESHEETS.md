# Timesheets / Цагийн бүртгэл

## Record hours

1. Open **Timesheets → New timesheet** and choose the month. The CEO can select an employee, including someone without a login. Employees can only submit and view their own hours.
2. Enter rows manually or use **CSV template** to prepare a file. Replace the example row. Use **Choose file** to import an XLSX, UTF-8 CSV or TSV file up to 2 MB. The importer reads values locally. Remove formulas before importing. Selecting a valid file replaces the rows in the editor.
3. Check the name, month, total regular hours, overtime and daily work in the preview. Choose **Back to editing** to adjust entries or **Submit for approval** to save them. Closing or leaving the editor discards unsubmitted edits. The database retains the submitted values and revision history. The original file stays on your device.

| Column | Format |
| --- | --- |
| `date` | Required. Use YYYY-MM-DD in the selected month. |
| `hours` | Required. Enter regular hours only. Use 0 for overtime-only days. |
| `overtime` | Optional additional hours. An empty cell counts as 0. |
| `note` | Optional work description up to 500 characters. Keep patient details out. |
| `budgetId` | Optional. Copy the ID under **Budget IDs for spreadsheets** or select a budget in the editor. |

Use decimal hours up to two decimal places. For example, 7 hours and 30 minutes is 7.5. A month supports 1–124 entries. Combine entries for the same date and budget into one row. Split the day across different budgets when needed. Total daily hours cannot exceed 24. A budget must be approved or closed and in the employee's department. Linking it here records work context. It creates no spending entry.

## Review and correct

Select an entry to inspect its daily breakdown. The CEO can approve the hours or return them with a reason. On a returned sheet, choose **Correct and resubmit**. A month has one sheet per employee. **Version history** shows prior submissions, reviewers and reasons. Choose **CSV** to export the selected version. **Export register CSV** downloads totals for the filtered list.

Approval locks the sheet permanently. Check the employee and month before approving. The CEO can then choose **Review in payroll** to prepare pay separately. Review rates, overtime, allocations and deductions before locking the payslip. Approval by itself makes no payment.

## Монгол заавар

1. **Цагийн бүртгэл → Шинэ бүртгэл** хэсэгт сараа сонгоно. Ажилтан зөвхөн өөрийн цагаа бүртгэнэ. Захирал нэвтрэх эрхгүй ажилтны цагийг ч оруулж болно.
2. Мөр нэмж гараар оруулах эсвэл **CSV загвар** татаж жишээ мөрийг солино. **Файл сонгох** товчоор 2 МБ хүртэлх XLSX, UTF-8 CSV эсвэл TSV файл оруулна. Томьёог утгаар солино. Файл оруулахад засварлаж буй мөрүүд солигдоно.
3. Огноог ЖЖЖЖ-СС-ӨӨ хэлбэрээр бичнэ. Үндсэн болон илүү цагийг ялгаж, 7 цаг 30 минутыг 7.5 гэж оруулна. Нэг өдөр ижил төсөвт ажилласан цагийг нэг мөрөнд нэгтгэнэ. Өдрийн нийлбэр 24 цагаас хэтрэхгүй. Сард 124 хүртэл мөр оруулна. Төсөв заавал холбох шаардлагагүй.
4. Нэр, сар, цагийн нийлбэрээ шалгаад **Батлуулахаар илгээх** товчийг дарна. Илгээгээгүй мөрүүд хадгалагдахгүй. Буцаасан бүртгэлийг **Засаад дахин илгээх** товчоор засна. Өмнөх бүртгэлүүдийг **Өөрчлөлтийн түүх** хэсгээс харна.
5. Захирал тайлбартай буцаах эсвэл батална. Баталсан цаг түгжигдэх тул сайтар шалгана уу. Цалинг тусад нь бодож шалгана. Цаг батлахад мөнгө шилжихгүй.
