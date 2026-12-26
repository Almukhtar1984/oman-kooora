import { gql } from "apollo-server-express";

// اللوائح والأنظمة (العميل، 2026-12-24) — مرجع النادي الموحّد لفرقه.
//
// النادي يضيف لائحةً (عنوان، وصف مختصر، ملف PDF) ويحفظها مسودةً أو ينشرها، فتظهر لكل
// فرقه. واستبدال ملفها يزيد رقم إصدارها، والنسخة السابقة تبقى محفوظةً لناديه.
// القرارات في Helpers/clubRegulations.mjs.
export const typeDefs = gql`

    extend type Query {
        # النادي: لوائحه كلها، المسودّة والمنشورة. الفريق: ما نشره ناديه وحده.
        # السوبر أدمن: لوائح النادي الذي يسمّيه.
        clubRegulations(idClub: ID): [ClubRegulation!] @auth(requires: user)
    }

    extend type Mutation {
        # publish: «حفظ ونشر» — تظهر لفرق النادي ويصلها إشعار. بلاه تُحفظ مسودة.
        createClubRegulation(content: contentClubRegulation!): ClubRegulation @auth(requires: user)
        # file: يستبدل الملف ويزيد رقم الإصدار، والسابق يبقى في «النسخ السابقة» — ولائحةٌ
        # منشورة يصل فرقَها إشعار بالإصدار الجديد. publish: ينشر مسودةً مع الحفظ.
        updateClubRegulation(id: ID!, content: contentClubRegulation!): ClubRegulation @auth(requires: user)
        # published: ينشرها لفرق النادي ويُشعرها. draft: يخفيها عنها ولا يحذفها.
        setClubRegulationStatus(id: ID!, status: String!): ClubRegulation @auth(requires: user)
        deleteClubRegulation(id: ID!): statusDelete @auth(requires: user)
    }

    input contentClubRegulation {
        title:        String
        description:  String
        # PDF وحده.
        file:         Upload
        # للسوبر أدمن عند الإضافة؛ والنادي لا يُسأل عن ناديه.
        id_club:      ID
        publish:      Boolean
    }

    type ClubRegulation {
        id:            ID
        title:         String
        description:   String
        # آخر ملفٍ رُفع — وهو ما تراه الفرق.
        file:          String @privateFile
        version:       Int
        # draft | published
        status:        String
        # آخر ما وصل الفرق: نشرها، أو إصدارٌ جديد وهي منشورة.
        published_at:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")

        club:          Club
        # النسخ كلها، الأحدث أولاً — لناديها وحده؛ والفريق يرى الأخيرة في file.
        versions:      [ClubRegulationVersion!]
        # هل يعدّلها المستدعي؟ النادي والسوبر أدمن نعم، والفريق لا.
        canEdit:       Boolean

        createdAt:     Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:     Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    type ClubRegulationVersion {
        id:         ID
        version:    Int
        file:       String @privateFile
        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }
`;
