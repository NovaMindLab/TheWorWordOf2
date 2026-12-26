param([string]$TestScript)
$ErrorActionPreference = 'Stop'
$srvJs = Join-Path $env:TEMP 'war-server.js'
$srv = "const http=require('http'),fs=require('fs'),path=require('path');`n" +
  "const root='C:/Users/houqx/Documents/Trae-CN/default';`n" +
  "const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.ico':'image/x-icon','.png':'image/png'};`n" +
  "http.createServer((req,res)=>{let u=decodeURIComponent(req.url.split('?')[0]);if(u==='/')u='/index.html';const f=path.join(root,u);fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);res.end('not found');return;}res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(d);});}).listen(8080,'127.0.0.1',()=>console.log('test server 8080'));`n"
[IO.File]::WriteAllText($srvJs, $srv, [Text.UTF8Encoding]::new($false))
$srvProc = Start-Process -FilePath 'node' -ArgumentList $srvJs -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 1
if ($srvProc.HasExited) { Write-Output 'SERVER FAILED'; exit 1 }
try { powershell -NoProfile -ExecutionPolicy Bypass -File $TestScript }
finally { try { Stop-Process -Id $srvProc.Id -Force -ErrorAction SilentlyContinue } catch {} }
