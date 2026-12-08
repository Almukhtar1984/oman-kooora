import {
    Box,
    Button,
    Col,
    FileInput,
    Grid,
    Group,
    Loader,
    Overlay,
    TextInput,
    Stack,
    Text,
    Select, Avatar,
} from "@mantine/core";
import {Calendar, Check, ChevronDown, Download, Printer, X} from "tabler-icons-react";
import React, {useEffect, useMemo, useRef, useState} from "react";
import { useForm } from "@mantine/form";
import Modal, { Props as ModalProps } from "./Modal";
import {AllMessagesSender, useAddMessage, useMessage} from "../../graphql";
import useStore from "../../store/useStore";
import {DateInput} from "@mantine/dates";
import {Dropzone, IMAGE_MIME_TYPE} from "@mantine/dropzone";
import {Notyf} from "notyf";

import {RichTextEditor, Link} from "@mantine/tiptap";

import { useEditor } from '@tiptap/react';
import Highlight from '@tiptap/extension-highlight';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Superscript from '@tiptap/extension-superscript';
import SubScript from '@tiptap/extension-subscript';
import {IconChevronDown} from "@tabler/icons-react";
import {RichTextBox} from "../RichTextEditor";
import { getImageUrl } from "../../lib/helpers/image";
import { printAttachment } from "../../lib/helpers/print";
import { MessageTransaction } from "../Messages/MessageTransaction";
import { useMessageTransaction } from "../Messages/useMessageTransaction";
import { OfficialLetterPanel } from "../Messages/OfficialLetterPanel";

type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
    // نظام المراسلات (العميل، 2026-12-08): من أي صندوق فُتحت — الفتح من الوارد
    // قراءة، والمستقبِل يغيّر الحالة ويردّ.
    box?: "inbox" | "outbox";
    canChangeStatus?: boolean;
    canReply?: boolean;
    onReply?: (message: any) => void;
} & ModalProps;

export const ShowMessage = ({ box = "outbox", canChangeStatus, canReply, onReply, ...props }: Props) => {
    const userData = useStore((state: any) => state.userData);
    const [content, setContent] = useState("");

    const [getMessage, {data: dataMessage}] = useMessage();
    const transaction = useMessageTransaction();

    useEffect(() => {
        if (props.data && props.data !== "" && props.opened) {
            getMessage({
                variables: {id: props.data },
                onCompleted: ({message}) => {
                    setContent(message?.content)
                }
            })
            if (box === "inbox") transaction.markRead(props.data)
        }
    }, [props.data, props.opened]);


    // Attachments are scans of the letter itself, so printing one straight from
    // the message saves downloading it first. Popups are the only way to hand a
    // cross-origin file to the print dialog, so say so when one is blocked.
    const popupBlocked = () =>
        new Notyf({position: {x: "right", y: "bottom"}}).error("المتصفح منع نافذة الطباعة، اسمح بالنوافذ المنبثقة لهذا الموقع");

    // طباعة الرسالة صارت الخطاب الرسمي (العميل، 2026-12-08: «زر طباعة بتنسيقٍ
    // رسمي يحفظ الشعارين والتوقيع والختم ورقم المعاملة وتاريخها») — في
    // OfficialLetterPanel، ومعه الصور الممسوحة صفحاتٍ بعده كما كانت.
    const letterAttachments = useMemo(
        () => (dataMessage?.message?.attachment || [])
            .map((item: any) => getImageUrl(item?.content))
            .filter((url: string) => /\.(jpe?g|png|gif|webp|bmp)(\?|#|$)/i.test(url)),
        [dataMessage?.message?.attachment],
    );

    const handlePrint = (fileName: string) => {
        const opened = printAttachment(getImageUrl(fileName), dataMessage?.message?.subject || "طباعة المرفق");
        if (!opened) popupBlocked();
    };

    const closeModal = () => {
        setContent("")
        props.onClose();
    };

    return (
        <Modal {...props} onClose={closeModal}>

            <Box sx={({ colors }) => ({padding: 20})}>
                <Grid gutter={20}>
                    <Col span={12}>
                        <MessageTransaction
                            message={dataMessage?.message}
                            box={box}
                            canChangeStatus={canChangeStatus}
                            statusSaving={transaction.saving}
                            onStatusChange={(status) => transaction.setStatus(props.data, status)}
                            canReply={canReply}
                            onReply={(message) => { closeModal(); onReply?.(message); }}
                        />
                    </Col>
                    <Col span={12} >
                        <Text size={"md"} fw={"bold"} mb={20}>
                            الموضوع :
                            <Text ml={5} span={true} size={"lg"} fw={400}>
                                {dataMessage?.message?.subject}
                            </Text>
                        </Text>
                    </Col>

                    {content && content !== "" ?
                        <Col span={12}>
                            <Text component={"label"} >المحتوى :</Text>
                            <RichTextBox content={content} />
                        </Col>
                        : null
                    }

                    <Col span={12}>
                        <OfficialLetterPanel idMessage={props.data || null} opened={props.opened} attachments={letterAttachments} />
                    </Col>

                    <Col span={12} >
                        {dataMessage?.message?.club
                            ? <Button component={"a"} target={"_blank"} href={getImageUrl(dataMessage?.message?.club_sender?.logo)} >
                                الشعار
                            </Button>
                            : dataMessage?.message?.team
                                ? <Button component={"a"} target={"_blank"} href={getImageUrl(dataMessage?.message?.team_sender?.logo)} >
                                    الشعار
                                </Button>
                                : null
                        }
                    </Col>

                    {dataMessage?.message?.attachment && dataMessage?.message?.attachment.length  > 0 ?
                        <Col span={12} >
                            <Group spacing={10}>
                                {dataMessage?.message?.attachment?.map((item: any) => (
                                    <Button.Group key={item?.id}>
                                        <Button component={"a"} target={"_blank"} href={getImageUrl(item.content)} leftIcon={<Download size={16} />} >
                                            تحميل
                                        </Button>
                                        <Button
                                            variant={"light"}
                                            leftIcon={<Printer size={16} />}
                                            onClick={() => handlePrint(item?.content)}
                                        >
                                            طباعة
                                        </Button>
                                    </Button.Group>
                                ))}
                            </Group>
                        </Col>
                        : null
                    }
                </Grid>
            </Box>
        </Modal>
    );
};