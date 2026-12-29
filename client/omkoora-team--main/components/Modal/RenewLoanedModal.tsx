import {Box, Button, Col, Grid, Group, Text} from "@mantine/core";
import { Check, X } from "tabler-icons-react";
import React from "react";
import Modal, { Props as ModalProps } from "./Modal";
import { AllTransferTeam, useUpdateLoan } from "../../graphql";
import {DatePicker} from "@mantine/dates";
import {useForm} from "@mantine/form";
import { showNotification } from "@mantine/notifications";
import { formatDay, loanRenewError } from "../../lib/helpers/date";

type Props = {
    data?: any;
} & ModalProps;

/**
 * «تجديد العقد» (2026-12-29): كان يرسل updateTransfer بلا قرار، والخادم لا يحفظ شيئاً فيه — فتُغلق
 * النافذة كأنها نجحت والنهاية كما هي، ويعود اللاعب في موعده القديم. الآن updateLoan بتاريخ البداية
 * المحفوظ والنهاية الجديدة (بعد الحالية)، ويُقال النجاح أو سبب الرفض.
 */
export const RenewLoanedModal = ({ data, ...props }: Props) => {
    const [updateLoan, { loading }] = useUpdateLoan();
    const form = useForm<{ date_end: Date | null }>({
        initialValues: { date_end: null }
    });

    const fail = (message: string) => showNotification({ title: "خطأ", message, color: "red" });

    const onSubmit = async ({ date_end }: { date_end: Date | null }) => {
        const problem = loanRenewError(data, date_end);
        if (problem) {
            fail(problem);
            return;
        }
        const end = formatDay(date_end, "");
        try {
            const result = await updateLoan({
                variables: { id: data?.id, date_start: formatDay(data?.date_start, ""), date_end: end },
                refetchQueries: [AllTransferTeam],
            });
            if (result?.data?.updateLoan?.status === false) {
                fail("تعذّر تجديد عقد الإعارة");
                return;
            }
            showNotification({ title: "تم", message: `مُدّدت الإعارة حتى ${end}`, color: "green" });
            closeModal();
        } catch (error: any) {
            fail(error?.graphQLErrors?.[0]?.message || error?.message || "تعذّر تجديد عقد الإعارة");
        }
    };

    const closeModal = () => {
        form.reset();
        props.onClose();
    };

    return (
        <Modal
            {...props}
            onClose={closeModal}
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group position={"right"} spacing={"xs"}>
                        <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>
                        <Button type="submit" form="submit_form" loading={loading} rightIcon={<Check size={15} />}>تجديد</Button>
                    </Group>
                </Box>
            }
            size={"sm"}
        >
            <Box sx={() => ({padding: 20, minHeight: 200})}>
                <form onSubmit={form.onSubmit(onSubmit)} id="submit_form">
                    <Grid gutter={20} justify={"center"}>
                        <Col span={12}>
                            <Text size={"sm"}>تاريخ نهاية الاعارة الجديد</Text>
                            {data?.date_end ? <Text size={"xs"} color="dimmed">النهاية الحالية: {formatDay(data.date_end)}</Text> : null}
                            <DatePicker
                                {...form.getInputProps("date_end")}

                                styles={{
                                    monthLevelGroup: {justifyContent: "center"}
                                }}
                            />
                        </Col>
                    </Grid>
                </form>
            </Box>
        </Modal>
    );
};
