// البحث عن شخص بهاتفه ورقمه المدني معاً — لدخول البوّابة، ولـ personExternal وauthexternal.
//
// نُقل من Resolvers/Portal.mjs ليستعمله الثلاثة: كان personExternal يكتفي برقم الهاتف
// وحده فيُرجع سجلّ صاحبه كاملاً (2026-12-08).

import sequelize from "sequelize";

import { Person } from "../Models/index.mjs";
import { cardNumberLookupValues, normalizeCardNumber, normalizePhone } from "./PortalIdentity.mjs";

const { Op } = sequelize;

// Find the single person whose civil ID and phone both match. Returns null when
// nothing matches, and "AMBIGUOUS" when the same pair sits on more than one row
// (production has ~89 such pairs) — signing someone into an arbitrary one of
// those would show them another person's record.
export const findPersonByCredentials = async (rawPhone, rawCard) => {
    const phone = normalizePhone(rawPhone);
    const card = normalizeCardNumber(rawCard);

    if (!phone || !card) return null;

    // Indexed lookup first: try the spellings of the civil ID we can name.
    let candidates = await Person.findAll({
        where: { card_number: { [Op.in]: cardNumberLookupValues(rawCard) } },
    });

    // Only if that misses do we pay for a scan that normalises the column, which
    // catches the rows stored with stray separators.
    if (candidates.length === 0) {
        candidates = await Person.findAll({
            where: sequelize.where(
                sequelize.fn(
                    'REPLACE',
                    sequelize.fn('REPLACE',
                        sequelize.fn('REPLACE', sequelize.col('card_number'), ' ', ''),
                        '-', ''),
                    '/', ''
                ),
                card
            ),
        });
    }

    const matches = candidates.filter((person) => normalizePhone(person.phone) === phone);

    if (matches.length === 0) return null;
    if (matches.length > 1) return "AMBIGUOUS";
    return matches[0];
};

/**
 * ما يُرجعه البحث العام عن شخص: أقلّ ما يلزم ليعرف المتصل أنه وجده.
 *
 * المعرّف والاسم والصورة. لا تاريخ ميلاد ولا صورة بطاقة؛ والهاتف والرقم المدني
 * يحجبهما @pii عن المتصفّح المجهول أصلاً — وهو يعرفهما، فقد أرسلهما.
 */
export const minimalPerson = (person) => person ? {
    id: person.id,
    first_name: person.first_name,
    second_name: person.second_name,
    third_name: person.third_name,
    tribe: person.tribe,
    personal_picture: person.personal_picture,
} : null;
