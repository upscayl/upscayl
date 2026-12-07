@echo off
setlocal
python "%~dp0upscayl_cli.py" %*
exit /b %ERRORLEVEL%
