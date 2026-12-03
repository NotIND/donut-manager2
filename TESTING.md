# Verification report

Performed using Node.js 22.16.0 and npm 10.9.2 in a Linux container.

- 11 dependency-free Node tests passed: 12 saved profiles, bulk start of all 12, individual chat isolation, command routing, validation, bounded chat history, randomized 2–6 second delays, reconnect lifecycle, retry cap, disabling reconnect, manual stops, kick/auth handling, bulk cancellation, and dashboard credential/origin/host guard behavior (some tests combine multiple checks).
- All JavaScript files passed `node --check`.
- Both shell launchers passed `bash -n`.
- Package and lockfile dependency declarations match; Bedrock protocol dependency absent.
- OpenSSL generated a self-signed certificate with a test IPv4 subject alternative name, validated the IP, and printed its SHA-256 fingerprint.
- The npm dependency installation was attempted but registry.npmjs.org and codeload.github.com downloads failed with `EAI_AGAIN` DNS/network errors. Express, Socket.IO, and Mineflayer could not be installed in this environment. Full HTTP/Socket.IO integration, real browser UI, live Minecraft authentication and commands, and actual deployment on Ubuntu VPS, Windows 11, and Termux remain unverified. Tests use simulated Minecraft clients and simulated request/response objects for access checks. No live Minecraft server was contacted. No PowerShell runtime was available for execution testing. The public-IP dashboard has not been tested over the internet.

Run `npm test` in the extracted directory to repeat the unit tests. After publishing, verify on an authorized Minecraft test server before use: profile creation, start, spawn, chat, a network interruption, manual stop, server kick, and public login from a second device. Do not treat the simulated tests as proof of live compatibility.
