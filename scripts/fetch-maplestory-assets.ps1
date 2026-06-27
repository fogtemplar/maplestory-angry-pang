$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$base = "https://maplestory.io/api/GMS/83"

$monsters = @(
  @{ Key = "slime"; Id = 210100 },
  @{ Key = "orange-mushroom"; Id = 1210102 },
  @{ Key = "pig"; Id = 1210100 },
  @{ Key = "octopus"; Id = 1120100 },
  @{ Key = "stone-golem"; Id = 5130101 },
  @{ Key = "mano"; Id = 2220000 },
  @{ Key = "stumpy"; Id = 3220000 },
  @{ Key = "mushmom"; Id = 6130101 },
  @{ Key = "dyle"; Id = 6220000 },
  @{ Key = "faust"; Id = 5220002 }
)

$animations = @(
  @{ Name = "stand"; Api = "stand" },
  @{ Name = "move"; Api = "move" },
  @{ Name = "hit"; Api = "hit1" },
  @{ Name = "die"; Api = "die1" }
)

$maps = @(
  @{ Key = "lith-harbor"; Id = 104000000 },
  @{ Key = "henesys"; Id = 100000000 },
  @{ Key = "kerning-city"; Id = 103000000 },
  @{ Key = "perion"; Id = 102000000 },
  @{ Key = "ellinia"; Id = 101000000 },
  @{ Key = "sleepywood"; Id = 105040300 }
)

foreach ($monster in $monsters) {
  $dir = Join-Path $root "assets\monsters\$($monster.Key)"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null

  foreach ($animation in $animations) {
    $uri = "$base/mob/$($monster.Id)/render/$($animation.Api)/0"
    $out = Join-Path $dir "$($animation.Name)-0.png"
    Invoke-WebRequest -Uri $uri -OutFile $out
    Write-Host "monster $($monster.Key) $($animation.Name)"
  }
}

$mapDir = Join-Path $root "assets\maps"
New-Item -ItemType Directory -Force -Path $mapDir | Out-Null

foreach ($map in $maps) {
  $uri = "$base/map/$($map.Id)/render/0"
  $out = Join-Path $mapDir "$($map.Key).png"
  Invoke-WebRequest -Uri $uri -OutFile $out
  Write-Host "map $($map.Key)"
}
