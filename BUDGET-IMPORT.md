# Import a budget / Төсөв импортлох

## Send a budget for approval

1. Sign in under your own department. Open **Upload budget** and download the CSV template. Replace the sample expenses with your own. Each file creates one request. A CEO can select another department.
2. Choose an Excel file in XLSX format or a UTF-8 CSV or TSV file, up to 2 MB. For Excel, put the budget on the first visible worksheet. Use values only. Remove formulas, subtotal rows and external links. Save numbers without thousands separators and use a decimal point.
3. Enter the title, planned date, purpose and expected benefit. For courses and events, add attendance, the fee per paying participant and duration. For new connections, add a target and follow-up plan.
4. Select **Preview budget**. Check each expense and its MNT total, then check the projected revenue and margin where applicable. If errors appear, fix the indicated rows and choose the corrected file. A preview creates no budget.
5. Select **Submit for approval**. The request opens under **Budget requests** with a pending status. The CEO reviews it separately. Only approved budgets can receive actual expenses and receipts.

**Import history** links to each imported request in the departments you can access. The app stores the validated expenses and input format. It discards the original upload and its filename. Retrying an identical import returns the existing request, including when the file is renamed or the rows are reordered. The check applies to spreadsheet imports with matching request details. Check for prior manually entered budgets and repeated lines within a file before submitting.

## Expense columns

Include 1 to 60 expenses. Use the following headings in any order.

| Heading | Монгол | What to enter |
| --- | --- | --- |
| category | Ангилал | A category listed below |
| name | Нэр | Specific item or role |
| qty | Тоо хэмжээ | Positive units, people or hours |
| factor | Үржүүлэгч | Optional multiplier for hours, days or nights. Defaults to 1 |
| price | Нэгж үнэ | Nonnegative unit price in the selected currency |
| currency | Валют | MNT by default. Also supports USD, EUR, CNY, JPY and KRW |
| fx | Ханш | MNT per foreign currency unit. Required for foreign currencies. Use 1 or leave blank for MNT |

Category values include teacher (багш), staff (ажилтан), food (хоол), flight (нислэг), hotel (зочид буудал), materials (материал), venue (танхим), transport (тээвэр) and other (бусад). Either language works. Use up to two decimal places for quantity, factor and price, and four for exchange rates. The server rounds each line to whole MNT before adding the totals.

For example, two assistants working eight hours each at ₮25,000 per hour cost ₮400,000.

```csv
category,name,qty,factor,price,currency,fx
staff,Assistants,2,8,25000,MNT,1
```

## Төсвийн хүсэлт илгээх

1. **Төсөв оруулах** хэсэгт **CSV загвар** татна. Жишээ зардлын мөрүүдийг өөрийн 1–60 мөр зардлаар солино. Excel файлын эхний харагдах хуудсыг ашиглана. Томьёог утгаар сольж, дүнгийн мөрүүдийг хасна.
2. 2 МБ хүртэлх XLSX, UTF-8 CSV эсвэл TSV файлаа сонгоно. Нэг файл нэг хүсэлт болно. Бутархай тоог цэгээр бичиж, мянгатын таслал ашиглахгүй. Валютын ханшийг тухайн валютын нэгжид ногдох төгрөгөөр оруулна.
3. Хүсэлтийн нэр, хэлтэс, огноо, зорилгоо оруулна. Сургалт эсвэл арга хэмжээ бол ирц, төлбөр, үргэлжлэх хоногийг бөглөнө. Шинэ холбоо тогтоох бол зорилтот тоо, дараагийн алхмаа бичнэ.
4. **Төсөв шалгах** товчоор зардал, нийт төсөв, орлого болон ашгаа нягтална. Алдаатай мөрүүдийг засаж файлаа дахин сонгоно.
5. **Батлуулахаар илгээх** товч дарна. Хүсэлт захирлын шийдвэрийг хүлээнэ. **Импортын түүх** хэсгээс төлөвөө харна. Ижил хүсэлтийг дахин оруулахад өмнөх хүсэлт нээгдэнэ.
