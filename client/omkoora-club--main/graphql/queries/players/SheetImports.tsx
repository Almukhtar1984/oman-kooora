import { gql } from "@apollo/client";

// سجلّ استيراد ملفات Excel (2026-12-30): الملف الأصلي برابطٍ موقّع، يُحذف بعد 12 شهراً.
export const SheetImports = gql`
  query SheetImports($idTeam: ID, $kind: String, $limit: Int) {
    sheetImports(idTeam: $idTeam, kind: $kind, limit: $limit) {
      id
      kind
      team_name
      uploaded_by
      file_name
      file
      file_removed_at
      rows_total
      created
      updated
      duplicates
      rejected
      createdAt
    }
  }
`;
