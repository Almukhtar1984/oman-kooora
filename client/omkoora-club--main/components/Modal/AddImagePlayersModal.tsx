import {Alert, Box, Button, Col, Grid, Group, Image, Loader, Overlay, Stack, Text,} from "@mantine/core";
import {AlertCircle, Check, X} from "tabler-icons-react";
import React, {useRef, useState} from "react";
import Modal, { Props as ModalProps } from "./Modal";
import {AllMembers, AllPlayers, AllTechnicals, useAddUserImage} from "../../graphql";
import {Dropzone} from "@mantine/dropzone";
import {Notyf} from "notyf";

type Props = {
    /** رقم الشخص (person.id) لا رقم اللاعب: addPersonImage يحفظ صورة الشخص. */
    id: string;
} & ModalProps;

const notify = () => new Notyf({ position: { x: "right", y: "bottom" } });

export const AddImagePlayersModal = ({id, opened, ...props}: Props) => {
    const openRef = useRef<() => void>(null);
    const [file, setFile] = useState<File[] | null>(null);
    const [load, setLoade] = useState(false);
    const [addUserImag] = useAddUserImage();

    const onUploadImage = (payload: File[]) => {
        setFile([...payload])
    }

    // كانت النافذة تكتب الخطأ في console وحده، فيضغط المستخدم «تأكيد» ولا يحدث شيء — ومن بطاقة
    // اللاعب في «اللاعبين» (النادي) ومن درج الطلب (الفريق) كان يُرسل رقم اللاعب فيرفضه الخادم (2026-12-30).
    const onSubmit = () => {
        if (!id) {
            notify().error("تعذّر تحديد صاحب الصورة — أغلق النافذة وافتحها من بطاقته مرة أخرى");
            return;
        }
        setLoade(true)
        addUserImag({
            variables: {
                id,
                image: file?.[0],
            },
            // الصورة لاعبٍ أو عضو جهازٍ فني أو عضو مجلس: تُحدَّث القائمة التي هو فيها.
            refetchQueries: [AllPlayers, AllTechnicals, AllMembers]
        })
        .then(() => {
            setLoade(false)
            notify().success("تم حفظ الصورة")
            closeModal();
        })
        .catch((reason) => {
            setLoade(false)
            notify().error(reason?.graphQLErrors?.[0]?.message || "تعذّر حفظ الصورة — حاول مرة أخرى")
        })
    };

    const closeModal = () => {
        props.onClose();
        setFile(null);
    };

    return (
        <Modal
            {...props}
            opened={opened}
            onClose={closeModal}
            size={"lg"}
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group position={"right"} spacing={"xs"}>
                        <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>
                        <Button disabled={!id || !(file && file?.length > 0)} rightIcon={<Check size={15} />} onClick={onSubmit}>تأكيد</Button>
                    </Group>
                </Box>
            }
        >
            {load ?
                <Overlay opacity={0.9} color="#fff" zIndex={5} >
                    <Stack align={"center"} justify={"center"} h={"100%"} w={"100%"}>
                        <Loader size="xl" variant="dots" />
                        <Text size={"lg"} fw={500}>يتم تحميل الصورة يرجى الانتظار</Text>
                    </Stack>
                </Overlay>
                : null
            }
            <Box sx={({ colors }) => ({padding: 20})}>

                <Grid gutter={20}>

                    <Col span={12} mb={20}>
                        <Alert icon={<AlertCircle size={16} />} color="yellow">
                            <Text>اذا كان اللاعب ليده صورة بالفعل سيتم استبدال الصورة الجديدة بالقديمة</Text>
                        </Alert>
                    </Col>
                    <Col span={12} >
                        <Dropzone
                            //placeholder={"صورة اللاعب"}
                            openRef={openRef}
                            activateOnClick={false}
                            multiple={false}
                            onDrop={(file) => onUploadImage(file)}
                            styles={{ inner: { pointerEvents: 'all' } }}
                            accept={["image/jpg", "image/png", "image/jpeg"]}
                        >
                            <Group position="center">
                                <Button onClick={() => {
                                    // @ts-ignore
                                    return openRef ? openRef?.current() : undefined
                                }}>اختار ملف / اسحب ملف الى هنا</Button>
                            </Group>
                        </Dropzone>
                    </Col>

                    <Col span={12}>
                        {file?.map((item, index) => {
                            const type = item.type.split("/")[0]
                            const imageUrl = URL.createObjectURL(item);

                            return (
                                <Image key={index} src={imageUrl} imageProps={{ onLoad: () => URL.revokeObjectURL(imageUrl) }}/>
                            );
                        })}
                    </Col>
                </Grid>
            </Box>
        </Modal>
    );
};
