import React, { useEffect, useState } from "react";
import { Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { showNotification } from "@mantine/notifications";
import { useSetMemberRole } from "../../graphql/hooks/members";
import { AllMembers, AllTechnicals } from "../../graphql/queries";
import { BOARD_POSITIONS, TECHNICAL_CLASSIFICATIONS } from "../../lib/helpers/classificationDetails";

// «يطلب من الفريق تحديد منصب» (العميل، 2026-11-22): من صُنّف قبل أن تُطلب
// التفاصيل بقي «عضو» أو «جهاز فني» عامّة — فيحدّد الفريق منصبه أو صفته.

type Props = {
    opened: boolean;
    onClose: () => void;
    data: any;
    type: "technical" | "member";
};

export const SetRoleModal = ({ opened, onClose, data, type }: Props) => {
    const [value, setValue] = useState<string | null>(null);
    const [setMemberRole, { loading }] = useSetMemberRole();
    useEffect(() => { if (opened) setValue(null); }, [opened]);

    const isBoard = type === "member";
    const label = isBoard ? "المنصب في مجلس الإدارة" : "الصفة في الجهاز الفني";
    const person = data?.person || data;
    const name = [person?.first_name, person?.second_name, person?.third_name, person?.tribe].filter(Boolean).join(" ");

    const save = async () => {
        if (!value || !data?.id) return;
        try {
            await setMemberRole({
                variables: { id: data.id, type, classification: value },
                refetchQueries: [isBoard ? AllMembers : AllTechnicals],
            });
            showNotification({ title: "تم", message: `حُدّد ${isBoard ? "المنصب" : "الصفة"}: ${value}`, color: "green" });
            onClose();
        } catch (error: any) {
            showNotification({
                title: "تعذّر الحفظ",
                message: error?.graphQLErrors?.[0]?.message || error?.message || "حاول مرة أخرى",
                color: "red",
            });
        }
    };

    return (
        <Modal opened={opened} onClose={onClose} title={isBoard ? "تحديد المنصب" : "تحديد الصفة"} centered>
            <Stack spacing="sm">
                {name ? <Text weight={600}>{name}</Text> : null}
                <Select
                    label={label}
                    placeholder={isBoard ? "نائب رئيس، أمين السر، أمين الصندوق…" : "مدرب، مساعد مدرب…"}
                    withAsterisk
                    withinPortal
                    // «رئيس» يجعل صاحبه رأس الفريق — يعيّنه النادي (الخادم يرفضه من الفريق).
                    data={isBoard ? BOARD_POSITIONS.filter((post) => post !== "رئيس") : TECHNICAL_CLASSIFICATIONS}
                    value={value}
                    onChange={setValue}
                />
                <Group position="left" mt="sm">
                    <Button onClick={save} loading={loading} disabled={!value}>حفظ</Button>
                    <Button variant="default" onClick={onClose}>إلغاء</Button>
                </Group>
            </Stack>
        </Modal>
    );
};
