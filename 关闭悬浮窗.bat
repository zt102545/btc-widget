@echo off
chcp 936 >nul
echo 正在关闭悬浮窗...
taskkill /IM electron.exe /F >nul 2>&1
echo 已关闭。
exit /b 0
