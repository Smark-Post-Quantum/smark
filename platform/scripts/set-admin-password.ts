// Set the /admin password: asks for it without echoing and stores only its scrypt hash as ADMIN_PASSWORD_HASH
// in the env file (ENV_FILE, default .env.local). The password itself is never written or printed.
//   npm run admin-password                                    (local)
//   ENV_FILE=.env.production.local npm run admin-password     (then: deploy/deploy.sh --env to send it to the server)
import { createInterface } from "node:readline";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { hashPassword, verifyPassword } from "../lib/password.ts";

const FILE = process.env.ENV_FILE || ".env.local";

function ask(q: string): Promise<string> {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => { if (s.startsWith(q)) process.stdout.write(q); };
    rl.question(q, (a) => { rl.close(); process.stdout.write("\n"); done(a); });
  });
}

const pw = await ask("New admin password: ");
if (pw.length < 10) { console.error("Use at least 10 characters."); process.exit(1); }
if ((await ask("Again: ")) !== pw) { console.error("The two entries differ. Nothing changed."); process.exit(1); }

const hash = hashPassword(pw);
if (!verifyPassword(pw, hash)) throw new Error("hash self-check failed");
const env = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";
writeFileSync(FILE, /^ADMIN_PASSWORD_HASH=/m.test(env) ? env.replace(/^ADMIN_PASSWORD_HASH=.*$/m, `ADMIN_PASSWORD_HASH=${hash}`) : env.trimEnd() + (env ? "\n" : "") + `ADMIN_PASSWORD_HASH=${hash}\n`, { mode: 0o600 });
console.log(`Saved the password hash in ${FILE}. Restart the app to use it.`);
