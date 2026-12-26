Option Explicit
Dim shell, fso, gameDir, edgePath, chromePath, url
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
gameDir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://127.0.0.1:8091/"
shell.CurrentDirectory = gameDir
shell.Run "cmd /c node """ & gameDir & "\editor-server.js""", 0, False
WScript.Sleep 1200
edgePath = shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe"
chromePath = shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\Google\Chrome\Application\chrome.exe"
If fso.FileExists(edgePath) Then
  shell.Run """" & edgePath & """ --app=""" & url & """ --window-size=1400,900", 1, False
ElseIf fso.FileExists(chromePath) Then
  shell.Run """" & chromePath & """ --app=""" & url & """ --window-size=1400,900", 1, False
Else
  shell.Run "rundll32.exe url.dll,FileProtocolHandler " & url, 1, False
End If
