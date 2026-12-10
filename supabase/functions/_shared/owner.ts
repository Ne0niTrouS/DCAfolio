// Who may run the functions that write shared data.
//
// The price tables are shared by design (one owner, one set of prices), so a
// second account — possible whenever sign-up is open on the hosted project,
// which config.toml does not control — could otherwise write prices the owner
// reads. OWNER_USER_ID names the account(s) allowed; without it the functions
// refuse everyone rather than everyone signed in.

export type OwnerCheck = 'owner' | 'not-owner' | 'not-configured';

export function ownerCheck(userId: string, configured: string | undefined): OwnerCheck {
  const owners = (configured ?? '')
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter((id) => id !== '');
  if (owners.length === 0) return 'not-configured';
  return owners.includes(userId.toLowerCase()) ? 'owner' : 'not-owner';
}
