// Вкладка I_monthly у таблиці imposter metrics: факт і когорти по місяцях + воронка Apple Ads.
// Вкладка зроблена вручну, тож функція пише лише input-клітинки (числа), формули не чіпає.
// Рядки шукаються за підписом у колонці A, місяці — за датою в рядках-заголовках.
// Джерела (звірено з ручними значеннями червень–жовтень 2026):
//   факт revenue  — mart.asc_revenue (ASC SUBSCRIBER, developer proceeds), календарний місяць
//   когорти       — та ж mart.asc_revenue, когорта = місяць першої події підписника (trial або оплата):
//                   proceeds, платники, тріали, сконвертились з trial за ≤3 дні / решта
//   Apple Ads     — raw.apple_ads_keyword_daily: spend (без VAT), impressions, taps, installs (tap + view)
// Когортні рядки ростуть з часом — переписуємо всі місяці; факт і Apple Ads — лише поточний і попередній.
import { logger } from "firebase-functions/v2";
import { BigQuery } from "@google-cloud/bigquery";
import { SHEET_ID, SheetsApi, sheetsClient } from "./sheets";

const TZ = "Europe/Kiev";
const TAB = "I_monthly";
const GID = 1365725748;
export const MONTHLY_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=${GID}`;

const bq = new BigQuery();

const L = {
  revenue: "Revenue After Apple Comission", // двічі: перший — факт, другий — когорти
  profit: "Profit/loss",
  subs: "Subs",
  spend: "Spend",
  impressions: "Impressions",
  taps: "Taps",
  installs: "Installs (Total)",
  trials: "Trials",
  fromTrial: "Subscribers from trial (cohort, paid within 3 days)",
  other: "Subscribers w/o trial or after cancellation (cohort)",
};

const SQL = `
WITH cohort AS (
  SELECT subscriber_id, MIN(month) AS cm,
    MIN(IF(kind = 'trial_started', event_date, NULL)) AS t0,
    MIN(IF(kind = 'payment', event_date, NULL))       AS p0
  FROM mart.asc_revenue WHERE kind IN ('payment', 'trial_started') GROUP BY 1
),
c AS (
  SELECT c.cm AS month,
    SUM(IF(a.kind IN ('payment', 'refund'), a.net_usd, 0))           AS cohort_revenue,
    COUNT(DISTINCT IF(a.kind = 'payment', a.subscriber_id, NULL))     AS subs,
    COUNT(DISTINCT IF(a.kind = 'trial_started', a.subscriber_id, NULL)) AS trials
  FROM mart.asc_revenue a JOIN cohort c USING (subscriber_id) GROUP BY 1
),
conv AS (
  SELECT cm AS month,
    COUNTIF(p0 IS NOT NULL AND t0 IS NOT NULL AND DATE_DIFF(p0, t0, DAY) <= 3)       AS from_trial,
    COUNTIF(p0 IS NOT NULL AND NOT (t0 IS NOT NULL AND DATE_DIFF(p0, t0, DAY) <= 3)) AS other
  FROM cohort GROUP BY 1
),
fact AS (
  SELECT month, SUM(net_usd) AS revenue FROM mart.asc_revenue WHERE kind IN ('payment', 'refund') GROUP BY 1
),
ads AS (
  SELECT DATE_TRUNC(date, MONTH) AS month, SUM(spend) AS spend, SUM(impressions) AS impressions,
    SUM(taps) AS taps, SUM(tap_installs + view_installs) AS installs
  FROM raw.apple_ads_keyword_daily GROUP BY 1
),
months AS (SELECT month FROM c UNION DISTINCT SELECT month FROM fact UNION DISTINCT SELECT month FROM ads)
SELECT FORMAT_DATE('%Y-%m', m.month) AS month,
  fact.revenue, c.cohort_revenue, c.subs, c.trials, conv.from_trial, conv.other,
  ads.spend, ads.impressions, ads.taps, ads.installs
FROM months m
LEFT JOIN fact USING (month) LEFT JOIN c USING (month) LEFT JOIN conv USING (month) LEFT JOIN ads USING (month)`;

// Дні без звіту ASC (агрімент в ASC, падіння refreshWarehouse) — факт за місяць неповний. Дивимось на SALES:
// він є щодня (installs), а SUBSCRIBER у тихий день буває порожнім.
// ASC віддає звіт із затримкою ~1–2 дні, тож останні 2 дні не рахуємо дірою.
const GAPS_SQL = `
SELECT FORMAT_DATE('%Y-%m-%d', d) AS d
FROM UNNEST(GENERATE_DATE_ARRAY(DATE(@from), DATE_SUB(CURRENT_DATE(), INTERVAL 3 DAY))) d
WHERE d NOT IN (SELECT DISTINCT event_date FROM raw.asc_sales_daily WHERE event_date >= DATE(@from))
ORDER BY d`;

type MonthRow = {
  month: string; revenue: number | null; cohort_revenue: number | null; subs: number | null; trials: number | null;
  from_trial: number | null; other: number | null; spend: number | null; impressions: number | null;
  taps: number | null; installs: number | null;
};

const kyivToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ });
const prevMonth = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
};
// Дата в Sheets — серійне число днів від 1899-12-30.
const toSerial = (m: string) => Math.round(Date.parse(`${m}-01T00:00:00Z`) / 86400e3) + 25569;
const fromSerial = (n: number) => new Date((n - 25569) * 86400e3).toISOString().slice(0, 7);
const col = (i: number): string => (i < 26 ? "" : col(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
const ddmm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const num = (v: unknown) => (v === null || v === undefined ? null : Math.round(Number(v) * 100) / 100);

// Діапазони днів підряд: ["2026-11-12", …, "2026-11-22"] → "12.11–22.11"
function ranges(days: string[]) {
  const out: string[] = [];
  for (let i = 0; i < days.length; ) {
    let j = i;
    while (j + 1 < days.length && Date.parse(days[j + 1]) - Date.parse(days[j]) === 86400e3) j++;
    out.push(i === j ? ddmm(days[i]) : `${ddmm(days[i])}–${ddmm(days[j])}`);
    i = j + 1;
  }
  return out.join(", ");
}

type Grid = (string | number)[][];

async function read(api: SheetsApi): Promise<Grid> {
  const r = await api("GET", `/values/${encodeURIComponent(`${TAB}!A1:ZZ200`)}?valueRenderOption=FORMULA`);
  return r.values ?? [];
}

/** Розмітка вкладки: рядки-заголовки з місяцями, рядки за підписами, колонка «Итого». */
function parse(g: Grid) {
  const label = (r: number) => String(g[r]?.[0] ?? "").trim();
  const rowsOf = (l: string) => g.map((_, r) => r).filter((r) => label(r) === l);
  const one = (l: string) => {
    const rs = rowsOf(l);
    if (rs.length !== 1) throw new Error(`${TAB}: підпис «${l}» знайдено ${rs.length} разів`);
    return rs[0];
  };
  const revenue = rowsOf(L.revenue);
  if (revenue.length !== 2) throw new Error(`${TAB}: очікую 2 рядки «${L.revenue}», знайдено ${revenue.length}`);
  // Заголовки: рядки, де після підпису йдуть дати (порожній підпис або «Date»).
  const headers = g.map((_, r) => r).filter((r) => typeof g[r]?.[1] === "number" && (label(r) === "" || label(r) === "Date"));
  if (!headers.length) throw new Error(`${TAB}: не знайдено рядка з місяцями`);
  const months = new Map<string, number>(); // "2026-11" → індекс колонки
  g[headers[0]].forEach((v, c) => { if (c > 0 && typeof v === "number") months.set(fromSerial(v), c); });
  const totalCol = g[revenue[0]].findIndex((v, c) => c > 0 && typeof v === "string" && /^=SUM\(/i.test(v));
  const rows = {
    revenue: revenue[0], cohortRevenue: revenue[1], profit: rowsOf(L.profit)[0], subs: one(L.subs),
    spend: one(L.spend), impressions: one(L.impressions), taps: one(L.taps), installs: one(L.installs),
    trials: one(L.trials), fromTrial: one(L.fromTrial), other: one(L.other),
  };
  return { headers, months, totalCol, rows, height: g.length };
}

/** Колонки під потрібні місяці: вставити перед «Итого», якщо немає; скопіювати формули, якщо порожня. */
async function ensureColumns(api: SheetsApi, g: Grid, wanted: string[]) {
  let p = parse(g);
  for (const m of wanted) {
    if (p.months.has(m)) continue;
    const at = p.totalCol > 0 ? p.totalCol : Math.max(...p.months.values()) + 1;
    await api("POST", ":batchUpdate", { requests: [
      { insertDimension: { range: { sheetId: GID, dimension: "COLUMNS", startIndex: at, endIndex: at + 1 }, inheritFromBefore: true } },
    ] });
    // Новий заголовок у всіх рядках-заголовках, далі перечитуємо розмітку.
    await api("POST", "/values:batchUpdate", {
      valueInputOption: "RAW",
      data: p.headers.map((r) => ({ range: `${TAB}!${col(at)}${r + 1}`, values: [[toSerial(m)]] })),
    });
    g = await read(api);
    p = parse(g);
  }
  const empty = wanted.filter((m) => (g[p.rows.profit]?.[p.months.get(m)!] ?? "") === "");
  if (!empty.length) return g;
  // Порожня колонка: формули й формат з попередньої (відносні посилання зсунуться самі).
  const requests = empty.map((m) => {
    const c = p.months.get(m)!;
    return { copyPaste: {
      source: { sheetId: GID, startRowIndex: 2, endRowIndex: p.height, startColumnIndex: c - 1, endColumnIndex: c },
      destination: { sheetId: GID, startRowIndex: 2, endRowIndex: p.height, startColumnIndex: c, endColumnIndex: c + 1 },
      pasteType: "PASTE_NORMAL",
    } };
  });
  await api("POST", ":batchUpdate", { requests });
  // copyPaste переніс і заголовки попереднього місяця — повертаємо правильні дати.
  await api("POST", "/values:batchUpdate", {
    valueInputOption: "RAW",
    data: empty.flatMap((m) => p.headers.map((r) => ({ range: `${TAB}!${col(p.months.get(m)!)}${r + 1}`, values: [[toSerial(m)]] }))),
  });
  return read(api);
}

export async function collectMonthly(today = kyivToday()) {
  const [rows] = await bq.query({ query: SQL, location: "US" });
  const cur = today.slice(0, 7), prev = prevMonth(cur);
  const [gaps] = await bq.query({ query: GAPS_SQL, params: { from: `${prev}-01` }, location: "US" });
  return { data: new Map((rows as MonthRow[]).map((r) => [r.month, r])), cur, prev, gaps: (gaps as { d: string }[]).map((r) => r.d) };
}

/** api і today — для dry-run; у проді беруться справжні. */
export async function updateMonthly(api?: SheetsApi, today?: string) {
  api ??= await sheetsClient();
  const { data, cur, prev, gaps } = await collectMonthly(today);
  const g = await ensureColumns(api, await read(api), [prev, cur]);
  const p = parse(g);

  const cells: { range: string; values: (string | number)[][] }[] = [];
  const put = (row: number, c: number, v: number | null) =>
    cells.push({ range: `${TAB}!${col(c)}${row + 1}`, values: [[v ?? ""]] });

  for (const [m, c] of p.months) {
    const d = data.get(m);
    // Когорти ростуть, поки підписники платять — оновлюємо всі місяці, де є дані.
    // Усі когортні рядки (когорта = місяць першої події підписника): revenue, Subs, Trials, конверсії.
    if (d) {
      put(p.rows.cohortRevenue, c, num(d.cohort_revenue) ?? 0);
      put(p.rows.subs, c, num(d.subs) ?? 0);
      put(p.rows.trials, c, num(d.trials) ?? 0);
      put(p.rows.fromTrial, c, num(d.from_trial) ?? 0);
      put(p.rows.other, c, num(d.other) ?? 0);
    }
    if (m !== cur && m !== prev) continue;
    put(p.rows.revenue, c, num(d?.revenue) ?? 0);
    put(p.rows.spend, c, num(d?.spend) ?? 0);
    put(p.rows.impressions, c, num(d?.impressions) ?? 0);
    put(p.rows.taps, c, num(d?.taps) ?? 0);
    put(p.rows.installs, c, num(d?.installs) ?? 0);
  }

  // «Итого» — SUM по всіх місяцях (після вставки колонки старий діапазон не розширюється сам).
  if (p.totalCol > 0) {
    const first = col(Math.min(...p.months.values())), last = col(Math.max(...p.months.values()));
    g.forEach((row, r) => {
      const v = row[p.totalCol];
      if (typeof v === "string" && /^=SUM\([A-Z]+\d+:[A-Z]+\d+\)$/i.test(v)) {
        cells.push({ range: `${TAB}!${col(p.totalCol)}${r + 1}`, values: [[`=SUM(${first}${r + 1}:${last}${r + 1})`]] });
      }
    });
  }

  const stamp = new Date().toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16);
  const note = gaps.length ? ` · ASC без даних за ${ranges(gaps)} — факт revenue, тріали і когорти неповні` : "";
  cells.push({ range: `${TAB}!A2`, values: [[`Обновлено автоматически (Киев): ${stamp}${note}`]] });

  await api("POST", "/values:batchUpdate", { valueInputOption: "USER_ENTERED", data: cells });
  if (gaps.length) logger.warn("I_monthly: ASC gaps", { gaps });
  logger.info("I_monthly updated", { cells: cells.length, months: [...p.months.keys()] });
}
