#define AppVersion "2.0.2"
#ifdef KB_PACKAGING_CHECK
  #define PayloadDir "..\bin\ProductionCheck"
  #define OutputName "KB-Smart-Print-UNSIGNED-INTERNAL-CHECK"
  #define ProductName "KB Smart Print INTERNAL CHECK"
  #define AppIdentifier "KB.SmartPrint.ProductionCheck"
#elif Defined(KB_PRIVATE_SIGNING_CHECK)
  #define PayloadDir "..\bin\ProductionTrustCheck"
  #define OutputName "KB-Smart-Print-CI-TRUST-FIXTURE"
  #define ProductName "KB Smart Print CI TRUST FIXTURE"
  #define AppIdentifier "KB.SmartPrint.ProductionTrustCheck"
#else
  #define PayloadDir "..\bin\ProductionRelease"
  #define OutputName "KB-Smart-Print-Setup"
  #define ProductName "KB Smart Print"
  #define AppIdentifier "KB.SmartPrint.Production"
#endif
[Setup]
AppId={#AppIdentifier}
AppName={#ProductName}
AppVersion={#AppVersion}
AppPublisher=KB Enterprises
DefaultDirName={localappdata}\KB Smart Print\Application
DefaultGroupName={#ProductName}
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
MinVersion=10.0
OutputDir=output
OutputBaseFilename={#OutputName}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
DisableProgramGroupPage=yes
DisableDirPage=yes
DisableReadyPage=yes
DisableWelcomePage=yes
Uninstallable=yes
CreateUninstallRegKey=yes
; Avoid stopping the existing agent or interrupting a print in progress.
AppMutex=Local\KB.SmartPrint.DevelopmentAgent
CloseApplications=no
RestartApplications=no
#ifndef KB_PACKAGING_CHECK
SignTool=KBPublisher
SignedUninstaller=yes
#endif
[Code]
function InitializeSetup(): Boolean;
var
  Release: Cardinal;
begin
  Result := RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', Release) and (Release >= 528040);
  if not Result then
    MsgBox('KB Smart Print requires Microsoft .NET Framework 4.8 or later. Existing files were not modified.', mbError, MB_OK);
end;
[Files]
Source: "{#PayloadDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
#ifndef KB_PACKAGING_CHECK
#ifndef KB_PRIVATE_SIGNING_CHECK
[InstallDelete]
; Remove only the obsolete auto-start shortcut, not its program or saved settings.
Type: files; Name: "{userstartup}\KB Smart Print PC Readiness.lnk"
[Icons]
Name: "{userprograms}\KB Smart Print"; Filename: "{app}\KB-Smart-Print.exe"
Name: "{userstartup}\KB Smart Print"; Filename: "{app}\KB-Smart-Print.exe"; Parameters: "--background"
[Run]
Filename: "{app}\KB-Smart-Print.exe"; Parameters: "--background"; Flags: nowait skipifsilent
#endif
#endif
