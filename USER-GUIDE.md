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

### Payroll · CEO only

Choose a month and **Add pay entry**. Choose an employee or add a worker without a login. Each worker gets one entry per month. Use whole MNT and up to two decimal places for hours.

| Pay component | Calculation |
| --- | --- |
| Regular pay | Monthly salary × regular hours ÷ scheduled hours, or hourly rate × regular hours |
| Gross pay | Regular pay + overtime hours × separate overtime rate + bonus |
| Net pay | Gross pay − tax − insurance − other deductions |

Enter verified deductions yourself. **Assign hours** allocates part of regular pay to an approved or closed course or event for payroll analysis. It leaves budget spending unchanged. Avoid counting the same labor twice.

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

Сараа сонгоод **Цалин тооцох** товчийг дарна. Ажилтнаа сонгох эсвэл нэвтрэх эрхгүй ажилтан нэмнэ. Нэг ажилтанд сард нэг бүртгэл үүсгэнэ. Дүнг бүхэл төгрөгөөр, цагийг таслалаас хойш хоёр хүртэлх оронтой оруулна.

| Бүрэлдэхүүн | Тооцоо |
| --- | --- |
| Үндсэн цалин | Сарын цалин × ердийн ажилласан цаг ÷ төлөвлөсөн цаг, эсвэл цагийн хөлс × ердийн ажилласан цаг |
| Нийт цалин | Үндсэн цалин + илүү цаг × илүү цагийн тариф + урамшуулал |
| Гарт олгох | Нийт цалин − татвар − даатгал − бусад суутгал |

Шалгасан суутгалын дүнг өөрөө оруулна. **Цаг хуваарилах** товчоор үндсэн цалингийн хэсгийг баталсан эсвэл хаасан сургалт, арга хэмжээнд хуваарилж шинжилнэ. Төсвийн зарцуулалт өөрчлөгдөхгүй. Нэг ажлын хөлсийг давхар тооцохоос сэргийлнэ үү.

**Ноорог хадгалах** товчийг дараад **Хянах** хэсэгт дүнг нягтална. Сарын нийт дүн ба CSV файлд ноорог орно. **Баталж түгжих** үйлдлийн дараа бүртгэлийг засах боломжгүй. Мөнгө шилжүүлэх үйлдлийг тусад нь хийнэ.
