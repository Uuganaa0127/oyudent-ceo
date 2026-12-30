# Reading a bank slip

Open **Finance → Bank slips** in the CEO workspace. Choose a JPG, PNG or PDF up to 3 MiB. A PDF with selectable text usually gives the best result on a Mac. Use a clear, straight image for a photograph. Only the first **four pages** of a PDF are read, so split longer files before uploading.

Review the proposed expenses against the original. Check the date, payee, outgoing amount in MNT, description and reference. Watch for a fee, balance or incoming transfer being mistaken for a payment. Review Mongolian names closely because recognition depends on available languages. If the preview is blank or inaccurate, paste the transaction text or type the missing information. The reader itself cannot record a payment or transfer money.

## Банкны баримт уншуулах

Захирлын ажлын талбарт **Санхүү → Банкны баримт** хэсгийг нээнэ. 3 МБ хүртэлх JPG, PNG, PDF файл сонгоно. PDF файлын зөвхөн эхний дөрвөн хуудсыг унших тул урт баримтыг хувааж оруулна уу.

Огноо, хүлээн авагчийн нэр, зарлагын дүн, гүйлгээний утга болон дугаарыг эх баримттай тулгаж шалгана уу. Шимтгэл, үлдэгдэл, орлогыг зарлагатай андуурахаас сэргийлээрэй. Уншигдахгүй бол гүйлгээний бичвэрийг хуулж тавих эсвэл мэдээллийг гараар оруулах боломжтой.

## Local processing

The reader uses the computer running the CEO app. It makes no network requests and installs no software. It writes the supplied bytes to a temporary directory using a fixed filename, removes the directory after the attempt and discards reader diagnostics. It has no database access. The preview and the decision to save expenses belong to the app.

| Platform | Available readers |
| --- | --- |
| macOS | The bundled Swift helper uses PDFKit for embedded PDF text and Apple Vision for photographs and image-only PDF pages. It needs installed Swift developer tools. The first use compiles a helper in a private temporary directory for this app session. |
| Windows 10/11 | Windows PowerShell runs the bundled script under the existing script policy. Windows OCR uses the available profile languages. PDF pages are rendered before OCR. A missing language component or a policy that blocks scripts can leave the preview blank. |
| macOS or Linux | If already present in a supported system location, pdftotext can read PDF text and Tesseract can read images. Neither tool is required to use manual entry. |

One extraction runs at a time. The app allows about 18 seconds, including first-use compilation, and accepts up to 48,000 extracted characters. If the reader is busy, unavailable or unable to read the file, it returns empty text. Encrypted PDFs and low-contrast images may need manual entry.

## Developer checks

Run `python3 -B -m unittest -v test_slipread` for validation, bounded output and timeout checks, file cleanup, the busy response and fallback behavior. These tests need only Python. On a Mac with Swift developer tools, run `OYUDENT_TEST_SLIP_READER=1 python3 -B -m unittest -v test_slipread` for additional checks with a generated five-page PDF, PNG, JPEG and scanned PDF. The image checks require access to the Mac's image-processing services.

The development environment passed the generated selectable PDF and page-limit checks. Its restricted image-processing services prevented a successful Vision OCR test. Verify image OCR on an unrestricted Mac and Windows OCR on Windows before relying on them.
