# Import new employees / Шинэ ажилтан импортлох

Only the CEO can upload an employee roster. Use the host computer or a trusted HTTPS connection. Employee files contain pay information. Keep the source file outside the application folder and private.

1. Open the employee directory, choose **Import roster** and download the CSV template. Replace both sample rows.
2. Prepare 1 to 200 new employees per file. Choose UTF-8 CSV, TSV or an Excel XLSX file up to 2 MB. For Excel, use the first visible sheet. Keep employee codes as text to preserve initial zeros. Paste values only and remove formulas and links.
3. Select the file, click **Preview employees** and verify every employee, including the pay basis and rate. A preview creates no records.
4. Choose **Add employees** to confirm the entire roster. The server checks for conflicts again. If any row fails, the entire import is cancelled. Fix the indicated rows, select the corrected file and preview again.
5. To give someone access, use a separate employee invitation. An import only creates private HR records. It does not send invitations, create logins, prepare payslips or transfer money.

Use all ten columns, in any order. The title cell may be empty. When a rate is undecided, enter 0 and update the employee before payroll.

| Column | Монгол | Allowed values |
| --- | --- | --- |
| code | Код | Unique employee code, up to 40 characters |
| name | Нэр | Full name |
| department | Хэлтэс | Existing or new department name |
| title | Албан тушаал | Job title, up to 120 characters |
| contract | Гэрээ | full, part, contract, intern |
| start | Эхлэх огноо | YYYY-MM-DD |
| mode | Цалингийн төрөл | monthly or hourly |
| rate | Үнэлгээ | Monthly base pay or hourly rate in whole MNT |
| scheduled | Төлөвлөсөн цаг | Regular monthly hours from 0 to 744 with up to two decimal places |
| overtimeRate | Илүү цагийн үнэлгээ | Rate per overtime hour in whole MNT |

The importer rejects a repeated code or the same name within a department, including matches with existing accounts and earlier payroll records. For two different people with the same name, use their complete names to distinguish them. Edit an existing record directly for changes.

## Монгол заавар

Зөвхөн захирал ажилтны жагсаалт импортолно. Цалингийн мэдээлэлтэй файлаа нууцлан хадгална уу.

1. Ажилтны жагсаалтаас **Жагсаалт оруулах** товч дарж CSV загвар татна. Хоёр жишээ мөрийг өөрийн мэдээллээр солино. Нийт 10 баганыг хадгална.
2. Нэг файлд 1–200 шинэ ажилтан оруулна. Кодыг текстээр, огноог YYYY-MM-DD хэлбэрээр, цалин ба илүү цагийн үнэлгээг бүхэл төгрөгөөр бичнэ. Гэрээний төрөлд бүтэн, хагас, гэрээт, дадлага, цалингийн төрөлд сарын эсвэл цагийн гэж бичиж болно.
3. 2 МБ хүртэлх XLSX, CSV эсвэл TSV файл сонгож **Ажилтнуудыг шалгах** товч дарна. Бүх мэдээллээ нягталсны дараа **Ажилтан нэмэх** товч дарна.
4. Давхардсан код, нэг хэлтэст ижил нэр эсвэл алдаатай мөр байвал бүртгэл үүсэхгүй. Файлаа засаж дахин сонгоно. Нэвтрэх эрхийн урилгыг тусад нь илгээнэ. Цалин автоматаар бодож шилжүүлэхгүй.
