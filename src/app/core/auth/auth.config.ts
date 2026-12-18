/**
 * Login for the owner. Only a salted PBKDF2-SHA256 hash of the password is stored here — never the password.
 * To change the password: run `node scripts/hash-password.mjs "<new password>"` and paste the output below.
 */
export const AUTH_CONFIG = {
  email: 'benzed.me@gmail.com',
  salt: 'lwyZre0MN+yf+dhbD8gYlQ==',
  iterations: 310000,
  hash: 'xb9j5xjuG4C+QuQjzjL4t6RowGO/nGMlKDh1u2pnDf8=',
} as const;
