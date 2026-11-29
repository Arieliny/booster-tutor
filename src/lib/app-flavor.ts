/**
 * Until 2026-11-29 this repo built two apps (Booster Tutor, and LifeTutor with VITE_APP=table).
 * LifeTutor now lives in its own repo (Arieliny/lifetutor). Kept as a constant so the code the two
 * repos share reads the same in both; the judge sends `app: "booster"` from here.
 */
export const IS_TABLE_APP = false;

export const APP_NAME = "Booster Tutor";
