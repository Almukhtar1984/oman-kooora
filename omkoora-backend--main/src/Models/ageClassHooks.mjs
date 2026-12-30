// فئة اللاعب العمرية تُكتب من تاريخ ميلاده في كل طريقٍ يُنشئ لاعباً أو يعدّله
// أو يعدّل تاريخ ميلاده — فلا تعود قيمةٌ يدوية تخالف عمره. والمهمة الليلية
// (Schedule/ageClassRefresh.mjs) تنقله إلى الفئة التالية يوم يكمل سنته.
// من لا يُفهم تاريخ ميلاده تبقى فئته كما أُرسلت.
//
// ولا تكتب شيئاً قبل ترحيل 2026-12-30_age_classes.sql (Helpers/ageClassSchema.mjs):
// الـENUM القديم يرفض «buds» فيسقط إنشاء اللاعب نفسه.
//
// تعمل مع create وbulkCreate وupdate، وداخل معاملة: تقرأ تاريخ الميلاد بمعاملة العملية
// نفسها (options.transaction)، فترى الشخص الذي أُنشئ قبل لحظة في المعاملة ذاتها.
import { ageClassFromBirth } from "../Helpers/ageClass.mjs";
import { ageClassSchema } from "../Helpers/ageClassSchema.mjs";

export const installAgeClassHooks = ({ Players, Person }) => {
    // كل قراءةٍ وكتابة هنا بمعاملة العملية نفسها، ومنها سؤال الحارس.
    const ready = async (transaction) => (await ageClassSchema(Players.sequelize, { transaction })).enum;

    const birthsOf = async (ids, transaction) => {
        const unique = [...new Set(ids.filter(Boolean))];
        if (!unique.length) return new Map();
        const people = await Person.findAll({
            where: { id: unique }, attributes: ["id", "date_birth"], paranoid: false, transaction,
        });
        return new Map(people.map((p) => [p.id, p.date_birth]));
    };

    const applyTo = (player, births) => {
        const derived = ageClassFromBirth(births.get(player.id_person));
        if (derived) player.class = derived;
    };

    Players.addHook("beforeCreate", "ageClassFromBirth", async (player, options) => {
        if (!await ready(options?.transaction)) return;
        applyTo(player, await birthsOf([player.id_person], options?.transaction));
    });

    Players.addHook("beforeBulkCreate", "ageClassFromBirth", async (players, options) => {
        if (!players?.length || !await ready(options?.transaction)) return;
        const births = await birthsOf(players.map((p) => p.id_person), options?.transaction);
        players.forEach((p) => applyTo(p, births));
    });

    Players.addHook("beforeUpdate", "ageClassFromBirth", async (player, options) => {
        if (!player.changed("class") && !player.changed("id_person")) return;
        if (!await ready(options?.transaction)) return;
        applyTo(player, await birthsOf([player.id_person], options?.transaction));
    });

    // Players.update({ class }, { where }) — يُعاد لكل لاعبٍ على حدة ليُحسب عمره.
    Players.addHook("beforeBulkUpdate", "ageClassFromBirth", (options) => {
        if (options?.attributes && ("class" in options.attributes || "id_person" in options.attributes)) {
            options.individualHooks = true;
        }
    });

    // تغيّر عمره لا يعدّل اللاعب نفسه: silent يترك updatedAt كما هو.
    const refreshPlayersOf = async (people, transaction) => {
        if (!people.length || !await ready(transaction)) return;
        for (const person of people) {
            const derived = ageClassFromBirth(person.date_birth);
            if (!derived) continue;
            await Players.update(
                { class: derived },
                { where: { id_person: person.id }, transaction, hooks: false, silent: true },
            );
        }
    };

    Person.addHook("afterUpdate", "ageClassFromBirth", async (person, options) => {
        if (!person.changed("date_birth")) return;
        await refreshPlayersOf([person], options?.transaction);
    });

    // Person.update({ date_birth }, { where }) — الطريق الأكثر في المحلّلات.
    Person.addHook("afterBulkUpdate", "ageClassFromBirth", async (options) => {
        if (options?.individualHooks) return; // afterUpdate تولّاها
        if (!options?.attributes || !("date_birth" in options.attributes)) return;
        const people = await Person.findAll({
            where: options.where, attributes: ["id", "date_birth"], paranoid: false, transaction: options.transaction,
        });
        await refreshPlayersOf(people, options.transaction);
    });
};
