// تبديل رموز المباريات القائمة — بعد نشر الإصلاح الذي أخفى الرمز عن العموم.
//
// الرمز بريد حساب مسؤول المباراة وكلمة مروره معاً، وكان يُقرأ بلا دخول؛ فكل رمزٍ قائم
// يُعدّ مكشوفاً. لكل حساب مسؤول مباراة (دور 5):
//
//   - مباراةٌ لم تنتهِ: حسابٌ جديد برمزٍ جديد يُربط بها، ويُوقف القديم ويُحذف (حذفاً
//     ناعماً). حسابٌ جديد لا كلمة مرورٍ جديدة: الجلسات المفتوحة بالقديم — وقد تكون
//     لغير صاحبها — تنتهي معه، فرمز الدخول ورمز التجديد يُقرآن بمعرّف الحساب.
//   - مباراةٌ انتهت (matchState = end، أو انتهى دوريّها، أو حُذفت)، وحسابٌ بلا مباراة:
//     يُوقف الحساب ولا يُبدَّل. ولا جلسة بعدها لحسابٍ موقوف (Middlewares/Auth.mjs).
//
// تجربةٌ بلا كتابة افتراضاً — يطبع ما سيفعل، بالأعداد لا بالرموز:
//   node scripts/rotate-match-codes.mjs
// ثم التنفيذ، ومعه ملفٌّ بالرموز الجديدة لمن يسلّمها (يُكتب بصلاحية صاحبه وحده):
//   node scripts/rotate-match-codes.mjs --apply --out /root/match-codes.csv
//
// يُشغَّل مرةً واحدة: كل تشغيلٍ بـ --apply يبدّل رموز المباريات القائمة من جديد.
// لا تُطبع الرموز على الشاشة. ولا شاشة في المنصة تعرضها اليوم لمسؤول الدوري، فمن كان
// معه رمز مباراةٍ قادمة يحتاج رمزها الجديد من الملف.

import fs from "node:fs";

import DB from "../src/Config/DBContact.mjs";
import { League, Match, User } from "../src/Models/index.mjs";
import { hashPassword } from "../src/Helpers/index.mjs";
import { generateMatchCode, matchOfficialEmail } from "../src/Helpers/matchCode.mjs";

const OFFICIAL = "5";
const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const out = argv.includes("--out") ? argv[argv.indexOf("--out") + 1] : null;
if (apply && !out) {
    console.error("مع --apply يلزم --out <ملف> تُكتب فيه الرموز الجديدة — وإلا ضاعت.");
    process.exit(2);
}
if (out && fs.existsSync(out)) {
    console.error(`الملف ${out} موجود — اختر اسماً جديداً حتى لا تُمحى رموزٌ سابقة.`);
    process.exit(2);
}

// كما في League.mjs: ينتهي الدوري بنهاية يوم expiryDate.
const leagueEnded = (league) => {
    const end = league?.expiryDate ? new Date(league.expiryDate) : null;
    if (!end || isNaN(end.getTime())) return false;
    end.setHours(23, 59, 59, 999);
    return new Date() > end;
};

const officials = await User.findAll({ where: { role: OFFICIAL }, paranoid: false });
const matches = await Match.findAll({ where: { id_user: officials.map((user) => user.id) }, paranoid: false });
const leagues = new Map((await League.findAll({
    where: { id: [...new Set(matches.map((match) => match.id_league).filter(Boolean))] }, paranoid: false,
})).map((league) => [league.id, league]));
const matchOf = new Map(matches.map((match) => [match.id_user, match]));

const plan = { rotate: [], stop: [], already: 0 };
for (const user of officials) {
    const match = matchOf.get(user.id);
    const league = match && leagues.get(match.id_league);
    const finished = !match || match.deletedAt || match.matchState === "end" || !league || league.deletedAt || leagueEnded(league);
    if (finished) {
        if (user.activation) plan.stop.push(user);
        else plan.already++;
    } else if (!user.deletedAt) {
        plan.rotate.push({ user, match, league });
    }
}

console.log(`حسابات مسؤولي المباريات: ${officials.length}`);
console.log(`  تُبدَّل رموزها (مباراة لم تنتهِ): ${plan.rotate.length}`);
console.log(`  تُوقف (مباراة انتهت أو حُذفت، أو بلا مباراة): ${plan.stop.length}`);
console.log(`  موقوفة من قبل: ${plan.already}`);
if (!apply) {
    console.log("\nتجربة فقط — لم يُكتب شيء. للتنفيذ: --apply --out <ملف>");
    await DB.close();
    process.exit(0);
}

const rows = [["match_id", "league", "date", "code"]];
const taken = new Set(matches.map((match) => match.code).filter(Boolean));
let rotated = 0, stopped = 0;

for (const { user, match, league } of plan.rotate) {
    let code = generateMatchCode();
    while (taken.has(code) || await Match.findOne({ where: { code }, paranoid: false })) code = generateMatchCode();
    taken.add(code);
    const password = await hashPassword(code);
    await DB.transaction(async (transaction) => {
        const fresh = await User.create({
            email: matchOfficialEmail(code), password, role: OFFICIAL, activation: true, email_verify: true,
        }, { transaction });
        await Match.update({ code, id_user: fresh.id }, { where: { id: match.id }, transaction });
        await User.update({ activation: false }, { where: { id: user.id }, transaction });
        await User.destroy({ where: { id: user.id }, transaction });
    });
    rows.push([match.id, league?.name || "", match.date || "", code]);
    rotated++;
}
for (const user of plan.stop) {
    await User.update({ activation: false }, { where: { id: user.id }, paranoid: false });
    stopped++;
}

const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
fs.writeFileSync(out, `${csv}\n`, { mode: 0o600, flag: "wx" });
console.log(`\nبُدّل ${rotated}، وأُوقف ${stopped}. الرموز الجديدة في ${out} (لصاحب الملف وحده) — تُسلَّم ثم يُحذف الملف.`);
await DB.close();
process.exit(0);
