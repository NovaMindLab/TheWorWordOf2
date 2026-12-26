param(
  [string]$Version = '',
  [string]$Message = '',
  [switch]$NoWait,
  [switch]$Download
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Fail([string]$msg) { Write-Host "[失败] $msg" -ForegroundColor Red; exit 1 }
function Info([string]$msg) { Write-Host "[发布] $msg" -ForegroundColor Cyan }

# ---------- 1. 环境检查 ----------
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail '未找到 git' }
$branch = (& git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne 'main') { Fail "当前分支为 $branch，请先切回 main 再发布" }
$dirty = (& git status --porcelain)
if ($dirty) {
  Write-Host $dirty
  Fail '工作区有未提交改动，请先提交或清理后再发布'
}

$pkg = Get-Content -LiteralPath 'package.json' -Raw -Encoding UTF8 | ConvertFrom-Json
$current = [string]$pkg.version

# ---------- 2. 计算并校验版本号 ----------
if (-not $Version) {
  $parts = $current.Split('.')
  if ($parts.Count -ne 3) { Fail "当前版本号无法解析: $current" }
  $Version = "{0}.{1}.{2}" -f $parts[0], $parts[1], ([int]$parts[2] + 1)
}
$Version = $Version.Trim().TrimStart('v')
if ($Version -notmatch '^\d+\.\d+\.\d+$') { Fail "版本号格式应为 x.y.z，例如 1.0.1（收到: $Version）" }
$tag = "v$Version"
& git rev-parse -q --verify "refs/tags/$tag" *> $null
if ($LASTEXITCODE -eq 0) { Fail "标签 $tag 已存在" }

Info "当前版本 $current -> 发布版本 $Version"

# ---------- 3. 更新 package.json 版本并提交 ----------
$raw = Get-Content -LiteralPath 'package.json' -Raw -Encoding UTF8
$raw = [regex]::Replace($raw, '("version"\s*:\s*")[^"]*(")', '${1}' + $Version + '${2}', 1)
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'package.json'), $raw, (New-Object System.Text.UTF8Encoding($false)))

& git add -A
if ($LASTEXITCODE -ne 0) { Fail 'git add 失败' }
$staged = (& git status --porcelain)
if ($staged) {
  $commitMsg = if ($Message) { $Message } else { "chore(release): $tag" }
  & git commit -m $commitMsg
  if ($LASTEXITCODE -ne 0) { Fail 'git commit 失败' }
} else {
  Info '版本号未变化，跳过提交'
}
& git tag -a $tag -m "万域争锋 $tag"
if ($LASTEXITCODE -ne 0) { Fail "创建标签 $tag 失败" }

Info "推送 main 与标签 $tag 到 GitHub ..."
& git push origin HEAD
if ($LASTEXITCODE -ne 0) { Fail '推送 main 失败' }
& git push origin $tag
if ($LASTEXITCODE -ne 0) { Fail "推送标签 $tag 失败" }

# ---------- 4. 解析仓库信息与 GitHub 凭据 ----------
$remote = (& git remote get-url origin).Trim() -replace '\.git$', ''
if ($remote -notmatch 'github\.com[:/]([^/]+)/(.+)$') { Fail "无法解析 origin 仓库地址: $remote" }
$owner = $Matches[1]
$repo = $Matches[2]

$repoUrl = "https://github.com/$owner/$repo"
$actionsUrl = "$repoUrl/actions"
$releaseUrl = "$repoUrl/releases/tag/$tag"
Info "仓库: $repoUrl"
Info "构建进度: $actionsUrl"
Info "发布页面: $releaseUrl"

if ($NoWait) { exit 0 }

$token = $null
$credIn = $null
try {
  # 借用本机已保存的 GitHub 凭据（git credential manager），仅用于查询构建状态
  $credIn = Join-Path $env:TEMP "wyzf-cred-$PID.txt"
  [System.IO.File]::WriteAllText($credIn, "protocol=https`nhost=github.com`n`n", (New-Object System.Text.ASCIIEncoding))
  $credOut = cmd /c "git credential fill < `"$credIn`" 2>nul"
  foreach ($line in $credOut) {
    if ([string]$line -match '^password=(.+)$') { $token = $Matches[1].Trim(); break }
  }
} catch { $token = $null }
finally { if ($credIn) { Remove-Item $credIn -Force -ErrorAction SilentlyContinue } }

if (-not $token) {
  Write-Host '[提示] 未获取到 GitHub 凭据，无法自动等待构建结果，请打开上面的 Actions 页面查看' -ForegroundColor Yellow
  exit 0
}

$headers = @{
  Authorization            = "Bearer $token"
  Accept                   = 'application/vnd.github+json'
  'X-GitHub-Api-Version'   = '2022-11-28'
  'User-Agent'             = 'wyzf-publish'
}
$sha = (& git rev-parse "$tag^{commit}").Trim()

# ---------- 5. 等待 Actions 构建完成 ----------
Info '等待 GitHub Actions 构建 ...'
$run = $null
for ($i = 0; $i -lt 60; $i++) {
  try {
    $runs = Invoke-RestMethod -Uri "https://api.github.com/repos/$owner/$repo/actions/runs?event=push&head_sha=$sha" -Headers $headers
    $candidate = $runs.workflow_runs | Where-Object { $_.path -like '*release.yml*' } | Select-Object -First 1
    if ($candidate) { $run = $candidate; break }
  } catch { }
  Start-Sleep -Seconds 5
}
if (-not $run) {
  Write-Host '[提示] 未找到对应的 Actions 运行记录，请打开 Actions 页面查看' -ForegroundColor Yellow
  exit 0
}
Info "构建地址: $($run.html_url)"

$lastStatus = ''
while ($run.status -ne 'completed') {
  Start-Sleep -Seconds 10
  $run = Invoke-RestMethod -Uri $run.url -Headers $headers
  $state = $run.status
  if ($run.conclusion) { $state = "$state/$($run.conclusion)" }
  if ($state -ne $lastStatus) {
    $lastStatus = $state
    Info "构建状态: $state"
  }
}
if ($run.conclusion -ne 'success') {
  Fail "构建未成功（$($run.conclusion)），详情见 $($run.html_url)"
}
Info "构建与签名完成: $($run.html_url)"
Info "发布页面: $releaseUrl"

# ---------- 6. 可选：下载发布产物 ----------
if ($Download) {
  $outDir = Join-Path $PSScriptRoot (Join-Path 'release' $tag)
  New-Item -ItemType Directory -Force -Path $outDir | Out-Null
  $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$owner/$repo/releases/tags/$tag" -Headers $headers
  foreach ($asset in $release.assets) {
    $dest = Join-Path $outDir $asset.name
    Info "下载 $($asset.name) ..."
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $dest -Headers @{ Authorization = "Bearer $token" } -UseBasicParsing
  }
  Info "产物已下载到 $outDir"
}
