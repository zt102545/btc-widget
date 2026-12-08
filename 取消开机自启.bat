@echo off
chcp 936 >nul
echo 正在取消开机自启...
del /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\BTC悬浮窗.bat" >nul 2>&1
echo 完成！已取消开机自启。
pause
