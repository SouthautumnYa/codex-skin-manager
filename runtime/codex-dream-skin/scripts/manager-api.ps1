[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('status', 'list-themes', 'seed-theme', 'use-theme', 'create-theme', 'rename-theme', 'delete-theme', 'pause')]
  [string]$Command,
  [string]$ThemeId,
  [string]$Name,
  [string]$SourceDirectory,
  [string]$ImagePath,
  [string]$ThemeJsonBase64,
  [ValidateSet('true', 'false')]
  [string]$Paused = 'false'
)

$ErrorActionPreference = 'Stop'
$utf8 = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
. (Join-Path $PSScriptRoot 'common-windows.ps1')
. (Join-Path $PSScriptRoot 'theme-windows.ps1')

$SkillRoot = Split-Path -Parent $PSScriptRoot
$StateRoot = Join-Path $env:LOCALAPPDATA 'CodexDreamSkin'

function Write-ManagerJson {
  param([Parameter(Mandatory = $true)][AllowNull()][object]$Value)
  $json = $Value | ConvertTo-Json -Depth 12 -Compress
  Write-Output ('__YMSM_JSON__' + $json)
}

function ConvertTo-ManagerThemeId {
  param([Parameter(Mandatory = $true)][string]$Value)
  $id = $Value.Trim().ToLowerInvariant() -replace '[^a-z0-9_-]+', '-'
  $id = $id.Trim('-')
  if (-not $id -or $id.Length -gt 64) { throw 'Theme id is invalid.' }
  return $id
}

function Test-ManagerBundledThemeId {
  param([Parameter(Mandatory = $true)][string]$ThemeId)
  return $ThemeId -ceq 'yuexin-miao' -or $ThemeId -ceq 'void-gothic'
}

function Get-ManagerThemeRecord {
  param(
    [Parameter(Mandatory = $true)][string]$Directory,
    [bool]$Active = $false,
    [bool]$Protected = $false,
    [switch]$SkipImageMetadata
  )
  $loaded = Read-DreamSkinTheme -ThemeDirectory $Directory -SkipImageMetadata:$SkipImageMetadata
  return [pscustomobject]@{
    id = "$($loaded.Theme.id)"
    name = if ($loaded.Theme.name) { "$($loaded.Theme.name)" } else { Split-Path -Leaf $Directory }
    subtitle = if ($loaded.Theme.brandSubtitle) { "$($loaded.Theme.brandSubtitle)" } else { '' }
    tagline = if ($loaded.Theme.tagline) { "$($loaded.Theme.tagline)" } else { '' }
    appearance = if ($loaded.Theme.appearance) { "$($loaded.Theme.appearance)" } else { 'auto' }
    accent = if ($loaded.Theme.palette -and $loaded.Theme.palette.accent) { "$($loaded.Theme.palette.accent)" } else { '' }
    imagePath = $loaded.ImagePath
    directory = $loaded.Directory
    active = $Active
    protected = $Protected
  }
}

function Get-ManagerThemeRecords {
  param(
    [Parameter(Mandatory = $true)][object]$Paths,
    [switch]$ReadOnly,
    [switch]$SkipImageMetadata
  )
  $active = $null
  try { $active = Read-DreamSkinTheme -ThemeDirectory $Paths.Active -SkipImageMetadata:$SkipImageMetadata } catch {}
  $records = @()
  foreach ($saved in @(Get-DreamSkinSavedThemes -StateRoot $StateRoot -ReadOnly:$ReadOnly -SkipImageMetadata:$SkipImageMetadata)) {
    try {
      $isActive = $null -ne $active -and "$($active.Theme.id)" -ceq "$($saved.Id)"
      $records += Get-ManagerThemeRecord -Directory $saved.Path -Active $isActive `
        -Protected:(Test-ManagerBundledThemeId -ThemeId "$($saved.Id)") -SkipImageMetadata:$SkipImageMetadata
    } catch {}
  }
  return @($records)
}

$readOnlyCommand = $Command -in @('status', 'list-themes')
$operationLock = $null
try {
  if ($readOnlyCommand) {
    # Status must not contend with an active apply/install/restore operation.
    # It only reads atomically-written theme state and may return a partial
    # snapshot while the writer completes.
    $paths = Get-DreamSkinThemePaths -StateRoot $StateRoot
  } else {
    $operationLock = Enter-DreamSkinOperationLock
    $paths = Initialize-DreamSkinThemeStore -SkillRoot $SkillRoot -StateRoot $StateRoot
  }

  switch ($Command) {
    'status' {
      $state = $null
      try { $state = Read-DreamSkinState -Path $paths.State } catch {}
      $codex = $null
      try { $codex = Get-DreamSkinCodexInstall } catch {}
      $codexRunning = $false
      if ($null -ne $codex) {
        try { $codexRunning = @(Get-DreamSkinCodexProcesses -Codex $codex).Count -gt 0 } catch {}
      }
      $port = if ($null -ne $state -and $state.port) { [int]$state.port } else { 9335 }
      $verified = $false
      if ($null -ne $codex) {
        try { $verified = $null -ne (Get-DreamSkinVerifiedCdpIdentity -Port $port -Codex $codex) } catch {}
      }
      $active = $null
      try { $active = Get-ManagerThemeRecord -Directory $paths.Active -Active $true -SkipImageMetadata } catch {}
      $node = $null
      try { $node = Get-DreamSkinNodeRuntime } catch {}
      $themes = @(Get-ManagerThemeRecords -Paths $paths -ReadOnly -SkipImageMetadata)
      Write-ManagerJson ([pscustomobject]@{
        installed = Test-Path -LiteralPath (Join-Path $StateRoot 'config.before-dream-skin.toml') -PathType Leaf
        codexInstalled = $null -ne $codex
        codexRunning = $codexRunning
        codexVersion = if ($null -ne $codex) { "$($codex.Version)" } else { '' }
        sessionVerified = $verified
        running = $verified -and $null -ne $state
        paused = Test-DreamSkinPaused -StateRoot $StateRoot
        port = $port
        activeTheme = $active
        themes = $themes
        nodeVersion = if ($null -ne $node) { "$($node.Version)" } else { '' }
        stateRoot = $StateRoot
        logs = [pscustomobject]@{
          injector = Join-Path $StateRoot 'injector.log'
          error = Join-Path $StateRoot 'injector-error.log'
          verify = Join-Path $StateRoot 'verify.log'
        }
      })
    }
    'list-themes' {
      Write-ManagerJson ([pscustomobject]@{ themes = @(Get-ManagerThemeRecords -Paths $paths -ReadOnly -SkipImageMetadata) })
    }
    'seed-theme' {
      if (-not $SourceDirectory) { throw 'Source theme directory is required.' }
      $source = Read-DreamSkinTheme -ThemeDirectory ([System.IO.Path]::GetFullPath($SourceDirectory))
      $id = ConvertTo-ManagerThemeId -Value "$($source.Theme.id)"
      $destination = Join-Path $paths.Saved $id
      if (-not (Test-Path -LiteralPath $destination -PathType Container)) {
        $temporary = Join-Path $paths.Saved ('.seed-' + [guid]::NewGuid().ToString('N'))
        Ensure-DreamSkinManagedDirectory -Path $temporary -Root $paths.Root
        try {
          $extension = [System.IO.Path]::GetExtension($source.ImagePath).ToLowerInvariant()
          $imageName = 'art' + $extension
          Copy-Item -LiteralPath $source.ImagePath -Destination (Join-Path $temporary $imageName) -Force
          $theme = $source.Theme | ConvertTo-Json -Depth 8 | ConvertFrom-Json
          $theme.id = $id
          $theme.image = $imageName
          Write-DreamSkinTheme -ThemeDirectory $temporary -Theme $theme
          $null = Read-DreamSkinTheme -ThemeDirectory $temporary
          Move-Item -LiteralPath $temporary -Destination $destination
        } finally {
          Remove-Item -LiteralPath $temporary -Recurse -Force -ErrorAction SilentlyContinue
        }
      }
      Write-ManagerJson (Get-ManagerThemeRecord -Directory $destination -Protected:(Test-ManagerBundledThemeId -ThemeId $id))
    }
    'use-theme' {
      if (-not $ThemeId) { throw 'Theme id is required.' }
      $match = @(Get-DreamSkinSavedThemes -StateRoot $StateRoot) | Where-Object { "$($_.Id)" -ceq $ThemeId } | Select-Object -First 1
      if ($null -eq $match) { throw 'Theme was not found.' }
      $null = Use-DreamSkinSavedTheme -ThemeDirectory $match.Path -StateRoot $StateRoot
      Set-DreamSkinPaused -Paused $false -StateRoot $StateRoot | Out-Null
      Write-ManagerJson (Get-ManagerThemeRecord -Directory $paths.Active -Active $true `
        -Protected:(Test-ManagerBundledThemeId -ThemeId $ThemeId))
    }
    'create-theme' {
      if (-not $ImagePath -or -not $Name -or -not $ThemeJsonBase64) {
        throw 'Theme image, name, and metadata are required.'
      }
      $json = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($ThemeJsonBase64))
      $theme = $json | ConvertFrom-Json -ErrorAction Stop
      $null = Set-DreamSkinActiveTheme -ImagePath $ImagePath -Theme $theme -Name $Name -StateRoot $StateRoot
      $saved = Save-DreamSkinCurrentTheme -Name $Name -StateRoot $StateRoot
      $null = Use-DreamSkinSavedTheme -ThemeDirectory $saved.Directory -StateRoot $StateRoot
      Set-DreamSkinPaused -Paused $false -StateRoot $StateRoot | Out-Null
      Write-ManagerJson (Get-ManagerThemeRecord -Directory $saved.Directory -Active $true)
    }
    'rename-theme' {
      if (-not $ThemeId -or -not $Name) { throw 'Theme id and name are required.' }
      $trimmedName = "$Name".Trim()
      if (-not $trimmedName -or $trimmedName.Length -gt 80 -or $trimmedName -match '[\u0000-\u001f]') {
        throw 'Theme name must be between 1 and 80 visible characters.'
      }
      $match = @(Get-DreamSkinSavedThemes -StateRoot $StateRoot) | Where-Object { "$($_.Id)" -ceq $ThemeId } | Select-Object -First 1
      if ($null -eq $match) { throw 'Theme was not found.' }
      if (-not (Test-DreamSkinThemePathWithin -Path $match.Path -Root $paths.Saved)) {
        throw 'Theme path escaped the managed theme folder.'
      }
      $saved = Read-DreamSkinTheme -ThemeDirectory $match.Path
      $saved.Theme.name = $trimmedName
      Write-DreamSkinTheme -ThemeDirectory $saved.Directory -Theme $saved.Theme

      $active = Read-DreamSkinTheme -ThemeDirectory $paths.Active
      $isActive = "$($active.Theme.id)" -ceq $ThemeId
      if ($isActive) {
        $active.Theme.name = $trimmedName
        Write-DreamSkinTheme -ThemeDirectory $paths.Active -Theme $active.Theme
      }
      Write-ManagerJson (Get-ManagerThemeRecord -Directory $saved.Directory -Active:$isActive `
        -Protected:(Test-ManagerBundledThemeId -ThemeId $ThemeId))
    }
    'delete-theme' {
      if (-not $ThemeId) { throw 'Theme id is required.' }
      if (Test-ManagerBundledThemeId -ThemeId $ThemeId) { throw 'Built-in themes cannot be deleted.' }
      $active = Read-DreamSkinTheme -ThemeDirectory $paths.Active
      if ("$($active.Theme.id)" -ceq $ThemeId) { throw 'Switch to another theme before deleting the active theme.' }
      $match = @(Get-DreamSkinSavedThemes -StateRoot $StateRoot) | Where-Object { "$($_.Id)" -ceq $ThemeId } | Select-Object -First 1
      if ($null -eq $match) { throw 'Theme was not found.' }
      if (-not (Test-DreamSkinThemePathWithin -Path $match.Path -Root $paths.Saved)) {
        throw 'Theme path escaped the managed theme folder.'
      }
      Remove-Item -LiteralPath $match.Path -Recurse -Force
      Write-ManagerJson ([pscustomobject]@{ deleted = $ThemeId })
    }
    'pause' {
      $value = $Paused -ceq 'true'
      Set-DreamSkinPaused -Paused $value -StateRoot $StateRoot | Out-Null
      Write-ManagerJson ([pscustomobject]@{ paused = $value })
    }
  }
} finally {
  if ($null -ne $operationLock) { Exit-DreamSkinOperationLock -Mutex $operationLock }
}
