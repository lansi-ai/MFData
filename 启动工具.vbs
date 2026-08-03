Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
currentDir = fso.GetParentFolderName(WScript.ScriptFullName)
projectDir = currentDir & "\TBeeDataMan"

If Not fso.FolderExists(projectDir) Then
    MsgBox "TBeeDataMan folder not found: " & projectDir, 16, "TBeeDataMan Error"
    WScript.Quit
End If

WshShell.CurrentDirectory = projectDir
WshShell.Run "cmd /c npm run electron:dev", 1, False
