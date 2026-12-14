import JSZip from 'jszip';
import type { Branch } from '../src/shared/types.ts';

function sanitizeLabel(value: string, fallback: string): string {
  const cleaned = String(value || '')
    .replace(/[^a-zA-Z0-9 ._-]/g, '')
    .trim();
  return cleaned || fallback;
}

function sanitizeCode(value: string): string {
  const cleaned = String(value || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .toUpperCase();
  return cleaned || 'KB-BRANCH';
}

function addBranchFilesToFolder(
  folder: JSZip,
  branch: Branch,
  serverBaseUrl: string
): void {
  const safeCode = sanitizeCode(branch.code);
  const safeName = sanitizeLabel(branch.name, `KB Smart Print ${safeCode}`);
  const safeBaseUrl = String(serverBaseUrl || 'https://print.kbenterprisess.co.in').replace(/\/$/, '');

  const canonQueue =
    branch.printers.find((p) => p.modelId === 'canon-ir-6575')?.windowsQueueName ||
    'Canon imageRUNNER ADVANCE 6575 III';
  const epsonQueue =
    branch.printers.find((p) => p.modelId === 'epson-l3110')?.windowsQueueName ||
    'EPSON L3110 Series';

  const packageJson = {
    name: `kb-smart-print-windows-agent-${safeCode.toLowerCase()}`,
    version: '1.1.0',
    private: true,
    type: 'module',
    description: `Windows Print Agent & Desktop Setup for ${safeName} (Canon 6575 III & Epson L3110)`,
    scripts: {
      start: 'node agent.mjs',
      'list-printers': 'node agent.mjs --list-printers',
    },
  };

  const envContent = `# KB Smart Print - Windows Print Agent Configuration (${safeCode})
# Pre-configured for: ${safeName}

KB_SERVER_URL=${safeBaseUrl}
KB_BRANCH_ID=${branch.id}
KB_BRANCH_CODE=${safeCode}
KB_AGENT_KEY=${branch.agentKey}
POLL_INTERVAL_MS=5000

# Exact Windows Printer Spooler Names (verified by KB-Smart-Print-Setup.bat)
CANON_PRINTER_NAME=${canonQueue}
EPSON_PRINTER_NAME=${epsonQueue}

# Optional: Path to SumatraPDF.exe for silent high-accuracy PDF duplex & paper tray printing
# Download free 64-bit portable SumatraPDF from https://www.sumatrapdfreader.org/
SUMATRA_PDF_PATH=C:\\KBPrintAgent\\SumatraPDF.exe
`;

  const agentCode = `/**
 * KB Smart Print - Official Windows Print Agent v1.1.0
 * Branch: ${safeName} (${safeCode})
 *
 * Connects your shop Windows PC securely to KB Smart Print Cloud Backend:
 *  - Routes B&W (A4/A3) jobs to Canon imageRUNNER ADVANCE 6575 III
 *  - Routes Colour (A4) jobs to Epson L3110
 *  - Enforces server-verified payment before releasing any job
 *  - Duplicate-print protection via atomic claim tokens
 *  - Printer spooler status monitoring & automatic queue recovery on reconnect
 *  - Run "node agent.mjs --list-printers" to inspect installed Windows printers
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function loadEnvFile() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf-8').split(/\\r?\\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile();

const SERVER_URL = (process.env.KB_SERVER_URL || '${safeBaseUrl}').replace(/\\/$/, '');
const BRANCH_ID = process.env.KB_BRANCH_ID || '${branch.id}';
const AGENT_KEY = process.env.KB_AGENT_KEY || '';
const POLL_MS = Number(process.env.POLL_INTERVAL_MS || 5000);
const CANON_PRINTER = process.env.CANON_PRINTER_NAME || '${canonQueue.replace(/'/g, "\\'")}';
const EPSON_PRINTER = process.env.EPSON_PRINTER_NAME || '${epsonQueue.replace(/'/g, "\\'")}';
const SUMATRA_PDF_PATH = process.env.SUMATRA_PDF_PATH || 'C:\\\\KBPrintAgent\\\\SumatraPDF.exe';

const TEMP_DIR = path.join(os.tmpdir(), 'kb-smart-print-agent');
fs.mkdirSync(TEMP_DIR, { recursive: true });

async function listInstalledWindowsPrinters() {
  if (process.platform !== 'win32') {
    console.log('Windows printer detection is only available on Windows PCs.');
    return [];
  }
  const psScript = 'Get-Printer | Select-Object Name, PortName, DriverName, PrinterStatus | ConvertTo-Json -Compress';
  const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psScript], {
    timeout: 8000,
  });
  const trimmed = String(stdout || '').trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

async function queryWindowsPrinters() {
  if (process.platform !== 'win32') {
    return [
      { modelId: 'canon-ir-6575', status: 'offline', portName: null, driverName: null, lastError: 'Agent must run on Windows to access Print Spooler' },
      { modelId: 'epson-l3110', status: 'offline', portName: null, driverName: null, lastError: 'Agent must run on Windows to access Print Spooler' },
    ];
  }

  try {
    const printers = await listInstalledWindowsPrinters();
    const mapStatus = (name) => {
      const found = printers.find((p) => p && String(p.Name).toLowerCase() === name.toLowerCase());
      if (!found) {
        return {
          status: 'offline',
          portName: null,
          driverName: null,
          lastError: \`Printer "\${name}" not found in Windows Printers\`,
        };
      }
      const portName = found.PortName ? String(found.PortName) : null;
      const driverName = found.DriverName ? String(found.DriverName) : null;
      const code = String(found.PrinterStatus || '').toLowerCase();
      if (code.includes('jam')) return { status: 'paper_jam', portName, driverName, lastError: 'Paper jam detected' };
      if (code.includes('toner') || code.includes('ink')) return { status: 'low_ink', portName, driverName, lastError: 'Low toner/ink warning' };
      if (code.includes('error') || code.includes('offline')) {
        return { status: 'error', portName, driverName, lastError: \`Windows spooler status: \${found.PrinterStatus}\` };
      }
      return { status: 'online', portName, driverName, lastError: null };
    };

    return [
      { modelId: 'canon-ir-6575', ...mapStatus(CANON_PRINTER) },
      { modelId: 'epson-l3110', ...mapStatus(EPSON_PRINTER) },
    ];
  } catch (err) {
    return [
      { modelId: 'canon-ir-6575', status: 'error', portName: null, driverName: null, lastError: String(err.message || err) },
      { modelId: 'epson-l3110', status: 'error', portName: null, driverName: null, lastError: String(err.message || err) },
    ];
  }
}

async function apiFetch(route, options = {}) {
  return fetch(\`\${SERVER_URL}\${route}\`, {
    ...options,
    headers: {
      'X-Agent-Key': AGENT_KEY,
      'X-Branch-Id': BRANCH_ID,
      ...(options.headers || {}),
    },
  });
}

async function sendHeartbeat() {
  const printerStatuses = await queryWindowsPrinters();
  const res = await apiFetch('/api/agent/heartbeat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agentVersion: '1.1.0',
      hostname: os.hostname(),
      platform: process.platform,
      printers: printerStatuses,
    }),
  });
  return { ok: res.ok, status: res.status, text: res.ok ? 'OK' : await res.text(), printerStatuses };
}

if (process.argv.includes('--list-printers')) {
  listInstalledWindowsPrinters()
    .then((printers) => {
      console.log('=== Installed Windows Printers ===');
      printers.forEach((p, idx) => {
        console.log(\`\${idx + 1}. \${p.Name} | Port: \${p.PortName || 'N/A'} | Status: \${p.PrinterStatus || 'Unknown'}\`);
      });
      process.exit(0);
    })
    .catch((err) => {
      console.error('Could not query Windows printers:', err.message);
      process.exit(1);
    });
} else if (process.argv.includes('--test-connection')) {
  (async () => {
    console.log('================================================================');
    console.log(' KB SMART PRINT - PC & PRINTER CONNECTIVITY TEST');
    console.log(\` Branch : \${BRANCH_ID} | PC: \${os.hostname()}\`);
    console.log(\` Server : \${SERVER_URL}\`);
    console.log('================================================================');
    if (!AGENT_KEY) {
      console.error('[FAIL] KB_AGENT_KEY is missing in .env. Run KB-Smart-Print-Setup.bat first.');
      process.exit(1);
    }
    try {
      const result = await sendHeartbeat();
      console.log('');
      console.log('1. Windows Printer Spooler Check:');
      for (const p of result.printerStatuses) {
        const label = p.modelId === 'canon-ir-6575' ? \`Canon B&W (\${CANON_PRINTER})\` : \`Epson Colour (\${EPSON_PRINTER})\`;
        if (p.status === 'online') {
          console.log(\`   [PASS] \${label} -> ONLINE | Port: \${p.portName || 'Detected'}\`);
        } else {
          console.log(\`   [WARN] \${label} -> \${p.status.toUpperCase()} (\${p.lastError || 'Check printer power/cable'})\`);
        }
      }
      console.log('');
      console.log('2. Cloud Server Heartbeat Check:');
      if (result.ok) {
        console.log('   [PASS] Connected to KB Smart Print Cloud Server! Admin Dashboard updated to ONLINE.');
      } else {
        console.error(\`   [FAIL] Server rejected connection (HTTP \${result.status}): \${result.text}\`);
        process.exit(1);
      }
    } catch (err) {
      console.error('[FAIL] Could not reach cloud server:', err.message);
      process.exit(1);
    }
    process.exit(0);
  })();
} else {
  if (!AGENT_KEY) {
    console.error('[FATAL] KB_AGENT_KEY is missing in .env. Please run KB-Smart-Print-Setup.bat first.');
    process.exit(1);
  }

  async function printFileOnWindows(localFilePath, doc) {
    if (process.platform !== 'win32') {
      throw new Error('Physical Windows Print Spooler is only available on Windows PCs.');
    }

    const targetPrinter =
      doc.routedPrinterId === 'canon-ir-6575'
        ? CANON_PRINTER
        : doc.routedPrinterId === 'epson-l3110'
          ? EPSON_PRINTER
          : null;

    if (!targetPrinter) {
      throw new Error('Job requires manual counter printing (A3 Colour).');
    }

    const ext = path.extname(localFilePath).toLowerCase();

    if (ext === '.pdf' && fs.existsSync(SUMATRA_PDF_PATH)) {
      const settingsTokens = [
        \`\${doc.settings.copies || 1}x\`,
        doc.resolvedOrientation === 'landscape' ? 'landscape' : 'portrait',
        doc.settings.colorMode === 'bw' ? 'monochrome' : 'color',
        \`paper=\${doc.settings.paperSize}\`,
      ];
      if (doc.settings.sides === 'double') {
        settingsTokens.push(doc.resolvedDuplexEdge === 'short-edge' ? 'duplexshort' : 'duplexlong');
      } else {
        settingsTokens.push('simplex');
      }
      if (doc.settings.pageRange && doc.settings.pageRange.toLowerCase() !== 'all') {
        settingsTokens.push(doc.settings.pageRange.replace(/\\s+/g, ''));
      }

      await execFileAsync(
        SUMATRA_PDF_PATH,
        ['-silent', '-print-to', targetPrinter, '-print-settings', settingsTokens.join(','), localFilePath],
        { timeout: 60000 }
      );
      return;
    }

    const psCommand = \`Start-Process -FilePath '\${localFilePath.replace(/'/g, "''")}' -Verb PrintTo -ArgumentList '"\${targetPrinter.replace(/"/g, '')}"' -WindowStyle Hidden -Wait\`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psCommand], { timeout: 60000 });
  }

  let isProcessing = false;

  async function pollAndProcessQueue() {
    if (isProcessing) return;
    isProcessing = true;
    try {
      const res = await apiFetch('/api/agent/jobs/claim', { method: 'POST' });
      if (!res.ok) return;
      const rawText = (await res.text()).trim();
      if (!rawText) return;
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        return;
      }
      if (!data || !data.order) return;

      const { order, claimToken } = data;
      console.log(\`[PrintAgent] Claimed verified order \${order.id} (\${order.documents.length} doc(s))\`);

      const downloadedFiles = [];
      try {
        for (const doc of order.documents) {
          if (doc.routedPrinterId === 'manual-counter') {
            throw new Error(\`Document "\${doc.originalName}" requires manual A3 Colour desk confirmation.\`);
          }
          const fileRes = await apiFetch(\`/api/agent/files/\${order.id}/\${doc.id}?claimToken=\${encodeURIComponent(claimToken)}\`);
          if (!fileRes.ok) {
            throw new Error(\`Failed to download file "\${doc.originalName}" (HTTP \${fileRes.status})\`);
          }
          const arrayBuf = await fileRes.arrayBuffer();
          const safeName = \`\${order.id}_\${doc.id}_\${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}\`;
          const localPath = path.join(TEMP_DIR, safeName);
          fs.writeFileSync(localPath, Buffer.from(arrayBuf));
          downloadedFiles.push(localPath);

          console.log(\`[PrintAgent] Spooling "\${doc.originalName}" -> \${doc.routedPrinterName} (\${doc.settings.copies} copies)\`);
          await printFileOnWindows(localPath, doc);
        }

        await apiFetch(\`/api/agent/jobs/\${order.id}/status\`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ claimToken, status: 'COMPLETED', message: 'Spooler finished all documents.' }),
        });
        console.log(\`[PrintAgent] Order \${order.id} completed.\`);
      } catch (jobErr) {
        console.error(\`[PrintAgent] Order \${order.id} failed:\`, jobErr.message);
        await apiFetch(\`/api/agent/jobs/\${order.id}/status\`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ claimToken, status: 'FAILED', message: String(jobErr.message || jobErr) }),
        });
      } finally {
        for (const fp of downloadedFiles) {
          try { fs.unlinkSync(fp); } catch {}
        }
      }
    } catch (err) {
      console.error('[PrintAgent] Poll cycle error:', err.message);
    } finally {
      isProcessing = false;
    }
  }

  console.log(\`[KB Smart Print Agent v1.1.0] Branch: \${BRANCH_ID} | Server: \${SERVER_URL}\`);
  console.log(\`[KB Smart Print Agent] Canon B&W: \${CANON_PRINTER} | Epson Colour: \${EPSON_PRINTER}\`);

  sendHeartbeat();
  setInterval(sendHeartbeat, 30000);
  setInterval(pollAndProcessQueue, POLL_MS);
}
`;

  const configurePrintersPs1 = `# KB Smart Print - Interactive Windows Printer Configurator & Desktop Shortcut Creator
# Branch: ${safeName} (${safeCode})

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host ""
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  KB SMART PRINT - WINDOWS SETUP (${safeCode})" -ForegroundColor Cyan
Write-Host "  Branch: ${safeName}" -ForegroundColor White
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host ""

$defaultCanon = "${canonQueue.replace(/"/g, '')}"
$defaultEpson = "${epsonQueue.replace(/"/g, '')}"

Write-Host "Detecting printers installed on this Windows PC..." -ForegroundColor Yellow
$printers = @()
try {
  $printers = @(Get-Printer | Select-Object -ExpandProperty Name)
} catch {
  Write-Host "Could not list Windows printers automatically. You can type printer names manually." -ForegroundColor DarkYellow
}

if ($printers.Count -gt 0) {
  Write-Host ""
  Write-Host "Detected Windows Printers:" -ForegroundColor Green
  for ($i = 0; $i -lt $printers.Count; $i++) {
    Write-Host ("  [{0}] {1}" -f ($i + 1), $printers[$i])
  }
  Write-Host ""
}

$canonInput = Read-Host "Enter number or exact name for B&W Canon Printer (Press Enter to keep: $defaultCanon)"
if ([string]::IsNullOrWhiteSpace($canonInput)) {
  $selectedCanon = $defaultCanon
} elseif ($canonInput -match '^\\d+$' -and [int]$canonInput -ge 1 -and [int]$canonInput -le $printers.Count) {
  $selectedCanon = $printers[[int]$canonInput - 1]
} else {
  $selectedCanon = $canonInput.Trim()
}

$epsonInput = Read-Host "Enter number or exact name for Colour Epson Printer (Press Enter to keep: $defaultEpson)"
if ([string]::IsNullOrWhiteSpace($epsonInput)) {
  $selectedEpson = $defaultEpson
} elseif ($epsonInput -match '^\\d+$' -and [int]$epsonInput -ge 1 -and [int]$epsonInput -le $printers.Count) {
  $selectedEpson = $printers[[int]$epsonInput - 1]
} else {
  $selectedEpson = $epsonInput.Trim()
}

$envLines = @(
  "# KB Smart Print - Active Branch Configuration (${safeCode})",
  "KB_SERVER_URL=${safeBaseUrl}",
  "KB_BRANCH_ID=${branch.id}",
  "KB_BRANCH_CODE=${safeCode}",
  "KB_AGENT_KEY=${branch.agentKey}",
  "POLL_INTERVAL_MS=5000",
  "CANON_PRINTER_NAME=$selectedCanon",
  "EPSON_PRINTER_NAME=$selectedEpson",
  "SUMATRA_PDF_PATH=C:\\KBPrintAgent\\SumatraPDF.exe"
)
Set-Content -Path (Join-Path $PSScriptRoot ".env") -Value $envLines -Encoding UTF8
Write-Host ""
Write-Host "[OK] Saved .env configuration!" -ForegroundColor Green
Write-Host "     Canon B&W Printer   : $selectedCanon"
Write-Host "     Epson Colour Printer: $selectedEpson"

# Create Desktop Shortcuts for Admin Dashboard & Print Agent
try {
  $desktop = [Environment]::GetFolderPath("Desktop")
  $shell = New-Object -ComObject WScript.Shell

  $dashShortcut = $shell.CreateShortcut((Join-Path $desktop "KB Smart Print Admin (${safeCode}).lnk"))
  $dashShortcut.TargetPath = (Join-Path $PSScriptRoot "Open-Admin-Dashboard.bat")
  $dashShortcut.WorkingDirectory = $PSScriptRoot
  $dashShortcut.Description = "Open KB Smart Print Admin Dashboard for ${safeName}"
  $dashShortcut.Save()

  $agentShortcut = $shell.CreateShortcut((Join-Path $desktop "KB Print Agent (${safeCode}).lnk"))
  $agentShortcut.TargetPath = (Join-Path $PSScriptRoot "start-agent.bat")
  $agentShortcut.WorkingDirectory = $PSScriptRoot
  $agentShortcut.Description = "Start KB Smart Print Windows Print Agent for ${safeName}"
  $agentShortcut.Save()

  Write-Host "[OK] Created Desktop shortcuts:" -ForegroundColor Green
  Write-Host "     1. KB Smart Print Admin (${safeCode})"
  Write-Host "     2. KB Print Agent (${safeCode})"
} catch {
  Write-Host "[WARN] Could not create Desktop shortcuts automatically: $_" -ForegroundColor DarkYellow
}

Write-Host ""
$autoStart = Read-Host "Install Windows Startup Auto-Run so the Print Agent starts automatically on boot? (Y/N)"
if ($autoStart -match '^[Yy]') {
  try {
    & (Join-Path $PSScriptRoot "install-startup-task.ps1")
  } catch {
    Write-Host "[INFO] To enable auto-start, right-click install-startup-task.ps1 and Run with PowerShell as Administrator." -ForegroundColor Yellow
  }
}

Write-Host ""
Write-Host "Setup complete! Launching Admin Dashboard and Print Agent..." -ForegroundColor Cyan
`;

  const setupBat = `@echo off
title KB Smart Print - 1-Click Windows Setup (${safeCode})
echo ================================================================
echo  KB SMART PRINT - 1-CLICK WINDOWS INSTALLER (${safeCode})
echo  Branch: ${safeName}
echo ================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [1/3] Node.js is not installed on this PC.
  echo Attempting automatic installation via Windows winget...
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  if %errorlevel% neq 0 (
    echo.
    echo Automatic Node.js install could not run. Opening https://nodejs.org ...
    start "" "https://nodejs.org"
    echo Please install Node.js LTS, then double-click KB-Smart-Print-Setup.bat again.
    pause
    exit /b 1
  )
  echo Node.js installed! Please close this window and double-click KB-Smart-Print-Setup.bat again.
  pause
  exit /b 0
)

echo [1/3] Node.js detected!
echo [2/3] Launching Interactive Printer Configurator & Desktop Shortcut Creator...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0configure-printers.ps1"

echo [3/3] Opening Admin Dashboard & Starting Windows Print Agent...
start "" "%~dp0Open-Admin-Dashboard.bat"
call "%~dp0start-agent.bat"
`;

  const openDashboardBat = `@echo off
set "DASH_URL=${safeBaseUrl}/?view=admin&branch=${safeCode}"

if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (
  start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%DASH_URL%"
  exit /b 0
)
if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" (
  start "" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%DASH_URL%"
  exit /b 0
)
if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (
  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app="%DASH_URL%"
  exit /b 0
)
start "" "%DASH_URL%"
`;

  const startBat = `@echo off
title KB Smart Print - Windows Print Agent (${safeCode})
cd /d "%~dp0"
echo Starting KB Smart Print Windows Agent for ${safeName}...
if not exist ".env" (
  echo Creating .env from pre-configured defaults...
  copy /Y .env.agent.example .env >nul
)
node agent.mjs
pause
`;

  const installTaskPs1 = `# Run as Administrator in PowerShell to auto-start KB Smart Print Agent on Windows boot
$Action = New-ScheduledTaskAction -Execute "node.exe" -Argument "agent.mjs" -WorkingDirectory "$PSScriptRoot"
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName "KBSmartPrintAgent_${safeCode}" -Action $Action -Trigger $Trigger -Principal $Principal -Force
Write-Host "Scheduled task KBSmartPrintAgent_${safeCode} installed successfully."
`;

  const readmeTxt = `================================================================
KB SMART PRINT - WINDOWS INSTALLER & PRINTER SETUP GUIDE
Branch : ${safeName} (${safeCode})
Website: ${safeBaseUrl}
================================================================

FASTEST WAY TO INSTALL (3 SIMPLE STEPS):

STEP 1: Extract this ZIP folder to C:\\KBPrintAgent\\${safeCode}\\

STEP 2: Double-click  KB-Smart-Print-Setup.bat
  - Automatically checks/installs Node.js LTS on Windows.
  - Detects all printers installed on your Windows PC and lets you pick:
      * Canon imageRUNNER ADVANCE 6575 III (Black & White A4/A3)
      * Epson L3110 (Colour A4)
  - Creates Desktop shortcuts for:
      * KB Smart Print Admin (${safeCode})  -> Opens Admin Dashboard in a dedicated Windows app window
      * KB Print Agent (${safeCode})        -> Starts automatic printer routing
  - Optionally sets up Windows Startup Auto-Run.

STEP 3 (Optional, Recommended for Exact PDF Duplex & Trays):
  - Download 64-bit Portable SumatraPDF from https://www.sumatrapdfreader.org/
  - Place SumatraPDF.exe at: C:\\KBPrintAgent\\SumatraPDF.exe

DAILY USE ON YOUR SHOP PC:
  - Use "KB Smart Print Admin (${safeCode})" on your Desktop to monitor orders,
    verify Kotak Bank / Google Pay UPI payments, manage pricing, and track both branches.
  - Keep "KB Print Agent (${safeCode})" running (or auto-started on boot).
  - Verify status turns ONLINE in Admin Dashboard -> Printers & Agent within 10 seconds.

SECURITY NOTES:
  - Keep your .env file private on this branch computer (contains KB_AGENT_KEY).
  - Jobs print ONLY after verified bank/UPI confirmation (never on screenshots).
`;

  const testConnectionBat = `@echo off
title KB Smart Print - Test Printer & Cloud Connectivity (${safeCode})
cd /d "%~dp0"
if not exist ".env" (
  copy /Y .env.agent.example .env >nul
)
node agent.mjs --test-connection
echo.
pause
`;

  folder.file('package.json', JSON.stringify(packageJson, null, 2));
  folder.file('.env.agent.example', envContent);
  folder.file('.env', envContent);
  folder.file('agent.mjs', agentCode);
  folder.file('configure-printers.ps1', configurePrintersPs1);
  folder.file('KB-Smart-Print-Setup.bat', setupBat);
  folder.file('Test-Printer-Connection.bat', testConnectionBat);
  folder.file('Open-Admin-Dashboard.bat', openDashboardBat);
  folder.file('start-agent.bat', startBat);
  folder.file('install-startup-task.ps1', installTaskPs1);
  folder.file('README.txt', readmeTxt);
}

export async function buildWindowsPrintAgentZipBytes(
  branch: Branch,
  serverBaseUrl: string
): Promise<Uint8Array> {
  const zip = new JSZip();
  addBranchFilesToFolder(zip, branch, serverBaseUrl);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function buildWindowsPrintAgentZip(
  branch: Branch,
  serverBaseUrl: string
): Promise<Buffer> {
  const bytes = await buildWindowsPrintAgentZipBytes(branch, serverBaseUrl);
  return Buffer.from(bytes);
}

export async function buildMultiBranchWindowsSuiteZipBytes(
  branches: Branch[],
  serverBaseUrl: string
): Promise<Uint8Array> {
  const zip = new JSZip();
  const safeBaseUrl = String(serverBaseUrl || 'https://print.kbenterprisess.co.in').replace(/\/$/, '');

  branches.forEach((branch, index) => {
    const safeCode = sanitizeCode(branch.code);
    const folder = zip.folder(`Branch-${index + 1}-${safeCode}`);
    if (folder) {
      addBranchFilesToFolder(folder, branch, safeBaseUrl);
    }
  });

  const centralDashboardBat = `@echo off
set "DASH_URL=${safeBaseUrl}/?view=admin"

if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (
  start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%DASH_URL%"
  exit /b 0
)
if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" (
  start "" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%DASH_URL%"
  exit /b 0
)
if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (
  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app="%DASH_URL%"
  exit /b 0
)
start "" "%DASH_URL%"
`;

  const branchListLines = branches
    .map(
      (b, idx) =>
        `  Branch ${idx + 1}: ${sanitizeLabel(b.name, b.code)} (${sanitizeCode(b.code)}) -> Folder: Branch-${idx + 1}-${sanitizeCode(b.code)}\\`
    )
    .join('\r\n');

  const masterGuide = `================================================================
KB SMART PRINT - COMPLETE MULTI-BRANCH WINDOWS INSTALLER PACK
Included Branches (${branches.length}):
${branchListLines}
Website: ${safeBaseUrl}
================================================================

HOW TO SET UP YOUR 2 BRANCHES IN 5 MINUTES:

1. COPY EACH BRANCH FOLDER TO ITS OWN SHOP WINDOWS PC:
   - Copy "Branch-1-..." folder to Shop 1 Windows PC (C:\\KBPrintAgent\\)
   - Copy "Branch-2-..." folder to Shop 2 Windows PC (C:\\KBPrintAgent\\)
   (Each folder is ALREADY pre-configured with that branch's unique Branch ID,
    Agent Security Key, Canon B&W queue, and Epson Colour queue!)

2. RUN THE 1-CLICK SETUP ON EACH SHOP PC:
   - Open that branch's folder and double-click  KB-Smart-Print-Setup.bat
   - Select your Canon (B&W) and Epson (Colour) printers from the numbered list.
   - Desktop shortcuts for Admin Dashboard and Print Agent are created automatically.

3. MAINTAIN ALL BRANCHES FROM ONE CENTRAL DASHBOARD:
   - Double-click  Open-Central-Admin-Dashboard.bat  on the Owner PC to launch
     the central multi-branch Admin Dashboard in a dedicated Windows app window.
   - Manage orders, verified UPI payments, prices, promotions, staff, backups,
     and live printer status across all branches in real time.
`;

  zip.file('Open-Central-Admin-Dashboard.bat', centralDashboardBat);
  zip.file('2-BRANCH-SETUP-GUIDE.txt', masterGuide);

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function buildMultiBranchWindowsSuiteZip(
  branches: Branch[],
  serverBaseUrl: string
): Promise<Buffer> {
  const bytes = await buildMultiBranchWindowsSuiteZipBytes(branches, serverBaseUrl);
  return Buffer.from(bytes);
}
