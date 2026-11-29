<#
.SYNOPSIS
OX-030 slice B — optional Word COM oracle for layout/PDF comparison.

This script NEVER claims a skip is a pass. It writes a JSON record whose
`status` is either "measured" or "skipped". When Word is unavailable (Linux,
macOS, or a Windows runner without Word), it records "skipped" with a reason
and produces no baseline that a gate could mistake for evidence.
#>
param(
  [Parameter(Mandatory = $true)][string]$Corpus,
  [Parameter(Mandatory = $true)][string]$Output
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $Output | Out-Null
$record = [ordered]@{
  status = "skipped"
  reason = $null
  runner = [ordered]@{
    os = [System.Runtime.InteropServices.RuntimeInformation]::OSDescription
    machine = $env:COMPUTERNAME
    locale = (Get-Culture).Name
  }
  word = $null
  documents = @()
}

if (-not $IsWindows) {
  $record.reason = "Word COM oracle requires Windows; no fidelity claim is made."
  $record | ConvertTo-Json -Depth 8 | Set-Content -Path (Join-Path $Output "oracle.json")
  Write-Host "ORACLE SKIPPED: $($record.reason)"
  exit 0
}

try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
} catch {
  $record.reason = "Word COM is not installed on this runner; no fidelity claim is made. $($_.Exception.Message)"
  $record | ConvertTo-Json -Depth 8 | Set-Content -Path (Join-Path $Output "oracle.json")
  Write-Host "ORACLE SKIPPED: $($record.reason)"
  exit 0
}

try {
  $record.status = "measured"
  $record.word = [ordered]@{
    version = $word.Version
    build = $word.Build
    name = $word.Name
  }
  foreach ($file in Get-ChildItem -Path $Corpus -Filter "*.docx" -File) {
    $document = $word.Documents.Open($file.FullName, $false, $true)
    try {
      $pages = $document.ComputeStatistics(2)
      $pdf = Join-Path $Output ($file.BaseName + ".pdf")
      # 17 = wdExportFormatPDF; 0 = wdExportOptimizeForPrint.
      $document.ExportAsFixedFormat($pdf, 17, $false, 0)
      $lines = @()
      $range = $document.Content
      for ($line = 1; $line -le [Math]::Min($range.Paragraphs.Count, 500); $line++) {
        $paragraph = $range.Paragraphs.Item($line)
        $lines += [ordered]@{
          text = $paragraph.Range.Text.Trim()
          page = $paragraph.Range.Information(3)
          vertical = $paragraph.Range.Information(6)
        }
      }
      $record.documents += [ordered]@{
        file = $file.Name
        pages = $pages
        pdf = (Get-Item $pdf).Name
        sha256 = (Get-FileHash $file.FullName -Algorithm SHA256).Hash
        lines = $lines
      }
    } finally {
      $document.Close(0)
    }
  }
} finally {
  $word.Quit()
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word)
}

$record | ConvertTo-Json -Depth 10 | Set-Content -Path (Join-Path $Output "oracle.json")
Write-Host "ORACLE MEASURED: $($record.documents.Count) documents"
