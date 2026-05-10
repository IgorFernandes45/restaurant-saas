@echo off
cd /d %~dp0
echo ==============================================
echo  Restaurant SaaS - Print Agent
echo ==============================================
echo.
echo Certifique-se de ter criado o arquivo config.json
echo com base no config.example.json.
echo.
node agent.mjs
pause

