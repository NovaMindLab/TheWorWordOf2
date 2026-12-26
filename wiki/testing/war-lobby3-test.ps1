# ============ 《万域争锋》第三批验收测试 ============
# 覆盖：跨设备管理员 + 实名防线（暗号 917813 / 不符即退出）/ 管理员资金账户入账校验（正数且金额一致才发货）
#       量子密码锁（观测即换密）/ 提现二维码 / 兑换码（全群 + 好友私发）/ 坑式战壕 · 停机坪 · 直升机坪
#       导弹「存入 → 发射模式 → 发射」两阶段 / 画质提升一档 / 全站防御最高等级
$ErrorActionPreference = 'Stop'
Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*remote-debugging-port=9228*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 800
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' }
$profile = Join-Path $env:TEMP ('war-smoke-profile-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
# 每次验收从干净的核心服务开始（管理员档案全机唯一，需重置核心数据）
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*vault-relay.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 500
$coreFile = Join-Path $env:LOCALAPPDATA 'WYZF\core.dat'
if (Test-Path $coreFile) { Remove-Item $coreFile -Force }
Start-Process -FilePath 'node' -ArgumentList '"C:\Users\houqx\Documents\Trae-CN\default\vault-relay.js"' -WindowStyle Hidden
for ($ri = 0; $ri -lt 12; $ri++) {
  Start-Sleep -Milliseconds 400
  try { Invoke-WebRequest 'http://127.0.0.1:8095/api/vault/ping' -TimeoutSec 2 -UseBasicParsing | Out-Null; break } catch {}
}
$proc = Start-Process -FilePath $chrome -ArgumentList @('--headless=new', '--remote-debugging-port=9228', "--user-data-dir=$profile", '--window-size=1440,900', '--no-first-run', '--disable-gpu', '--no-default-browser-check', 'http://127.0.0.1:8080/') -PassThru
$script:pass = 0
$script:fail = 0
$ws = $null
try {
  Start-Sleep -Seconds 3
  $targets = Invoke-RestMethod 'http://127.0.0.1:9228/json'
  $page = $targets | Where-Object { $_.type -eq 'page' -and $_.url -like '*127.0.0.1:8080*' } | Select-Object -First 1
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ws.ConnectAsync([Uri]$page.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
  $script:seq = 0
  function Send-Cdp([string]$method, $params) {
    $script:seq++
    $msg = @{ id = $script:seq; method = $method; params = $params } | ConvertTo-Json -Depth 30 -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($msg)
    $ws.SendAsync((New-Object System.ArraySegment[byte] -ArgumentList @(,$bytes)), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).Wait()
    while ($true) {
      $buffer = New-Object byte[] 4194304
      $ms = New-Object System.IO.MemoryStream
      do {
        $res = $ws.ReceiveAsync((New-Object System.ArraySegment[byte] -ArgumentList @(,$buffer)), [Threading.CancellationToken]::None).Result
        $ms.Write($buffer, 0, $res.Count)
      } while (-not $res.EndOfMessage)
      $obj = ([Text.Encoding]::UTF8.GetString($ms.ToArray())) | ConvertFrom-Json
      if ($obj.id -eq $script:seq) { return $obj }
    }
  }
  function Eval([string]$expr) {
    $r = Send-Cdp 'Runtime.evaluate' @{ expression = $expr; returnByValue = $true; awaitPromise = $true }
    if ($r.result.exceptionDetails) { return @{ exception = ($r.result.exceptionDetails | ConvertTo-Json -Depth 8 -Compress) } }
    return $r.result.result.value
  }
  function Show([string]$label, $value) {
    Write-Output ("=== $label ===")
    if ($null -eq $value) { Write-Output 'null' } else { Write-Output ($value | ConvertTo-Json -Depth 12 -Compress) }
  }
  function SaveShot([string]$name) {
    $r = Send-Cdp 'Page.captureScreenshot' @{ format = 'png' }
    [IO.File]::WriteAllBytes((Join-Path $env:TEMP $name), [Convert]::FromBase64String($r.result.data))
  }
  function Wait-Ready([int]$tries) {
    for ($i = 0; $i -lt $tries; $i++) {
      Start-Sleep -Milliseconds 500
      $r = Eval "(function(){try{var g=window.__warSmoke();return !!(g && g.mapTexture);}catch(e){return false;}})()"
      if ($r -eq $true) { return $true }
    }
    return $false
  }
  function Wait-Expr([string]$expr, [int]$tries) {
    for ($i = 0; $i -lt $tries; $i++) {
      Start-Sleep -Milliseconds 400
      $r = Eval $expr
      if ($r -eq $true) { return $true }
    }
    return $false
  }
  function Check([string]$name, $cond) {
    if ($cond -eq $true) { $script:pass++; Write-Output "PASS $name" }
    else { $script:fail++; Write-Output "FAIL $name" }
  }
  function Logout-Page {
    Eval '(function(){ var ov=document.getElementById("lobbyOverlay"); if(ov && !ov.classList.contains("hidden")){ var c=document.querySelector("#lobbyPanel .lp-close"); if(c)c.click(); } window.LobbyAuth.logout("manual"); return true; })()' | Out-Null
    Start-Sleep -Milliseconds 700
  }
  function Close-Panel {
    Eval '(function(){ var c=document.querySelector("#lobbyPanel .lp-close"); if(c)c.click(); return true; })()' | Out-Null
    Start-Sleep -Milliseconds 350
  }
  # 取 6 位验证码（提示文本里第一段 6 位数字）
  function Send-Code([string]$btn, [string]$hint) {
    Eval ('document.getElementById("' + $btn + '").click(); true') | Out-Null
    Start-Sleep -Milliseconds 800
    $h = [string](Eval ('document.getElementById("' + $hint + '").textContent'))
    return [regex]::Match($h, '\d{6}').Groups[0].Value
  }
  function Login-As([string]$acc, [string]$pwd, [string]$phone) {
    Eval ('(function(){ document.getElementById("loginAccount").value="' + $acc + '"; document.getElementById("loginPwd").value="' + $pwd + '"; document.getElementById("loginPhone").value="' + $phone + '"; return true; })()') | Out-Null
    $code = Send-Code 'loginSendCode' 'loginCodeHint'
    Eval ('(function(){ document.getElementById("loginCode").value="' + $code + '"; document.getElementById("loginForm").requestSubmit(); return true; })()') | Out-Null
    Start-Sleep -Milliseconds 550
    return $code
  }
  function Fill-Real([string]$name, [string]$phone, [string]$birth, [string]$code) {
    Eval ('(function(){ document.getElementById("realName").value="' + $name + '"; document.getElementById("realPhone").value="' + $phone + '"; document.getElementById("realBirth").value="' + $birth + '"; document.getElementById("realCode").value="' + $code + '"; document.getElementById("realForm").requestSubmit(); return true; })()') | Out-Null
  }
  function Open-AdminConsole {
    Eval 'document.getElementById("railSettings").click(); true' | Out-Null
    Start-Sleep -Milliseconds 450
    Eval '(function(){ var b=document.getElementById("setAdmin"); if(b)b.click(); return !!b; })()' | Out-Null
    Start-Sleep -Milliseconds 450
    $code = Send-Code 'admSend' 'admHint'
    Eval ('(function(){ document.getElementById("admCode").value="' + $code + '"; document.getElementById("admGo").click(); return true; })()') | Out-Null
    Start-Sleep -Milliseconds 600
  }

  Send-Cdp 'Runtime.enable' @{} | Out-Null
  Send-Cdp 'Page.enable' @{} | Out-Null
  Eval 'window.__errs = []; window.addEventListener("error", function(e){ window.__errs.push(((e.error && e.error.stack) || e.message) + " @" + (e.filename||"") + ":" + (e.lineno||"")); }); window.addEventListener("unhandledrejection", function(e){ window.__errs.push("REJECT: " + ((e.reason && e.reason.stack) || e.reason)); }); true' | Out-Null

  # ---------- T1 登录页：实名防线提示、授权码表单已移除 ----------
  $t1 = Eval '(function(){ var pts=Array.prototype.slice.call(document.querySelectorAll(".auth-points li")); return { login: !document.getElementById("loginScreen").classList.contains("hidden"), real: !!document.getElementById("realForm"), bind: !!document.getElementById("bindForm"), point: pts.some(function(li){ return li.textContent.indexOf("管理员实名防线")>=0; }), lock: pts.some(function(li){ return li.textContent.indexOf("加密保护")>=0 || li.textContent.indexOf("资金到账校验")>=0; }) }; })()'
  Show 'T1-login-page' $t1
  Check 'T1-real-gate-present' ($t1.login -eq $true -and $t1.real -eq $true -and $t1.bind -eq $false -and $t1.point -eq $true -and $t1.lock -eq $true)
  SaveShot 'war-b3-01-login.png'

  # ---------- T2 注册 admin01 → 首次建立管理员实名档案（暗号 917813） ----------
  Eval 'document.getElementById("authTabReg").click(); true' | Out-Null
  Eval 'document.getElementById("regAccount").value="admin01"; document.getElementById("regPhone").value="13800011111"; document.getElementById("regSendCode").click(); true' | Out-Null
  Start-Sleep -Milliseconds 750
  $code1 = [regex]::Match([string](Eval 'document.getElementById("regCodeHint").textContent'), '\d{6}').Groups[0].Value
  Check 'T2a-reg-code-sent' ($code1.Length -eq 6)
  Eval ('document.getElementById("regCode").value="' + $code1 + '"; document.getElementById("regForm").requestSubmit(); true') | Out-Null
  Start-Sleep -Milliseconds 450
  $t2w = Eval '(function(){ document.getElementById("newPwd").value="abc12345"; document.getElementById("newPwd2").value="abc12345"; document.getElementById("pwdForm").requestSubmit(); return { err: document.getElementById("pwdError").textContent, still: !document.getElementById("pwdForm").classList.contains("hidden") }; })()'
  Check 'T2b-weak-pwd-rejected' ($t2w.still -eq $true -and $t2w.err.Length -gt 0)
  Eval '(function(){ document.getElementById("newPwd").value="war2026hl"; document.getElementById("newPwd2").value="war2026hl"; document.getElementById("pwdForm").requestSubmit(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 550
  Eval 'document.querySelectorAll("#authAvatarGrid .avatar-cell")[1].click(); document.getElementById("avatarForm").requestSubmit(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t2a = Eval '(function(){ return { shown: !document.getElementById("realForm").classList.contains("hidden"), title: document.getElementById("realTitle").textContent, skip: !document.getElementById("realSkip").classList.contains("hidden"), acct: window.Wallet.state.adminAccount }; })()'
  Show 'T2c-claim-form' $t2a
  Check 'T2c-claim-form-shown' ($t2a.shown -eq $true -and $t2a.title -like '*首次建立*' -and $t2a.skip -eq $true -and $null -eq $t2a.acct)
  SaveShot 'war-b3-02-claim.png'
  # 暗号错误 → 不能成为管理员
  Fill-Real '侯子桓' '13800011111' '1990-01-01' '123456'
  Start-Sleep -Milliseconds 450
  $t2b = Eval '(function(){ return { err: document.getElementById("realError").textContent, still: !document.getElementById("realForm").classList.contains("hidden"), acct: window.Wallet.state.adminAccount }; })()'
  Show 'T2d-wrong-secret' $t2b
  Check 'T2d-wrong-secret-rejected' ($t2b.still -eq $true -and $null -eq $t2b.acct -and $t2b.err -like '*暗号*')
  # 暗号正确 → 建立首份档案（基准）
  Eval 'window.__t0 = Date.now(); true' | Out-Null
  Fill-Real '侯子桓' '13800011111' '1990-01-01' '917813'
  $t2eOk = Wait-Expr '(document.getElementById("bootScreen").classList.contains("hidden") === true && document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 40
  $firstMs = Eval '(Date.now() - window.__t0)'
  Show 'T2e-first-boot-ms' $firstMs
  Check 'T2e-first-boot-long' ($t2eOk -eq $true -and $firstMs -ge 6500)
  $t2f = Eval '(function(){ var s=window.Wallet.state; var a=window.Wallet.current(); return { acct:s.adminAccount, real:s.adminReal?s.adminReal.name:"", phone:s.adminReal?s.adminReal.phone:"", admin:window.Wallet.isAdmin(a), role:window.Wallet.roleOf(a), time:document.getElementById("lgTime").textContent, dia:document.getElementById("lgDiamond").textContent, title:document.getElementById("lgTitle").textContent }; })()'
  Show 'T2f-admin-established' $t2f
  Check 'T2f-admin-established' ($t2f.acct -eq 'admin01' -and $t2f.real -eq '侯子桓' -and $t2f.phone -eq '13800011111' -and $t2f.admin -eq $true -and $t2f.role -eq 'super' -and $t2f.time -like '*∞*' -and $t2f.dia -eq '∞')
  SaveShot 'war-b3-03-admin-lobby.png'

  # ---------- T3 跨设备：换一台“电脑”（设备指纹变化）管理员权限依旧 ----------
  $t3 = Eval '(function(){ localStorage.setItem("wyzf-device","DEV-OTHERPC"); var a=window.Wallet.current(); return { admin:window.Wallet.isAdmin(a), role:window.Wallet.roleOf(a), dev:window.Wallet.device() }; })()'
  Show 'T3-cross-device' $t3
  Check 'T3-cross-device-admin' ($t3.admin -eq $true -and $t3.role -eq 'super' -and $t3.dev -eq 'DEV-OTHERPC')

  # ---------- T4 管理员内部免费发放：不走资金账户 ----------
  Eval 'document.getElementById("railShop").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  Eval 'document.querySelectorAll("[data-buy]")[0].click(); true' | Out-Null
  Start-Sleep -Milliseconds 700
  $t4 = Eval '(function(){ var s=window.Wallet.state; var a=s.accounts.admin01; var o=a.wallet.orders[0]; return { status:o.status, price:o.price, bal:s.adminFunds.balance, led:s.adminFunds.ledger.length, dia:a.wallet.diamond }; })()'
  Show 'T4-admin-free-grant' $t4
  Check 'T4-admin-free-no-funds' ($t4.status -eq '已到账' -and $t4.price -eq 6 -and $t4.bal -eq 0 -and $t4.led -eq 0 -and $t4.dia -eq 30)
  Close-Panel

  # ---------- T5 管理员登录实名核验：信息与首份档案不符 → 立即被退出 ----------
  Logout-Page
  Login-As 'admin01' 'war2026hl' '13800011111' | Out-Null
  Start-Sleep -Milliseconds 500
  $t5a = Eval '(function(){ return { shown: !document.getElementById("realForm").classList.contains("hidden"), skip: !document.getElementById("realSkip").classList.contains("hidden"), title: document.getElementById("realTitle").textContent }; })()'
  Show 'T5a-verify-gate' $t5a
  Check 'T5a-verify-gate-shown' ($t5a.shown -eq $true -and $t5a.skip -eq $false -and $t5a.title -like '*核验*')
  SaveShot 'war-b3-04-verify.png'
  Fill-Real '李四' '13800011111' '1990-01-01' '917813'
  Start-Sleep -Milliseconds 450
  $t5b = Eval '(function(){ return { err: document.getElementById("realError").textContent, still: !document.getElementById("realForm").classList.contains("hidden") }; })()'
  Show 'T5b-mismatch' $t5b
  Check 'T5b-mismatch-error' ($t5b.still -eq $true -and $t5b.err -like '*不一致*')
  $t5cOk = Wait-Expr '(document.getElementById("loginScreen").classList.contains("hidden") === false && document.getElementById("realForm").classList.contains("hidden") === true)' 12
  $t5c = Eval '(function(){ var ev=window.Wallet.state.security.events[0]||{}; return { ev:ev.type||"", detail:ev.detail||"" }; })()'
  Show 'T5c-kicked' $t5c
  Check 'T5c-kicked-out' ($t5cOk -eq $true -and $t5c.ev -like '*实名核验失败*')
  SaveShot 'war-b3-05-kicked.png'

  # ---------- T6 信息正确 → 重新进入大厅 ----------
  Login-As 'admin01' 'war2026hl' '13800011111' | Out-Null
  Start-Sleep -Milliseconds 500
  Fill-Real '侯子桓' '13800011111' '1990-01-01' '917813'
  $t6Ok = Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 30
  $t6 = Eval '(function(){ var a=window.Wallet.current(); return { admin:window.Wallet.isAdmin(a), gate:window.Wallet.realGateMode(a) }; })()'
  Check 'T6-verify-pass' ($t6Ok -eq $true -and $t6.admin -eq $true -and $t6.gate -eq '')

  # ---------- T7 普通玩家注册：没有实名防线、没有 ∞ 特权 ----------
  Logout-Page
  Eval 'document.getElementById("authTabReg").click(); true' | Out-Null
  Eval 'document.getElementById("regAccount").value="player01"; document.getElementById("regPhone").value="13900022222"; document.getElementById("regSendCode").click(); true' | Out-Null
  Start-Sleep -Milliseconds 750
  $code2 = [regex]::Match([string](Eval 'document.getElementById("regCodeHint").textContent'), '\d{6}').Groups[0].Value
  Eval ('document.getElementById("regCode").value="' + $code2 + '"; document.getElementById("regForm").requestSubmit(); true') | Out-Null
  Start-Sleep -Milliseconds 450
  Eval '(function(){ document.getElementById("newPwd").value="war2026hl"; document.getElementById("newPwd2").value="war2026hl"; document.getElementById("pwdForm").requestSubmit(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 550
  Eval 'document.querySelectorAll("#authAvatarGrid .avatar-cell")[2].click(); document.getElementById("avatarForm").requestSubmit(); true' | Out-Null
  Start-Sleep -Milliseconds 600
  $t7a = Eval '(function(){ return { real: !document.getElementById("realForm").classList.contains("hidden"), acct: window.Wallet.state.adminAccount }; })()'
  Check 'T7a-no-gate-for-normal-player' ($t7a.real -eq $false -and $t7a.acct -eq 'admin01')
  $t7bOk = Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 30
  $t7b = Eval '(function(){ var a=window.Wallet.current(); var t=window.Wallet.timeStatus(a); return { admin:window.Wallet.isAdmin(a), label:document.getElementById("lgTimeLabel").textContent, dia:a.wallet.diamond, secs:a.wallet.todaySeconds, kind:t.kind, gate:window.Wallet.realGateMode(a), fbtn:!document.getElementById("lgFundsBtn") }; })()'
  Show 'T7b-normal-player' $t7b
  Check 'T7b-normal-player' ($t7bOk -eq $true -and $t7b.admin -eq $false -and $t7b.label -eq '今日剩余时长' -and $t7b.dia -eq 0 -and $t7b.secs -gt 0 -and $t7b.kind -eq 'today' -and $t7b.gate -eq '' -and $t7b.fbtn -eq $true)

  # ---------- T8 玩家扫码付款：钱进管理员资金账户（正数且金额一致）才发货 ----------
  Eval 'document.getElementById("railShop").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  Eval 'document.querySelectorAll("[data-buy]")[0].click(); true' | Out-Null
  Start-Sleep -Milliseconds 550
  Eval 'document.getElementById("payConfirm").click(); true' | Out-Null
  Start-Sleep -Milliseconds 450
  $t8a = Eval '(function(){ var s=window.Wallet.state; var a=s.accounts.player01; var o=a.wallet.orders[0]; return { status:o.status, dia:a.wallet.diamond, bal:s.adminFunds.balance }; })()'
  Show 'T8a-refresh-no-deliver' $t8a
  Check 'T8a-refresh-no-deliver' ($t8a.status -eq '待支付' -and $t8a.dia -eq 0 -and $t8a.bal -eq 0)
  Eval '(function(){ document.getElementById("payCashier").click(); document.getElementById("cashierPwd").value="666666"; document.getElementById("cashierPay").click(); return true; })()' | Out-Null
  $t8bOk = Wait-Expr '(window.Wallet.state.accounts.player01.wallet.orders[0].status==="已到账")' 15
  Start-Sleep -Milliseconds 600
  $t8b = Eval '(function(){ var s=window.Wallet.state; var a=s.accounts.player01; var f=s.adminFunds; var e=f.ledger[0]||{}; return { bal:f.balance, amt:e.amount, type:e.type, ref:e.ref, dia:a.wallet.diamond }; })()'
  Show 'T8b-funds-received' $t8b
  Check 'T8b-paid-into-admin-funds' ($t8bOk -eq $true -and $t8b.bal -eq 6 -and $t8b.amt -eq 6 -and $t8b.type -eq 'in' -and $t8b.dia -eq 30)
  # 资金「运输到管理员账户」途中：量子密码锁自动换密（窥探/破解即换）
  Start-Sleep -Milliseconds 1700
  $t8c = Eval '(function(){ var q=window.Wallet.qlock(); return { rot:q.rotations.length, last:q.rotations[0].reason }; })()'
  Show 'T8c-transport-qlock' $t8c
  Check 'T8c-transport-quantum-lock' ($t8c.rot -ge 2 -and ($t8c.last -like '*换密*'))
  SaveShot 'war-b3-06-paid.png'

  # ---------- T9 资金没到账（被拦截）→ 绝不发货 ----------
  Start-Sleep -Milliseconds 1800
  Eval 'document.querySelectorAll("[data-buy]")[0].click(); true' | Out-Null
  Start-Sleep -Milliseconds 550
  Eval '(function(){ window.PayAPI._skipReceipt = true; document.getElementById("payCashier").click(); document.getElementById("cashierPwd").value="666666"; document.getElementById("cashierPay").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 2000
  $t9 = Eval '(function(){ var s=window.Wallet.state; var a=s.accounts.player01; var o=a.wallet.orders[0]; return { st:o.status, blocked:o.blocked||"", dia:a.wallet.diamond, bal:s.adminFunds.balance, msg:document.getElementById("payStatus")?document.getElementById("payStatus").textContent:"" }; })()'
  Show 'T9-blocked' $t9
  Check 'T9-funds-guard-blocks' ($t9.st -eq '已支付' -and $t9.blocked.Length -gt 0 -and $t9.dia -eq 30 -and $t9.bal -eq 6 -and $t9.msg -like '*资金*')
  SaveShot 'war-b3-07-blocked.png'
  Eval 'window.PayAPI._skipReceipt = false; true' | Out-Null
  Close-Panel

  # ---------- T10 管理后台 · 用户资金：量子密码锁 + 提现二维码 ----------
  Logout-Page
  Login-As 'admin01' 'war2026hl' '13800011111' | Out-Null
  Start-Sleep -Milliseconds 500
  Fill-Real '侯子桓' '13800011111' '1990-01-01' '917813'
  Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 30 | Out-Null
  Open-AdminConsole
  Eval 'document.querySelector("[data-adm=funds]").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t10a = Eval '(function(){ var f=window.Wallet.adminFunds(); var q=window.Wallet.qlock(); return { bal:f.balance, led:f.ledger.length, pw:q.password, rot:q.rotations.length }; })()'
  Show 'T10a-funds-tab' $t10a
  Check 'T10a-funds-tab' ($t10a.bal -eq 6 -and $t10a.led -ge 1 -and $t10a.pw.Length -gt 8)
  SaveShot 'war-b3-08-funds.png'
  # 界面不再展示安全口令；底层口令观测换密仍存在（由内部安全校验触发）
  Eval 'window.Wallet.qlockObserve("管理员主动观测资金"); true' | Out-Null
  Start-Sleep -Milliseconds 450
  $t10b = Eval '(function(){ var q=window.Wallet.qlock(); var body=document.getElementById("lobbyPanel").textContent; return { pw:q.password, rot:q.rotations.length, reason:q.rotations[0].reason, observeBtn:!!document.getElementById("fundObserve"), hasWord: body.indexOf("量子")>=0 }; })()'
  Show 'T10b-qlock' $t10b
  Check 'T10b-qlock-hidden-rotates' ($t10b.pw -ne $t10a.pw -and $t10b.rot -gt $t10a.rot -and $t10b.reason -like '*观测*' -and $t10b.observeBtn -eq $false -and $t10b.hasWord -eq $false)
  # 提现二维码 → 手机扫码划转（传输过程换密）
  Eval 'document.getElementById("fundWithdraw").click(); true' | Out-Null
  Start-Sleep -Milliseconds 450
  $t10c = Eval '(function(){ var c=document.getElementById("fundQR"); var vis=document.getElementById("fundQRBox").style.display!=="none"; var dark=0; if(c){ var d=c.getContext("2d").getImageData(0,0,c.width,c.height).data; for(var i=0;i<d.length;i+=4000){ if(d[i]<80) dark++; } } return { vis:vis, dark:dark, amt:document.getElementById("fundAmt")?document.getElementById("fundAmt").value:"" }; })()'
  Show 'T10c-withdraw-qr' $t10c
  Check 'T10c-withdraw-qr-shown' ($t10c.vis -eq $true -and $t10c.dark -gt 0 -and $t10c.amt.Length -gt 0)
  SaveShot 'war-b3-09-withdraw.png'
  Eval '(function(){ document.getElementById("fundAmt").value="2"; document.getElementById("fundGo").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 550
  $t10d = Eval '(function(){ var f=window.Wallet.adminFunds(); var e=f.ledger[0]||{}; return { bal:f.balance, type:e.type, amt:e.amount, pw:window.Wallet.qlock().password }; })()'
  Show 'T10d-withdraw-done' $t10d
  Check 'T10d-withdraw-done' ($t10d.bal -eq 4 -and $t10d.type -eq 'out' -and $t10d.amt -eq 2 -and $t10d.pw -ne $t10b.pw)

  # ---- T10e~T10j 大厅左上角「管理员资金库」：真二维码（手机微信扫）→ 虹膜/面部采集 → 首次录入锁死 → 本人一致才打开 ----
  $tplA = '(function(){ var face=[],eye=[]; for(var i=0;i<64;i++){ face.push(Math.round(Math.sin(i*0.37)*1000)/1000); } for(var j=0;j<24;j++){ eye.push(Math.round(Math.cos(j*0.51)*1000)/1000); } return {v:2,face:face,eye:eye,alts:[]}; })()'
  $tplB = '(function(){ var s=12345; function rnd(){ s=(s*1103515245+12345)%2147483648; return Math.round(((s/2147483648)*2-1)*1000)/1000; } var face=[],eye=[]; for(var i=0;i<64;i++){ face.push(rnd()); } for(var j=0;j<24;j++){ eye.push(rnd()); } return {v:2,face:face,eye:eye,alts:[]}; })()'
  Close-Panel
  Start-Sleep -Milliseconds 450
  $t10e = Eval '(function(){ var b=document.getElementById("lgFundsBtn"); return { hidden:b.classList.contains("hidden"), bal:document.getElementById("lgFundsBal").textContent }; })()'
  Show 'T10e-vault-button' $t10e
  Check 'T10e-vault-button-on-top' ($t10e.hidden -eq $false -and $t10e.bal -eq '4.00')
  Eval '(function(){ window.__vaultScan=null; document.getElementById("lgFundsBtn").click(); return true; })()' | Out-Null
  $t10fOk = Wait-Expr '(!!window.__vaultScan && !!window.__vaultScan.token)' 25
  Start-Sleep -Milliseconds 400
  $t10f = Eval '(function(){ var c=document.getElementById("bioQR"); var dark=0; if(c){ var d=c.getContext("2d").getImageData(0,0,c.width,c.height).data; for(var i=0;i<d.length;i+=400){ if(d[i]<80) dark++; } } var s=window.__vaultScan||{}; return { bio:!!c, body:!!document.getElementById("vaultQR"), scanBtn:!!document.getElementById("vaultScan"), clickHandler:!!(c&&c.onclick), title:(document.querySelector("#lobbyPanel h2")||{}).textContent||"", mode:s.mode, url:s.url||"", dark:dark, relayQR:(s.url||"").indexOf("vault-scan.html?t=")>=0 }; })()'
  Show 'T10f-bio-lock-page' $t10f
  Check 'T10f-lock-page-only-qr' ($t10fOk -eq $true -and $t10f.bio -eq $true -and $t10f.body -eq $false -and $t10f.scanBtn -eq $false -and $t10f.clickHandler -eq $false -and $t10f.title -like '*生物识别锁*' -and $t10f.dark -gt 20 -and $t10f.relayQR -eq $true -and $t10f.mode -eq 'enroll')
  SaveShot 'war-b3-17-vault.png'
  $pwBefore = Eval 'window.Wallet.qlock().password'
  # 手机扫码：打开 vault-scan.html（本机可直接访问验证页面存在）
  $t10f2 = Eval '(function(){ return fetch("http://127.0.0.1:8095/vault-scan.html?t="+(window.__vaultScan.token)+"&m=enroll").then(function(r){return r.text();}).then(function(t){ return { ok:true, hasPage: t.indexOf("资金库生物识别")>=0 && t.indexOf("拍摄人脸")>=0 && t.indexOf("开始识别")>=0, hasLock: t.indexOf("锁定人脸资料")>=0 }; }); })()'
  Show 'T10f2-mobile-page' $t10f2
  Check 'T10f2-mobile-scan-page-served' ($t10f2.ok -eq $true -and $t10f2.hasPage -eq $true -and $t10f2.hasLock -eq $true)
  # 模拟手机端采集并点「锁定人脸资料」提交（lock=true）
  $t10gSub = Eval ('(function(){ var t=window.__vaultScan.token; return fetch("http://127.0.0.1:8095/api/vault/submit",{method:"POST",headers:{"Content-Type":"text/plain"},body:JSON.stringify({t:t,template:' + $tplA + ',lock:true,meta:{at:Date.now()}})}).then(function(r){return r.json();}); })()')
  Show 'T10g-phone-submit' $t10gSub
  $t10gOk = Wait-Expr '!!document.getElementById("vaultQR")' 25
  Start-Sleep -Milliseconds 300
  $t10g = Eval '(function(){ var el=document.getElementById("bioStatus"); return { status: el?el.textContent:"", locked:!!window.Wallet.bioLock(), body:!!document.getElementById("vaultQR"), iris:(window.Wallet.bioLock()||{}).iris||"" }; })()'
  Show 'T10g-bio-lock-enter' $t10g
  Check 'T10g-phone-lock-face-then-enter' ($t10gOk -eq $true -and $t10gSub.ok -eq $true -and $t10g.locked -eq $true -and $t10g.body -eq $true -and $t10g.iris.Length -gt 3)
  SaveShot 'war-b3-23-bio-enroll.png'
  $t10hOk = $t10gOk
  $t10h = Eval '(function(){ var f=window.Wallet.adminFunds(); var q=window.Wallet.qlock(); return { body:!!document.getElementById("vaultQR"), locked:!!window.Wallet.bioLock(), bal:f.balance, pw:q.password, rot:q.rotations.length, iris:(window.Wallet.bioLock()||{}).iris||"" }; })()'
  Show 'T10h-vault-opened' $t10h
  Check 'T10h-vault-after-bio' ($t10hOk -eq $true -and $t10h.body -eq $true -and $t10h.locked -eq $true -and $t10h.bal -eq 4 -and $t10h.pw.Length -gt 8 -and $t10h.iris.Length -gt 3)
  # 再次打开资金库：必须本人重新扫码比对；先提交“他人”模板 → 拒绝进入
  Close-Panel
  Start-Sleep -Milliseconds 450
  Eval '(function(){ window.__vaultScan=null; document.getElementById("lgFundsBtn").click(); return true; })()' | Out-Null
  $t10vOk = Wait-Expr '(!!window.__vaultScan && window.__vaultScan.mode==="verify")' 25
  $t10vTok = Eval 'window.__vaultScan.token'
  Eval ('fetch("http://127.0.0.1:8095/api/vault/submit",{method:"POST",headers:{"Content-Type":"text/plain"},body:JSON.stringify({t:"' + $t10vTok + '",template:' + $tplB + '})}).then(function(r){return r.json();})') | Out-Null
  $t10vRej = Wait-Expr '(document.getElementById("bioStatus") && document.getElementById("bioStatus").textContent.indexOf("不符")>=0)' 25
  Start-Sleep -Milliseconds 700
  $t10v = Eval '(function(){ return { status:document.getElementById("bioStatus").textContent, body:!!document.getElementById("vaultQR"), locked:!!window.Wallet.bioLock(), rescan:document.getElementById("bioRescan").style.display!=="none" }; })()'
  Show 'T10v-other-person-rejected' $t10v
  Check 'T10v-other-person-rejected' ($t10vOk -eq $true -and $t10vRej -eq $true -and $t10v.body -eq $false -and $t10v.locked -eq $true -and $t10v.status -like '*不符*' -and $t10v.rescan -eq $true)
  SaveShot 'war-b3-24-bio-rejected.png'
  # 重新扫码 → 本人模板一致 → 才打开资金库
  Eval 'document.getElementById("bioRescan").click(); true' | Out-Null
  $t10v2Ok = Wait-Expr '(!!window.__vaultScan && !!window.__vaultScan.token)' 25
  $t10v2Tok = Eval 'window.__vaultScan.token'
  Eval ('fetch("http://127.0.0.1:8095/api/vault/submit",{method:"POST",headers:{"Content-Type":"text/plain"},body:JSON.stringify({t:"' + $t10v2Tok + '",template:' + $tplA + '})}).then(function(r){return r.json();})') | Out-Null
  $t10v2Ok2 = Wait-Expr '!!document.getElementById("vaultQR")' 25
  $t10v2 = Eval '(function(){ return { body:!!document.getElementById("vaultQR"), locked:!!window.Wallet.bioLock() }; })()'
  Show 'T10v2-owner-accepted' $t10v2
  Check 'T10v2-owner-accepted' ($t10v2Ok -eq $true -and $t10v2Ok2 -eq $true -and $t10v2.body -eq $true -and $t10v2.locked -eq $true)
  # 转入手机：点二维码 → 转入按钮 → 运输换密
  Eval 'document.getElementById("vaultQR").click(); true' | Out-Null
  Start-Sleep -Milliseconds 450
  $t10i = Eval '(function(){ return { shown: document.getElementById("vaultAct").style.display !== "none", body: document.getElementById("vaultPhoneBody").textContent }; })()'
  Show 'T10i-phone-button' $t10i
  Check 'T10i-qr-click-to-phone' ($t10i.shown -eq $true -and $t10i.body -like '*转入*')
  Eval 'document.getElementById("vaultToPhone").click(); true' | Out-Null
  $t10jOk = Wait-Expr '(function(){ return window.Wallet.adminFunds().balance < 4; })()' 22
  Start-Sleep -Milliseconds 700
  $t10j = Eval '(function(){ var f=window.Wallet.adminFunds(); var q=window.Wallet.qlock(); return { bal:f.balance, type:f.ledger[0].type, pw:q.password, rot:q.rotations.length }; })()'
  Show 'T10j-vault-transfer' $t10j
  Check 'T10j-vault-to-phone' ($t10jOk -eq $true -and $t10j.bal -lt 4 -and $t10j.type -eq 'out' -and $t10j.pw -ne $pwBefore -and $t10j.rot -ge 4)
  SaveShot 'war-b3-18-vault-done.png'
  Close-Panel
  Start-Sleep -Milliseconds 400
  Open-AdminConsole

  # ---------- T11 兑换码（管理员自定义）+ 发到游戏大群 + 安全防线 ----------
  Eval 'document.querySelector("[data-adm=codes]").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  Eval '(function(){ document.getElementById("cdCode").value="8881314"; document.getElementById("cdScope").value="global"; document.getElementById("cdDia").value="30"; document.getElementById("cdOil").value="500"; document.getElementById("cdGold").value="0"; document.getElementById("cdTime").value="60"; document.getElementById("cdMake").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 450
  $t11a = Eval '(function(){ var c=window.Wallet.state.codes[0]||{}; return { code:c.code||"", scope:c.scope||"", dia:c.rewards?c.rewards.diamond:-1, oil:c.rewards?c.rewards.oil:-1, time:c.rewards?c.rewards.timeSec:-1 }; })()'
  Show 'T11a-code-created' $t11a
  Check 'T11a-code-created' ($t11a.code -eq '8881314' -and $t11a.scope -eq 'global' -and $t11a.dia -eq 30 -and $t11a.oil -eq 500 -and $t11a.time -eq 3600)
  Eval '(function(){ var bs=document.querySelectorAll("[data-cd]"); for(var i=0;i<bs.length;i++){ if(bs[i].getAttribute("data-cd")==="8881314" && bs[i].getAttribute("data-mode")==="send"){ bs[i].click(); return true; } } return false; })()' | Out-Null
  Start-Sleep -Milliseconds 450
  $t11b = Eval '(function(){ var m=window.Wallet.state.chatWorld.filter(function(x){return x.official;}); var last=m[m.length-1]; return { n:m.length, has:last?(last.text.indexOf("8881314")>=0):false }; })()'
  Show 'T11b-world-gift' $t11b
  Check 'T11b-sent-to-world-channel' ($t11b.n -gt 0 -and $t11b.has -eq $true)
  SaveShot 'war-b3-10-codes.png'
  Eval 'document.querySelector("[data-adm=security]").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t11c = Eval '(function(){ var t=document.getElementById("admBody").textContent; return { on:t.indexOf("安全防护")>=0, hiddenWord:t.indexOf("量子")<0, shields:window.Wallet.SECURITY_SHIELDS.length, events:window.Wallet.state.security.events.length, lvl:window.Wallet.state.security.level }; })()'
  Show 'T11c-security' $t11c
  Check 'T11c-security-enabled' ($t11c.on -eq $true -and $t11c.hiddenWord -eq $true -and $t11c.shields -ge 5 -and $t11c.events -gt 0 -and $t11c.lvl -eq 'MAX')
  SaveShot 'war-b3-11-security.png'

  # ---------- T12 加为好友 → 私发兑换码 ----------
  Eval 'document.querySelector("[data-adm=players]").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t12a = Eval '(function(){ var b=document.querySelector("[data-pl=player01][data-mode=friend]"); if(b){ b.click(); return true; } return false; })()'
  Start-Sleep -Milliseconds 450
  $t12b = Eval '(function(){ return { friends: window.Wallet.state.adminFriends.slice() }; })()'
  Show 'T12-friend' $t12b
  Check 'T12a-friend-added' ($t12a -eq $true -and ($t12b.friends -contains 'player01'))
  Eval 'document.querySelector("[data-adm=codes]").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  Eval '(function(){ document.getElementById("cdCode").value="952701"; document.getElementById("cdScope").value="private"; var sel=document.getElementById("cdTo"); for(var i=0;i<sel.options.length;i++){ if(sel.options[i].value==="player01"){ sel.selectedIndex=i; break; } } document.getElementById("cdDia").value="88"; document.getElementById("cdOil").value="0"; document.getElementById("cdGold").value="0"; document.getElementById("cdTime").value="0"; document.getElementById("cdMake").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 450
  $t12c = Eval '(function(){ var c=window.Wallet.state.codes[0]||{}; return { code:c.code||"", scope:c.scope||"", to:c.to||"", dia:c.rewards?c.rewards.diamond:-1 }; })()'
  Show 'T12b-private-code' $t12c
  Check 'T12b-private-code-created' ($t12c.code -eq '952701' -and $t12c.scope -eq 'private' -and $t12c.to -eq 'player01' -and $t12c.dia -eq 88)
  $t12d = Eval '(function(){ var r=window.Wallet.redeemCode(window.Wallet.state.accounts.admin01, "952701"); return { ok:r.ok, msg:r.msg }; })()'
  Show 'T12c-other-cannot-redeem' $t12d
  Check 'T12c-private-denied-for-others' ($t12d.ok -eq $false -and $t12d.msg -like '*不是发给你*')

  # ---------- T13 玩家兑换：全群码 + 专属码 + 重复兑换拒绝 ----------
  Logout-Page
  Login-As 'player01' 'war2026hl' '13900022222' | Out-Null
  $t13Ok = Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 30
  Eval 'document.getElementById("lobbyAvatarBtn").click(); true' | Out-Null
  Start-Sleep -Milliseconds 450
  Eval 'document.getElementById("myRedeem").click(); true' | Out-Null
  Start-Sleep -Milliseconds 450
  $t13a = Eval '(function(){ var t=document.getElementById("lobbyPanel").textContent; return { priv:t.indexOf("952701")>=0, glob:t.indexOf("8881314")>=0 }; })()'
  Show 'T13a-redeem-list' $t13a
  Check 'T13a-codes-listed' ($t13Ok -eq $true -and $t13a.priv -eq $true -and $t13a.glob -eq $true)
  SaveShot 'war-b3-12-redeem.png'
  Eval '(function(){ document.getElementById("redeemInput").value="8881314"; document.getElementById("redeemOk").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 500
  Eval '(function(){ document.getElementById("redeemInput").value="952701"; document.getElementById("redeemOk").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 500
  $t13b = Eval '(function(){ var a=window.Wallet.current(); var t=window.Wallet.timeStatus(a); return { dia:a.wallet.diamond, oil:a.wallet.oil, kind:t.kind, used:a.usedCodes.length }; })()'
  Show 'T13b-redeemed' $t13b
  Check 'T13b-rewards-granted' ($t13b.dia -eq 148 -and $t13b.oil -ge 500 -and $t13b.kind -eq 'card' -and $t13b.used -eq 2)
  # 重复兑换
  Eval '(function(){ document.getElementById("redeemInput").value="8881314"; document.getElementById("redeemOk").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 500
  $t13c = Eval '(function(){ var a=window.Wallet.current(); return { dia:a.wallet.diamond, used:a.usedCodes.length }; })()'
  Check 'T13c-reuse-rejected' ($t13c.dia -eq 148 -and $t13c.used -eq 2)
  Close-Panel

  # ---------- T14 游戏侧：画质 / 坑式战壕 / 停机坪 / 直升机坪 / 导弹两阶段 ----------
  Eval 'document.getElementById("btnPractice").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  Eval 'document.getElementById("prStart").click(); true' | Out-Null
  $t14a = Wait-Ready 40
  Check 'T14a-battle-started' ($t14a -eq $true)
  $t14b = Eval '(function(){ var g=window.__warSmoke(); return { dpr:g.dpr }; })()'
  Show 'T14b-dpr' $t14b
  Check 'T14b-quality-up' ($t14b.dpr -ge 2.5)
  $placed = Eval '(function(){ try { var g=window.__warSmoke(); var p=g.nations.filter(function(n){return n.isPlayer;})[0]; if(!g||!p) return {err:"no player"}; var cap=g.structures.filter(function(s){return s.id===p.capitalId;})[0]; var cx=cap?cap.x:p.spawn.x, cy=cap?cap.y:p.spawn.y; p.gold=99999; var mk=function(t,dx,dy,hp){ g.structures.push({id:"t-"+t,type:t,nationId:p.id,x:cx+dx,y:cy+dy,hp:hp,maxHp:hp}); }; mk("light_fort",-170,40,600); mk("apron",0,70,600); mk("helipad",170,40,600); mk("missile_silo",330,30,1400); g.camera.zoom=1.2; var vw=window.innerWidth/g.camera.zoom, vh=window.innerHeight/g.camera.zoom; g.camera.x=Math.max(0,Math.min(cx-vw/2,6400-vw)); g.camera.y=Math.max(0,Math.min(cy-vh/2,4000-vh)); return {ok:true,n:g.structures.length,cap:!!cap,zoom:g.camera.zoom}; } catch(e){ return {err:String(e)}; } })()'
  Show 'T14c-place' $placed
  Start-Sleep -Milliseconds 900
  $coords = Eval '(function(){ var g=window.__warSmoke(); var out={zoom:g.camera.zoom,items:[]}; ["light_fort","apron","helipad","missile_silo"].forEach(function(t){ var arr=g.structures.filter(function(x){return x.type===t;}); var s=arr[arr.length-1]; if(s) out.items.push({t:t,id:s.id,sx:Math.round((s.x-g.camera.x)*g.camera.zoom),sy:Math.round((s.y-g.camera.y)*g.camera.zoom)}); }); return out; })()'
  Show 'T14c-structure-coords' $coords
  Check 'T14c-structures-placed' ($null -ne $placed -and $placed.ok -eq $true -and @($coords.items).Count -eq 4)
  SaveShot 'war-b3-13-structures.png'
  $silo = @($coords.items) | Where-Object { $_.t -eq 'missile_silo' } | Select-Object -First 1
  # ① 选中导弹 → 点发射井 = 存入
  $t14d = Eval ('(function(){ var r=window.__gameAPI.storeMissile("' + $silo.id + '", "scud"); return r?{loaded:r.loaded,gold:r.gold}:null; })()')
  Show 'T14d-missile-stored' $t14d
  Check 'T14d-missile-stored' ($null -ne $t14d -and $t14d.loaded -eq 1 -and $t14d.gold -ge 99739)
  # ② 点开发射井 → 进入发射模式
  Eval ('(function(){ window.__gameAPI.openLauncher("' + $silo.id + '"); return true; })()') | Out-Null
  Start-Sleep -Milliseconds 450
  $t14e = Eval '(function(){ var b=document.querySelector(".missile-fire"); if(!b) return {btn:false}; b.click(); var g=window.__warSmoke(); return {btn:true, kind:g.placement?g.placement.kind:"", hasL:!!(g.placement&&g.placement.item&&g.placement.item.launcher)}; })()'
  Show 'T14e-launch-mode' $t14e
  Check 'T14e-enter-launch-mode' ($t14e.btn -eq $true -and $t14e.kind -eq 'missile' -and $t14e.hasL -eq $true)
  SaveShot 'war-b3-14-launchmode.png'
  # ③ 点地图 → 发射
  $tx = [int]$silo.sx + 90
  $ty = [int]$silo.sy
  Eval ('(function(){ window.__gameAPI.mapClick(' + $tx + ', ' + $ty + '); return true; })()') | Out-Null
  Start-Sleep -Milliseconds 600
  $t14f = Eval '(function(){ var g=window.__warSmoke(); return { proj:g.projectiles.length }; })()'
  Show 'T14f-missile-fired' $t14f
  Check 'T14f-missile-fired' ($t14f.proj -ge 1)
  SaveShot 'war-b3-15-missile.png'

  # ---------- T22 世界地图：山川 / 河流 / 山脉 + 领土随机 + 地名虚构 ----------
  $t22a = Eval '(function(){ var g=window.__warSmoke(); var rv=(g.rivers||[]); var rg=(g.mountainRanges||[]); var okRivers=rv.filter(function(r){return r.name && r.pts && r.pts.length>=6;}).length; var bad=0; window.GAME_DATA.countries.forEach(function(c){ if(/澳门|台湾|香港|西藏|新疆/.test(c.name)) bad++; }); var hasChina=window.GAME_DATA.countries.some(function(c){return c.name==="中国";}); var hasUS=window.GAME_DATA.countries.some(function(c){return c.name==="美国";}); var realNames=["北京","上海","广州","东京","纽约","伦敦","莫斯科","巴黎","深圳"]; var fake=window.__warSmoke().cities.filter(function(c){return realNames.indexOf(c.name)>=0;}).length; return { rivers:rv.length, okRivers:okRivers, ranges:rg.length, rangeName:rg[0]?rg[0].name:"", bad:bad, hasChina:hasChina, hasUS:hasUS, realNames:fake, cities:g.cities.length, seed:g.seed, spawnX:Math.round(g.nations[0].spawn.x), spawnY:Math.round(g.nations[0].spawn.y) }; })()'
  Show 'T22-map' $t22a
  Show 'T22-dbg' (Eval 'window.__gameAPI.debugRivers()')
  Check 'T22a-rivers-and-ranges' ($t22a.rivers -ge 1 -and $t22a.okRivers -eq $t22a.rivers -and $t22a.ranges -ge 1 -and $t22a.rangeName.Length -gt 0)
  Check 'T22b-no-sensitive-names' ($t22a.bad -eq 0 -and $t22a.hasChina -eq $true -and $t22a.hasUS -eq $true)
  Check 'T22c-cities-fictional' ($t22a.cities -ge 50 -and $t22a.realNames -eq 0)
  $spawn1 = "$($t22a.spawnX),$($t22a.spawnY)"

  # ---------- T23 单位外形去圆形：军队圆形，机械装备各有造型 ----------
  $t23 = Eval '(function(){ var api=window.__gameAPI; var k=function(n,c,d,s){ return api.vehKind({name:n,category:c,domain:d,supply:!!s}); }; return { tank:k("99式主战坦克","主战坦克","land"), apc:k("斯特赖克","装甲输送车","land"), art:k("M777榴弹炮","牵引火炮","land"), plane:k("F-22猛禽","战斗机","air"), heli:k("AH-64E阿帕奇","武装直升机","air"), drone:k("MQ-9死神","无人机","air"), ship:k("055型驱逐舰","驱逐舰","sea"), inf:k("普通陆军","步兵","land"), cav:k("龙骑兵","骑兵","land"), truck:k("运输纵队","后勤","land",true) }; })()'
  Show 'T23-veh-kind' $t23
  Check 'T23-vehicle-shapes' ($t23.tank -eq 'tank' -and $t23.apc -eq 'apc' -and $t23.art -eq 'artillery' -and $t23.plane -eq 'plane' -and $t23.heli -eq 'heli' -and $t23.drone -eq 'drone' -and $t23.ship -eq 'ship' -and $t23.inf -eq '' -and $t23.cav -eq '' -and $t23.truck -eq 'supply')

  # ---------- T24 人员编制 + 产业链 + 未配员不能动 ----------
  $prep = Eval '(function(){ var g=window.__warSmoke(); var p=g.nations[0]; if(!p.capitalId){ var cap={id:"cap-t",type:"capital",nationId:p.id,x:p.spawn.x,y:p.spawn.y,hp:1000,maxHp:1000}; g.structures.push(cap); p.capitalId=cap.id; } p.gold=99999; return { cap:!!p.capitalId, crew:g.crew, gold:p.gold }; })()'
  Show 'T24-prep' $prep
  $tankItem = '({name:"99式主战坦克",category:"主战坦克",domain:"land",cost:560,attack:96,defense:82,speed:58,manpower:420,range:64,icon:"⛨"})'
  $t24a = Eval ('(function(){ return window.__gameAPI.tryProduce(' + $tankItem + '); })()')
  Show 'T24a-no-crew' $t24a
  Check 'T24a-no-crew-blocked' ($null -eq $t24a)
  $t24b = Eval 'window.__gameAPI.trainCrew("tank")'
  Show 'T24b-trained' $t24b
  $t24c = Eval ('(function(){ return window.__gameAPI.tryProduce(' + $tankItem + '); })()')
  Show 'T24c-no-chain' $t24c
  Check 'T24c-no-industry-blocked' ($t24b -eq 10 -and $null -eq $t24c)
  Eval 'window.__gameAPI.addBuilding("steel"); window.__gameAPI.addBuilding("engine"); true' | Out-Null
  $t24d = Eval ('(function(){ return window.__gameAPI.tryProduce(' + $tankItem + '); })()')
  Show 'T24d-tank-produced' $t24d
  Check 'T24d-tank-needs-crew-and-chain' ($null -ne $t24d -and $t24d.crewOk -eq $true -and $t24d.kind -eq 'tank')
  $crewLeft = Eval 'window.__warSmoke().crew.tank'
  Check 'T24e-crew-consumed' ($crewLeft -eq 9)
  # 飞机：飞行员 + 轮毂厂 + 动力厂 + 空军基地
  $jetItem = '({name:"F-22猛禽",category:"战斗机",domain:"air",cost:680,attack:108,defense:62,speed:180,manpower:120,range:150,icon:"✈"})'
  $t24f = Eval ('(function(){ return window.__gameAPI.tryProduce(' + $jetItem + '); })()')
  $t24g = Eval 'window.__gameAPI.trainCrew("pilot")'
  $t24h = Eval ('(function(){ return window.__gameAPI.tryProduce(' + $jetItem + '); })()')
  Eval 'window.__gameAPI.addBuilding("wheel"); window.__gameAPI.addBuilding("airfield"); true' | Out-Null
  $t24i = Eval ('(function(){ return window.__gameAPI.tryProduce(' + $jetItem + '); })()')
  Show 'T24f-jet' $t24i
  Check 'T24f-jet-needs-pilot-and-chain' ($null -eq $t24f -and $t24g -eq 10 -and $null -eq $t24h -and $null -ne $t24i -and $t24i.kind -eq 'plane')
  # 未配员机械装备不能机动
  $t24j = Eval ('(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id==="' + $t24d.id + '";})[0]; if(!u) return {found:false}; u.crewOk=false; u.path=[]; window.__gameAPI.selectUnits([u.id]); window.__gameAPI.orderSelected(u.x+120,u.y+80); return {found:true, path:u.path.length}; })()')
  Show 'T24j-no-crew-cannot-move' $t24j
  Check 'T24j-no-crew-cannot-move' ($t24j.found -eq $true -and $t24j.path -eq 0)
  # 配员正常的单位可以机动
  $t24k = Eval ('(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id==="' + $t24i.id + '";})[0]; if(!u) return {found:false}; window.__gameAPI.selectUnits([u.id]); window.__gameAPI.orderSelected(u.x+120,u.y+80); return {found:true, path:u.path.length}; })()')
  Show 'T24k-crewed-can-move' $t24k
  Check 'T24k-crewed-can-move' ($t24k.found -eq $true -and $t24k.path -ge 1)
  # 军队面板：人员编制条目 + 产业链提示
  Eval 'window.__gameAPI.openCatalog("units"); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t24l = Eval '(function(){ var t=document.getElementById("catalogList").textContent; return { crewRow:t.indexOf("坦克兵")>=0, count:t.indexOf("编制")>=0, chain:t.indexOf("产业链")>=0 }; })()'
  Show 'T24l-units-catalog' $t24l
  Check 'T24l-units-catalog-crew' ($t24l.crewRow -eq $true -and $t24l.count -eq $true)
  SaveShot 'war-b3-21-catalog.png'
  Eval 'window.__gameAPI.openCatalog("weapons"); true' | Out-Null
  Start-Sleep -Milliseconds 400
  Eval '(function(){ var b=document.querySelector("#weaponDomainTabs [data-domain=army]"); if(b) b.click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 400
  $t24m = Eval '(function(){ var t=document.getElementById("catalogList").textContent; return { crew:t.indexOf("坦克兵")>=0 || t.indexOf("需坦克兵")>=0, chain:t.indexOf("产业链")>=0 }; })()'
  Show 'T24m-weapons-catalog' $t24m
  Check 'T24m-weapons-show-crew-chain' ($t24m.crew -eq $true -and $t24m.chain -eq $true)

  # ---------- T25 科研中心成果 → 武器库显示「已研发 · 可购买」 ----------
  $t25a = Eval '(function(){ var g=window.__warSmoke(); var p=g.research.projects.filter(function(x){return x.id==="f22";})[0]; if(!p) return {found:false}; p.status="试飞中"; p.testProgress=4.99; return {found:true}; })()'
  $t25bOk = Wait-Expr '(window.__warSmoke().research.projects.filter(function(x){return x.id==="f22";})[0].status==="可量产")' 15
  $t25b = Eval '(function(){ var list=window.GAME_DATA.weapons.air||[]; var it=list.filter(function(w){return w.sessionUnlock;})[0]||{}; return { status:window.__warSmoke().research.projects.filter(function(x){return x.id==="f22";})[0].status, name:it.name||"", inArmory:!!it.sessionUnlock }; })()'
  Show 'T25-research-unlock' $t25b
  Check 'T25a-research-into-armory' ($t25a.found -eq $true -and $t25bOk -eq $true -and $t25b.inArmory -eq $true)
  Eval 'window.__gameAPI.openCatalog("weapons"); true' | Out-Null
  Start-Sleep -Milliseconds 400
  Eval '(function(){ var b=document.querySelector("#weaponDomainTabs [data-domain=air]"); if(b) b.click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 500
  $t25c = Eval '(function(){ var t=document.getElementById("catalogList"); var badge=t.querySelector(".tag-researched"); return { badge:!!badge, text:badge?badge.textContent:"", hasItem:t.textContent.indexOf("F-22战斗机")>=0 }; })()'
  Show 'T25c-catalog-badge' $t25c
  Check 'T25c-researched-badge-in-catalog' ($t25c.badge -eq $true -and $t25c.text -like '*已研发*' -and $t25c.hasItem -eq $true)
  SaveShot 'war-b3-22-researched.png'
  Eval '(function(){ var c=document.querySelector("#catalogPanel .panel-close"); if(c)c.click(); var c2=document.getElementById("catalogPanel"); return true; })()' | Out-Null

  # ---------- T26 民用产业：金融越强产业越多越快，点产业显示可订购产品，付钱订购 → 交付回款 ----------
  $t26a = Eval '(function(){ var f=window.__gameAPI.finance(); var g=window.__warSmoke(); window.__gameAPI.openCivil(); return { finance:f, boom:g.civilBoom }; })()'
  Start-Sleep -Milliseconds 600
  $t26b = Eval '(function(){ var p=document.getElementById("civilPanel"); var inds=p.querySelectorAll(".civil-ind"); var locked=p.querySelectorAll(".civil-ind.locked"); var t=p.textContent; return { open:!p.classList.contains("hidden"), inds:inds.length, locked:locked.length, hasFinance:t.indexOf("金融指数")>=0, hasSpeed:t.indexOf("民用生产速度")>=0 }; })()'
  Show 'T26a-civil-panel' $t26b
  Check 'T26a-civil-panel-open' ($t26b.open -eq $true -and $t26b.inds -eq 9 -and $t26b.locked -ge 1 -and $t26b.hasFinance -eq $true -and $t26b.hasSpeed -eq $true -and $t26a.finance -ge 45 -and $t26a.finance -le 100)
  # 点民用产业 → 显示可产出的东西（产品 + 采购价 + 订购数量输入 + 订购按钮）
  Eval '(function(){ var b=document.querySelector("#civilPanel [data-cind=food]"); if(b) b.click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 450
  $t26c = Eval '(function(){ var p=document.getElementById("civilPanel"); var goods=p.querySelectorAll(".civil-good"); var t=p.textContent; return { goods:goods.length, hasFlour:t.indexOf("精制面粉")>=0, hasPrice:t.indexOf("采购价")>=0, qty:!!p.querySelector(".civil-qty"), btn:!!p.querySelector("[data-corder]") }; })()'
  Show 'T26b-industry-goods' $t26c
  Check 'T26b-click-industry-shows-goods' ($t26c.goods -eq 2 -and $t26c.hasFlour -eq $true -and $t26c.hasPrice -eq $true -and $t26c.qty -eq $true -and $t26c.btn -eq $true)
  # 填写订购数量 2 并付款订购
  $goldBefore = Eval 'window.__warSmoke().nations[0].gold'
  Eval '(function(){ var p=document.getElementById("civilPanel"); var inp=p.querySelector(".civil-qty"); inp.value="2"; inp.dispatchEvent(new Event("input")); p.querySelector("[data-corder]").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 500
  $t26d = Eval '(function(){ var g=window.__warSmoke(); var o=(g.civilOrders||[])[0]; return { n:(g.civilOrders||[]).length, total:o?o.total:0, good:o?o.goodName:"", gold:g.nations[0].gold }; })()'
  Show 'T26c-order-placed' $t26d
  Check 'T26c-order-paid' ($t26d.n -eq 1 -and $t26d.total -eq 2 -and $t26d.good -eq '精制面粉' -and $t26d.gold -le ($goldBefore - 30))
  SaveShot 'war-b3-25-civil.png'
  # 等待交付：售出回款（2 件 × 26 = 52 金币），金融指数 +1（民用繁荣）
  $t26eOk = Wait-Expr '(window.__warSmoke().civilOrders.length === 0 && window.__warSmoke().civilBoom >= 1)' 40
  $t26e = Eval '(function(){ var g=window.__warSmoke(); return { gold:g.nations[0].gold, boom:g.civilBoom, orders:g.civilOrders.length }; })()'
  Show 'T26d-delivered' $t26e
  Check 'T26d-delivered-profit' ($t26eOk -eq $true -and $t26e.orders -eq 0 -and $t26e.boom -ge 1 -and $t26e.gold -ge ($goldBefore + 8))
  # 未解锁产业不能订购：把国库清零让金融指数降到 56，此时半导体新能源（需 84）应被拦截
  $t26f = Eval '(function(){ var g=window.__warSmoke(); var save=g.nations[0].gold; g.nations[0].gold=0; var fin=window.__gameAPI.finance(); window.__gameAPI.orderCivil("semi", 0, 1); var r={ fin:fin, orders:g.civilOrders.length, gold:g.nations[0].gold }; g.nations[0].gold=save; return r; })()'
  Show 'T26e-locked-industry' $t26f
  Check 'T26e-locked-industry-blocked' ($t26f.fin -lt 84 -and $t26f.orders -eq 0 -and $t26f.gold -ge 0)
  Eval '(function(){ var p=document.getElementById("civilPanel"); if(p) p.classList.add("hidden"); return true; })()' | Out-Null

  # ---------- T16 社区只允许真人：无机器人、无“测试”标签 ----------
  Eval '(function(){ var s=window.Wallet.state; s.chatWorld.push({id:"Mt1",account:"admin01",name:"侯子桓",avatar:0,frame:"",title:"",text:"大家好，我是管理员",at:Date.now()}); window.Wallet.save(); return true; })()' | Out-Null
  Eval 'document.getElementById("railCommunity").click(); true' | Out-Null
  Start-Sleep -Milliseconds 800
  $t16 = Eval '(function(){ var s=window.Wallet.state; var bots=s.chatWorld.filter(function(m){return /^npc/.test(String(m.account||""));}); var rows=document.querySelectorAll("#lobbyPanel .cm-msg").length; var testBadge=document.querySelectorAll("#lobbyPanel .cm-test:not(.official)").length; var sendBox=!!document.getElementById("cmInput"); return { bots:bots.length, rows:rows, testBadge:testBadge, sendBox:sendBox }; })()'
  Show 'T16-community-real-only' $t16
  Check 'T16-no-ai-no-test-badge' ($t16.bots -eq 0 -and $t16.rows -ge 1 -and $t16.testBadge -eq 0 -and $t16.sendBox -eq $true)
  # 联盟：不预置任何 AI 消息
  Eval 'document.querySelector("#lobbyPanel [data-cm=alliance]").click(); true' | Out-Null
  Start-Sleep -Milliseconds 400
  Eval '(function(){ var j=document.getElementById("cmJoin"); if(j) j.click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 400
  $t16b = Eval '(function(){ var a=window.Wallet.current(); return { msgs:(a.chatAlliance||[]).length, joined:!!a.alliance }; })()'
  Show 'T16b-alliance' $t16b
  Check 'T16b-alliance-no-ai' ($t16b.joined -eq $true -and $t16b.msgs -eq 0)

  # ---------- T17 点玩家 → 菜单（私聊 / 加为好友 / 邀请一起玩） ----------
  Eval 'document.querySelector("#lobbyPanel [data-cm=world]").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t17a = Eval '(function(){ var rows=document.querySelectorAll("#lobbyPanel .cm-msg"); for(var i=0;i<rows.length;i++){ if(rows[i].dataset.acc==="admin01"){ rows[i].querySelector(".cm-ava").click(); return {clicked:true}; } } return {clicked:false}; })()'
  Start-Sleep -Milliseconds 400
  $t17b = Eval '(function(){ var m=document.querySelector(".cm-menu"); if(!m) return {menu:false}; var t=m.textContent; return {menu:true, dm:t.indexOf("私聊")>=0, friend:t.indexOf("加为好友")>=0, invite:t.indexOf("邀请一起玩")>=0}; })()'
  Show 'T17-player-menu' $t17b
  Check 'T17a-player-menu' ($t17a.clicked -eq $true -and $t17b.menu -eq $true -and $t17b.dm -eq $true -and $t17b.friend -eq $true -and $t17b.invite -eq $false)
  Eval '(function(){ var m=document.querySelector(".cm-menu"); var b=m.querySelector("[data-a=friend]"); if(b) b.click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 400
  $t17c = Eval '(function(){ var a=window.Wallet.current(); return { friends:(a.friends||[]).slice(), has:(a.friends||[]).indexOf("admin01")>=0 }; })()'
  Show 'T17b-friend-added' $t17c
  Check 'T17b-added-friend' ($t17c.has -eq $true)
  Eval '(function(){ var rows=document.querySelectorAll("#lobbyPanel .cm-msg"); for(var i=0;i<rows.length;i++){ if(rows[i].dataset.acc==="admin01"){ rows[i].querySelector(".cm-meta strong").click(); return true; } } return false; })()' | Out-Null
  Start-Sleep -Milliseconds 400
  $t17d = Eval '(function(){ var m=document.querySelector(".cm-menu"); if(!m) return {invite:false}; var inv=m.querySelector("[data-a=invite]"); if(!inv) return {invite:false}; inv.click(); var t=document.querySelector(".cm-menu").textContent; return {invite:true, modes:t.indexOf("匹配对战")>=0 && t.indexOf("创建房间")>=0 && t.indexOf("人机练习")>=0}; })()'
  Show 'T17c-invite-menu' $t17d
  Check 'T17c-invite-modes' ($t17d.invite -eq $true -and $t17d.modes -eq $true)
  SaveShot 'war-b3-19-playermenu.png'
  Eval '(function(){ var c=document.querySelector(".cm-menu"); if(c) c.remove(); return true; })()' | Out-Null

  # ---------- T18 石油大礼包：每局开局固定到账 ----------
  Eval 'document.getElementById("lobbyAvatarBtn").click(); true' | Out-Null
  Start-Sleep -Milliseconds 400
  Eval 'document.getElementById("myFriends").click(); true' | Out-Null
  Start-Sleep -Milliseconds 400
  $t18a = Eval '(function(){ var t=document.getElementById("lobbyPanel").textContent; return { page:t.indexOf("好友")>=0 || t.indexOf("资源互转")>=0 }; })()'
  Close-Panel
  Eval 'document.getElementById("railShop").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  Eval '(function(){ document.querySelector("#lobbyPanel [data-tab=pack]").click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 400
  Eval '(function(){ var b=document.querySelectorAll("[data-buy]"); for(var i=0;i<b.length;i++){ if(b[i].getAttribute("data-buy")==="pk_oil"){ b[i].click(); return true; } } return false; })()' | Out-Null
  Start-Sleep -Milliseconds 600
  Eval '(function(){ document.getElementById("payCashier").click(); document.getElementById("cashierPwd").value="666666"; document.getElementById("cashierPay").click(); return true; })()' | Out-Null
  $t18bOk = Wait-Expr '(window.Wallet.state.accounts.player01.wallet.orders[0].status==="已到账")' 15
  Start-Sleep -Milliseconds 1600
  $t18b = Eval '(function(){ var a=window.Wallet.current(); return { owned:(a.wallet.owned||[]).indexOf("pk_oil")>=0, oil:a.wallet.oil }; })()'
  Show 'T18-pack-bought' $t18b
  Check 'T18a-pack-bought' ($t18bOk -eq $true -and $t18b.owned -eq $true)
  Close-Panel
  Start-Sleep -Milliseconds 400
  # 回到大厅（上一局已结束），再开一局验证每局开局石油到账 & 领土随机
  Eval 'window.__gameAPI.returnToMenu(); true' | Out-Null
  Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 20 | Out-Null
  Start-Sleep -Milliseconds 400
  $oilBefore = Eval 'window.Wallet.current().wallet.oil'
  Eval 'document.getElementById("btnPractice").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  Eval 'document.getElementById("prStart").click(); true' | Out-Null
  $t18c = Wait-Ready 40
  Start-Sleep -Milliseconds 600
  $t18d = Eval '(function(){ var a=window.Wallet.current(); return { oil:a.wallet.oil }; })()'
  Show 'T18c-battle-oil' $t18d
  Check 'T18b-pack-oil-per-battle' ($t18c -eq $true -and $t18d.oil -ge ($oilBefore + 2000))
  # 每局领土随机：新一局的玩家出生地/地形随机变化
  $spawn2Info = Eval '(function(){ var g=window.__warSmoke(); return { spawnX:Math.round(g.nations[0].spawn.x), spawnY:Math.round(g.nations[0].spawn.y), seed:g.seed }; })()'
  Show 'T18d-random-territory' $spawn2Info
  Check 'T18c-territory-random-per-battle' ("$($spawn2Info.spawnX),$($spawn2Info.spawnY)" -ne $spawn1)
  Eval 'window.__gameAPI.returnToMenu(); true' | Out-Null
  Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 20 | Out-Null

  # ---------- T19 交换物资：player01 → admin01 转石油 ----------
  $admOilBefore = Eval 'window.Wallet.state.accounts.admin01.wallet.oil'
  Eval 'document.getElementById("lobbyAvatarBtn").click(); true' | Out-Null
  Start-Sleep -Milliseconds 400
  Eval 'document.getElementById("myFriends").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t19a = Eval '(function(){ var b=document.querySelector("[data-send=admin01]"); return { has:!!b }; })()'
  Show 'T19-friend-row' $t19a
  if ($t19a.has -eq $true) {
    Eval '(function(){ document.querySelector("[data-num=admin01]").value="150"; document.querySelector("[data-send=admin01]").click(); return true; })()' | Out-Null
    Start-Sleep -Milliseconds 600
  }
  $t19b = Eval '(function(){ var s=window.Wallet.state; return { me:s.accounts.player01.wallet.oil, adm:s.accounts.admin01.wallet.oil }; })()'
  Show 'T19-transfer' $t19b
  Check 'T19-resource-transfer' ($t19a.has -eq $true -and $t19b.adm -eq ($admOilBefore + 150))

  # ---------- T20 创建房间 → 一键邀请好友 ----------
  Close-Panel
  Eval 'document.getElementById("btnRoom").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t20s = Eval '(function(){ var b=document.getElementById("rmCreate"); if(b) b.click(); return !!b; })()'
  Start-Sleep -Milliseconds 600
  $t20a = Eval '(function(){ var b=document.getElementById("rmInvite"); if(!b) return {btn:false}; b.click(); var box=document.getElementById("rmInviteBox"); var nm=(window.Wallet.state.accounts.admin01||{}).nickname||"admin01"; return {btn:true, shown:box.style.display!=="none", hasAdmin:box.textContent.indexOf(nm)>=0, invBtn:!!box.querySelector("[data-inv]")}; })()'
  Show 'T20-room-invite' $t20a
  Check 'T20a-invite-button' ($t20a.btn -eq $true -and $t20a.shown -eq $true -and $t20a.hasAdmin -eq $true -and $t20a.invBtn -eq $true)
  $t20b = Eval '(function(){ var b=document.querySelector("#rmInviteBox [data-inv]"); if(!b) return {inv:false}; b.click(); return {inv:true}; })()'
  Start-Sleep -Milliseconds 500
  $t20c = Eval '(function(){ var el=document.querySelector("#lobbyPanel .room-players"); return { text: el?el.textContent:"" }; })()'
  Show 'T20b-invited' $t20c
  Check 'T20b-friend-invited' ($t20b.inv -eq $true -and $t20c.text -like '*admin01*')
  Close-Panel

  # ---------- T21 时长耗尽 → 付款界面关不掉、不付款进不去 ----------
  Eval '(function(){ var a=window.Wallet.current(); a.wallet.todaySeconds = 0; a.wallet.timeCardUntil = 0; window.Wallet.save(); return true; })()' | Out-Null
  Eval 'document.getElementById("btnMatch").click(); true' | Out-Null
  Start-Sleep -Milliseconds 700
  $t21a = Eval '(function(){ var p=document.getElementById("lobbyPanel"); var t=(document.querySelector("#lobbyPanel h2")||{}).textContent||""; return { notime:document.getElementById("lobbyOverlay").classList.contains("hidden")===false, title:t, close:!!p.querySelector(".lp-close"), quit:!!document.getElementById("ntQuit"), buy:!!document.getElementById("ntBuy"), ad:!!document.getElementById("ntAd") }; })()'
  Show 'T21-no-time-modal' $t21a
  Check 'T21a-modal-lock' ($t21a.notime -eq $true -and $t21a.title -like '*付款*' -and $t21a.close -eq $false -and $t21a.quit -eq $false -and $t21a.buy -eq $true)
  SaveShot 'war-b3-20-notime.png'
  # 关闭尝试（点关闭/点遮罩都不行）
  Eval '(function(){ var c=document.querySelector("#lobbyPanel .lp-close"); if(c) c.click(); window.Lobby.showBoot && null; return true; })()' | Out-Null
  Start-Sleep -Milliseconds 300
  $t21b = Eval '(function(){ return { open:document.getElementById("lobbyOverlay").classList.contains("hidden")===false }; })()'
  Check 'T21b-cannot-close' ($t21b.open -eq $true)
  # 没时间也进不了战斗
  Eval 'document.getElementById("btnStartBattle").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t21c = Eval '(function(){ return { menuHidden:document.getElementById("menuScreen").classList.contains("hidden"), stillModal:document.getElementById("lobbyOverlay").classList.contains("hidden")===false }; })()'
  Show 'T21c-blocked-battle' $t21c
  Check 'T21c-battle-blocked' ($t21c.menuHidden -eq $true -and $t21c.stillModal -eq $true)
  # 付了款 → 界面自动退去
  Eval 'document.getElementById("ntBuy").click(); true' | Out-Null
  Start-Sleep -Milliseconds 600
  Eval '(function(){ var b=document.querySelectorAll("[data-pkg]"); if(b.length) b[0].click(); return b.length>0; })()' | Out-Null
  Start-Sleep -Milliseconds 600
  Eval '(function(){ document.getElementById("payCashier").click(); document.getElementById("cashierPwd").value="666666"; document.getElementById("payCashier") && document.getElementById("cashierPay").click(); return true; })()' | Out-Null
  $t21dOk = Wait-Expr '(function(){ var a=window.Wallet.current(); return a.wallet.todaySeconds > 0 || a.wallet.timeCardUntil > Date.now(); })()' 15
  Start-Sleep -Milliseconds 2000
  $t21d = Eval '(function(){ var a=window.Wallet.current(); var t=window.Wallet.timeStatus(a); return { kind:t.kind, secs:Math.round((t.seconds||0)), closed:document.getElementById("lobbyOverlay").classList.contains("hidden") }; })()'
  Show 'T21d-paid-closes' $t21d
  Check 'T21d-paid-then-close' ($t21dOk -eq $true -and $t21d.closed -eq $true -and $t21d.kind -ne 'today')

  # ---------- T15 全程无页面错误 + 收尾 ----------
  Start-Sleep -Milliseconds 800
  $errs = Eval 'window.__errs'
  Show 'T15-errors' $errs
  Check 'T15-no-page-errors' ($null -eq $errs -or @($errs).Count -eq 0)
  Eval 'window.__gameAPI.returnToMenu(); true' | Out-Null
  Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 20 | Out-Null
  SaveShot 'war-b3-16-final.png'

  Write-Output ("TOTAL PASS=" + $script:pass + " FAIL=" + $script:fail)
  if ($script:fail -gt 0) { exit 1 }
}
finally {
  if ($ws) { try { $ws.Dispose() } catch {} }
  try { if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } } catch {}
}
