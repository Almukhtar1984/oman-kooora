export default (db, types) => {
    return db.define('attachment', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        content: {
            type: types.STRING(50),
            allowNull: false
        },
        // اسم المرفق كما كتبه الفريق، أو بند النادي الذي أُرفق له — null للقديم.
        label: {
            type: types.STRING(100),
            allowNull: true
        }
    },{
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};