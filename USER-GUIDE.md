# Oyudent CEO · Quick guide / Товч заавар

## English

### Customer feedback

1. As CEO, select **New survey**. Give it a public title. Optionally link a budget for a course or event. Customers see only the title and survey questions.
2. Open **Survey links** and copy the complete link, including the part after `#`. Share it only on a trusted private office network while the Office LAN server is running. A localhost link works on the server computer only. Anyone with a working link can respond without signing in. Keep names, contact details and patient data out of responses.
3. Select **Review** to add a private note and mark a response **In review** or **Resolved**. Only the CEO sees responses. **Export CSV** includes filtered comments and private notes. **Disable link** permanently revokes that link and retains responses. Reopening generates a new address.

**Import CSV** accepts up to 500 rows in UTF-8. Replace all fictional rows in `example-customer-feedback.csv` before a live import. Keep the header `date,score,topic,comment`. Use YYYY-MM-DD, a whole score from 0 to 10 and one topic from `course`, `product`, `service`, `value` or `other`. The comment may be blank. Import only new rows. Overlapping files can double-count responses.

**NPS** equals the percentage of scores 9–10 minus the percentage of scores 0–6. Scores 7–8 still count toward the total number of responses.

### Strategy and people

- The CEO publishes the company vision and creates goals with an owner, unit, baseline, target and due date. The CEO or goal owner updates the current value. Add **Priority** to connect a task to a goal. Staff can assign tasks to themselves or direct reports.
- Staff can see the vision, goals, priorities and profiles. Linked budgets remain visible only to the CEO and requesting department. In **Org chart**, choose a person and **Edit profile**. Staff can update their own profile. Only the CEO sets reporting lines.
- Each person can submit and revise one **Weekly forecast** through Sunday, UTC+8. Include the expected result, confidence and any blockers. If you link a goal, predict its value by Sunday. Only the author and CEO see that forecast.

### Salary · CEO only

**Salary → Employees → Salary bank account** holds the bank and account number or IBAN. The employee record shows the last four characters. Use the reveal button to check the number. The app stores the number as text to retain leading zeros. It does not send bank transfers.

1. In **Salary → Employees**, set the daily meal rate (initially ₮10,000) and **Withhold tax & insurance**. Select this option for an automatic estimate. Clear it only when neither deduction applies. Existing manual records keep their settings. A blank or zero verified base uses gross earnings. A positive amount replaces the calculation base without changing gross pay.
2. In **Salary → Payroll**, select the pay month. Enter the working days and hours per day, then choose **Set for this month**. Attendance and Payroll share the saved schedule for that month. Enter a new schedule each month. Changing it leaves saved payslips intact.
3. Choose **Import attendance** and select a clock file. The app previews pay for each matched employee with complete hours and pay settings. Confirm flagged days and add home days in the review. Add dates paid elsewhere with **Add branch day**, or check **Other branch** on a scanned day. Those dates count toward attendance and have no salary or meals here. See [attendance review](TIMESHEETS.md) for details.
4. For a manual payslip, choose **Add pay entry** or **Use hours** on an approved timesheet. Adjust the schedule per person if needed. For example, 22 days at 8 hours gives 176 scheduled hours. For a manual entry, use paid hours or enter paid days. Approved timesheets supply actual hours and distinct days worked. Check overtime separately.
5. Verify the meal rate, deductions, employer tier and recorded advance. Automatic withholding estimates cover ordinary resident employment in 2026 and 2027. For exceptions, partial-month contribution rules, or year-end adjustments, use verified **Manual amounts**. Check the employer tier for the employee's work. The first listed tier is the default.

For example, with a ₮3,000,000 monthly salary and ₮2,500,000 fixed salary for tax, the app prorates earnings from ₮3,000,000 and estimates deductions on ₮2,500,000. The tax salary only determines withholding. In **Salary → Employees**, enter a **Fixed mid-month advance** of ₮1,250,000 and an optional **Fixed second payment** of ₮755,255. Record the advance under **Salary → Advances** once it has been paid. Use **Already paid** for a payment made by hand. The amount and date go to Monthly to-do when you save the drafts. A payment recorded previously appears automatically.

**Salary → Tax calculator** opens a preview. The full-month 2026 example has ₮287,500 in employee insurance and ₮221,250 in income tax before a ₮12,000 credit. Withholding totals ₮496,750. The separate ₮312,500 employer contribution stays outside this total.

After the paid advance, ₮1,253,250 is due at month end. It consists of ₮755,255 plus a separate ₮497,995. If the employee earns ₮220,000 in meals, the separate balance rises to ₮717,995. Both payments remain due until you pay the employee. The app sends no transfers. Use **Salary → Reports & exports** to check and download the amounts.

| Pay component | Calculation |
| --- | --- |
| Regular pay | Monthly salary × regular hours ÷ scheduled hours, or hourly rate × regular hours |
| Meals | Daily rate × eligible days worked, or one manual monthly amount |
| Gross pay | Regular pay + overtime pay + bonus + meals + delivery + cleaning + training |
| Month-end pay | Gross pay − employee income tax after credit − employee insurance − paid advance − other deductions |
| Second payment | The smaller of the fixed amount and the month-end pay. Zero leaves a single payment |
| Separate balance | Month-end pay − second payment |

The employer contribution appears separately. It does not reduce take-home pay. **Assign hours** allocates part of regular pay to an approved or closed course or event for payroll analysis. It leaves budget spending unchanged. Avoid counting the same labor twice.

**Save draft**, then **Review** the payslip. Monthly totals and CSV include drafts. **Approve & lock** permanently closes the entry. Payment must be made separately.

## Монгол

### Хэрэглэгчийн санал хүсэлт

1. Захирлын эрхээр **Судалгаа үүсгэх** товчийг дарж, хэрэглэгчид харагдах гарчиг өгнө. Хүсвэл сургалт, арга хэмжээний төсөвтэй холбоно. Хэрэглэгч зөвхөн гарчиг, асуултыг харна.
2. **Судалгааны холбоос** хэсгээс холбоосыг `#` тэмдгийн дараах хэсэгтэй нь бүтнээр хуулна. Office LAN сервер ажиллаж байх үед зөвхөн байгууллагын итгэмжлэгдсэн дотоод сүлжээнд хуваалцана. Localhost хаяг зөвхөн серверийн компьютер дээр ажиллана. Холбоос авсан хүн нэвтрэхгүйгээр хариулж болно. Нэр, холбоо барих болон өвчтөний мэдээлэл бүү оруулаарай.
3. **Шалгах** товчоор дотоод тэмдэглэл нэмж, төлөвийг **Шалгаж буй** эсвэл **Шийдвэрлэсэн** болгоно. Зөвхөн захирал хариултыг харна. **CSV татах** үед шүүсэн хариулт болон дотоод тэмдэглэл орно. **Холбоосыг хүчингүй болгох** үед өмнөх хариултууд үлдэнэ. Дахин нээхэд шинэ холбоос үүснэ.

**CSV оруулах** хэсэгт UTF-8 кодчилолтой, 500 хүртэлх мөртэй файл ашиглана. Бодит бүртгэлд оруулахаас өмнө `example-customer-feedback.csv` файлын зохиомол мөрүүдийг бүгдийг солино. `date,score,topic,comment` гарчгийг хэвээр үлдээнэ. Огноог YYYY-MM-DD хэлбэрээр, оноог 0–10 хүртэлх бүхэл тоогоор бичнэ. Сэдэвт `course`, `product`, `service`, `value`, `other` сонголтоос нэгийг оруулна. Тайлбарыг хоосон үлдээж болно. Давхар тоолохоос сэргийлж зөвхөн шинэ мөрүүдийг оруулна.

**NPS** тооцохдоо 9–10 оноо өгсөн хүмүүсийн хувиас 0–6 оноо өгсөн хүмүүсийн хувийг хасна. 7–8 оноотой хариултыг нийт тоонд оруулна.

### Стратеги ба ажилтнууд

- Захирал алсын харааг нийтэлж, зорилтын хариуцагч, хэмжих нэгж, эхний утга, зорилтот утга, хугацааг тохируулна. Захирал эсвэл хариуцагч одоогийн утгыг шинэчилнэ. **Ажил** товчоор зорилттой холбоотой ажлыг өөртөө эсвэл шууд харьяалах ажилтандаа онооно.
- Алсын хараа, зорилт, ажил, танилцуулгыг бүх ажилтан харна. Холбоотой төсвийг зөвхөн захирал болон хүсэлт гаргасан хэлтэс харна. **Бүтцийн зураг** хэсэгт хүнээ сонгоод **Танилцуулга засах** товчийг дарна. Ажилтан өөрийн танилцуулгыг засна. Зөвхөн захирал шууд удирдлагыг өөрчилнө.
- Хүн бүр **Долоо хоногийн таамаг** хэсэгт долоо хоногт нэг удаа таамаг илгээж, ням гараг дуустал (UTC+8) засаж болно. Хүлээгдэж буй үр дүн, итгэлтэй байдлын хувь, саад бэрхшээлээ бичнэ. Зорилттой холбосон бол ням гарагт хүрэх утгыг таамаглана. Таамгийг зөвхөн илгээсэн хүн болон захирал харна.

### Цалин · Зөвхөн захирал

1. **Цалин → Ажилтнууд** хэсэгт өдрийн хоолны мөнгө болон **ХХОАТ, НДШ суутгах** тохиргоог шалгана. Баталгаажсан суурь дүн хоосон эсвэл 0 бол нийт цалингаас тооцно. Хоёр суутгал хоёулаа хамаарахгүй тохиолдолд чагтыг авна.
2. **Цалин → Цалин бодох** хэсэгт сараа сонгоод ажлын өдрийн тоо, өдрийн ажлын цагийг оруулж **Энэ сард тохируулах** товчийг дарна. Тухайн сарын шинэ бүртгэлд хэрэглэнэ. Хадгалсан цалин өөрчлөгдөхгүй.
3. Цагаа гараар эсвэл өдрөөр оруулна. Жишээ нь 22 өдөр × 8 цаг = 176 төлөвлөгөөт цаг. Баталсан бүртгэлээс ажилласан цаг болон давхардалгүй өдрийн тоог авна. Илүү цагийг тусад нь шалгана.

| Бүрэлдэхүүн | Тооцоо |
| --- | --- |
| Үндсэн цалин | Сарын цалин × ердийн ажилласан цаг ÷ төлөвлөсөн цаг, эсвэл цагийн хөлс × ердийн ажилласан цаг |
| Хоолны мөнгө | Өдрийн дүн × ажилласан өдөр эсвэл сарын нийт дүн |
| Нийт цалин | Үндсэн цалин + илүү цагийн хөлс + урамшуулал + хоол, хүргэлт, цэвэрлэгээ, сургалтын нэмэгдэл |
| Гарт олгох | Нийт цалин − хөнгөлөлтийн дараах ХХОАТ − ажилтны НДШ − олгосон урьдчилгаа − бусад суутгал |

**Цалин → Татвар бодох** хэсэгт дүнг өөрчилж туршина. 2026 оны жишээнд бүтэн сарын цалин ₮3,000,000, татвар тооцох цалин ₮2,500,000 бол НДШ болон ХХОАТ нийлээд ₮496,750 болно. ₮1,250,000 урьдчилгааг **Урьдчилгаа** хэсэгт олгосноор бүртгэсний дараа ₮1,253,250 үлдэнэ. Хоёр дахь тогтмол олголт ₮755,255 бол тусад нь олгох үлдэгдэл ₮497,995. Ажилласан цаг, хоолны мөнгө, нэмэгдлээс шалтгаалан үлдэгдэл өөрчлөгдөнө. Хоёр дахь олголт нь гарт олгох нийт дүнгээс хэтрэхгүй. **Тайлан, экспорт** хэсэгт дүнг шалгаж Excel эсвэл CSV файл татна.

**Сарын Excel** товчоор бүх ажилтны цалинг татна. Зөвхөн баталсан цалинг татах бол хажуугийн сумыг дарж шүүлтүүр сонгоно. Нэг ажилтны хуудас авах бол нэрийнх нь хажуу дахь **Excel** товчийг дарна. Хоёр ба түүнээс олон ажилтны нэгтгэлээс нэр дээр нь дарж задаргаа руу орно. Цалингийн хуудсанд боловсруулсан, хянасан, баталсан болон танилцсан ажилтан нэр, гарын үсэг, огноогоо бичих зайтай. Цагийн бүртгэл тусдаа хэвлэгдэнэ. Хүргэлт, цэвэрлэгээ болон илүү цагийн хөлсийг бусад нэмэгдэлд нэгтгэсэн.

2026, 2027 оны автомат тооцоог батлахаас өмнө шалгана. Онцгой тохиолдолд суутгалыг гараар оруулна. Ажил олгогчийн шимтгэлийг ажилтны цалингаас хасахгүй. **Цаг хуваарилах** товчоор үндсэн цалингийн хэсгийг баталсан эсвэл хаасан сургалт, арга хэмжээнд хуваарилж шинжилнэ. Төсвийн зарцуулалт өөрчлөгдөхгүй.

**Ноорог хадгалах** товчийг дараад **Хянах** хэсэгт дүнг нягтална. Сарын нийт дүн ба CSV файлд ноорог орно. **Баталж түгжих** үйлдлийн дараа бүртгэлийг засах боломжгүй. Мөнгө шилжүүлэх үйлдлийг тусад нь хийнэ.
