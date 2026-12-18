// Usage: node scripts/hash-password.mjs "new password"
// Prints salt / iterations / hash to paste into src/app/core/auth/auth.config.ts
import { pbkdf2Sync, randomBytes } from 'node:crypto';
const password = process.argv[2];
if (!password) {
  console.error('Usage: node scripts/hash-password.mjs "new password"');
  process.exit(1);
}
const salt = randomBytes(16);
const iterations = 310000;
const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
console.log(`  salt: '${salt.toString('base64')}',\n  iterations: ${iterations},\n  hash: '${hash.toString('base64')}',`);
