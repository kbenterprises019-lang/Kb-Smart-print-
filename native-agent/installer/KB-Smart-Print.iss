#define AppName "KB Smart Print Development Monitor"
#define AppVersion "2.0.0-dev"
[Setup]
AppId=KB.SmartPrint.DevelopmentMonitor
AppName={#AppName}
AppVersion={#AppVersion}
DefaultDirName={localappdata}\KB Smart Print Development
DefaultGroupName={#AppName}
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=output
OutputBaseFilename=KB-Smart-Print-DEVELOPMENT-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
Uninstallable=yes
CloseApplications=no
[Files]
Source: "..\bin\Release\net48\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Tasks]
Name: "startup"; Description: "Start development monitor when I sign in to Windows"; Flags: unchecked
[Icons]
Name: "{userstartup}\KB Smart Print Development Monitor"; Filename: "{app}\KB-Smart-Print.exe"; Parameters: "--background"; Tasks: startup
Name: "{group}\KB Smart Print Development Monitor"; Filename: "{app}\KB-Smart-Print.exe"
[Run]
Filename: "{app}\KB-Smart-Print.exe"; Description: "Open development monitor"; Flags: nowait postinstall skipifsilent unchecked
