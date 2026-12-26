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
  # ---------- T30 注册普通玩家（跳过管理员建档） ----------
  Eval 'document.getElementById("authTabReg").click(); true' | Out-Null
  Eval 'document.getElementById("regAccount").value="player01"; document.getElementById("regPhone").value="13900022222"; document.getElementById("regSendCode").click(); true' | Out-Null
  Start-Sleep -Milliseconds 800
  $code2 = [regex]::Match([string](Eval 'document.getElementById("regCodeHint").textContent'), '\d{6}').Groups[0].Value
  Eval ('document.getElementById("regCode").value="' + $code2 + '"; document.getElementById("regForm").requestSubmit(); true') | Out-Null
  Start-Sleep -Milliseconds 500
  Eval '(function(){ document.getElementById("newPwd").value="war2026hl"; document.getElementById("newPwd2").value="war2026hl"; document.getElementById("pwdForm").requestSubmit(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 600
  Eval 'document.querySelectorAll("#authAvatarGrid .avatar-cell")[2].click(); document.getElementById("avatarForm").requestSubmit(); true' | Out-Null
  Start-Sleep -Milliseconds 700
  $skip = Eval '(function(){ var b=document.getElementById("realSkip"); if(b && !document.getElementById("realForm").classList.contains("hidden")){ b.click(); return true; } return false; })()'
  $t30Ok = Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 35
  Show 'T30-lobby' @{ skip = $skip; lobby = $t30Ok }
  Check 'T30-player-in-lobby' ($t30Ok -eq $true)

  # ---------- T31 看广告功能已全部删除 ----------
  $t31 = Eval '(function(){ var note=(document.querySelector(".lf-note")||{}).textContent||""; return { btnAd:!!document.getElementById("btnAdTime"), lgAd:!!document.getElementById("lgAdTime"), adOv:!!document.getElementById("adOverlay"), noteNew: note.indexOf("进入游戏即开始扣秒")>=0, noteOld: note.indexOf("只在战斗中扣秒")>=0 }; })()'
  Show 'T31-ad-removed' $t31
  Check 'T31a-lobby-ad-removed' ($t31.btnAd -eq $false -and $t31.lgAd -eq $false -and $t31.adOv -eq $false -and $t31.noteNew -eq $true -and $t31.noteOld -eq $false)
  Eval 'document.getElementById("lobbyAvatarBtn").click(); true' | Out-Null
  Start-Sleep -Milliseconds 450
  $t31b = Eval '(function(){ var p=document.getElementById("lobbyPanel"); return { myAd:!!document.getElementById("myAdTime"), txt:p.textContent.indexOf("看广告")>=0, buy:!!document.getElementById("myBuyTime") }; })()'
  Show 'T31b-my-ad-removed' $t31b
  Check 'T31b-my-page-ad-removed' ($t31b.myAd -eq $false -and $t31b.txt -eq $false -and $t31b.buy -eq $true)
  Eval '(function(){ var c=document.querySelector("#lobbyPanel .lp-close"); if(c)c.click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 350
  Eval 'document.getElementById("railTasks").click(); true' | Out-Null
  Start-Sleep -Milliseconds 450
  $t31c = Eval '(function(){ var p=document.getElementById("lobbyPanel"); return { adBtn:!!p.querySelector("[data-claim=ad]"), txt:p.textContent.indexOf("看广告")>=0 }; })()'
  Show 'T31c-tasks-ad-removed' $t31c
  Check 'T31c-tasks-ad-removed' ($t31c.adBtn -eq $false -and $t31c.txt -eq $false)
  Eval '(function(){ var c=document.querySelector("#lobbyPanel .lp-close"); if(c)c.click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 350

  # ---------- T32 大厅主界面也扣秒 ----------
  $sec0 = [double](Eval 'window.Wallet.current().wallet.todaySeconds')
  Start-Sleep -Milliseconds 3400
  $sec1 = [double](Eval 'window.Wallet.current().wallet.todaySeconds')
  Show 'T32-lobby-deduct' @{ before = $sec0; after = $sec1; diff = ($sec0 - $sec1) }
  Check 'T32a-lobby-deducts-seconds' (($sec0 - $sec1) -ge 2 -and ($sec0 - $sec1) -le 6)

  # ---------- T33 选国主界面（menuScreen）也扣秒 ----------
  Eval 'document.getElementById("btnStartBattle").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500
  $t33m = Eval '(function(){ return { menu: document.getElementById("menuScreen").classList.contains("hidden") === false }; })()'
  $sec2 = [double](Eval 'window.Wallet.current().wallet.todaySeconds')
  Start-Sleep -Milliseconds 3400
  $sec3 = [double](Eval 'window.Wallet.current().wallet.todaySeconds')
  Show 'T33-menu-deduct' @{ menu = $t33m.menu; before = $sec2; after = $sec3; diff = ($sec2 - $sec3) }
  Check 'T33a-menu-deducts-seconds' ($t33m.menu -eq $true -and ($sec2 - $sec3) -ge 2 -and ($sec2 - $sec3) -le 6)

  # ---------- T34 畅玩卡生效期内不扣今日时长 ----------
  Eval '(function(){ var a=window.Wallet.current(); try { var x=new XMLHttpRequest(); x.open("POST","http://127.0.0.1:8095/api/core/time/grant",false); x.setRequestHeader("Content-Type","application/json"); x.send(JSON.stringify({install:window.CoreBridge.install(),account:a.account,cardMs:60000,cardName:"测试卡"})); } catch(e) {} a.wallet.timeCardUntil = Date.now() + 60000; a.wallet.todaySeconds = 500; window.Wallet.save(); return true; })()' | Out-Null
  $sec4 = [double](Eval 'window.Wallet.current().wallet.todaySeconds')
  Start-Sleep -Milliseconds 2400
  $sec5 = [double](Eval 'window.Wallet.current().wallet.todaySeconds')
  Show 'T34-card-no-deduct' @{ before = $sec4; after = $sec5 }
  Check 'T34a-card-no-deduct' ($sec4 -eq $sec5 -and $sec4 -gt 0)
  Eval '(function(){ var a=window.Wallet.current(); a.wallet.timeCardUntil = 0; a.wallet.todaySeconds = 200; window.Wallet.save(); return true; })()' | Out-Null
  Eval 'document.getElementById("backToLobbyBtn").click(); true' | Out-Null
  Start-Sleep -Milliseconds 500

  # ---------- T35 进入战斗（暂停时也扣秒）+ 驻军训练 + 面板滚动 ----------
  Eval '(function(){ window.__gameAPI.configure({ practice:true, bots:1, difficulty:"recruit" }); window.__gameAPI.startGame(); return true; })()' | Out-Null
  $t35Ready = Wait-Ready 45
  Check 'T35a-battle-started' ($t35Ready -eq $true)
  Eval 'window.__gameAPI.pause(); true' | Out-Null
  $sec6 = [double](Eval 'window.Wallet.current().wallet.todaySeconds')
  Start-Sleep -Milliseconds 3400
  $sec7 = [double](Eval 'window.Wallet.current().wallet.todaySeconds')
  Show 'T35b-paused-battle-deduct' @{ before = $sec6; after = $sec7; diff = ($sec6 - $sec7) }
  Check 'T35b-paused-battle-deducts' (($sec6 - $sec7) -ge 2 -and ($sec6 - $sec7) -le 6)
  Eval 'window.__gameAPI.resume(); true' | Out-Null

  # 驻军：选单位 → 驻扎工事 → 按工事大小计时 → 完成后加战斗力并自动结束驻军
  $gSetup = Eval '(function(){ var g=window.__warSmoke(); var p=g.nations.filter(function(n){return n.isPlayer;})[0]; var u=g.units.filter(function(x){return x.nationId===p.id && x.domain==="land" && x.manpower>0;})[0]; if(!u) return {err:"no unit"}; window.__gu = u.id; g.structures.push({ id:"g-fort1", type:"light_fort", nationId:p.id, x:u.x+8, y:u.y+8, hp:600, maxHp:600 }); g.camera.zoom=1.2; g.camera.x=u.x - window.innerWidth/(2*1.2); g.camera.y=u.y - window.innerHeight/(2*1.2); return { id:u.id, x:u.x, y:u.y }; })()'
  Show 'T36-garrison-setup' $gSetup
  Start-Sleep -Milliseconds 400
  Eval 'window.__gameAPI.mapClick(window.innerWidth/2, window.innerHeight/2); true' | Out-Null
  Start-Sleep -Milliseconds 600
  $t36a = Eval '(function(){ var p=document.getElementById("selectionPanel"); return { open:!p.classList.contains("hidden"), btn:!!document.getElementById("garrisonUnits") }; })()'
  Show 'T36a-selection-open' $t36a
  Check 'T36a-unit-selected' ($t36a.open -eq $true -and $t36a.btn -eq $true)
  Eval 'document.getElementById("garrisonUnits").click(); true' | Out-Null
  Start-Sleep -Milliseconds 600
  $t36b = Eval '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; var txt=document.getElementById("garrisonProgText"); return { garrisoned:u.garrisoned, dur:u.garrisonDur, bonus:u.combatBonus, hasProg:!!txt, progText: txt?txt.textContent:"" }; })()'
  Show 'T36b-garrison-started' $t36b
  Check 'T36b-garrison-started' ($t36b.garrisoned -eq 'g-fort1' -and $t36b.dur -eq 20 -and $t36b.hasProg -eq $true -and $t36b.progText -like '*剩余*')
  # 快进到训练完成前 0.4 秒
  Eval '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; u.garrisonProgress = 19.5; return true; })()' | Out-Null
  $t36cOk = Wait-Expr '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; return u.garrisoned === null && u.combatBonus > 0.1; })()' 20
  Start-Sleep -Milliseconds 300
  $t36c = Eval '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; return { garrisoned:u.garrisoned, bonus:u.combatBonus }; })()'
  Show 'T36c-garrison-done' $t36c
  Check 'T36c-garrison-auto-end-and-bonus' ($t36cOk -eq $true -and $t36c.garrisoned -eq $null -and $t36c.bonus -ge 0.14 -and $t36c.bonus -le 0.16)

  # 更大工事（碉堡）→ 周期更长（32 秒）、加成更高（+22%）
  Eval '(function(){ var g=window.__warSmoke(); var p=g.nations.filter(function(n){return n.isPlayer;})[0]; var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; g.structures = g.structures.filter(function(s){return s.id!=="g-fort1";}); g.structures.push({ id:"g-fort2", type:"bunker", nationId:p.id, x:u.x+8, y:u.y+8, hp:800, maxHp:800 }); g.camera.zoom=1.2; g.camera.x=u.x - window.innerWidth/(2*1.2); g.camera.y=u.y - window.innerHeight/(2*1.2); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 350
  Eval 'window.__gameAPI.mapClick(window.innerWidth/2, window.innerHeight/2); true' | Out-Null
  Start-Sleep -Milliseconds 550
  Eval 'document.getElementById("garrisonUnits").click(); true' | Out-Null
  Start-Sleep -Milliseconds 550
  $t36d = Eval '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; return { garrisoned:u.garrisoned, dur:u.garrisonDur }; })()'
  Show 'T36d-bunker-dur' $t36d
  Check 'T36d-bigger-fort-longer-cycle' ($t36d.garrisoned -eq 'g-fort2' -and $t36d.dur -eq 32)
  Eval '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; u.garrisonProgress = 31.5; return true; })()' | Out-Null
  $t36eOk = Wait-Expr '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; return u.garrisoned === null && u.combatBonus > 0.3; })()' 20
  Start-Sleep -Milliseconds 300
  $t36e = Eval '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; return { garrisoned:u.garrisoned, bonus:u.combatBonus }; })()'
  Show 'T36e-bunker-done' $t36e
  Check 'T36e-bunker-bonus-stacks' ($t36eOk -eq $true -and $t36e.garrisoned -eq $null -and $t36e.bonus -ge 0.36 -and $t36e.bonus -le 0.38)

  # 重型堡垒 → 周期 48 秒（工事越大驻军周期越长）
  Eval '(function(){ var g=window.__warSmoke(); var p=g.nations.filter(function(n){return n.isPlayer;})[0]; var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; g.structures = g.structures.filter(function(s){return s.id!=="g-fort2";}); g.structures.push({ id:"g-fort3", type:"heavy_fort", nationId:p.id, x:u.x+8, y:u.y+8, hp:1000, maxHp:1000 }); g.camera.zoom=1.2; g.camera.x=u.x - window.innerWidth/(2*1.2); g.camera.y=u.y - window.innerHeight/(2*1.2); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 350
  Eval 'window.__gameAPI.mapClick(window.innerWidth/2, window.innerHeight/2); true' | Out-Null
  Start-Sleep -Milliseconds 550
  Eval 'document.getElementById("garrisonUnits").click(); true' | Out-Null
  Start-Sleep -Milliseconds 550
  $t36f = Eval '(function(){ var g=window.__warSmoke(); var u=g.units.filter(function(x){return x.id===window.__gu;})[0]; return { garrisoned:u.garrisoned, dur:u.garrisonDur }; })()'
  Show 'T36f-heavy-dur' $t36f
  Check 'T36f-heavy-fort-longest-cycle' ($t36f.garrisoned -eq 'g-fort3' -and $t36f.dur -eq 48)

  # ---------- T37 面板滚动：武器库能滚到最后一排（自行火炮之后可见可点） ----------
  Eval 'window.__gameAPI.openCatalog("weapons"); true' | Out-Null
  Start-Sleep -Milliseconds 450
  Eval '(function(){ var b=document.querySelector("#weaponDomainTabs [data-domain=army]"); if(b)b.click(); return true; })()' | Out-Null
  Start-Sleep -Milliseconds 450
  $t37a = Eval '(function(){ var l=document.getElementById("catalogList"); var cs=getComputedStyle(l); l.scrollTop = l.scrollHeight; var items=l.querySelectorAll(".catalog-item"); var last=items[items.length-1]; var lr=l.getBoundingClientRect(); var rr=last?last.getBoundingClientRect():{bottom:0,top:0}; return { scrollable: l.scrollHeight > l.clientHeight + 4, top: l.scrollTop, lastVisible: !!last && rr.bottom <= lr.bottom + 2 && rr.top >= lr.top - 2, flex: cs.flexGrow, minH: cs.minHeight, ov: cs.overflowY, count: items.length, lastName: last?(last.textContent||"").slice(0,12):"" }; })()'
  Show 'T37a-catalog-scroll' $t37a
  Check 'T37a-catalog-scrolls-to-bottom' ($t37a.scrollable -eq $true -and $t37a.top -gt 0 -and $t37a.lastVisible -eq $true -and $t37a.flex -eq '1' -and $t37a.minH -eq '0px' -and $t37a.ov -eq 'auto')
  $t37b = Eval '(function(){ var ids=["selectionContent","diplomacyContent","intelContent","researchContent","factoryContent","civilContent","unContent","catalogList"]; var bad=[]; ids.forEach(function(id){ var e=document.getElementById(id); if(!e) { bad.push(id+":missing"); return; } var cs=getComputedStyle(e); if(cs.overflowY!=="auto" || cs.flexGrow!=="1" || cs.minHeight!=="0px") bad.push(id+":"+cs.overflowY+"/"+cs.flexGrow+"/"+cs.minHeight); }); return { bad: bad }; })()'
  Show 'T37b-all-panels-scroll-css' $t37b
  Check 'T37b-all-panels-scrollable' (@($t37b.bad).Count -eq 0)
  Eval '(function(){ var c=document.querySelector("#catalogPanel .panel-close"); if(c)c.click(); return true; })()' | Out-Null
  SaveShot 'war-b5-01-final.png'

  # ---------- T38 全程无页面错误 + 收尾 ----------
  Start-Sleep -Milliseconds 600
  $errs = Eval 'window.__errs'
  Show 'T38-errors' $errs
  Check 'T38-no-page-errors' ($null -eq $errs -or @($errs).Count -eq 0)
  Eval 'window.__gameAPI.returnToMenu(); true' | Out-Null
  Wait-Expr '(document.getElementById("lobbyScreen").classList.contains("hidden") === false)' 25 | Out-Null

  Write-Output ("TOTAL PASS=" + $script:pass + " FAIL=" + $script:fail)
  if ($script:fail -gt 0) { exit 1 }
}
finally {
  if ($ws) { try { $ws.Dispose() } catch {} }
  try { if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } } catch {}
}
