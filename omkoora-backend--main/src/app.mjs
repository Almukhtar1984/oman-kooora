// Import all dependencies
import express from 'express';
import cors from "cors";
import {createServer} from "http";
import path from "path";
import {fileURLToPath} from 'url';
import cookieParser from "cookie-parser";
import { express as expressUserAgent } from 'express-useragent';
import helmet from "helmet";
import dotenv from 'dotenv'
import { ApolloServer } from 'apollo-server-express';
import {
    ApolloServerPluginLandingPageDisabled,
    ApolloServerPluginLandingPageGraphQLPlayground
} from 'apollo-server-core';

import graphqlUploadExpress from "graphql-upload/graphqlUploadExpress.mjs"

import DB from './Config/DBContact.mjs';
import Schema from "./Graphql/index.mjs"
import {AuthMiddleware } from "./Middlewares/index.mjs"
import logger from "./Config/logger.mjs"
import {initializeSocketServer} from "./Socket/index.mjs"
import './Schedule/index.mjs'; // Add this line to include the cron job
import LoggingPlugin from './ApolloPlugin/LoggingPlugin.mjs'
import { buildLoaders } from './Helpers/loaders.mjs'
import { FILE_ROUTE as MEETING_FILE_ROUTE, meetingFileHandler } from './Helpers/meetingFiles.mjs'
import { signedFileHandler } from './Helpers/privateFiles.mjs'
import { resizedImage } from './Helpers/resizedImage.mjs'
import { mountPaymobWebhook } from './Helpers/paymobWebhook.mjs'
import * as Models from './Models/index.mjs'
import { MeetingFile } from './Models/index.mjs'
import { tooLongFromDatabase } from './Helpers/fieldLimits.mjs'
import { numberUnnumberedMembers } from './Helpers/membershipNumber.mjs'
import {
    corsOptionsDelegate,
    isAllowedOrigin,
    isProduction,
    shouldEnableGraphqlTools,
    shouldLogRequestContext,
    getAppKeyFromOrigin,
    refreshCookieName,
    LEGACY_REFRESH_COOKIE,
} from './Config/runtime.mjs';

const __filename = fileURLToPath(import.meta.url);
export const __dirname = path.dirname(__filename);

dotenv.config();
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
const httpServer = createServer(app);

let socket = null;

(async function () {
    try {
        const PORT = process.env.PORT || 8000;

        // Start Server here immediately to avoid 502 errors during long startup tasks
        httpServer.listen(PORT, "0.0.0.0", () => {
            console.info(`Server is starting and listening on port ${PORT}`);
        });

        // Middlewares
        app.use( cors(corsOptionsDelegate) );
        
        app.use(cookieParser())
        app.use(expressUserAgent());

        // رؤوس الأمان قبل الملفات المرفوعة. كانت helmet تأتي بعد /images، فتخرج صور
        // البطاقات والاستمارات بلا nosniff ولا CSP (2026-12-08): ملفٌّ مرفوع بامتداد
        // يقرؤه المتصفح صفحةً كان ينفّذ ما فيه على نطاق الـAPI.
        //
        // الصور تُعرض في لوحات النطاقات الأخرى (club. وteam. وprint. والموقع)، فسياسة
        // المورد لها cross-origin — وهو ما كانت عليه فعلاً بلا رأس. وسياسة المحتوى لها
        // ضيّقة: صورة أو فيديو أو PDF من الخادم نفسه، ولا سكربت أبداً.
        const helmetOptions = { contentSecurityPolicy: isProduction ? undefined : false };
        const apiHeaders = helmet(helmetOptions);
        const uploadHeaders = helmet({
            ...helmetOptions,
            contentSecurityPolicy: isProduction ? {
                useDefaults: false,
                directives: {
                    defaultSrc: ["'none'"],
                    imgSrc: ["'self'", "data:"],
                    mediaSrc: ["'self'"],
                    objectSrc: ["'self'"],
                    styleSrc: ["'unsafe-inline'"],
                    frameAncestors: ["'self'"],
                },
            } : false,
            crossOriginResourcePolicy: { policy: "cross-origin" },
        });
        app.use((req, res, next) => (req.path.startsWith("/images") ? uploadHeaders : apiHeaders)(req, res, next));

        const IMAGES_DIR = path.join(__dirname, '../uploads');
        // ‎?w=&h=‎ نسخةٌ مصغّرة (Helpers/resizedImage.mjs)؛ وبلا ‎?w‎ يمضي الطلب إلى الملف نفسه.
        const printResize = async (req, res, next) => {
            let rel;
            try { rel = decodeURIComponent(req.path.replace(/^\/+/, '')); }
            catch { return next(); }
            if (!rel || rel.includes('/') || rel.includes('..')) return next();
            const cachePath = await resizedImage(IMAGES_DIR, rel, req.query);
            if (!cachePath) return next();
            res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
            res.type('jpeg');
            return res.sendFile(cachePath);
        };

        // uploads للصور التي يراها الزائر وحدها. والمستندات (بطاقات، استمارات، مرفقات،
        // إيصالات) في المجلد الخاص، لا تُفتح إلا برابطٍ موقّع: /images/s/<الأجل>/<التوقيع>/<الاسم>.
        app.use(
            '/images',
            signedFileHandler(),
            printResize,
            express.static(IMAGES_DIR, {
                maxAge: '30d',
                immutable: true,
                etag: true,
                lastModified: true,
                setHeaders: (res) => {
                    res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
                },
            }),
            // Static miss (renamed / missing / case-mismatch): return 404. The old
            // handler redirected to the same absolute URL, causing an infinite
            // redirect loop that also blanked the card and hung the fetch.
            (req, res) => {
                res.status(404).end();
            },
        );
        // مرفقات الاجتماعات المحمية: الرابط الموقّع قصير العمر هو الإذن (meetingFileLink يصدره
        // لمن يملك الاطلاع على الاجتماع). الملفات في المجلد الخاص (Helpers/meetingFiles.mjs)، لا في /images.
        app.get(`${MEETING_FILE_ROUTE}/:id/:expires/:sig`, meetingFileHandler({
            // الرابط لا يصدر لملفٍ محذوف إلا من نسخةٍ معتمدة حملته (meetingFileLink).
            findFile: (id) => MeetingFile.findByPk(id, { attributes: ["id", "file_name", "label"], raw: true, paranoid: false }),
        }));
        app.get('/health', (req, res) => {
            res.status(200).json({ status: 'ok' });
        });
        // إشعار بوابة الدفع: قبل وسيط الدخول، فتوقيعه هو الإذن لا رمز الدخول.
        mountPaymobWebhook(app);

        app.use(express.urlencoded({
            extended: true,
            limit: process.env.URLENCODED_BODY_LIMIT || '2mb',
        }));
        app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || '2mb' }));

        app.use(AuthMiddleware)

        
        const apolloServer = new ApolloServer({
            schema: Schema,
            tracing: false,
            playground: shouldEnableGraphqlTools,
            introspection: shouldEnableGraphqlTools,
            debug: !isProduction,
            formatError: (formattedError) => {
                // Log the full error server-side for diagnostics regardless of env.
                logger.error(`GraphQL error: ${formattedError.message}`);

                // ما فات فحص الخانات فرفضته القاعدة («Data too long for column…»): يُقال بالعربية،
                // باسم الخانة وحدّها، لا «Internal server error» ولا نصّ القاعدة.
                const code0 = formattedError.extensions?.code;
                const tooLong = !code0 || code0 === 'INTERNAL_SERVER_ERROR'
                    ? tooLongFromDatabase(formattedError.message, Models) : null;
                if (tooLong) {
                    return {
                        message: tooLong.message,
                        path: formattedError.path,
                        extensions: { code: 'FIELD_TOO_LONG', field: tooLong.field },
                    };
                }

                if (!isProduction) {
                    return formattedError;
                }

                // Client-safe errors carry an explicit, non-internal code:
                // auth failures (UNAUTHENTICATED), validation, and the app's own
                // coded ApolloErrors (e.g. LEAGUE_ENDED, EMAIL_REQUIRED).
                const code = formattedError.extensions?.code;
                if (code && code !== 'INTERNAL_SERVER_ERROR') {
                    return formattedError;
                }

                // Mask everything else. Most resolvers do `throw new ApolloError(error)`,
                // which would otherwise leak raw error messages / internals to clients.
                return {
                    message: 'Internal server error',
                    extensions: { code: 'INTERNAL_SERVER_ERROR' },
                };
            },
            csrfPrevention: true,
            allowBatchedHttpRequests: false,
            // validationRules: [
            //     depthLimit(5)
            // ],
            plugins: [
                shouldEnableGraphqlTools
                    ? ApolloServerPluginLandingPageGraphQLPlayground({ settings: { 'request.credentials': 'include' } })
                    : ApolloServerPluginLandingPageDisabled(),
                LoggingPlugin
            ],
            persistedQueries: false,
            context: ({ req, res }) => {
                let {user, isAuth, portalPerson } = req;
                const origin = req.header('Origin');
                const appKey = getAppKeyFromOrigin(origin);
                const cookieName = refreshCookieName(appKey);

                if (shouldLogRequestContext) {
                    logger.info(`Request origin: ${origin || 'none'}, app: ${appKey}, hasRefreshCookie: ${Boolean(req.cookies?.[cookieName])}`);
                }

                if (origin && isAllowedOrigin(origin)) {
                    res.setHeader('Access-Control-Allow-Credentials', 'true');
                    if (res.getHeader('access-control-allow-origin') === '*') {
                        res.setHeader('access-control-allow-origin', origin);
                    }
                }
                // Each app reads ONLY its own per-origin cookie. The legacy
                // shared cookie is intentionally ignored — honoring it would
                // recreate the cross-app SSO bug we just fixed for any
                // browser that still carries a pre-split __tomoh.
                let refreshToken = req.cookies[cookieName];

                // Per-request DataLoaders. Field resolvers should call
                // context.loaders.<name>.load(id) instead of Model.findByPk
                // to batch lookups across all rows in the same response.
                const loaders = buildLoaders();

                return { res, req, user, isAuth, portalPerson, refreshToken, loaders, appKey, origin };
            }
        });

        await apolloServer.start();

        app.use(graphqlUploadExpress({
            maxFileSize: 10000000, // 10 MB
            maxFiles: 10,
            maxFieldSize: 10000000 // 10 MB
        }));

        apolloServer.applyMiddleware({ app, path: apolloServer.graphqlPath });

        try {
            await DB.authenticate();
            console.log('Connection has been established successfully.');
            // من سُجّل بين ترحيل أرقام العضوية وتشغيل هذه النسخة يأخذ رقمه الآن.
            numberUnnumberedMembers(DB)
                .then((count) => { if (count) logger.info(`membership numbers: ${count} members numbered at start-up`); })
                .catch((error) => logger.error(`membership numbers at start-up: ${error?.message || error}`));
        } catch (error) {
            console.error('Unable to connect to the database:', error);
            logger.error(`Database connection failed: ${error.message}`);
        }

        try {
            socket = initializeSocketServer(httpServer);
            await socket.connection();
        } catch (error) {
            console.error('socket server error:', error);
            logger.error(`Socket server error: ${error.message}`);
        }
        console.info(`Server initialization sequence completed.`);
    } catch (err) {
        console.error("FATAL ERROR DURING STARTUP:", err);
        if (logger) logger.error(`FATAL STARTUP ERROR: ${err.stack}`);
        process.exit(1);
    }
})();

export {socket}
