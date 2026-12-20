import FormatDate from "./FormatDate.mjs"
import authDirective from "./AuthRoles.mjs"
import imgUrlDirective from "./ImgUrl.mjs"
import piiDirective from "./Pii.mjs"
import privateFileDirective from "./PrivateFile.mjs"

const { dateDirectiveTypeDefs, dateDirectiveTransformer } = FormatDate("date")
const { authDirectiveTypeDefs, authDirectiveTransformer } = authDirective('auth')
const { imgUrlDirectiveTypeDefs, imgUrlDirectiveTransformer } = imgUrlDirective('imgUrl')
const { piiDirectiveTypeDefs, piiDirectiveTransformer } = piiDirective('pii')
const { privateFileDirectiveTypeDefs, privateFileDirectiveTransformer } = privateFileDirective('privateFile')

export {
    dateDirectiveTypeDefs,
    dateDirectiveTransformer,
    authDirectiveTypeDefs,
    authDirectiveTransformer,
    imgUrlDirectiveTypeDefs,
    imgUrlDirectiveTransformer,
    piiDirectiveTypeDefs,
    piiDirectiveTransformer,
    privateFileDirectiveTypeDefs,
    privateFileDirectiveTransformer
}