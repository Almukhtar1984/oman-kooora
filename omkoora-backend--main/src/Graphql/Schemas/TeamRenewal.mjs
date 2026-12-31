import { gql } from "apollo-server-express";

// تجديد انتساب الفريق السنوي بمهلةٍ وقفل (العميل، 2026-12-31 — Helpers/teamRenewal.mjs).
//
// التذكير مطالبة «انتساب فريق للنادي» لسنةٍ ومعها آخر موعد وخيار «قفل لوحة الفريق بعد الموعد».
// فالدفع (submitPaymentReceipt، startOnlinePayment) والاعتماد (decidePayment) والشهادة كما كانت.
export const typeDefs = gql`

    extend type Query {
        # حساب الفريق: مطالبات التجديد ذات الموعد التي لم تُجدَّد (الشريط الأحمر وصفحة القفل)،
        # وهل لوحته مقفلة، وهل يدفع هذا الحساب (رأس الفريق أو من له المالية).
        teamRenewal: TeamRenewal @auth(requires: user)
        # النادي: فرقه كلها وحال تجديد انتسابها لسنةٍ (الافتراضية: سنة المطالبات الجارية).
        clubRenewals(year: Int): ClubRenewals @auth(requires: user)
    }

    extend type Mutation {
        # النادي يحفظ مهلته الافتراضية بالأيام (1 إلى 365).
        saveRenewalDays(days: Int!): statusUpdate @auth(requires: user)
        # «إرسال تذكير التجديد» لكل الفرق أو بعضها. من لا مطالبة له لتلك السنة تُنشأ له بموعدها، ومن
        # عليه مطالبةٌ تنتظر بلا موعد يُضاف إليها الموعد، ومن جدّد أو عليه تذكيرٌ قائم يُتخطّى.
        sendRenewalReminders(content: contentRenewalReminder!, idTeams: [ID!]!): RenewalRemindersResult! @auth(requires: user)
        # «تمديد المهلة»: days يوماً بعد الموعد الحالي، أو بعد اليوم إن كان قد مضى — ويُفتح القفل.
        extendRenewal(id: ID!, days: Int!): statusUpdate @auth(requires: user)
        # «إعفاء مكتوب»: المطالبة تُعتمد بلا مال بسببٍ يُكتب، وتُنشأ شهادة السنة بانتظار التوقيع.
        waiveRenewal(id: ID!, reason: String!): statusUpdate @auth(requires: user)
        # «سحب التذكير»: يُرفع الموعد والقفل، وتبقى المطالبة في «المدفوعات».
        withdrawRenewalReminder(id: ID!, reason: String): statusUpdate @auth(requires: user)
    }

    input contentRenewalReminder {
        year:   Int!
        # المبلغ — وإلا سعر «انتساب فريق للنادي» في قائمة النادي.
        amount: Float
        # المهلة بالأيام — وإلا مهلة النادي المحفوظة (30 افتراضياً).
        days:   Int
        # «قفل لوحة الفريق بعد الموعد».
        lock:   Boolean
        # نصّ التذكير — وإلا «الرجاء تجديد شهادة الانتساب لعام …».
        note:   String
    }

    type RenewalRemindersResult {
        created:  Int!
        attached: Int!
        skipped:  Int!
        due_date: String
        message:  String
    }

    type TeamRenewal {
        locked:  Boolean!
        canPay:  Boolean!
        message: String
        claims:  [RequestPayment!]!
    }

    type ClubRenewals {
        year:    Int!
        # مهلة النادي المحفوظة، أو 30.
        days:    Int!
        # سعر «انتساب فريق للنادي» المفعّل، أو null.
        amount:  Float
        today:   String
        rows:    [ClubRenewalRow!]!
        counts:  ClubRenewalCounts!
    }

    type ClubRenewalRow {
        team:  Team!
        # renewed | waived | review | locked | overdue | due | open | none
        stage: String!
        claim: RequestPayment
    }

    type ClubRenewalCounts {
        renewed: Int!
        waived:  Int!
        review:  Int!
        locked:  Int!
        overdue: Int!
        due:     Int!
        open:    Int!
        none:    Int!
    }

    extend type RequestPayment {
        # آخر موعد للتجديد (YYYY-MM-DD)، وهل تُقفل اللوحة بعده، والأيام الباقية (0 يومه، وسالبٌ بعده).
        due_date:       String
        lock_after_due: Boolean
        days_left:      Int
        # حال مطالبة الانتساب كما في ClubRenewalRow.stage — وnull لغيرها.
        renewal_stage:  String
    }

    extend type User {
        # حساب الفريق نفسه: لوحته مقفلة حتى يجدّد. ولغيره false.
        renewal_locked: Boolean
    }
`;
