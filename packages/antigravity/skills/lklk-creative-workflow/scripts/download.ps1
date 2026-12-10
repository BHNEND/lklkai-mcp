# Save LKLK generation results to this computer (Windows PowerShell 5.1 or PowerShell 7).
# Default folder: the Windows Downloads folder (the browsers' default). Use -Dir to choose another folder.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File download.ps1 [-Dir <folder>] <result url>...
# One line per URL: SAVED<TAB>path<TAB>bytes  or  FAILED<TAB>url<TAB>reason. Exit code 1 if any URL failed.
# Existing files are never overwritten; a numbered name is used instead.
param(
  [string]$Dir = '',
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Urls
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

$UserAgent = 'lklk-plugin-download'
$Extensions = @{
  'image/jpeg' = '.jpg'; 'image/png' = '.png'; 'image/webp' = '.webp'; 'image/gif' = '.gif'
  'video/mp4' = '.mp4'; 'video/webm' = '.webm'; 'video/quicktime' = '.mov'
  'audio/mpeg' = '.mp3'; 'audio/wav' = '.wav'; 'audio/x-wav' = '.wav'; 'audio/mp4' = '.m4a'; 'audio/x-m4a' = '.m4a'; 'audio/ogg' = '.ogg'
}

function Get-DownloadsFolder {
  # The Downloads known folder; it follows the user if they moved it in Explorer.
  $id = '{374DE290-123F-4565-9164-39C4925E467B}'
  try {
    $value = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -Name $id -ErrorAction Stop).$id
    if ($value) { return [Environment]::ExpandEnvironmentVariables($value) }
  } catch {}
  try {
    $path = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
    if ($path) { return $path }
  } catch {}
  $userHome = if ($env:USERPROFILE) { $env:USERPROFILE } else { $HOME }
  return (Join-Path $userHome 'Downloads')
}

function Test-ResultUrl([string]$Value) {
  $uri = $null
  if (-not [Uri]::TryCreate($Value, [UriKind]::Absolute, [ref]$uri)) { return $false }
  if ($uri.Scheme -eq 'https') { return $true }
  return ($uri.Scheme -eq 'http' -and @('localhost', '127.0.0.1') -contains $uri.Host)
}

function Get-StatusCode($ErrorRecord) {
  $response = $ErrorRecord.Exception.Response
  if ($null -ne $response -and $null -ne $response.StatusCode) { return [int]$response.StatusCode }
  return 0
}

function Save-Result([string]$Url, [string]$Folder) {
  if (-not (Test-ResultUrl $Url)) { return "FAILED`t$Url`tonly https result links can be downloaded" }
  $uri = [Uri]$Url
  $name = [Uri]::UnescapeDataString(($uri.AbsolutePath -split '/')[-1]) -replace '[^A-Za-z0-9._-]', '_'
  $name = $name.TrimStart('.')
  if ($name.Length -gt 120) { $name = $name.Substring(0, 120) }
  if (-not $name) { $name = 'lklk-result' }

  $tmp = Join-Path $Folder ('.lklk-download-' + [guid]::NewGuid().ToString('N') + '.part')
  try {
    $response = $null
    for ($attempt = 1; $attempt -le 3; $attempt++) {
      try {
        $response = Invoke-WebRequest -Uri $Url -OutFile $tmp -PassThru -UseBasicParsing -UserAgent $UserAgent -TimeoutSec 900 -MaximumRedirection 5
        break
      } catch {
        $status = Get-StatusCode $_
        if (($status -ge 400 -and $status -lt 500) -or $attempt -eq 3) {
          $reason = if ($status) { "HTTP $status" } else { $_.Exception.Message }
          return "FAILED`t$Url`t$reason"
        }
        Start-Sleep -Seconds (2 * $attempt)
      }
    }
    $type = (@($response.Headers['Content-Type'])[0] -split ';')[0].Trim().ToLowerInvariant()
    if ($type -notmatch '^(image|video|audio)/' -and @('application/octet-stream', 'binary/octet-stream') -notcontains $type) {
      return "FAILED`t$Url`tserver did not return an image, video or audio file ($type)"
    }
    $size = (Get-Item -LiteralPath $tmp).Length
    if ($size -le 0) { return "FAILED`t$Url`tdownloaded file is empty" }

    if ($name -notmatch '\.[A-Za-z0-9]+$' -and $Extensions.ContainsKey($type)) { $name += $Extensions[$type] }
    $base = [IO.Path]::GetFileNameWithoutExtension($name)
    $ext = [IO.Path]::GetExtension($name)
    # File.Move never replaces an existing file, so an existing name moves on to the next number.
    for ($n = 0; $n -le 999; $n++) {
      $candidate = if ($n -eq 0) { Join-Path $Folder $name } else { Join-Path $Folder ('{0}-{1}{2}' -f $base, $n, $ext) }
      if (Test-Path -LiteralPath $candidate) { continue }
      try {
        [IO.File]::Move($tmp, $candidate)
        return "SAVED`t$candidate`t$size"
      } catch [IO.IOException] {
        if (-not (Test-Path -LiteralPath $candidate)) { return "FAILED`t$Url`tcannot save into ${Folder}: $($_.Exception.Message)" }
      }
    }
    return "FAILED`t$Url`ttoo many files named $name"
  } catch {
    return "FAILED`t$Url`t$($_.Exception.Message)"
  } finally {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
  }
}

if (-not $Urls -or $Urls.Count -eq 0) { Write-Output "FAILED`t-`tno result URL given"; exit 2 }
try {
  $target = if ($Dir) { $Dir } else { Get-DownloadsFolder }
  $folder = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($target)
  New-Item -ItemType Directory -Path $folder -Force | Out-Null
} catch {
  Write-Output "FAILED`t-`tcannot write to folder: $target ($($_.Exception.Message))"
  exit 2
}

$failed = $false
foreach ($url in $Urls) {
  $line = Save-Result $url $folder
  Write-Output $line
  if ($line.StartsWith('FAILED')) { $failed = $true }
}
if ($failed) { exit 1 }
exit 0
