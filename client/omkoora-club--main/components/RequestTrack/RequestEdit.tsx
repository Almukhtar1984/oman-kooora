// «تعديل» في درج الطلب لمقدّم الطلب — وهو الفريق (canEditRequest).
//
// الدرج ملفٌ واحد في اللوحتين، فيستورد RequestEdit في كلتيهما. والنادي ليس
// مقدّم الطلب هنا: يعدّل أعضاءه ولاعبيه من صفحاتهم، فلا زرّ في درجه.

interface Props {
    flow: any;
    onSaved: () => void;
}

export function RequestEdit(_props: Props) {
    return null;
}
