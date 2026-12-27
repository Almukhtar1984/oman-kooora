import { ActionIcon, Avatar, Badge, BoxProps, Center, Divider, Group, Image, Menu, Paper, Stack, Text, UnstyledButton } from "@mantine/core";
import { Check, Clock, DotsVertical, Eye, News, Trash, X } from "tabler-icons-react";
import React from "react";
import { getImageUrl } from "../../lib/helpers/image";
import { NEWS_STATUS, newsAgo, newsCover, newsSource } from "../../lib/helpers/news";

// بطاقة خبرٍ بأسلوب بطاقة الاجتماع: شريط بلون الحالة، والصورة، والعنوان يفتح الخبر.
// النادي يرى أخباره وأخبار فرقه، ويقبل خبر الفريق أو يرفضه.

type Props = {
    data?: any;
    onEditModal?: (callback?: () => any) => void;
    onDeleteModal: (callback?: () => any) => void;
    setOpenShowModal: (callback?: () => any) => void;
    onOpenChangeStatusModal: (callback?: () => any) => void;
    hasPermission: (permission: string) => boolean;
    setNewStatus: (status: string) => void;
} & BoxProps;

const CardBlog = ({ data, onDeleteModal, setOpenShowModal, onOpenChangeStatusModal, setNewStatus, hasPermission, onEditModal: _edit, ...props }: Props) => {
    const status = NEWS_STATUS[data?.status];
    const source = newsSource(data);
    const cover = newsCover(data);
    const canView = hasPermission("1");
    const canDelete = hasPermission("4");
    const canDecide = canDelete && data?.status === "waiting";
    const when = newsAgo(data?.createdAt);
    const open = () => { if (canView) setOpenShowModal(() => data); };
    const decide = (next: "accepted" | "rejected") => { setNewStatus(next); onOpenChangeStatusModal(() => data); };

    return (
        <Paper
            {...props}
            radius="md"
            sx={(theme) => ({
                // الإطار هنا لا في withBorder: إطار withBorder يُكتب بعد sx فيمحو شريط الحالة.
                border: `1px solid ${theme.colors.gray[3]}`,
                height: "100%",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                borderInlineStart: `4px solid ${theme.colors[status?.color || "gray"][5]}`,
                transition: "box-shadow 150ms ease",
                "&:hover": { boxShadow: theme.shadows.sm },
            })}
        >
            <UnstyledButton onClick={open} tabIndex={-1} aria-hidden sx={{ cursor: canView ? "pointer" : "default" }}>
                {cover ? (
                    <Image src={getImageUrl(cover)} height={150} fit="cover" alt="" withPlaceholder />
                ) : (
                    // خبرٌ بلا صورة: غلافٌ هادئ بالارتفاع نفسه، فتصطفّ البطاقات.
                    <Center h={150} sx={{ background: "linear-gradient(135deg, #EFF6FF 0%, #F8FAFC 100%)" }}>
                        <News size={44} color="#BFDBFE" strokeWidth={1.5} />
                    </Center>
                )}
            </UnstyledButton>

            <Stack spacing={8} p="md" sx={{ flex: 1 }}>
                <Group position="apart" noWrap align="flex-start" spacing="xs">
                    <Group spacing={6}>
                        {status ? <Badge color={status.color} variant="light" radius="sm">{status.label}</Badge> : null}
                        <Badge color={source.kind === "team" ? "indigo" : "blue"} variant="outline" radius="sm">
                            {source.kind === "team" ? "خبر فريق" : "خبر النادي"}
                        </Badge>
                    </Group>
                    {canView || canDelete ? (
                        <Menu withinPortal position="bottom-end" shadow="md">
                            <Menu.Target>
                                <ActionIcon aria-label={`خيارات الخبر ${data?.subject || ""}`}>
                                    <DotsVertical size={16} color="#868E96" />
                                </ActionIcon>
                            </Menu.Target>
                            <Menu.Dropdown>
                                {canView ? <Menu.Item icon={<Eye size={14} />} onClick={open}>عرض</Menu.Item> : null}
                                {canDecide ? (
                                    <>
                                        <Menu.Item color="green" icon={<Check size={14} />} onClick={() => decide("accepted")}>قبول</Menu.Item>
                                        <Menu.Item color="red" icon={<X size={14} />} onClick={() => decide("rejected")}>رفض</Menu.Item>
                                    </>
                                ) : null}
                                {canDelete ? (
                                    <>
                                        <Divider />
                                        <Menu.Item color="red" icon={<Trash size={14} />} onClick={() => onDeleteModal(() => data)}>حذف</Menu.Item>
                                    </>
                                ) : null}
                            </Menu.Dropdown>
                        </Menu>
                    ) : null}
                </Group>

                <UnstyledButton data-news-open onClick={open} disabled={!canView} sx={{ cursor: canView ? "pointer" : "default" }}>
                    <Text weight={700} size="lg" color="#1E3A8A" lineClamp={2}>{data?.subject}</Text>
                </UnstyledButton>
                {data?.short_description ? <Text size="sm" color="dimmed" lineClamp={2}>{data.short_description}</Text> : null}

                <Group position="apart" spacing="xs" mt="auto" pt={4} noWrap>
                    <Group spacing={6} noWrap sx={{ minWidth: 0 }}>
                        <Avatar src={source.logo ? getImageUrl(source.logo) : null} size={22} radius="xl" />
                        <Text size="xs" color="dimmed" lineClamp={1}>{source.name}</Text>
                    </Group>
                    {when ? (
                        <Group spacing={4} noWrap sx={{ flexShrink: 0 }}>
                            <Clock size={14} color="#868E96" />
                            <Text size="xs" color="dimmed">{when}</Text>
                        </Group>
                    ) : null}
                </Group>
            </Stack>
        </Paper>
    );
};

export default CardBlog;
