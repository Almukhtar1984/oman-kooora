import { Badge, Box, Button, Group, Modal, Stack, Text, Tooltip } from "@mantine/core";
import { Check, X } from "tabler-icons-react";
import React, { useState } from "react";
import { Notyf } from "notyf";
import { AllLeaguesTeam, useAccepteParticipatingTeams, useRejecteParticipatingTeams } from "../../graphql";
import { canAnswerInvitation, invitationOf } from "../../lib/helpers/leagueInvitation";

// ردّ الفريق على دعوة المسابقة، ظاهراً على البطاقة والجدول — كان داخل ⋮ باسم «المشاركة»
// فلم يعرف الفريق أنه ردّ: «المسابقة توصل للفريق، لكن ما يظهر له أيقونات مشارك أو غير
// مشارك» (العميل، 2026-12-29).
//
// - دعوةٌ تنتظر في دورةٍ يقبل الخادم الردّ فيها: «مشارك» و«غير مشارك» (بتأكيد).
// - بعد الردّ: «مشارك» أو «غير مشارك».
// - دورة النادي التي لم يُدعَ إليها الفريق: الدعوة عند النادي، ولا انضمام من الفريق.
//
// يُرسل معرّف سطر مشاركة الفريق (participatingTeams[].id) لا معرّف الدورة (be0750e).

/** دورةٌ من نادي الفريق لم يُدعَ إليها: الدعوة من النادي وحده. */
export const CLUB_LEAGUE_LABEL = "دورة ناديك — الدعوة من النادي، ولم يُدعَ فريقك بعد";

const serverMessage = (error: any, fallback: string) => error?.graphQLErrors?.[0]?.message || fallback;

type Props = {
    league: any;
    idTeam: any;
    /** card: بطاقة الجوال (زرّان بعرض البطاقة)؛ table: خانة الجدول (زرّان صغيران). */
    layout?: "card" | "table";
};

export const InvitationAnswer = ({ league, idTeam, layout = "card" }: Props) => {
    const entry = invitationOf(league, idTeam);
    const [confirming, setConfirming] = useState(false);
    const [accept, { loading: accepting }] = useAccepteParticipatingTeams();
    const [reject, { loading: rejecting }] = useRejecteParticipatingTeams();
    const busy = accepting || rejecting;
    const small = layout === "table";

    const answer = (send: any, field: string, done: string, failed: string, after?: () => void) => {
        if (busy || !entry?.id) return;
        const notyf = typeof window !== "undefined" ? new Notyf({ position: { x: "right", y: "bottom" } }) : null;
        send({
            variables: { id: entry.id },
            refetchQueries: [AllLeaguesTeam],
            onCompleted: (result: any) => {
                // {status:false}: لم يتغيّر شيء، فلا يُقال «تم».
                if (!result?.[field]?.status) { notyf?.error(failed); return; }
                after?.();
                notyf?.success(done);
            },
            onError: (error: any) => notyf?.error(serverMessage(error, failed)),
        });
    };
    const onAccept = () => answer(accept, "accepteParticipatingTeams", "سُجّلت مشاركة فريقك", "تعذّر تسجيل المشاركة");
    const onReject = () => answer(reject, "rejecteParticipatingTeams", "سُجّل أن فريقك غير مشارك", "تعذّر تسجيل عدم المشاركة", () => setConfirming(false));

    if (!entry) {
        return small ? (
            <Tooltip label={CLUB_LEAGUE_LABEL} withinPortal multiline width={220}>
                <Badge fw={500} color="blue" variant="light" title={CLUB_LEAGUE_LABEL}>دورة ناديك</Badge>
            </Tooltip>
        ) : (
            <Badge size="sm" radius="sm" color="blue" variant="light" sx={{ height: "auto", whiteSpace: "normal", paddingBlock: 4 }}>
                {CLUB_LEAGUE_LABEL}
            </Badge>
        );
    }

    if (entry.status === "accepted") {
        return <Badge color="teal" variant="filled" radius="sm" size={small ? "md" : "lg"} leftSection={<Check size={12} />}>مشارك</Badge>;
    }
    if (entry.status === "rejected") {
        return <Badge color="red" variant="light" radius="sm" size={small ? "md" : "lg"} leftSection={<X size={12} />}>غير مشارك</Badge>;
    }
    if (!canAnswerInvitation(league, idTeam)) {
        // دعوةٌ تنتظر في دورةٍ انتهت: الخادم لا يقبل الردّ فيها.
        return small
            ? <Badge color="gray" variant="light" radius="sm" title="انتهت الدورة دون ردّ">انتهت الدورة</Badge>
            : <Badge color="gray" variant="light" radius="sm">انتهت الدورة دون ردّ</Badge>;
    }

    const yes = (
        <Button
            size={small ? "xs" : "sm"}
            color="teal"
            leftIcon={small ? undefined : <Check size={16} />}
            fullWidth={small}
            loading={accepting}
            disabled={busy}
            onClick={onAccept}
            aria-label={`مشارك في ${league?.name || "الدورة"}`}
        >
            مشارك
        </Button>
    );
    const no = (
        <Button
            size={small ? "xs" : "sm"}
            color="red"
            variant="outline"
            leftIcon={small ? undefined : <X size={16} />}
            fullWidth={small}
            disabled={busy}
            onClick={() => setConfirming(true)}
            aria-label={`غير مشارك في ${league?.name || "الدورة"}`}
        >
            غير مشارك
        </Button>
    );
    // في الجدول: الزرّان فوق بعضهما، فلا يتّسع عمودٌ ولا يخرج ⋮ من الجدول على 1280.
    const buttons = small
        ? <Stack spacing={4} w={104} py={6}>{yes}{no}</Stack>
        : <Group spacing="xs" noWrap grow>{yes}{no}</Group>;

    return (
        <>
            {small ? buttons : (
                <Box p="sm" sx={(theme) => ({ borderRadius: theme.radius.md, background: theme.colors.yellow[0], border: `1px solid ${theme.colors.yellow[3]}` })}>
                    <Stack spacing={8}>
                        <Text size="sm" weight={600}>دعوةٌ للمشاركة في هذه الدورة — بانتظار ردّ فريقك</Text>
                        {buttons}
                    </Stack>
                </Box>
            )}

            <Modal
                opened={confirming}
                onClose={() => setConfirming(false)}
                title={<Text weight={700}>فريقك غير مشارك؟</Text>}
                size="sm"
                centered
                withinPortal
            >
                <Stack spacing="md">
                    <Text size="sm">
                        لن يشارك فريقك في «{league?.name || "الدورة"}». بعد الردّ لا يستطيع الفريق تغييره من هنا.
                    </Text>
                    <Group position="right" spacing="xs">
                        <Button variant="default" onClick={() => setConfirming(false)} disabled={rejecting}>رجوع</Button>
                        <Button color="red" leftIcon={<X size={16} />} loading={rejecting} disabled={busy} onClick={onReject}>
                            تأكيد: غير مشارك
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
};

export default InvitationAnswer;
