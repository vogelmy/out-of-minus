/**
 * Tools the chat box can call. Read tools answer questions; write tools change
 * budgets, debts and rules. Nothing here can move money — the bank connection is
 * read-only scraping, so the worst case is a wrong number on the dashboard.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { checkPurchase, findDuplicates, getDayPattern } from "./advice";
import { cycleKey } from "./cycle";
import { getDebts, getPayoff } from "./debts";
import { findRecurring } from "./forecast";
import type { Env } from "./env";
import type { Settings } from "./settings";

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "search_transactions",
    description:
      "Search the family's transactions. Use for questions like 'what did we spend at the supermarket', " +
      "'show big purchases last month', or to check a specific merchant. Returns matching transactions.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to look for in the description (merchant name etc.)" },
        category: { type: "string", description: "Exact English category, e.g. 'Groceries'" },
        month: { type: "string", description: "Month as YYYY-MM. Omit for all months." },
        min_amount: { type: "number", description: "Only transactions at or above this size (absolute value)" },
        limit: { type: "number", description: "Max rows, default 25" },
      },
    },
  },
  {
    name: "get_recurring_charges",
    description:
      "List recurring/subscription charges detected from history — standing orders, memberships, " +
      "monthly donations. Use for 'what subscriptions do we pay', 'what's coming up'.",
    input_schema: {
      type: "object",
      properties: { min_months: { type: "number", description: "Minimum distinct months seen, default 3" } },
    },
  },
  {
    name: "set_budget",
    description:
      "Create or change the monthly spending limit for a category. Use when asked to raise, lower or add a budget.",
    input_schema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Exact English category name, e.g. 'Groceries'" },
        monthly_limit: { type: "number", description: "New monthly limit in shekels" },
      },
      required: ["category", "monthly_limit"],
    },
  },
  {
    name: "delete_budget",
    description: "Remove the budget for a category entirely.",
    input_schema: {
      type: "object",
      properties: { category: { type: "string" } },
      required: ["category"],
    },
  },
  {
    name: "update_debt",
    description:
      "Update a loan / mortgage / overdraft record — for example after paying some off, or to record " +
      "an interest rate. Call list_debts first if you don't know the id.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Debt id, as shown by list_debts" },
        balance: { type: "number" },
        monthly_payment: { type: "number" },
        payments_left: { type: "number" },
        rate: { type: "number", description: "Annual rate as a decimal, 0.075 = 7.5%" },
        note: { type: "string" },
      },
      required: ["id"],
    },
  },
  {
    name: "list_debts",
    description: "List all debts with their ids, balances and payments. Use before updating one.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "debt_free_date",
    description:
      "Work out when the household is debt-free, in what order the debts clear, and what it saves compared with doing nothing. " +
      "Use for 'when will we be out of debt' and 'what if we paid 500 more a month'.",
    input_schema: {
      type: "object",
      properties: {
        extra: { type: "number", description: "Extra shekels a month on top of the normal payments. Omit to use the saved plan." },
        strategy: { type: "string", enum: ["avalanche", "snowball"], description: "avalanche = highest interest first, snowball = smallest balance first" },
      },
    },
  },
  {
    name: "add_exclusion_rule",
    description:
      "Teach the dashboard to stop counting a kind of transaction as spending — e.g. a transfer to our " +
      "own account, or a credit-card bill. Matches any description containing the pattern. " +
      "Applies to what is already stored and to every future sync.",
    input_schema: {
      type: "object",
      properties: {
        pattern: { type: "string", description: "Text that appears in the description" },
        reason: { type: "string", description: "One of: card_bill, internal_transfer, loan_draw, other" },
      },
      required: ["pattern"],
    },
  },
  {
    name: "can_i_afford",
    description:
      "Check whether a purchase is affordable right now. Weighs what is left in the budget against " +
      "the regular charges still due before month end. Use whenever they ask 'can I buy', " +
      "'can we afford', or 'should I spend'.",
    input_schema: {
      type: "object",
      properties: {
        amount: { type: "number", description: "Price in shekels" },
        category: { type: "string", description: "Category it would come out of, if known" },
      },
      required: ["amount"],
    },
  },
  {
    name: "find_duplicate_charges",
    description:
      "Look for subscriptions billed twice in a month, or two merchants charging the same amount " +
      "monthly (often the same service paid for twice). Use for 'am I paying for anything twice'.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "spending_by_day_of_week",
    description:
      "Which days of the week the money goes. Use for 'when do we overspend' or 'what is our worst day'.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "spending_by_month",
    description:
      "Total spending per month, optionally for one category. Use for trends: 'are we spending more than usual', " +
      "'how does this month compare'.",
    input_schema: {
      type: "object",
      properties: {
        category: { type: "string" },
        months: { type: "number", description: "How many months back, default 6" },
      },
    },
  },
];

/** Tools that change something. The demo never offers them. */
export const WRITE_TOOLS = ["set_budget", "delete_budget", "update_debt", "add_exclusion_rule"];

const money = (n: number) => "₪" + Math.round(n).toLocaleString("en-US");

/** What a suggested change would do, in plain words, for the button. Throws if it makes no sense. */
export async function describeChange(name: string, input: any, env: Env): Promise<string> {
  const num = (v: unknown) => { const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error("invalid number"); return n; };
  const word = (v: unknown) => { const s = String(v ?? "").trim(); if (!s) throw new Error("something is missing"); return s.slice(0, 80); };
  if (name === "set_budget") return `Set the budget for ${word(input.category)} to ${money(num(input.monthly_limit))} a month`;
  if (name === "delete_budget") return `Remove the budget for ${word(input.category)}`;
  if (name === "add_exclusion_rule") return `Stop counting every transaction that contains "${word(input.pattern)}" as spending`;
  if (name !== "update_debt") throw new Error("not a change");
  const cur = (await env.DB.prepare(`SELECT name FROM debts WHERE id = ?1`).bind(word(input.id)).first()) as any;
  if (!cur) throw new Error("No debt with that id. Use list_debts.");
  const parts = [
    input.balance !== undefined && `balance ${money(num(input.balance))}`, input.monthly_payment !== undefined && `${money(num(input.monthly_payment))} a month`,
    input.payments_left !== undefined && `${num(input.payments_left)} payments left`, input.rate !== undefined && `${(num(input.rate) * 100).toFixed(1)}% a year`, input.note !== undefined && `note "${String(input.note).slice(0, 80)}"`,
  ].filter(Boolean);
  if (!parts.length) throw new Error("nothing to change");
  return `Update ${cur.name}: ${parts.join(", ")}`;
}

export async function runTool(
  name: string,
  input: any,
  env: Env,
  settings: Settings
): Promise<{ result: string; changed: boolean }> {
  const db = env.DB;
  switch (name) {
    case "search_transactions": {
      const where = ["excluded = 0"];
      const binds: any[] = [];
      if (input.query) { binds.push("%" + input.query + "%"); where.push("description LIKE ?" + binds.length); }
      if (input.category) { binds.push(input.category); where.push("category = ?" + binds.length); }
      if (input.month) { binds.push(input.month); where.push("month = ?" + binds.length); }
      if (input.min_amount) { binds.push(Math.abs(input.min_amount)); where.push("ABS(amount) >= ?" + binds.length); }
      binds.push(Math.min(input.limit ?? 25, 100));
      const rows = await db
        .prepare(
          `SELECT date, description, amount, category FROM transactions
           WHERE ${where.join(" AND ")} ORDER BY date DESC LIMIT ?${binds.length}`
        )
        .bind(...binds)
        .all();
      const list = (rows.results ?? []) as any[];
      if (!list.length) return { result: "No matching transactions.", changed: false };
      const total = list.reduce((s, r) => s + (r.amount < 0 ? -r.amount : 0), 0);
      return {
        result:
          `${list.length} transactions, ${money(total)} total outgoing:\n` +
          list.map((r) => `${r.date.slice(0, 10)} ${r.description} ${money(r.amount)} [${r.category}]`).join("\n"),
        changed: false,
      };
    }

    case "get_recurring_charges": {
      const minMonths = input.min_months ?? 3;
      const list = (await findRecurring(env)).filter((r) => !r.income && r.months >= minMonths).sort((x, y) => y.amount - x.amount);
      if (!list.length) return { result: "No recurring charges detected yet.", changed: false };
      return {
        result:
          `${list.length} recurring charges, about ${money(list.reduce((t, r) => t + r.amount, 0))}/month:\n` +
          list.map((r) => `${r.description}: ${money(r.amount)}, around day ${Math.round(r.day)} (last ${r.lastDate})`).join("\n"),
        changed: false,
      };
    }

    case "set_budget": {
      const cat = String(input.category).trim();
      const lim = Number(input.monthly_limit);
      if (!cat || !Number.isFinite(lim) || lim < 0) return { result: "Invalid category or limit.", changed: false };
      await db
        .prepare(
          `INSERT INTO budgets (category, monthly_limit) VALUES (?1, ?2)
           ON CONFLICT(category) DO UPDATE SET monthly_limit = excluded.monthly_limit`
        )
        .bind(cat, lim)
        .run();
      return { result: `Budget for ${cat} set to ${money(lim)} per month.`, changed: true };
    }

    case "delete_budget": {
      const cat = String(input.category).trim();
      const r = await db.prepare(`DELETE FROM budgets WHERE category = ?1`).bind(cat).run();
      const n = (r.meta as any)?.changes ?? 0;
      return {
        result: n ? `Removed the budget for ${cat}.` : `No budget found for ${cat}.`,
        changed: n > 0,
      };
    }

    case "list_debts": {
      const list = await getDebts(db, settings);
      if (!list.length) return { result: "No debts recorded.", changed: false };
      return {
        result: list
          .map(
            (d) =>
              `${d.id} | ${d.name} [${d.kind}] balance ${money(d.balance)}, ${money(d.monthly_payment)}/mo` +
              (d.payments_left ? `, ${d.payments_left} left` : "") +
              (d.rate != null ? `, ${(d.rate * 100).toFixed(1)}%` : "")
          )
          .join("\n"),
        changed: false,
      };
    }

    case "debt_free_date": {
      const p = await getPayoff(db, settings, { extra: input.extra === undefined ? undefined : Math.max(0, Number(input.extra) || 0), strategy: input.strategy });
      const lines = [
        p.plan.debtFree
          ? `Debt-free in ${p.plan.debtFree} (${p.plan.months} months), paying ${money(p.extra)} extra a month, ${p.strategy}. Interest until then: ${money(p.plan.totalInterest)}.`
          : `At this pace the debts never clear. Still open: ${p.plan.stuck.join(", ")}.`,
        p.interestSaved !== null ? `Compared with normal payments only: ${p.monthsSaved} months sooner, ${money(p.interestSaved)} less interest.` : "",
        `Order: ${p.plan.order.map((o) => `${o.name} (${o.month})`).join(", ")}`,
        p.usual ? `Usual month: ${money(p.usual.income)} in, ${money(p.usual.spent)} out.` : "",
        ...p.warnings.map((w) =>
          w.code === "losing" ? `WARNING: a usual month loses ${money(w.amount!)}, so this date is not real until that stops.`
          : w.code === "extra_too_big" ? `WARNING: a usual month only leaves ${money(w.amount!)}, less than the extra in this plan.`
          : w.code === "no_rate" ? `No interest rate is set for: ${w.names!.join(", ")} (counted as 0%).`
          : `The overdraft rate is an assumption (${w.amount}%). It can be set in Settings.`),
      ];
      return { result: lines.filter(Boolean).join("\n"), changed: false };
    }

    case "update_debt": {
      const id = String(input.id).trim();
      const cur = await db.prepare(`SELECT * FROM debts WHERE id = ?1`).bind(id).first();
      if (!cur) return { result: `No debt with id '${id}'. Use list_debts to see the ids.`, changed: false };
      const next = {
        balance: input.balance ?? (cur as any).balance,
        monthly_payment: input.monthly_payment ?? (cur as any).monthly_payment,
        payments_left: input.payments_left ?? (cur as any).payments_left,
        rate: input.rate ?? (cur as any).rate,
        note: input.note ?? (cur as any).note,
      };
      await db
        .prepare(
          `UPDATE debts SET balance=?2, monthly_payment=?3, payments_left=?4, rate=?5, note=?6, updated_at=?7
           WHERE id=?1`
        )
        .bind(id, next.balance, next.monthly_payment, next.payments_left, next.rate, next.note,
              new Date().toISOString())
        .run();
      return {
        result: `Updated ${(cur as any).name}: balance ${money(next.balance)}, ${money(next.monthly_payment)}/mo.`,
        changed: true,
      };
    }

    case "add_exclusion_rule": {
      const pattern = String(input.pattern).trim();
      if (pattern.length < 3) return { result: "Pattern too short — it would match too much.", changed: false };
      await db
        .prepare(`INSERT INTO exclusion_rules (pattern, reason, whole_word) VALUES (?1, ?2, 0)`)
        .bind(pattern, input.reason ?? "other")
        .run();
      // Apply to what's already stored, not just future syncs
      const upd = await db
        .prepare(
          `UPDATE transactions SET excluded = 1, exclude_reason = ?2
           WHERE excluded = 0 AND description LIKE '%' || ?1 || '%'`
        )
        .bind(pattern, input.reason ?? "other")
        .run();
      const n = (upd.meta as any)?.changes ?? 0;
      return {
        result: `Rule added — anything containing "${pattern}" no longer counts as spending. ${n} existing transactions reclassified.`,
        changed: true,
      };
    }

    case "spending_by_month": {
      const months = Math.min(input.months ?? 6, 24);
      const binds: any[] = [];
      let catClause = "";
      if (input.category) { binds.push(input.category); catClause = `AND category = ?${binds.length}`; }
      const rows = await db
        .prepare(
          `SELECT month, SUM(-amount) AS spent, COUNT(*) AS n
           FROM transactions WHERE excluded = 0 AND amount < 0 ${catClause}
           GROUP BY month ORDER BY month DESC LIMIT ${months}`
        )
        .bind(...binds)
        .all();
      const list = (rows.results ?? []) as any[];
      if (!list.length) return { result: "No spending data.", changed: false };
      const label = input.category ? ` on ${input.category}` : "";
      const avg = list.reduce((s, r) => s + r.spent, 0) / list.length;
      return {
        result:
          `Monthly spending${label} (avg ${money(avg)}):\n` +
          list.map((r) => `${r.month}: ${money(r.spent)} (${r.n} transactions)`).join("\n"),
        changed: false,
      };
    }

    case "can_i_afford": {
      const r = await checkPurchase(env, Number(input.amount), input.category);
      return {
        result:
          `Verdict: ${r.verdict}. ${r.reason} ` +
          `Budget left ${money(r.budgetLeft)}, still committed ${money(r.committedTotal)}, ` +
          `${r.daysLeft} days left in the month.`,
        changed: false,
      };
    }

    case "find_duplicate_charges": {
      const d = await findDuplicates(env);
      const parts: string[] = [];
      for (const r of d.repeats)
        parts.push(`${r.description}: billed twice in ${r.months} months at ${money(r.avg_amt)} — up to ${money(r.annualWaste)}/yr`);
      for (const t2 of d.twins)
        parts.push(`${t2.merchants.join(" and ")} each charge ${money(t2.amount)} monthly — ${money(t2.annualWaste)}/yr if duplicated`);
      return { result: parts.length ? parts.join("\n") : "No duplicate charges found.", changed: false };
    }

    case "spending_by_day_of_week": {
      const d = await getDayPattern(env, cycleKey());
      return {
        result:
          `Last 3 months by day (average day ${money(d.average)}):\n` +
          d.days.map((x) => `${x.name}: ${money(x.spent)} over ${x.n} payments`).join("\n") +
          `\nMost expensive: ${d.worst.name}. Cheapest: ${d.best.name}.`,
        changed: false,
      };
    }

    default:
      return { result: `Unknown tool ${name}`, changed: false };
  }
}
