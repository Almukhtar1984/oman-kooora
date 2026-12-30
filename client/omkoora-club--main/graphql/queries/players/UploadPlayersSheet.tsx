import { gql } from "@apollo/client";

// ملف اللاعبين: dryRun معاينةٌ لا تكتب شيئاً (الخطة نفسها التي تُكتب)، وdateOrder ترتيب
// التواريخ المكتوبة نصّاً حين يسأل عنه الخادم (dmy | mdy).
export const UploadPlayersSheet = gql`
  mutation UploadPlayersSheet($teamId: ID!, $file: Upload!, $dryRun: Boolean, $dateOrder: String) {
    uploadPlayersSheet(teamId: $teamId, file: $file, dryRun: $dryRun, dateOrder: $dateOrder) {
      numberOfPersonCreated
      numberOfPersonRefused
      dryRun
      created
      toCreate
      duplicates
      rejected
      warnings
      failed
      total
      birthUnread
      birthUpdated
      membersBirthUpdated
      tooLong
      tooLongRows
      sheetName
      notices
      dateOrderNeeded
      dateOrderQuestion
      dateOrder
      sample { line name civil birth birthNote phone }
      issues { line name kind message }
      issuesTotal
      importId
    }
  }
`;
