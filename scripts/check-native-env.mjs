// Fails the native build when the portal bundle has no Supabase address baked in.
// Why (CHYBY.md #9, 2026-12-08): Android 1.5 (6) went to Google Play built in a
// worktree without .env / .env.local. Vite inlined `undefined` for
// VITE_SUPABASE_URL, `new URL(undefined)` threw at module load and every user got
// a blank screen. Nothing failed during the build, so this check makes it fail.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "dist-native", "assets");
const js = readdirSync(dir).filter((f) => f.endsWith(".js"));
const text = js.map((f) => readFileSync(join(dir, f), "utf8")).join("\n");

const problems = [];
if (!/https:\/\/[a-z0-9]{10,}\.supabase\.co/.test(text)) problems.push("no https://<ref>.supabase.co address in the bundle");
if (text.includes('"undefined/functions/v1"') || text.includes("`undefined/functions/v1`")) problems.push("functions URL is built from undefined");

if (problems.length) {
  console.error("check-native-env: FAILED - " + problems.join("; "));
  console.error("Copy .env and .env.local into this checkout (or set VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY) and build again.");
  process.exit(1);
}
console.log(`check-native-env: ok (${js.length} js files, Supabase address present)`);
