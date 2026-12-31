export default (db, types) => {
    return db.define('club', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        name: {
            type: types.STRING(255),
            allowNull: false
        },
        governorate: {
            type: types.STRING(255),
            allowNull: false
        },
        logo: {
            type: types.STRING(255),
            allowNull: true
        },
        phone: {
            type: types.STRING(255),
            allowNull: false
        },
        // Mobile app: سنة تأسيس النادي — نص لتقبل "1972" أو "1972م".
        founded_year: {
            type: types.STRING(10),
            allowNull: true
        },
        account_status: {
            type: types.BOOLEAN,
            allowNull: false,
            defaultValue: true
        }
        ,
        // أقسام النادي المُطفأة (JSON) يقرّرها السوبر أدمن — null: كل الأقسام.
        // Helpers/clubModules.mjs
        disabled_modules: {
            type: types.TEXT,
            allowNull: true
        },
        // مهلة تجديد انتساب الفرق بالأيام (1 إلى 365) — null: 30 يوماً (Helpers/teamRenewal.mjs).
        renewal_days: {
            type: types.INTEGER,
            allowNull: true
        },
        // ما يطلبه النادي من مرفقات عند «تسجيل عضو جديد» (JSON) — null: لا شيء.
        // Helpers/memberRegistration.mjs
        member_attachments: {
            type: types.TEXT,
            allowNull: true
        },
        // «مرفقات تسجيل العضو» (2026-12-29): يقبل النادي «استمارة طلب العضوية» الإلكترونية
        // الموقّعة بدل الورقة المرفوعة. لا افتراضاً: الورقة مطلوبة كما كانت.
        member_eform: {
            type: types.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        // بيانات شهادة الانتساب (العميل، 2026-12-20) — Helpers/teamCertificate.mjs.
        // قرار الإشهار الوزاري: «218 / 2022م».
        decree_number: {
            type: types.STRING(30),
            allowNull: true
        },
        decree_year: {
            type: types.INTEGER,
            allowNull: true
        },
        // اسم النادي بالإنجليزية لترويسة الشهادة اليسرى.
        name_en: {
            type: types.STRING(255),
            allowNull: true
        },
        // «إدارة الثقافة والرياضة والشباب بمحافظة …» كما يكتبها النادي؛ null: من المحافظة.
        directorate_ar: {
            type: types.STRING(255),
            allowNull: true
        },
        mohafada: {
            type: types.ENUM,
            values: [ "ظفار",
                "مسندم",
                "البريمي",
                "الداخلية",
                "شمال الباطنة",
                "جنوب الباطنة",
                "شمال الشرقية",
                "جنوب الشرقية",
                "الظاهرة",
                "الوسطى",
                "مسقط"]
        },
    },{
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};