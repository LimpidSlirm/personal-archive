#requires -Version 5.1
<#
.SYNOPSIS
    构建 Windows 便携版并发布到 GitHub Release。

.DESCRIPTION
    一条命令完成：版本校验 → 单元测试 → 构建渲染进程与主进程 → 打包 exe
    → 提交版本变更 → 推送到 GitHub → 打 tag → 创建 Release → 上传附件并校验哈希。

.PARAMETER Version
    指定要发布的版本号（如 1.2.1）。省略时使用 package.json 中的版本。
    与当前版本不同会自动执行 npm version（不生成 git tag）。

.PARAMETER NotesFile
    自定义发布说明的 Markdown 文件。省略时根据 git 提交记录自动生成。

.PARAMETER Draft
    创建为草稿 Release（不对外可见）。

.PARAMETER Prerelease
    标记为预发布版本。

.PARAMETER SkipTests
    跳过单元测试。

.PARAMETER SkipBuild
    跳过测试与构建，直接使用 release 目录中已有的 exe。

.PARAMETER AllowDirty
    允许工作区存在未提交改动。

.PARAMETER Update
    tag 与 Release 已存在时，允许重新上传附件（--clobber）。

.PARAMETER DryRun
    只打印将要执行的步骤，不做任何修改。

.EXAMPLE
    powershell -File scripts\release.ps1

.EXAMPLE
    powershell -File scripts\release.ps1 -Version 1.2.1

.EXAMPLE
    powershell -File scripts\release.ps1 -Version 1.2.1 -NotesFile .\notes.md -Draft
#>
[CmdletBinding()]
param(
    [string]$Version,
    [string]$NotesFile,
    [switch]$Draft,
    [switch]$Prerelease,
    [switch]$SkipTests,
    [switch]$SkipBuild,
    [switch]$AllowDirty,
    [switch]$Update,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$repoRoot = Split-Path -Parent $PSScriptRoot
$tempFiles = New-Object System.Collections.Generic.List[string]

function Write-Step {
    param([string]$Message)
    Write-Host ''
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Write-Info {
    param([string]$Message)
    Write-Host "    $Message" -ForegroundColor DarkGray
}

function Write-Warn {
    param([string]$Message)
    Write-Host "!   $Message" -ForegroundColor Yellow
}

function Invoke-Task {
    param([string]$Description, [scriptblock]$Script)
    Write-Step $Description
    if ($DryRun) {
        Write-Info '(dry-run) 跳过执行'
        return
    }
    & $Script
    if ($LASTEXITCODE -ne 0) {
        throw "$Description 失败（exit code $LASTEXITCODE）"
    }
}

function Invoke-Capture {
    param([scriptblock]$Script)
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $Script 2>$null
        return @{ Output = $output; ExitCode = $LASTEXITCODE }
    }
    finally {
        $ErrorActionPreference = $previous
    }
}

function Test-NativeSuccess {
    param([scriptblock]$Script)
    $result = Invoke-Capture $Script
    return ($result.ExitCode -eq 0)
}

function Write-Utf8NoBom {
    param([string]$Path, [string]$Text)
    [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

try {
    Push-Location $repoRoot

    # ---------- 环境检查 ----------
    Write-Step '检查环境'

    if (-not (Test-Path (Join-Path $repoRoot 'package.json'))) {
        throw "未找到 package.json，请在项目目录中运行（当前：$repoRoot）"
    }

    $packagePath = Join-Path $repoRoot 'package.json'
    $package = Get-Content $packagePath -Raw | ConvertFrom-Json
    $currentVersion = [string]$package.version

    if ($Version) {
        if ($Version -notmatch '^\d+\.\d+\.\d+$') {
            throw "版本号格式不正确：$Version（示例：1.3.0）"
        }
        $targetVersion = $Version
    } else {
        $targetVersion = $currentVersion
    }

    $tag = "v$targetVersion"
    $assetName = "PersonalArchive-$targetVersion.exe"
    $exePath = Join-Path $repoRoot "release\$assetName"

    Write-Info "项目目录：$repoRoot"
    Write-Info "发布版本：$tag"
    Write-Info "安装包名：$assetName"

    if (-not (Test-NativeSuccess { git rev-parse --is-inside-work-tree })) {
        throw '当前目录不是 Git 仓库'
    }

    $ghCommand = Get-Command gh -ErrorAction SilentlyContinue
    $ghPath = $null
    if ($ghCommand) {
        $ghPath = ($ghCommand | Select-Object -First 1).Source
    }
    if (-not $ghPath) {
        $candidates = @(
            (Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'),
            (Join-Path $env:LOCALAPPDATA 'Programs\GitHub CLI\gh.exe')
        )
        foreach ($candidate in $candidates) {
            if ($candidate -and (Test-Path $candidate)) { $ghPath = $candidate; break }
        }
    }
    if (-not $ghPath) {
        throw '未找到 GitHub CLI。请先安装：winget install --id GitHub.cli'
    }
    $ghDir = Split-Path -Parent $ghPath
    if ($env:Path -notlike "*$ghDir*") { $env:Path = "$ghDir;$env:Path" }
    Write-Info "GitHub CLI：$ghPath"

    if (-not (Test-NativeSuccess { & $ghPath auth status })) {
        throw 'GitHub CLI 未登录。请先运行：gh auth login'
    }

    $dirty = (& git status --porcelain) | Where-Object { $_ -ne '' }
    if ($dirty -and -not $AllowDirty) {
        Write-Warn '工作区存在未提交改动：'
        $dirty | Select-Object -First 10 | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkYellow }
        throw '请先提交或暂存改动，或加 -AllowDirty 跳过检查'
    }

    # ---------- 版本变更 ----------
    $versionBumped = $false
    if ($targetVersion -ne $currentVersion) {
        Write-Step "更新版本号：$currentVersion -> $targetVersion"
        if ($DryRun) {
            Write-Info "(dry-run) npm version $targetVersion --no-git-tag-version"
        } else {
            & npm version $targetVersion --no-git-tag-version --allow-same-version
            if ($LASTEXITCODE -ne 0) { throw "更新版本号失败（exit code $LASTEXITCODE）" }
            $package = Get-Content $packagePath -Raw | ConvertFrom-Json
            $targetVersion = [string]$package.version
            $assetName = "PersonalArchive-$targetVersion.exe"
            $exePath = Join-Path $repoRoot "release\$assetName"
            $versionBumped = $true
        }
    }

    # ---------- 测试与构建 ----------
    if ($SkipBuild) {
        Write-Step '跳过测试与构建'
        Write-Info "直接使用：$exePath"
        if (-not (Test-Path $exePath)) {
            throw "找不到 $exePath，请先执行 npm run dist 或去掉 -SkipBuild"
        }
    } else {
        if (-not $SkipTests) {
            Invoke-Task '运行单元测试' { npm test }
        }

        Invoke-Task '构建渲染进程与主进程' { npm run build }

        Invoke-Task '打包 Windows 便携版' { npx electron-builder --win portable }

        if (-not $DryRun -and -not (Test-Path $exePath)) {
            throw "打包完成但未找到 $exePath"
        }
    }

    # ---------- 附件信息 ----------
    $sizeBytes = 0
    $sha256 = ''
    if (-not $DryRun) {
        $file = Get-Item $exePath
        $sizeBytes = $file.Length
        $sha256 = (Get-FileHash -Path $exePath -Algorithm SHA256).Hash.ToLowerInvariant()
        Write-Step '校验安装包'
        Write-Info ("大小：{0:N1} MB" -f ($sizeBytes / 1MB))
        Write-Info "SHA-256：$sha256"
    }

    # ---------- 发布说明 ----------
    Write-Step '准备发布说明'
    $notesPath = $null
    if ($NotesFile) {
        if (-not (Test-Path $NotesFile)) { throw "找不到发布说明文件：$NotesFile" }
        $notesPath = (Resolve-Path $NotesFile).Path
        Write-Info "使用自定义说明：$notesPath"
    } else {
        $previousTag = ''
        if (-not $DryRun) {
            [void](Invoke-Capture { git fetch --tags --quiet })
        }
        $describe = Invoke-Capture { git describe --tags --abbrev=0 HEAD }
        if ($describe.ExitCode -eq 0 -and $describe.Output) {
            $previousTag = ([string]$describe.Output).Trim()
        }

        if ($previousTag -and $previousTag -ne $tag) {
            $logRange = "$previousTag..HEAD"
        } else {
            $logRange = 'HEAD'
        }

        $logLines = (& git log $logRange --no-merges --pretty=format:'- %s') -join "`n"
        if (-not $logLines) { $logLines = '- 无提交记录' }

        $sizeMb = if ($DryRun) { '—' } else { '{0:N1}' -f ($sizeBytes / 1MB) }
        $shaText = if ($DryRun) { '（构建后计算）' } else { $sha256 }

        $notes = @"
## 个人资料库 $tag

Windows 免安装便携版，双击即可运行，数据保存在本机。

### 下载

- ``$assetName``（$sizeMb MB）
- SHA-256：``$shaText``

下载地址：https://github.com/LimpidSlirm/personal-archive/releases/download/$tag/$assetName

### 本次变更

$logLines

### 使用提示

- 首次启动会在 ``文档\PersonalArchive`` 创建资料库
- 数据完全离线，建议定期在「设置与备份」中做完整备份
"@

        $notesPath = Join-Path ([System.IO.Path]::GetTempPath()) "personal-archive-notes-$tag.md"
        if (-not $DryRun) {
            Write-Utf8NoBom -Path $notesPath -Text $notes
            $tempFiles.Add($notesPath)
        }
        Write-Info "自动生成说明：$notesPath（基于 $logRange）"
    }

    # ---------- 提交与推送 ----------
    if ($versionBumped) {
        Invoke-Task "提交版本变更 $tag" {
            git add package.json package-lock.json
            git commit -m "chore(release): $tag"
        }
    }

    $ahead = Invoke-Capture { git rev-list --count 'origin/main..HEAD' }
    $aheadCount = 1
    if ($ahead.ExitCode -eq 0 -and $ahead.Output) {
        $aheadCount = [int]([string]$ahead.Output).Trim()
    } else {
        Write-Warn '无法读取 origin/main，稍后将直接推送'
    }
    if ([int]$aheadCount -gt 0) {
        Invoke-Task '推送提交到 origin/main' { git push origin main }
    } else {
        Write-Step '推送提交到 origin/main'
        Write-Info '没有待推送的提交'
    }

    # ---------- tag 与 Release ----------
    $remoteTag = Invoke-Capture { git ls-remote --tags origin "refs/tags/$tag" }
    $tagExists = [bool]($remoteTag.ExitCode -eq 0 -and $remoteTag.Output)

    $releaseExists = Test-NativeSuccess { & $ghPath release view $tag }

    if ($tagExists -or $releaseExists) {
        if (-not $Update) {
            throw "tag 或 Release $tag 已存在。升级版本号后重试，或加 -Update 覆盖同名附件"
        }
        Write-Warn "Release $tag 已存在，将覆盖同名附件"
    } else {
        Invoke-Task "创建并推送 tag $tag" {
            git tag -a $tag -m "Release $tag"
            if ($LASTEXITCODE -ne 0) { throw "创建 tag 失败（exit code $LASTEXITCODE）" }
            git push origin $tag
        }
    }

    $releaseTitle = "$tag — 个人资料库桌面应用"

    if ($releaseExists) {
        Invoke-Task "上传附件到 $tag（覆盖同名文件）" {
            & $ghPath release upload $tag $exePath --clobber
        }
    } else {
        Invoke-Task "创建 Release $tag 并上传附件" {
            $ghArgs = @(
                'release', 'create', $tag, $exePath,
                '--title', $releaseTitle,
                '--notes-file', $notesPath,
                '--target', 'main'
            )
            if ($Draft) { $ghArgs += '--draft' }
            if ($Prerelease) { $ghArgs += '--prerelease' }
            & $ghPath @ghArgs
        }
    }

    # ---------- 结果 ----------
    if ($DryRun) {
        Write-Step 'dry-run 完成'
        Write-Host '    所有检查通过，去掉 -DryRun 即可正式发布。' -ForegroundColor Green
    } else {
        $url = (& $ghPath release view $tag --json url --jq '.url')
        Write-Step '发布完成'
        Write-Host "    Release：$url" -ForegroundColor Green
        Write-Host ("    附件：{0}（{1:N1} MB）" -f $assetName, ($sizeBytes / 1MB))
        Write-Host "    SHA-256：$sha256"
    }
}
finally {
    foreach ($path in $tempFiles) {
        if ($path -and (Test-Path $path)) { Remove-Item $path -Force -ErrorAction SilentlyContinue }
    }
    Pop-Location
}
