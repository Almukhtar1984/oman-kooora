// اللوائح والأنظمة (العميل، 2026-12-24): من يقرأ ومن يكتب، وPDF وحده، والنسخ، والإشعار.
//
// العالم نفسه الذي في test-access-scope.mjs (support/accessWorld.mjs): ناديان وفرقهما
// وثمانية عشر سائلاً. والقاعدة:
//   - النادي يضيف ويعدّل وينشر ويخفي ويحذف في ناديه، والسوبر أدمن في كل نادٍ؛
//   - الفريق يقرأ ما نشره ناديه وحده، ويحمّله، ولا يكتب شيئاً؛
//   - الملف PDF وحده، واستبداله يزيد الإصدار ولا يمحو السابق؛
//   - النشر وإصدارٌ جديد للائحةٍ منشورة يُشعران فرق النادي.
//
//   node tests/test-club-regulations.mjs

import fs from "node:fs";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const A = "club-a", B = "club-b";
const OLD = { createdAt: "2026-12-01T08:00:00.000Z", updatedAt: "2026-12-01T08:00:00.000Z" };
const extra = () => ({
    ClubRegulation: [
        { id: "rg-a-pub", id_club: A, title: "لائحة الانضباط", description: "مختصر", file: "a-pub-2.PDF", version: 2, status: "published", published_at: "2026-12-10T08:00:00.000Z", ...OLD },
        { id: "rg-a-draft", id_club: A, title: "نظام العضوية", description: null, file: "a-draft-1.PDF", version: 1, status: "draft", published_at: null, ...OLD },
        { id: "rg-b-pub", id_club: B, title: "لائحة نادي ب", description: null, file: "b-pub-1.PDF", version: 1, status: "published", published_at: "2026-12-05T08:00:00.000Z", ...OLD },
        { id: "rg-a-gone", id_club: A, title: "محذوفة", file: "a-gone.PDF", version: 1, status: "published", deletedAt: "2026-12-02T08:00:00.000Z", ...OLD },
    ],
    ClubRegulationVersion: [
        { id: "rv-a-pub-1", id_regulation: "rg-a-pub", version: 1, file: "a-pub-1.PDF", ...OLD },
        { id: "rv-a-pub-2", id_regulation: "rg-a-pub", version: 2, file: "a-pub-2.PDF", ...OLD },
        { id: "rv-a-draft-1", id_regulation: "rg-a-draft", version: 1, file: "a-draft-1.PDF", ...OLD },
        { id: "rv-b-pub-1", id_regulation: "rg-b-pub", version: 1, file: "b-pub-1.PDF", ...OLD },
    ],
});
const { seed, context, as, door, written, WHO, CLUB_A, check, title, done } = accessWorld(server, extra);

const PDF = "%PDF-1.4\n% لائحة\n";
const pdf = (name = "لائحة.pdf", content = PDF) => server.upload(name, content);
const privateFiles = () => (fs.existsSync(process.env.PRIVATE_FILES_DIR) ? fs.readdirSync(process.env.PRIVATE_FILES_DIR) : []);
const notices = () => server.rows("Notification").map((row) => [row.id_team, row.body]);
// ما يُسأل في طلبٍ بعد آخر: الحالة تبقى بينهما (as يعيد العالم من أوله في كل مرة).
const fresh = () => server.load(seed());
const ask = (who, source, variables) => server.ask(context(who), source, variables);

const LIST = `query ($idClub: ID) { clubRegulations(idClub: $idClub) { id title status version file canEdit versions { version file } } }`;
const ids = (answer) => (answer.data?.clubRegulations || null)?.map((row) => row.id) ?? answer.error?.code ?? "NO_DATA";

// ══ القراءة ══
title("من يقرأ ماذا");
{
    const expect = {
        owner: "CLUB_REQUIRED",
        "manager-a": ["rg-a-pub", "rg-a-draft"], "helper-a": ["rg-a-pub", "rg-a-draft"],
        "manager-b": ["rg-b-pub"],
        "coach-a1": ["rg-a-pub"], "helper-a1": ["rg-a-pub"], "coach-a2": ["rg-a-pub"],
        "coach-b1": ["rg-b-pub"],
    };
    for (const [who, name] of Object.entries(WHO)) {
        const answer = await as(who, LIST, {});
        if (who in expect) check(`${name}: ${JSON.stringify(expect[who])}`, ids(answer), expect[who]);
        else check(`${name}: يُرفض`, [Boolean(answer.error), answer.data?.clubRegulations ?? null], [true, null]);
    }
    check("السوبر أدمن يسمّي النادي فيرى لوائحه كلها", ids(await as("owner", LIST, { idClub: A })), ["rg-a-pub", "rg-a-draft"]);
    check("ونادٍ يسمّي نادياً آخر يُرفض، لا يُحوَّل إلى ناديه", ids(await as("manager-b", LIST, { idClub: A })), "FORBIDDEN");
    check("والفريق كذلك", ids(await as("coach-b1", LIST, { idClub: A })), "FORBIDDEN");
    check("والفريق يسمّي ناديه فيرى منشوراته", ids(await as("coach-a1", LIST, { idClub: A })), ["rg-a-pub"]);
    check("والمحذوفة لا تظهر لأحد", ids(await as("owner", LIST, { idClub: A })).includes("rg-a-gone"), false);

    const club = (await as("manager-a", LIST, {})).data.clubRegulations[0];
    check("النادي يعدّل لائحته ويرى نسخها كلها، الأحدث أولاً", [club.canEdit, club.versions.map((v) => v.version)], [true, [2, 1]]);
    check("وكل نسخة برابطٍ موقّع", club.versions.every((v) => /^s\/\d+\/[\w-]{43}\/a-pub-\d\.PDF$/.test(v.file)), true);
    const team = (await as("coach-a1", LIST, {})).data.clubRegulations[0];
    check("الفريق لا يعدّل، ولا يرى النسخ السابقة", [team.canEdit, team.versions], [false, []]);
    check("ويحمّل الأخيرة برابطٍ موقّع", [team.version, /^s\/\d+\/[\w-]{43}\/a-pub-2\.PDF$/.test(team.file)], [2, true]);
}

// ══ الكتابة: من يمرّ ══
const CREATE = "mutation ($c: contentClubRegulation!) { createClubRegulation(content: $c) { id status version } }";
const UPDATE = "mutation ($id: ID!, $c: contentClubRegulation!) { updateClubRegulation(id: $id, content: $c) { id version status } }";
const STATUS = "mutation ($id: ID!, $s: String!) { setClubRegulationStatus(id: $id, status: $s) { id status } }";
const DELETE = "mutation ($id: ID!) { deleteClubRegulation(id: $id) { status } }";

await door("createClubRegulation في نادي أ", CREATE, async () => ({ c: { title: "لائحة", file: await pdf(), id_club: A } }), CLUB_A);
await door("createClubRegulation بلا نادٍ مسمّى", CREATE, async () => ({ c: { title: "لائحة", file: await pdf() } }), ["manager-a", "helper-a", "manager-b"]);
await door("updateClubRegulation: العنوان", UPDATE, { id: "rg-a-pub", c: { title: "لائحة الانضباط 2027" } }, CLUB_A);
await door("updateClubRegulation: استبدال الملف", UPDATE, async () => ({ id: "rg-a-pub", c: { file: await pdf() } }), CLUB_A);
await door("updateClubRegulation: لائحة نادي ب", UPDATE, { id: "rg-b-pub", c: { title: "ع" } }, ["owner", "manager-b"]);
await door("setClubRegulationStatus: نشر مسودة", STATUS, { id: "rg-a-draft", s: "published" }, CLUB_A);
await door("setClubRegulationStatus: إخفاء منشورة", STATUS, { id: "rg-a-pub", s: "draft" }, CLUB_A);
await door("deleteClubRegulation", DELETE, { id: "rg-a-pub" }, CLUB_A);
await door("deleteClubRegulation: لائحة نادي ب", DELETE, { id: "rg-b-pub" }, ["owner", "manager-b"]);

title("ما يُكتب");
{
    const { writes, data } = await as("manager-a", CREATE, { c: { title: "  لائحة الملاعب ", description: " وصف ", file: await pdf(), id_club: A } });
    const [row] = written(writes, "ClubRegulation.create");
    const [version] = written(writes, "ClubRegulationVersion.create");
    check("تُحفظ مسودةً بإصدارها الأول، وعنوانها ووصفها مقصوصان",
        [row.status, row.version, row.title, row.description, row.id_club, row.id_created_by, data.createClubRegulation.status],
        ["draft", 1, "لائحة الملاعب", "وصف", A, "u-manager-a", "draft"]);
    check("والنسخة الأولى بالملف نفسه", [version.version, version.file, version.id_uploaded_by], [1, row.file, "u-manager-a"]);
    check("في المجلد الخاص", privateFiles().includes(row.file), true);
    check("ولا إشعار لمسودة", notices(), []);

    const helper = await as("helper-a", CREATE, { c: { title: "ل", file: await pdf(), id_club: B } });
    check("الحساب الفرعي لا يكتب في نادٍ آخر", [helper.error?.code, helper.writes], ["FORBIDDEN", []]);
    const owner = await as("owner", CREATE, { c: { title: "ل", file: await pdf() } });
    check("والسوبر أدمن يسمّي النادي", [owner.error?.code, owner.writes], ["CLUB_REQUIRED", []]);
    const ghost = await as("owner", CREATE, { c: { title: "ل", file: await pdf(), id_club: "no-club" } });
    check("ونادياً موجوداً", [ghost.error?.code, ghost.writes], ["NOT_FOUND", []]);
}
{
    fresh();
    await ask("manager-a", CREATE, { c: { title: "لائحة", file: await pdf(), id_club: A, publish: true } });
    check("«حفظ ونشر» تُنشر وتُشعر فرق النادي كلها، لا غيرها",
        [server.rows("ClubRegulation").at(-1).status, Boolean(server.rows("ClubRegulation").at(-1).published_at), notices().map(([team]) => team).sort()],
        ["published", true, ["a1", "a2"]]);
    check("والإشعار يسمّي اللائحة", notices()[0][1], "نشر النادي «لائحة» — في «اللوائح والأنظمة»");
}

// ══ PDF وحده ══
title("PDF وحده");
for (const name of ["rules.docx", "rules.png", "rules.pdf.exe", "rules"]) {
    const before = privateFiles().length;
    const answer = await as("manager-a", CREATE, { c: { title: "ل", file: await pdf(name), id_club: A } });
    check(`${name}: يُرفض برسالةٍ عربية ولا يُكتب شيء`, [answer.error?.code, /PDF/.test(answer.error?.message) && /[؀-ۿ]/.test(answer.error?.message), answer.writes, privateFiles().length], ["ONLY_PDF", true, [], before]);
}
{
    const before = privateFiles().length;
    const fake = await as("manager-a", CREATE, { c: { title: "ل", file: await pdf("virus.pdf", "MZ\x90\x00 not a pdf"), id_club: A } });
    check("ملفٌ آخر سُمّي .pdf يُرفض، ويُمحى ما كُتب منه", [fake.error?.code, fake.writes, privateFiles().length], ["ONLY_PDF", [], before]);
    const upper = await as("manager-a", CREATE, { c: { title: "ل", file: await pdf("RULES.PDF"), id_club: A } });
    check("والامتداد بحروفٍ كبيرة PDF", [upper.error, written(upper.writes, "ClubRegulation.create").length], [null, 1]);
    const lead = await as("manager-a", CREATE, { c: { title: "ل", file: await pdf("lead.pdf", `\uFEFF\n${PDF}`), id_club: A } });
    check("وPDF ببضع بايتاتٍ قبل رأسه يُقبل", lead.error, null);
    const swap = await as("manager-a", UPDATE, { id: "rg-a-pub", c: { file: await pdf("new.docx") } });
    check("والاستبدال كذلك: PDF وحده", [swap.error?.code, swap.writes], ["ONLY_PDF", []]);
    const none = await as("manager-a", CREATE, { c: { title: "ل", id_club: A } });
    check("ولا لائحة بلا ملف", [none.error?.code, none.writes], ["FILE_REQUIRED", []]);
    const untitled = await as("manager-a", CREATE, { c: { title: "  ", file: await pdf(), id_club: A } });
    check("ولا بلا عنوان", [untitled.error?.code, untitled.writes], ["TITLE_REQUIRED", []]);
    const cleared = await as("manager-a", UPDATE, { id: "rg-a-pub", c: { title: "" } });
    check("ولا يُمحى العنوان في التعديل", [cleared.error?.code, cleared.writes], ["TITLE_REQUIRED", []]);
    const badStatus = await as("manager-a", STATUS, { id: "rg-a-pub", s: "archived" });
    check("والحالة منشورة أو مسودة", [badStatus.error?.code, badStatus.writes], ["INVALID_STATUS", []]);
}

// ══ النسخ ══
title("النسخ");
{
    fresh();
    const answer = await ask("manager-a", UPDATE, { id: "rg-a-pub", c: { file: await pdf("v3.pdf") } });
    const row = server.row("ClubRegulation", "rg-a-pub");
    const versions = server.rows("ClubRegulationVersion").filter((v) => v.id_regulation === "rg-a-pub").map((v) => [v.version, v.file]);
    check("الاستبدال يزيد الإصدار ويحفظ الملف الجديد", [answer.data.updateClubRegulation.version, row.version, row.file !== "a-pub-2.PDF"], [3, 3, true]);
    check("والنسختان السابقتان باقيتان كما هما", versions.slice(0, 2), [[1, "a-pub-1.PDF"], [2, "a-pub-2.PDF"]]);
    check("والثالثة بالملف الجديد", versions[2], [3, row.file]);
    check("وفرق النادي يصلها الإصدار الجديد", notices().map(([team, body]) => [team, body.includes("الإصدار 3")]).sort(), [["a1", true], ["a2", true]]);

    const team = (await ask("coach-a1", LIST, {})).data.clubRegulations.find((r) => r.id === "rg-a-pub");
    check("والفريق يحمّل الأخير", [team.version, team.file.endsWith(`/${row.file}`)], [3, true]);
    const club = (await ask("manager-a", LIST, {})).data.clubRegulations.find((r) => r.id === "rg-a-pub");
    check("وناديه يرى النسخ الثلاث", club.versions.map((v) => v.version), [3, 2, 1]);

    await ask("manager-a", UPDATE, { id: "rg-a-pub", c: { file: await pdf("v4.pdf") } });
    check("والاستبدال التالي الإصدار 4", server.row("ClubRegulation", "rg-a-pub").version, 4);
}
{
    fresh();
    await ask("manager-a", UPDATE, { id: "rg-a-pub", c: { title: "لائحة الانضباط المعدّلة", description: "" } });
    const row = server.row("ClubRegulation", "rg-a-pub");
    check("تعديل العنوان والوصف لا يغيّر الإصدار ولا يُشعر أحداً", [row.title, row.description, row.version, notices()], ["لائحة الانضباط المعدّلة", null, 2, []]);

    await ask("manager-a", UPDATE, { id: "rg-a-draft", c: { file: await pdf() } });
    check("واستبدال ملف مسودة يزيد إصدارها ولا يُشعر أحداً", [server.row("ClubRegulation", "rg-a-draft").version, notices()], [2, []]);
    check("ولا يراها الفريق", ids(await ask("coach-a1", LIST, {})), ["rg-a-pub"]);

    await ask("manager-a", UPDATE, { id: "rg-a-draft", c: { publish: true } });
    check("ونشرها مع الحفظ يُظهرها ويُشعر", [ids(await ask("coach-a1", LIST, {})).sort(), notices().length], [["rg-a-draft", "rg-a-pub"], 2]);
}

// ══ النشر والإخفاء والحذف ══
title("النشر والإخفاء والحذف");
{
    fresh();
    await ask("manager-a", STATUS, { id: "rg-a-draft", s: "published" });
    check("النشر يُظهرها لفرق النادي", ids(await ask("coach-a2", LIST, {})).sort(), ["rg-a-draft", "rg-a-pub"]);
    check("ويُشعر فرقه وحدها", notices().map(([team]) => team).sort(), ["a1", "a2"]);
    check("ولا يراها فريق نادٍ آخر", ids(await ask("coach-b1", LIST, {})), ["rg-b-pub"]);

    const again = await ask("manager-a", STATUS, { id: "rg-a-draft", s: "published" });
    check("ونشر المنشورة لا يكتب ولا يُشعر مرةً أخرى", [again.writes, notices().length], [[], 2]);

    await ask("manager-a", STATUS, { id: "rg-a-pub", s: "draft" });
    check("والإخفاء يُخفيها عن الفرق", ids(await ask("coach-a1", LIST, {})), ["rg-a-draft"]);
    check("ويبقيها لناديه", ids(await ask("manager-a", LIST, {})).sort(), ["rg-a-draft", "rg-a-pub"]);

    await ask("manager-a", DELETE, { id: "rg-a-draft" });
    check("والحذف يُخفيها عن الجميع", [ids(await ask("coach-a1", LIST, {})), ids(await ask("manager-a", LIST, {}))], [[], ["rg-a-pub"]]);
    check("حذفٌ ليّن: الصفّ ونسخه باقية", [Boolean(server.row("ClubRegulation", "rg-a-draft").deletedAt),
        server.rows("ClubRegulationVersion").some((v) => v.id_regulation === "rg-a-draft")], [true, true]);
    const gone = await ask("manager-a", UPDATE, { id: "rg-a-draft", c: { title: "ع" } });
    check("والمحذوفة لا تُعدَّل", [gone.error?.code, gone.writes], ["NOT_FOUND", []]);
}
{
    const moved = await as("manager-a", UPDATE, { id: "rg-a-pub", c: { title: "ع", id_club: B } });
    check("ولا تُنقل لائحة إلى نادٍ آخر", [moved.error?.code, moved.writes], ["FORBIDDEN", []]);
    const team = await as("coach-a1", UPDATE, { id: "rg-a-pub", c: { title: "ع" } });
    check("والفريق يُقال له إن الكتابة للنادي", [team.error?.code, /للنادي|النادي/.test(team.error?.message), team.writes], ["FORBIDDEN", true, []]);
}

// ══ قسم «الاستمارات» مُطفأ ══
title("قسم «الاستمارات» مُطفأ");
{
    const off = () => ({ ...seed(), Club: seed().Club.map((club) => (club.id === A ? { ...club, disabled_modules: '["forms"]' } : club)) });
    server.load(off());
    const write = await ask("manager-a", CREATE, { c: { title: "ل", file: await pdf(), id_club: A } });
    check("النادي لا يضيف", [write.error?.code, write.writes], ["MODULE_DISABLED", []]);
    server.load(off());
    const publish = await ask("manager-a", STATUS, { id: "rg-a-draft", s: "published" });
    check("ولا ينشر", [publish.error?.code, publish.writes], ["MODULE_DISABLED", []]);
    server.load(off());
    check("والقراءة تبقى: ما في ناديه يرجع إليه حين يُشغَّل", ids(await ask("manager-a", LIST, {})), ["rg-a-pub", "rg-a-draft"]);
    server.load(off());
    const other = await ask("manager-b", CREATE, { c: { title: "ل", file: await pdf() } });
    check("ونادٍ آخر لم يُطفأ عنده يضيف", [other.error, written(other.writes, "ClubRegulation.create").length], [null, 1]);
}

done();
