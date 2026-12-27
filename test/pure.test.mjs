import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "oom-"));
async function load(name) {
  const outfile = join(dir, `${name}.mjs`);
  await build({ entryPoints: [`src/${name}.ts`], bundle: true, format: "esm", outfile, logLevel: "error" });
  return import(pathToFileURL(outfile).href);
}
const C = await load("cycle"), P = await load("payoff"), K = await load("categories");
const debt = (id, balance, rate, payment) => ({ id, name: id, balance, rate, payment });

test("a calendar month is the default", () => {
  C.setStartDay(1);
  assert.equal(C.cycleKey("2026-12-31"), "2026-12");
  assert.deepEqual(C.bounds("2026-02"), { start: "2026-02-01", end: "2026-02-28", days: 28 });
});
test("a month can start on another day, across new year", () => {
  C.setStartDay(10);
  assert.equal(C.cycleKey("2026-01-09"), "2025-12");
  assert.equal(C.cycleKey("2026-01-10"), "2026-01");
  assert.deepEqual(C.bounds("2025-12"), { start: "2025-12-10", end: "2026-01-09", days: 31 });
  assert.equal(C.dateInCycle("2025-12", 2), "2026-01-02");
  assert.equal(C.dateInCycle("2025-12", 31), "2025-12-31");
  assert.equal(C.dateInCycle("2026-01", 31), "2026-01-31");
  assert.deepEqual([C.pace("2025-12", "2026-01-09").daysLeft, C.pace("2025-12", "2026-01-09").fraction], [1, 1]);
  assert.equal(C.pace("2025-12", "2025-12-10").dayOfMonth, 1);
  C.setStartDay(1);
});
test("a bad start day falls back to 1", () => {
  for (const bad of [0, 29, "x", null]) { C.setStartDay(bad); assert.equal(C.getStartDay(), 1); }
});
test("instants become Israel days, in winter and summer", () => {
  assert.equal(C.dayOf("2026-01-14T22:30:00.000Z"), "2026-01-15");
  assert.equal(C.dayOf("2026-07-14T21:30:00.000Z"), "2026-07-15");
  assert.equal(C.dayOf("2026-07-14T20:30:00.000Z"), "2026-07-14");
});

test("no interest: 1,000 at 100 a month takes ten months", () => {
  const r = P.planPayoff([debt("a", 1000, 0, 100)], { strategy: "avalanche", extra: 0, start: "2026-01" });
  assert.equal(r.plan.months, 10);
  assert.equal(r.plan.debtFree, "2026-10");
  assert.equal(r.plan.totalInterest, 0);
});
test("matches the standard loan formula", () => {
  // 100,000 at 6% over 60 months is 1,933.28 a month
  const r = P.planPayoff([debt("a", 100000, 0.06, 1933.29)], { strategy: "avalanche", extra: 0, start: "2026-01" });
  assert.equal(r.plan.months, 60);
  assert.ok(Math.abs(r.plan.totalInterest - 15996.8) < 2, String(r.plan.totalInterest));
});
test("a cleared debt's payment rolls to the next one", () => {
  const r = P.planPayoff([debt("small", 300, 0, 100), debt("big", 1200, 0, 100)], { strategy: "snowball", extra: 0, start: "2026-01" });
  assert.equal(r.plan.months, 8);         // 1,500 / 200, rounded up
  assert.equal(r.baseline.months, 12);
  assert.equal(r.monthsSaved, 4);
});
test("avalanche goes for the rate, snowball for the size, and avalanche never costs more", () => {
  const debts = [debt("cheap-small", 2000, 0.03, 50), debt("dear-big", 9000, 0.18, 200)];
  const run = (strategy) => P.planPayoff(debts, { strategy, extra: 400, start: "2026-01" }).plan;
  const a = run("avalanche"), s = run("snowball");
  assert.equal(s.order[0].id, "cheap-small");
  assert.ok(a.totalInterest < s.totalInterest);
});
test("a debt that never shrinks says so, and extra money frees it", () => {
  const debts = [debt("overdraft", 10000, 0.12, 0)];
  const stuck = P.planPayoff(debts, { strategy: "avalanche", extra: 100, start: "2026-01" });
  assert.equal(stuck.plan.debtFree, null);
  assert.deepEqual(stuck.plan.stuck, ["overdraft"]);
  const free = P.planPayoff(debts, { strategy: "avalanche", extra: 1000, start: "2026-01" });
  assert.ok(free.plan.months > 10 && free.plan.months < 12);
  assert.equal(free.interestSaved, null); // the baseline never ends, so there is nothing honest to compare with
});
test("a boost counts once, in its month, and is waited for", () => {
  const r = P.planPayoff([debt("a", 5000, 0.12, 0)], { strategy: "avalanche", extra: 0, start: "2026-01", boosts: [{ month: "2026-06", amount: 6000 }] });
  assert.equal(r.plan.debtFree, "2026-06");
});
test("no debts means debt-free now; money is never lost or made", () => {
  assert.equal(P.planPayoff([], { strategy: "avalanche", extra: 0, start: "2026-01" }).plan.months, 0);
  const r = P.planPayoff([debt("a", 5000, 0, 130), debt("b", 777, 0, 90)], { strategy: "avalanche", extra: 33, start: "2026-01" }).plan;
  for (let i = 1; i < r.timeline.length - 1; i++) assert.equal(Math.round((r.timeline[i - 1].total - r.timeline[i].total) * 100), 25300);
});

test("short card names do not match inside other words", () => {
  assert.ok(K.ruleMatches("כאל חיוב חודשי", "כאל", true));
  assert.ok(!K.ruleMatches("מכאל כהן", "כאל", true));
  assert.ok(!K.ruleMatches("climax items", "max it", true));
  assert.ok(K.ruleMatches("MAX IT finance", "max it", true));
});

test("the invented family can be made on any day, with nothing in the future and every bill explained", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync } = await import("node:fs");
  const { demoSql } = await import("../demo/generate.mjs");
  const schema = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8");
  for (const day of ["2027-01-01", "2027-02-28", "2027-03-09", "2027-03-10", "2027-03-11", "2027-03-31", "2028-02-29"]) {
    const db = new DatabaseSync(":memory:");
    db.exec(schema);
    db.exec(demoSql(new Date(`${day}T10:00:00Z`)));
    const one = (sql) => Object.values(db.prepare(sql).get())[0];
    assert.equal(one(`SELECT COUNT(*) FROM transactions WHERE date > '${day}'`), 0, day);
    assert.equal(one("SELECT COUNT(*) FROM transactions WHERE exclude_reason = 'card_bill'"), one("SELECT COUNT(*) FROM recon_links"), day);
    assert.ok(one("SELECT COUNT(DISTINCT month) FROM transactions") >= 11, day);
    db.close();
  }
});
