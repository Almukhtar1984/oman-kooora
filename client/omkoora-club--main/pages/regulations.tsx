import {
    Alert, Badge, Box, Button, Collapse, Container, Group, Menu, Modal, Paper, SimpleGrid, Stack, Text, TextInput, Title,
} from "@mantine/core";
import { useTheme } from "@emotion/react";
import type { MantineTheme } from "@mantine/core";
import {
    ChevronDown, Download, Edit, Eye, EyeOff, Gavel, History, InfoCircle, Lock, Plus, Search, Trash,
} from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect, useMemo, useState } from "react";
import { Notyf } from "notyf";

import { useClubRegulations, useDeleteClubRegulation, useSetClubRegulationStatus } from "../graphql";
import DataState from "../components/Loading/DataState";
import RegulationFormModal from "../components/Regulations/RegulationFormModal";
import useStore from "../store/useStore";
import { getImageUrl } from "../lib/helpers/image";
import { formatDay } from "../lib/helpers/date";
import { Regulation, isPublished, searchRegulations, serverMessage, statusLabel } from "../lib/helpers/regulations";

// «اللوائح والأنظمة» — مرجع النادي الموحّد للوائحه وأنظمته وتعليماته (العميل، 2026-12-24).
//
// «بفكرة الاستمارات نفسها»: يضيف النادي اللائحة (عنوان، وصف مختصر، ملف PDF)، ويحفظها
// مسودةً أو ينشرها فتظهر لكل فرقه في «اللوائح والأنظمة» عندها. واستبدال ملفها يصل الفرقَ
// إصداره الجديد، والسابق يبقى هنا في «النسخ السابقة».
//
// الصلاحيات مفاتيح «الاستمارات» نفسها في صفحة «الصلاحيات»: 1 عرض، 2 إضافة، 3 تعديل
// ونشر وإخفاء، 4 حذف — ورئيس النادي له كلها.

const notyf = () => new Notyf({ position: { x: "right", y: "bottom" } });

const RegulationCard = ({
    regulation, may, onEdit, onStatus, onDelete,
}: {
    regulation: Regulation;
    may: (key: string) => boolean;
    onEdit: () => void;
    onStatus: (status: "draft" | "published") => void;
    onDelete: () => void;
}) => {
    const [showVersions, setShowVersions] = useState(false);
    const published = isPublished(regulation);
    const older = (regulation.versions || []).filter((version) => version.version !== regulation.version);
    const editable = regulation.canEdit !== false;
    const date = published ? regulation.published_at || regulation.updatedAt : regulation.createdAt;

    return (
        <Paper withBorder radius="md" p="md" data-testid="regulation-card">
            <Stack spacing={10} h="100%">
                <Group position="apart" noWrap align="flex-start">
                    <Group spacing={6}>
                        <Badge color={published ? "green" : "gray"} variant={published ? "filled" : "light"}>
                            {statusLabel(regulation.status)}
                        </Badge>
                        <Badge color="blue" variant="outline">الإصدار {regulation.version || 1}</Badge>
                    </Group>
                    {editable && (may("3") || may("4")) ? (
                        <Menu withArrow shadow="md" position="bottom-end">
                            <Menu.Target>
                                <Button size="xs" variant="subtle" rightIcon={<ChevronDown size={14} />} aria-label={`إجراءات ${regulation.title}`}>
                                    إجراءات
                                </Button>
                            </Menu.Target>
                            <Menu.Dropdown>
                                {may("3") ? <Menu.Item icon={<Edit size={14} />} onClick={onEdit}>تعديل أو استبدال الملف</Menu.Item> : null}
                                {may("3") && published ? (
                                    <Menu.Item icon={<EyeOff size={14} />} onClick={() => onStatus("draft")}>إخفاء عن الفرق</Menu.Item>
                                ) : null}
                                {may("4") ? <Menu.Item color="red" icon={<Trash size={14} />} onClick={onDelete}>حذف</Menu.Item> : null}
                            </Menu.Dropdown>
                        </Menu>
                    ) : null}
                </Group>

                <Box>
                    <Text weight={700} size="md">{regulation.title}</Text>
                    {regulation.description ? (
                        <Text size="sm" color="dimmed" mt={4} sx={{ whiteSpace: "pre-line" }} lineClamp={4}>{regulation.description}</Text>
                    ) : null}
                </Box>

                <Text size="xs" color="dimmed">
                    {published ? "منشورة لفرق النادي منذ" : "مسودة — لا تراها الفرق. أُضيفت في"} {formatDay(date)}
                </Text>

                <Group spacing="xs" mt="auto">
                    {regulation.file ? (
                        <Button
                            size="xs"
                            variant="light"
                            leftIcon={<Download size={14} />}
                            component="a"
                            href={getImageUrl(regulation.file)}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            تحميل PDF
                        </Button>
                    ) : null}
                    {editable && may("3") && !published ? (
                        <Button size="xs" leftIcon={<Eye size={14} />} onClick={() => onStatus("published")}>نشر للفرق</Button>
                    ) : null}
                    {older.length ? (
                        <Button size="xs" variant="subtle" leftIcon={<History size={14} />} onClick={() => setShowVersions((open) => !open)}>
                            النسخ السابقة ({older.length})
                        </Button>
                    ) : null}
                </Group>

                <Collapse in={showVersions}>
                    <Stack spacing={4} pt={4}>
                        {older.map((version) => (
                            <Group key={version.id} position="apart" spacing="xs">
                                <Text size="xs">الإصدار {version.version} — {formatDay(version.createdAt)}</Text>
                                {version.file ? (
                                    <Button
                                        size="xs"
                                        variant="subtle"
                                        compact
                                        component="a"
                                        href={getImageUrl(version.file)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        تحميل
                                    </Button>
                                ) : null}
                            </Group>
                        ))}
                    </Stack>
                </Collapse>
            </Stack>
        </Paper>
    );
};

export default function Regulations() {
    const theme = useTheme() as MantineTheme;
    const userData = useStore((state: any) => state.userData);
    const club = userData?.person?.clubManagement?.club;
    const role = userData?.person?.clubManagement?.role ?? null;
    const keys: string[] = String(userData?.permission?.forms ?? "").split(",").filter(Boolean);
    const may = (key: string) => role === "1" || keys.includes(key);

    const [load, { data, loading }] = useClubRegulations();
    const [setStatus] = useSetClubRegulationStatus();
    const [remove, { loading: removing }] = useDeleteClubRegulation();

    const [search, setSearch] = useState("");
    const [editing, setEditing] = useState<Regulation | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const [deleting, setDeleting] = useState<Regulation | null>(null);

    useEffect(() => {
        if (club?.id) load({ variables: { idClub: club.id } });
    }, [club?.id, load]);

    useEffect(() => { useStore.setState({ isLayoutDisabled: false }); }, []);

    const rows: Regulation[] = useMemo(() => data?.clubRegulations || [], [data]);
    const shown = useMemo(() => searchRegulations(rows, search), [rows, search]);
    const publishedCount = rows.filter(isPublished).length;

    const openAdd = () => { setEditing(null); setFormOpen(true); };
    const openEdit = (regulation: Regulation) => { setEditing(regulation); setFormOpen(true); };

    const changeStatus = (regulation: Regulation, status: "draft" | "published") => {
        setStatus({ variables: { id: regulation.id, status } })
            .then(() => notyf().success(status === "published"
                ? `نُشرت «${regulation.title}» — تظهر لكل فرق النادي ووصلها إشعار`
                : `أُخفيت «${regulation.title}» عن الفرق — تبقى هنا مسودة`))
            .catch((error: any) => notyf().error({ message: serverMessage(error, "تعذّر تغيير الحالة"), duration: 8000 }));
    };

    const confirmDelete = () => {
        if (!deleting) return;
        remove({ variables: { id: deleting.id } })
            .then(() => { notyf().success(`حُذفت «${deleting.title}»`); setDeleting(null); })
            .catch((error: any) => notyf().error({ message: serverMessage(error, "تعذّر الحذف"), duration: 8000 }));
    };

    if (userData && !may("1")) {
        return (
            <Container size="xl">
                <Head><title>اللوائح والأنظمة</title></Head>
                <Stack justify="center" align="center" h="calc(100vh - 200px)">
                    <Lock color={theme.colors.gray[4]} size={100} strokeWidth={1.5} />
                    <Title size="h5" color={theme.colors.gray[5]}>ليس لديك الاذن بإكتشاف محتوى الصفحة</Title>
                </Stack>
            </Container>
        );
    }

    return (
        <>
            <Head><title>اللوائح والأنظمة</title></Head>
            <Container size="xl" py="lg">
                <Group position="apart" mb="md">
                    <Group spacing={8}>
                        <Gavel size={22} />
                        <Title order={3}>اللوائح والأنظمة</Title>
                        {rows.length ? (
                            <Text size="sm" color="dimmed">({publishedCount} منشورة من {rows.length})</Text>
                        ) : null}
                    </Group>
                    {may("2") ? (
                        <Button leftIcon={<Plus size={16} strokeWidth={3} />} onClick={openAdd}>إضافة لائحة أو نظام</Button>
                    ) : null}
                </Group>

                <Alert color="blue" icon={<InfoCircle size={16} />} mb="md">
                    مرجع النادي الموحّد للوائحه وأنظمته وتعليماته. ما تنشره هنا يظهر لكل فرق النادي في «اللوائح والأنظمة»
                    عندها، تطّلع عليه وتحمّل ملفه، ويصلها إشعار. وحين تستبدل ملف لائحةٍ منشورة يصلها الإصدار الجديد،
                    ويبقى السابق محفوظاً هنا. والمسودة لا يراها إلا النادي.
                </Alert>

                {rows.length > 3 ? (
                    <TextInput
                        mb="md"
                        maw={360}
                        icon={<Search size={16} />}
                        placeholder="بحث في العناوين والأوصاف"
                        aria-label="بحث في اللوائح"
                        value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)}
                    />
                ) : null}

                <DataState
                    loading={loading && !data}
                    empty={!shown.length}
                    variant="cards"
                    count={3}
                    loadingLabel="جارٍ تحميل اللوائح"
                    emptyLabel={rows.length ? "لا لائحة تطابق البحث" : "لم يُضف النادي لائحة بعد — ابدأ بـ«إضافة لائحة أو نظام»"}
                >
                    <SimpleGrid cols={3} spacing="md" breakpoints={[{ maxWidth: "md", cols: 2 }, { maxWidth: "sm", cols: 1 }]}>
                        {shown.map((regulation) => (
                            <RegulationCard
                                key={regulation.id}
                                regulation={regulation}
                                may={may}
                                onEdit={() => openEdit(regulation)}
                                onStatus={(status) => changeStatus(regulation, status)}
                                onDelete={() => setDeleting(regulation)}
                            />
                        ))}
                    </SimpleGrid>
                </DataState>
            </Container>

            <RegulationFormModal
                opened={formOpen}
                onClose={() => setFormOpen(false)}
                regulation={editing}
                idClub={club?.id}
                canPublish={editing ? may("3") : may("2")}
            />

            <Modal
                opened={Boolean(deleting)}
                onClose={() => (removing ? null : setDeleting(null))}
                centered
                title={<Text weight={700}>حذف اللائحة</Text>}
            >
                <Text size="sm">
                    حذف «{deleting?.title}»؟ تختفي من هذه الصفحة ومن لوحات كل فرق النادي.
                </Text>
                <Group position="right" spacing="xs" mt="lg">
                    <Button variant="default" onClick={() => setDeleting(null)} disabled={removing}>إلغاء</Button>
                    <Button color="red" leftIcon={<Trash size={15} />} onClick={confirmDelete} loading={removing}>حذف</Button>
                </Group>
            </Modal>
        </>
    );
}
