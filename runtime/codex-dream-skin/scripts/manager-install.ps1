[CmdletBinding()]
param([switch]$RestartExisting)

$ErrorActionPreference = 'Stop'
$utf8 = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
. (Join-Path $PSScriptRoot 'common-windows.ps1')
. (Join-Path $PSScriptRoot 'theme-windows.ps1')

$operationLock = Enter-DreamSkinOperationLock
try {
  $SkillRoot = Split-Path -Parent $PSScriptRoot
  $StateRoot = Join-Path $env:LOCALAPPDATA 'CodexDreamSkin'
  $backup = Join-Path $StateRoot 'config.before-dream-skin.toml'
  if (Test-Path -LiteralPath $backup -PathType Leaf) {
    Write-Host 'Dream Skin base configuration is already installed.'
    exit 0
  }

  $null = Get-DreamSkinNodeRuntime
  $installs = @(Get-DreamSkinRegisteredCodexInstalls)
  if ($installs.Count -eq 0) {
    throw 'The official OpenAI.Codex Store package is not installed or its identity cannot be validated.'
  }
  foreach ($codex in $installs) {
    $running = @(Get-DreamSkinCodexProcesses -Codex $codex)
    if ($running.Count -gt 0) {
      if (-not $RestartExisting) {
        throw 'Codex must close once before the theme manager can initialize its reversible configuration backup.'
      }
      Stop-DreamSkinCodex -Codex $codex -AllowForce
    }
  }

  $null = Initialize-DreamSkinThemeStore -SkillRoot $SkillRoot -StateRoot $StateRoot
  $config = Join-Path $HOME '.codex\config.toml'
  Install-DreamSkinBaseTheme -ConfigPath $config -BackupPath $backup
  Write-Host 'Dream Skin base configuration initialized.'
} finally {
  Exit-DreamSkinOperationLock -Mutex $operationLock
}
