param([string]$Root = (Split-Path -Parent $PSScriptRoot))
Add-Type -AssemblyName System.Drawing
$build = Join-Path $Root 'build'; $png = Join-Path $build 'icon.png'; $ico = Join-Path $build 'icon.ico'; $icns = Join-Path $build 'icon.icns'

function RoundedRect([float]$x,[float]$y,[float]$w,[float]$h,[float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath; $d = $r * 2
  $p.AddArc($x,$y,$d,$d,180,90); $p.AddArc($x+$w-$d,$y,$d,$d,270,90); $p.AddArc($x+$w-$d,$y+$h-$d,$d,$d,0,90); $p.AddArc($x,$y+$h-$d,$d,$d,90,90); $p.CloseFigure(); $p
}
function BigEndian32([System.IO.BinaryWriter]$w,[UInt32]$value) { $b=[BitConverter]::GetBytes($value); [Array]::Reverse($b); $w.Write($b) }

$bmp = New-Object System.Drawing.Bitmap(1024,1024,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode='AntiAlias'; $g.Clear([System.Drawing.Color]::Transparent)
$blue=[System.Drawing.Color]::FromArgb(8,107,204); $white=[System.Drawing.Color]::White
$tile=RoundedRect 72 72 880 880 224; $g.FillPath((New-Object System.Drawing.SolidBrush($blue)),$tile)
$pen=New-Object System.Drawing.Pen($white,64); $pen.StartCap='Round'; $pen.EndCap='Round'; $pen.LineJoin='Round'
$top=New-Object System.Drawing.Drawing2D.GraphicsPath; $top.AddLine(258,326,350,326); $top.AddBezier(350,326,438,326,468,382,512,462); $top.AddBezier(512,462,556,382,586,326,674,326); $top.AddLine(674,326,766,326); $g.DrawPath($pen,$top)
$g.DrawLine($pen,258,512,766,512)
$bottom=New-Object System.Drawing.Drawing2D.GraphicsPath; $bottom.AddLine(258,698,350,698); $bottom.AddBezier(350,698,438,698,468,642,512,562); $bottom.AddBezier(512,562,556,642,586,698,674,698); $bottom.AddLine(674,698,766,698); $g.DrawPath($pen,$bottom)
$hub=RoundedRect 480 480 64 64 20; $g.FillPath((New-Object System.Drawing.SolidBrush($blue)),$hub); $hubPen=New-Object System.Drawing.Pen($white,24); $g.DrawPath($hubPen,$hub)
$bmp.Save($png,[System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()

$data=[IO.File]::ReadAllBytes($png); $s=[IO.File]::Create($ico); $w=New-Object IO.BinaryWriter($s)
$w.Write([UInt16]0);$w.Write([UInt16]1);$w.Write([UInt16]1);$w.Write([Byte]0);$w.Write([Byte]0);$w.Write([Byte]0);$w.Write([Byte]0);$w.Write([UInt16]1);$w.Write([UInt16]32);$w.Write([UInt32]$data.Length);$w.Write([UInt32]22);$w.Write($data);$w.Dispose();$s.Dispose()

$source=[Drawing.Image]::FromFile($png); $entries=@()
foreach($spec in @(@('ic07',128),@('ic08',256),@('ic09',512),@('ic10',1024))) { $c=New-Object Drawing.Bitmap($spec[1],$spec[1],[Drawing.Imaging.PixelFormat]::Format32bppArgb); $cg=[Drawing.Graphics]::FromImage($c); $cg.InterpolationMode='HighQualityBicubic'; $cg.DrawImage($source,0,0,$spec[1],$spec[1]);$cg.Dispose();$ms=New-Object IO.MemoryStream;$c.Save($ms,[Drawing.Imaging.ImageFormat]::Png);$c.Dispose();$entries+=,@($spec[0],$ms.ToArray());$ms.Dispose() }
$source.Dispose();$total=8;foreach($e in $entries){$total+=8+$e[1].Length};$s=[IO.File]::Create($icns);$w=New-Object IO.BinaryWriter($s);$w.Write([Text.Encoding]::ASCII.GetBytes('icns'));BigEndian32 $w $total;foreach($e in $entries){$w.Write([Text.Encoding]::ASCII.GetBytes($e[0]));BigEndian32 $w (8+$e[1].Length);$w.Write($e[1])};$w.Dispose();$s.Dispose()
Write-Output "Generated $png, $ico and $icns"
