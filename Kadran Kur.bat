@echo off
rem Windows: cift tikla. Kurulum tarayicinda acilir.
chcp 65001 >nul
title Kadran Kur
set "KADRAN_DIR=%~dp0"
powershell -NoProfile -Command "Invoke-Expression ([IO.File]::ReadAllText((Join-Path $env:KADRAN_DIR 'kur.ps1')))"
pause
