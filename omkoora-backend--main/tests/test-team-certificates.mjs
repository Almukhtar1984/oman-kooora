// شهادة انتساب الفريق للنادي (العميل، 2026-12-20).
//
// «بعد أن يدفع الفريق رسوم الانتساب ويعتمدها النادي، تظهر في صفحة الفريق شهادة انتساب…
// النموذج واحد لكل الأندية… وعليها توقيع رئيس النادي وختمه إلكترونياً كما في المراسلات».
//
// القرارات المحضة أولاً، ثم المحلِّلات نفسها على مخزنٍ في الذاكرة (كما في
// test-club-fee-claims.mjs): DB_SYNC مُطفأ، فاستيراد النماذج لا يتصل بقاعدة.
//
//   node tests/test-team-certificates.mjs

import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { graphql } from "graphql";
import { makeExecutableSchema } from "@graphql-tools/schema";

process.env.SIGNATURES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "omk-cert-vault-"));

const fees = await import("../src/Helpers/clubFees.mjs");
const cert = await import("../src/Helpers/teamCertificate.mjs");
const { hashPin } = await import("../src/Helpers/signaturePin.mjs");
const { resolvers: feeResolvers } = await import("../src/Graphql/Resolvers/ClubFees.mjs");
const { resolvers: certResolvers, certificatesCount } = await import("../src/Graphql/Resolvers/TeamCertificate.mjs");
const { resolvers: signatureResolvers } = await import("../src/Graphql/Resolvers/Signature.mjs");
const { advanceFlow } = await import("../src/Helpers/requestFlowRunner.mjs");
const { clubModuleGuardTransformer } = await import("../src/Helpers/clubModuleGuard.mjs");
const M = await import("../src/Models/index.mjs");
const { default: DB } = await import("../src/Config/DBContact.mjs");

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const codeOf = async (fn) => {
    try { await fn(); return "OK"; } catch (error) { return error?.extensions?.code || error?.code || error?.message; }
};
const tick = () => new Promise((resolve) => setImmediate(resolve));

const quiet = console.error;
console.error = (...args) => { if (!String(args[0]).includes("CreateDirectNotification")) quiet(...args); };

// ═══════════════════════ القرارات المحضة ═══════════════════════

// ── سنة الانتساب ──
check("السنة من البيان", fees.yearFromNote("رسوم انتساب الفريق للنادي لعام 2027م"), 2027);
check("وبالأرقام العربية", fees.yearFromNote("لعام ٢٠٢٦"), 2026);
check("ولا تُقرأ من رقمٍ أطول", fees.yearFromNote("طلب 120271"), null);
check("ولا سنة في بيانٍ بلا سنة", fees.yearFromNote("رسوم الانتساب"), null);
check("سنة المطالبة: المخزّنة أولاً", fees.claimYearOf({ fee_type: "team_registration", year: 2028, note: "لعام 2027م" }), 2028);
check("وإلا من البيان", fees.claimYearOf({ fee_type: "team_registration", year: null, note: "لعام 2027م" }), 2027);
check("ولغير الانتساب لا سنة", fees.claimYearOf({ fee_type: "loan", note: "2027" }), null);
check("السنة الصحيحة فقط", [fees.normalizeClaimYear("2027"), fees.normalizeClaimYear("٢٠٢٧"), fees.normalizeClaimYear(1999), fees.normalizeClaimYear("abc")], [2027, 2027, null, null]);
check("المقترحة في نوفمبر وديسمبر: القادمة", [fees.defaultClaimYear(new Date("2026-11-01T08:00:00Z")), fees.defaultClaimYear(new Date("2026-12-20T08:00:00Z"))], [2027, 2027]);
check("وفي غيرهما: الحالية", [fees.defaultClaimYear(new Date("2026-01-10T08:00:00Z")), fees.defaultClaimYear(new Date("2026-10-15T08:00:00Z"))], [2026, 2026]);
check("وبتوقيت مسقط: ليلة الحادي والثلاثين من أكتوبر بعد الثامنة مساءً بتوقيت غرينتش نوفمبر في مسقط",
    fees.defaultClaimYear(new Date("2026-10-31T20:30:00Z")), 2027);

// ── المكررة: الانتساب بسنته، والبيان لا يُنظر إليه ──
const claim = (over) => ({ id_team: "t1", fee_type: "team_registration", status: "waiting", entity_id: null, note: null, year: null, ...over });
check("انتسابٌ للسنة نفسها مكرر وإن اختلف البيان",
    fees.isSameOpenClaim(claim({ year: 2027, note: "أ" }), { fee_type: "team_registration", year: 2027, note: "ب" }), true);
check("والقديمة بلا سنة تُقرأ سنتها من بيانها",
    fees.isSameOpenClaim(claim({ note: "رسوم انتساب الفريق للنادي لعام 2027م" }), { fee_type: "team_registration", year: 2027, note: null }), true);
check("وسنةٌ أخرى ليست مكررة", fees.isSameOpenClaim(claim({ year: 2026 }), { fee_type: "team_registration", year: 2027 }), false);
check("والمرفوضة لا تُعدّ", fees.isSameOpenClaim(claim({ year: 2027, status: "rejected" }), { fee_type: "team_registration", year: 2027 }), false);
check("وبلا سنة تبقى القاعدة القديمة: البيان نفسه",
    [fees.isSameOpenClaim(claim({ note: "x" }), { fee_type: "team_registration", note: " x " }), fees.isSameOpenClaim(claim({ note: "x" }), { fee_type: "team_registration", note: "y" })], [true, false]);
check("ولغير الانتساب لا تُعتبر السنة",
    fees.isSameOpenClaim({ ...claim({ note: "a" }), fee_type: "loan" }, { fee_type: "loan", year: 2027, note: "b" }), false);
check("والملخص يقول السنة", fees.billingSummary(0, 1, { year: 2027 }), "لم يُطالَب الفريق: عليه مطالبة قائمة بالرسوم نفسها لعام 2027");

// ── المحافظة وسطرا الإدارة ──
const club = { id: "club-a", name: "نادي الاختبار الرياضي", governorate: "شمال الباطنة", mohafada: null, logo: "club.png" };
check("المحافظة من «المحافظة»", cert.governorateOf(club), "شمال الباطنة");
check("ومن mohafada حين لا يُعرف غيرها", cert.governorateOf({ governorate: "صحار", mohafada: "شمال الباطنة" }), "شمال الباطنة");
check("و«محافظة» في أولها لا تتكرر", cert.governorateOf({ governorate: "محافظة مسقط" }), "مسقط");
check("السطر العربي المقترح", cert.defaultDirectorateAr(club), "إدارة الثقافة والرياضة والشباب بمحافظة شمال الباطنة");
check("وما كتبه النادي يغلب", cert.directorateArOf({ ...club, directorate_ar: "إدارة كذا" }), "إدارة كذا");
check("والسطر الإنجليزي من الخريطة", cert.directorateEnOf(club), "Directorate of Culture, Sports and Youth – North Al Batinah Governorate");
check("ولكل محافظة اسمٌ إنجليزي", Object.keys(cert.GOVERNORATES_EN).length, 11);
check("ومحافظةٌ مجهولة بلا اسمها", cert.directorateEnOf({ governorate: "مكانٌ ما" }), "Directorate of Culture, Sports and Youth");

// ── قرار الإشهار ──
check("نص القرار", cert.decreeTextOf({ decree_number: "218", decree_year: 2022 }), "218 / 2022م");
check("وبالأرقام العربية", cert.decreeTextOf({ decree_number: "٢١٨", decree_year: 2022 }), "218 / 2022م");
check("وبلا سنة لا نص", cert.decreeTextOf({ decree_number: "218" }), null);
check("«أكمل بيانات الإشهار»", cert.certificateDataProblem({ name: "x" }).startsWith("أكمل بيانات الإشهار"), true);
check("والمكتمل لا مشكلة فيه", cert.certificateDataProblem({ decree_number: "218", decree_year: 2022 }), null);
check("الحفظ: الأرقام لاتينية، والفارغ يُمحى", cert.normalizeCertificateInfo({ decree_number: " ٢١٨ ", decree_year: "2022", name_en: "", directorate_ar: " " }).values,
    { decree_number: "218", decree_year: 2022, name_en: null, directorate_ar: null });
check("والحقل الذي لا يُرسل لا يُمسّ", Object.keys(cert.normalizeCertificateInfo({ name_en: "Test Club" }).values), ["name_en"]);
check("والاسم الإنجليزي بالحروف الإنجليزية", cert.normalizeCertificateInfo({ name_en: "نادي" }).ok, false);
check("وسنة القرار معقولة", cert.normalizeCertificateInfo({ decree_year: 3000 }).ok, false);

// ── صفة الموقّع ──
check("«رئيس النادي» ← «رئيس نادي …»", cert.certificateSignerTitle("رئيس النادي", "نادي الاختبار الرياضي"), "رئيس نادي الاختبار الرياضي");
check("و«نائب رئيس النادي»", cert.certificateSignerTitle("نائب رئيس النادي", "نادي الاختبار الرياضي"), "نائب رئيس نادي الاختبار الرياضي");
check("واسمٌ بلا «نادي» تُضاف إليه", cert.certificateSignerTitle("رئيس النادي", "الاختبار"), "رئيس نادي الاختبار");
check("و«أمين السر» كما هي", cert.certificateSignerTitle("أمين السر", "نادي الاختبار"), "أمين السر");
check("ولا تُمسّ «الناديين»", cert.certificateSignerTitle("ممثل الناديين", "نادي الاختبار"), "ممثل الناديين");
check("والصفة المحفوظة حتى مئة حرف، والفارغة null", [cert.normalizeSignerTitle("  "), cert.normalizeSignerTitle("x".repeat(120)).length], [null, 100]);

// ── النص ──
check("العنوان", cert.certificateTitle("فريق النجوم"), "شهادة انتساب فريق النجوم");
check("النص بنص النموذج، والمتغيّر ما بين القوسين",
    cert.certificateBody({ decreeText: "218 / 2022م", clubName: "نادي الاختبار الرياضي", year: 2027 }),
    "استناداً إلى القرار الوزاري رقم 218 / 2022م بإشهار نادي الاختبار الرياضي واعتماد نظامه الأساسي، "
    + "وإلى اللائحة التنظيمية المنظمة للعمل بين النادي والفرق الرياضية التابعة للنادي، "
    + "وإيماءً للطلب المقدم من الفريق بطلب انتسابه للنادي لهذا العام 2027م، "
    + "يسرنا إفادتكم باعتماد طلب انتساب الفريق لهذا العام 2027م بداية من تاريخ صدور هذا الإقرار ولغاية 31 ديسمبر 2027م. "
    + "راجين من الله لكم دوام التوفيق والسداد");
check("الرقم التسلسلي", [cert.certificateSerial(2027, 1), cert.certificateSerial(2027, 123)], ["AFF-2027-0001", "AFF-2027-0123"]);
check("وعدّ الشهادات", [certificatesCount(1), certificatesCount(2), certificatesCount(3), certificatesCount(11)], ["شهادة واحدة", "شهادتان", "3 شهادات", "11 شهادة"]);

// ── اللقطة والبصمة ──
const snap = cert.certificateSnapshot({
    club: { ...club, decree_number: "218", decree_year: 2022 }, team: { name: "فريق النجوم" },
    signerName: "موقّع الاختبار", signerTitle: "رئيس النادي", now: new Date("2026-12-20T21:30:00Z"),
});
check("اللقطة: يوم الصدور بتوقيت مسقط", snap.issued_on, "2026-12-21");
check("وبلا اسمٍ إنجليزي لا سطر إنجليزي", [snap.club_name_en, snap.directorate_en], [null, null]);
check("والصفة باسم النادي", snap.signer_title, "رئيس نادي الاختبار الرياضي");
check("ومع الاسم الإنجليزي يُثبَّت السطر", cert.certificateSnapshot({ club: { ...club, name_en: "Test SC", decree_number: "1", decree_year: 2020 }, team: {} }).directorate_en,
    "Directorate of Culture, Sports and Youth – North Al Batinah Governorate");
const signedRow = { id: "c1", id_club: "club-a", id_team: "t1", year: 2027, serial: "AFF-2027-0001", ...snap };
check("البصمة ثابتة", cert.certificateHash(signedRow), cert.certificateHash({ ...signedRow }));
check("وتتغيّر إن عُدّل اسم النادي بعد التوقيع", cert.certificateHash(signedRow) === cert.certificateHash({ ...signedRow, club_name: "آخر" }), false);

// ── من يرى ──
const pendingRow = { id_club: "club-a", id_team: "t1", status: "pending" };
check("النادي يرى المنتظرة", cert.canReadCertificate(pendingRow, { role: "2", clubId: "club-a" }), true);
check("والفريق لا يراها قبل التوقيع", cert.canReadCertificate(pendingRow, { role: "3", teamId: "t1" }), false);
check("ويرى الصادرة", cert.canReadCertificate({ ...pendingRow, status: "issued", issued_at: new Date() }, { role: "3", teamId: "t1" }), true);
check("والملغاة بعد صدورها (ليعرف أنها أُلغيت)", cert.canReadCertificate({ ...pendingRow, status: "cancelled", issued_at: new Date() }, { role: "3", teamId: "t1" }), true);
check("ولا يرى فريقٌ آخر ولا نادٍ آخر", [cert.canReadCertificate({ ...pendingRow, status: "issued", issued_at: 1 }, { role: "3", teamId: "t2" }), cert.canReadCertificate(pendingRow, { role: "2", clubId: "club-b" })], [false, false]);
check("الإلغاء يحتاج سبباً", cert.cancelProblem({ status: "issued" }, " ").code, "REASON_REQUIRED");
check("والملغاة لا تُلغى ثانية", cert.cancelProblem({ status: "cancelled" }, "x").code, "CERTIFICATE_CANCELLED");

// ═══════════════════════ المحلِّلات على مخزنٍ في الذاكرة ═══════════════════════

const inList = (value, list) => (Array.isArray(list) ? list : [list]).map(String).includes(String(value));
const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (value === undefined) return true;
    if (Array.isArray(value)) return inList(row[key], value);
    return String(row[key] ?? null) === String(value ?? null);
});
let seq = 0;
const table = (name) => {
    const rows = [];
    const wrap = (row) => {
        if (!row.__wrapped) {
            Object.defineProperties(row, {
                __wrapped: { value: true },
                get: { value: () => ({ ...row }) },
                update: { value: async (values) => { Object.assign(row, values, { updatedAt: new Date() }); return row; } },
                reload: { value: async () => row },
                toJSON: { value: () => ({ ...row }) },
            });
        }
        return row;
    };
    return {
        rows,
        add: (data) => { const row = wrap({ id: `${name}-${++seq}`, createdAt: new Date(), updatedAt: new Date(), ...data }); rows.push(row); return row; },
        findAll: async ({ where } = {}) => rows.filter((row) => !row.deletedAt && matches(row, where)),
        findOne: async ({ where } = {}) => rows.filter((row) => !row.deletedAt && matches(row, where)).slice(-1)[0] || null,
        findByPk: async (id) => rows.find((row) => !row.deletedAt && String(row.id) === String(id)) || null,
        update: async (values, { where } = {}) => {
            const hit = rows.filter((row) => matches(row, where));
            hit.forEach((row) => Object.assign(row, values));
            return [hit.length];
        },
        wrap,
    };
};

const T = {
    clubs: table("club"), teams: table("team"), payments: table("pay"), certificates: table("cert"),
    docSigs: table("docsig"), grants: table("grant"), assets: table("asset"), pins: table("pin"),
    audits: table("audit"), people: table("person"), flows: table("flow"), events: table("event"),
};
let notices = [], logs = [], counters = new Map(), lastSerial = 0, teamLocks = 0;

const bind = (Model, t) => {
    Model.findAll = t.findAll; Model.findOne = t.findOne; Model.findByPk = t.findByPk;
    Model.create = async (data) => t.add(data);
    Model.update = t.update;
};
bind(M.Club, T.clubs); bind(M.RequestPayment, T.payments); bind(M.TeamCertificate, T.certificates);
bind(M.DocumentSignature, T.docSigs); bind(M.SignatureGrant, T.grants); bind(M.SignatureAsset, T.assets);
bind(M.SignatureAuditLog, T.audits); bind(M.Person, T.people); bind(M.RequestFlow, T.flows); bind(M.RequestFlowEvent, T.events);
// أقفال صفوف الشهادات بترتيبها: توقيعان جماعيان متداخلان لا يتعانقان.
let certLocks = [];
const certFindByPk = M.TeamCertificate.findByPk;
M.TeamCertificate.findByPk = async (id, options = {}) => { if (options.lock) certLocks.push(String(id)); return certFindByPk(id, options); };
M.Team.findAll = T.teams.findAll;
M.Team.findByPk = async (id, options = {}) => { if (options.lock) teamLocks++; return T.teams.findByPk(id); };
M.Team.findOne = T.teams.findOne;
M.Team.update = async () => [1];
M.SignaturePin.findOne = T.pins.findOne;
M.SignaturePin.create = async (data) => T.pins.add(data);
M.SignaturePin.scope = () => ({ findOne: T.pins.findOne });
M.ClubFee.findOne = async () => ({ amount: 100 });
M.Permission.findOne = async () => null;
M.Notification.create = async (data) => { notices.push(data); return data; };
M.ActionLog.create = async (data) => { logs.push(data); return data; };
M.ClubManagement.findOne = async ({ where }) => {
    const people = { "director-a": { id_club: "club-a", role: "1" }, "staff-a": { id_club: "club-a", role: "2" }, "director-b": { id_club: "club-b", role: "1" } };
    const row = people[where.id_person];
    return row && (!where.id_club || where.id_club === row.id_club) ? row : null;
};
M.Members.findOne = async ({ where }) => ({ "manager-t1": { id_team: "t1", classification: "رئيس" }, "manager-t2": { id_team: "t2", classification: "رئيس" } }[where.id_person] || null);

// المعاملة: تُنفَّذ، وما كُتب فيها يُمحى إن رمت — كما تفعل القاعدة.
DB.transaction = async (work) => {
    const snapshot = Object.fromEntries(Object.entries(T).map(([k, t]) => [k, t.rows.map((row) => ({ ...row }))]));
    const counterSnap = new Map(counters);
    try {
        return await work({ LOCK: { UPDATE: "UPDATE" } });
    } catch (error) {
        for (const [k, t] of Object.entries(T)) {
            t.rows.length = 0;
            snapshot[k].forEach((row) => t.rows.push(t.wrap(row)));
        }
        counters = counterSnap;
        throw error;
    }
};
DB.query = async (sql, { replacements } = {}) => {
    if (/INSERT INTO meeting_counters/.test(sql)) {
        const key = replacements.join("|");
        lastSerial = (counters.get(key) || 0) + 1;
        counters.set(key, lastSerial);
        return [];
    }
    if (/LAST_INSERT_ID/.test(sql)) return [{ serial: lastSerial }];
    throw new Error(`unexpected query: ${sql}`);
};

// صورتا التوقيع والختم في الخزنة المؤقتة.
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const vaultFile = (name) => { fs.writeFileSync(path.join(process.env.SIGNATURES_DIR, name), PNG); return name; };
const SIG_FILE = vaultFile("11111111-1111-4111-8111-111111111111.png");
const STAMP_FILE = vaultFile("22222222-2222-4222-8222-222222222222.png");

const seed = async () => {
    for (const t of Object.values(T)) t.rows.length = 0;
    notices = []; logs = []; counters = new Map(); teamLocks = 0;
    T.clubs.add({ id: "club-a", name: "نادي الاختبار الرياضي", governorate: "شمال الباطنة", logo: "club-a.png", decree_number: "218", decree_year: 2022, name_en: null, disabled_modules: null });
    T.clubs.add({ id: "club-b", name: "نادٍ آخر", governorate: "مسقط", logo: null });
    T.teams.add({ id: "t1", id_club: "club-a", name: "فريق النجوم" });
    T.teams.add({ id: "t2", id_club: "club-a", name: "فريق الأمل" });
    T.teams.add({ id: "t9", id_club: "club-b", name: "فريق بعيد" });
    T.people.add({ id: "director-a", first_name: "موقّع", second_name: "الاختبار" });
    T.people.add({ id: "staff-a", first_name: "موظف", second_name: "النادي" });
    T.grants.add({ id_user: "u-director", id_club: "club-a", id_team: null, can_sign: true, can_stamp: true, signer_title: "رئيس النادي" });
    T.assets.add({ id: "asset-sig", kind: "signature", file: SIG_FILE, id_club: "club-a", id_team: null, id_user: null });
    T.assets.add({ id: "asset-stamp", kind: "stamp", file: STAMP_FILE, id_club: "club-a", id_team: null, id_user: null });
    T.pins.add({ id_user: "u-director", pin_hash: await PIN_HASH, pin_changed_at: new Date(), failed_count: 0, lock_count: 0, locked_until: null });
};
const PIN = "382917";
const PIN_HASH = hashPin(PIN);

const ctx = (user) => ({ isAuth: true, user, req: { ip: "127.0.0.1", get: () => "test" } });
const director = () => ctx({ id: "u-director", id_person: "director-a", role: "2" });
const staff = () => ctx({ id: "u-staff", id_person: "staff-a", role: "2" });
const otherClub = () => ctx({ id: "u-other", id_person: "director-b", role: "2" });
const team1 = () => ctx({ id: "u-t1", id_person: "manager-t1", role: "3" });
const team2 = () => ctx({ id: "u-t2", id_person: "manager-t2", role: "3" });

const F = feeResolvers.Mutation;
const C = { ...certResolvers.Query, ...certResolvers.Mutation };
const submitted = (over = {}) => T.payments.add({
    fee_type: "team_registration", amount: 100, status: "submitted", id_club: "club-a", id_team: "t1",
    entity_type: null, entity_id: null, note: null, year: 2027, receipt: "r.png", reference_number: "TR-1", ...over,
});
const certsOf = (id_team) => T.certificates.rows.filter((row) => row.id_team === id_team);

// ── المطالبة بسنتها ──
await seed();
T.payments.add({ fee_type: "team_registration", amount: 100, status: "waiting", id_club: "club-a", id_team: "t1", note: "رسوم انتساب الفريق للنادي لعام 2027م", year: null });
const billed = await F.createRequestPayments({}, { content: { fee_type: "team_registration", amount: 100, year: 2027 }, idTeams: ["t1", "t2"] }, director());
await tick();
check("المطالبة تحفظ سنتها", billed.created.map((p) => [p.id_team, p.year]), [["t2", 2027]]);
check("ومن عليه مطالبة 2027 القديمة (سنتها في بيانها) يُتخطّى", billed.skipped.map((t) => t.id), ["t1"]);
check("والملخص يقول السنة", billed.message, "طولب فريق واحد، وتُخطّي فريق واحد عليه مطالبة قائمة بالرسوم نفسها لعام 2027");
check("وإشعار الفريق بلا بيانٍ يذكر السنة", notices.map((n) => n.body), ["رسوم انتساب فريق للنادي: مطلوب دفع 100 ر.ع — لعام 2027م"]);
check("وسنةٌ غير صحيحة تُرفض", await codeOf(() => F.createRequestPayments({}, { content: { fee_type: "team_registration", year: 1800 }, idTeams: ["t2"] }, director())), "YEAR_INVALID");
const other = await F.createRequestPayments({}, { content: { fee_type: "team_registration", amount: 100, year: 2028 }, idTeams: ["t1"] }, director());
check("وسنةٌ أخرى تُطالَب", other.created.map((p) => p.year), [2028]);
check("وسنة الشهادة على المطالبة", feeResolvers.RequestPayment.certificate_year({ fee_type: "team_registration", year: null, note: "لعام 2027م" }), 2027);

// ── اعتماد الإيصال يُنشئ الشهادة «بانتظار التوقيع» ──
await seed();
let pay = submitted();
let result = await F.decidePayment({}, { id: pay.id, status: "accepted" }, staff());
await tick();
check("الاعتماد يُنشئ شهادة السنة بانتظار التوقيع", certsOf("t1").map((c) => [c.year, c.status, c.source, c.id_payment]), [[2027, "pending", "payment", pay.id]]);
check("بقفل صفّ الفريق في المعاملة", teamLocks, 1);
check("ويقول ذلك للنادي", result.message, "اعتُمد الإيصال — وشهادة انتساب الفريق لعام 2027 بانتظار التوقيع في «شهادات الانتساب»");
check("والفريق لا يُبلَّغ بشهادةٍ لم تُوقَّع", notices.map((n) => n.body), ["تم اعتماد إيصال رسوم انتساب فريق للنادي (100 ر.ع)"]);
check("ولا يراها", (await C.teamCertificates({}, {}, team1())).length, 0);
check("والنادي يراها", (await C.teamCertificates({}, { status: "pending" }, staff())).map((c) => [c.teamName, c.statusLabel]), [["فريق النجوم", "بانتظار التوقيع"]]);

const pay2 = submitted({ note: "دفعة ثانية" });
await F.decidePayment({}, { id: pay2.id, status: "accepted" }, staff());
check("شهادةٌ حيّة واحدة لكل فريق في كل سنة", certsOf("t1").length, 1);

// السنة: من البيان، وإلا تسأل نافذة الاعتماد.
await seed();
pay = submitted({ year: null, note: "رسوم انتساب الفريق للنادي لعام 2027م" });
await F.decidePayment({}, { id: pay.id, status: "accepted" }, staff());
check("سنة المطالبة القديمة من بيانها، وتُحفظ عليها", [certsOf("t1")[0]?.year, T.payments.rows.find((p) => p.id === pay.id).year], [2027, 2027]);
pay = submitted({ id_team: "t2", year: null, note: "رسوم الانتساب" });
check("وبلا سنةٍ ولا بيانٍ بها تُطلب السنة", await codeOf(() => F.decidePayment({}, { id: pay.id, status: "accepted" }, staff())), "CERTIFICATE_YEAR_REQUIRED");
check("ولا يُعتمد الإيصال قبلها", T.payments.rows.find((p) => p.id === pay.id).status, "submitted");
await F.decidePayment({}, { id: pay.id, status: "accepted", year: 2027 }, staff());
check("وبالسنة من النافذة تُنشأ", certsOf("t2").map((c) => c.year), [2027]);
const loanPay = submitted({ fee_type: "loan", id_team: "t2", year: null });
await F.decidePayment({}, { id: loanPay.id, status: "accepted" }, staff());
check("وغير الانتساب لا شهادة له", certsOf("t2").length, 1);
const roadPay = submitted({ id_team: "t2", entity_type: "team", entity_id: "t2", year: null, note: "انتساب فريق للنادي" });
await F.decidePayment({}, { id: roadPay.id, status: "accepted" }, staff());
check("ومطالبة المسار تنتظر الاعتماد النهائي", certsOf("t2").length, 1);
const rejectPay = submitted({ id_team: "t2", year: 2029 });
await F.decidePayment({}, { id: rejectPay.id, status: "rejected", note: "غير واضح" }, staff());
check("والرفض لا يُنشئ شيئاً", certsOf("t2").filter((c) => c.year === 2029).length, 0);

// ── التوقيع عند الاعتماد: الرمز يُتحقَّق منه قبل أن يُكتب شيء ──
await seed();
pay = submitted();
check("رمزٌ خاطئ لا يعتمد الإيصال", await codeOf(() => F.decidePayment({}, { id: pay.id, status: "accepted", pin: "111222" }, director())), "WRONG_PIN");
check("ولا يُنشئ شهادة، ويُعدّ المحاولة", [T.payments.rows.find((p) => p.id === pay.id).status, certsOf("t1").length, T.pins.rows[0].failed_count], ["submitted", 0, 1]);
check("وحسابٌ غير مخوَّل يُرفض بسببه", await codeOf(() => F.decidePayment({}, { id: pay.id, status: "accepted", pin: PIN }, staff())), "SIGN_NOT_GRANTED");
notices = [];
result = await F.decidePayment({}, { id: pay.id, status: "accepted", pin: PIN }, director());
await tick();
let issued = certsOf("t1")[0];
check("الرمز الصحيح: يُعتمد الإيصال وتصدر الشهادة", [T.payments.rows.find((p) => p.id === pay.id).status, issued.status, issued.serial], ["accepted", "issued", "AFF-2027-0001"]);
check("ويقول ذلك للنادي", result.message, "اعتُمد الإيصال، وصدرت شهادة انتساب الفريق لعام 2027 (AFF-2027-0001) — وأُبلغ الفريق");
check("ويُبلَّغ الفريق", notices.map((n) => n.body).includes("صدرت شهادة انتساب فريقك لعام 2027 — اطبعها من الصفحة الرئيسية"), true);
check("ويُصفَّر عدّاد المحاولات", T.pins.rows[0].failed_count, 0);
check("وسطرٌ في سجل التوقيع", T.audits.rows.filter((a) => a.action === "sign_certificate").length, 1);
check("وسطرٌ في سجل العمليات", logs.map((l) => l.action_name), ["createTeamCertificate", "signTeamCertificates"]);

// بيانات الإشهار ناقصة: لا تُهدر محاولة، ولا يُعتمد بالرمز.
await seed();
T.clubs.rows[0].decree_number = null;
pay = submitted();
check("بلا رقم إشهار يُرفض التوقيع: «أكمل بيانات الإشهار»", await codeOf(() => F.decidePayment({}, { id: pay.id, status: "accepted", pin: PIN }, director())), "CERTIFICATE_DATA_MISSING");
check("ولا يُعتمد شيء", [T.payments.rows[0].status, certsOf("t1").length], ["submitted", 0]);
await F.decidePayment({}, { id: pay.id, status: "accepted" }, director());
check("وبلا رمز يُعتمد الإيصال وتنتظر الشهادة", certsOf("t1").map((c) => c.status), ["pending"]);
check("والتوقيع اللاحق يُرفض كذلك", await codeOf(() => C.signTeamCertificates({}, { ids: [certsOf("t1")[0].id], pin: PIN }, director())), "CERTIFICATE_DATA_MISSING");
check("قبل أن يُمسّ الرمز", T.pins.rows[0].failed_count, 0);
check("والنادي يرى لماذا", (await C.certificateSigning({}, {}, director())).dataProblem.startsWith("أكمل بيانات الإشهار"), true);

// ── توقيع كل المنتظر برمزٍ واحد ──
await seed();
await F.decidePayment({}, { id: submitted().id, status: "accepted" }, staff());
await F.decidePayment({}, { id: submitted({ id_team: "t2" }).id, status: "accepted" }, staff());
const pending = await C.teamCertificates({}, { status: "pending" }, director());
check("المنتظرة شهادتان", pending.length, 2);
check("الفريق لا يوقّع", await codeOf(() => C.signTeamCertificates({}, { ids: pending.map((c) => c.id), pin: PIN }, team1())), "CERTIFICATE_CLUB_ONLY");
check("ولا نادٍ آخر", await codeOf(() => C.signTeamCertificates({}, { ids: pending.map((c) => c.id), pin: PIN }, otherClub())), "CERTIFICATE_FORBIDDEN");
check("والرمز مطلوب", await codeOf(() => C.signTeamCertificates({}, { ids: pending.map((c) => c.id), pin: "" }, director())), "WRONG_PIN");
check("والخاطئ يُعدّ", T.pins.rows[0].failed_count, 1);
check("والمخوَّل يرى أنه يوقّع، وبالختم", await C.certificateSigning({}, {}, director()), { canSign: true, withStamp: true, blocker: null, dataProblem: null });
check("وغير المخوَّل يرى لماذا", (await C.certificateSigning({}, {}, staff())).blocker.includes("غير مخوّل"), true);
notices = []; logs = []; certLocks = [];
const signed = await C.signTeamCertificates({}, { ids: [...pending.map((c) => c.id)].reverse(), pin: PIN }, director());
await tick();
check("الرمز مرةً واحدة يوقّع الكل", [signed.signed, signed.skipped, signed.message], [2, 0, "صدرت شهادتان — وأُبلغت فرقها"]);
check("بأرقامٍ متتالية لكل نادٍ في كل سنة", T.certificates.rows.map((c) => c.serial).sort(), ["AFF-2027-0001", "AFF-2027-0002"]);
check("وتُقفل الصفوف بترتيبٍ واحد", certLocks.slice(-2), [...pending.map((c) => String(c.id))].sort());
check("ولكلٍّ توقيعه في document_signatures بالختم", T.docSigs.rows.map((d) => [d.doc_type, d.with_stamp, d.id_signature_asset, d.id_stamp_asset, d.signer_title]),
    [["team_certificate", true, "asset-sig", "asset-stamp", "رئيس نادي الاختبار الرياضي"], ["team_certificate", true, "asset-sig", "asset-stamp", "رئيس نادي الاختبار الرياضي"]]);
check("ويُبلَّغ كل فريق", notices.map((n) => n.id_team).sort(), ["t1", "t2"]);
check("وسطرٌ لكلٍّ في سجل العمليات", logs.map((l) => [l.action_name, l.entity_type]), [["signTeamCertificates", "TeamCertificate"], ["signTeamCertificates", "TeamCertificate"]]);
check("وما صدر لا يُوقَّع ثانية", await codeOf(() => C.signTeamCertificates({}, { ids: pending.map((c) => c.id), pin: PIN }, director())), "NOTHING_TO_SIGN");

// ── اللقطة ثابتة، والصورتان للفريق وناديه وحدهما ──
const first = T.certificates.rows.find((c) => c.id_team === "t1");
Object.assign(T.clubs.rows[0], { name: "اسمٌ جديد للنادي", decree_number: "999", decree_year: 2025, logo: "new.png" });
Object.assign(T.teams.rows[0], { name: "اسمٌ جديد للفريق" });
let seen = await C.teamCertificate({}, { id: first.id }, team1());
check("تعديل بيانات النادي بعد التوقيع لا يغيّر الشهادة",
    [seen.clubName, seen.teamName, seen.decreeText, seen.clubLogo, seen.title, seen.signerTitle, seen.serial],
    ["نادي الاختبار الرياضي", "فريق النجوم", "218 / 2022م", "club-a.png", "شهادة انتساب فريق النجوم", "رئيس نادي الاختبار الرياضي", "AFF-2027-0001"]);
check("والنص باللقطة", seen.body.includes("رقم 218 / 2022م بإشهار نادي الاختبار الرياضي"), true);
const field = (name, view, context) => certResolvers.TeamCertificate[name](view, {}, context);
check("التوقيع صالح", await field("signatureValid", seen, team1()), true);
check("والفريق يأخذ الصورتين data URL", [String(await field("signatureImage", seen, team1())).startsWith("data:image/png;base64,"), String(await field("stampImage", seen, team1())).startsWith("data:image/png;base64,")], [true, true]);
const clubView = await C.teamCertificate({}, { id: first.id }, director());
check("وناديه كذلك", String(await field("signatureImage", clubView, director())).startsWith("data:image/png;base64,"), true);
// «الصورة فيها الاسم والصفة» (2026-12-31): من صورة التوقيع التي وُقّعت بها، فيسري على ما صدر قبله.
check("الخيار مطفأ: الاسم والصفة تحت التوقيع", await field("signerInImage", seen, team1()), false);
T.assets.rows.find((a) => a.id === "asset-sig").name_in_image = true;
check("وتشغيله بعد الصدور يسري على الشهادة", [await field("signerInImage", seen, team1()), await field("signerInImage", clubView, director())], [true, true]);
T.assets.rows.find((a) => a.id === "asset-sig").name_in_image = false;
check("وفريقٌ آخر لا يقرؤها أصلاً", await codeOf(() => C.teamCertificate({}, { id: first.id }, team2())), "CERTIFICATE_NOT_FOUND");
check("ولا نادٍ آخر", await codeOf(() => C.teamCertificate({}, { id: first.id }, otherClub())), "CERTIFICATE_NOT_FOUND");
first.club_name = "عُدّل في القاعدة";
seen = await C.teamCertificate({}, { id: first.id }, team1());
T.assets.rows.find((a) => a.id === "asset-sig").name_in_image = true;
check("وشهادةٌ عُدّل صفّها بعد توقيعها لا يظهر عليها التوقيع — ولا الخيار", [await field("signatureValid", seen, team1()), await field("signatureImage", seen, team1()), await field("signerInImage", seen, team1())], [false, null, false]);
T.assets.rows.find((a) => a.id === "asset-sig").name_in_image = false;
first.club_name = "نادي الاختبار الرياضي";

// ── الإلغاء ──
check("الإلغاء بسببٍ مكتوب", await codeOf(() => C.cancelTeamCertificate({}, { id: first.id, reason: " " }, director())), "REASON_REQUIRED");
check("ولا يلغيها الفريق", await codeOf(() => C.cancelTeamCertificate({}, { id: first.id, reason: "x" }, team1())), "CERTIFICATE_FORBIDDEN");
notices = []; logs = [];
certLocks = [];
const cancelled = await C.cancelTeamCertificate({}, { id: first.id, reason: "اعتُمد الإيصال خطأً" }, staff());
await tick();
check("والإلغاء يقرأ الصف تحت قفله", certLocks, [String(first.id)]);
check("تُلغى ويبقى صفّها", [cancelled.status, cancelled.statusLabel, cancelled.cancelReason, T.certificates.rows.some((row) => row.id === first.id)], ["cancelled", "ملغاة", "اعتُمد الإيصال خطأً", true]);
check("ويُبلَّغ الفريق بسببها", notices.map((n) => n.body), ["أُلغيت شهادة انتساب فريقك لعام 2027 — السبب: اعتُمد الإيصال خطأً"]);
check("ويُسجَّل الإلغاء", logs.map((l) => l.action_name), ["cancelTeamCertificate"]);
const teamList = await C.teamCertificates({}, {}, team1());
check("والفريق يراها ملغاة لا سارية، وبلا صورتين", [teamList.map((c) => c.status), await field("signatureImage", teamList[0], team1())], [["cancelled"], null]);
check("والملغاة لا تُلغى ثانية", await codeOf(() => C.cancelTeamCertificate({}, { id: first.id, reason: "x" }, director())), "CERTIFICATE_CANCELLED");
await F.decidePayment({}, { id: submitted({ note: "إيصالٌ صحيح" }).id, status: "accepted" }, staff());
check("والملغاة لا تحجب شهادةً جديدة للسنة نفسها", certsOf("t1").map((c) => c.status), ["cancelled", "pending"]);

// ── الاعتماد النهائي على المسار ──
await seed();
const flowRow = (over) => {
    const row = T.flows.add({ request_type: "team_registration", entity_type: "team", entity_id: "t2", id_club: "club-a", id_team: "t2", stage: "paid_review", fee_waived: false, id_payment: null, ...over });
    return row;
};
const roadClaim = T.payments.add({ fee_type: "team_registration", amount: 100, status: "submitted", id_club: "club-a", id_team: "t2", entity_type: "team", entity_id: "t2", note: "انتساب فريق للنادي", year: null });
let flow = flowRow({ id_payment: roadClaim.id });
let moved = await advanceFlow({ flow, to: "approved", by: "club", id_user: "u-staff" });
await tick();
const year = fees.defaultClaimYear(new Date());
check("الاعتماد النهائي يمضي", moved.ok, true);
check("ويُنشئ شهادة السنة المقترحة (القادمة في نوفمبر وديسمبر) بانتظار التوقيع", certsOf("t2").map((c) => [c.year, c.status, c.source, c.id_flow, c.id_payment]), [[year, "pending", "road", flow.id, roadClaim.id]]);
await seed();
flow = flowRow({ fee_waived: true, reason: "إعفاء بقرار المجلس" });
await advanceFlow({ flow, to: "approved", by: "club", id_user: "u-staff" });
check("والمعتمد بإعفاءٍ مكتوب تُنشأ شهادته كذلك، معلَّمةً به", certsOf("t2").map((c) => [c.status, c.fee_waived]), [["pending", true]]);
await advanceFlow({ flow: flowRow({}), to: "approved", by: "club" });
check("ولا تتكرر للسنة نفسها", certsOf("t2").length, 1);

// سنة الطريق: القادمة في نوفمبر وديسمبر — فريقٌ اعتُمد في 28 ديسمبر لا تنتهي شهادته بعد ثلاثة أيام.
check("سنة الطريق: اعتمادٌ في 28 ديسمبر شهادته للسنة القادمة", fees.roadCertificateYear(null, new Date("2026-12-28T10:00:00Z")), 2027);
check("وفي يونيو لسنته", fees.roadCertificateYear(null, new Date("2026-06-10T10:00:00Z")), 2026);
check("وسنة مطالبته تغلب إن عُرفت", fees.roadCertificateYear({ fee_type: "team_registration", note: "لعام 2026م" }, new Date("2026-12-28T10:00:00Z")), 2026);

// ── «إصدار شهادة»: ما اعتُمد قبل الشهادات، أو بعد إلغاء الخاطئة (المراجعة، 2026-12-21) ──
await seed();
const oldClaim = T.payments.add({ fee_type: "team_registration", amount: 100, status: "accepted", id_club: "club-a", id_team: "t1", entity_type: null, entity_id: null, note: "رسوم انتساب الفريق للنادي لعام 2027م", year: null });
T.payments.add({ fee_type: "team_registration", amount: 100, status: "accepted", id_club: "club-a", id_team: "t1", entity_type: null, entity_id: null, note: null, year: 2025 });
const roadDone = T.flows.add({ request_type: "team_registration", entity_type: "team", entity_id: "t2", id_club: "club-a", id_team: "t2", stage: "approved", fee_waived: true, id_payment: null, updatedAt: new Date("2026-12-28T10:00:00Z") });
T.events.add({ id_flow: roadDone.id, stage: "approved", createdAt: new Date("2026-12-28T10:00:00Z") });
const Q = certResolvers.Query;
let candidates = await Q.certificateCandidates({}, {}, director());
check("الفرق المستحقة بلا شهادة: إيصالٌ قديم سنته في بيانه، وطريقٌ اعتُمد في ديسمبر",
    candidates.map((c) => [c.teamName, c.year, c.source, c.fee_waived]), [["فريق النجوم", 2027, "payment", false], ["فريق الأمل", 2027, "road", true]]);
check("ولا تُقترح السنوات المنقضية", candidates.some((c) => c.year === 2025), false);
check("ولفريقٍ بعينه", (await Q.certificateCandidates({}, { idTeam: "t2" }, director())).map((c) => c.id_team), ["t2"]);
check("والفريق لا يرى المرشّحين", (await Q.certificateCandidates({}, {}, team1())).length, 0);
check("الفريق لا يُصدر", await codeOf(() => C.issueTeamCertificate({}, { idTeam: "t1", year: 2027 }, team1())), "CERTIFICATE_FORBIDDEN");
check("ولا نادٍ آخر", await codeOf(() => C.issueTeamCertificate({}, { idTeam: "t1", year: 2027 }, otherClub())), "CERTIFICATE_FORBIDDEN");
check("ولا سنةٌ بلا ما يستحقها", await codeOf(() => C.issueTeamCertificate({}, { idTeam: "t1", year: 2028 }, director())), "CERTIFICATE_NOT_ELIGIBLE");
logs = []; teamLocks = 0;
const reissued = await C.issueTeamCertificate({}, { idTeam: "t1", year: 2027 }, staff());
check("«إصدار شهادة» يُنشئها بانتظار التوقيع، مربوطةً بإيصالها، بالقفل نفسه",
    [reissued.status, reissued.year, certsOf("t1")[0].source, certsOf("t1")[0].id_payment, teamLocks], ["pending", 2027, "payment", oldClaim.id, 1]);
check("ويُسجَّل الإصدار", logs.map((l) => [l.action_name, l.action_type]), [["issueTeamCertificate", "Create"]]);
check("ولا ثانية للسنة نفسها", await codeOf(() => C.issueTeamCertificate({}, { idTeam: "t1", year: 2027 }, director())), "CERTIFICATE_EXISTS");
check("ولا يبقى في المرشّحين", (await Q.certificateCandidates({}, {}, director())).map((c) => c.id_team), ["t2"]);
const viaRoad = await C.issueTeamCertificate({}, { idTeam: "t2", year: 2027 }, director());
check("والطريق المعتمد بإعفاء يُصدر شهادته مربوطةً بمساره", [viaRoad.source, viaRoad.fee_waived, certsOf("t2")[0].id_flow], ["road", true, roadDone.id]);
await C.cancelTeamCertificate({}, { id: reissued.id, reason: "صدرت لفريقٍ آخر خطأً" }, director());
check("بعد إلغاء الخاطئة يعود الفريق إلى المرشّحين", (await Q.certificateCandidates({}, { idTeam: "t1" }, director())).map((c) => c.year), [2027]);
const replacement = await C.issueTeamCertificate({}, { idTeam: "t1", year: 2027 }, director());
check("فتُصدر له شهادةٌ بديلة، وتبقى الملغاة في السجل", certsOf("t1").map((c) => c.status).sort(), ["cancelled", "pending"]);
check("والبديلة جديدة", replacement.id !== reissued.id, true);
check("والسنة غير الصحيحة تُرفض", await codeOf(() => C.issueTeamCertificate({}, { idTeam: "t1", year: 1990 }, director())), "YEAR_INVALID");

// ── «الصفة في التوقيع» في الإعدادات ──
await seed();
M.User.findAll = async () => [{ id: "u-director", id_person: "director-a" }, { id: "u-staff", id_person: "staff-a" }];
M.SignatureAsset.findAll = async () => [];
M.SignatureAuditLog.findAll = async () => [];
M.SignaturePin.findAll = async () => [];
M.ClubManagement.findAll = async () => [{ id_person: "director-a", role: "1" }, { id_person: "staff-a", role: "2" }];
const S = signatureResolvers.Mutation;
let settings = await S.setSignatureGrant({}, { idUser: "u-staff", canSign: true, canStamp: false, signerTitle: "  أمين السر " }, director());
check("تُحفظ الصفة مع التخويل", T.grants.rows.find((g) => g.id_user === "u-staff").signer_title, "أمين السر");
check("وتعود في الإعدادات", settings.accounts.find((a) => a.idUser === "u-staff").signerTitle, "أمين السر");
await S.setSignatureGrant({}, { idUser: "u-staff", canSign: true, canStamp: true }, director());
check("ومفتاح الختم لا يمحوها", T.grants.rows.find((g) => g.id_user === "u-staff").signer_title, "أمين السر");
await S.setSignatureGrant({}, { idUser: "u-staff", canSign: true, canStamp: true, signerTitle: "" }, director());
check("والفارغة تمحوها", T.grants.rows.find((g) => g.id_user === "u-staff").signer_title, null);

// ── بيانات الشهادة ──
await seed();
check("النادي يقرأ بياناته والمقترح", (await C.clubCertificateInfo({}, {}, staff())).default_directorate, "إدارة الثقافة والرياضة والشباب بمحافظة شمال الباطنة");
check("ويحفظها مدير التوقيع", (await C.saveClubCertificateInfo({}, { content: { decree_number: "٣٠٠", decree_year: 2023, name_en: "Test Sports Club" } }, director())).decree_number, "300");
check("لا غيره من حسابات النادي", await codeOf(() => C.saveClubCertificateInfo({}, { content: { decree_number: "1" } }, staff())), "FORBIDDEN_CERTIFICATE_INFO");
check("ولا نادٍ لنادٍ آخر", await codeOf(() => C.saveClubCertificateInfo({}, { idClub: "club-b", content: { decree_number: "1" } }, director())), "FORBIDDEN_CERTIFICATE_INFO");
check("ولا الفريق", await codeOf(() => C.clubCertificateInfo({}, {}, team1())), "FORBIDDEN_CERTIFICATE_INFO");
const admin = ctx({ id: "u-admin", role: "1" });
check("والسوبر أدمن لأي نادٍ", (await C.saveClubCertificateInfo({}, { idClub: "club-b", content: { decree_number: "12", decree_year: 2001, directorate_ar: "إدارة مخصّصة" } }, admin)).problem, null);
check("والمدخل الخاطئ يُرفض", await codeOf(() => C.saveClubCertificateInfo({}, { content: { name_en: "نادي" } }, director())), "CERTIFICATE_INFO_INVALID");

// ── أقسام النادي: التوقيع يكفيه «المراسلات» أو «الفرق» ──
const guarded = clubModuleGuardTransformer(makeExecutableSchema({
    typeDefs: "type Query { ok: Boolean } type Mutation { signTeamCertificates: Boolean setSignaturePin: Boolean signMessage: Boolean cancelTeamCertificate: Boolean issueTeamCertificate: Boolean saveClubCertificateInfo: Boolean }",
    resolvers: { Mutation: { signTeamCertificates: () => true, setSignaturePin: () => true, signMessage: () => true, cancelTeamCertificate: () => true, issueTeamCertificate: () => true, saveClubCertificateInfo: () => true } },
}));
const run = async (field, disabled) => {
    T.clubs.rows[0].disabled_modules = disabled;
    const out = await graphql({ schema: guarded, source: `mutation { ${field} }`, contextValue: director() });
    return out.errors ? out.errors[0].extensions.code : out.data[field];
};
check("المراسلات مُطفأة: التوقيع والشهادات تعمل بـ«الفرق»", [await run("signTeamCertificates", '["messages"]'), await run("setSignaturePin", '["messages"]')], [true, true]);
check("وتوقيع الرسالة لا", await run("signMessage", '["messages"]'), "MODULE_DISABLED");
check("الفرق مُطفأة: الإعدادات بالمراسلات، والإلغاء لا", [await run("setSignaturePin", '["teams","members"]'), await run("cancelTeamCertificate", '["teams","members"]')], [true, "MODULE_DISABLED"]);
check("والقسمان مُطفآن: يُرفض", await run("setSignaturePin", '["messages","teams","members"]'), "MODULE_DISABLED");
check("وعمليات الشهادة نفسها تتبع «الفرق» وحدها، كصفحتها",
    await Promise.all(["signTeamCertificates", "issueTeamCertificate", "saveClubCertificateInfo"].map((name) => run(name, '["teams","members"]'))),
    ["MODULE_DISABLED", "MODULE_DISABLED", "MODULE_DISABLED"]);

// ── الترحيل ──
const here = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.join(here, "../deploy/sql/2026-12-20_team_certificates.sql"), "utf8");
const code = sql.replace(/--.*$/gm, "");
check("الترحيل إضافي: لا حذف ولا تعديل صفوف ولا ترحيل بيانات", /\b(DROP|DELETE|UPDATE|TRUNCATE|INSERT)\b/i.test(code), false);
check("وكل عمودٍ مضاف بحارس information_schema", (code.match(/ALTER TABLE/g) || []).length, (code.match(/information_schema\.COLUMNS/g) || []).length);
check("والجداول CREATE TABLE IF NOT EXISTS", (code.match(/CREATE TABLE IF NOT EXISTS/g) || []).length, 2);
const Sequelize = (await import("sequelize")).default;
const db = new Sequelize("mysql://u:p@127.0.0.1:1/x", { logging: false });
const columnsOf = (name) => (code.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\(([\\s\\S]*?)\\) ENGINE`))?.[1] || "")
    .split("\n").map((line) => line.trim()).filter((line) => line && !/^(PRIMARY|UNIQUE|KEY)\b/.test(line))
    .map((line) => line.split(/\s+/)[0]).sort();
for (const [file, name] of [["TeamCertificate", "team_certificates"], ["DocumentSignature", "document_signatures"]]) {
    const { default: define } = await import(`../src/Models/${file}.mjs`);
    const model = define(db, Sequelize);
    check(`النموذج ${file} يطابق جدول ${name}`, Object.keys(model.rawAttributes).sort(), columnsOf(name));
}
for (const [file, column] of [["Club", "decree_number"], ["Club", "decree_year"], ["Club", "name_en"], ["Club", "directorate_ar"], ["RequestPayment", "year"], ["SignatureGrant", "signer_title"]]) {
    const { default: define } = await import(`../src/Models/${file}.mjs`);
    check(`${file}.${column} في النموذج وفي الترحيل`, [column in define(db, Sequelize).rawAttributes, code.includes(`ADD COLUMN ${column} `)], [true, true]);
}
await db.close();

fs.rmSync(process.env.SIGNATURES_DIR, { recursive: true, force: true });
console.error = quiet;
console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
