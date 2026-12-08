@echo off
chcp 936 >nul
echo 正在设置开机自启...
copy /Y "F:\work\btc-widget\启动悬浮窗.bat" "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\BTC悬浮窗.bat" >nul
echo 完成！已加入开机自启。
pause
