// «الصورة فيها الاسم والصفة، لا تكتبهما تحتها» (العميل، 2026-12-31).
//
// خيارٌ على صورة التوقيع نفسها (signature_assets.name_in_image). وكل مستندٍ موقّع يحمل
// id_signature_asset — الخطاب والشهادة والمحضر والاستمارة — فيُقرأ الخيار من الصورة التي
// وُقّع بها، لا من الصورة الحالية: تشغيله يصلح ما صدر قبله بالصورة نفسها، ولا يمسّ
// signer_name ولا content_hash ولا سجل التدقيق. وما وُقّع بصورةٍ استُبدلت يبقى بخيارها.
//
// والمستند يحمل signerInImage، والواجهة تقرّر: بلا صورة توقيعٍ ظاهرة يُكتب الاسم والصفة
// دائماً (namesUnderSignature).

import { SignatureAsset } from "../Models/index.mjs";

/** هل يُكتب الاسم والصفة تحت التوقيع؟ نعم، إلا صورةً ظاهرةً فيها الاسم والصفة. */
export const namesUnderSignature = ({ hasImage = false, nameInImage = false } = {}) => !(hasImage && nameInImage);

/** خيار صورة التوقيع التي وُقّع بها المستند — المحذوفة حذفاً ليّناً أيضاً. */
export const nameInImageOf = async (idAsset) => {
    if (!idAsset) return false;
    const asset = await SignatureAsset.findByPk(idAsset, { paranoid: false, attributes: ["id", "kind", "name_in_image"] });
    return Boolean(asset && asset.kind === "signature" && asset.name_in_image);
};
