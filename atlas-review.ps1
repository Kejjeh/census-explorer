# Run from a Hospital Atlas checkout. -CheckOnly performs setup diagnostics without a model call.
[CmdletBinding()]
param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$oldPath = $env:Path
foreach ($name in 'ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','OPENAI_API_KEY','CODEX_API_KEY','CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX','CLAUDE_CODE_USE_FOUNDRY','OPENAI_BASE_URL','ANTHROPIC_BASE_URL') {
    if ([Environment]::GetEnvironmentVariable($name)) { throw "Check subscription authentication before starting. Found $name." }
}
$native = Join-Path $env:APPDATA 'npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/codex'
if (!(Test-Path -LiteralPath "$native/codex.exe")) { throw 'Install the Windows x64 Codex CLI through npm first.' }
Push-Location $PSScriptRoot
try {
    $env:Path = "$native;$oldPath"
    $auth = (& claude.cmd auth status | ConvertFrom-Json)
    if (!$auth.loggedIn -or $auth.authMethod -ne 'claude.ai' -or $auth.apiProvider -ne 'firstParty' -or $auth.subscriptionType -notin 'max','pro') { throw 'Claude subscription sign-in required.' }
    $login = & "$native/codex.exe" login status 2>&1
    if ($LASTEXITCODE -ne 0 -or "$login" -notmatch 'Logged in using ChatGPT') { throw 'ChatGPT sign-in required.' }
    $plugins = & claude.cmd plugin list --json | ConvertFrom-Json
    $active = @($plugins | Where-Object { $_.id -eq 'codex@openai-codex' -and $_.enabled })
    if ($active.Count -ne 1) { throw 'Enable exactly one official OpenAI Codex plugin in Claude Code.' }
    $plugin = Join-Path $active[0].installPath 'scripts/codex-companion.mjs'
    $setup = & node $plugin setup --json | ConvertFrom-Json
    if (!$setup.ready -or $setup.reviewGateEnabled) { throw 'Check Codex readiness and disable the automatic stop gate.' }
    if ($CheckOnly) { Write-Output 'Subscription logins detected. Codex is ready. Stop gate off.' }
    else { & claude.cmd }
} finally {
    $env:Path = $oldPath
    Pop-Location
}
