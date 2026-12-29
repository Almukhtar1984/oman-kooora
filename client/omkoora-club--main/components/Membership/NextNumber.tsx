import { Button, Group, Modal, NumberInput, Stack, Text } from "@mantine/core";
import { ArrowUp } from "tabler-icons-react";
import { Notyf } from "notyf";
import React, { useState } from "react";
import { useMembershipCounter, useRaiseMembershipCounter } from "../../graphql";

// «الرقم التالي» في العضوية: ما يأخذه العضو التالي حين يُعتمد. النادي يرفعه ليتبع دفتره
// الورقي (رقمٌ أعطاه بيده)، ولا يُنزله: رقمٌ أُعطي لا يُعطى ثانيةً.

export const NextNumber = ({ canRaise }: { canRaise: boolean }) => {
    const { data } = useMembershipCounter();
    const [raise, { loading }] = useRaiseMembershipCounter();
    const [opened, setOpened] = useState(false);
    const [value, setValue] = useState<number | "">("");
    const counter = data?.membershipCounter;
    if (!counter) return null;

    const lowest = counter.next + 1;
    const valid = typeof value === "number" && Number.isInteger(value) && value >= lowest;

    const open = () => { setValue(lowest); setOpened(true); };
    const submit = async () => {
        if (!valid) return;
        const notyf = new Notyf({ position: { x: "right", y: "bottom" }, duration: 6000 });
        try {
            await raise({ variables: { next: value as number } });
            notyf.success(`الرقم التالي صار ${value}`);
            setOpened(false);
        } catch (error: any) {
            notyf.error(error?.graphQLErrors?.[0]?.message || "تعذّر رفع الرقم التالي");
        }
    };

    return (
        <>
            <Group spacing={6}>
                <Text size="sm" color="gray.7">
                    الرقم التالي: <Text span weight={700} color="gray.9" data-testid="next-number">{counter.next}</Text>
                </Text>
                {canRaise && (
                    <Button size="xs" variant="subtle" compact leftIcon={<ArrowUp size={14} />} onClick={open}>رفع</Button>
                )}
            </Group>

            <Modal opened={opened} onClose={() => setOpened(false)} title={<Text weight={700}>رفع الرقم التالي</Text>} size="sm" centered withinPortal>
                <Stack spacing="sm">
                    <Text size="sm">
                        العضو التالي يأخذ الرقم {counter.next}. ارفعه إن أعطى النادي أرقاماً بيده بعده، ليتبع الدفتر.
                        يُرفع ولا يُنزَل.
                    </Text>
                    <NumberInput
                        label="الرقم التالي"
                        value={value}
                        onChange={setValue}
                        // بلا min: Mantine يُبقي القيمة السابقة لرقمٍ أدنى ويعرض المكتوب، فيُرسل غير ما يراه
                        // صاحبه. التحقق هنا: رقمٌ أدنى خطأٌ ظاهر، وزرّ الرفع معطّل.
                        max={999999}
                        hideControls
                        error={value !== "" && !valid ? `أكبر من ${counter.next}` : undefined}
                    />
                    <Group position="right" spacing="xs">
                        <Button variant="default" onClick={() => setOpened(false)}>إلغاء</Button>
                        <Button onClick={submit} loading={loading} disabled={!valid}>رفع</Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
};

export default NextNumber;
