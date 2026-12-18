#define AppName "KB Smart Print PC Readiness"
#define AppVersion "2.0.1-dev"
[Setup]
AppId=KB.SmartPrint.DevelopmentMonitor
AppName={#AppName}
AppVersion={#AppVersion}
DefaultDirName={localappdata}\KB Smart Print Development
DefaultGroupName={#AppName}
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=output
OutputBaseFilename=KB-Smart-Print-PC-Readiness-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
MinVersion=10.0
Uninstallable=yes
CloseApplications=yes
RestartApplications=no
DisableProgramGroupPage=yes
DisableDirPage=yes
DisableReadyPage=yes
CreateUninstallRegKey=yes
[Code]
function InitializeSetup(): Boolean;
var
  Release: Cardinal;
begin
  Result := RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', Release) and (Release >= 528040);
  if not Result then
    MsgBox('KB Smart Print requires Microsoft .NET Framework 4.8 or later. Install the Microsoft runtime before continuing.', mbError, MB_OK);
end;
[Files]
Source: "..\bin\Release\net48\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Tasks]
Name: "autostart"; Description: "Start KB Smart Print when I sign in to Windows"
[Icons]
Name: "{userprograms}\KB Smart Print PC Readiness"; Filename: "{app}\KB-Smart-Print.exe"
Name: "{userstartup}\KB Smart Print PC Readiness"; Filename: "{app}\KB-Smart-Print.exe"; Parameters: "--background"; Tasks: autostart
[Run]
Filename: "{app}\KB-Smart-Print.exe"; Description: "Open KB Smart Print"; Flags: nowait postinstall skipifsilent

