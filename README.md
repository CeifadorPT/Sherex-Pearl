# Sherex Pearl

A Windows x64 desktop app for Radmin VPN file transfers and BitTorrent downloads.

## First installation

1. Install Radmin VPN and enable it. The automation expects the English interface.
2. Get [Sherex-Pearl-Windows-x64.zip](https://github.com/CeifadorPT/Sherex-Pearl/releases/latest/download/Sherex-Pearl-Windows-x64.zip) from the latest release.
3. Extract the entire folder and open Sherex Pearl.exe. Python, Frida, pywinauto and Electron are included.

The app joins PearlSociety automatically. The password in join.txt is intentionally public.
Treat everyone on the VPN as untrusted. Only accept transfers you recognise. Share
your per-session reception code privately. Do not expose unrelated services on the VPN.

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
