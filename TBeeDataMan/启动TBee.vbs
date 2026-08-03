' 蜜蜂数据 启动工具 - 编译 + 启动 Vite + Electron
Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
currentDir = fso.GetParentFolderName(WScript.ScriptFullName)

' 1. 编译 Electron TypeScript
WshShell.Run "cmd /c cd /d """ & currentDir & """ && npx tsc -p tsconfig.node.json", 0, True

' 2. 启动 Vite 开发服务器 + Electron
WshShell.CurrentDirectory = currentDir
WshShell.Run "cmd /c cd /d """ & currentDir & """ && npm run electron:dev", 1, False
