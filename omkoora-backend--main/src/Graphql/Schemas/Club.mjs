import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        club(id: ID): Club   # public: club detail page (mobile app browsing)
        allClub: [Club!] # عامّ: الموقع (بلا توكن) والجوال
        # الباقات الجاهزة فوق أقسام النادي — أزرار في لوحة السوبر أدمن.
        clubModulePresets: [ClubModulePreset!]
    }

    extend type Mutation {
        # الأندية نفسها — إنشاؤها وتعديلها (ومنه إيقافها) وحذفها — للسوبر أدمن وحده.
        createClub(content: contentClub!): Club! @auth(requires: user)

        updateClub (id: ID!, content: contentClub!): statusUpdate @auth(requires: user)

        deleteClub ( id: ID! ): statusDelete @auth(requires: user)
        uploadPlayersSheet(teamId: ID!, file: Upload!): UploadPlayersSheetResult!
        # Import a club membership register (الجمعية العمومية) from an Excel file.
        # يضيف الجدد بأرقام عضوية تلقائية (أو برقم الملف إن كان حرّاً)، ويحدّث الموجودين؛
        # رقم العضوية المسجَّل لا يتغيّر. dryRun: معاينة لا تكتب شيئاً.
        uploadAssemblySheet(idClub: ID!, file: Upload!, dryRun: Boolean): UploadAssemblySheetResult! @auth(requires: user)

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
