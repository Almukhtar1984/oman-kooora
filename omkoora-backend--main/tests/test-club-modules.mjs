// أقسام النادي: ما أُطفئ يُخزَّن، والنادي بلا قائمة يرى كل شيء، وكل عملية
// لقسمٍ تُعرف بقسمها — فيرفضها الخادم حين يُطفأ.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import {
    CLUB_MODULES, MODULE_KEYS, MODULE_MUTATIONS, MODULE_PRESETS, SHARED_MODULE_MUTATIONS,
    isAnyModuleEnabled, isModuleEnabled, moduleDisabledMessage, moduleOfMutation, modulesDisabledMessage,
    modulesOfMutation, modulesView, parseDisabled, presetOf, requirementProblem, serializeDisabled, unknownModules,
} from "../src/Helpers/clubModules.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

// النادي الحالي بلا قائمة: كل الأقسام.
check("لا قائمة = لا شيء مُطفأ", parseDisabled(null), []);
check("والأخبار له", isModuleEnabled(null, "news"), true);
check("وباقته «كاملة»", presetOf(null), "full");

// المخزَّن نصّ JSON، ويُقرأ بلا تكرار ولا أسماء غريبة.
check("قراءة نص JSON", parseDisabled('["teams","news","teams","nope"]'), ["teams", "news"]);
check("قيمة تالفة لا تغلق نادياً", parseDisabled("{oops"), []);
check("قسمٌ مُطفأ", isModuleEnabled('["messages"]', "messages"), false);
check("وغيره يبقى", isModuleEnabled('["messages"]', "meetings"), true);

// الحفظ بترتيب الأقسام، وفارغٌ يُحفظ null.
check("الحفظ مرتّب", serializeDisabled(["news", "teams"]), '["teams","news"]');
check("ولا شيء = null", serializeDisabled([]), null);
check("والغريب يُرفض صراحة", unknownModules(["teams", "shop"]), ["shop"]);

// «أخبار فقط»: كل شيء مُطفأ إلا الأخبار.
const newsOnly = serializeDisabled(MODULE_KEYS.filter((key) => key !== "news"));
check("باقة «أخبار فقط»", presetOf(newsOnly), "news_only");
check("واختيارٌ آخر «مخصّص»", presetOf('["forms"]'), "custom");
check("العرض يقول لكل قسم حاله", modulesView('["forms"]').find((m) => m.key === "forms").enabled, false);
check("الباقتان معرّفتان", MODULE_PRESETS.map((p) => p.key), ["full", "news_only"]);

// الفرق بلا الأعضاء لا تضيف أحداً، فلا يُقبل هذا الاختيار.
check("الفرق تحتاج الأعضاء", Boolean(requirementProblem(["members"])), true);
check("وإطفاؤهما معاً جائز", requirementProblem(["members", "teams"]), null);
check("و«أخبار فقط» جائزة", requirementProblem(MODULE_KEYS.filter((key) => key !== "news")), null);
check("والكامل جائز", requirementProblem([]), null);

// كل عملية لقسم واحد فقط.
const all = Object.values(MODULE_MUTATIONS).flat();
check("لا عملية في قسمين", all.length, new Set(all).size);
check("كل قسمٍ في الخريطة معروف", Object.keys(MODULE_MUTATIONS).every((k) => MODULE_KEYS.includes(k)), true);
check("إنشاء خبر من «الأخبار»", moduleOfMutation("createBlog"), "news");
check("تسجيل عضو من «الأعضاء»", moduleOfMutation("registerMember"), "members");
check("الطلب يمشي مع «الفرق»", moduleOfMutation("advanceRequestFlow"), "teams");
check("الحساب لا يتبع قسماً", moduleOfMutation("changePassword"), null);
check("ولا مشاهدات الخبر العامة", moduleOfMutation("incrementBlogViews"), null);
check("الرسالة تسمّي القسم", moduleDisabledMessage("news").includes("الأخبار"), true);

// كل اسم في الخريطة عمليةٌ موجودة فعلاً في المخطط — خطأ إملائي يُسقط الحارس بصمت.
const here = path.dirname(fileURLToPath(import.meta.url));
const schemaDir = path.join(here, "../src/Graphql/Schemas");
const schemaText = fs.readdirSync(schemaDir).map((f) => fs.readFileSync(path.join(schemaDir, f), "utf8")).join("\n");
const missing = all.filter((name) => !new RegExp(`\\b${name}\\s*\\(`).test(schemaText));
check("كل عملية في الخريطة موجودة في المخطط", missing, []);

// عملياتٌ يكفيها أحد قسمين (العميل، 2026-12-20): إعدادات التوقيع وتوقيع شهادات الانتساب.
const shared = SHARED_MODULE_MUTATIONS.flatMap(({ names }) => names);
check("المشتركة لا تتكرر ولا تتبع قسماً واحداً", [shared.length === new Set(shared).size, shared.some((name) => all.includes(name))], [true, false]);
check("وأقسامها معروفة", SHARED_MODULE_MUTATIONS.every(({ modules }) => modules.length > 1 && modules.every((k) => MODULE_KEYS.includes(k))), true);
check("وكلها موجودة في المخطط", shared.filter((name) => !new RegExp(`\\b${name}\\s*\\(`).test(schemaText)), []);
check("التوقيع يكفيه «المراسلات» أو «الفرق»", modulesOfMutation("setSignaturePin"), ["messages", "teams"]);
check("وعمليات الشهادة نفسها للفرق وحدها، كصفحتها", ["signTeamCertificates", "issueTeamCertificate", "cancelTeamCertificate", "saveClubCertificateInfo"]
    .map((name) => modulesOfMutation(name)), [["teams"], ["teams"], ["teams"], ["teams"]]);
check("وتوقيع الرسالة للمراسلات وحدها", modulesOfMutation("signMessage"), ["messages"]);
check("والحساب لا قسم له", modulesOfMutation("changePassword"), []);
check("نادٍ أُطفئت مراسلاته يوقّع ما دامت «الفرق»", isAnyModuleEnabled('["messages"]', ["messages", "teams"]), true);
check("ونادٍ أُطفئت فرقه يوقّع بالمراسلات", isAnyModuleEnabled('["teams","members"]', ["messages", "teams"]), true);
check("ويُرفض حين يُطفأ القسمان", isAnyModuleEnabled('["messages","teams","members"]', ["messages", "teams"]), false);
check("والرسالة تسمّي القسمين", ["المراسلات", "الفرق"].every((word) => modulesDisabledMessage(["messages", "teams"]).includes(word)), true);
check("ورسالة القسم الواحد كما كانت", modulesDisabledMessage(["news"]), moduleDisabledMessage("news"));
check("ولكل قسم اسمٌ عربي", CLUB_MODULES.every((m) => m.label && /[؀-ۿ]/.test(m.label)), true);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
