import { Button, Group, Modal, Stack, Text, Textarea } from "@mantine/core";
import React, { useState } from "react";
import { Check, X } from "tabler-icons-react";
import { useRespondMeetingInvitation } from "../../graphql";
import { errorText, toast } from "./feedback";

// الرد على دعوة اجتماع: «سأحضر» أو اعتذار (وثيقة العميل، القسم 5) — بملاحظةٍ اختيارية
// للاعتذار. وهو ردٌّ لا حضور: الحضور الفعلي يسجّله الرئيس أو المقرر. الملف نفسه في اللوحتين.

type Props = {
    idParticipant: string;
    response?: string | null;
    compact?: boolean;
    /** «نيابةً عن»: المنظّم يسجّل ردّ مدعوٍّ أبلغه بغير المنصة. */
    onBehalfOf?: string | null;
};

export const InvitationActions = ({ idParticipant, response, compact = false, onBehalfOf = null }: Props) => {
    const [respond, { loading }] = useRespondMeetingInvitation();
    const [declining, setDeclining] = useState(false);
    const [note, setNote] = useState("");

    const send = async (value: "accepted" | "declined", text?: string) => {
        try {
            await respond({ variables: { idParticipant, response: value, note: text?.trim() || null } });
            toast().success(value === "accepted" ? "وصل ردّك: ستحضر الاجتماع" : "تم تسجيل الاعتذار");
            setDeclining(false);
            setNote("");
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    const size = compact ? "xs" : "sm";
    return (
        <>
            <Group spacing="xs" noWrap>
                <Button
                    size={size}
                    color="teal"
                    variant={response === "accepted" ? "filled" : "light"}
                    leftIcon={<Check size={16} />}
                    loading={loading}
                    onClick={() => send("accepted")}
                >
                    سأحضر
                </Button>
                <Button
                    size={size}
                    color="orange"
                    variant={response === "declined" ? "filled" : "light"}
                    leftIcon={<X size={16} />}
                    disabled={loading}
                    onClick={() => setDeclining(true)}
                >
                    اعتذار
                </Button>
            </Group>
            <Modal opened={declining} onClose={() => setDeclining(false)} title="الاعتذار عن الحضور" centered>
                <Stack>
                    {onBehalfOf ? <Text size="sm" color="dimmed">نيابةً عن {onBehalfOf}</Text> : null}
                    <Textarea
                        label="سبب الاعتذار (اختياري)"
                        placeholder="مثلاً: سفر"
                        value={note}
                        maxLength={255}
                        autosize
                        minRows={2}
                        onChange={(event) => setNote(event.currentTarget.value)}
                    />
                    <Group position="right">
                        <Button variant="default" onClick={() => setDeclining(false)}>رجوع</Button>
                        <Button color="orange" loading={loading} onClick={() => send("declined", note)}>تسجيل الاعتذار</Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
};

export default InvitationActions;
