#!/usr/bin/env node
// يعيد حساب الفئة العمرية لكل لاعب من تاريخ ميلاده — ما تفعله المهمة الليلية،
// مرةً بعد نشر «الفئات من تاريخ الميلاد» حتى لا ينتظر الناس منتصف الليل.
//
//   node scripts/refresh-age-classes.mjs --dry-run   # يحسب ويعرض، ولا يكتب
//   node scripts/refresh-age-classes.mjs             # يكتب ما تغيّر
//
// قبل التشغيل على الإنتاج: نسخة احتياطية، وترحيل 2026-11-22_age_classes.sql
// (يحفظ فئة كل لاعب قبل الحساب في players_class_before_age_2026_11_22).
import { refreshAgeClasses } from "../src/Schedule/ageClassRefresh.mjs";

const dryRun = process.argv.includes("--dry-run");
const result = await refreshAgeClasses({ dryRun });
console.log(JSON.stringify({ dryRun, ...result }, null, 2));
process.exit(0);
