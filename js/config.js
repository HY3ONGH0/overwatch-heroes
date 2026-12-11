/* Admin settings.
 * ADMIN_PASSWORD_SHA256 is the SHA-256 hash of the admin password (set by the site owner).
 * Change it: run   printf '%s' 'your-new-password' | sha256sum   and paste the hash below.
 * Note: on a static site this only hides the admin screen. The real protection is that
 * changes go live only when someone with GitHub access commits data/heroes.json. */
window.HA_CONFIG = {
  ADMIN_PASSWORD_SHA256: '99468e6d0662c2ef6d74c7aa810a5e36141a0747233a9e2a340d25f8ab6093df',
};
