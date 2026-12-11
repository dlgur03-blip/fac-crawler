@echo off
rem ============================================================
rem FACTORIES unified daemon (crawl + repost) auto-restart wrapper
rem
rem - Restarts the daemon 10 seconds after it exits.
rem - Chrome is launched detached, so the logged-in window survives a daemon crash.
rem - Log: unified-daemon.log in the fac-crawler root.
rem - Launched at logon by Startup\FACTORIES-UnifiedDaemon.cmd
rem
rem KEEP THIS FILE ASCII-ONLY WITH CRLF LINE ENDINGS. NO chcp.
rem   2026-12-11: the old version had Korean text, LF endings and "chcp 65001".
rem   cmd misparsed it ("'-daemon' is not recognized"), the wait also failed,
rem   and it spun every 0.1s filling the log. %~dp0 resolves the Korean
rem   project path correctly, so no non-ASCII literal is needed here.
rem
rem Do not run the old FACTORIES-CrawlerDaemon / FACTORIES-PosterDaemon tasks
rem at the same time (same Naver account from several places).
rem ============================================================
cd /d "%~dp0..\.."
if errorlevel 1 exit /b 1

:loop
echo [%date% %time%] ===== unified daemon start (crawl+repost) ===== >> unified-daemon.log
call npm run unified-daemon >> unified-daemon.log 2>&1
echo [%date% %time%] daemon exited (code %errorlevel%) - restarting in 10s >> unified-daemon.log
rem ping instead of timeout: timeout fails when there is no interactive console
ping -n 11 127.0.0.1 >nul
goto loop
