function Get-ReleaseTiming {
    param(
        [Parameter(Mandatory)] [object[]] $Jobs,
        [Parameter(Mandatory)] [string] $SourceSha,
        [Parameter(Mandatory)] [string] $PublicationStep
    )

    if ($Jobs.Count -eq 0 -or @($Jobs | Where-Object { $_.head_sha -cne $SourceSha }).Count) {
        throw 'The attempt has no jobs, or a job has a different source commit.'
    }

    $publication = @($Jobs.steps | Where-Object { $_.name -ceq $PublicationStep })
    if ($publication.Count -ne 1 -or $publication[0].status -cne 'completed' -or
        $publication[0].conclusion -cne 'success') {
        throw 'The attempt does not have exactly one successful completed publication step.'
    }

    $parseUtc = {
        param($Value)
        if ($Value -is [datetime] -and $Value.Kind -eq [DateTimeKind]::Utc) {
            return [DateTimeOffset]$Value
        }
        if ($Value -isnot [string] -or $Value -cnotmatch '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$') {
            throw 'The attempt lacks a UTC timestamp for a required job or step.'
        }
        [DateTimeOffset]::ParseExact($Value, "yyyy-MM-ddTHH:mm:ss'Z'",
            [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal)
    }

    $starts = @(foreach ($job in $Jobs) {
        if ($job.conclusion -ne 'skipped') {
            & $parseUtc $job.started_at
        }
    })
    if ($starts.Count -eq 0) { throw 'The attempt has no started jobs.' }
    $start = $starts | Sort-Object | Select-Object -First 1
    $publishStart = & $parseUtc $publication[0].started_at
    $end = & $parseUtc $publication[0].completed_at
    if ($publishStart -lt $start -or $end -lt $publishStart) {
        throw 'The attempt timestamps do not form a valid publication interval.'
    }

    $elapsed = $end - $start
    $duration = '{0:00}:{1:00}:{2:00}' -f [math]::Floor($elapsed.TotalHours), $elapsed.Minutes, $elapsed.Seconds
    $format = "yyyy-MM-ddTHH:mm:ss'Z'"
    $culture = [Globalization.CultureInfo]::InvariantCulture
    @(
        "Workflow started: $($start.ToString($format, $culture))"
        "Workflow completed: $($end.ToString($format, $culture))"
        "Workflow duration: $duration"
    )
}
