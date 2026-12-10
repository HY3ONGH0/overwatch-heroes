/* Admin settings.
 * ADMIN_PASSWORD_SHA256 is the SHA-256 hash of the admin password (default: "overwatch-admin").
 * Change it: run   printf '%s' 'your-new-password' | sha256sum   and paste the hash below.
 * Note: on a static site this only hides the admin screen. The real protection is that
 * changes go live only when someone with GitHub access commits data/heroes.json. */
window.HA_CONFIG = {
  ADMIN_PASSWORD_SHA256: 'c9bdeeda81e20911604e9b715c59c2dbab0a976d6a6696aa8ad20895b72b6f1f',
};
