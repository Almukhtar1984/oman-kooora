import { Alert, Anchor, Badge, Box, Button, Center, Container, Group, Loader, Modal, Paper, Stack, Text, Textarea, Title } from "@mantine/core";
import { useRouter } from "next/router";
import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowBackUp, ArrowRight, Check, Checks, Eye, FileText, InfoCircle, Printer, Shield } from "tabler-icons-react";
import {
    useApproveTeamMinutes, useReceiveTeamMinutes, useReturnTeamMinutes, useReviewTeamMinutes, useTeamMinutes, useTeamMinutesFileLink,
} from "../../graphql";
import { formatMeetingDay } from "../../lib/helpers/meetings";
import { CLUB_STATUS_LABELS, documentFiles, listQuery, SUBMISSION_COLORS, teamTitle } from "../../lib/helpers/teamMinutes";
import { MinutesDocument, printMinutes } from "./MinutesDocument";
import { SubmissionTrack } from "./SubmissionTrack";
import { errorText, toast } from "./feedback";
import { openProtectedFile } from "./protectedFile";

// محضر فريقٍ كما وصل النادي (طلب العميل 2026-12-13): قراءته بمرفقاته، ثم مراجعته واعتماده
// أو إعادته بملاحظات. فتحه أول مرة يُسجَّل استلاماً يراه الفريق. الأزرار ما يقوله الخادم.
// يفتحها حساب النادي؛ والملف نفسه في اللوحتين.

type Ask = "approve" | "return" | null;

export const TeamMinutesView = ({ id }: { id: string }) => {
    const router = useRouter();
    const { data, loading, error } = useTeamMinutes(id);
    const [receive] = useReceiveTeamMinutes();
    const [review, { loading: reviewing }] = useReviewTeamMinutes();
    const [approve, { loading: approving }] = useApproveTeamMinutes();
    const [giveBack, { loading: returning }] = useReturnTeamMinutes();
    const [getLink] = useTeamMinutesFileLink();
    const [ask, setAsk] = useState<Ask>(null);
    const [note, setNote] = useState("");
    const received = useRef<string | null>(null);

    const minutes = data?.teamMinutes;
    const submission = minutes?.submission;

    useEffect(() => {
        if (submission?.status !== "sent" || received.current === submission.id) return;
        received.current = submission.id;
        // إن فشل التسجيل فالقراءة لا تتوقف، ويُسجَّل في الفتح التالي.
        receive({ variables: { id: submission.id } }).catch(() => undefined);
    }, [submission?.id, submission?.status]); // eslint-disable-line react-hooks/exhaustive-deps

    if (loading && !minutes) return <Center h={300}><Loader /></Center>;
    const query = listQuery(router.query);
    const back = () => router.push(`/meetings/team-minutes${query}`);
    if (!minutes) {
        return (
            <Container size="md" py="xl">
                <Alert color="red" icon={<AlertCircle size={16} />} title="تعذّر فتح المحضر">{errorText(error, "المحضر غير موجود أو ليس لديك الاطلاع عليه")}</Alert>
                <Button mt="md" variant="subtle" leftIcon={<ArrowRight size={16} />} onClick={back}>العودة إلى محاضر الفرق</Button>
            </Container>
        );
    }

    const can = minutes.permissions || {};
    const doc = minutes.document;
    const files = documentFiles(doc);
    const newer = (minutes.others || []).find((row: any) => row.version > submission.version);
    const open = (idSubmission: string) => router.push(`/meetings/team-minutes/${idSubmission}${query}`);

    const run = async (work: () => Promise<unknown>, done: string) => {
        try {
            await work();
            toast().success(done);
            setAsk(null);
            setNote("");
        } catch (failure) {
            toast().error(errorText(failure));
        }
    };

    return (
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Container size="lg">
                <Anchor component="button" type="button" size="sm" mb="sm" onClick={back} sx={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <ArrowRight size={16} /> محاضر الفرق
                </Anchor>

                <Paper withBorder shadow="sm" radius="md" p="lg" mb="md">
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }} mb="md">
                        <Box sx={{ minWidth: 0, flex: "1 1 320px" }}>
                            <Group spacing={6} mb={6}><Shield size={20} color="#1E3A8A" /><Text size="lg" weight={700} color="#1E3A8A">{teamTitle(submission.teamName)}</Text></Group>
                            <Title order={3} sx={{ wordBreak: "break-word" }}>{submission.subject}</Title>
                            <Text size="sm" color="dimmed">{[formatMeetingDay({ meeting_date: submission.meetingDate, weekday: submission.weekday }), submission.typeName].filter(Boolean).join(" · ")}</Text>
                            <Group spacing={8} mt={8}>
                                <Badge color="indigo" variant="light" radius="sm" sx={{ direction: "ltr", fontFamily: "monospace", letterSpacing: 0.5 }}>{submission.reference}</Badge>
                                <Badge color={SUBMISSION_COLORS[submission.status] || "gray"} variant="filled" radius="sm">{CLUB_STATUS_LABELS[submission.status] || submission.statusLabel}</Badge>
                                {submission.version > 1 ? <Badge color="grape" variant="light" radius="sm">النسخة {submission.version}</Badge> : null}
                            </Group>
                        </Box>
                        <Group spacing="xs">
                            {can.canApprove ? <Button color="teal" leftIcon={<Check size={16} />} onClick={() => setAsk("approve")}>اعتماد المحضر</Button> : null}
                            {can.canReturn ? <Button variant="light" color="orange" leftIcon={<ArrowBackUp size={16} />} onClick={() => setAsk("return")}>إعادة للفريق بملاحظات</Button> : null}
                            {can.canReview ? <Button variant="light" leftIcon={<Checks size={16} />} loading={reviewing} onClick={() => run(() => review({ variables: { id: submission.id } }), "سُجّلت المراجعة، ويراها الفريق")}>تمت المراجعة</Button> : null}
                            <Button variant="default" leftIcon={<Printer size={16} />} onClick={() => printMinutes(doc)}>طباعة / حفظ PDF</Button>
                        </Group>
                    </Box>

                    <SubmissionTrack submission={submission} />
                </Paper>

                <Stack spacing="md">
                    {newer ? (
                        <Alert color="gray" icon={<InfoCircle size={16} />}>
                            <Group position="apart" spacing="xs">
                                <Text size="sm">أرسل الفريق نسخةً أحدث من هذا المحضر.</Text>
                                <Button size="xs" variant="light" onClick={() => open(newer.id)}>فتح النسخة {newer.version}</Button>
                            </Group>
                        </Alert>
                    ) : submission.status !== "returned" && minutes.beingRevised ? (
                        <Alert color="yellow" icon={<InfoCircle size={16} />}>
                            <Text size="sm">أعاد الفريق فتح هذا المحضر بعد إرساله، وقد يرسل نسخةً معدّلة. ما يظهر هنا النسخة التي أرسلها.</Text>
                        </Alert>
                    ) : null}
                    {submission.status === "returned" && submission.returnNote ? (
                        <Alert color="orange" icon={<ArrowBackUp size={16} />} title="ملاحظات النادي للفريق">
                            <Text size="sm" sx={{ whiteSpace: "pre-wrap" }}>{submission.returnNote}</Text>
                        </Alert>
                    ) : null}

                    <MinutesDocument doc={doc} />

                    {files.length ? (
                        <Paper withBorder radius="md" p="sm">
                            <Text size="sm" weight={600} mb={6}>مرفقات المحضر</Text>
                            <Stack spacing={6}>
                                {files.map((file) => (
                                    <Anchor key={file.id} component="button" type="button" size="sm" sx={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}
                                        onClick={() => openProtectedFile(({ variables }) => getLink({ variables: { id: submission.id, idFile: variables.id } }), "teamMinutesFileLink", file.id)}>
                                        <FileText size={16} />
                                        <Text component="span" lineClamp={1}>{file.label}</Text>
                                        {file.place ? <Text component="span" size="xs" color="dimmed">({file.place})</Text> : null}
                                    </Anchor>
                                ))}
                            </Stack>
                        </Paper>
                    ) : null}

                    {minutes.others?.length ? (
                        <Paper withBorder radius="md" p="sm">
                            <Text size="sm" weight={600} mb={6}>نسخ أخرى أرسلها الفريق من هذا المحضر</Text>
                            <Stack spacing={6}>
                                {minutes.others.map((row: any) => (
                                    <Group key={row.id} position="apart" spacing="xs">
                                        <Group spacing={8}>
                                            <Text size="sm">النسخة {row.version}</Text>
                                            <Badge color={SUBMISSION_COLORS[row.status] || "gray"} variant="light" radius="sm">{CLUB_STATUS_LABELS[row.status] || row.statusLabel}</Badge>
                                            <Text size="xs" color="dimmed">أُرسلت {row.sentAt}</Text>
                                        </Group>
                                        <Button size="xs" variant="subtle" leftIcon={<Eye size={14} />} onClick={() => open(row.id)}>عرض</Button>
                                    </Group>
                                ))}
                            </Stack>
                        </Paper>
                    ) : null}
                </Stack>

                <Modal opened={ask === "approve"} onClose={() => setAsk(null)} title="اعتماد محضر الفريق" centered>
                    <Stack>
                        <Text size="sm">يُسجَّل اعتماد النادي لهذه النسخة باسمك وتاريخ اليوم، ويصل الفريق إشعار بذلك.</Text>
                        <Group position="right">
                            <Button variant="default" onClick={() => setAsk(null)}>رجوع</Button>
                            <Button color="teal" loading={approving} onClick={() => run(() => approve({ variables: { id: submission.id } }), "اعتمد النادي المحضر")}>اعتماد</Button>
                        </Group>
                    </Stack>
                </Modal>
                <Modal opened={ask === "return"} onClose={() => setAsk(null)} title="إعادة المحضر للفريق" centered>
                    <Stack>
                        <Text size="sm">يعود المحضر إلى الفريق مسودةً ليعدّله حسب ملاحظاتك، ثم يعتمده ويرسله من جديد. وتبقى هذه النسخة محفوظة عند النادي كما وصلت.</Text>
                        <Textarea label="ملاحظاتك للفريق" withAsterisk autosize minRows={3} maxLength={2000} value={note} onChange={(event) => setNote(event.currentTarget.value)} />
                        <Group position="right">
                            <Button variant="default" onClick={() => setAsk(null)}>رجوع</Button>
                            <Button color="orange" loading={returning} disabled={!note.trim()} onClick={() => run(() => giveBack({ variables: { id: submission.id, note: note.trim() } }), "أُعيد المحضر للفريق مع ملاحظاتك")}>إعادة للفريق</Button>
                        </Group>
                    </Stack>
                </Modal>
            </Container>
        </Box>
    );
};

export default TeamMinutesView;
