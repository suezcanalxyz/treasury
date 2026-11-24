@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Treasury Connect - setup
set "APP=%LOCALAPPDATA%\Suez\TreasuryConnect"
echo Treasury Connect installs a local read-only MetaTrader wallet companion.
echo Python 3.12 x64 and two Python packages are required. No broker password is collected.
choice /C YN /N /M "Continue installation? [Y/N] "
if errorlevel 2 exit /b 0
set "PYEXE="
for /f "delims=" %%P in ('py -3.12 -c "import sys; print(sys.executable)" 2^>nul') do set "PYEXE=%%P"
if not defined PYEXE if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PYEXE=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if defined PYEXE goto python_ready
where winget >nul 2>&1
if errorlevel 1 goto python_missing
echo Installing Python 3.12 using Windows Package Manager...
winget install --id Python.Python.3.12 --exact --scope user --architecture x64 --source winget --accept-source-agreements
if errorlevel 1 goto python_missing
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PYEXE=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined PYEXE for /f "delims=" %%P in ('py -3.12 -c "import sys; print(sys.executable)" 2^>nul') do set "PYEXE=%%P"
if not defined PYEXE goto python_missing
:python_ready
"%PYEXE%" -c "import struct; assert struct.calcsize('P') == 8; import tkinter" || goto python_missing
if not exist "%APP%" mkdir "%APP%" || goto failed
"%PYEXE%" -m venv "%APP%\venv" || goto failed
"%APP%\venv\Scripts\python.exe" -m pip install --disable-pip-version-check --only-binary=:all: -r "%~dp0requirements.txt" || goto failed
copy /y "%~dp0mt5_wallet_companion.py" "%APP%\mt5_wallet_companion.py" >nul || goto failed
copy /y "%~dp0connect_gui.py" "%APP%\connect_gui.py" >nul || goto failed
copy /y "%~dp0Open-Treasury-Connect.cmd" "%APP%\Open-Treasury-Connect.cmd" >nul || goto failed
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'Treasury Connect.lnk')); $s.TargetPath=[IO.Path]::Combine($env:APP,'venv','Scripts','pythonw.exe'); $s.Arguments=[char]34+[IO.Path]::Combine($env:APP,'connect_gui.py')+[char]34; $s.WorkingDirectory=$env:APP; $s.Save()" || echo Desktop shortcut could not be created. Use Open-Treasury-Connect.cmd in the install folder.
choice /C YN /N /M "Allow the Treasury website to open the installed companion? [Y/N] "
if errorlevel 2 goto startup_option
powershell -NoProfile -Command "$k='HKCU:\Software\Classes\treasury-connect'; New-Item -Path $k -Force | Out-Null; Set-Item -Path $k -Value 'URL: Treasury Connect'; New-ItemProperty -Path $k -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null; New-Item -Path ($k+'\shell\open\command') -Force | Out-Null; $exe=[IO.Path]::Combine($env:APP,'venv','Scripts','pythonw.exe'); $script=[IO.Path]::Combine($env:APP,'connect_gui.py'); $fixed=('{0}{1}{0} {0}{2}{0}' -f [char]34,$exe,$script); Set-Item -Path ($k+'\shell\open\command') -Value $fixed" || echo Browser launch setup failed. Use the desktop shortcut instead.
:startup_option
choice /C YN /N /M "Start Treasury Connect automatically when you sign in to Windows? [Y/N] "
if errorlevel 2 goto launch
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Startup'),'Treasury Connect.lnk')); $s.TargetPath=[IO.Path]::Combine($env:APP,'venv','Scripts','pythonw.exe'); $s.Arguments=[char]34+[IO.Path]::Combine($env:APP,'connect_gui.py')+[char]34; $s.WorkingDirectory=$env:APP; $s.Save()" || echo Automatic startup could not be configured.
:launch
start "" "%APP%\venv\Scripts\pythonw.exe" "%APP%\connect_gui.py"
echo Installation complete.
exit /b 0
:python_missing
echo Python 3.12 x64 with Tkinter is required. Install from https://www.python.org/downloads/windows/ and rerun setup.
pause
exit /b 1
:failed
echo Installation did not complete. Review the message above and retry.
pause
exit /b 1
