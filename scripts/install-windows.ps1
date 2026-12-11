#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('install','uninstall','status')][string]$Action = 'install',
    [string]$PackageRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$TargetRoot
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$lock = $null
$lockPath = $null
$stage = $null
$xmlTemp = $null
$movedOld = $false
$installed = $false
$committed = $false
$destination = $null
$oldBackup = $null

function Read-Registry([string]$Path) {
    $document = New-Object System.Xml.XmlDocument
    $document.PreserveWhitespace = $true
    $document.XmlResolver = $null
    if (Test-Path -LiteralPath $Path) {
        $settings = New-Object System.Xml.XmlReaderSettings
        $settings.DtdProcessing = [System.Xml.DtdProcessing]::Prohibit
        $settings.XmlResolver = $null
        $reader = [System.Xml.XmlReader]::Create($Path, $settings)
        try { $document.Load($reader) } finally { $reader.Dispose() }
    } else { $document.LoadXml('<jsplugins/>') }
    if ($null -eq $document.DocumentElement -or $document.DocumentElement.PSBase.Name -ne 'jsplugins' -or $document.DocumentElement.PSBase.NamespaceURI -ne '') {
        throw 'publish.xml root must be <jsplugins> without a namespace. No registration was changed.'
    }
    return ,$document
}
function Own-Nodes($Document, [string]$Name) {
    @($Document.DocumentElement.ChildNodes | Where-Object {
        $_.PSBase.NodeType -eq [System.Xml.XmlNodeType]::Element -and
        ($_.PSBase.Name -eq 'jsplugin' -or $_.PSBase.Name -eq 'jspluginonline') -and
        $_.GetAttribute('name') -eq $Name
    })
}
function Registry-Hash([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        $stream = [System.IO.File]::OpenRead($Path)
        $sha = [System.Security.Cryptography.SHA256]::Create()
        try { return [System.BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
        finally { $sha.Dispose(); $stream.Dispose() }
    }
    return ''
}
function Assert-PlainDirectory([string]$Path) {
    # Do not follow junctions/symlinks when replacing this plugin's directory.
    if (Test-Path -LiteralPath $Path) {
        $item = Get-Item -LiteralPath $Path -Force
        if (-not $item.PSIsContainer -or ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
            throw "Expected a regular directory, found a file or reparse point: $Path"
        }
    }
}
function Get-WpsProcessState([object[]]$Processes) {
    foreach ($process in $Processes) {
        $name = [string]$process.ProcessName
        $engine = @('wps','et','wpp') -contains $name.ToLowerInvariant()
        $hasWindow = $false
        $title = ''
        $inspectionFailed = $false
        if ($engine) {
            try {
                if ($process -is [System.Diagnostics.Process]) { $process.Refresh(); if ($process.HasExited) { continue } }
                $title = [string]$process.MainWindowTitle
                $hasWindow = ([long]$process.MainWindowHandle -ne 0) -or -not [string]::IsNullOrWhiteSpace($title)
            } catch {
                # A disappearing process is harmless; an unreadable live editor is not assumed idle.
                try { if ($process -is [System.Diagnostics.Process] -and $process.HasExited) { continue } } catch { }
                $inspectionFailed = $true
            }
        }
        [pscustomobject]@{ name=$name; pid=$process.Id; kind=$(if ($engine) { 'editor' } else { 'background-service' }); hasWindow=$hasWindow; windowTitle=$title; inspectionFailed=$inspectionFailed; blocksInstall=($engine -and ($hasWindow -or $inspectionFailed)) }
    }
}

try {
    $PackageRoot = [System.IO.Path]::GetFullPath($PackageRoot)
    $pkg = Get-Content -LiteralPath (Join-Path $PackageRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($pkg.name -ne 'wps-font-audit' -or $pkg.version -notmatch '^\d+\.\d+\.\d+(?:-[\w.-]+)?$') {
        throw 'Invalid package name or version.'
    }
    if ([string]::IsNullOrWhiteSpace($TargetRoot)) {
        $roaming = $env:APPDATA
        if ([string]::IsNullOrWhiteSpace($roaming)) { throw 'APPDATA is unavailable. Run this installer as the signed-in Windows user.' }
        $TargetRoot = Join-Path $roaming 'kingsoft\wps\jsaddons'
    }
    $TargetRoot = [System.IO.Path]::GetFullPath($TargetRoot)
    $registry = Join-Path $TargetRoot 'publish.xml'
    $folder = $pkg.name + '_' + $pkg.version
    $destination = Join-Path $TargetRoot $folder
    $payload = @('index.html','main.js','ribbon.xml','js/font-audit-core.js','js/review-rules.js','js/document-review.js','js/submission-audit.js','ui/panel.html','ui/panel.css','ui/panel.js','ui/report.js','ui/audit-model.js')
    $wpsProcesses = @(Get-WpsProcessState @(Get-Process -Name 'wps*',et,wpp -ErrorAction SilentlyContinue))
    if ($Action -eq 'status') {
        $document = Read-Registry $registry
        $nodes = @(Own-Nodes $document $pkg.name)
        $entries = @($nodes | ForEach-Object {
            $url = $_.GetAttribute('url')
            $isOffline = $_.PSBase.Name -eq 'jsplugin'
            $safeUrl = $url -match '^wps-font-audit_\d+\.\d+\.\d+(?:-[\w.-]+)?$'
            $present = $false
            if ($isOffline -and $safeUrl) {
                $base = Join-Path $TargetRoot $url
                $present = @($payload | Where-Object { -not (Test-Path -LiteralPath (Join-Path $base $_) -PathType Leaf) }).Count -eq 0
            }
            [pscustomobject]@{ kind=$_.PSBase.Name; version=$_.GetAttribute('version'); url=$url; filesPresent=$present }
        })
        [pscustomobject]@{ registryPath=$registry; packageVersion=$pkg.version; powershellVersion=$PSVersionTable.PSVersion.ToString(); osVersion=[Environment]::OSVersion.VersionString; registrations=$entries; runningWps=$wpsProcesses } | ConvertTo-Json -Depth 5
        exit 0
    }
    if ($env:OS -eq 'Windows_NT') {
        $blocking = @($wpsProcesses | Where-Object { $_.blocksInstall })
        if ($blocking.Count -gt 0) {
            foreach ($process in $blocking) { Write-Output ('Blocking editor: ' + $process.name + '.exe PID=' + $process.pid + ' Window=' + $process.windowTitle + ' InspectionFailed=' + $process.inspectionFailed) }
            throw 'WPS editor window is open or could not be inspected. Save documents and close the listed editor windows, then retry. Background account/cloud services do not need to be stopped.'
        }
        if (@($wpsProcesses | Where-Object { $_.kind -eq 'editor' }).Count -gt 0) { Write-Output 'WPS editor processes have no detected main window. Continuing without stopping them. Restart WPS before expecting the new plugin to load.' }
    }
    Write-Output ('PowerShell: ' + $PSVersionTable.PSVersion.ToString())
    if ($Action -eq 'install') {
        foreach ($file in $payload) {
            if (-not (Test-Path -LiteralPath (Join-Path $PackageRoot $file) -PathType Leaf)) { throw "Missing plugin file: $file. Extract the whole ZIP first." }
        }
    }
    Assert-PlainDirectory $TargetRoot
    New-Item -ItemType Directory -Path $TargetRoot -Force | Out-Null
    $lockPath = Join-Path $TargetRoot '.font-audit-install.lock'
    $lock = [System.IO.FileStream]::new($lockPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None, 4096, [System.IO.FileOptions]::DeleteOnClose)
    $initialHash = Registry-Hash $registry
    $document = Read-Registry $registry
    Assert-PlainDirectory $destination
    $stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfff') + '-' + [Guid]::NewGuid().ToString('N')
    $backupRoot = Join-Path $TargetRoot '.font-audit-backups'
    Assert-PlainDirectory $backupRoot
    $backup = Join-Path $backupRoot $stamp
    New-Item -ItemType Directory -Path $backup -Force | Out-Null
    if (Test-Path -LiteralPath $registry) { Copy-Item -LiteralPath $registry -Destination (Join-Path $backup 'publish.xml') }
    foreach ($node in @(Own-Nodes $document $pkg.name)) { [void]$document.DocumentElement.RemoveChild($node) }
    if ($Action -eq 'install') {
        $stage = Join-Path $TargetRoot ('.font-audit-stage-' + $stamp)
        New-Item -ItemType Directory -Path $stage | Out-Null
        foreach ($file in $payload) {
            $output = Join-Path $stage $file
            New-Item -ItemType Directory -Path (Split-Path -Parent $output) -Force | Out-Null
            Copy-Item -LiteralPath (Join-Path $PackageRoot $file) -Destination $output
        }
        [System.IO.File]::WriteAllText((Join-Path $stage 'manifest.xml'), '<?xml version="1.0" encoding="UTF-8"?><JsPlugin><ApiVersion>1.0.0</ApiVersion><Name>WPS Font Audit</Name><Description>Document format audit</Description></JsPlugin>', $utf8)
        $plugin = $document.CreateElement('jsplugin')
        $attributes = @{name=$pkg.name; type='wps'; url=$folder; version=$pkg.version; enable='enable_dev'; install='null'}
        foreach ($key in $attributes.Keys) { $plugin.SetAttribute($key, $attributes[$key]) }
        [void]$document.DocumentElement.AppendChild($plugin)
    }
    # Serialize before replacing runtime files, so invalid XML cannot leave a partial update.
    $xmlTemp = Join-Path $TargetRoot ('.font-audit-registry-' + $stamp + '.xml')
    $writerSettings = New-Object System.Xml.XmlWriterSettings
    $writerSettings.Encoding = $utf8
    $writer = [System.Xml.XmlWriter]::Create($xmlTemp, $writerSettings)
    try { $document.Save($writer) } finally { $writer.Dispose() }
    if ((Registry-Hash $registry) -ne $initialHash) { throw 'publish.xml changed during installation. Retry after closing WPS.' }
    if ($Action -eq 'install') {
        if (Test-Path -LiteralPath $destination) {
            $oldBackup = Join-Path $backup $folder
            [System.IO.Directory]::Move($destination, $oldBackup)
            $movedOld = $true
        }
        [System.IO.Directory]::Move($stage, $destination)
        $installed = $true
    }
    # Same-volume replacement keeps the previous registry intact on a write failure.
    if (Test-Path -LiteralPath $registry) { [System.IO.File]::Replace($xmlTemp, $registry, (Join-Path $backup 'publish-before-replace.xml')) }
    else { [System.IO.File]::Move($xmlTemp, $registry) }
    $committed = $true
    if ($Action -eq 'install') {
        Write-Output "Installed version $($pkg.version). Start WPS Writer and open Font Audit. No npm/debug server is required."
    } else {
        Write-Output 'Unregistered this plugin only. Runtime files and recovery data are retained. Restart WPS to apply.'
    }
    Write-Output "Registry: $registry"
    Write-Output "Backup: $backup"
} catch {
    if (-not $committed -and $installed -and (Test-Path -LiteralPath $destination)) { Remove-Item -LiteralPath $destination -Recurse -Force }
    if (-not $committed -and $movedOld -and (Test-Path -LiteralPath $oldBackup)) { [System.IO.Directory]::Move($oldBackup, $destination) }
    [Console]::Error.WriteLine('Operation failed: ' + $_.Exception.Message)
    exit 1
} finally {
    if ($xmlTemp -and (Test-Path -LiteralPath $xmlTemp)) { Remove-Item -LiteralPath $xmlTemp -Force }
    if ($stage -and (Test-Path -LiteralPath $stage)) { Remove-Item -LiteralPath $stage -Recurse -Force }
    if ($null -ne $lock) { $lock.Dispose() }
}
