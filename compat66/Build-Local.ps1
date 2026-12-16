#requires -Version 7.5
# Run in a separate working copy with pinned inputs already present.
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    function Invoke-X08CBuildStep([string[]]$Arguments) {
        & python @Arguments
        if ($LASTEXITCODE -ne 0) { throw "Build step failed: $($Arguments -join ' ')" }
    }
    [void][IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot 'build/csharp'))
    Invoke-X08CBuildStep @('apply-agent66.py')
    Invoke-X08CBuildStep @('make_apk.py')
    Invoke-X08CBuildStep @('make_apk.py','--stock-ui')
    # The first test suite also provides the synthetic config for test66.js.
    Invoke-X08CBuildStep @('make_agent.py','--smoke')
    Invoke-X08CBuildStep @('make_agent.py','--magpie','--smoke')
    Invoke-X08CBuildStep @('make_agent.py','--magpie')
    Write-Output 'See dist for local outputs and results for test reports.'
} finally {
    Pop-Location
}
