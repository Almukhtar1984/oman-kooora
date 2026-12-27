import {Box, Button, Group, Text} from "@mantine/core";
import { Check, X } from "tabler-icons-react";
import React from "react";
import Modal, { Props as ModalProps } from "./Modal";
import {AllLeaguesTeam, useAccepteParticipatingTeams, useRejecteParticipatingTeams} from "../../graphql";
import {Notyf} from "notyf";
type Props = {
    id?: any;
    SelectedParticipationTeam: any
} & ModalProps;

// ما يقوله الخادم حين يرفض — وإلا النص العام.
const serverMessage = (error: any, fallback: string) =>
    error?.graphQLErrors?.[0]?.message || fallback;

export const TeamParticipationAccptedModal = ({ id,SelectedParticipationTeam, ...props }: Props) => {
    const notyf = typeof window !== 'undefined' ? new Notyf({ position: { x: "right", y: "bottom" } }) : null;

    const [RejecteParticipatingTeams, { loading: rejecting }] = useRejecteParticipatingTeams();
    const [AccepteParticipatingTeams, { loading: accepting }] = useAccepteParticipatingTeams();
    const busy = accepting || rejecting;

    // SelectedParticipationTeam سطر مشاركة الفريق في الدورة (participatingTeams[]).
    const answer = (send: any, field: string, done: string, failed: string) => {
        if (busy || !SelectedParticipationTeam?.id) return;
        send({
            variables: { id: SelectedParticipationTeam.id },
            refetchQueries: [AllLeaguesTeam],
            onCompleted: (result: any) => {
                // {status:false}: لم يتغيّر شيء، فلا يُقال «تم».
                if (!result?.[field]?.status) { notyf?.error(failed); return; }
                closeModal();
                notyf?.success(done);
            },
            onError: (error: any) => notyf?.error(serverMessage(error, failed)),
        });
    };
    const onRejecte = () => answer(RejecteParticipatingTeams, "rejecteParticipatingTeams", "تم رفض الانضمام", "فشل رفض الانضمام");
    const onSubmit = () => answer(AccepteParticipatingTeams, "accepteParticipatingTeams", "تم قبول الانضمام", "فشل قبول الانضمام");

    const closeModal = () => {
        props.onClose();
    };

    return (
        <Modal
            {...props}
            // styles={(theme) => ({
            //     modal: {
            //         [theme.fn.largerThan("md")]: {
            //             maxWidth: "40% !important",
            //         }
            //     }
            // })}
            onClose={closeModal}
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group position={"right"} spacing={"xs"}>
                        <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>
                        <Button rightIcon={<Check size={15} />} bg={"red"} onClick={onRejecte} loading={rejecting} disabled={busy}>الرفض</Button>
                        <Button rightIcon={<Check size={15} />}  onClick={onSubmit} loading={accepting} disabled={busy}>الانضمام</Button>
                    </Group>
                </Box>
            }
        >
            <Box sx={({ colors }) => ({padding: 20})}>
                <Text size={"lg"} ta={"center"} my={20} >هل تريد الانضمام الى البطولة ؟</Text>
            </Box>
        </Modal>
    );
};