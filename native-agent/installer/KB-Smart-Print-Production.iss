#define AppVersion "2.0.4"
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
#ifdef KB_RELEASE_PUBLISHER_THUMBPRINT
function PublisherTrusted(): Boolean;
var
  Code: Integer;
begin
  Result := Exec(ExpandConstant('{sys}\certutil.exe'), '-user -verifystore Root {#KB_RELEASE_PUBLISHER_THUMBPRINT}', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
  if not Result then
    Result := Exec(ExpandConstant('{sys}\certutil.exe'), '-verifystore Root {#KB_RELEASE_PUBLISHER_THUMBPRINT}', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

function ApprovePublisher(): Boolean;
var
  CertFile: String;
  Code: Integer;
begin
  Result := PublisherTrusted();
  if Result then exit;
  if WizardSilent then exit;
  if MsgBox('This private KB Smart Print update uses a new code-signing certificate. Windows requires your approval once. Only approve if this fingerprint matches the one supplied with the update:' + #13#10 + '{#KB_RELEASE_PUBLISHER_THUMBPRINT}' + #13#10 + 'Trust this exact certificate for your current Windows user?', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) <> IDYES then exit;
  ExtractTemporaryFile('KB-Smart-Print-Private-Publisher.cer');
  CertFile := ExpandConstant('{tmp}\KB-Smart-Print-Private-Publisher.cer');
  if CompareText(GetSHA256OfFile(CertFile), '{#KB_RELEASE_PUBLISHER_SHA256}') <> 0 then exit;
  if not Exec(ExpandConstant('{sys}\certutil.exe'), '-user -addstore Root "' + CertFile + '"', '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then exit;
  Result := PublisherTrusted();
end;
#endif

function InitializeSetup(): Boolean;
var
  Release: Cardinal;
begin
  Result := RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', Release) and (Release >= 528040);
  if not Result then
    MsgBox('KB Smart Print requires Microsoft .NET Framework 4.8 or later. Existing files were not modified.', mbError, MB_OK);
#ifdef KB_RELEASE_PUBLISHER_THUMBPRINT
  if Result then Result := ApprovePublisher();
#endif
end;
#ifndef KB_PACKAGING_CHECK
#ifndef KB_PRIVATE_SIGNING_CHECK
procedure CurStepChanged(CurStep: TSetupStep);
var
  ExitCode: Integer;
  Agent: String;
begin
  if (CurStep <> ssPostInstall) or WizardSilent then exit;
  Agent := ExpandConstant('{app}\KB-Smart-Print.exe');
  if not Exec(Agent, '--register-background', '', SW_HIDE, ewWaitUntilTerminated, ExitCode) or (ExitCode <> 0) then begin
    MsgBox('KB Smart Print installed, but Windows automatic recovery could not be registered. The startup shortcut remains as a fallback. No security settings were changed.', mbInformation, MB_OK);
    Exec(Agent, '--background', '', SW_HIDE, ewNoWait, ExitCode);
  end;
end;
#endif
#endif
[Files]
#ifdef KB_RELEASE_PUBLISHER_THUMBPRINT
Source: "{#PayloadDir}\KB-Smart-Print-Private-Publisher.cer"; Flags: dontcopy
#endif
Source: "{#PayloadDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
#ifndef KB_PACKAGING_CHECK
#ifndef KB_PRIVATE_SIGNING_CHECK
[InstallDelete]
; Remove only the obsolete auto-start shortcut, not its program or saved settings.
Type: files; Name: "{userstartup}\KB Smart Print PC Readiness.lnk"
[Icons]
Name: "{userprograms}\KB Smart Print"; Filename: "{app}\KB-Smart-Print.exe"
Name: "{userstartup}\KB Smart Print"; Filename: "{app}\KB-Smart-Print.exe"; Parameters: "--background"
[UninstallRun]
Filename: "{app}\KB-Smart-Print.exe"; Parameters: "--unregister-background"; Flags: runhidden waituntilterminated; RunOnceId: "KBBackgroundRegistration"
#endif
#endif
