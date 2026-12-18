import { TWEAK_MAP, type Tweak } from "./tweaks";
import { CRITICAL_PROCESSES, PAUSE_CATALOG } from "./safety";
import type { DisplayVals } from "./games";

/**
 * Generators for the Nexus PowerShell agent scripts. The web console never touches the PC it is
 * viewed from - these scripts do, with a backup of every original value, verification after every
 * change and a report that is imported back into the console.
 * NOTE: PowerShell snippets below deliberately avoid backticks and "${" so they can live in String.raw.
 */

const COMMON = String.raw`
$ErrorActionPreference = 'Stop'
$Root = Join-Path $env:ProgramData 'NexusOptimizer'
New-Item -ItemType Directory -Force -Path $Root | Out-Null
$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

function Send-Nexus($path, $obj) {
  $json = $obj | ConvertTo-Json -Depth 12 -Compress
  $file = Join-Path $Root ('report-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.json')
  Set-Content -Path $file -Value $json -Encoding UTF8
  try {
    Invoke-RestMethod -Uri ($Server + $path) -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($json)) -ContentType 'application/json; charset=utf-8' -TimeoutSec 20 | Out-Null
    Write-Host 'Report sent to the Nexus console.' -ForegroundColor Green
  } catch {
    try { Set-Clipboard -Value $json } catch {}
    Write-Host ('Could not reach the Nexus console. The report was saved to ' + $file + ' and copied to the clipboard. Paste it into the console Import box.') -ForegroundColor Yellow
  }
}

function RegPath($hive, $path) { if ($hive -eq 'HKLM') { return ('HKLM:\' + $path) } else { return ('HKCU:\' + $path) } }
function U32($v) { $x = [int64]$v; if ($x -lt 0) { $x += 4294967296 }; return $x }
function ToInt32($v) { return [BitConverter]::ToInt32([BitConverter]::GetBytes([uint32](U32 $v)), 0) }

function Get-RegVal($p, $name) {
  try { $k = Get-Item -LiteralPath $p -ErrorAction Stop } catch { return @{ exists = $false } }
  if ($k.GetValueNames() -notcontains $name) { return @{ exists = $false } }
  $kind = $k.GetValueKind($name).ToString()
  $val = $k.GetValue($name, $null, 'DoNotExpandEnvironmentNames')
  if ($kind -eq 'Binary') { $val = (($val | ForEach-Object { $_.ToString('x2') }) -join '') }
  return @{ exists = $true; kind = $kind; value = $val }
}
function Set-RegVal($p, $name, $type, $value) {
  if (-not (Test-Path -LiteralPath $p)) { New-Item -Path $p -Force | Out-Null }
  switch ($type) {
    'DWord' { New-ItemProperty -LiteralPath $p -Name $name -PropertyType DWord -Value (ToInt32 $value) -Force | Out-Null }
    'Binary' {
      $s = [string]$value
      $b = [byte[]]@(for ($i = 0; $i -lt $s.Length; $i += 2) { [Convert]::ToByte($s.Substring($i, 2), 16) })
      New-ItemProperty -LiteralPath $p -Name $name -PropertyType Binary -Value $b -Force | Out-Null
    }
    'ExpandString' { New-ItemProperty -LiteralPath $p -Name $name -PropertyType ExpandString -Value ([string]$value) -Force | Out-Null }
    default { New-ItemProperty -LiteralPath $p -Name $name -PropertyType String -Value ([string]$value) -Force | Out-Null }
  }
}
function Assert-RestorableKind($st) {
  if ($st.exists -and @('DWord', 'String', 'ExpandString', 'Binary') -notcontains $st.kind) { throw ('The existing value has the unsupported type ' + $st.kind + ' and cannot be backed up safely. Nothing was changed.') }
}
function Restore-RegVal($p, $name, $o) {
  if (-not $o.exists) {
    # The value did not exist before: remove ONLY the value we created, never the key.
    if (Test-Path -LiteralPath $p) { Remove-ItemProperty -LiteralPath $p -Name $name -ErrorAction SilentlyContinue }
  } else { Set-RegVal $p $name $o.kind $o.value }
}
function Match-Reg($cur, $type, $val) {
  if (-not $cur.exists) { return $false }
  switch ($type) {
    'DWord' { return ((U32 $cur.value) -eq (U32 $val)) }
    'Binary' { return (([string]$cur.value).ToLower() -eq ([string]$val).ToLower()) }
    default { return ([string]$cur.value -eq [string]$val) }
  }
}
function Match-Orig($cur, $o) {
  if (-not $o.exists) { return (-not $cur.exists) }
  return (Match-Reg $cur $o.kind $o.value)
}
function Get-PwrVal($sub, $set) {
  $o = (powercfg /qh SCHEME_CURRENT $sub $set) -join ' '
  if ($o -match 'Current AC Power Setting Index:\s*0x([0-9a-fA-F]+)') { return [Convert]::ToInt64($Matches[1], 16) }
  return $null
}
function Set-PwrVal($sub, $set, $v) {
  powercfg /setacvalueindex SCHEME_CURRENT $sub $set ([int64]$v) | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'powercfg refused the change (setting may not exist on this PC).' }
  powercfg /setactive SCHEME_CURRENT | Out-Null
}
function Get-Svc($n) {
  $s = Get-CimInstance Win32_Service -Filter ("Name='" + $n + "'") -ErrorAction SilentlyContinue
  if (-not $s) { return @{ exists = $false } }
  $d = 0
  try { $d = [int](Get-ItemProperty ('HKLM:\SYSTEM\CurrentControlSet\Services\' + $n) -ErrorAction Stop).DelayedAutostart } catch {}
  return @{ exists = $true; start = $s.StartMode; state = $s.State; delayed = $d }
}
function Set-SvcStart($n, $mode, $delayed) {
  $s = Get-Svc $n
  if (-not $s.exists) { throw ('Service ' + $n + ' is not installed on this PC, nothing to change.') }
  $m = $mode
  if ($mode -eq 'Auto') { $m = 'Automatic' }
  Set-Service -Name $n -StartupType $m
  if ($mode -eq 'Auto' -and $delayed -eq 1) { Set-ItemProperty ('HKLM:\SYSTEM\CurrentControlSet\Services\' + $n) -Name DelayedAutostart -Value 1 -Type DWord }
  if ($mode -eq 'Disabled') { try { Stop-Service -Name $n -Force -ErrorAction Stop } catch {} }
}
function Restore-Svc($n, $o) {
  Set-SvcStart $n $o.start $o.delayed
  if ($o.state -eq 'Running' -and $o.start -ne 'Disabled') { try { Start-Service -Name $n } catch {} }
}
`;

const TWEAK_RUNTIME = String.raw`
function Read-Op($op) {
  switch ($op.t) {
    'reg' { return (Get-RegVal (RegPath $op.hive $op.path) $op.name) }
    'regEach' {
      $res = @()
      $base = RegPath $op.hive $op.base
      if (Test-Path -LiteralPath $base) {
        foreach ($c in (Get-ChildItem -LiteralPath $base)) {
          $ip = $c.GetValue('DhcpIPAddress'); if (-not $ip) { $ip = $c.GetValue('IPAddress') }
          if ($ip -and (($ip -join '') -ne '0.0.0.0')) { $res += @{ key = $c.PSChildName; state = (Get-RegVal ($base + '\' + $c.PSChildName) $op.name) } }
        }
      }
      return ,$res
    }
    'power' { return (Get-PwrVal $op.sub $op.setting) }
    'svc' { return (Get-Svc $op.name) }
    'ps' { return ([string](& ([scriptblock]::Create($op.read)))).Trim() }
  }
}
function Apply-Op($op) {
  switch ($op.t) {
    'reg' { Set-RegVal (RegPath $op.hive $op.path) $op.name $op.type $op.value }
    'regEach' { foreach ($e in @(Read-Op $op)) { Set-RegVal ((RegPath $op.hive $op.base) + '\' + $e.key) $op.name $op.type $op.value } }
    'power' { Set-PwrVal $op.sub $op.setting $op.value }
    'svc' { Set-SvcStart $op.name $op.start 0 }
    'ps' { & ([scriptblock]::Create($op.apply)) | Out-Null }
  }
}
function Test-Op($op) {
  switch ($op.t) {
    'reg' { return (Match-Reg (Get-RegVal (RegPath $op.hive $op.path) $op.name) $op.type $op.value) }
    'regEach' {
      $items = @(Read-Op $op)
      if ($items.Count -eq 0) { return $false }
      foreach ($e in $items) { if (-not (Match-Reg $e.state $op.type $op.value)) { return $false } }
      return $true
    }
    'power' { return ((Get-PwrVal $op.sub $op.setting) -eq [int64]$op.value) }
    'svc' { $s = Get-Svc $op.name; if (-not $s.exists) { return $false }; return ($s.start -eq $op.start) }
    'ps' {
      if ($op.check) { return [bool](& ([scriptblock]::Create($op.check))) }
      return (([string](& ([scriptblock]::Create($op.read)))).Trim() -eq $op.expect)
    }
  }
}
function Undo-Op($op, $o) {
  switch ($op.t) {
    'reg' { Restore-RegVal (RegPath $op.hive $op.path) $op.name $o }
    'regEach' { foreach ($e in @($o)) { Restore-RegVal ((RegPath $op.hive $op.base) + '\' + $e.key) $op.name $e.state } }
    'power' { if ($null -eq $o) { throw 'No original power value was recorded.' }; Set-PwrVal $op.sub $op.setting $o }
    'svc' { Restore-Svc $op.name $o }
    'ps' { $orig = [string]$o; & ([scriptblock]::Create($op.restore)) | Out-Null }
  }
}
function Test-Orig($op, $o) {
  switch ($op.t) {
    'reg' { return (Match-Orig (Get-RegVal (RegPath $op.hive $op.path) $op.name) $o) }
    'regEach' {
      foreach ($e in @($o)) { if (-not (Match-Orig (Get-RegVal ((RegPath $op.hive $op.base) + '\' + $e.key) $op.name) $e.state)) { return $false } }
      return $true
    }
    'power' { return ((Get-PwrVal $op.sub $op.setting) -eq [int64]$o) }
    'svc' { $s = Get-Svc $op.name; return ($s.start -eq $o.start) }
    'ps' { return (([string](& ([scriptblock]::Create($op.read)))).Trim() -eq [string]$o) }
  }
}
function Test-Capturable($op, $o) {
  if ($op.t -eq 'reg') { Assert-RestorableKind $o }
  if ($op.t -eq 'regEach') { foreach ($e in @($o)) { Assert-RestorableKind $e.state } }
  if ($op.t -eq 'power' -and $null -eq $o) { throw 'This power setting could not be read on this PC, so it cannot be backed up. Nothing was changed.' }
  if ($op.t -eq 'svc' -and -not $o.exists) { throw 'The service is not installed on this PC (nothing to change).' }
}

$OrigFile = Join-Path $Root 'originals.json'
$Orig = @{}
if (Test-Path $OrigFile) {
  $raw = Get-Content $OrigFile -Raw | ConvertFrom-Json
  foreach ($pr in $raw.PSObject.Properties) { $Orig[$pr.Name] = @($pr.Value) }
}
function Save-Orig { ($Orig | ConvertTo-Json -Depth 12) | Set-Content -Path $OrigFile -Encoding UTF8 }

$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
Write-Host ''
Write-Host ('NEXUS OPTIMIZER - ' + $Action + ' ' + @($Tweaks).Count + ' optimization(s)') -ForegroundColor Cyan
if (-not $Yes) {
  $a = Read-Host 'Continue? (y/N)'
  if ($a -notmatch '^(y|yes)$') { Write-Host 'Cancelled. Nothing was changed.'; return }
}
if ($Action -eq 'Apply' -and $IsAdmin) {
  try { Checkpoint-Computer -Description 'Nexus Optimizer pre-optimization' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop; Write-Host 'System restore point created.' -ForegroundColor DarkGray }
  catch { Write-Host ('Restore point skipped: ' + $_.Exception.Message) -ForegroundColor DarkGray }
}
$results = @(); $i = 0; $backupThisRun = @{}
foreach ($tw in @($Tweaks)) {
  $i++
  Write-Progress -Activity 'Nexus Optimizer' -Status ($tw.name) -PercentComplete ([int](100 * $i / @($Tweaks).Count))
  $r = [ordered]@{ id = $tw.id; action = $Action; ok = $false; verified = $false; error = $null; original = $null }
  $captured = $false
  try {
    if ($tw.admin -and -not $IsAdmin) { throw 'Administrator rights are required for this optimization. Re-run PowerShell as Administrator.' }
    if ($Action -eq 'Apply') {
      if ($Orig.ContainsKey($tw.id)) { $origs = @($Orig[$tw.id]) } else {
        $origs = @()
        foreach ($op in @($tw.ops)) { $o = Read-Op $op; Test-Capturable $op $o; $origs += ,$o }
        $Orig[$tw.id] = $origs; $backupThisRun[$tw.id] = $origs; Save-Orig; $captured = $true
      }
      $r.original = $origs
      foreach ($op in @($tw.ops)) { Apply-Op $op }
      $okAll = $true
      foreach ($op in @($tw.ops)) { if (-not (Test-Op $op)) { $okAll = $false } }
      $r.verified = $okAll; $r.ok = $okAll
      if (-not $okAll) { throw 'The change was written but the verification read-back did not match (Windows may have overridden it).' }
    }
    elseif ($Action -eq 'Undo') {
      if (-not $Orig.ContainsKey($tw.id)) { throw 'No backup of the original value exists on this PC, so nothing was restored.' }
      $origs = @($Orig[$tw.id]); $r.original = $origs
      for ($k = 0; $k -lt @($tw.ops).Count; $k++) { Undo-Op $tw.ops[$k] $origs[$k] }
      $okAll = $true
      for ($k = 0; $k -lt @($tw.ops).Count; $k++) { if (-not (Test-Orig $tw.ops[$k] $origs[$k])) { $okAll = $false } }
      $r.verified = $okAll; $r.ok = $okAll
      if ($okAll) { $Orig.Remove($tw.id); Save-Orig } else { throw 'Restoration ran but the original value could not be verified. Backup was kept.' }
    }
    else {
      $okAll = $true
      foreach ($op in @($tw.ops)) { if (-not (Test-Op $op)) { $okAll = $false } }
      $r.verified = $okAll; $r.ok = $okAll
      if ($Orig.ContainsKey($tw.id)) { $r.original = @($Orig[$tw.id]) }
    }
    Write-Host ('  [OK]   ' + $tw.name) -ForegroundColor Green
  } catch {
    $r.error = $_.Exception.Message
    if ($Action -eq 'Apply' -and $captured) {
      try {
        for ($k = 0; $k -lt @($tw.ops).Count; $k++) { Undo-Op $tw.ops[$k] $backupThisRun[$tw.id][$k] }
        $Orig.Remove($tw.id); Save-Orig; $r.error += ' The original value was restored automatically.'
      } catch { $r.error += ' Automatic rollback also failed: ' + $_.Exception.Message }
    }
    Write-Host ('  [FAIL] ' + $tw.name + ' - ' + $r.error) -ForegroundColor Red
  }
  $results += $r
}
Write-Progress -Activity 'Nexus Optimizer' -Completed
if ($backupThisRun.Count -gt 0) { ($backupThisRun | ConvertTo-Json -Depth 12) | Set-Content -Path (Join-Path $Root ('backups\tweaks-' + $ts + '.json')) -Encoding UTF8 }
$ok = @($results | Where-Object { $_.ok }).Count
Write-Host ('Done: ' + $ok + ' of ' + $results.Count + ' succeeded and were verified.') -ForegroundColor Cyan
Send-Nexus '/api/reports' @{ agent = 'tweaks'; host = $env:COMPUTERNAME; at = (Get-Date).ToString('o'); action = $Action; results = $results }
`;

function jsonHere(name: string, obj: unknown) {
  // single-quoted here-string: JSON is on one line so the closing '@ always starts a line
  return `$${name} = @'\n${JSON.stringify(obj)}\n'@ | ConvertFrom-Json\n`;
}

function header(title: string, server: string, params = "") {
  return `#requires -Version 5.1\n# ${title}\n# Generated by NEXUS OPTIMIZER on ${new Date().toISOString()}\n# Review before running. Every change is backed up, verified and reversible.\n${params ? params + "\n" : ""}$Server = '${server.replace(/'/g, "")}'\n`;
}

export function tweaksScript(ids: string[], action: "Apply" | "Undo" | "Verify", server: string): { text: string; count: number } {
  const tweaks = ids.map((i) => TWEAK_MAP[i]).filter(Boolean) as Tweak[];
  const slim = tweaks.map((t) => ({ id: t.id, name: t.name, admin: t.admin, ops: t.ops }));
  const text =
    header(`Nexus tweaks - ${action}`, server, "param([switch]$Yes)") +
    `$Action = '${action}'\n` +
    COMMON + jsonHere("Tweaks", slim) + TWEAK_RUNTIME;
  return { text, count: tweaks.length };
}

export function inventoryScript(server: string): string {
  const body = String.raw`
function Num($v) { if ($null -eq $v) { return $null } return [math]::Round([double]$v, 1) }
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
  @{ name = $_.Name; driver = $_.DriverVersion; driverDate = ([string]$_.DriverDate); vramMB = [int]([double]$_.AdapterRAM / 1MB); width = $_.CurrentHorizontalResolution; height = $_.CurrentVerticalResolution; refresh = $_.CurrentRefreshRate }
})
$gpuLoad = $null; $gpuTemp = $null; $gpuClock = $null
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($smi) {
  try {
    $q = (& nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,clocks.gr --format=csv,noheader,nounits | Select-Object -First 1) -split ','
    $gpuLoad = [double]$q[0]; $gpuTemp = [double]$q[1]; $gpuClock = [double]$q[2]
  } catch {}
}
$cpuTemp = $null
try { $z = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop | Select-Object -First 1; $cpuTemp = [math]::Round(($z.CurrentTemperature / 10) - 273.15, 1) } catch {}
$disk = $null
try { $disk = (Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'").PercentDiskTime } catch {}
$perf = @{}
try { Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ForEach-Object { $perf[[int]$_.IDProcess] = $_ } } catch {}
$gpuByPid = @{}
try {
  $gs = (Get-Counter '\GPU Engine(*)\Utilization Percentage' -SampleInterval 1 -MaxSamples 2 -ErrorAction Stop)[-1].CounterSamples
  foreach ($g in $gs) {
    if ($g.InstanceName -match 'pid_(\d+)_') { $k = [int]$Matches[1]; if (-not $gpuByPid.ContainsKey($k)) { $gpuByPid[$k] = 0 }; $gpuByPid[$k] += $g.CookedValue }
  }
} catch {}
$procs = @(Get-Process | Where-Object { $_.Id -gt 4 } | ForEach-Object {
  $p = $perf[[int]$_.Id]
  $path = $null; try { $path = $_.Path } catch {}
  @{ pid = $_.Id; name = $_.ProcessName; cpu = $(if ($p) { [double]$p.PercentProcessorTime } else { 0 }); ramMB = [math]::Round($_.WorkingSet64 / 1MB, 1); gpu = $(if ($gpuByPid.ContainsKey([int]$_.Id)) { [math]::Round($gpuByPid[[int]$_.Id], 1) } else { $null }); publisher = $_.Company; path = $path }
} | Sort-Object -Property @{ Expression = { $_.ramMB }; Descending = $true } | Select-Object -First 250)
$uptime = (New-TimeSpan -Start $os.LastBootUpTime -End (Get-Date))
$system = @{
  host = $env:COMPUTERNAME; os = $os.Caption; build = $os.BuildNumber; arch = $os.OSArchitecture
  cpu = @{ name = $cpu.Name.Trim(); cores = $cpu.NumberOfCores; threads = $cpu.NumberOfLogicalProcessors; load = $cpu.LoadPercentage; clockMHz = $cpu.CurrentClockSpeed; maxClockMHz = $cpu.MaxClockSpeed; tempC = $cpuTemp }
  ram = @{ totalMB = [math]::Round($os.TotalVisibleMemorySize / 1024, 0); freeMB = [math]::Round($os.FreePhysicalMemory / 1024, 0) }
  gpus = $gpus; gpuLoad = $gpuLoad; gpuTempC = $gpuTemp; gpuClockMHz = $gpuClock; diskBusy = $disk
  processCount = $procs.Count; uptimeSec = [int]$uptime.TotalSeconds
  bios = (Get-CimInstance Win32_BIOS | Select-Object -First 1).SMBIOSBIOSVersion
  board = ((Get-CimInstance Win32_BaseBoard | Select-Object -First 1).Manufacturer + ' ' + (Get-CimInstance Win32_BaseBoard | Select-Object -First 1).Product)
}

$startup = @()
function Add-Startup($hive, $sub, $approvedKey, $loc) {
  $p = $hive + ':\' + $sub
  if (-not (Test-Path $p)) { return }
  $props = Get-ItemProperty $p
  foreach ($pr in $props.PSObject.Properties) {
    if ($pr.Name -like 'PS*') { continue }
    $enabled = $true
    try {
      $ap = Get-ItemProperty ($hive + ':\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\' + $approvedKey) -ErrorAction Stop
      $b = $ap.($pr.Name)
      if ($b -and ($b[0] -band 1)) { $enabled = $false }
    } catch {}
    $cmd = [string]$pr.Value
    $exe = $null; if ($cmd -match '^\s*"([^"]+)"') { $exe = $Matches[1] } elseif ($cmd -match '^\s*(\S+\.exe)') { $exe = $Matches[1] }
    $pub = $null; try { if ($exe -and (Test-Path $exe)) { $pub = (Get-Item $exe).VersionInfo.CompanyName } } catch {}
    $script:startup += @{ name = $pr.Name; command = $cmd; location = $loc; hive = $hive; kind = $approvedKey; enabled = $enabled; publisher = $pub; path = $exe }
  }
}
Add-Startup 'HKCU' 'Software\Microsoft\Windows\CurrentVersion\Run' 'Run' 'HKCU\Run'
Add-Startup 'HKLM' 'Software\Microsoft\Windows\CurrentVersion\Run' 'Run' 'HKLM\Run'
Add-Startup 'HKLM' 'Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run' 'Run32' 'HKLM\Run (32-bit)'

$out = @{ agent = 'inventory'; at = (Get-Date).ToString('o'); system = $system; processes = $procs; startup = $startup }
Write-Host ('Collected: ' + $procs.Count + ' processes, ' + $startup.Count + ' startup entries, ' + $gpus.Count + ' GPU(s).') -ForegroundColor Cyan
Send-Nexus '/api/inventory' $out
`;
  return header("Nexus inventory (read-only: nothing on the PC is modified)", server) + COMMON + body;
}

export type AgentConfig = {
  mode: string;
  actions: string[];
  whitelist: string[];
  blacklist: string[];
  games: { exe: string; name: string }[];
};

export function agentScript(cfg: AgentConfig, server: string): string {
  const full = {
    ...cfg,
    critical: CRITICAL_PROCESSES,
    catalog: PAUSE_CATALOG.map((c) => c.name),
    services: ["SysMain", "WSearch", "DiagTrack", "MapsBroker"],
  };
  const body = String.raw`
$State = Join-Path $Root 'gamemode-state.json'
Add-Type -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h); [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr h);' -Name Nt -Namespace Nexus -ErrorAction SilentlyContinue
$HighPerf = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'

function Test-Protected($p) {
  $n = $p.ProcessName.ToLower(); $nx = $n + '.exe'
  if (($cfg.critical -contains $n) -or ($cfg.critical -contains $nx)) { return $true }
  if (($cfg.whitelist -contains $n) -or ($cfg.whitelist -contains $nx)) { return $true }
  if ($p.Id -eq $PID -or $p.Id -le 4 -or $p.SessionId -eq 0) { return $true }
  try { if ($p.Path -and $p.Path.ToLower().StartsWith($env:windir.ToLower())) { return $true } } catch {}
  return $false
}
function Suspend-Names($names, $s) {
  foreach ($nm in $names) {
    $base = $nm -replace '\.exe$', ''
    foreach ($p in @(Get-Process -Name $base -ErrorAction SilentlyContinue)) {
      if (Test-Protected $p) { continue }
      try {
        $r = [Nexus.Nt]::NtSuspendProcess($p.Handle)
        if ($r -eq 0) { $s.suspended += @{ pid = $p.Id; name = $p.ProcessName; start = [string]$p.StartTime.Ticks }; Write-Host ('  paused ' + $p.ProcessName + ' (' + $p.Id + ')') }
      } catch { Write-Host ('  could not pause ' + $p.ProcessName + ': ' + $_.Exception.Message) -ForegroundColor Yellow }
    }
  }
}
function Get-ActivePlan { return ((powercfg /getactivescheme) -replace '.*: ([0-9a-fA-F-]{36}).*', '$1').Trim() }

function Invoke-Activate($gameExe) {
  if (Test-Path $State) { Write-Host 'Gamemode is already active. Run -Mode Restore first.' -ForegroundColor Yellow; return }
  $s = @{ at = (Get-Date).ToString('o'); game = $gameExe; suspended = @(); services = @(); priority = @(); power = $null; toasts = $null; dvr = @() }
  $log = @()
  try {
    if ($cfg.actions -contains 'pause-bloat') { Write-Host 'Pausing optional background apps...'; Suspend-Names $cfg.catalog $s; $log += 'pause-bloat' }
    if ($cfg.actions -contains 'pause-blacklist' -and @($cfg.blacklist).Count -gt 0) { Write-Host 'Pausing blacklisted apps...'; Suspend-Names $cfg.blacklist $s; $log += 'pause-blacklist' }
    if ($cfg.actions -contains 'game-priority') {
      foreach ($g in @($cfg.games)) {
        foreach ($p in @(Get-Process -Name ($g.exe -replace '\.exe$', '') -ErrorAction SilentlyContinue)) {
          try { $s.priority += @{ pid = $p.Id; start = [string]$p.StartTime.Ticks; orig = $p.PriorityClass.ToString() }; $p.PriorityClass = 'High'; Write-Host ('  ' + $p.ProcessName + ' priority -> High') } catch {}
        }
      }
      $log += 'game-priority'
    }
    if ($cfg.actions -contains 'power-plan') {
      $plans = (powercfg /list) -join ' '
      if ($plans -match $HighPerf) { $s.power = Get-ActivePlan; powercfg /setactive $HighPerf | Out-Null; Write-Host '  power plan -> High performance'; $log += 'power-plan' }
      else { Write-Host '  High performance plan not present on this PC - skipped.' -ForegroundColor Yellow }
    }
    if ($cfg.actions -contains 'mute-toasts') {
      $p = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\PushNotifications'
      $s.toasts = @{ path = $p; name = 'ToastEnabled'; state = (Get-RegVal $p 'ToastEnabled') }
      Assert-RestorableKind $s.toasts.state; Set-RegVal $p 'ToastEnabled' 'DWord' 0; Write-Host '  toast notifications muted'; $log += 'mute-toasts'
    }
    if ($cfg.actions -contains 'dvr-off') {
      $p = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\GameDVR'
      foreach ($n in @('HistoricalCaptureEnabled', 'AppCaptureEnabled')) {
        $st = Get-RegVal $p $n; Assert-RestorableKind $st
        $s.dvr += @{ path = $p; name = $n; state = $st }; Set-RegVal $p $n 'DWord' 0
      }
      Write-Host '  background recording paused'; $log += 'dvr-off'
    }
    if ($cfg.actions -contains 'stop-services') {
      if (-not $IsAdmin) { Write-Host '  stop-services needs Administrator - skipped.' -ForegroundColor Yellow }
      else {
        foreach ($n in $cfg.services) {
          $sv = Get-Service -Name $n -ErrorAction SilentlyContinue
          if ($sv -and $sv.Status -eq 'Running') { try { Stop-Service -Name $n -Force -ErrorAction Stop; $s.services += $n; Write-Host ('  stopped service ' + $n) } catch { Write-Host ('  could not stop ' + $n) -ForegroundColor Yellow } }
        }
        $log += 'stop-services'
      }
    }
  } finally {
    ($s | ConvertTo-Json -Depth 8) | Set-Content -Path $State -Encoding UTF8
  }
  Write-Host 'GAMEMODE ACTIVE.' -ForegroundColor Green
  Send-Nexus '/api/reports' @{ agent = 'gamemode'; action = 'activate'; ok = $true; host = $env:COMPUTERNAME; at = (Get-Date).ToString('o'); detail = ($log -join ', '); paused = @($s.suspended).Count }
}

function Invoke-Restore {
  if (-not (Test-Path $State)) { Write-Host 'Nothing to restore: Gamemode is not active.'; Send-Nexus '/api/reports' @{ agent = 'gamemode'; action = 'restore'; ok = $true; verified = $true; host = $env:COMPUTERNAME; at = (Get-Date).ToString('o'); detail = 'nothing to restore'; failed = @() }; return }
  $st = Get-Content $State -Raw | ConvertFrom-Json
  $failed = @(); $restored = 0
  foreach ($x in @($st.suspended)) {
    try {
      $p = Get-Process -Id $x.pid -ErrorAction Stop
      if ([string]$p.StartTime.Ticks -ne [string]$x.start) { continue }
      [Nexus.Nt]::NtResumeProcess($p.Handle) | Out-Null
      Start-Sleep -Milliseconds 150
      $p2 = Get-Process -Id $x.pid -ErrorAction Stop
      $susp = @($p2.Threads | Where-Object { $_.ThreadState -eq 'Wait' -and $_.WaitReason -eq 'Suspended' }).Count
      if ($p2.Threads.Count -gt 0 -and $susp -ge $p2.Threads.Count) { $failed += ('resume ' + $x.name) } else { $restored++ }
    } catch { }   # process exited: nothing to resume
  }
  foreach ($x in @($st.priority)) {
    try { $p = Get-Process -Id $x.pid -ErrorAction Stop; if ([string]$p.StartTime.Ticks -eq [string]$x.start) { $p.PriorityClass = $x.orig; if ($p.PriorityClass.ToString() -ne $x.orig) { $failed += 'priority' } else { $restored++ } } } catch {}
  }
  foreach ($n in @($st.services)) {
    try { Start-Service -Name $n -ErrorAction Stop; if ((Get-Service $n).Status -ne 'Running') { $failed += ('service ' + $n) } else { $restored++ } } catch { $failed += ('service ' + $n) }
  }
  if ($st.power) { powercfg /setactive $st.power | Out-Null; if ((Get-ActivePlan) -ne $st.power) { $failed += 'power plan' } else { $restored++ } }
  $regs = @(); if ($st.toasts) { $regs += $st.toasts }; foreach ($d in @($st.dvr)) { $regs += $d }
  foreach ($r in $regs) {
    try { Restore-RegVal $r.path $r.name $r.state; if (-not (Match-Orig (Get-RegVal $r.path $r.name) $r.state)) { $failed += ('registry ' + $r.name) } else { $restored++ } } catch { $failed += ('registry ' + $r.name) }
  }
  $ok = ($failed.Count -eq 0)
  if ($ok) { Remove-Item $State -Force; Write-Host ('RESTORED and verified (' + $restored + ' item(s)).') -ForegroundColor Green }
  else { Write-Host ('Restore incomplete, state file kept. Failed: ' + ($failed -join ', ')) -ForegroundColor Red }
  Send-Nexus '/api/reports' @{ agent = 'gamemode'; action = 'restore'; ok = $ok; verified = $ok; host = $env:COMPUTERNAME; at = (Get-Date).ToString('o'); detail = ('restored ' + $restored); failed = $failed }
}

function Start-Watch {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $script:active = $false
  $script:manual = $false
  $script:ni = New-Object System.Windows.Forms.NotifyIcon
  $script:ni.Icon = [System.Drawing.SystemIcons]::Shield
  $script:ni.Text = 'Nexus Optimizer'
  $script:ni.Visible = $true
  $menu = New-Object System.Windows.Forms.ContextMenuStrip
  $miOn = $menu.Items.Add('Activate Gamemode now')
  $miOff = $menu.Items.Add('Restore everything')
  $miOpen = $menu.Items.Add('Open Nexus console')
  $menu.Items.Add('-') | Out-Null
  $miExit = $menu.Items.Add('Exit (restores first)')
  $script:ni.ContextMenuStrip = $menu
  $miOn.add_Click({ Invoke-Activate 'manual'; $script:active = $true; $script:manual = $true })
  $miOff.add_Click({ Invoke-Restore; $script:active = $false; $script:manual = $false })
  $miOpen.add_Click({ Start-Process $Server })
  $script:names = @($cfg.games | ForEach-Object { $_.exe -replace '\.exe$', '' })
  $script:timer = New-Object System.Windows.Forms.Timer
  $script:timer.Interval = 5000   # one cheap Get-Process call for the supported game names only
  $script:timer.add_Tick({
    $running = @(Get-Process -Name $script:names -ErrorAction SilentlyContinue)
    if ($running.Count -gt 0 -and -not $script:active) { Start-Sleep -Seconds 3; Invoke-Activate $running[0].ProcessName; $script:active = $true; $script:ni.ShowBalloonTip(3000, 'Nexus Optimizer', 'Gamemode activated', 'Info') }
    elseif ($running.Count -eq 0 -and $script:active -and -not $script:manual) { Invoke-Restore; $script:active = $false; $script:ni.ShowBalloonTip(3000, 'Nexus Optimizer', 'Gamemode restored', 'Info') }
  })
  $script:timer.Start()
  $miExit.add_Click({ $script:timer.Stop(); Invoke-Restore; $script:ni.Visible = $false; [System.Windows.Forms.Application]::Exit() })
  [System.Windows.Forms.Application]::Run()
}

switch ($Mode) {
  'Activate' { Invoke-Activate 'manual' }
  'Restore' { Invoke-Restore }
  'Status' { if (Test-Path $State) { Write-Host 'Gamemode is ACTIVE.'; Get-Content $State -Raw } else { Write-Host 'Gamemode is not active.' } }
  'Watch' { Start-Watch }
  'Install' {
    $dest = Join-Path $Root 'nexus-agent.ps1'
    Copy-Item -LiteralPath $PSCommandPath -Destination $dest -Force
    $arg = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $dest + '" -Mode Watch'
    $act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
    $trg = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $lvl = 'Limited'; if ($Elevated) { $lvl = 'Highest' }
    $pri = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel $lvl
    $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
    Register-ScheduledTask -TaskName 'NexusOptimizerAgent' -Action $act -Trigger $trg -Principal $pri -Settings $set -Force | Out-Null
    Start-ScheduledTask -TaskName 'NexusOptimizerAgent'
    Write-Host 'Installed: the tray agent starts quietly at sign-in and auto-activates Gamemode when a supported game launches.' -ForegroundColor Green
    Send-Nexus '/api/reports' @{ agent = 'gamemode'; action = 'install'; ok = $true; host = $env:COMPUTERNAME; at = (Get-Date).ToString('o'); detail = ('autostart task registered, run level ' + $lvl) }
  }
  'Uninstall' {
    try { Stop-ScheduledTask -TaskName 'NexusOptimizerAgent' -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName 'NexusOptimizerAgent' -Confirm:$false -ErrorAction Stop } catch { Write-Host 'Task was not installed.' }
    Invoke-Restore
    Send-Nexus '/api/reports' @{ agent = 'gamemode'; action = 'uninstall'; ok = $true; host = $env:COMPUTERNAME; at = (Get-Date).ToString('o'); detail = 'autostart task removed' }
  }
}
`;
  return header("Nexus Gamemode agent", server, "param([ValidateSet('Activate','Restore','Status','Watch','Install','Uninstall')][string]$Mode = 'Status', [switch]$Elevated)") + COMMON + jsonHere("cfg", full) + body;
}

export type StartupItem = { name: string; hive: string; kind: string; enable?: boolean };

export function startupScript(items: StartupItem[], action: "Disable" | "Enable" | "Restore", server: string): string {
  const body = String.raw`
$BakFile = Join-Path $Root 'startup-originals.json'
$Bak = @{}
if (Test-Path $BakFile) { foreach ($pr in (Get-Content $BakFile -Raw | ConvertFrom-Json).PSObject.Properties) { $Bak[$pr.Name] = $pr.Value } }
$results = @()
foreach ($it in @($Items)) {
  $key = $it.hive + ':\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\' + $it.kind
  $id = $key + '|' + $it.name
  $r = [ordered]@{ name = $it.name; hive = $it.hive; kind = $it.kind; ok = $false; enabled = $null; error = $null }
  try {
    if ($it.hive -eq 'HKLM' -and -not $IsAdmin) { throw 'Administrator rights are required for machine-wide startup entries.' }
    $cur = Get-RegVal $key $it.name
    if ($Action -ne 'Restore' -and -not $Bak.ContainsKey($id)) { $Bak[$id] = $cur; ($Bak | ConvertTo-Json -Depth 6) | Set-Content $BakFile -Encoding UTF8 }
    if ($Action -eq 'Restore') {
      if (-not $Bak.ContainsKey($id)) { throw 'No backup of the original startup state exists.' }
      Restore-RegVal $key $it.name $Bak[$id]
      if (-not (Match-Orig (Get-RegVal $key $it.name) $Bak[$id])) { throw 'Restore could not be verified.' }
      $Bak.Remove($id); ($Bak | ConvertTo-Json -Depth 6) | Set-Content $BakFile -Encoding UTF8
    } else {
      $hex = '020000000000000000000000'; if ($Action -eq 'Disable') { $hex = '030000000000000000000000' }
      Set-RegVal $key $it.name 'Binary' $hex
      $chk = Get-RegVal $key $it.name
      if (([string]$chk.value).Substring(0, 2) -ne $hex.Substring(0, 2)) { throw 'Verification failed.' }
    }
    $now = Get-RegVal $key $it.name
    $r.enabled = (-not $now.exists) -or (([string]$now.value).Substring(0, 2) -notin @('03', '01', '07'))
    $r.ok = $true
    Write-Host ('  [OK] ' + $it.name + ' -> ' + $(if ($r.enabled) { 'enabled' } else { 'disabled' })) -ForegroundColor Green
  } catch { $r.error = $_.Exception.Message; Write-Host ('  [FAIL] ' + $it.name + ' - ' + $r.error) -ForegroundColor Red }
  $results += $r
}
Send-Nexus '/api/reports' @{ agent = 'startup'; action = $Action; host = $env:COMPUTERNAME; at = (Get-Date).ToString('o'); results = $results }
`;
  return header(`Nexus startup manager - ${action}`, server, "param([switch]$Yes)") + `$Action = '${action}'\n` + COMMON + jsonHere("Items", items) + body;
}

function kelvinToRgb(k: number) {
  const t = k / 100;
  const r = t <= 66 ? 255 : Math.min(255, Math.max(0, 329.698727446 * Math.pow(t - 60, -0.1332047592)));
  const g = t <= 66 ? Math.min(255, Math.max(0, 99.4708025861 * Math.log(t) - 161.1195681661)) : Math.min(255, Math.max(0, 288.1221695283 * Math.pow(t - 60, -0.0755148492)));
  const b = t >= 66 ? 255 : t <= 19 ? 0 : Math.min(255, Math.max(0, 138.5177312231 * Math.log(t - 10) - 305.0447927307));
  return [r / 255, g / 255, b / 255];
}

export function displayScript(values: DisplayVals | null, label: string, server: string): string {
  const ref = kelvinToRgb(6500);
  const k = kelvinToRgb(values?.temp ?? 6500);
  const tempGain = [k[0] / ref[0], k[1] / ref[1], k[2] / ref[2]].map((x) => Math.min(1, x / Math.max(k[0] / ref[0], k[1] / ref[1], k[2] / ref[2])));
  const cfg = values ? { ...values, tempGain } : null;
  const body = String.raw`
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public class NxGamma {
  [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] public static extern bool SetDeviceGammaRamp(IntPtr dc, ushort[] ramp);
  [DllImport("gdi32.dll")] public static extern bool GetDeviceGammaRamp(IntPtr dc, ushort[] ramp);
}
'@
$Prev = Join-Path $Root 'gamma-previous.json'
$dc = [NxGamma]::GetDC([IntPtr]::Zero)
function Read-Ramp { $r = New-Object 'UInt16[]' 768; if (-not [NxGamma]::GetDeviceGammaRamp($dc, $r)) { throw 'The display driver does not expose a readable gamma ramp.' }; return $r }
function Same-Ramp($a, $b) { for ($i = 0; $i -lt 768; $i += 8) { if ([math]::Abs([int]$a[$i] - [int]$b[$i]) -gt 256) { return $false } }; return $true }
$ok = $false; $err = $null
try {
  $cur = Read-Ramp
  if ($Restore) {
    if (-not (Test-Path $Prev)) { throw 'No previous display configuration was saved.' }
    $saved = [UInt16[]](Get-Content $Prev -Raw | ConvertFrom-Json)
    if (-not [NxGamma]::SetDeviceGammaRamp($dc, $saved)) { throw 'The driver rejected the restore.' }
    if (-not (Same-Ramp (Read-Ramp) $saved)) { throw 'Restore could not be verified.' }
    Remove-Item $Prev -Force
  } else {
    if (-not (Test-Path $Prev)) { ($cur | ConvertTo-Json -Compress) | Set-Content $Prev -Encoding UTF8 }
    $ramp = New-Object 'UInt16[]' 768
    for ($i = 0; $i -lt 256; $i++) {
      $x = $i / 255.0
      $x = [math]::Pow($x, 1.0 / $D.gamma)
      $x = ($x - 0.5) * ($D.contrast / 100.0) + 0.5 + ($D.brightness / 100.0)
      $gain = @(($D.r / 100.0) * $D.tempGain[0], ($D.g / 100.0) * $D.tempGain[1], ($D.b / 100.0) * $D.tempGain[2])
      for ($c = 0; $c -lt 3; $c++) {
        $v = [math]::Min(1.0, [math]::Max(0.0, $x * $gain[$c]))
        $ramp[$c * 256 + $i] = [UInt16][math]::Round($v * 65535)
      }
    }
    if (-not [NxGamma]::SetDeviceGammaRamp($dc, $ramp)) { throw 'The display driver rejected this gamma ramp (many drivers refuse extreme values, or HDR is on).' }
    if (-not (Same-Ramp (Read-Ramp) $ramp)) { throw 'The driver accepted the ramp but it did not read back - settings were not applied.' }
  }
  $ok = $true
  Write-Host 'Display settings applied and verified.' -ForegroundColor Green
} catch { $err = $_.Exception.Message; Write-Host ('FAILED: ' + $err) -ForegroundColor Red }
[NxGamma]::ReleaseDC([IntPtr]::Zero, $dc) | Out-Null
Send-Nexus '/api/reports' @{ agent = 'display'; action = $(if ($Restore) { 'restore' } else { 'apply' }); ok = $ok; error = $err; label = $Label; host = $env:COMPUTERNAME; at = (Get-Date).ToString('o') }
`;
  return header(`Nexus display tuner - ${label}`, server, "param([switch]$Restore)") + `$Label = '${label.replace(/'/g, "")}'\n` + COMMON + (cfg ? jsonHere("D", cfg) : "$D = $null\n") + body;
}
