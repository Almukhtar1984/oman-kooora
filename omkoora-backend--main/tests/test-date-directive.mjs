// What @date does with a column that has no date in it.
//
// It used to hand the value straight to new Date(): new Date(null) is the Unix
// epoch, so every empty date column came back as "1970-01-01". Cards printed
// "تاريخ الانتقال: 1970-01-01" for transfers that simply had no date, and the
// clients grew hacks like `date_start !== "1970-01-01"` to hide it.
//
// And which clock it prints: the API process runs on Berlin time, so every time on
// the platform read about three hours early, and a day picked in Oman (stored as
// 20:00 UTC of the evening before) printed as the day before. The checks run again
// under several process timezones: the answer must not depend on the server.

import { makeExecutableSchema } from "@graphql-tools/schema";
import { graphql } from "graphql";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import dateDirective from "../src/Graphql/Directives/FormatDate.mjs";

const { dateDirectiveTypeDefs, dateDirectiveTransformer } = dateDirective("date");

const typeDefs = `
    ${dateDirectiveTypeDefs}
    scalar Date
    type Row {
        day: Date @date(format: "yyyy-MM-dd")
        stamp: Date @date(format: "yyyy-MM-dd HH:mm:ss")
        slashed: Date @date(format: "dd/MM/yyyy HH:mm:ss")
        worded: Date @date(format: "d MMM yyyy HH:mm")
    }
    type Query { row(day: String, stamp: String): Row moment(at: Float): Row }
`;

const schema = dateDirectiveTransformer(makeExecutableSchema({
    typeDefs,
    resolvers: { Query: {
        row: (_, args) => args,
        // What Sequelize hands over for a DATETIME column: a Date.
        moment: (_, { at }) => { const d = new Date(at); return { day: d, stamp: d, slashed: d, worded: d }; },
    } },
}));

const ask = async (vars) => {
    const res = await graphql({
        schema,
        source: `query ($day: String, $stamp: String) { row(day: $day, stamp: $stamp) { day stamp } }`,
        variableValues: vars,
    });
    if (res.errors) throw res.errors[0];
    return res.data.row;
};

const askMoment = async (iso) => {
    const res = await graphql({
        schema,
        source: `query ($at: Float) { moment(at: $at) { day stamp slashed worded } }`,
        variableValues: { at: new Date(iso).getTime() },
    });
    if (res.errors) throw res.errors[0];
    return res.data.moment;
};

let pass = 0, fail = 0;
const check = (label, got, want) => {
    if (got === want) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const run = async () => {
    const empty = await ask({ day: null, stamp: null });
    check("تاريخ فارغ يرجع فارغاً لا 1970", empty.day, null);
    check("ختم زمني فارغ يرجع فارغاً", empty.stamp, null);

    const blank = await ask({ day: "", stamp: "" });
    check("نص فارغ يرجع فارغاً", blank.day, null);

    const real = await ask({ day: "2026-10-22", stamp: "2026-10-22T08:34:57" });
    check("تاريخ حقيقي يُنسَّق كما كان", real.day, "2026-10-22");
    check("الختم الزمني يُنسَّق كما كان", real.stamp, "2026-10-22 08:34:57");

    // The epoch is a real date when someone really stored it.
    const epoch = await ask({ day: "1970-01-01", stamp: null });
    check("1970 المكتوب فعلاً يبقى كما هو", epoch.day, "1970-01-01");

    // اللحظة المخزّنة تُكتب بساعة مسقط، شتاءً وصيفاً.
    const winter = await askMoment("2026-12-13T13:45:49Z");
    check("رسالة الشتاء بساعة عُمان", winter.stamp, "2026-12-13 17:45:49");
    check("والصيغة اليومية للإشعارات كذلك", winter.slashed, "13/12/2026 17:45:49");
    check("والصيغة التي تكتبها date-fns كذلك", winter.worded, "13 Dec 2026 17:45");
    check("ورسالة الصيف", (await askMoment("2026-07-13T13:45:49Z")).stamp, "2026-07-13 17:45:49");
    check("ما بعد منتصف الليل في عُمان يومٌ جديد", (await askMoment("2026-12-31T20:00:00Z")).stamp, "2027-01-01 00:00:00");

    // اليوم المختار من متصفح في عُمان يُخزَّن مساء اليوم السابق بتوقيت UTC،
    // والمرسَل نصاً «YYYY-MM-DD» يُخزَّن منتصف ليل UTC. كلاهما اليوم نفسه.
    check("يومٌ اختاره المستخدم لا ينقص يوماً", (await askMoment("2026-12-13T20:00:00Z")).day, "2026-12-14");
    check("ويومٌ أُرسل نصاً يبقى يومه", (await askMoment("2026-12-14T00:00:00Z")).day, "2026-12-14");
    check("وما كُتب بتوقيت الخادم القديم يبقى يومه", (await askMoment("2026-12-13T22:00:00Z")).day, "2026-12-14");

    // النص الذي لا منطقة فيه مكتوبٌ كما هو: لا يُزاح.
    const written = await ask({ day: "2026-12-14 23:30:00", stamp: "2026-12-14 09:05" });
    check("نصٌّ بلا منطقة يبقى يومه", written.day, "2026-12-14");
    check("وساعته", written.stamp, "2026-12-14 09:05:00");
    check("وعمود اليوم وحده لا تُخترع له ساعة", (await ask({ day: null, stamp: "2026-12-14" })).stamp, "2026-12-14 00:00:00");
    check("ونصٌّ فيه منطقة لحظةٌ تُكتب بساعة عُمان", (await ask({ day: null, stamp: "2026-12-13T21:00:00.000Z" })).stamp, "2026-12-14 01:00:00");
    check("وبإزاحة صريحة", (await ask({ day: null, stamp: "2026-12-13 15:45:49 +02:00" })).stamp, "2026-12-13 17:45:49");
    check("والنص الأمريكي القديم يبقى يومه", (await ask({ day: "12-14-2026", stamp: null })).day, "2026-12-14");

    const broken = await ask({ day: "ليس تاريخاً", stamp: null }).then(() => null, (e) => e);
    check("وما ليس تاريخاً يُرفض كما كان", broken instanceof Error, true);

    if (!process.env.DATE_DIRECTIVE_CHILD) {
        for (const TZ of ["Europe/Berlin", "UTC", "Asia/Muscat", "America/New_York"]) {
            const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
                env: { ...process.env, TZ, DATE_DIRECTIVE_CHILD: "1" }, encoding: "utf8",
            });
            check(`النتائج نفسها وعملية الخادم بتوقيت ${TZ}`, child.status, 0);
            if (child.status !== 0) console.log(child.stdout, child.stderr);
        }
    }

    console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
    process.exit(fail ? 1 : 0);
};

run().catch((e) => { console.error(e); process.exit(1); });
