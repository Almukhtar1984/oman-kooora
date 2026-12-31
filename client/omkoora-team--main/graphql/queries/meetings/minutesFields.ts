// حقول المحضر التي يطلبها أكثر من استعلام: محضر الاجتماع، والمحضر الوارد إلى النادي.
// الملف نفسه في لوحتي النادي والفريق.
//
// الحاضر والموقّع والبند يحملون المعرّف نفسه في كل نسخ المحضر بحالٍ مختلفة (وقّع على
// الأولى، ولم يوقّع على الثانية): فلا يُطلب معرّفهم هنا، وإلا خلطت ذاكرة Apollo النسختين.

export const DOCUMENT = `
    idVersion reference version status statusLabel isCurrent meetingReference title typeName
    clubName clubLogo teamName teamLogo date weekday startTime endedAt mode modeLabel place
    chair { name title }
    secretary { name title }
    attendance { name title role roleLabel attendance attendanceLabel checkIn checkOut note }
    agenda { number title description discussion files { id label } }
    decisions { number reference kindLabel text agendaNumber agendaTitle responsible dueDate priority priorityLabel files { id label } }
    bodyHtml closingNotes
    files { id label }
    signers { role roleLabel name title hasAccount signed signedAt signatureImage stamped stampImage signerInImage }
    approverName approvedAt
`;

/** نسخةٌ أرسلها الفريق إلى ناديه، وما فعله النادي بها. */
export const SUBMISSION = `
    id reference version idTeam teamName subject typeName meetingDate weekday status statusLabel isOpen
    sentAt senderName receivedAt receiverName reviewedAt reviewerName decidedAt deciderName returnNote
`;
