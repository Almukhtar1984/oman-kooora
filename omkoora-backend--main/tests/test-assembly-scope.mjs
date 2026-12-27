// عضوية الجمعية العمومية يقرؤها من يملكها: مدير النظام الكل، والنادي ناديه وفرقه،
// والفريق فريقه — وما سواهم لا شيء. والاستعلامات الثلاثة بحسابٍ فقط.
//
//   node tests/test-assembly-scope.mjs

import { readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { assemblyListProblem, memberReadProblem } from "../src/Helpers/memberAccess.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const code = (problem) => problem?.code ?? null;

const admin = { role: "1" };
const rustaq = { role: "2", idClub: "c-rustaq" };
const bahla = { role: "2", idClub: "c-bahla" };
const noClub = { role: "2", idClub: null };
const nasr = { role: "3", idClub: "c-rustaq", idTeam: "t-nasr" };
const jazeera = { role: "3", idClub: "c-rustaq", idTeam: "t-jazeera" };
const league = { role: "4" };
const stadiumOwner = { role: "6" };
const nobody = { role: null };

// ── قائمة النادي (allAssemblyClub) ───────────────────────────────────────
check("مدير النظام يقرأ أي نادٍ", code(assemblyListProblem(admin, { idClub: "c-bahla" })), null);
check("النادي يقرأ ناديه", code(assemblyListProblem(rustaq, { idClub: "c-rustaq" })), null);
check("ولا يقرأ نادياً آخر", assemblyListProblem(bahla, { idClub: "c-rustaq" }), { code: "FORBIDDEN_MEMBER", message: "هذا ليس ناديك" });
check("نادٍ بلا نادٍ معروف لا يقرأ شيئاً", code(assemblyListProblem(noClub, { idClub: "c-rustaq" })), "FORBIDDEN_MEMBER");
check("الفريق لا يقرأ عضوية النادي كاملةً", code(assemblyListProblem(nasr, { idClub: "c-rustaq" })), "FORBIDDEN_MEMBER");
check("ولا حساب الدوري", code(assemblyListProblem(league, { idClub: "c-rustaq" })), "FORBIDDEN_ROLE");
check("ولا مالك الملعب", code(assemblyListProblem(stadiumOwner, { idClub: "c-rustaq" })), "FORBIDDEN_ROLE");
check("ولا من لا دور له", code(assemblyListProblem(nobody, { idClub: "c-rustaq" })), "FORBIDDEN_ROLE");
check("ورسالة الرفض للاطلاع لا للتعديل", assemblyListProblem(league, { idClub: "c" }).message, "لا يملك هذا الحساب الاطلاع على العضوية");

// ── قائمة الفريق (allAssemblyTeam) ───────────────────────────────────────
check("مدير النظام يقرأ أي فريق", code(assemblyListProblem(admin, { idTeam: "t-nasr", teamClub: "c-rustaq" })), null);
check("النادي يقرأ فريقاً من فرقه", code(assemblyListProblem(rustaq, { idTeam: "t-nasr", teamClub: "c-rustaq" })), null);
check("ولا فريق نادٍ آخر", assemblyListProblem(bahla, { idTeam: "t-nasr", teamClub: "c-rustaq" }),
    { code: "FORBIDDEN_MEMBER", message: "هذا الفريق لا يتبع ناديك" });
check("ولا فريقاً لا يُعرف ناديه", code(assemblyListProblem(rustaq, { idTeam: "t-x", teamClub: null })), "FORBIDDEN_MEMBER");
check("الفريق يقرأ فريقه", code(assemblyListProblem(nasr, { idTeam: "t-nasr", teamClub: "c-rustaq" })), null);
check("ولا فريقاً آخر في ناديه", assemblyListProblem(jazeera, { idTeam: "t-nasr", teamClub: "c-rustaq" }),
    { code: "FORBIDDEN_MEMBER", message: "هذا ليس فريقك" });
check("ولا حساب الدوري", code(assemblyListProblem(league, { idTeam: "t-nasr", teamClub: "c-rustaq" })), "FORBIDDEN_ROLE");

// ── سجلّ عضو واحد (assembly) ─────────────────────────────────────────────
const clubOnly = { id_club: "c-rustaq", id_team: null };
const viaTeam = { id_club: "c-rustaq", id_team: "t-nasr" };
const oldTeamRow = { id_club: null, id_team: "t-nasr", teamClub: "c-rustaq" };
check("مدير النظام يقرأ أي عضو", code(memberReadProblem(admin, clubOnly)), null);
check("النادي يقرأ عضو ناديه", code(memberReadProblem(rustaq, clubOnly)), null);
check("وسجلّاً قديماً سجّله فريقٌ من فرقه بلا نادٍ", code(memberReadProblem(rustaq, oldTeamRow)), null);
check("ولا يقرأ عضو نادٍ آخر", code(memberReadProblem(bahla, viaTeam)), "FORBIDDEN_MEMBER");
check("الفريق يقرأ عضو فريقه", code(memberReadProblem(nasr, viaTeam)), null);
check("ولا عضو فريقٍ آخر", code(memberReadProblem(jazeera, viaTeam)), "FORBIDDEN_MEMBER");
check("ولا عضواً للنادي بلا فريق", code(memberReadProblem(nasr, clubOnly)), "FORBIDDEN_MEMBER");
check("حساب الدوري لا يقرأ، برسالة الاطلاع", memberReadProblem(league, viaTeam),
    { code: "FORBIDDEN_ROLE", message: "لا يملك هذا الحساب الاطلاع على العضوية" });

// ── المخطّط والمحلِّل ─────────────────────────────────────────────────────
const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schema = readFileSync(path.join(backend, "src/Graphql/Schemas/Assembly.mjs"), "utf8");
for (const name of ["assembly(id: ID): Assembly", "allAssemblyClub(idClub: ID, former: Boolean): [Assembly!]",
    "allAssemblyTeam(idTeam: ID, withClubMembers: Boolean): [Assembly!]"]) {
    const line = schema.split("\n").find((l) => l.includes(name)) || "";
    check(`${name.split("(")[0]} بحساب (@auth غير معلَّق)`, /\)\s*:?.*\s@auth\(requires: user\)/.test(line) && !line.includes("#@auth"), true);
}

const resolver = readFileSync(path.join(backend, "src/Graphql/Resolvers/Assembly.mjs"), "utf8");
const body = (name) => {
    const start = resolver.indexOf(`${name}: async`);
    return resolver.slice(start, resolver.indexOf("\n        },\n", start));
};
check("assembly يفحص المستدعي قبل القراءة",
    /memberReadProblem\(await callerOf\(context\), member\)/.test(body("assembly"))
    && body("assembly").indexOf("memberReadProblem") < body("assembly").indexOf("Assembly.findByPk(id)"), true);
check("allAssemblyClub يفحص النادي قبل القراءة",
    /assemblyListProblem\(await callerOf\(context\), \{ idClub \}\)/.test(body("allAssemblyClub"))
    && body("allAssemblyClub").indexOf("assemblyListProblem") < body("allAssemblyClub").indexOf("Assembly.findAll"), true);
check("allAssemblyTeam يفحص الفريق ونادي الفريق قبل القراءة",
    /assemblyListProblem\(await callerOf\(context\), \{ idTeam, teamClub: await clubOfTeam\(idTeam\) \}\)/.test(body("allAssemblyTeam"))
    && body("allAssemblyTeam").indexOf("assemblyListProblem") < body("allAssemblyTeam").indexOf("Assembly.findAll"), true);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m من ${pass + fail}` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
