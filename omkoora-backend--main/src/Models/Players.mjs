export default (db, types) => {
    return db.define('player', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        activity: {
            type: types.STRING(50),
            allowNull: false
        },
        player_center: {
            type: types.STRING(50),
            allowNull: false
        },
        // Mobile app: رقم قميص اللاعب (نص ليقبل "07").
        number: {
            type: types.STRING(10),
            allowNull: true
        },
        job: {
            type: types.STRING(15),
            allowNull: false
        },
        nationalID: {
            type: types.STRING(100),
            allowNull: true
        },
        nationalIDBack: {
            type: types.STRING(100),
            allowNull: true
        },
        parentApproval: {
            type: types.STRING(100),
            allowNull: true
        },
        status: {
            type: types.ENUM,
            values: ["accepted", "rejected", "waiting", "waiting_club","suspended"],
            defaultValue: "waiting"
        },
        note: {
            type: types.STRING(255),
            allowNull: true
        },
        class: {
            type: types.ENUM,
            // الفئات الست تُحسب من تاريخ الميلاد (Helpers/ageClass.mjs)؛ والثلاث القديمة
            // تبقى لمن لا تاريخ ميلاد له.
            values: ["buds", "cubs", "juniors", "youth", "olympic", "firstDegree", "young", "rookies", "secondDegree"],
            defaultValue: "firstDegree"
        },
        type: {
            type: types.ENUM,
            values: ["internal", "external"],
            allowNull: false,
            defaultValue: "internal"
        }
    },{
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};

