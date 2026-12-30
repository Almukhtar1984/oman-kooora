import { Alert, Button, Group, Paper, Text } from "@mantine/core";
import { AlertCircle, Edit, Paperclip, Photo } from "tabler-icons-react";
import React, { useEffect, useState } from "react";

import { useAssembly, usePlayer } from "../../graphql";
import { canEditRequest, REJECTED_INITIAL } from "../../lib/helpers/requestFlow";
import { UpdateAssemblyModal } from "../Modal/UpdateAssemblyModal";
import { UpdatePlayersModal } from "../Modal/UpdatePlayersModal";
import { AddImagePlayersModal } from "../Modal/AddImagePlayersModal";
import { AddAttachmentPlayerModal } from "../Modal/AddAttachmentPlayerModal";

// «تعديل» في درج الطلب نفسه، لمقدّم الطلب.
//
// النادي يردّ الطلب «مرفوض مبدئياً — الرجاء إرفاق المستندات»، والفريق يقرأ
// السبب ولا يعرف أين يذهب ليُرفقها: «لا يعرفون يروحون وين مرة ثانية العضو»
// (العميل، 2026-12-01). فالتعديل هنا، بجانب السبب وملف الطلب: البيانات والصورة
// والبطاقة والمرفقات، ثم «إعادة إرسال الطلب». ويختفي حين يُعتمد الطلب نهائياً
// أو يُغلق — القاعدة في canEditRequest.
//
// النوافذ تُركَّب حين تُفتح فقط: هي نفسها نوافذ صفحتي الأعضاء واللاعبين.

type Editor = "assembly" | "player" | "photo" | "attachments" | null;

interface Props {
    flow: any;
    onSaved: () => void;
}

/** نافذة العضو تحتاج سجلّه كاملاً، فيُجلب حين تُفتح. */
function AssemblyEditor({ id, onClose }: { id: string; onClose: () => void }) {
    const [getAssembly, { data }] = useAssembly();
    useEffect(() => {
        getAssembly({ variables: { id }, fetchPolicy: "network-only" });
    }, [id]);
    const row = data?.assembly;
    return (
        <UpdateAssemblyModal
            title="تعديل بيانات العضو ومرفقاته"
            data={row}
            opened={Boolean(row)}
            onClose={onClose}
        />
    );
}

/**
 * الصورة الشخصية صورة الشخص لا اللاعب: الطلب يعرف رقم اللاعب (entity_id)، وaddPersonImage يريد رقم
 * الشخص — كان يُرسل رقم اللاعب فيرفضه الخادم، والنافذة لا تقول شيئاً (2026-12-30).
 */
function PlayerPhotoEditor({ id, onClose }: { id: string; onClose: () => void }) {
    const [getPlayer, { data }] = usePlayer();
    useEffect(() => {
        getPlayer({ variables: { id }, fetchPolicy: "network-only" });
    }, [id]);
    return <AddImagePlayersModal title="الصورة الشخصية للاعب" id={data?.player?.person?.id || ""} opened onClose={onClose} />;
}

export function RequestEdit({ flow, onSaved }: Props) {
    const [editor, setEditor] = useState<Editor>(null);
    const [saved, setSaved] = useState(false);

    useEffect(() => { setEditor(null); setSaved(false); }, [flow?.id]);

    if (!canEditRequest(flow)) return null;

    const returned = flow.stage === REJECTED_INITIAL;
    const isPlayer = flow.entity_type === "player";
    const id = flow.entity_id;

    const close = () => {
        setEditor(null);
        // النافذة تُغلق بالحفظ أو بالإلغاء ولا تقول أيّهما — فيُعاد جلب الملف في
        // الحالتين، ويرى الفريق ما صار فيه.
        setSaved(true);
        onSaved();
    };

    return (
        <Paper withBorder radius="md" p="sm" bg={returned ? "orange.0" : undefined}>
            {returned && (
                <Alert icon={<AlertCircle size={16} />} color="orange" variant="light" mb="sm" p="xs">
                    أعاد النادي الطلب لاستكماله. عدّل البيانات أو أرفق الناقص، ثم اضغط «إعادة إرسال الطلب» أسفل الدرج.
                </Alert>
            )}
            <Group spacing="xs">
                {isPlayer ? (
                    <>
                        <Button size="sm" leftIcon={<Edit size={16} />} onClick={() => setEditor("player")}>
                            تعديل البيانات والبطاقة
                        </Button>
                        <Button size="sm" variant="light" leftIcon={<Photo size={16} />} onClick={() => setEditor("photo")}>
                            الصورة الشخصية
                        </Button>
                        <Button size="sm" variant="light" leftIcon={<Paperclip size={16} />} onClick={() => setEditor("attachments")}>
                            إضافة مرفقات
                        </Button>
                    </>
                ) : (
                    <Button size="sm" leftIcon={<Edit size={16} />} onClick={() => setEditor("assembly")}>
                        تعديل البيانات والمرفقات
                    </Button>
                )}
            </Group>
            {saved && returned && (
                <Text size="xs" color="orange.9" mt="xs">
                    بعد استكمال التعديل اضغط «إعادة إرسال الطلب» ليعود الطلب إلى النادي.
                </Text>
            )}

            {editor === "assembly" && <AssemblyEditor id={id} onClose={close} />}
            {editor === "player" && <UpdatePlayersModal title="تعديل بيانات اللاعب" id={id} opened onClose={close} />}
            {editor === "photo" && <PlayerPhotoEditor id={id} onClose={close} />}
            {editor === "attachments" && <AddAttachmentPlayerModal title="إضافة مرفقات" id={id} opened onClose={close} />}
        </Paper>
    );
}
