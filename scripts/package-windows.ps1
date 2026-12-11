param([switch]$Latest)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$versionInfo = Get-Content -LiteralPath (Join-Path $projectRoot 'app-version.json') -Raw | ConvertFrom-Json
if ($versionInfo.display -notmatch '^V\d+\.\d+\.\d+\.\d+$') { throw 'Invalid app version' }
$product = $versionInfo.product
if ($product -notmatch '^[A-Za-z][A-Za-z0-9-]{1,31}$') { throw 'Invalid product name' }
$executable = "$product.exe"
$runtimeRoot = Join-Path $projectRoot 'node_modules/electron/dist'
$buildRoot = Join-Path $projectRoot 'out'
$artifactRoot = Join-Path $projectRoot 'artifacts'
$packageName = if ($Latest) { $product } else { '{0}_{1}_Windows_x64' -f $product, $versionInfo.display }
$destination = [IO.Path]::GetFullPath((Join-Path $artifactRoot $packageName))
if ((Split-Path -Parent $destination) -ne $artifactRoot) { throw 'Package outside artifact directory' }
if ((Test-Path -LiteralPath $artifactRoot) -and ((Get-Item -LiteralPath $artifactRoot).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Linked artifact directory forbidden' }

function Get-PackageFiles([string]$Folder) {
    if ((Get-Item -LiteralPath $Folder).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked package folder forbidden' }
    $entries = @(Get-ChildItem -LiteralPath $Folder -Recurse -Force)
    if ($entries | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }) { throw 'Linked package entry forbidden' }
    $entries | Where-Object { -not $_.PSIsContainer }
}

if (Test-Path -LiteralPath $destination) {
    if (-not $Latest) { throw 'Preserve existing package; choose a new build revision' }
    $existing = @(Get-PackageFiles $destination)
    $manifestPath = Join-Path $destination 'SHA256SUMS.txt'
    $knownFiles = @(Get-Content -LiteralPath $manifestPath | ForEach-Object {
        if ($_ -notmatch '^[a-f0-9]{64}  (.+)$') { throw 'Invalid package manifest' }
        $Matches[1]
    })
    $existingNames = @($existing | ForEach-Object { $_.FullName.Substring($destination.Length + 1).Replace('\','/') })
    if (Compare-Object -ReferenceObject ($knownFiles + 'SHA256SUMS.txt') -DifferenceObject $existingNames) {
        throw 'The EXE folder contains files outside its build manifest. Move those files before updating.'
    }
}
$installed = Get-Content -LiteralPath (Join-Path $projectRoot 'node_modules/electron/package.json') -Raw | ConvertFrom-Json
$appPackage = Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json
$expected = $appPackage.devDependencies.electron
if ($installed.version -ne $expected -or (Get-Content -LiteralPath (Join-Path $runtimeRoot 'version') -Raw).Trim().TrimStart('v') -ne $expected) { throw 'Runtime version mismatch; no download started' }
foreach ($relative in @('main/index.js','preload/index.cjs','renderer/index.html')) {
    if (-not (Test-Path -LiteralPath (Join-Path $buildRoot $relative) -PathType Leaf)) { throw 'Build missing; run local build first' }
}
if (-not (Test-Path -LiteralPath (Join-Path $runtimeRoot 'electron.exe') -PathType Leaf)) { throw 'Local runtime missing; no download started' }
if (Test-Path -LiteralPath (Join-Path $runtimeRoot 'resources/app')) { throw 'Unexpected application inside runtime' }
foreach ($rootPath in @($runtimeRoot,$buildRoot)) {
    foreach ($entry in @(Get-Item -LiteralPath $rootPath) + @(Get-ChildItem -LiteralPath $rootPath -Recurse -Force)) {
        if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked package input forbidden' }
        if ($entry.Name -match '^\.env($|\.)|^(profiles|userData|\.cache|node_modules)$') { throw 'Unexpected package input' }
    }
}
$runtimeFiles = @(Get-ChildItem -LiteralPath $runtimeRoot -Recurse -File)
$buildFiles = @(Get-ChildItem -LiteralPath $buildRoot -Recurse -File)
$requiredBytes = (($runtimeFiles + $buildFiles | Measure-Object Length -Sum).Sum * 2) + 104857600
if ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($destination)).AvailableFreeSpace -lt $requiredBytes) { throw 'Insufficient space for package and archive' }

$workId = [Guid]::NewGuid().ToString('N')
$stage = Join-Path $artifactRoot "$product-stage-$workId"
$backup = Join-Path $artifactRoot "$product-previous-$workId"

function Remove-TemporaryPackage([string]$Folder) {
    $resolved = (Resolve-Path -LiteralPath $Folder).Path
    if ((Split-Path -Parent $resolved) -ne $artifactRoot -or $resolved -notin @($stage,$backup)) {
        throw 'Temporary package outside artifact directory'
    }
    $null = Get-PackageFiles $resolved
    Remove-Item -LiteralPath $resolved -Recurse -Force
}

New-Item -ItemType Directory -Path $stage | Out-Null
try {
    foreach ($item in Get-ChildItem -LiteralPath $runtimeRoot -Force) { Copy-Item -LiteralPath $item.FullName -Destination $stage -Recurse }
    Move-Item -LiteralPath (Join-Path $stage 'electron.exe') -Destination (Join-Path $stage $executable)
    $appRoot = Join-Path $stage 'resources/app'
    New-Item -ItemType Directory -Path $appRoot | Out-Null
    Copy-Item -LiteralPath $buildRoot -Destination (Join-Path $appRoot 'out') -Recurse
    Copy-Item -LiteralPath (Join-Path $projectRoot 'docs/third-party/adblock') -Destination (Join-Path $appRoot 'third-party-adblock') -Recurse
    $package = [ordered]@{name=$appPackage.name;productName=$product;version=$versionInfo.package;private=$true;main='out/main/index.js'}
    [IO.File]::WriteAllText((Join-Path $appRoot 'package.json'), ($package | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
    Copy-Item -LiteralPath (Join-Path $projectRoot 'docs/WINDOWS_CALISTIR_TR.txt') -Destination (Join-Path $stage 'BASLAT_TR.txt')
    foreach ($source in $runtimeFiles + $buildFiles) {
        $isRuntime = $source.FullName.StartsWith($runtimeRoot + '\', [StringComparison]::OrdinalIgnoreCase)
        $relative = $source.FullName.Substring($(if ($isRuntime) { $runtimeRoot.Length } else { $buildRoot.Length }) + 1)
        $copied = if ($isRuntime) { Join-Path $stage $(if ($relative -eq 'electron.exe') { $executable } else { $relative }) } else { Join-Path $appRoot ('out/' + $relative) }
        if ((Get-FileHash -LiteralPath $source.FullName -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $copied -Algorithm SHA256).Hash) { throw 'Copied file differs' }
    }
    $exePath = Join-Path $stage $executable
    & (Join-Path $PSScriptRoot 'set-windows-icon.ps1') -Executable $exePath -Icon (Join-Path $appRoot 'out/main/wizuard.ico')
    $exe = Get-Item -LiteralPath $exePath
    [ordered]@{productName=$product;appVersion=$versionInfo.display;packageVersion=$versionInfo.package;electronVersion=$expected;architecture='win32-x64';format='unpacked-folder';executable=$executable;executableFileVersion=$exe.VersionInfo.FileVersion;executableProductVersion=$exe.VersionInfo.ProductVersion;executableResourcesModified=$true;appCodeSigned=$false;runtimeFiles=$runtimeFiles.Count;newDownloads=0;backend='not-connected';ui='DevShell'} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stage 'PACKAGE_INFO.json') -Encoding utf8
    $manifest = foreach ($file in Get-ChildItem -LiteralPath $stage -Recurse -File) {
        (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant() + '  ' + $file.FullName.Substring($stage.Length + 1).Replace('\','/')
    }
    [IO.File]::WriteAllLines((Join-Path $stage 'SHA256SUMS.txt'), [string[]]($manifest | Sort-Object), [Text.UTF8Encoding]::new($false))

    if (Test-Path -LiteralPath $destination) {
        if (-not $Latest) { throw 'Preserve existing package; choose a new build revision' }
        $running = Get-Process -Name $product -ErrorAction SilentlyContinue | Where-Object {
            $_.Path -eq (Join-Path $destination $executable)
        }
        if ($running) { throw "Close $product, then run the build again to update the EXE." }
        try { [IO.Directory]::Move($destination, $backup) }
        catch { throw "Close $product, then run the build again to update the EXE." }
    }
    try {
        [IO.Directory]::Move($stage, $destination)
    } catch {
        if (Test-Path -LiteralPath $backup) { [IO.Directory]::Move($backup, $destination) }
        throw
    }
    if (Test-Path -LiteralPath $backup) { Remove-TemporaryPackage $backup }
} finally {
    if (Test-Path -LiteralPath $stage) { Remove-TemporaryPackage $stage }
}
Write-Output "WINDOWS_FOLDER_VERIFIED path=$destination files=$($manifest.Count) bytes=$((Get-ChildItem -LiteralPath $destination -Recurse -File | Measure-Object Length -Sum).Sum)"
