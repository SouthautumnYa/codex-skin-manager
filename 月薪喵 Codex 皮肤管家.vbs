Option Explicit

' Silent desktop launcher for a locally available Node + Electron runtime.
Dim shell, fso, root, cli, nodePath, candidates, candidate, command, index, probe, output, lines, line

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

root = fso.GetParentFolderName(WScript.ScriptFullName)
cli = fso.BuildPath(root, "node_modules\electron\cli.js")
candidates = Array( _
  shell.ExpandEnvironmentStrings("%ProgramFiles%\nodejs\node.exe"), _
  shell.ExpandEnvironmentStrings("%LocalAppData%\Programs\nodejs\node.exe") _
)

nodePath = ""
On Error Resume Next
Set probe = shell.Exec("cmd.exe /d /c where node.exe")
If Err.Number = 0 Then
  output = probe.StdOut.ReadAll
  lines = Split(output, vbCrLf)
  For Each line In lines
    candidate = Trim(line)
    If fso.FileExists(candidate) Then
      nodePath = candidate
      Exit For
    End If
  Next
End If
Err.Clear
On Error GoTo 0

For Each candidate In candidates
  If nodePath = "" And fso.FileExists(candidate) Then
    nodePath = candidate
    Exit For
  End If
Next

If nodePath = "" Or Not fso.FileExists(cli) Then
  MsgBox "The manager runtime is incomplete. Open the project folder and run npm install.", 16, "Yuexin Miao Codex Manager"
  WScript.Quit 1
End If

Function Quote(value)
  Quote = Chr(34) & CStr(value) & Chr(34)
End Function

command = Quote(nodePath) & " " & Quote(cli) & " " & Quote(root)
For index = 0 To WScript.Arguments.Count - 1
  command = command & " " & Quote(WScript.Arguments(index))
Next

shell.CurrentDirectory = root
shell.Run command, 0, False
