import { readdirSync, readFileSync } from "fs";
import { join, resolve } from "path";
import { describe, expect, it } from "vitest";

// 2026-12-24 (CHYBY #16): the write policies of the bucket project-images and of the tables
// projects, partner_logos and testimonials let in every `authenticated` user. Since the portal
// that is every client (and anyone who signs up), so any of them could change myve.media. This
// replays the migrations in order and looks at the policies that are left: being logged in is
// never enough to write.

const dir = resolve(__dirname, "../../supabase/migrations");
const migrations = readdirSync(dir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(join(dir, name), "utf8").replace(/--.*$/gm, ""));

type Policy = { table: string; name: string; command: string; body: string };
const key = (policy: Pick<Policy, "table" | "name">) => `${policy.table}: ${policy.name}`;

function replay(start: Policy[] = []): Policy[] {
  const live = new Map(start.map((policy) => [key(policy), policy]));
  const statement =
    /\b(create|drop)\s+policy\s+(?:if\s+exists\s+)?("[^"]+"|\w+)\s+on\s+([\w.]+)([^;]*);/gi;
  for (const sql of migrations) {
    for (const [, verb, quoted, on, body] of sql.matchAll(statement)) {
      const name = quoted.replace(/"/g, "");
      const table = on.includes(".") ? on : `public.${on}`;
      if (verb.toLowerCase() === "drop") live.delete(key({ table, name }));
      else
        live.set(key({ table, name }), {
          table,
          name,
          body,
          command: /\bfor\s+(\w+)/i.exec(body)?.[1].toLowerCase() ?? "all",
        });
    }
  }
  return [...live.values()];
}

const writes = (policies: Policy[]) => policies.filter((policy) => policy.command !== "select");
/** Write policies that never ask who the user is. */
const openToAnyLogin = (policies: Policy[]) =>
  writes(policies)
    .filter((policy) => !/\bto\s+service_role\b/i.test(policy.body))
    .filter((policy) => !/portal_is_admin\(\)|portal_my_client_id\(\)|auth\.uid\(\)/.test(policy.body))
    .map(key);

// What production really had: made by hand, under other names than in the first migration.
const handMade: Policy[] = ["upload to", "update", "delete"].map((verb) => ({
  table: "storage.objects",
  name: `Authenticated ${verb} project-images`,
  command: verb === "upload to" ? "insert" : verb,
  body: "to authenticated (bucket_id = 'project-images')",
}));

describe("RLS write policies", () => {
  it("reads the migrations", () => {
    expect(writes(replay()).length).toBeGreaterThan(10);
  });

  it("nothing is writable by just any logged-in user", () => {
    expect(openToAnyLogin(replay())).toEqual([]);
  });

  it("the hand-made production policies are dropped too", () => {
    expect(openToAnyLogin(replay(handMade))).toEqual([]);
  });

  it("project-images: insert, update and delete are for the portal admin only", () => {
    const own = writes(replay(handMade)).filter((policy) => policy.body.includes("'project-images'"));
    expect(own.map((policy) => policy.command).sort()).toEqual(["delete", "insert", "update"]);
    for (const policy of own) {
      const conditions = policy.body.match(/bucket_id = 'project-images'/g) ?? [];
      const guards = policy.body.match(/and public\.portal_is_admin\(\)/g) ?? [];
      expect(guards.length, policy.name).toBe(conditions.length);
    }
  });

  it.each(["projects", "partner_logos", "testimonials"])("%s: only the portal admin writes", (table) => {
    const own = writes(replay()).filter((policy) => policy.table === `public.${table}`);
    expect(own.map((policy) => policy.command).sort()).toEqual(["delete", "insert", "update"]);
    for (const policy of own) {
      const conditions = policy.body.match(/\b(using|with check)\s*\(/gi) ?? [];
      const guards = policy.body.match(/\b(using|with check)\s*\(public\.portal_is_admin\(\)\)/gi) ?? [];
      expect(guards.length, policy.name).toBe(conditions.length);
    }
  });

  it("project-images stays readable by the public", () => {
    const reads = replay().filter(
      (policy) => policy.command === "select" && policy.body.includes("'project-images'"),
    );
    expect(reads).toHaveLength(1);
    expect(reads[0].body).not.toMatch(/portal_|to authenticated/i);
  });
});
