import {
    Box, Button, Group, Text, Stack, Paper, Badge, Loader, Center, ThemeIcon,
} from "@mantine/core";
import { Robot, Ballpen } from "tabler-icons-react";
import React, { useEffect } from "react";
import { Notyf } from "notyf";
import { useMediaQuery } from "@mantine/hooks";
import { ModalTitle } from "../News/NewsParts";
import Modal, { Props as ModalProps } from "./Modal";
import useStore from "../../store/useStore";
import { useAiMatchCandidates, useDraftMatchNews } from "../../graphql";

type Props = {
    // يُسلَّم الخبر المكتوب لنموذج «إضافة خبر» — فيُراجَع ويُرفق بصوره قبل النشر.
    onDraft: (draft: { subject?: string; short_description?: string; description?: string }) => void;
} & ModalProps;

const stateBadge = (s: string) => {
    if (s === "end") return <Badge size="sm" color="teal" variant="light">انتهت</Badge>;
    if (s === "playing") return <Badge size="sm" color="orange" variant="light">جارية</Badge>;
    return <Badge size="sm" color="gray" variant="light">لم تبدأ</Badge>;
};

export const GenerateMatchNewsModal = (props: Props) => {
    const userData = useStore((state: any) => state.userData);
    const idTeam = userData?.person?.member?.team?.id;
    const mobile = useMediaQuery("(max-width: 48em)");

    const [fetchCandidates, { data, loading }] = useAiMatchCandidates();
    const [generate, { loading: generating }] = useDraftMatchNews();
    const [busyId, setBusyId] = React.useState<string | null>(null);

    useEffect(() => {
        if (props.opened && idTeam) fetchCandidates({ variables: { id_team: idTeam, limit: 20 } });
    }, [props.opened, idTeam]);

    const matches: any[] = data?.aiMatchCandidates || [];

    // الخبر يُكتب ولا يُنشر: «لما يعمل توليد، يجي المحتوى في الحقول، ويقدر يزيد،
    // يعدّل، أو يضيف مرفقات» (العميل).
    const onGenerate = (m: any) => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        setBusyId(m.id);
        generate({
            variables: { id_match: m.id },
            onCompleted: (res: any) => {
                setBusyId(null);
                const draft = res?.draftMatchNews;
                if (!draft) { notyf.error("تعذّر توليد الخبر"); return; }
                props.onDraft(draft);
            },
            onError: ({ graphQLErrors }: any) => {
                setBusyId(null);
                notyf.error(graphQLErrors?.[0]?.message || "تعذّر توليد الخبر (تأكد من تفعيل الذكاء الاصطناعي)");
            },
        });
    };

    return (
        <Modal {...props} fullScreen={Boolean(mobile)} title={<ModalTitle>{props.title}</ModalTitle>}>
            <Box pb="md">
                <Group spacing={10} noWrap align="flex-start" mb="md">
                    <ThemeIcon size={32} radius="md" variant="light" color="grape"><Robot size={18} /></ThemeIcon>
                    <Text size="sm" color="dimmed">اختر مباراة ليكتب الذكاء الاصطناعي خبرها في نموذج «إضافة خبر» — راجعه وأرفق صوره ثم أرسله لقبول النادي.</Text>
                </Group>

                {loading ? (
                    <Center py={40}><Loader variant="dots" /></Center>
                ) : matches.length === 0 ? (
                    <Stack align="center" spacing={6} py={40}>
                        <Ballpen size={44} color="#CED4DA" strokeWidth={1.5} />
                        <Text color="dimmed">لا توجد مباريات متاحة بعد.</Text>
                    </Stack>
                ) : (
                    <Stack spacing="xs">
                        {matches.map((m) => (
                            <Paper key={m.id} p="sm" radius="md" withBorder>
                                <Group position="apart" noWrap>
                                    <Box sx={{ flex: 1, minWidth: 0 }}>
                                        <Text size="sm" weight={600} lineClamp={1}>
                                            {m.teamA} <Text span color="grape" weight={700}>{m.goalsA} - {m.goalsB}</Text> {m.teamB}
                                        </Text>
                                        <Group spacing={6} mt={4}>
                                            {stateBadge(m.matchState)}
                                            {m.stage ? <Badge size="sm" color="grape" variant="outline">{m.stage}</Badge> : null}
                                            {m.date ? <Text size="xs" color="dimmed">{m.date}</Text> : null}
                                        </Group>
                                    </Box>
                                    <Button
                                        size="xs" color="grape" radius="md" sx={{ flexShrink: 0 }}
                                        leftIcon={<Ballpen size={14} />}
                                        loading={generating && busyId === m.id}
                                        disabled={generating}
                                        onClick={() => onGenerate(m)}
                                    >
                                        كتابة الخبر
                                    </Button>
                                </Group>
                            </Paper>
                        ))}
                    </Stack>
                )}
            </Box>
        </Modal>
    );
};
