# Security

OpenRing runs on a private network at an event, but it still holds people's names, clubs and results, and the organiser's sign-in.

## Reporting a problem

Please report security problems **privately**, not in a public issue: use [Report a vulnerability](https://github.com/MaceWindu42/hema-openring/security/advisories/new) on this repository's Security tab. Say what you found, how to make it happen, and which version.

You will get an answer as soon as the maintainer can; this is a volunteer project, so it may take a few days.

## Which versions get fixes

Only the newest release. Servers update from the organiser desk (Settings, Updates), and ring stations update from their server.

## Signed updates

Update files are signed with the project's release key. Its public half is [installer/release-key.pub](installer/release-key.pub), and a server or ring station refuses an update whose signature does not check against it.
