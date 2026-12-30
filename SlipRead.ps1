# Offline Windows 10/11 OCR. The only argument is a temporary path from slipread.py.
param([Parameter(Mandatory = $true)][string]$InputPath)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapTransform, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType=WindowsRuntime]

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

function Wait-WindowsResult($Operation, [Type]$ResultType) {
    $task = $asTask.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
    $task.GetAwaiter().GetResult()
}

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) { exit 1 }
$side = [Math]::Min(2400, [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension)

function Read-SlipImage($Stream) {
    $decoder = Wait-WindowsResult ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($Stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $w = [double]$decoder.PixelWidth
    $h = [double]$decoder.PixelHeight
    if ($w -le 0 -or $h -le 0 -or $w -gt 20000 -or $h -gt 20000 -or $w*$h -gt 48000000) { return }
    $scale = [Math]::Min(1.0, $side / [Math]::Max($w, $h))
    $transform = [Windows.Graphics.Imaging.BitmapTransform]::new()
    $transform.ScaledWidth = [Math]::Max(1.0, $w*$scale)
    $transform.ScaledHeight = [Math]::Max(1.0, $h*$scale)
    $operation = $decoder.GetSoftwareBitmapAsync(
        [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
        [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $transform,
        [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation,
        [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)
    $bitmap = Wait-WindowsResult $operation ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
        $result = Wait-WindowsResult ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        $text = ($result.Lines | ForEach-Object { $_.Text }) -join "`n"
        if ($text) { [Console]::WriteLine($text.Substring(0, [Math]::Min(12000, $text.Length))) }
    } finally { $bitmap.Dispose() }
}

$file = Wait-WindowsResult ([Windows.Storage.StorageFile]::GetFileFromPathAsync($InputPath)) ([Windows.Storage.StorageFile])
if ($file.FileType -eq '.pdf') {
    $null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType=WindowsRuntime]
    $null = [Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType=WindowsRuntime]
    $pdf = Wait-WindowsResult ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
    for ($i = 0; $i -lt [Math]::Min(4, [int]$pdf.PageCount); $i++) {
        if ($i -gt 0) { [Console]::Write([char]12) }
        $page = $pdf.GetPage($i)
        $stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
        try {
            $w = [double]$page.Size.Width
            $h = [double]$page.Size.Height
            $scale = $side / [Math]::Max($w, $h)
            $options = [Windows.Data.Pdf.PdfPageRenderOptions]::new()
            $options.DestinationWidth = [Math]::Max(1.0, $w*$scale)
            $options.DestinationHeight = [Math]::Max(1.0, $h*$scale)
            $render = [System.WindowsRuntimeSystemExtensions]::AsTask($page.RenderToStreamAsync($stream, $options))
            $null = $render.GetAwaiter().GetResult()
            $stream.Seek(0)
            Read-SlipImage $stream
        } finally { $stream.Dispose(); $page.Dispose() }
    }
} else {
    $stream = Wait-WindowsResult ($file.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    try { Read-SlipImage $stream } finally { $stream.Dispose() }
}
