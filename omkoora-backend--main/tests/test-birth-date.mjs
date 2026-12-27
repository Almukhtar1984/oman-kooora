// تاريخ الميلاد: قارئٌ واحد للخادم (Helpers/birthDate.mjs)، وكل من يحسب العمر يقرأ به.
//
// على الإنتاج (2026-12-27): 7,217 لاعباً تاريخهم YYYY-DD-MM من دفعات استيراد قديمة،
// و5,589 رقمَ يومٍ من Excel. كان requestFile.ageOn وclubFees.ageOn يعدّانها كلها
// «لا تُقرأ»: فلا عمر في ملف الطلب، ولا تعهد ولي أمر لقاصر، ولا سعر «تحت 18».

import { ageFromBirthDate, formatBirthDate, parseBirthDate, readBirthDate } from "../src/Helpers/birthDate.mjs";
import { ageOn as requestAgeOn } from "../src/Helpers/requestFile.mjs";
import { ageOn as feeAgeOn, feeTypeFor } from "../src/Helpers/clubFees.mjs";
import { needsGuardian } from "../src/Helpers/memberRegistration.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const kind = (raw) => readBirthDate(raw).kind;

// ——— الصيغ ———
check("YYYY-MM-DD", [kind("2008-05-13"), formatBirthDate("2008-05-13")], ["iso", "2008-05-13"]);
check("وبوقتٍ بعده، وبفواصل أخرى", [formatBirthDate("2008-05-13T00:00:00.000Z"), formatBirthDate("2008-05-13 00:00:00"), formatBirthDate("2008/5/3")],
    ["2008-05-13", "2008-05-13", "2008-05-03"]);
check("المقلوب YYYY-DD-MM حين تكون الخانة الوسطى فوق 12", [kind("2008-13-05"), formatBirthDate("2008-13-05")], ["swapped", "2008-05-13"]);
check("ويُقرأ آخر يوم في الشهر", formatBirthDate("2004-31-12"), "2004-12-31");
check("والمقلوب الذي لا يكون تاريخاً لا يُقرأ", [parseBirthDate("2008-13-14"), parseBirthDate("2008-31-02"), parseBirthDate("2008-30-02")], [null, null, null]);
check("وما خانته الوسطى 12 أو دونها يبقى YYYY-MM-DD (لا يُخمَّن قلبه)", [kind("2008-05-11"), formatBirthDate("2008-05-11")], ["iso", "2008-05-11"]);
check("D/M/YYYY", [kind("15/03/2008"), formatBirthDate("15/03/2008"), formatBirthDate("1-2-2008"), formatBirthDate("05.11.2008")],
    ["dmy", "2008-03-15", "2008-02-01", "2008-11-05"]);
check("وM/D/YYYY حين لا تكون الخانة الثانية شهراً", [kind("03/15/2008"), formatBirthDate("03/15/2008")], ["mdy", "2008-03-15"]);
check("رقم يوم Excel", [kind("39522"), formatBirthDate("39522"), formatBirthDate("39522.0"), formatBirthDate(39522)],
    ["excel", "2008-03-15", "2008-03-15", "2008-03-15"]);
check("وأربعة أرقام سنةٌ لا تاريخ", [kind("2008"), parseBirthDate("2008")], ["invalid", null]);
check("الأرقام العربية", formatBirthDate("٢٠٠٨-١٣-٠٥"), "2008-05-13");
check("وDate بتقويمه (UTC)", formatBirthDate(new Date(Date.UTC(2008, 4, 13))), "2008-05-13");
check("وما لا يُقرأ لا يُخمَّن",
    ["", "   ", null, undefined, "Invalid Date", "غير معروف", "2008-02-30", "32/01/2008", "13/13/2008", "2008-05", "1899-12-31", new Date("x")].map(kind),
    ["empty", "empty", "empty", "empty", "invalid", "invalid", "invalid", "invalid", "invalid", "invalid", "invalid", "invalid"]);

// ——— العمر ———
const today = new Date(2026, 11, 27); // 2026-12-27 بالتقويم المحلي
check("العمر من كل صيغة", ["2008-05-13", "2008-13-05", "13/05/2008", "39581"].map((b) => ageFromBirthDate(b, today)), [18, 18, 18, 18]);
check("ولا تكتمل السنة قبل يوم الميلاد", [ageFromBirthDate("2008-12-28", today), ageFromBirthDate("2008-28-12", today)], [17, 17]);
check("ويُقبل اليوم {y, m, d}", ageFromBirthDate("2008-05-13", { y: 2026, m: 5, d: 12 }), 17);

// ——— من يحسب العمر يقرأ بالقارئ نفسه ———
check("ملف الطلب يعرف عمر المقلوب ورقم Excel", [requestAgeOn("2008-13-05", today), requestAgeOn("39581", today)], [18, 18]);
check("وما زال يرفض الأعمار المستحيلة", [requestAgeOn("2030-01-01", today), requestAgeOn("1900-01-01", today)], [null, null]);
check("ورسوم النادي كذلك", [feeAgeOn("2010-15-01", today), feeAgeOn("40193", today)], [16, 16]);
check("فقاصرٌ تاريخه مقلوب يُسعَّر «تحت 18» لا السعر العام",
    feeTypeFor("player_registration", { birth: "2012-20-06", now: today }), "player_registration_under18");
check("وعضوٌ قاصر تاريخه رقم Excel يحتاج تعهد ولي الأمر", needsGuardian("41000", today), true);
check("وما لا يُقرأ لا يُلزم بشيء", [needsGuardian("Invalid Date", today), feeTypeFor("player_registration", { birth: "??", now: today })],
    [false, "player_registration"]);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
