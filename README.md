# Sherex Pearl

A Windows x64 desktop app for Radmin VPN file transfers, BitTorrent downloads and consent-based remote command-line sessions.

## First installation

1. Install Radmin VPN and enable it. The automation expects the English interface.
2. Get [Sherex-Pearl-Windows-x64.zip](https://github.com/CeifadorPT/Sherex-Pearl/releases/latest/download/Sherex-Pearl-Windows-x64.zip) from the latest release.
3. Extract the entire folder and open Sherex Pearl.exe. Python, Frida, pywinauto and Electron are included.

The app joins PearlSociety automatically. The password in join.txt is intentionally public.
Treat everyone on the VPN as untrusted. Do not expose unrelated services on the VPN.

## Sharing

In Transferências choose Ficheiros or Pasta, then Partilhar. Keep the app open.
Everyone with access to the broadcast can request the selection. Only share content
you want them to receive. Parar partilha withdraws it and stops active sends.
Available offers appear automatically. Select Descarregar to fetch one.
Choose a filename for individual files, or a destination directory for a folder,
selection of files or torrent. The dialog remembers the last directory for this session.
Files are verified before being moved into place. Existing files are not overwritten.
Use Mostrar na pasta to locate a completed download in Explorer.
Offers are announced every three seconds over UDP 48172 on the Radmin subnet.
Downloads use TCP 48172. Both devices need this protocol and a VPN that forwards
subnet broadcasts. The network name filters announcements but does not authenticate
other users. Names, file counts and sizes are visible to recipients. Offers expire
after nine seconds without an announcement. No files are automatically downloaded.

## Console

In Consola, Abrir sessão exposes a command-line session to the VPN. This needs
administrator rights: the app asks Windows to restart elevated, then opens the
session automatically. Reiniciar como administrador is also available there.
Others on the same Radmin network see every open session. When someone tries to
enter, the host gets a notification sliding from the top of the window asking
whether that person (their Windows username) may access the computer via the
command line. Nothing is accepted until the host chooses Permitir.

After approval, the guest picks PowerShell or CMD in the radio buttons, types a
command and watches stdout and stderr live. Parar cancels the running command,
Limpar clears the view and Sair da sessão closes the connection. The host can
see connected users and Fechar sessão ends everything. Commands run as the
host's Windows user with the privileges of the elevated app; each command uses
a fresh process from the user profile directory. Session discovery uses UDP
48173 and commands use TCP 48173 on the Radmin interface; a session expires
after three missed two-second announcements. Only approve people you trust.

## Settings

In Definições, enable Iniciar com o Windows and choose Janela completa, Minimizado
or No tabuleiro do sistema. The setting is off by default. Launching the executable
manually opens the window. A tray icon restores it when started in the background.
The minimize button uses the taskbar by default. You can opt into minimizing to
the tray in Settings. The Tabuleiro shortcut always sends the window to the tray.
The close button quits. If you move the portable folder, enable startup again from the new location.
Procurar atualizações checks GitHub and prepares a verified update. Restart when ready.

## Updates

At startup Sherex Pearl checks GitHub Releases. It verifies an Ed25519 signature
and the archive's size and SHA-256 digest before installing the updated app and
Python helper in your Windows user profile. The app relaunches after installation.
You can skip an update. A failed check leaves the installed app in place.

Sherex-Pearl.zip is the internal update payload. Use Sherex-Pearl-Windows-x64.zip
for the first install or a new Electron runtime, launcher or Windows icon.
Update signatures do not constitute a Windows Authenticode signature.

## Development

Use Node 24, Python 3.12 and Windows x64. Install Python dependencies with
python -m pip install pyinstaller pywin32 pywinauto frida. Run npm ci, then npm start.
For a portable distribution run npm run build. A local build includes join.txt.

## Maintainer release

Preserve the private Ed25519 key in .signing/release.pem outside Git. Existing
clients pin the corresponding public key in update-config.json. The signed release
tests require the locally prepared release assets.

    npm version patch --no-git-tag-version
    npm run build
    npm run release
    npm test
    python -m unittest discover -s test -p "test_*.py"
    npm run publish:github

Publish-Sherex-Pearl.cmd also publishes the prepared version using GitHub CLI.
It creates CeifadorPT/Sherex-Pearl if missing, pushes the source and shared invite,
then attaches both signed-manifest archive targets to the tagged release.
The publishing checkout lives in .local/github-source. Preserve it for future pushes.

You can run the publisher again for the same tag. It compares all three assets by
SHA-256, adds missing files and publishes a complete draft. It never replaces
existing release files. If a signed build differs from a published version, bump
the version and rebuild. Repeated publication of matching files is a successful check.
