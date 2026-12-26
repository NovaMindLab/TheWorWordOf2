@echo off
chcp 65001 >nul
title 卸载万域争锋
echo.
echo   即将卸载《万域争锋》
echo   将删除桌面快捷方式以及整个游戏目录（包括代码、编辑器与备份）。
echo.
set /p confirm=确认卸载请输入 Y 后回车：
if /i not "%confirm%"=="Y" (
  echo 已取消卸载。
  pause
  exit /b
)
set "GAME_DIR=%~dp0"
del "%USERPROFILE%\Desktop\万域争锋.lnk" >nul 2>nul
del "%USERPROFILE%\Desktop\战争硝烟 1.0.lnk" >nul 2>nul
del "%USERPROFILE%\Desktop\战争硝烟·模块编辑器.lnk" >nul 2>nul
del "%USERPROFILE%\Desktop\卸载万域争锋.lnk" >nul 2>nul
echo 正在删除游戏目录...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Sleep -Milliseconds 600; Remove-Item -LiteralPath '%GAME_DIR%' -Recurse -Force -ErrorAction SilentlyContinue"
echo 卸载完成。
exit /b
