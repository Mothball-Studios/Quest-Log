# Security

Quest Log runs inside Obsidian with the vault's own permissions. It makes no
network requests, ships no analytics and collects nothing. Its data lives in
`.obsidian/plugins/quest-log/data.json`; markdown export writes only into the
folders configured in settings.

## Reporting

Do not open a public issue for a vulnerability. Use GitHub's private vulnerability
reporting on this repository (Security → Report a vulnerability), or contact
[@m1n1m0th42](https://github.com/m1n1m0th42) directly.

Expect an acknowledgement within a few days. If the report is valid, a fix lands
in a patch release and the advisory is published after users can update.

## Scope

In scope: data loss or corruption, arbitrary file writes outside the vault,
script execution through imported data, and anything that leaks vault contents.

Out of scope: vulnerabilities in Obsidian itself (report those upstream), and
issues that require an already-compromised machine.
