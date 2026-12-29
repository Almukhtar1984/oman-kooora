// نصّ «استمارة طلب العضوية» — في مكانٍ واحد، بإصداره (المالك، 2026-12-29).
//
// هذا نصٌّ مؤقّت حتى يرسل العميل نموذجه المملوء بالنص المعتمد. حين يصل:
//   1) يُكتب هنا MEMBERSHIP_FORM_TEXT.v2 بالنص الجديد (الحقول تبقى بمفاتيحها).
//   2) يُسجَّل قالبٌ v2 في eForms.ts (EFORM_TEMPLATES) يقرأ به.
//   3) في الخادم: Helpers/eForms.mjs — TEMPLATE_OF.membership = "v2".
// فالاستمارات الجديدة بالنص الجديد، وما وُقّع يبقى يُقرأ بقالبه (v1) كما وُقّع.
//
// الملف نفسه في لوحتي النادي والفريق.

export type MembershipFormText = {
    title: string;
    subject: string;
    to: (club: string) => string;
    paragraphs: (names: { club: string; team: string }) => string[];
    section: string;
    /** أسماء الحقول بترتيبها: الاسم مفصّلاً كما في الورقة. */
    fields: {
        first_name: string; second_name: string; third_name: string; tribe: string;
        card_number: string; date_birth: string; gender: string; phone: string; team: string;
    };
    /** خانة التوقيع باليد (مقدّم الطلب أو وليّ أمره)، ثم الإلكترونيتان بمفتاحيهما. */
    hand: string;
    team_from: string;
    club: string;
};

export const MEMBERSHIP_FORM_TEXT: Record<string, MembershipFormText> = {
    v1: {
        title: "استمارة طلب العضوية",
        subject: "طلب عضوية",
        to: (club) => `إلى رئيس ${club} المحترم`,
        paragraphs: ({ club, team }) => [
            `أتقدّم إليكم بطلب الانتساب إلى عضوية ${club} عن طريق ${team}، وبياناتي موضّحة أدناه.`,
            "وأقرّ بصحّة البيانات الواردة في هذه الاستمارة، وألتزم بالنظام الأساسي للنادي ولوائحه وقرارات مجلس إدارته،"
            + " وبسداد رسوم العضوية المقرّرة.",
        ],
        section: "أولاً: بيانات مقدّم الطلب",
        fields: {
            first_name: "الاسم الأول",
            second_name: "الاسم الثاني",
            third_name: "الاسم الثالث",
            tribe: "القبيلة",
            card_number: "الرقم المدني",
            date_birth: "تاريخ الميلاد",
            gender: "الجنس",
            phone: "رقم الهاتف",
            team: "الفريق",
        },
        hand: "توقيع مقدّم الطلب",
        team_from: "رئيس الفريق",
        club: "اعتماد النادي والختم",
    },
};
