// البيانات الشخصية لا تخرج لمتصفّح مجهول، والأسماء والشعارات تبقى عامّة.
//
// يبني المخطّط من تعريفاته الحقيقية (بلا قاعدة بيانات ولا خادم)، بمحلِّلات وهمية
// للجذور، ويطبّق @date و@auth و@imgUrl و@pii كما يطبّقها الخادم، ثم ينفّذ استعلامات
// بثلاثة سياقات: مجهول، وحساب لوحة، وصاحب السجلّ بتوكن البوّابة.
//
//   node tests/test-pii-guard.mjs

import { readFileSync, readdirSync } from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { graphql, parse, Kind, visit } from "graphql";
import { makeExecutableSchema } from "@graphql-tools/schema";

import { mayReadPii, grantPii, recordOwner } from "../src/Helpers/piiAccess.mjs";
import {
    dateDirectiveTransformer, authDirectiveTransformer, imgUrlDirectiveTransformer, piiDirectiveTransformer,
} from "../src/Graphql/Directives/index.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

// ── القرار المحض ─────────────────────────────────────────────────────────
const anonymous = { isAuth: false };
const dashboard = { isAuth: true, user: { id: "u1", role: "2" } };
const portalOwner = { isAuth: false, portalPerson: { id: "p-owner", card_number: "12345678" } };

check("المجهول لا يقرأ الرقم المدني", mayReadPii(anonymous, "Person", { id: "p1" }), false);
check("وسياقٌ فارغ كذلك", mayReadPii(undefined, "Person", { id: "p1" }), false);
check("حساب اللوحة يقرأ", mayReadPii(dashboard, "Person", { id: "p1" }), true);
check("isAuth بلا مستخدم لا يكفي", mayReadPii({ isAuth: true }, "Person", { id: "p1" }), false);
check("صاحب البوّابة يقرأ شخصه", mayReadPii(portalOwner, "Person", { id: "p-owner" }), true);
check("ولا يقرأ شخصاً آخر", mayReadPii(portalOwner, "Person", { id: "p-other", card_number: "999" }), false);
check("ويقرأ صفّه شخصاً مكرّراً برقمه المدني", mayReadPii(portalOwner, "Person", { id: "p-dup", card_number: "1234 5678" }), true);
check("ويقرأ لاعبه (id_person)", mayReadPii(portalOwner, "Player", { id: "pl", id_person: "p-owner" }), true);
check("ولا لاعب غيره", mayReadPii(portalOwner, "Player", { id: "pl", id_person: "p-x" }), false);
check("وعضويته في الجمعية برقمه المدني — ولو بالأرقام الهندية",
    mayReadPii(portalOwner, "Assembly", { id: "a1", card_number: "١٢٣٤٥٦٧٨" }), true);
check("ولا عضوية غيره", mayReadPii(portalOwner, "Assembly", { id: "a2", card_number: "87654321" }), false);
check("ولا يُطابَق اللاعب برقمٍ مدني (لا يحمله)", recordOwner("Player", { card_number: "12345678" }).card, null);
check("ولا هاتف حجزٍ لا صاحب له", mayReadPii(portalOwner, "Reservations", { phone: "9" }), false);
check("وحساب اللوحة المربوط بشخصه", mayReadPii(portalOwner, "User", { id: "u9", id_person: "p-owner" }), true);

{
    const ctx = { isAuth: false };
    grantPii(ctx, { id: "p-login", card_number: "55" });
    check("من أثبت هويته في الطلب يرى سجلّه", mayReadPii(ctx, "Person", { id: "p-login" }), true);
    check("ولا يرى غيره", mayReadPii(ctx, "Person", { id: "p-x" }), false);
    grantPii(ctx, null);
    check("ومنحٌ فارغ لا يضيف أحداً", ctx.piiGrants.length, 1);
}

// ── المخطّط الحقيقي: كل حقل شخصي موسوم ────────────────────────────────────
const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schemaDir = path.join(backend, "src/Graphql/Schemas");
const docs = [];
for (const file of readdirSync(schemaDir).filter((name) => name.endsWith(".mjs"))) {
    const mod = await import(pathToFileURL(path.join(schemaDir, file)).href);
    for (const value of Object.values(mod)) if (value?.kind === Kind.DOCUMENT) docs.push(value);
}
const base = readFileSync(path.join(backend, "src/Graphql/index.mjs"), "utf8").match(/const typeDefs\s*=\s*gql`([\s\S]*?)`;/);
docs.unshift(parse(base[1]));

const directivesOf = (typeName, fieldName) => {
    const found = [];
    for (const doc of docs) {
        visit(doc, {
            ObjectTypeDefinition(node) {
                if (node.name.value !== typeName) return;
                for (const field of node.fields || []) {
                    if (field.name.value === fieldName) found.push(...field.directives.map((d) => d.name.value));
                }
            },
        });
    }
    return found;
};

const PII_FIELDS = {
    Person: ["phone", "card_number", "date_birth", "card_image"],
    Assembly: ["date_birth", "card_number", "phone", "nationalID", "nationalIDBack", "membership_form", "guardian_form"],
    Player: ["nationalID", "nationalIDBack", "parentApproval", "attachmentsPlayer"],
    TechnicalApparatus: ["testimony_experience", "attachmentsTechnical"],
    User: ["email", "password"],
    Reservations: ["phone"],
};
for (const [type, fields] of Object.entries(PII_FIELDS)) {
    for (const field of fields) {
        check(`${type}.${field} موسوم @pii`, directivesOf(type, field).includes("pii"), true);
    }
}
check("الاسم ليس شخصياً", directivesOf("Person", "first_name").includes("pii"), false);

// ── التنفيذ عبر GraphQL ───────────────────────────────────────────────────
const PEOPLE = {
    "p-owner": { id: "p-owner", first_name: "سالم", phone: "91111111", card_number: "12345678", date_birth: "2001-02-03", card_image: "card.jpg" },
    "p-other": { id: "p-other", first_name: "خالد", phone: "92222222", card_number: "87654321", date_birth: "1999-09-09", card_image: "c2.jpg" },
};
const resolvers = {
    Query: {
        player: (_, { id }) => ({ id, nationalID: "front.jpg", nationalIDBack: "back.jpg", parentApproval: "pa.pdf", id_person: id === "pl-owner" ? "p-owner" : "p-other" }),
        allAssemblyClub: () => [{ id: "a1", first_name: "سالم", card_number: "12345678", phone: "91111111", nationalID: "n.jpg", date_birth: new Date("2001-02-03T00:00:00Z"), membership_form: "f.pdf" }],
        allTeam: () => [{ id: "t1", name: "فريق", id_user: "u1" }],
    },
    Player: { person: ({ id_person }) => PEOPLE[id_person] },
    Team: { admin: () => ({ id: "u1", email: "team@example.test", password: "$2a$hash", id_person: "p-other" }) },
};
let schema = makeExecutableSchema({ typeDefs: docs, resolvers });
schema = dateDirectiveTransformer(schema);
schema = authDirectiveTransformer(schema);
schema = imgUrlDirectiveTransformer(schema);
schema = piiDirectiveTransformer(schema);

const run = async (source, contextValue) => graphql({ schema, source, contextValue });
const PLAYER = `{ player(id: "pl-owner") { id nationalID nationalIDBack parentApproval person { first_name phone card_number date_birth card_image } } }`;

{
    const { data, errors } = await run(PLAYER, { isAuth: false });
    check("المجهول: بلا أخطاء", errors, undefined);
    check("المجهول: الاسم يبقى", data.player.person.first_name, "سالم");
    check("المجهول: الرقم المدني والهاتف وتاريخ الميلاد وصورة البطاقة null",
        [data.player.person.phone, data.player.person.card_number, data.player.person.date_birth, data.player.person.card_image],
        [null, null, null, null]);
    check("المجهول: صور البطاقة وموافقة ولي الأمر null",
        [data.player.nationalID, data.player.nationalIDBack, data.player.parentApproval], [null, null, null]);
}
{
    const { data } = await run(PLAYER, { isAuth: true, user: { id: "u1", role: "1" } });
    check("حساب اللوحة: يرى الرقم المدني", data.player.person.card_number, "12345678");
    check("حساب اللوحة: ويرى صورة البطاقة", data.player.nationalID, "front.jpg");
    // وحسابٌ لا يبلغ اللاعب (مالك متجر) يراه كما يراه المجهول — piiScope.mjs، وتفصيله في
    // test-records-scope.mjs بقاعدةٍ في الذاكرة.
    const outside = await run(PLAYER, { isAuth: true, user: { id: "u8", role: "8" } });
    check("حسابٌ خارج النطاق: الاسم يبقى، والرقم المدني وصورة البطاقة null",
        [outside.data.player.person.first_name, outside.data.player.person.card_number, outside.data.player.nationalID], ["سالم", null, null]);
    const self = await run(PLAYER, { isAuth: true, user: { id: "u8", role: "8", id_person: "p-owner" } });
    check("وصاحب السجلّ بحسابه يرى نفسه", self.data.player.person.card_number, "12345678");
}
{
    const portal = { isAuth: false, portalPerson: { id: "p-owner", card_number: "12345678" } };
    const own = await run(PLAYER, portal);
    check("البوّابة: صاحب السجلّ يرى بياناته", own.data.player.person.card_number, "12345678");
    check("البوّابة: وصورة بطاقته", own.data.player.nationalID, "front.jpg");
    const other = await run(`{ player(id: "pl-other") { nationalID person { first_name card_number } } }`, portal);
    check("البوّابة: لا يرى غيره", [other.data.player.person.card_number, other.data.player.nationalID], [null, null]);
    check("البوّابة: واسم غيره يبقى", other.data.player.person.first_name, "خالد");
}
{
    const anon = await run(`{ allAssemblyClub(idClub: "c1") { id card_number } }`, { isAuth: false });
    check("عضوية الجمعية: المجهول يُرفض", anon.errors?.[0]?.extensions?.code, "UNAUTHENTICATED");
    check("عضوية الجمعية: ولا بيانات", anon.data?.allAssemblyClub ?? null, null);
    const auth = await run(`{ allAssemblyClub(idClub: "c1") { first_name card_number nationalID membership_form date_birth } }`,
        { isAuth: true, user: { id: "u1", role: "1" } });
    check("عضوية الجمعية: حساب اللوحة يراها، والتاريخ منسّق مع @pii",
        auth.data?.allAssemblyClub?.[0], { first_name: "سالم", card_number: "12345678", nationalID: "n.jpg", membership_form: "f.pdf", date_birth: "2001-02-03" });
}
{
    const anon = await run(`{ allTeam(idClub: "c1") { name admin { email password } } }`, { isAuth: false });
    check("الفريق: اسمه عامّ", anon.data.allTeam[0].name, "فريق");
    check("الفريق: بريد مديره null للمجهول", anon.data.allTeam[0].admin.email, null);
    check("تجزئة كلمة المرور null للمجهول", anon.data.allTeam[0].admin.password, null);
    const auth = await run(`{ allTeam(idClub: "c1") { admin { email password } } }`, { isAuth: true, user: { id: "u1", role: "1" } });
    check("البريد لحساب اللوحة", auth.data.allTeam[0].admin.email, "team@example.test");
    check("وتجزئة كلمة المرور لا تخرج لأحد", auth.data.allTeam[0].admin.password, null);
}

// ── ما لا يحتاجه المتصفّح المجهول محميّ، وما يحتاجه الموقع يبقى عامّاً ──────
const rootDirectives = (name) => {
    const found = [];
    for (const doc of docs) {
        for (const def of doc.definitions) {
            if (!["ObjectTypeExtension", "ObjectTypeDefinition"].includes(def.kind)) continue;
            if (!["Query", "Mutation"].includes(def.name.value)) continue;
            for (const field of def.fields || []) if (field.name.value === name) found.push(...field.directives.map((d) => d.name.value));
        }
    }
    return found;
};
for (const name of ["assembly", "allAssemblyClub", "allAssemblyTeam", "member", "allPlayersByClass", "allPlayersClubByClass",
    "convertPlayerToTechnical", "setLeagueAdmin", "clearLeagueAdmin", "expenseSummary"]) {
    check(`${name} يحتاج حساباً (@auth)`, rootDirectives(name).includes("auth"), true);
}

// كل جذرٍ يطلبه الموقع (بلا توكن) يبقى بلا @auth — وإلا انكسر التسجيل والتصفّح.
const landingDir = path.resolve(backend, "../client/landing-page/src");
const walk = (dir, out = []) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, name.name);
        if (name.isDirectory()) walk(full, out);
        else if (/\.(tsx?|jsx?)$/.test(name.name)) out.push(full);
    }
    return out;
};
const landingRoots = new Set();
for (const file of walk(landingDir)) {
    for (const [, body] of readFileSync(file, "utf8").matchAll(/gql\s*`([\s\S]*?)`/g)) {
        if (body.includes("${")) continue;
        for (const def of parse(body).definitions) {
            for (const sel of def.selectionSet?.selections || []) landingRoots.add(sel.name.value);
        }
    }
}
check("وُجدت استعلامات الموقع", landingRoots.size > 5, true);
for (const name of [...landingRoots].sort()) {
    // updateStadium/createStadium/deleteStadium في الموقع بقايا لا صفحة تستعملها.
    if (["createStadium", "updateStadium", "deleteStadium"].includes(name)) continue;
    check(`الموقع: ${name} عامّ`, rootDirectives(name).includes("auth"), false);
}

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m من ${pass + fail}` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
