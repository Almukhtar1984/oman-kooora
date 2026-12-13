import { Stepper, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import React from "react";
import { ArrowBackUp } from "tabler-icons-react";
import { trackIndex, trackSteps } from "../../lib/helpers/teamMinutes";

// متابعة المحضر بعد إرساله إلى النادي (طلب العميل 2026-12-13): أُرسل ← استُلم ← رُوجع ←
// القرار، وعلى كلٍّ من فعلها ومتى. الملف نفسه في اللوحتين.

export const SubmissionTrack = ({ submission }: { submission: any }) => {
    const compact = useMediaQuery("(max-width: 600px)");
    const returned = submission.status === "returned";
    return (
        <Stepper active={trackIndex(submission.status)} size="xs" iconSize={26} color="teal" orientation={compact ? "vertical" : "horizontal"}>
            {trackSteps(submission).map((step) => {
                const back = returned && step.key === "decided";
                return (
                    <Stepper.Step key={step.key} label={step.label} description={step.at ? <>{step.by}<Text span size="xs" sx={{ display: "block" }}>{step.at}</Text></> : null}
                        color={back ? "orange" : undefined} completedIcon={back ? <ArrowBackUp size={14} /> : undefined} />
                );
            })}
        </Stepper>
    );
};

export default SubmissionTrack;
