# Donut Manager — Java Edition

Java account dashboard for servers you own or where automated clients are explicitly permitted. No Bedrock, movement automation, AFK-check bypasses or anti-cheat bypasses. The working Mineflayer Git revision is preserved.

## Publish once on GitHub

Create an empty **public** repository named `donut-manager` under your GitHub account. Upload the contents of this folder (not the enclosing folder) to its `main` branch, including the hidden `.gitignore`. Do not upload `data/`, `.runtime/`, `node_modules/`, or credentials. The examples assume `notind/donut-manager`; replace that owner/repository in the commands and in `install.sh` and `install.ps1` if you choose a different name. Review these scripts before running them. Nothing has been published automatically.

## One-line install and launch (after publishing)

**Ubuntu VPS — public HTTPS dashboard** (Ubuntu with sudo, or root if sudo is unavailable):

```bash
(if [ "$(id -u)" -eq 0 ]; then apt-get update && apt-get install -y curl ca-certificates; else sudo apt-get update && sudo apt-get install -y curl ca-certificates; fi) && curl -fsSL https://raw.githubusercontent.com/notind/donut-manager/main/install.sh -o /tmp/donut-install.sh && bash /tmp/donut-install.sh --public
```

The installer prompts for the public IPv4 address, installs Git and Node if needed, installs npm dependencies, creates a TLS certificate, and launches the dashboard. It prints the public URL and certificate fingerprint. Open `https://YOUR_VPS_IP:3000` in your browser. Read the randomly generated dashboard password in your trusted VPS shell with `cat ~/donut-manager/data/dashboard-password`; username is `admin`. **Verify the SHA-256 certificate fingerprint against the value printed by the VPS before accepting the self-signed certificate or entering the password.** If you cannot verify it, use SSH forwarding instead. The password and private key must never be uploaded.

Allow inbound TCP 3000 in your VPS provider's firewall and OS firewall only from your own trusted IP whenever possible (do not disable the firewall). Port 3000 is not automatically opened by the installer. The VPS must actually have a reachable public IPv4; a private/NAT-only VPS may need a provider port mapping. Change the default port via the `PORT` environment variable if needed. A trusted reverse proxy or VPN is preferable for permanent public deployment. No HTTP fallback is provided in public mode.

**Termux (normal shell, not root):**

```bash
pkg install -y curl && curl -fsSL https://raw.githubusercontent.com/notind/donut-manager/main/install.sh -o "$HOME/donut-install.sh" && bash "$HOME/donut-install.sh"
```

**Windows 11 (PowerShell, winget available):**

```powershell
$script = Join-Path $env:TEMP 'donut-install.ps1'; Invoke-WebRequest -ErrorAction Stop 'https://raw.githubusercontent.com/notind/donut-manager/main/install.ps1' -OutFile $script; powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script
```

These commands clone into `~/donut-manager` (Windows: `$HOME\donut-manager`) or fast-forward an existing Git clone. An older ZIP-extracted non-Git directory with that name must be renamed/backed up first; it will not be overwritten. They install dependencies and run in the foreground. Windows may request installation approvals; Termux requires a supported, updated installation. The Windows and Termux dashboard opens at `http://127.0.0.1:3000`. Open the printed URL manually. Re-run the same command to update and launch; it never deletes saved account data. A failing installation exits rather than silently starting a partial install.

## Launch from the extracted ZIP (no GitHub publishing needed)

Open a terminal in this folder. Ubuntu public mode: `bash start.sh --public`. Ubuntu local mode and Termux: `bash start.sh`. Windows: `.\start.cmd` from PowerShell. For Ubuntu local mode, SSH forwarding is available: `ssh -N -L 3000:127.0.0.1:3000 USER@VPS_IP` from your laptop, then visit `http://127.0.0.1:3000`.

## Use the dashboard

1. Save Java host, port and optional Minecraft version. Enable or disable automatic reconnect. It is enabled by default for new installations.
2. Add as many profiles as your hardware and licensed accounts permit. There is no application-imposed profile count cap. Each simultaneous player needs its own licensed Microsoft account. Start profiles individually or select multiple accounts and use Start selected (staggered starts). Complete Microsoft device sign-in in the host terminal.
3. Expand **Chat & commands** under any account. Enter an ordinary message or `/command` and click Send. Incoming server messages and outgoing text stay separated by account. The latest 200 messages per profile are kept in memory only; restarting the manager clears chat history. Do not type passwords, authentication codes, or other secrets into chat.
4. Unexpected transport disconnects retry after a random 2–6 seconds, up to five consecutive failed reconnects. Successful spawn resets the retry counter. Manual stops, server kicks, bans, and authentication/protocol failures are not retried. Stop all cancels scheduled reconnects and pending bulk starts. This feature is not a way to bypass server restrictions.
5. Ctrl+C stops the foreground manager. To keep it running after disconnecting from SSH, launch it inside a `tmux` session (`sudo apt install tmux`, `tmux new -s donut`; detach with Ctrl+B then D, resume with `tmux attach -t donut`). There is no systemd service or automatic restart of the manager itself. Termux may be suspended by Android power management.

## Private data and updating

`data/accounts.json`, `data/auth/`, TLS private key and dashboard password are excluded from Git. Preserve `data/` locally on the same device when upgrading. To migrate an old installation, back it up privately and copy only your own data after inspecting it. Never publish auth caches. Chat is not persisted. Local mode binds loopback only; public mode requires HTTPS and HTTP Basic authentication for the dashboard, API and Socket.IO polling requests. Use a firewall allowlist; treat access as full control of all profiles. Public mode is IPv4 only. Do not run as root unless necessary.

## Testing

`npm test` uses simulated clients and requires no Minecraft accounts or npm dependencies. See `TESTING.md` for the actual results. Live Microsoft sign-in, server compatibility and fresh installation on Ubuntu/Termux/Windows must still be verified on the target devices. No live server was contacted during testing. Use only permitted servers.
