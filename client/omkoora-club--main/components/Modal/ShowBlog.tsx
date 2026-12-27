import { Avatar, Badge, Box, Group, Image, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { Clock } from "tabler-icons-react";
import React from "react";
import { useMediaQuery } from "@mantine/hooks";
import Modal, { Props as ModalProps } from "./Modal";
import { RichTextBox } from "../RichTextEditor";
import { getImageUrl } from "../../lib/helpers/image";
import { NEWS_STATUS, newsDay, newsSource } from "../../lib/helpers/news";

type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
} & ModalProps;

// عرض الخبر كما يقرؤه الزائر: الحالة والجهة والتاريخ، ثم الغلاف وبقية الصور، ثم النص.

export const ShowBlog = ({ data, ...props }: Props) => {
    const mobile = useMediaQuery("(max-width: 48em)");
    const status = NEWS_STATUS[data?.status];
    const source = newsSource(data);
    const images: any[] = data?.attachment || [];
    const [cover, ...rest] = images;
    const day = newsDay(data?.createdAt);

    return (
        <Modal
            {...props}
            fullScreen={Boolean(mobile)}
            title={
                <Group spacing={6}>
                    {status ? <Badge color={status.color} variant="light" radius="sm">{status.label}</Badge> : null}
                    <Badge color={source.kind === "team" ? "indigo" : "blue"} variant="outline" radius="sm">
                        {source.kind === "team" ? "خبر فريق" : "خبر النادي"}
                    </Badge>
                </Group>
            }
        >
            <Stack spacing="md" pb="md">
                <Box>
                    <Title order={3} color="#1E3A8A">{data?.subject}</Title>
                    <Group spacing="md" mt={6}>
                        <Group spacing={6} noWrap>
                            <Avatar src={source.logo ? getImageUrl(source.logo) : null} size={22} radius="xl" />
                            <Text size="sm" color="dimmed">{source.name}</Text>
                        </Group>
                        {day ? (
                            <Group spacing={4} noWrap>
                                <Clock size={14} color="#868E96" />
                                <Text size="sm" color="dimmed">{day}</Text>
                            </Group>
                        ) : null}
                    </Group>
                </Box>

                {data?.short_description ? <Text color="gray.7" weight={500}>{data.short_description}</Text> : null}

                {cover ? (
                    <Image src={getImageUrl(cover?.content)} height={mobile ? 220 : 380} fit="cover" radius="md" alt={data?.subject || ""} withPlaceholder />
                ) : null}
                {rest.length ? (
                    <SimpleGrid cols={3} spacing="xs" breakpoints={[{ maxWidth: "sm", cols: 2 }]}>
                        {rest.map((item: any) => (
                            <Image key={item?.id} src={getImageUrl(item?.content)} height={120} fit="cover" radius="md" alt="" withPlaceholder />
                        ))}
                    </SimpleGrid>
                ) : null}

                {data?.description ? (
                    <Box sx={{
                        '& [class*="RichTextEditor-root"]': { border: 0 },
                        '& [class*="RichTextEditor-content"] .ProseMirror': { padding: 0, fontSize: 15, lineHeight: 1.8 },
                    }}>
                        <RichTextBox content={data.description} />
                    </Box>
                ) : null}
            </Stack>
        </Modal>
    );
};
