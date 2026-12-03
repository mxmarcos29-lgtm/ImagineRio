@echo off
setlocal EnableExtensions
title Historias Atlanticas
cd /d "%~dp0"

rem ==========================================================================
rem  Historias Atlanticas - atalho para testar o site no Windows
rem  Clique duas vezes neste arquivo.
rem ==========================================================================

rem --- Node.js instalado? ---------------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [ERRO] O Node.js nao foi encontrado.
  echo  Instale a versao LTS em https://nodejs.org e abra este arquivo de novo.
  echo.
  pause
  exit /b 1
)
node -e "const v=process.versions.node.split('.').map(Number);process.exit(v[0]>22||(v[0]===22&&v[1]>=13)?0:1)"
if errorlevel 1 (
  echo.
  echo  [ERRO] Seu Node.js e antigo. Este projeto precisa da versao 22.13 ou mais nova.
  for /f %%v in ('node -v') do echo  Versao instalada: %%v
  echo  Baixe a versao LTS em https://nodejs.org
  echo.
  pause
  exit /b 1
)

:menu
cls
echo.
echo   ==============================================
echo     HISTORIAS ATLANTICAS - menu de testes
echo   ==============================================
echo.
echo     1. Atualizar (git pull), preparar e abrir o site
echo     2. So abrir o site (sem atualizar)
echo     3. Rodar os testes automaticos
echo     4. Recriar o banco de dados (APAGA correcoes e contas)
echo     5. Criar ou trocar senha de administrador
echo     6. Sair
echo.
set "OPCAO="
set /p OPCAO="   Escolha uma opcao e aperte Enter: "

if "%OPCAO%"=="1" goto atualizar
if "%OPCAO%"=="2" goto iniciar
if "%OPCAO%"=="3" goto testes
if "%OPCAO%"=="4" goto recriar
if "%OPCAO%"=="5" goto admin
if "%OPCAO%"=="6" exit /b 0
goto menu

rem --- 1. Atualizar ----------------------------------------------------------
:atualizar
echo.
where git >nul 2>nul
if errorlevel 1 (
  echo  [AVISO] Git nao encontrado; pulando a atualizacao.
) else if exist ".git" (
  echo  ^> Baixando as atualizacoes do GitHub...
  git pull
  if errorlevel 1 (
    echo.
    echo  [AVISO] O git pull falhou. Veja a mensagem acima.
    echo  Vou continuar com a versao que ja esta no computador.
    pause
  )
)
call :preparar
if errorlevel 1 goto menu
goto abrir

rem --- 2. Iniciar ------------------------------------------------------------
:iniciar
if not exist "node_modules" (
  call :preparar
  if errorlevel 1 goto menu
) else if not exist "dist\index.html" (
  call :preparar
  if errorlevel 1 goto menu
)
goto abrir

rem --- Instala dependencias e gera o site -----------------------------------
:preparar
echo.
echo  ^> Instalando dependencias (pode levar alguns minutos na primeira vez)...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo  [ERRO] Falha no npm install. Veja a mensagem acima.
  pause
  exit /b 1
)
echo.
echo  ^> Gerando o site...
call npm run build
if errorlevel 1 (
  echo.
  echo  [ERRO] Falha ao gerar o site. Veja a mensagem acima.
  pause
  exit /b 1
)
exit /b 0

rem --- Sobe o servidor em outra janela e abre o navegador -------------------
:abrir
echo.
echo  ^> Iniciando o servidor em outra janela...
echo    (para desligar o site, feche a janela "Historias Atlanticas - servidor")
start "Historias Atlanticas - servidor" cmd /k "node --disable-warning=ExperimentalWarning server/index.js"
echo  ^> Aguardando o servidor ficar pronto...
set /a TENTATIVAS=0
:espera
set /a TENTATIVAS+=1
curl -s -o nul http://localhost:3000/api/meta >nul 2>nul
if not errorlevel 1 goto pronto
if %TENTATIVAS% GEQ 60 (
  echo.
  echo  [AVISO] O servidor demorou para responder. Veja a janela do servidor.
  echo  Se estiver tudo certo la, abra http://localhost:3000 no navegador.
  pause
  goto menu
)
timeout /t 1 /nobreak >nul
goto espera

:pronto
start "" http://localhost:3000
echo.
echo  Site aberto em http://localhost:3000
echo  Administracao: http://localhost:3000/admin  (usuario admin / senha admin em testes)
echo.
pause
goto menu

rem --- 3. Testes -------------------------------------------------------------
:testes
echo.
if not exist "node_modules" (
  call :preparar
  if errorlevel 1 goto menu
)
call npm test
echo.
pause
goto menu

rem --- 4. Recriar banco ------------------------------------------------------
:recriar
echo.
echo  ATENCAO: isto apaga o banco de dados e todas as correcoes feitas na
echo  administracao, alem das contas e favoritos dos usuarios.
echo  Ele sera recriado a partir da planilha original na proxima vez que o site abrir.
echo  Feche antes a janela do servidor, se estiver aberta.
echo.
set "CONF="
set /p CONF="  Digite APAGAR para confirmar: "
if not "%CONF%"=="APAGAR" (
  echo  Cancelado.
  pause
  goto menu
)
if exist "data\historias-atlanticas.db" del /q "data\historias-atlanticas.db"
if exist "data\historias-atlanticas.db-wal" del /q "data\historias-atlanticas.db-wal"
if exist "data\historias-atlanticas.db-shm" del /q "data\historias-atlanticas.db-shm"
echo  Banco apagado. Use a opcao 2 para abrir o site e recria-lo.
pause
goto menu

rem --- 5. Administrador ------------------------------------------------------
:admin
echo.
set "AUSER="
set "APASS="
set /p AUSER="  Usuario do administrador: "
set /p APASS="  Senha (8 caracteres ou mais): "
call npm run admin:create -- "%AUSER%" "%APASS%"
echo.
pause
goto menu
