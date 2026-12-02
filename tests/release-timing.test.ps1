# Run locally with: pwsh -File tests/release-timing.test.ps1
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../scripts/release-timing.ps1"

$sha = 'f82c09787201c1207cf848c3938f57f4e756b8db'
$publish = @{
    name = 'Publish the release'
    status = 'completed'
    conclusion = 'success'
    started_at = '2026-12-02T00:01:09Z'
    completed_at = '2026-12-02T00:01:34Z'
}
$jobs = @(
    @{ head_sha = $sha; started_at = '2026-12-01T00:01:00Z'; steps = @($publish) }
    @{ head_sha = $sha; started_at = '2026-11-30T23:48:36Z'; steps = @() }
    @{ head_sha = $sha; conclusion = 'skipped'; started_at = $null; steps = @() }
)
$expected = @(
    'Workflow started: 2026-11-30T23:48:36Z'
    'Workflow completed: 2026-12-02T00:01:34Z'
    'Workflow duration: 24:12:58'
)
$actual = Get-ReleaseTiming -Jobs $jobs -SourceSha $sha -PublicationStep $publish.name
if (($actual -join '|') -cne ($expected -join '|')) {
    throw "Unexpected workflow timing: $($actual -join ' | ')"
}

function Assert-TimingRejected {
    param([string] $Message)
    try {
        Get-ReleaseTiming -Jobs $jobs -SourceSha $sha -PublicationStep $publish.name
    } catch {
        if ($_.Exception.Message -like "*$Message*") { return }
        throw
    }
    throw "Expected timing to be rejected: $Message"
}

$publish.status = 'in_progress'
Assert-TimingRejected 'successful completed publication step'
$publish.status = 'completed'
$publish.completed_at = $null
Assert-TimingRejected 'lacks a UTC timestamp'
$publish.completed_at = '2026-12-02T00:01:08Z'
Assert-TimingRejected 'valid publication interval'
$publish.completed_at = '2026-12-02T00:01:34Z'
$jobs[1].head_sha = 'wrong-source'
Assert-TimingRejected 'different source commit'
$jobs[1].head_sha = $sha
$jobs[1].started_at = $null
Assert-TimingRejected 'lacks a UTC timestamp'

Write-Output 'Release timing checks passed.'
