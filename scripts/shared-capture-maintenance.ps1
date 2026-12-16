param(
 [ValidateSet('Status','Backfill','Clear','Restore','Cutover','Rollback')][string]$Mode='Status',
 [string]$ReleaseManifest,
 [ValidatePattern('^[a-zA-Z0-9-]{8,80}$')][string]$OperationId,
 [ValidateRange(1,25)][int]$MaxBatches=1
)
# Explicit operator tool. Status is SELECT-only. Mutations are bounded, receipt-bound,
# and never retried automatically after a transport error or unknown commit.
$ErrorActionPreference='Stop'
try {
 $workspace=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
 $bootstrap=([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'export-scheduling-management-backup.ps1'))).Split('$backupRoot =')[0]
 Invoke-Expression $bootstrap
 function Invoke-CaptureSql($Sql,[bool]$ReadOnly){
  $transaction=if($ReadOnly){'begin read only;'}else{'begin;'}
  Invoke-RestMethod -Method Post -Uri ($base+'/database/query') -Headers $headers -ContentType 'application/json' -Body (@{query=$transaction+"set local statement_timeout='30s';"+$Sql+';commit;';read_only=$ReadOnly}|ConvertTo-Json -Depth 8) -TimeoutSec 40
 }
 if($Mode -eq 'Status'){
  Invoke-CaptureSql "select count(*) as captures,count(body_key) as shared_captures,count(content_base64) as inline_captures,(select count(*) from public.procurement_capture_bodies) as shared_bodies,public.procurement_capture_inline_writes() as inline_writes from public.procurement_public_captures" $true | ConvertTo-Json
  exit
 }
 if(!$ReleaseManifest -or !$OperationId){throw 'Reviewed release manifest and unique operation ID required'}
 $release=Get-Content -LiteralPath $ReleaseManifest -Raw | ConvertFrom-Json
 if($release.project_ref -ne 'zreplhkoxswtzxlchtjf' -or !$release.local_qualification_complete -or !$release.production_readiness_verified){throw 'Qualified local package and separately verified production readiness required'}
 foreach($asset in $release.assets){
  $path=[IO.Path]::GetFullPath((Join-Path $workspace $asset.path))
  if(!$path.StartsWith($workspace+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $asset.sha256){throw 'Reviewed runtime or operator asset changed'}
 }
 $backupPath=[IO.Path]::GetFullPath($release.backup_manifest_path)
 $expectedBackupRoot=[IO.Path]::GetFullPath((Join-Path $workspace 'outputs/deployment/scheduling-backup-readiness'))+[IO.Path]::DirectorySeparatorChar
 if(!$backupPath.StartsWith($expectedBackupRoot,[StringComparison]::OrdinalIgnoreCase) -or (Get-FileHash -LiteralPath $backupPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $release.backup_manifest_sha256){throw 'Exact recoverable capture archive required'}
 $releaseHash=(Get-FileHash -LiteralPath $ReleaseManifest -Algorithm SHA256).Hash.ToLowerInvariant()
 $root=Join-Path $workspace ('outputs/deployment/shared-capture-build/operations/'+$OperationId)
 New-Item -ItemType Directory -Force -Path $root | Out-Null
 $statePath=Join-Path $root 'state.json'
 $cursor=$null;$sequence=0
 if(Test-Path -LiteralPath $statePath){
  $state=Get-Content -LiteralPath $statePath -Raw|ConvertFrom-Json
  if($state.mode -ne $Mode -or $state.release_sha256 -cne $releaseHash -or $state.state -ne 'committed'){throw 'Operation differs or prior commit is unknown; reconcile saved intent before retry'}
  if($state.complete){Write-Output 'Operation already completed; inspect its receipts';exit}
  $cursor=$state.last_run_id;$sequence=$state.sequence
 }
 for($batch=0;$batch -lt $MaxBatches;$batch++){
  if($cursor -and $cursor -notmatch '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'){throw 'Invalid saved cursor'}
  $cursorSql=if($cursor){"'$cursor'::uuid"}else{'null::uuid'}
  $sql=switch($Mode){
   'Backfill'{"select public.backfill_procurement_capture_bodies($cursorSql,50,16000000) as result"}
   'Clear'{"select public.rewrite_procurement_capture_inline(false,$cursorSql,50,16000000) as result"}
   'Restore'{"select public.rewrite_procurement_capture_inline(true,$cursorSql,50,16000000) as result"}
   default {
    $name=if($Mode -eq 'Cutover'){'cutover-shared-capture-bodies.sql'}else{'rollback-shared-capture-bodies.sql'}
    $body=[IO.File]::ReadAllText((Join-Path $PSScriptRoot ('sql/'+$name)))
    # The outer transport owns the single transaction; retain all guards and DDL.
    $body=[regex]::Replace($body,'(?im)^begin;\s*$|^commit;\s*$','')
    "select set_config('procurement.capture_release_sha256','$releaseHash',true),set_config('procurement.capture_backup_sha256','$($release.backup_manifest_sha256)',true);"+$body+";select jsonb_build_object('scanned',0,'changed',0,'last_run_id',null) as result"
   }
  }
  $sequence++
  $intent=@{mode=$Mode;sequence=$sequence;release_sha256=$releaseHash;state='attempted';last_run_id=$cursor;at=[DateTime]::UtcNow.ToString('o')}
  $intent|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $root ('intent-'+$sequence+'.json'))
  $intent|ConvertTo-Json|Set-Content -LiteralPath $statePath
  $rows=Invoke-CaptureSql $sql $false
  $result=@($rows)[-1].result
  if(!$result -or $result.scanned -lt 0 -or $result.scanned -gt 50){throw 'Unexpected receipt; inspect outcome before retry'}
  $cursor=$result.last_run_id
  $state=@{mode=$Mode;sequence=$sequence;release_sha256=$releaseHash;state='committed';last_run_id=$cursor;complete=($result.scanned -eq 0);result=$result;at=[DateTime]::UtcNow.ToString('o')}
  $state|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $root ('receipt-'+$sequence+'.json'))
  $state|ConvertTo-Json -Depth 8|Set-Content -LiteralPath $statePath
  Write-Output ('Committed bounded '+$Mode+' batch '+$sequence+': '+$result.scanned+' scanned, '+$result.changed+' changed')
  if($state.complete){break}
 }
} catch {Write-Output ('Capture maintenance stopped: '+$_.Exception.GetType().Name+'; preserve operation receipts and reconcile before retry.');exit 1}
