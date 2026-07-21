$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$assets = Join-Path $root 'assets'
$work = Join-Path $root 'work'
$ffmpeg = (Get-Command ffmpeg -ErrorAction Stop).Source
$ffprobe = (Get-Command ffprobe -ErrorAction Stop).Source
$techGarden = Join-Path $assets 'tech-to-garden.png'
$garden = Join-Path (Split-Path -Parent $root) 'runtime\codex-dream-skin\assets\default-garden-cat.png'
$subtitles = Join-Path $root 'subtitles.ass'
$coverSubtitles = Join-Path $root 'cover.ass'
$final = Join-Path $root 'codex-skin-manager-promo-60s.mp4'
$cover = Join-Path $root 'codex-skin-manager-cover.png'

function Invoke-Ffmpeg {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)
  & $ffmpeg @Arguments
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed with exit code $LASTEXITCODE" }
}

function Escape-FilterPath {
  param([Parameter(Mandatory = $true)][string]$Path)
  return $Path.Replace('\', '/').Replace(':', '\:')
}

if (-not (Test-Path -LiteralPath $techGarden -PathType Leaf)) { throw "Missing generated transition art: $techGarden" }
if (-not (Test-Path -LiteralPath $garden -PathType Leaf)) { throw "Missing garden asset: $garden" }
$rootFull = [System.IO.Path]::GetFullPath($root).TrimEnd('\')
$workFull = [System.IO.Path]::GetFullPath($work)
if (-not $workFull.StartsWith($rootFull + '\work', [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Refusing to recreate an unexpected work directory: $workFull"
}
if (Test-Path -LiteralPath $workFull) { [System.IO.Directory]::Delete($workFull, $true) }
New-Item -ItemType Directory -Path $work | Out-Null

$defaultUi = Join-Path $work 'default-ui.png'
$afterUi = Join-Path $work 'after-ui.png'
$managerCard = Join-Path $work 'manager-card.png'
$scene1 = Join-Path $work 'scene-01.mp4'
$scene2 = Join-Path $work 'scene-02.mp4'
$scene3 = Join-Path $work 'scene-03.mp4'
$scene4 = Join-Path $work 'scene-04.mp4'
$scene5 = Join-Path $work 'scene-05.mp4'
$scene6 = Join-Path $work 'scene-06.mp4'
$concat = Join-Path $work 'concat.txt'
$base = Join-Path $work 'base.mp4'

# A neutral stand-in for Codex's unskinned appearance; no private chat data is used.
$defaultFilter = 'drawbox=x=52:y=210:w=976:h=1420:color=0x20282E:t=fill,drawbox=x=52:y=210:w=976:h=90:color=0x11171B:t=fill,drawbox=x=52:y=300:w=260:h=1330:color=0x161C21:t=fill,drawbox=x=340:y=365:w=610:h=190:color=0x29343C:t=fill,drawbox=x=340:y=600:w=570:h=24:color=0x5B6872:t=fill,drawbox=x=340:y=655:w=460:h=24:color=0x46525C:t=fill,drawbox=x=340:y=710:w=520:h=24:color=0x46525C:t=fill,drawbox=x=340:y=765:w=390:h=24:color=0x46525C:t=fill,drawbox=x=340:y=1020:w=590:h=260:color=0x242E35:t=fill,drawbox=x=90:y=390:w=150:h=26:color=0x43505A:t=fill,drawbox=x=90:y=460:w=120:h=22:color=0x36414A:t=fill,drawbox=x=90:y=525:w=140:h=22:color=0x36414A:t=fill'
Invoke-Ffmpeg @('-y','-f','lavfi','-i','color=c=0x0E1215:s=1080x1920','-vf',$defaultFilter,'-frames:v','1',$defaultUi)

$afterFilter = 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,drawbox=x=52:y=210:w=976:h=1420:color=white@0.68:t=fill,drawbox=x=52:y=210:w=976:h=90:color=0xF6F1DE@0.80:t=fill,drawbox=x=52:y=300:w=260:h=1330:color=0xF1EDD9@0.78:t=fill,drawbox=x=340:y=365:w=610:h=190:color=white@0.62:t=fill,drawbox=x=340:y=600:w=570:h=20:color=0x89946F@0.70:t=fill,drawbox=x=340:y=650:w=460:h=20:color=0xA9A58B@0.70:t=fill,drawbox=x=340:y=700:w=520:h=20:color=0xA9A58B@0.70:t=fill,drawbox=x=340:y=1020:w=590:h=260:color=white@0.54:t=fill'
Invoke-Ffmpeg @('-y','-loop','1','-i',$techGarden,'-vf',$afterFilter,'-frames:v','1',$afterUi)

# Use only the bundled, publishable cat artwork for the manager-card montage.
Invoke-Ffmpeg @('-y','-i',$garden,'-vf','scale=900:900:force_original_aspect_ratio=decrease,pad=900:900:(ow-iw)/2:(oh-ih)/2:color=0xF7F3E7','-frames:v','1',$managerCard)

Invoke-Ffmpeg @('-y','-loop','1','-i',$defaultUi,'-t','3','-vf','zoompan=z=min(zoom+0.0007\,1.06):d=90:s=1080x1920:fps=30','-r','30','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','19','-an',$scene1)
Invoke-Ffmpeg @('-y','-loop','1','-i',$techGarden,'-t','5','-vf','scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,zoompan=z=min(zoom+0.0005\,1.05):d=150:s=1080x1920:fps=30','-r','30','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','19','-an',$scene2)

$splitGraph = '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920[bg];[1:v]scale=465:827[before];[2:v]scale=465:827[after];[bg][before]overlay=60:520[layer1];[layer1][after]overlay=555:520'
Invoke-Ffmpeg @('-y','-loop','1','-i',$techGarden,'-loop','1','-i',$defaultUi,'-loop','1','-i',$afterUi,'-filter_complex',$splitGraph,'-t','12','-r','30','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','19','-an',$scene3)

$managerGraph = '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920[bg];[1:v]scale=860:860[card];[bg][card]overlay=110:510'
Invoke-Ffmpeg @('-y','-loop','1','-i',$techGarden,'-loop','1','-i',$managerCard,'-filter_complex',$managerGraph,'-t','15','-r','30','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','19','-an',$scene4)

$montageGraph = '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920[bg];[1:v]scale=360:640[d];[2:v]scale=360:360[m];[3:v]scale=360:640[a];[bg][d]overlay=90:500[l1];[l1][m]overlay=360:770[l2];[l2][a]overlay=630:500'
Invoke-Ffmpeg @('-y','-loop','1','-i',$techGarden,'-loop','1','-i',$defaultUi,'-loop','1','-i',$managerCard,'-loop','1','-i',$afterUi,'-filter_complex',$montageGraph,'-t','13','-r','30','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','19','-an',$scene5)

$finalGraph = '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920[bg];[1:v]scale=820:820[cat];[bg][cat]overlay=130:780'
Invoke-Ffmpeg @('-y','-loop','1','-i',$techGarden,'-loop','1','-i',$managerCard,'-filter_complex',$finalGraph,'-t','12','-r','30','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','19','-an',$scene6)

@("file 'scene-01.mp4'","file 'scene-02.mp4'","file 'scene-03.mp4'","file 'scene-04.mp4'","file 'scene-05.mp4'","file 'scene-06.mp4'") | Set-Content -LiteralPath $concat -Encoding ascii
Invoke-Ffmpeg @('-y','-f','concat','-safe','0','-i',$concat,'-c','copy',$base)

$subtitleFilter = "subtitles='$(Escape-FilterPath -Path $subtitles)'"
Invoke-Ffmpeg @('-y','-i',$base,'-vf',$subtitleFilter,'-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart','-an',$final)

$coverFilter = "subtitles='$(Escape-FilterPath -Path $coverSubtitles)'"
Invoke-Ffmpeg @('-y','-loop','1','-i',$techGarden,'-vf',$coverFilter,'-frames:v','1',$cover)

& $ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate -of default=noprint_wrappers=1 $final
if ($LASTEXITCODE -ne 0) { throw 'ffprobe verification failed.' }
