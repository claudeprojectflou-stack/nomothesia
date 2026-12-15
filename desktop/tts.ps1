# Νομοθεσία: ανάγνωση με τις φωνές των Windows.
# Το Electron βλέπει μόνο τις παλιές φωνές SAPI, όπου δεν υπάρχει ελληνική. Οι φωνές «OneCore» των Windows 10/11
# (π.χ. Microsoft Stefanos, Ελληνικά) φτάνουν μέσω του Windows.Media.SpeechSynthesis, που το καλούμε από εδώ.
# Διαβάζει αιτήματα JSON από το stdin, ένα ανά γραμμή, και γράφει απαντήσεις JSON στο stdout:
#   {"id":1,"op":"voices"}                         -> {"id":1,"ok":true,"voices":[{"name":…,"lang":"el-GR"}]}
#   {"id":2,"op":"speak","lang":"el","text":"<base64 UTF-8>"} -> {"id":2,"ok":true,"wav":"<base64 WAV>"}
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Wait-Op($op, [Type]$type) {
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $null = $t.Wait(-1)
  $t.Result
}
function Send($o) {
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
}
$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if (-not $line.Trim()) { continue }
  $id = 0
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $all = @([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices)
    if ($req.op -eq 'voices') {
      Send @{ id = $id; ok = $true; voices = @($all | ForEach-Object { @{ name = $_.DisplayName; lang = $_.Language } }) }
      continue
    }
    $voice = $all | Where-Object { $_.Language -like "$($req.lang)*" } | Select-Object -First 1
    if (-not $voice) { Send @{ id = $id; ok = $false; error = 'novoice' }; continue }
    $synth.Voice = $voice
    $text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($req.text))
    $stream = Wait-Op ($synth.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
    $size = [uint32]$stream.Size
    $reader = New-Object Windows.Storage.Streams.DataReader ($stream.GetInputStreamAt(0))
    $null = Wait-Op ($reader.LoadAsync($size)) ([uint32])
    $bytes = New-Object byte[] $size
    $reader.ReadBytes($bytes)
    $reader.Dispose()
    $stream.Dispose()
    Send @{ id = $id; ok = $true; wav = [Convert]::ToBase64String($bytes) }
  } catch {
    Send @{ id = $id; ok = $false; error = "$($_.Exception.Message)" }
  }
}
