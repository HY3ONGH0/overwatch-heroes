/* Admin settings.
 * ADMIN_PASSWORD_SHA256 is the SHA-256 hash of the admin password (set by the site owner).
 * Change it: run   printf '%s' 'your-new-password' | sha256sum   and paste the hash below.
 * Note: on a static site this only hides the admin screen. The real protection is that
 * changes go live only when someone with GitHub access commits data/heroes.json. */
window.HA_CONFIG = {
  ADMIN_PASSWORD_SHA256: 'a8fdface05e057db8b33f727613c659fcb35e906ae69deeec2ac6e676198e084',
};
