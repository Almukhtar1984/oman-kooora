import {Alert, Badge, Box, Button, Divider, Group, Stack, Switch, Text} from "@mantine/core";
import {IconAlertCircle, IconCheck, IconX} from "@tabler/icons";
import React, {useEffect, useState} from "react";
import Modal, {Props as ModalProps} from "./Modal";
import {AllClubs, useClubModulePresets, useSetClubModules} from "../../graphql";

// أقسام النادي — ما يظهر للنادي وفرقه وما لا يظهر.
//
// العميل أراد باقات: «أخبار فقط»، وأقسام مختارة، و«المنصة كاملة». والباقتان
// الطرفيتان زرّان هنا، والوسط مفاتيح القسم واحداً واحداً. الخادم يرفض عمليات
// القسم المُطفأ، والنادي لا يراه في شريطه — وبياناته تبقى، فإن أُعيد تشغيله رجع.

type Props = {
    data?: any;
} & ModalProps;

// الفرق تضيف لاعبيها من «تسجيل عضو جديد»: لا فرق بلا أعضاء (كما في الخادم).
const REQUIRES: Record<string, string[]> = {teams: ["members"]};

export const ClubModulesModal = ({data, ...props}: Props) => {
    const modules: any[] = data?.modules || [];
    const [disabled, setDisabled] = useState<string[]>([]);
    const [error, setError] = useState<string | null>(null);
    const {data: presetsData} = useClubModulePresets();
    const presets: any[] = presetsData?.clubModulePresets || [];
    const [save, {loading}] = useSetClubModules();

    useEffect(() => {
        if (props.opened) {
            setDisabled(data?.disabled_modules || []);
            setError(null);
        }
    }, [props.opened, data?.id]);

    const toggle = (key: string, on: boolean) => {
        setError(null);
        setDisabled((current) => {
            let next = on ? current.filter((k) => k !== key) : (current.includes(key) ? current : current.concat(key));
            // تشغيل قسمٍ يشغّل ما يحتاجه، وإطفاء المحتاج إليه يطفئ ما يحتاجه.
            if (on) (REQUIRES[key] || []).forEach((need) => { next = next.filter((k) => k !== need); });
            if (!on) Object.entries(REQUIRES).forEach(([k, needs]) => {
                if (needs.includes(key) && !next.includes(k)) next = next.concat(k);
            });
            return next;
        });
    };

    const applyPreset = (preset: any) => {
        setError(null);
        setDisabled(modules.map((m) => m.key).filter((key) => !preset.enabled.includes(key)));
    };

    const onSubmit = () => {
        save({
            variables: {idClub: data?.id, disabled},
            refetchQueries: [AllClubs],
        })
            .then(() => props.onClose())
            .catch((e: any) => setError(e?.graphQLErrors?.[0]?.message || "تعذّر حفظ أقسام النادي"));
    };

    const enabledCount = modules.length - disabled.length;

    return (
        <Modal
            {...props}
            onClose={props.onClose}
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group position={"right"} spacing={"xs"}>
                        <Button variant="outline" rightIcon={<IconX size={15}/>} bg="white" onClick={props.onClose}>إلغاء</Button>
                        <Button rightIcon={<IconCheck size={15}/>} loading={loading} onClick={onSubmit}>حفظ الأقسام</Button>
                    </Group>
                </Box>
            }
        >
            <Stack spacing="md" p={20} dir="rtl">
                <Text size="sm" color="gray.7">
                    ما يُطفأ هنا لا يظهر لـ«{data?.name}» ولا لفرقه، ولا يُنفَّذ فيه شيء. بياناته تبقى، وتعود كاملة حين يُشغَّل.
                </Text>

                <Group spacing="xs">
                    <Text size="sm" weight={600}>باقة جاهزة:</Text>
                    {presets.map((preset) => (
                        <Button key={preset.key} size="xs" variant="light" onClick={() => applyPreset(preset)}>
                            {preset.label}
                        </Button>
                    ))}
                    <Badge variant="outline" color="gray">{enabledCount} من {modules.length} أقسام</Badge>
                </Group>

                <Divider/>

                {modules.map((module) => (
                    <Switch
                        key={module.key}
                        size="md"
                        checked={!disabled.includes(module.key)}
                        onChange={(event) => toggle(module.key, event.currentTarget.checked)}
                        label={<Text weight={600}>{module.label}</Text>}
                        description={module.hint}
                    />
                ))}

                <Text size="xs" color="dimmed">
                    «الرئيسية» و«الصلاحيات» تظهر دائماً. و«الفرق» تحتاج «الأعضاء»: الفرق تضيف لاعبيها من «تسجيل عضو جديد».
                </Text>

                {error && (
                    <Alert icon={<IconAlertCircle size={16}/>} color="red" variant="light">{error}</Alert>
                )}
            </Stack>
        </Modal>
    );
};
