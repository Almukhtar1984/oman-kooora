// المخطط الحقيقي — بحرّاسه وتوجيهاته — فوق قاعدةٍ في الذاكرة.
//
// الاختبار يسأل كما يسأل المتصفّح (نص GraphQL وسياقٌ بدورٍ ما)، فيمرّ بـ @auth و@pii
// وحارس الأقسام والـ resolver معاً، لا بالدالة وحدها. وبلا خادم ولا قاعدة بيانات:
// app.mjs يُستبدل ببديلٍ فارغ (استيراده يشغّل الخادم)، والنماذج بجداول من مصفوفات.
//
//   const server = await memoryServer();
//   server.load({ User: [...], Team: [...] });
//   const { data, errors, writes } = await server.ask(context, "mutation { … }", variables);

import { register, createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

export const memoryServer = async () => {
    // جذرٌ مؤقت للملفات المرفوعة: ما يُكتب أو يُحذف في الاختبار يقع فيه وحده.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "omk-test-"));
    fs.mkdirSync(path.join(root, "src"));
    fs.mkdirSync(path.join(root, "uploads", "events"), { recursive: true });
    process.on("exit", () => fs.rmSync(root, { recursive: true, force: true }));

    process.env.SECRET_JWT = process.env.SECRET_JWT || "test-only";
    process.env.PRIVATE_FILES_DIR = path.join(root, "private");
    const app = `data:text/javascript,${encodeURIComponent(
        `export const __dirname = ${JSON.stringify(path.join(root, "src"))}; export const socket = null;`)}`;
    register(`data:text/javascript,${encodeURIComponent(`
        export const resolve = (specifier, context, next) => (specifier.endsWith("/app.mjs")
            ? { url: ${JSON.stringify(app)}, format: "module", shortCircuit: true }
            : next(specifier, context));
    `)}`);

    const say = console.log;
    const quiet = () => {};
    console.log = quiet; console.error = quiet; console.warn = quiet; console.info = quiet;

    const { graphql } = createRequire(path.join(backend, "package.json"))("graphql");
    const { Op } = createRequire(path.join(backend, "package.json"))("sequelize");
    const models = await load("src/Models/index.mjs");
    const { default: DB } = await load("src/Config/DBContact.mjs");
    DB.connectionManager.getConnection = async () => { throw new Error("NO_DATABASE_IN_TESTS"); };
    // معاملة: بدالّةٍ تُنفَّذ فيها، أو تُعاد لتُغلق يدوياً (commit/rollback). والدالّة التي ترمي تُلغي
    // ما كتبته — كما تفعل القاعدة — فيُختبر «لا يُكتب شيء أو يُكتب كله» (2026-12-29).
    DB.transaction = async (a, b) => {
        const run = [a, b].find((one) => typeof one === "function");
        const transaction = { LOCK: { UPDATE: "UPDATE" }, finished: false, commit: async () => { transaction.finished = "commit"; }, rollback: async () => { transaction.finished = "rollback"; } };
        if (!run) return transaction;
        // سجلّ تراجعٍ لهذه المعاملة وحدها: ما كُتب بـ{ transaction } فيها — لا ما كتبه غيرها في أثنائها
        // (استمارةٌ أو إشعارٌ يجري في الخلفية بمعاملته)، كما تعزل القاعدة المعاملات.
        transaction.__undo = [];
        // أقفال الصفوف (findByPk/findOne بـ lock): تُفكّ حين تنتهي المعاملة، كما في القاعدة.
        transaction.__release = [];
        try {
            return await run(transaction);
        } catch (error) {
            for (const undo of transaction.__undo.reverse()) undo();
            throw error;
        } finally {
            for (const release of transaction.__release) release();
        }
    };
    const { default: schema } = await load("src/Graphql/index.mjs");

    // ── الجداول ──
    const tables = {};
    let writes = [], serial = 0;

    const like = (value, pattern) => new RegExp(`^${String(pattern).split("%")
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "i").test(String(value ?? ""));
    const equal = (value, wanted) => (wanted === null || wanted === undefined
        ? value === null || value === undefined
        : typeof value === "boolean" || typeof wanted === "boolean" ? Boolean(value) === Boolean(wanted) : String(value) === String(wanted));
    // الترتيب كما في القاعدة: عمود DATEONLY ('2027-01-22') يُقارن بلحظةٍ (new Date()) زمناً، لا نصّاً
    // (والنص أمام Date في JS لا يكون أصغر ولا أكبر أبداً). وما لا يُقرأ أو الغائب لا يطابق شيئاً.
    const order = (value, wanted) => {
        if (value === null || value === undefined || wanted === null || wanted === undefined) return NaN;
        if (value instanceof Date || wanted instanceof Date) return new Date(value).getTime() - new Date(wanted).getTime();
        return value > wanted ? 1 : value < wanted ? -1 : 0;
    };
    const holds = (value, wanted) => {
        if (Array.isArray(wanted)) return wanted.some((one) => equal(value, one));
        if (wanted && typeof wanted === "object" && !(wanted instanceof Date)) {
            return Reflect.ownKeys(wanted).every((op) => ({
                [Op.eq]: () => equal(value, wanted[op]), [Op.ne]: () => !equal(value, wanted[op]),
                [Op.in]: () => holds(value, wanted[op]), [Op.notIn]: () => !holds(value, wanted[op]),
                [Op.like]: () => like(value, wanted[op]), [Op.not]: () => !equal(value, wanted[op]),
                // كما في القاعدة: REGEXP على NULL لا يطابق.
                [Op.regexp]: () => value !== null && value !== undefined && new RegExp(wanted[op]).test(String(value)),
                [Op.gt]: () => order(value, wanted[op]) > 0, [Op.gte]: () => order(value, wanted[op]) >= 0,
                [Op.lt]: () => order(value, wanted[op]) < 0, [Op.lte]: () => order(value, wanted[op]) <= 0,
            }[op] || (() => { throw new Error(`شرطٌ لا تعرفه الذاكرة: ${String(op)}`); }))());
        }
        // كما في القاعدة: مقارنة البريد لا تفرّق بين الحروف الكبيرة والصغيرة.
        return equal(typeof value === "string" ? value.toLowerCase() : value,
            typeof wanted === "string" ? wanted.toLowerCase() : wanted);
    };
    const matches = (row, where = {}) => Reflect.ownKeys(where || {}).every((key) => {
        if (key === Op.or) return [where[key]].flat().some((part) => matches(row, part));
        if (key === Op.and) return [where[key]].flat().every((part) => matches(row, part));
        return holds(row[key], where[key]);
    });

    const plain = (row) => Object.fromEntries(Object.entries(row).filter(([, value]) => typeof value !== "function"));
    // كتابةٌ داخل معاملة: يُسجَّل كيف تُمحى إن أُلغيت المعاملة — الصف وأثره في سجلّ الكتابات.
    const undoable = (options, entry, undo) => {
        const log = options?.transaction?.__undo;
        if (!log) return;
        log.push(() => {
            undo();
            const at = writes.indexOf(entry);
            if (at >= 0) writes.splice(at, 1);
        });
    };
    const restore = (row, before) => { for (const key of Object.keys(row)) delete row[key]; Object.assign(row, before); };
    const instance = (name, row) => {
        const live = Object.create({
            get: (key) => (typeof key === "string" ? live[key] : plain(live)),
            toJSON: () => plain(live),
            update: async (patch, options) => {
                const entry = [`${name}.update`, { ...patch }, [row.id]];
                writes.push(entry);
                const before = { ...row };
                undoable(options, entry, () => restore(row, before));
                Object.assign(row, patch); Object.assign(live, patch);
                return live;
            },
            save: async (options) => live.update(plain(live), options),
            destroy: async (options) => {
                const entry = [`${name}.destroy`, null, [row.id]];
                writes.push(entry);
                const before = row.deletedAt;
                undoable(options, entry, () => { row.deletedAt = before; });
                row.deletedAt = new Date();
            },
        });
        Object.assign(live, row);
        Object.defineProperty(live, "dataValues", { get: () => plain(live) });
        return live;
    };

    // SELECT … FOR UPDATE: معاملةٌ ثانية تطلب الصف نفسه تنتظر حتى تنتهي الأولى (2026-12-30).
    const locks = new Map();
    const lockRows = async (name, found, options = {}) => {
        const transaction = options.transaction;
        if (!options.lock || !transaction?.__release) return;
        for (const row of found) {
            const key = `${name}:${row.id}`;
            while (locks.has(key) && locks.get(key).owner !== transaction) await locks.get(key).done;
            if (locks.has(key)) continue;
            let release;
            const done = new Promise((resolve) => { release = resolve; });
            locks.set(key, { owner: transaction, done });
            transaction.__release.push(() => { locks.delete(key); release(); });
        }
    };

    const known = Object.entries(models).filter(([, Model]) => Model?.rawAttributes);
    for (const [name, Model] of known) {
        const rows = (options = {}) => (tables[name] || [])
            .filter((row) => (options.paranoid === false || !row.deletedAt) && matches(row, options.where));
        const add = (data) => {
            const row = { id: `new-${name}-${++serial}`, ...data };
            (tables[name] ||= []).push(row);
            return row;
        };
        Object.assign(Model, {
            findByPk: async (id, options = {}) => {
                const found = rows({ ...options, where: { id: id ?? "∅" } });
                await lockRows(name, found, options);
                return found.map((row) => instance(name, row))[0] || null;
            },
            findOne: async (options) => {
                const found = rows(options).slice(0, 1);
                await lockRows(name, found, options);
                return found.map((row) => instance(name, row))[0] || null;
            },
            findAll: async (options) => rows(options).map((row) => instance(name, row)),
            count: async (options) => rows(options).length,
            create: async (data, options) => {
                const entry = [`${name}.create`, { ...data }];
                writes.push(entry);
                const row = add(data);
                undoable(options, entry, () => { tables[name] = (tables[name] || []).filter((one) => one !== row); });
                return instance(name, row);
            },
            bulkCreate: async (list, options) => list.map((data) => {
                const entry = [`${name}.create`, { ...data }];
                writes.push(entry);
                const row = add(data);
                undoable(options, entry, () => { tables[name] = (tables[name] || []).filter((one) => one !== row); });
                return instance(name, row);
            }),
            update: async (patch, options) => {
                const hit = rows(options);
                const entry = [`${name}.update`, { ...patch }, hit.map((row) => row.id)];
                writes.push(entry);
                const before = hit.map((row) => ({ ...row }));
                undoable(options, entry, () => hit.forEach((row, index) => restore(row, before[index])));
                hit.forEach((row) => Object.assign(row, patch));
                return [hit.length];
            },
            destroy: async (options) => {
                const hit = rows(options);
                const entry = [`${name}.destroy`, null, hit.map((row) => row.id)];
                writes.push(entry);
                const before = hit.map((row) => row.deletedAt);
                undoable(options, entry, () => hit.forEach((row, index) => { row.deletedAt = before[index]; }));
                hit.forEach((row) => { row.deletedAt = new Date(); });
                return hit.length;
            },
        });
    }

    // الإشعارات والسجلّ أثرٌ جانبي لا يُحتسب كتابة.
    const SIDE = /^(ActionLog|Notification|DeviceToken|AuthTrace)\./;

    return {
        root, models, schema, say,
        /** صفوفٌ جديدة في كل مرة: ما يكتبه طلبٌ لا يراه الذي بعده. */
        load: (seed) => {
            for (const key of Object.keys(tables)) delete tables[key];
            for (const [name, rows] of Object.entries(seed)) tables[name] = rows.map((row) => ({ ...row }));
            writes = [];
        },
        rows: (name) => tables[name] || [],
        row: (name, id) => (tables[name] || []).find((item) => item.id === id) || null,
        ask: async (context, source, variableValues) => {
            writes = [];
            const result = await graphql({ schema, source, variableValues, contextValue: { ...context } });
            return {
                data: result.data,
                error: result.errors?.[0] ? { code: result.errors[0].extensions?.code, message: result.errors[0].message } : null,
                writes: writes.filter(([name]) => !SIDE.test(name)),
            };
        },
        /** ملفٌ مرفوع كما يصل من graphql-upload. */
        upload: async (filename, content = "x") => {
            const { Readable } = await import("node:stream");
            const { default: Upload } = await import(pathToFileURL(createRequire(path.join(backend, "package.json")).resolve("graphql-upload/Upload.mjs")).href);
            const upload = new Upload();
            upload.resolve({ filename, mimetype: "application/octet-stream", encoding: "7bit", createReadStream: () => Readable.from([Buffer.from(content)]) });
            return upload;
        },
    };
};

/** عدّادٌ وصيغةٌ واحدة لما يُطبع. */
export const reporter = (say) => {
    let pass = 0, fail = 0;
    const check = (label, got, want) => {
        if (JSON.stringify(got) === JSON.stringify(want)) { pass++; return true; }
        fail++;
        say(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`);
        return false;
    };
    return {
        check,
        title: (text) => say(`\n\x1b[36m${text}\x1b[0m`),
        done: () => {
            say(fail ? `\n\x1b[31m${fail} فشل\x1b[0m من ${pass + fail}` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
            process.exit(fail ? 1 : 0);
        },
    };
};
