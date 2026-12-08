@echo off
chcp 936 >nul
echo 正在创建桌面快捷方式...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\BTC悬浮窗.lnk'); $s.TargetPath='F:\work\btc-widget\app\node_modules\electron\dist\electron.exe'; $s.Arguments='F:\work\btc-widget\app'; $s.WorkingDirectory='F:\work\btc-widget\app'; $s.Save()"
echo 完成！桌面已生成「BTC悬浮窗」快捷方式。
pause
