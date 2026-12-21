import { Button, Text } from "@mantine/core";
import React from "react";
import { Clock } from "tabler-icons-react";

// القرارات والمحضر ينتظران الحضور الفعلي: جملةٌ واحدة من الخادم تقول متى يُسجَّل ومن
// يسجّله (attendanceHint)، والزر لمن يسجّله الآن. الملف نفسه في اللوحتين.

export const AttendancePrompt = ({ hint, onRecord }: { hint: string; onRecord?: (() => void) | null }) => (
    <>
        <Text size="sm" color="dimmed" align="center" sx={{ maxWidth: 480 }}>{hint}</Text>
        {onRecord ? <Button mt={4} leftIcon={<Clock size={16} />} onClick={onRecord}>تسجيل الحضور</Button> : null}
    </>
);

export default AttendancePrompt;
