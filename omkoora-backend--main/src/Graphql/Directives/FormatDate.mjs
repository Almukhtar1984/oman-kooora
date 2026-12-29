import { format as formatDate } from 'date-fns'

import {defaultFieldResolver, isNonNullType } from 'graphql'
import { mapSchema, getDirective, MapperKind } from '@graphql-tools/utils'
import { muscatClock } from '../../Helpers/omanTime.mjs'
import logger from '../../Config/logger.mjs'

const pad2 = (n) => (n < 10 ? "0" + n : "" + n)
const pad4 = (n) => (n < 10 ? "000" + n : n < 100 ? "00" + n : n < 1000 ? "0" + n : "" + n)

// Every formatter below reads a "wall clock" date: one whose getUTC* parts are the
// digits to print. See wallClock().

// The handful of tokens the schemas actually use. Anything else falls back to
// date-fns, so behaviour never changes for a pattern we don't recognise.
const TOKENS = {
    yyyy: (d) => pad4(d.getUTCFullYear()),
    MM:   (d) => pad2(d.getUTCMonth() + 1),
    dd:   (d) => pad2(d.getUTCDate()),
    HH:   (d) => pad2(d.getUTCHours()),
    mm:   (d) => pad2(d.getUTCMinutes()),
    ss:   (d) => pad2(d.getUTCSeconds()),
}

// Parse the pattern once, when the schema is built, instead of re-parsing it for
// every date field of every row. Returns null when the pattern contains letters
// we don't handle, so the caller keeps using date-fns for it.
const compileFormat = (pattern) => {
    const parts = []
    let literal = ""
    let i = 0

    while (i < pattern.length) {
        const token = TOKENS[pattern.substr(i, 4)] ? pattern.substr(i, 4)
                    : TOKENS[pattern.substr(i, 2)] ? pattern.substr(i, 2)
                    : null

        if (token) {
            if (literal) { parts.push(literal); literal = "" }
            parts.push(TOKENS[token])
            i += token.length
            continue
        }

        const char = pattern[i]
        // A bare letter is a date-fns token we don't implement (or a quoted
        // section) — bail out and let date-fns handle the whole pattern.
        if ((char >= "a" && char <= "z") || (char >= "A" && char <= "Z") || char === "'") return null

        literal += char
        i += 1
    }

    if (literal) parts.push(literal)
    return parts
}

const makeFormatter = (pattern) => {
    const parts = compileFormat(pattern)
    // date-fns prints in the process timezone, so hand it the same digits there.
    if (!parts) return (d) => formatDate(new Date(
        d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()
    ), pattern)

    return (date) => {
        let out = ""
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i]
            out += typeof part === "string" ? part : part(date)
        }
        return out
    }
}

const PLAIN_TEXT = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?$/
const HAS_ZONE = /\d{2}:\d{2}.*(?:Z|GMT.*|UTC|[+-]\d{2}:?\d{2})$/i

// The digits to print for a value, whatever timezone the server process runs in.
// A moment (Date, number, text with a zone) is printed in Oman time. Text without
// a zone is already what someone wrote — a birth date, a DATEONLY column — so its
// day and hour stay exactly as they are.
const wallClock = (value) => {
    if (typeof value !== "string") return muscatClock(value)

    const text = value.trim()
    const plain = PLAIN_TEXT.exec(text)
    if (plain) {
        const asWritten = new Date(`${plain[1]}T${plain[2] || "00:00"}Z`)
        if (!Number.isNaN(asWritten.getTime())) return asWritten
    } else if (HAS_ZONE.test(text)) {
        return muscatClock(text)
    }

    const local = new Date(text)
    return new Date(Date.UTC(
        local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes(), local.getSeconds()
    ))
}

// تاريخٌ غير صالح (2026-12-29): «0000-00-00» في عمود DATE/DATEONLY، أو Date غير صالح يعيده Sequelize لـ
// «0000-00-00 00:00:00»، أو نصٌّ ليس تاريخاً. كان يمرّ إلى date-fns فيرمي «Invalid time value»، فيسقط الحقل
// ويُكتب في سجل الخادم بلا اسم الحقل (75 مرة يوم 2026-12-26). صار فراغاً، وسطرٌ في السجل يسمّي النوع والحقل
// وشكل القيمة (أرقامها 9 وحروفها x) لا القيمة: قد تكون تاريخ ميلاد. سطرٌ للحقل الواحد في الساعة، بعدده.
const WARN_EVERY_MS = 60 * 60 * 1000
const invalidSeen = new Map()
const shapeOf = (value) => (value instanceof Date ? "Invalid Date"
    : String(value).replace(/[0-9٠-٩]/g, "9").replace(/[^\s9\-/:.,+TZ]/g, "x").slice(0, 24))
const noteInvalid = (where, value) => {
    const now = Date.now()
    const seen = invalidSeen.get(where) || { at: 0, count: 0 }
    seen.count += 1
    if (now - seen.at >= WARN_EVERY_MS) {
        logger.warn(`@date: تاريخ غير صالح في ${where} — يعود فارغاً (${seen.count} مرة، الشكل «${shapeOf(value)}»)`)
        seen.at = now
        seen.count = 0
    }
    invalidSeen.set(where, seen)
}

export default function dateDirective(directiveName) {
    return {
        dateDirectiveTypeDefs: `directive @${directiveName}(format: String = "dd/mm/yyyy HH:MM:ss") on FIELD_DEFINITION`,

        dateDirectiveTransformer: (schema) => mapSchema(schema, {
            [MapperKind.OBJECT_FIELD]: (fieldConfig, fieldName, typeName) => {
                let dateDirective = getDirective(schema, fieldConfig, directiveName)
                if (dateDirective)  dateDirective = dateDirective[0]

                if (dateDirective) {
                    const { resolve = defaultFieldResolver } = fieldConfig
                    const { format } = dateDirective
                    const fastFormat = makeFormatter(format)
                    const where = `${typeName}.${fieldName}`
                    // حقلٌ لا يقبل الفراغ (Date!): null فيه يُسقط أباه كله، فالتاريخ غير الصالح فيه نصٌّ فارغ.
                    const invalid = isNonNullType(fieldConfig.type) ? "" : null

                    const apply = (value) => {
                        // No date is not a date: new Date(null) is the epoch, so
                        // every empty column used to render as 1970-01-01 and the
                        // clients grew hacks comparing against that string.
                        if (value === null || value === undefined || value === "") return null

                        const date = wallClock(value)
                        if (Number.isNaN(date.getTime())) {
                            noteInvalid(where, value)
                            return invalid
                        }
                        return fastFormat(date)
                    }

                    // Stays synchronous for the usual case: awaiting here created
                    // one promise per date field per row (~50k on a big list).
                    fieldConfig.resolve = (source, args, context, info) => {
                        const value = resolve(source, args, context, info)
                        if (value && typeof value.then === "function") return value.then(apply)
                        return apply(value)
                    }
                    return fieldConfig
                }
            }
        })
    }
}
