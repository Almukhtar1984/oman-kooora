import { gql } from "@apollo/client";

// ملف أعضاء النادي: يضيف الجدد بأرقام عضوية ويحدّث الموجودين.
// dryRun: معاينة ما سيحدث، ولا يُكتب شيء.
export const UploadAssemblySheet = gql`
  mutation UploadAssemblySheet($idClub: ID!, $file: Upload!, $dryRun: Boolean) {
    uploadAssemblySheet(idClub: $idClub, file: $file, dryRun: $dryRun) {
      dryRun
      created
      updated
      unchanged
      skipped
      totalRows
      changedFields { label count }
      issues { line name message skipped }
      issuesTotal
      message
    }
  }
`;
