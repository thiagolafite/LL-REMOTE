const { spawn } = require('child_process');

const PS_SCRIPT = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public class WinInput {
    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int X, int Y);

    [DllImport("user32.dll")]
    public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern int GetSystemMetrics(int nIndex);

    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    public const uint MOUSEEVENTF_WHEEL = 0x0800;
    public const uint KEYEVENTF_KEYUP = 0x0002;
}
"@

$screenW = [WinInput]::GetSystemMetrics(0)
$screenH = [WinInput]::GetSystemMetrics(1)

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    try {
        $cmd = $line | ConvertFrom-Json
        switch ($cmd.type) {
            "mousemove" {
                $x = [int]([double]$cmd.x * $screenW)
                $y = [int]([double]$cmd.y * $screenH)
                [WinInput]::SetCursorPos($x, $y) | Out-Null
            }
            "mousedown" {
                $x = [int]([double]$cmd.x * $screenW)
                $y = [int]([double]$cmd.y * $screenH)
                [WinInput]::SetCursorPos($x, $y) | Out-Null
                if ($cmd.button -eq 2) {
                    [WinInput]::mouse_event([WinInput]::MOUSEEVENTF_RIGHTDOWN, 0, 0, 0, [UIntPtr]::Zero)
                } elseif ($cmd.button -eq 1) {
                    [WinInput]::mouse_event([WinInput]::MOUSEEVENTF_MIDDLEDOWN, 0, 0, 0, [UIntPtr]::Zero)
                } else {
                    [WinInput]::mouse_event([WinInput]::MOUSEEVENTF_LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
                }
            }
            "mouseup" {
                if ($cmd.button -eq 2) {
                    [WinInput]::mouse_event([WinInput]::MOUSEEVENTF_RIGHTUP, 0, 0, 0, [UIntPtr]::Zero)
                } elseif ($cmd.button -eq 1) {
                    [WinInput]::mouse_event([WinInput]::MOUSEEVENTF_MIDDLEUP, 0, 0, 0, [UIntPtr]::Zero)
                } else {
                    [WinInput]::mouse_event([WinInput]::MOUSEEVENTF_LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
                }
            }
            "wheel" {
                $delta = [int]$cmd.deltaY
                [WinInput]::mouse_event([WinInput]::MOUSEEVENTF_WHEEL, 0, 0, -$delta, [UIntPtr]::Zero)
            }
            "keydown" {
                $vk = [byte]$cmd.vk
                if ($vk -gt 0) {
                    [WinInput]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
                }
            }
            "keyup" {
                $vk = [byte]$cmd.vk
                if ($vk -gt 0) {
                    [WinInput]::keybd_event($vk, 0, [WinInput]::KEYEVENTF_KEYUP, [UIntPtr]::Zero)
                }
            }
        }
    } catch {}
}
`;

class InputInjector {
  constructor() {
    this.proc = null;
  }

  start() {
    if (this.proc) return;
    this.proc = spawn('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-Command', PS_SCRIPT
    ], {
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true
    });

    this.proc.on('exit', () => {
      this.proc = null;
    });
  }

  send(event) {
    if (!this.proc) this.start();
    if (this.proc && this.proc.stdin.writable) {
      this.proc.stdin.write(JSON.stringify(event) + '\n');
    }
  }

  stop() {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
  }
}

module.exports = new InputInjector();
