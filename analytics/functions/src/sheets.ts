// Таблиця imposter metrics: спільний клієнт Google Sheets API для вкладок Weekly і I_monthly.
import { defineSecret } from "firebase-functions/params";
import { JWT } from "google-auth-library";

export const SHEET_ID = "1Kdj2v-W7XDZAybH6TdXHWe61B_OaSWBnPff8xxf5tKI";
export const sheetsKey = defineSecret("SHEETS_SA_KEY");

export type SheetsApi = (method: string, path: string, body?: unknown) => Promise<any>;

export async function sheetsClient(): Promise<SheetsApi> {
  const key = JSON.parse(sheetsKey.value());
  const jwt = new JWT({ email: key.client_email, key: key.private_key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}`;
  return async (method: string, path: string, body?: unknown) => {
    const res = await jwt.request({ url: base + path, method: method as any, data: body });
    return res.data as any;
  };
}

