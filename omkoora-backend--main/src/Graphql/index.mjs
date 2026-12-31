import { makeExecutableSchema } from '@graphql-tools/schema';
import {gql} from "apollo-server-express";
import { GraphQLScalarType, Kind } from 'graphql';
import {TimeResolver} from 'graphql-scalars';

import GraphQLUpload from "graphql-upload/GraphQLUpload.mjs"

import {
    resolversUser,
    resolversClub,
    resolversTeam,
    resolversMembers,
    resolversPlayers,
    resolversTechnicalApparatus,
    resolversClubManagement,
    resolversTransfer,
    resolversRequest,
    resolversAssembly,
    resolversMessage,
    resolversExpense,
    resolversMeeting, resolversMeetingMinutes, resolversMeetingDecision, resolversTeamMinutes,
    resolversBlog,
    resolversForm,
    resolversPermission,
    resolversStadium, 
    resolversLeague,
    resolversSanction,
    resolversActionLogs,
    resolversNotification,
    resolversExternal,
    resolversStat,
    resolversCommittee,
    resolversMemberPayment,
    resolversPortal,
    resolversMobileStats,
    resolversEvent,
    resolversAcademy,
    resolversStore,
    resolversAi,
    resolversPlayerRelease,
    resolversPendingRequests,
    resolversMembership,
    resolversClubFees,
    resolversRequestFlow,
    resolversSignature,
    resolversTeamCertificate,
    resolversOnlinePayment,
    resolversClubRegulation,
    resolversPaymentAccount,
    resolversTeamCollection,
    resolversEForm,
    resolversClubBalance,
    resolversTeamRenewal

} from "./Resolvers/index.mjs"

import {
    typeDefsUser,
    typeDefsClub,
    typeDefsTeam,
    typeDefsMembers,
    typeDefsPlayers,
    typeDefsTechnicalApparatus,
    typeDefsClubManagement,
    typeDefsTransfer,
    typeDefsRequest,
    typeDefsAssembly,
    typeDefsMessage,
    typeDefsExpense,
    typeDefsMeeting, typeDefsMeetingMinutes, typeDefsMeetingDecision, typeDefsTeamMinutes,
    typeDefsBlog,
    typeDefsForm,
    typeDefsPermission,
    typeDefsStadium, 
    typeDefsLeague,
    typeSanction,
    typeActionLogs,
    typeNotification,
    typeExternal ,
    typeStat,
    typeCommittee,
    typeMemberPayment,
    typePortal,
    typeMobileStats,
    typeDefsEvent,
    typeDefsAcademy,
    typeDefsStore,
    typeDefsAi,
    typeDefsPlayerRelease,
    typeDefsPendingRequests,
    typeDefsMembership,
    typeDefsClubFees,
    typeDefsRequestFlow,
    typeDefsSignature,
    typeDefsTeamCertificate,
    typeDefsOnlinePayment,
    typeDefsClubRegulation,
    typeDefsPaymentAccount,
    typeDefsTeamCollection,
    typeDefsEForm,
    typeDefsClubBalance,
    typeDefsTeamRenewal


} from "./Schemas/index.mjs"

import {dateDirectiveTransformer, authDirectiveTransformer, imgUrlDirectiveTransformer, piiDirectiveTransformer, privateFileDirectiveTransformer} from "./Directives/index.mjs"
import { clubModuleGuardTransformer } from "../Helpers/clubModuleGuard.mjs"
import { teamRenewalGuardTransformer } from "../Helpers/teamRenewalAccess.mjs"

const typeDefs = gql`
    directive @date(format: String = "dd/mm/yyyy HH:MM:ss") on FIELD_DEFINITION
    directive @auth( requires: Role = user ) on OBJECT | FIELD_DEFINITION
    directive @imgUrl on FIELD_DEFINITION
    # اسم مستندٍ مرفوع: يُرجَع مساره الموقّع تحت /images، وnull للمجهول (Directives/PrivateFile.mjs).
    directive @privateFile on FIELD_DEFINITION
    # حقلٌ شخصي: null للمتصفّح المجهول ولصاحب البوّابة في سجلّ غيره (Directives/Pii.mjs).
    directive @pii(never: Boolean = false) on FIELD_DEFINITION

    scalar Date
    scalar Upload
    scalar Time

    type File {
        filename:   String!
        url:        String!
    }

    type Files {
        filesname:   [String!]
        url:        String!
    }

    enum Role {
        admin
        employee
        supervisor
        customer
        user
    }

    enum Gander {
        male
        female
    }

    enum Activation {
        Active
        Desactive
    }


    type Query {
        _empty: String
    }

    type Mutation {
        _empty: String
        singleUpload(file: Upload): File @auth(requires: user)
    }

    type statusUpdate {
        status: Boolean
        # ما يُقال للمستخدم حين يكون للنتيجة معنى غير «تمّ» — قبولٌ صار
        # «مبدئياً» على مسار الطلب، أو سببُ تعذّره.
        message: String
    }

    type statusDelete {
        status: Boolean
    }

    type bulkStatusResult {
        success: Int
        total: Int
        message: String
    }
`;

const resolvers = {
    Date: new GraphQLScalarType({
        name: 'Date',
        description: 'Date custom scalar type',
        parseValue(value) { return new Date(value); },
        serialize(value) { return value; },
        parseLiteral(ast) {
            if (ast.kind === Kind.INT) { return parseInt(ast.value, 10); }
            return null;
        },
    }),

    Time: TimeResolver,

    Upload: GraphQLUpload
}

let schema = makeExecutableSchema({
    typeDefs: [
        typeDefs, typeDefsUser, typeDefsClub, typeDefsTeam, typeDefsMembers, typeDefsPlayers, typeDefsTechnicalApparatus, typeDefsBlog,
        typeDefsClubManagement, typeDefsTransfer, typeDefsRequest, typeDefsAssembly, typeDefsMessage, typeDefsExpense, typeDefsMeeting, typeDefsMeetingMinutes, typeDefsMeetingDecision, typeDefsTeamMinutes,
        typeDefsForm, typeDefsPermission, typeDefsStadium, typeDefsLeague,typeSanction,typeActionLogs,typeNotification,typeExternal,typeStat,
        typeDefsEvent, typeCommittee, typeMemberPayment, typePortal, typeMobileStats, typeDefsAcademy, typeDefsStore, typeDefsAi,
        typeDefsPlayerRelease, typeDefsPendingRequests, typeDefsMembership, typeDefsClubFees, typeDefsRequestFlow,
        typeDefsSignature, typeDefsTeamCertificate, typeDefsOnlinePayment, typeDefsClubRegulation, typeDefsPaymentAccount, typeDefsTeamCollection, typeDefsEForm, typeDefsClubBalance, typeDefsTeamRenewal
    ],
    resolvers: [
        resolvers, resolversUser, resolversClub, resolversTeam, resolversMembers, resolversPlayers, resolversTechnicalApparatus, resolversBlog,
        resolversClubManagement, resolversTransfer, resolversRequest, resolversAssembly, resolversMessage, resolversExpense, resolversMeeting, resolversMeetingMinutes, resolversMeetingDecision, resolversTeamMinutes,
        resolversForm, resolversPermission, resolversStadium, resolversLeague,resolversSanction,resolversActionLogs,resolversNotification,resolversExternal,resolversStat,
        resolversEvent, resolversCommittee, resolversMemberPayment, resolversPortal, resolversMobileStats, resolversAcademy, resolversStore, resolversAi,
        resolversPlayerRelease, resolversPendingRequests, resolversMembership, resolversClubFees, resolversRequestFlow,
        resolversSignature, resolversTeamCertificate, resolversOnlinePayment, resolversClubRegulation, resolversPaymentAccount, resolversTeamCollection, resolversEForm, resolversClubBalance, resolversTeamRenewal
    ],
});
 
schema = dateDirectiveTransformer(schema)
schema = authDirectiveTransformer(schema)
schema = imgUrlDirectiveTransformer(schema)
// رابط المستند يُوقَّع داخل @pii: ما حُجب لا يُوقَّع له رابط.
schema = privateFileDirectiveTransformer(schema)
// البيانات الشخصية بعد التنسيق: الحقل المحجوب يُرجَع null قبل أن يُنسَّق.
schema = piiDirectiveTransformer(schema)
// أقسام النادي: عمليات القسم المُطفأ تُرفض لحسابات النادي وفرقه.
schema = clubModuleGuardTransformer(schema)
// تجديد الانتساب (2026-12-31): حساب فريقٍ مضت مهلة تجديده لا يطلب إلا صفحة التجديد (Helpers/teamRenewalAccess.mjs).
schema = teamRenewalGuardTransformer(schema)

export default schema



