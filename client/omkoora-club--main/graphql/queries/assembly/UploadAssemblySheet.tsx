import { gql } from "@apollo/client";

// ملف أعضاء النادي: يضيف الجدد بأرقام عضوية ويحدّث الموجودين.
// dryRun: معاينة ما سيحدث، ولا يُكتب شيء.
export const UploadAssemblySheet = gql`
  mutation UploadAssemblySheet($idClub: ID!, $file: Upload!, $dryRun: Boolean, $dateOrder: String) {
    uploadAssemblySheet(idClub: $idClub, file: $file, dryRun: $dryRun, dateOrder: $dateOrder) {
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
      sheetName
      notices
      sample { line name civil birth birthNote phone }
      dateOrderNeeded
      dateOrderQuestion
      dateOrder
      importId
    }
  }
`;
