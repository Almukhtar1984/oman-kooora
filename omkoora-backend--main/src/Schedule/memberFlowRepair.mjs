// عضوٌ «بانتظار النادي» بلا طلب (2026-12-29).
//
// «تسجيل عضو جديد» كان يكتب العضو ثم مرفقاته ثم طلبه، فإن تعثّر ما بينهما (مرفقٌ لم يُحفظ، أو خادمٌ أُعيد
// تشغيله وقت النشر) بقي العضو بلا طلب: يراه الفريق في العضوية «بانتظار النادي»، ولا يراه النادي في
// «مسار الطلبات» أبداً، ولا يُعاد تسجيله لأن رقمه المدني محجوز. الكتابات الآن معاملةٌ واحدة
// (Assembly.registerMember)، وما بقي من قبلها يُفتح له طلبه هنا:
//
//   - «مقدَّماً» كما لو أرسله الفريق الآن، وبحدثٍ من «النظام» يقول متى سُجّل ولماذا فُتح الآن.
//   - بلا مطالبةٍ مالية: المطالبة عند قبول النادي المبدئي، كأي طلب.
//   - ويُبلَّغ النادي، كما يُبلَّغ بأي طلب تسجيل عضو.
//   - العضو الذي له طلبٌ، أيّاً كانت مرحلته، لا يُمسّ؛ وما لا فريق له لا يُفتح له (لا يُكتب من الفريق).
//
// مرةً عند قيام الخادم (Schedule/index.mjs)، ولا يُفتح طلبٌ ثانٍ لعضو: openFlow يحترم المفتاح الفريد.

import logger from "../Config/logger.mjs";
import { Assembly, RequestFlow, Team } from "../Models/index.mjs";
import { CreateDirectNotification } from "../Helpers/Notification.mjs";
import { muscatDate } from "../Helpers/omanTime.mjs";
import { openFlow } from "../Helpers/requestFlowRunner.mjs";

const NOTICE_MAX = 255;

const nameOf = (row) => [row.first_name, row.second_name, row.tribe].filter((part) => String(part ?? "").trim()).join(" ");

/** @returns {Promise<{opened: number, skipped: number}>} */
export const openMissingMemberFlows = async () => {
    let opened = 0;
    let skipped = 0;
    try {
        const waiting = await Assembly.findAll({ where: { status: "waiting_club", left_at: null } });
        if (!waiting.length) return { opened, skipped };
        const flows = await RequestFlow.findAll({
            where: { entity_type: "assembly", entity_id: waiting.map((row) => row.id) },
            attributes: ["id", "entity_id"],
        });
        const withFlow = new Set(flows.map((flow) => String(flow.entity_id)));

        for (const member of waiting) {
            if (withFlow.has(String(member.id))) continue;
            const team = member.id_team ? await Team.findByPk(member.id_team, { attributes: ["id", "name", "id_club"] }) : null;
            const idClub = member.id_club || team?.id_club || null;
            if (!team || !idClub) {
                skipped += 1;
                logger.error(`memberFlowRepair: waiting member ${member.id} has no team or club — left as is`);
                continue;
            }
            const day = member.createdAt ? muscatDate(new Date(member.createdAt)) : null;
            const flow = await openFlow({
                request_type: "member_registration", entity_type: "assembly", entity_id: member.id,
                id_club: idClub, id_team: team.id, actor: "system",
                note: `فُتح الطلب آلياً: سُجّل العضو${day ? ` يوم ${day}` : ""} ولم يُفتح له طلب`,
            });
            if (!flow) { skipped += 1; continue; }
            opened += 1;
            void CreateDirectNotification({
                id_club: idClub,
                body: `طلب تسجيل عضو جديد من ${team.name}: ${nameOf(member)} — سُجّل${day ? ` يوم ${day}` : ""} ولم يصلك طلبه، وفُتح الآن بانتظار مراجعتك`
                    .slice(0, NOTICE_MAX),
            });
        }
        if (opened || skipped) logger.info?.(`memberFlowRepair: opened ${opened}, skipped ${skipped}`);
    } catch (error) {
        logger.error(`memberFlowRepair: ${error?.message || error}`);
    }
    return { opened, skipped };
};
