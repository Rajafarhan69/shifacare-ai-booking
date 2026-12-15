// The ONE place the clinic date lives (challenge rule). Change CLINIC_TODAY in .env / Vercel to move it.
export const CLINIC_TODAY = process.env.CLINIC_TODAY || "2026-12-15"; // a Tuesday
export const CLINIC_NOW_TIME = process.env.CLINIC_NOW_TIME || "09:00";
export const CLINIC_TZ = "Asia/Karachi";
export const AI_SPEND_CAP_USD = Number(process.env.AI_SPEND_CAP_USD || "5");
