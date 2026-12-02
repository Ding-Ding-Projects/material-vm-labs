# Account registration

The desktop manager, offline documentation reader, and build companion run in the current Windows user session. They open directly and keep preferences in that user's profile. They have no Material VM Labs account, registration form, or owner database.

The public documentation site serves static files and stores preferences and guide progress in the visitor's browser. There is no shared instance or server-side identity store where a first registration could claim ownership.

Guest Windows accounts, Active Directory users, and external provider sign-ins have their own identity and access rules. The manager's lab ownership setting chooses a provisioning profile for a machine. It does not grant a Material VM Labs account or change access to these services.

First-account ownership and its registration checks do not apply to these surfaces. If Material VM Labs introduces a shared instance with its own accounts, the first registration must assign the owner atomically without a setup code. Later registration attempts must direct users to sign in and preserve the original owner.

## Related articles

- [Domain lab](domain-lab.md)
- [Guest Setup](guest-setup-app.md)
- [Offline documentation](offline-documentation.md)
