#!/usr/bin/env node
/**
 * نموذجا التسجيل في الموقع (client/landing-page): add-member وadd-technical (2026-12-29).
 *
 * كانا يرسلان membership_date_end = تاريخ اليوم، فعضوٌ أو فنيّ تنتهي عضويته يوم تسجيله. الآن
 * null: لا نهاية عند التسجيل، ويحدّدها النادي أو الفريق إن شاء. وبداية العضوية تبقى اليوم
 * (العمود NOT NULL — test-required-dates.mjs).
 *
 * الموقع بلا مشغّل اختبارات: فحصٌ نصيّ لنداء الإنشاء نفسه، كما في test-loan-flow.mjs.
 *
 *   node tests/test-landing-membership-end.mjs
 */

import { readFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const c = { reset: "\x1b[0m", green: "\x1b[32m", red: "\x1b[31m" };
let failures = 0;
const assert = (cond, msg) => {
    if (cond) console.log(`${c.green}✓${c.reset} ${msg}`);
    else { console.log(`${c.red}✗${c.reset} ${msg}`); failures++; }
};

const LANDING = resolve(__dirname, "..", "..", "client", "landing-page", "src");

/** نصّ نداء الإنشاء — من `name({` إلى قوسه المقابل. */
const callOf = (src, name) => {
    const start = src.indexOf(`${name}({`);
    if (start === -1) return "";
    let depth = 0;
    for (let i = src.indexOf("(", start); i < src.length; i++) {
        if (src[i] === "(") depth++;
        else if (src[i] === ")" && --depth === 0) return src.slice(start, i + 1);
    }
    return "";
};

for (const [file, call, label] of [
    ["pages/add-member.tsx", "createMember", "تسجيل عضو"],
    ["pages/add-technical.tsx", "createTechnical", "تسجيل جهاز فني"],
]) {
    const body = callOf(readFileSync(resolve(LANDING, file), "utf8"), call);
    assert(body !== "", `${label}: نداء ${call} موجود`);
    assert(/membership_date_end:\s*null\b/.test(body), `${label}: نهاية العضوية تُرسل null`);
    assert(!/membership_date_end:\s*dayjs\(/.test(body), `${label}: لا تاريخ اليوم نهايةً للعضوية`);
    assert(/membership_date:\s*dayjs\(\)\.format\("YYYY-MM-DD"\)/.test(body), `${label}: وبداية العضوية اليوم كما هي`);
}

if (failures) {
    console.log(`${c.red}${failures} فشل${c.reset}`);
    process.exit(1);
}
console.log(`${c.green}All passed${c.reset}`);
