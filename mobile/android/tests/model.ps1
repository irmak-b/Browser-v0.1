param(
    [Parameter(Mandatory = $true)][string]$JavaHome
)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$source = Join-Path $project 'app/src/main/java/dev/browsercore/mobile'
$classes = Join-Path $project 'build/model-tests'
$javac = Join-Path $JavaHome 'bin/javac.exe'
$java = Join-Path $JavaHome 'bin/java.exe'
New-Item -ItemType Directory -Path $classes -Force | Out-Null
$model = @('UrlPolicy.java', 'FilterRules.java', 'BrowserRecords.java', 'PopupIntent.java', 'DatabaseService.java') |
    ForEach-Object { Join-Path $source $_ }
& $javac -encoding UTF-8 --release 17 -d $classes @model (Join-Path $PSScriptRoot 'ModelTest.java')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $java -classpath $classes dev.browsercore.mobile.ModelTest
exit $LASTEXITCODE
