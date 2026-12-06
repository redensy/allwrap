@echo off
rem Windows: ilk calistirmada sanal ortami kurar, sonra veriyi isleyip uygulamayi acar.
cd /d "%~dp0"
title allwrap
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
if not exist .venv\Scripts\python.exe (
  echo allwrap ilk kez kuruluyor, bir iki dakika surebilir...
  py -3 -m venv .venv || python -m venv .venv
  if not exist .venv\Scripts\python.exe (
    echo.
    echo Python bulunamadi. python.org'dan Python 3'u kur ^(kurulumda "Add Python to PATH" kutusunu isaretle^), sonra tekrar ac.
    start "" https://www.python.org/downloads/
    pause
    exit /b 1
  )
  .venv\Scripts\pip install -q -r requirements.txt
)
echo Site tarayicida aciliyor. Bu pencere acik kaldikca allwrap calisir; kapatmak icin pencereyi kapat.
.venv\Scripts\python build.py %*
if errorlevel 1 pause
