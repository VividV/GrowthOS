import { afterAll, describe, expect, it } from "vitest";
import { as, closeDb, createUser, expectCode, newWorkspace, rpc, sql } from "./helpers.mjs";

afterAll(closeDb);

async function anonymousVisitor(daysOld) {
  const [u] = await sql(
    `insert into auth.users (is_anonymous, created_at) values (true, now() - make_interval(days => $1)) returning id`,
    [daysOld],
  );
  const user = { id: u.id, email: null };
  const org = await rpc(user, "create_demo_workspace", {});
  return { user, org };
}

const count = async (table, org) => Number((await sql(`select count(*) from ${table} where organization_id = $1`, [org]))[0].count);

describe("demo cleanup", () => {
  it("removes old anonymous visitors and every record of their demo workspace", async () => {
    const old = await anonymousVisitor(10);
    const recent = await anonymousVisitor(1);
    expect(await count("orders", old.org)).toBeGreaterThan(20);

    const result = await rpc("service", "cleanup_demo_workspaces", { p_older_than: "7 days" });
    expect(result.anonymous_users).toBeGreaterThanOrEqual(1);
    expect(result.demo_workspaces).toBeGreaterThanOrEqual(1);

    expect(await sql(`select 1 from auth.users where id = $1`, [old.user.id])).toEqual([]);
    expect(await sql(`select 1 from organizations where id = $1`, [old.org])).toEqual([]);
    for (const t of ["customers", "products", "product_variants", "orders", "order_items", "payments", "inventory_movements", "expenses", "follow_up_tasks"]) {
      expect(await count(t, old.org)).toBe(0);
    }
    // a recent visitor is kept
    expect(await sql(`select 1 from organizations where id = $1`, [recent.org])).toHaveLength(1);
  });

  it("never touches real workspaces or registered users' demos", async () => {
    const real = await newWorkspace("Real", "Real Biz");
    await sql(`update auth.users set created_at = now() - interval '90 days' where id = $1`, [real.user.id]);
    const demoOfRealUser = await rpc(real.user, "create_demo_workspace", {});
    await rpc("service", "cleanup_demo_workspaces", { p_older_than: "0 days" });
    expect(await sql(`select 1 from organizations where id = $1`, [real.org])).toHaveLength(1);
    expect(await sql(`select 1 from organizations where id = $1`, [demoOfRealUser])).toHaveLength(1);
    expect(await sql(`select 1 from auth.users where id = $1`, [real.user.id])).toHaveLength(1);
  });

  it("a visitor who converted to a real account keeps their data", async () => {
    const v = await anonymousVisitor(30);
    await sql(`update auth.users set is_anonymous = false, email = $2 where id = $1`, [v.user.id, `converted.${Date.now()}@test.local`]);
    await rpc("service", "cleanup_demo_workspaces", { p_older_than: "7 days" });
    expect(await sql(`select 1 from organizations where id = $1`, [v.org])).toHaveLength(1);
  });

  it("is service-role only, and purge refuses real workspaces", async () => {
    const u = await createUser("Nosy");
    await expect(as(u, (q) => q(`select public.cleanup_demo_workspaces()`))).rejects.toThrow(/permission denied/);
    const real = await newWorkspace("Other", "Other Biz");
    await expectCode(as("service", (q) => q(`select app.purge_demo_workspace($1)`, [real.org])), "GO403");
  });
});
