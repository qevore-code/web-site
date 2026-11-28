' Скрытый автозапуск сервера «Нити» (Windows 10/11).
Dim shell, scriptDir, quote, command
Set shell = CreateObject("WScript.Shell")
scriptDir = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
quote = Chr(34)
command = "cmd /c " & quote & quote & scriptDir & "start-messenger.cmd" & quote & quote
shell.Run command, 0, False
