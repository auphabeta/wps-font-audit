@echo off
setlocal DisableDelayedExpansion
set "package_dir=%~dp0"
set "log_file=%TEMP%\wps-font-audit-uninstall-%RANDOM%-%RANDOM%.log"
>"%log_file%" echo WPS Font Audit - uninstall
>>"%log_file%" ver
>>"%log_file%" echo Architecture: %PROCESSOR_ARCHITECTURE%
>>"%log_file%" echo Session policy: RemoteSigned, current installer process only.
powershell.exe -NoLogo -NoProfile -Command "Get-ExecutionPolicy -List | Format-Table -AutoSize" >>"%log_file%" 2>&1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%package_dir%scripts\install-windows.ps1" -Action uninstall -PackageRoot "%package_dir%." >>"%log_file%" 2>&1
set "result=%errorlevel%"
type "%log_file%"
echo.
echo Exit code: %result%
echo Log: "%log_file%"
if not "%result%"=="0" echo Keep the complete log. If blocked, check ZIP Properties / Unblock or contact IT for Group Policy restrictions.
echo.
pause
exit /b %result%
