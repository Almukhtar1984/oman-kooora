import { gql } from "@apollo/client";

// اللوائح والأنظمة (العميل، 2026-12-24): ما نشره نادي الفريق، للاطلاع والتحميل. الخادم
// يقرأ النادي من حساب الفريق، ويعيد المنشورة وحدها. والحقول مكتوبة كاملةً — لا مقاطع
// مركّبة — كي يتحقق منها tests/test-client-graphql.mjs في الخادم.

export const ClubRegulationsQuery = gql`
    query ClubRegulations {
        clubRegulations {
            id
            title
            description
            file
            version
            status
            published_at
            createdAt
            updatedAt
        }
    }
`;
