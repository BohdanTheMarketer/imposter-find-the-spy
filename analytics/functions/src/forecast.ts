// Щопонеділка в Telegram: підсумок минулого тижня і прогноз net на поточний.
// Тиждень — пн–нд UTC (таймзона дашборду Adapty), гроші — net після VAT і комісії Apple (mart.payments / mart.renewals_due).
//   прогноз = вже оплачені періоди, що закінчуються цього тижня
//           + ще не оплачені з auto-renew × історична частка оплат (за 30 днів, зі згладжуванням)
// Прогноз пишемо в raw.forecast_weekly, наступного понеділка порівнюємо з фактом.
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { BigQuery } from "@google-cloud/bigquery";
import { adsHeaders, adsReport } from "./apple";
import { WEEKLY_URL } from "./weekly";
import { MONTHLY_URL } from "./monthly";

const TZ = "Europe/Kiev";
const botToken = defineSecret("TELEGRAM_BOT_TOKEN");
const chatId = defineSecret("TELEGRAM_CHAT_ID");
const adsKey = defineSecret("APPLE_ADS_PRIVATE_KEY");

// Apple Ads виставляє рахунок з українським ПДВ — справжня ціна трафіку = spend × (1 + VAT).
const ADS_VAT = 0.2;

const bq = new BigQuery();

// Поки власних даних мало, частка оплат тягнеться до цих значень (вага — PRIOR_WEIGHT періодів).
const PRIOR = { trial: 0.85, renewal: 0.9 };
const PRIOR_WEIGHT = 10;

// Періоди, що закінчуються між @from і @to (дні UTC включно): оплачено / чекаємо / відвалились.
const DUE_SQL = `
WITH due AS (
  SELECT * FROM mart.renewals_due WHERE DATE(due_at, 'UTC') BETWEEN DATE(@from) AND DATE(@to)
),
hist AS (
  SELECT kind,
    COUNTIF(state IN ('paid', 'paid_late')) AS ok,
    COUNTIF(state IN ('paid', 'paid_late', 'billing_retry', 'lapsed')) AS n
  FROM mart.renewals_due
  WHERE due_at < CURRENT_TIMESTAMP()
    AND due_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
    AND NOT STARTS_WITH(transaction_id, 'prev:')
  GROUP BY kind
)
SELECT
  k AS kind,
  COUNT(due.kind)                                          AS total,
  COUNTIF(due.state IN ('paid', 'paid_late'))              AS paid,
  IFNULL(SUM(due.paid_net_usd), 0)                         AS paid_usd,
  COUNTIF(due.state = 'pending')                           AS pending,
  IFNULL(SUM(IF(due.state = 'pending', due.expected_net_usd, 0)), 0) AS pending_usd,
  COUNTIF(due.state = 'billing_retry')                     AS billing_retry,
  COUNTIF(due.state IN ('cancelled', 'lapsed'))            AS cancelled,
  ANY_VALUE(hist.ok) AS hist_ok, ANY_VALUE(hist.n) AS hist_n
FROM UNNEST(['trial', 'renewal']) AS k
LEFT JOIN due  ON due.kind = k
LEFT JOIN hist ON hist.kind = k
GROUP BY k`;

// Гроші двох минулих тижнів за типом платежу. first_payment — trial → sub або покупка без trial.
const REVENUE_SQL = `
SELECT IF(pay_date >= DATE(@w1), 'w1', 'w2') AS wk, kind, COUNT(*) AS n, SUM(net_usd) AS net
FROM mart.payments
WHERE pay_date BETWEEN DATE(@w2) AND DATE(@w1e)
GROUP BY 1, 2`;

// Органіка і база. ASC приходить із затримкою і може мати дірки — asc_days показує, скільки днів є.
const BASE_SQL = `
SELECT
  (SELECT COUNT(*) FROM mart.trials WHERE trial_date BETWEEN DATE(@w1) AND DATE(@w1e)) AS trials1,
  (SELECT COUNT(*) FROM mart.trials WHERE trial_date BETWEEN DATE(@w2) AND DATE(@w2e)) AS trials2,
  (SELECT COUNT(*) FROM mart.trials t JOIN mart.users u USING (user_id)
    WHERE u.is_apple_ads AND t.trial_date BETWEEN DATE(@w1) AND DATE(@w1e)) AS trials1_asa,
  (SELECT IFNULL(SUM(first_downloads), 0) FROM mart.installs_daily WHERE date BETWEEN DATE(@w1) AND DATE(@w1e)) AS installs1,
  (SELECT IFNULL(SUM(first_downloads), 0) FROM mart.installs_daily WHERE date BETWEEN DATE(@w2) AND DATE(@w2e)) AS installs2,
  (SELECT COUNT(DISTINCT event_date) FROM raw.asc_sales_daily WHERE event_date BETWEEN DATE(@w1) AND DATE(@w1e)) AS asc_days1,
  (SELECT COUNT(DISTINCT event_date) FROM raw.asc_sales_daily WHERE event_date BETWEEN DATE(@w2) AND DATE(@w2e)) AS asc_days2,
  (SELECT COUNTIF(status = 'active') FROM mart.subscriptions)                   AS active,
  (SELECT COUNTIF(status = 'active' AND will_renew) FROM mart.subscriptions)    AS active_renew,
  (SELECT COUNTIF(status = 'billing_retry') FROM mart.subscriptions)            AS billing_retry`;

const PREV_SQL = `
SELECT * FROM raw.forecast_weekly WHERE week_start = DATE(@w1)
QUALIFY ROW_NUMBER() OVER (ORDER BY created_at DESC) = 1`;

type DueRow = {
  kind: "trial" | "renewal";
  total: number; paid: number; paid_usd: number;
  pending: number; pending_usd: number;
  billing_retry: number; cancelled: number;
  hist_ok: number | null; hist_n: number | null;
};
type RevRow = { wk: "w1" | "w2"; kind: "first_payment" | "renewal" | "refund"; n: number; net: number };
type BaseRow = {
  trials1: number; trials2: number; trials1_asa: number; installs1: number; installs2: number;
  asc_days1: number; asc_days2: number; active: number; active_renew: number; billing_retry: number;
};
type PrevRow = { forecast_usd: number; already_usd: number; active_subs: number | null };

const usd = (v: number) => `$${v.toFixed(2)}`;
const round2 = (v: number) => Math.round(v * 100) / 100;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const delta = (cur: number, prev: number) => {
  if (!prev) return "";
  const d = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  return ` (${d >= 0 ? "+" : ""}${d}% до тижня раніше)`;
};
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400e3).toISOString().slice(0, 10);
const mondayOf = (d: string) => addDays(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));
const ddmm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const span = (from: string) => `${ddmm(from)}–${ddmm(addDays(from, 6))}`;

const KIND_LABEL = { trial: "Тріали → підписка", renewal: "Продовження" };

/** Тижні: w0 — поточний (UTC), w1 — минулий, w2 — позаминулий; *e — неділя тижня. */
export function weeks(now = new Date()) {
  const w0 = mondayOf(now.toISOString().slice(0, 10));
  const w1 = addDays(w0, -7), w2 = addDays(w0, -14);
  return { w0, w0e: addDays(w0, 6), w1, w1e: addDays(w0, -1), w2, w2e: addDays(w1, -1) };
}

// Spend усіх кампаній за дні UTC, USD без VAT. Напряму з API — свіжіше, ніж raw.apple_ads_keyword_daily.
async function adsSpend(from: string, to: string): Promise<number> {
  const rows = await adsReport(await adsHeaders(adsKey.value()), "campaigns", from, to);
  return rows.flatMap((r) => r.granularity ?? []).reduce((s, g) => s + Number(g.localSpend?.amount ?? 0), 0);
}

function revenueBlock(rev: RevRow[], w: ReturnType<typeof weeks>) {
  const get = (wk: RevRow["wk"], kind: RevRow["kind"]) => rev.find((r) => r.wk === wk && r.kind === kind);
  const total = (wk: RevRow["wk"]) => rev.filter((r) => r.wk === wk).reduce((s, r) => s + r.net, 0);
  const t1 = total("w1"), t2 = total("w2");
  const lines = [`<b>💰 Revenue ${span(w.w1)}: ${usd(t1)} net</b>${delta(t1, t2)}`];
  const first = get("w1", "first_payment"), ren = get("w1", "renewal"), ref = get("w1", "refund");
  if (first) lines.push(`🧪 перші оплати (trial → sub і без trial): ${first.n} — ${usd(first.net)}`);
  if (ren) lines.push(`🔄 продовження: ${ren.n} — ${usd(ren.net)}`);
  if (ref) lines.push(`↩️ refund: ${ref.n} — −${usd(Math.abs(ref.net))}`);
  if (!first && !ren && !ref) lines.push("Оплат не було");
  return lines;
}

function reviewBlock(prev: PrevRow | undefined, fact: number) {
  if (!prev) return [];
  const diff = fact - prev.forecast_usd;
  const head = `<b>🔍 Прогноз минулого тижня ${usd(prev.forecast_usd)} → факт ${usd(fact)}</b>`;
  if (Math.abs(diff) < Math.max(1, prev.forecast_usd * 0.05)) return [`${head} — справдився 🎯`];
  return [`${head} (${diff >= 0 ? "+" : "−"}${usd(Math.abs(diff))})`];
}

function retentionBlock(due: Record<DueRow["kind"], DueRow>, w: ReturnType<typeof weeks>) {
  const lines = [`<b>📉 Що сталося з періодами, що закінчились ${span(w.w1)}</b>`];
  for (const k of ["trial", "renewal"] as const) {
    const r = due[k];
    if (!r.total) { lines.push(`${KIND_LABEL[k]}: нікого`); continue; }
    const parts = [`оплатили ${r.paid} (${pct(r.paid, r.total)})`];
    if (r.cancelled) parts.push(`скасували ${r.cancelled}`);
    if (r.billing_retry) parts.push(`billing retry ${r.billing_retry}`);
    if (r.pending) parts.push(`ще чекаємо ${r.pending}`);
    lines.push(`${KIND_LABEL[k]}: ${r.total} — ${parts.join(", ")}`);
  }
  return lines;
}

function forecastBlock(due: Record<DueRow["kind"], DueRow>, rate: (k: DueRow["kind"]) => number, forecast: number, w: ReturnType<typeof weeks>) {
  const lines = [`<b>🔮 Прогноз ${span(w.w0)}: ${usd(forecast)} net</b>`];
  for (const k of ["trial", "renewal"] as const) {
    const r = due[k];
    if (!r.total) continue;
    const parts = [];
    if (r.paid) parts.push(`вже оплачено ${r.paid} — ${usd(r.paid_usd)}`);
    if (r.pending) parts.push(`чекаємо ${r.pending} на ${usd(r.pending_usd)}, шанс оплати ${Math.round(rate(k) * 100)}%`);
    if (r.cancelled) parts.push(`вже скасували ${r.cancelled}`);
    lines.push(`${KIND_LABEL[k]}: ${r.total}${parts.length ? ` — ${parts.join("; ")}` : ""}`);
  }
  if (!due.trial.total && !due.renewal.total) lines.push("Цього тижня списань не чекаємо");
  return lines;
}

function baseBlock(b: BaseRow, prev: PrevRow | undefined) {
  const d = prev?.active_subs != null ? b.active - prev.active_subs : null;
  const lines = [`<b>👥 Підписна база: ${b.active} активних</b>${d === null ? "" : ` (${d >= 0 ? "+" : ""}${d} за тиждень)`}`];
  lines.push(`з auto-renew: ${b.active_renew} (${pct(b.active_renew, b.active)})`);
  if (b.billing_retry) lines.push(`🔁 billing retry: ${b.billing_retry}`);
  return lines;
}

function organicBlock(b: BaseRow, w: ReturnType<typeof weeks>) {
  const lines = [`<b>🌱 Нові юзери ${span(w.w1)}</b>`];
  if (!b.asc_days1) {
    lines.push("Installs: даних ASC за тиждень немає (refreshWarehouse не завантажив звіти — див. логи)");
  } else if (b.asc_days1 < 7) {
    lines.push(`Installs: ASC віддав лише ${b.asc_days1} з 7 днів — цифра неповна` + (b.asc_days1 ? `, є ${b.installs1}` : ""));
  } else {
    lines.push(`Installs (first-time, ASC): ${b.installs1}${b.asc_days2 === 7 ? delta(b.installs1, b.installs2) : ""}`);
  }
  lines.push(`Нові тріали: ${b.trials1}${delta(b.trials1, b.trials2)}` +
    (b.asc_days1 === 7 && b.installs1 ? `, install → trial ${pct(b.trials1, b.installs1)}` : ""));
  return lines;
}

function marketingBlock(spend: number | null, trialsAsa: number) {
  if (spend === null) return ["<b>📣 Marketing:</b> Apple Ads не відповів, див. логи"];
  if (!spend) return ["📣 Apple Ads: трафік на паузі, spend $0"];
  const cost = spend * (1 + ADS_VAT);
  return [
    "<b>📣 Marketing минулого тижня</b>",
    `💸 Spend: ${usd(cost)} з VAT (${usd(spend)} без VAT)`,
    `🎯 CPT: ${trialsAsa ? usd(cost / trialsAsa) : "—"} (тріалів з ASA: ${trialsAsa})`,
  ];
}

export async function buildWeeklyReport(now = new Date()) {
  const w = weeks(now);
  const q = (query: string, params: Record<string, string> = {}) => bq.query({ query, params, location: "US" }).then(([r]) => r);
  const [thisWeek, lastWeek, rev, [base], prevRows, spend] = await Promise.all([
    q(DUE_SQL, { from: w.w0, to: w.w0e }),
    q(DUE_SQL, { from: w.w1, to: w.w1e }),
    q(REVENUE_SQL, w),
    q(BASE_SQL, w),
    // Таблиці ще може не бути (перший запуск) — тоді просто без блоку «прогноз → факт».
    q(PREV_SQL, w).catch((e) => { logger.warn("forecast_weekly", String(e)); return []; }),
    // Без spend повідомлення все одно має піти.
    adsSpend(w.w1, w.w1e).catch((e) => { logger.error("apple ads spend", e); return null; }),
  ]);
  const byKind = (rows: DueRow[]) => Object.fromEntries(rows.map((r) => [r.kind, r])) as Record<DueRow["kind"], DueRow>;
  const due0 = byKind(thisWeek as DueRow[]), due1 = byKind(lastWeek as DueRow[]);
  const rate = (k: DueRow["kind"]) =>
    ((due0[k].hist_ok ?? 0) + PRIOR[k] * PRIOR_WEIGHT) / ((due0[k].hist_n ?? 0) + PRIOR_WEIGHT);

  const already = due0.trial.paid_usd + due0.renewal.paid_usd;
  const forecast = already + due0.trial.pending_usd * rate("trial") + due0.renewal.pending_usd * rate("renewal");
  const fact1 = due1.trial.paid_usd + due1.renewal.paid_usd;
  const b = base as BaseRow;
  const prev = (prevRows as PrevRow[])[0];

  // Що запам'ятати, щоб наступного понеділка порівняти з фактом.
  const log = {
    week_start: w.w0,
    forecast_usd: round2(forecast),
    already_usd: round2(already),
    active_subs: b.active,
    created_at: new Date().toISOString(),
  };

  const text = [
    `Шановні оунери, тижневий звіт за <b>${span(w.w1)}</b> і прогноз на <b>${span(w.w0)}</b> (дні за UTC, як в Adapty):`,
    "",
    ...revenueBlock(rev as RevRow[], w),
    "",
    ...reviewBlock(prev, fact1),
    "",
    ...forecastBlock(due0, rate, forecast, w),
    "",
    ...baseBlock(b, prev),
    "",
    ...retentionBlock(due1, w),
    "",
    ...organicBlock(b, w),
    "",
    ...marketingBlock(spend, Number(b.trials1_asa)),
    "",
    // Обидві вкладки оновлено о 08:30 — до звіту о 09:00.
    `📊 Таблиці (оновлено сьогодні): <a href="${WEEKLY_URL}">Weekly</a> · <a href="${MONTHLY_URL}">I_monthly</a>`,
    "",
    pick(["Гарного тижня.", "Хай chargeback-и обходять нас стороною.", "Тримаємо курс.", "Працюємо далі."]),
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
  return { text, log };
}

async function sendTelegram(text: string) {
  const res = await fetch(`https://api.telegram.org/bot${botToken.value()}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId.value(), text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`telegram ${res.status}: ${await res.text()}`);
}

// Пн 09:00 Kyiv — після weeklyPayback (08:30), який оновлює вкладки Weekly та I_monthly.
export const weeklyReport = onSchedule(
  { schedule: "0 9 * * 1", timeZone: TZ, region: "us-central1", secrets: [botToken, chatId, adsKey], retryCount: 2 },
  async () => {
    const { text, log } = await buildWeeklyReport();
    logger.info("weekly report", { text });
    // Без запису наступного тижня просто не буде блоку «прогноз → факт» — повідомлення важливіше.
    await bq.dataset("raw").table("forecast_weekly").insert([log]).catch((e) => logger.error("forecast log", e));
    await sendTelegram(text);
  },
);
