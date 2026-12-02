@echo off
title Kano Sinh Vien - Localhost (5500)
cd /d "D:\test1\kano-sinh-vien"
node dev-server.js
if errorlevel 1 pause
