import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        club(id: ID): Club   # public: club detail page (mobile app browsing)
        allClub: [Club!] # عامّ: الموقع (بلا توكن) والجوال
        # الباقات الجاهزة فوق أقسام النادي — أزرار في لوحة السوبر أدمن.
        clubModulePresets: [ClubModulePreset!]
        # سجلّ استيراد ملفات Excel — للسوبر أدمن، وللنادي في ناديه وحده. kind: players | members.
        sheetImports(idClub: ID, idTeam: ID, kind: String, limit: Int): [SheetImport!]! @auth(requires: user)
    }

    type SheetImport {
        id:              ID!
        kind:            String!
        id_club:         ID
        id_team:         ID
        team_name:       String
        uploaded_by:     String
        file_name:       String
        # الملف الأصلي — رابطٌ موقّع. null بعد 12 شهراً (file_removed_at).
        file:            String @privateFile
        file_removed_at: Date  @date(format: "yyyy-MM-dd HH:mm")
        date_order:      String
        rows_total:      Int
        created:         Int
        updated:         Int
        duplicates:      Int
        rejected:        Int
        warnings:        Int
        createdAt:       Date  @date(format: "yyyy-MM-dd HH:mm")
    }

    extend type Mutation {
        # الأندية نفسها — إنشاؤها وتعديلها (ومنه إيقافها) وحذفها — للسوبر أدمن وحده.
        createClub(content: contentClub!): Club! @auth(requires: user)

        updateClub (id: ID!, content: contentClub!): statusUpdate @auth(requires: user)

        deleteClub ( id: ID! ): statusDelete @auth(requires: user)
        # ملف لاعبين: dryRun معاينةٌ لا تكتب شيئاً (الخطة نفسها التي تُكتب). dateOrder: dmy | mdy —
        # ترتيب التواريخ المكتوبة نصّاً، يُختار في المعاينة حين تدلّ تواريخ الملف على شهر/يوم.
        # والكتابة معاملةٌ واحدة: الملف كله أو لا شيء، ويُحفظ الملف وسجلّ الاستيراد.
        uploadPlayersSheet(teamId: ID!, file: Upload!, dryRun: Boolean, dateOrder: String): UploadPlayersSheetResult!
        # Import a club membership register (الجمعية العمومية) from an Excel file.
        # يضيف الجدد بأرقام عضوية تلقائية (أو برقم الملف إن كان حرّاً)، ويحدّث الموجودين؛
        # رقم العضوية المسجَّل لا يتغيّر. dryRun: معاينة لا تكتب شيئاً.
        # dateOrder كما في ملف اللاعبين. والكتابة تحفظ الملف وسجلّ الاستيراد.
        uploadAssemblySheet(idClub: ID!, file: Upload!, dryRun: Boolean, dateOrder: String): UploadAssemblySheetResult! @auth(requires: user)

        # أقسام النادي — السوبر أدمن وحده. disabled: ما يُطفأ؛ [] يعني المنصة كاملة.
        setClubModules(idClub: ID!, disabled: [String!]!): Club @auth(requires: user)

    }

    type Club {
        id:             ID
        name:           String
        governorate:    String
        logo:           String @imgUrl
        phone:          String
        account_status: Boolean

        teams:          [Team]

        # حقول صفحة النادي في تطبيق الموبايل
        founded_year:           String        # سنة التأسيس (تُدخل يدويًا)
        president_name:         String        # رئيس النادي = مدير النادي (club_managements.role = 1)
        head_coach_name:        String        # المدرب الأول في فرق النادي
        affiliated_team_label:  String        # الفريق الأساسي: "الفريق الأول" إن وُجد وإلا أقدم فريق
        star_players:           [StarPlayer]  # يُشتقّ من الهدّافين، وإلا من اللاعبين المعتمدين

        admin:          User

        # أقسام النادي التي أطفأها السوبر أدمن — والنادي وفرقه لا يرونها.
        disabled_modules: [String!]
        modules:          [ClubModule!]
        # full | news_only | custom
        modules_preset:   String
        
        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    type ClubModule {
        key:     String!
        label:   String!
        hint:    String
        enabled: Boolean!
    }

    type ClubModulePreset {
        key:     String!
        label:   String!
        enabled: [String!]!
    }

    type StarPlayer {
        id:             ID
        name:           String
        position_label: String   # مركز اللاعب (مهاجم / وسط / دفاع / حارس)
        number:         String   # رقم القميص (يُدخل يدويًا، قد يكون فارغًا)
        goals:          Int      # عدد الأهداف المسجَّلة (0 إن لم يكن هدّافًا)
    }

    input contentClub {
        name:           String
        governorate:    String
        logo:           Upload
        phone:          String
        account_status: Boolean
        founded_year:   String
    }
type UploadPlayersSheetResult {
  numberOfPersonCreated: Int!
  numberOfPersonRefused: Int!
  created: Int
  duplicates: Int
  failed: Int
  total: Int
  # خانة ميلاد مكتوبة لا تُقرأ: حُفظت فارغة.
  birthUnread: Int
  # لاعبٌ في الفريق نفسه بالرقم المدني نفسه: كان تاريخه فارغاً أو مقلوب اليوم والشهر فأصلحه الملف.
  birthUpdated: Int
  # صفوفٌ فيها جزءٌ من الاسم أطول من خانته (20 حرفاً): لم تُضف — وأسبابها في tooLongRows (أول 50).
  tooLong: Int
  tooLongRows: [String!]
  # معاينة أم كتابة. وفي المعاينة: toCreate ما سيُضاف (created صفر).
  dryRun: Boolean
  toCreate: Int
  rejected: Int
  warnings: Int
  # أعضاء الجمعية في نادي الفريق الذين أُكمل تاريخ ميلادهم (بعد الكتابة).
  membersBirthUpdated: Int
  sheetName: String
  # ملاحظات على الملف كله: أوراقٌ أخرى فيها بيانات لم تُقرأ…
  notices: [String!]
  # تواريخ نصّية تدلّ على شهر/يوم: يُختار الترتيب ثم تُعاد المعاينة.
  dateOrderNeeded: Boolean
  dateOrderQuestion: String
  dateOrder: String
  # أول الصفوف كما قرأها النظام — التاريخ باسم الشهر.
  sample: [PlayersSheetSample!]
  # الصفوف ذات الملاحظات (أول 300): kind = rejected | duplicate | warning.
  issues: [PlayersSheetIssue!]
  issuesTotal: Int
  # سجلّ الاستيراد (بعد الكتابة).
  importId: ID
}

type PlayersSheetSample {
  line: Int!
  name: String
  civil: String @pii
  birth: String
  birthNote: String
  phone: String @pii
}

type PlayersSheetIssue {
  line: Int!
  name: String
  kind: String!
  message: String!
}

type UploadAssemblySheetResult {
  dryRun: Boolean
  created: Int!
  updated: Int
  # صفوفٌ لم تُطبَّق — وأسبابها في issues
  skipped: Int!
  unchanged: Int
  # للنسخ السابقة من لوحة النادي: الصفوف التي لا جديد فيها
  duplicates: Int!
  totalRows: Int!
  # ما سيتغيّر في الموجودين: كم هاتفاً، وكم اسماً…
  changedFields: [MemberSheetChange!]
  issues: [MemberSheetIssue!]
  issuesTotal: Int
  message: String
  sheetName: String
  notices: [String!]
  # أول الصفوف كما قرأها النظام — التاريخ باسم الشهر.
  sample: [PlayersSheetSample!]
  dateOrderNeeded: Boolean
  dateOrderQuestion: String
  dateOrder: String
  importId: ID
}

type MemberSheetChange {
  label: String!
  count: Int!
}

# line: رقم الصف كما يظهر في Excel. skipped: لم يُطبَّق الصف؛ وإلا فملاحظة على صفٍّ طُبِّق.
type MemberSheetIssue {
  line: Int!
  name: String
  message: String!
  skipped: Boolean!
}

`;
