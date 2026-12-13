@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 未找到 Node.js。请安装 Node.js 22 或更新版本。
  pause
  exit /b 1
)
if not exist "node_modules\express" (
  echo 正在安装项目依赖，首次运行需要联网...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo 校园墙地址：http://127.0.0.1:3100
echo 保持此窗口开启，按 Ctrl+C 停止。
node scripts/local.js
pause
