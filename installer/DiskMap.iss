; DiskMap — Native Windows Installer Script (Inno Setup 6)
; Compiles dist\DiskMap\ into release\DiskMap-Setup-<AppVersion>.exe
; Supports seamless silent auto-updates & automatic relaunch.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

#define AppName "DiskMap"
#define AppPublisher "Satipov Akbar (DiskMap)"
#define AppURL "https://codewithakbar.github.io/diskmap-releases/"
#define AppExeName "DiskMap.exe"

[Setup]
AppId={{8D4F6E2A-9B31-4C7A-B10E-5F2A7C9D4E11}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL=https://github.com/codewithakbar/diskmap-releases/issues
AppUpdatesURL=https://github.com/codewithakbar/diskmap-releases/releases
VersionInfoVersion={#AppVersion}.0
VersionInfoCompany={#AppPublisher}
VersionInfoDescription=DiskMap — Windows disk tahlili va xavfsiz tozalash o‘rnatuvchisi
VersionInfoProductName={#AppName}
VersionInfoProductVersion={#AppVersion}
VersionInfoCopyright=Copyright (C) 2026 DiskMap
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
; Per-user install enables seamless silent auto-updates without UAC prompts
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=..\release
OutputBaseFilename=DiskMap-Setup-{#AppVersion}
SetupIconFile=..\assets\diskmap.ico
UninstallDisplayIcon={app}\{#AppExeName}
UninstallDisplayName={#AppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
AppMutex=DiskMap_Koshin_Running
CloseApplications=force
CloseApplicationsFilter=*.exe
RestartApplications=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Ish stolida (Desktop) yorliq yaratish"; GroupDescription: "Qo‘shimcha yorliqlar:"; Flags: unchecked

[Files]
Source: "..\dist\DiskMap\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExeName}"; IconFilename: "{app}\{#AppExeName}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; IconFilename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Run]
; Interactive finish checkbox
Filename: "{app}\{#AppExeName}"; Description: "DiskMap’ni hozir ishga tushirish"; Flags: nowait postinstall skipifsilent
; Silent auto-update automatic relaunch
Filename: "{app}\{#AppExeName}"; Flags: nowait skipifnotsilent
