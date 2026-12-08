# -*- coding: utf-8 -*-
"""
生成 Electron 悬浮窗的一键启动脚本（GBK + CRLF，无 BOM）。

产出：启动悬浮窗.bat / 关闭悬浮窗.bat / 设置开机自启.bat / 取消开机自启.bat / 创建桌面快捷方式.bat
约定：bat 用 GBK + chcp 936，路径用英文（app）。
架构：纯 Electron，无后端、无 Python —— 价格/K线前端直连 Hyperliquid WS，
      历史K线/涨跌由主进程 Node 直连 REST（绕 CORS）。
"""
import os

BASE = os.path.dirname(os.path.abspath(__file__))   # btc-widget 根目录
APP = os.path.join(BASE, "app")


def bat(content):
    return content.replace("\n", "\r\n").encode("gbk", errors="replace")


def write_bat(name, content):
    with open(os.path.join(BASE, name), "wb") as f:
        f.write(bat(content))
    print("生成", name)


def main():
    appdir = APP.replace("\\", "\\\\")
    electron = os.path.join(APP, "node_modules", "electron", "dist", "electron.exe").replace("\\", "\\\\")

    # 一键启动：直接启动 Electron 悬浮窗（无后端）
    write_bat("启动悬浮窗.bat", f"""@echo off
chcp 936 >nul
title BTC 悬浮窗

echo 正在启动 BTC 悬浮窗...
start "" "{electron}" "{appdir}"
exit /b 0
""")

    # 关闭：杀掉 electron 进程
    write_bat("关闭悬浮窗.bat", f"""@echo off
chcp 936 >nul
echo 正在关闭悬浮窗...
taskkill /IM electron.exe /F >nul 2>&1
echo 已关闭。
exit /b 0
""")

    # 开机自启
    write_bat("设置开机自启.bat", f"""@echo off
chcp 936 >nul
echo 正在设置开机自启...
copy /Y "F:\\work\\btc-widget\\启动悬浮窗.bat" "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\BTC悬浮窗.bat" >nul
echo 完成！已加入开机自启。
pause
""")

    write_bat("取消开机自启.bat", f"""@echo off
chcp 936 >nul
echo 正在取消开机自启...
del /Q "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\BTC悬浮窗.bat" >nul 2>&1
echo 完成！已取消开机自启。
pause
""")

    # 桌面快捷方式
    write_bat("创建桌面快捷方式.bat", f"""@echo off
chcp 936 >nul
echo 正在创建桌面快捷方式...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\\BTC悬浮窗.lnk'); $s.TargetPath='F:\\work\\btc-widget\\app\\node_modules\\electron\\dist\\electron.exe'; $s.Arguments='F:\\work\\btc-widget\\app'; $s.WorkingDirectory='F:\\work\\btc-widget\\app'; $s.Save()"
echo 完成！桌面已生成「BTC悬浮窗」快捷方式。
pause
""")

    print("\n脚本生成完成。")


if __name__ == "__main__":
    main()
