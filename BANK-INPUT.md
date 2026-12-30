# Bank expense inputs

Open **Finance → Bank slips** in the CEO workspace. Use a bank statement for multiple transactions. A photographed slip or pasted receipt is best for a single transaction.

## Review, save and inspect

1. Pick **Upload slips** to select up to ten files, 15 MB combined. JPG, PNG and PDF files can be up to 3 MB each. Only the first four PDF pages are processed. [See the local reader requirements](SLIP-READER.md). **Paste text** and **Enter manually** are also available.
2. Check the date, payee, description, category and MNT amount for each row. Enter the company if you want to filter by company later. Use a distinct bank reference for genuinely separate repeat payments. The app checks for matching file rows, bank references and repeated payment details.
3. Select only the outgoing expenses you want to keep. **Select detected payments on page** selects rows with a recognized outgoing direction and complete payment details on that page. Check every page before choosing **Confirm selected expenses**. Unchecked rows will be discarded.
4. The expense list opens on the latest imported month. Select a category to narrow the list. Select a payee to review, edit or void the entry. Voided entries stay in history and are excluded from totals. CSV exports the filtered list.
5. **Expense map** opens the same month in **Home → Command map → Finance → Bank expenses**. Select a category for the payment breakdown and a payment for details. The comparison table includes last month’s amounts. Change the month above the diagram to see a different period.

Only the CEO workspace can open bank records. The app keeps the confirmed data, local revision history and a file checksum for detecting duplicates. It discards the raw upload and extracted text after review. The reader does not send documents to a cloud service. Bank activity is a separate view of transactions. An expense can also appear in payroll, a course budget or a monthly task. Do not add these totals together without checking for overlap.

## Statement layout

Use a UTF-8 CSV or TSV file, or an XLSX workbook with values on the first visible worksheet. The spreadsheet reader accepts up to 2 MB, 1,500 rows including the header and 60 columns. Remove formulas and external links. Name the relevant columns. Extra balance and account-number columns are ignored.

| Date | Payee | Description | Debit | Credit | Reference |
| --- | --- | --- | ---: | ---: | --- |
| 2026-12-20 | Example Office | Rent | 500000 | | DEMO-100 |
| 2026-12-21 | Example Buyer | Deposit | | 40000 | DEMO-101 |

Only the first row is proposed as an expense. Mongolian headings include **Огноо**, **Хүлээн авагч**, **Гүйлгээний утга**, **Зарлага**, **Орлого** and **Гүйлгээний дугаар**. A signed **Amount** column also works. Negative values indicate outgoing payments. An unsigned amount without a clear direction needs review.

## Reviewing a slip

Check each proposed date, amount, payee and category against the original. The parser looks for labelled fields in English or Mongolian. Incomplete dates stay blank. With the year last, dates use day, month, year. The parser accepts whole MNT and zero decimals, including **1,250,000.00** and **1 250 000,00**. It leaves amounts with nonzero fractional currency, unclear separators or unsupported currencies for manual review. It does not perform currency conversion. A separately labelled fee or account balance is never added to the main amount.

Categories come from keywords in the payment description, then the payee. Correct the suggestion before saving. Exclude transfers between your own accounts. Repeated references on the same date are compared during preview. If a bank reuses references or several payments look identical, verify the originals and enter missing items with distinct references when available. Review duplicates again at confirmation.

A preview alone does not record a payment. Confirmed items appear in the bank expense list. Payroll, approved budgets and existing expense records remain separate. When an item was entered by mistake, void it with a reason to keep its history.

## Банкны зарлага оруулах

**Санхүү → Банкны баримт** хэсэгт дансны хуулга эсвэл нэг гүйлгээний баримт оруулна. Огноо, хүлээн авагч, гүйлгээний утга, зарлага, орлого, гүйлгээний дугаар гэсэн багана ашиглаж болно. Орлогыг зарлагад тооцохгүй.

Огноо, дүн, хүлээн авагч, ангиллыг эх баримттай тулгаарай. Тодорхойгүй дүн, гүйлгээний чиглэлийг гараар шалгана. Өөрийн данс хоорондын шилжүүлгийг хасна. Зөвхөн шалгаж баталсан зарлага жагсаалтад нэмэгдэнэ. Цалин болон батлагдсан төсөвт автоматаар өөрчлөлт орохгүй.
