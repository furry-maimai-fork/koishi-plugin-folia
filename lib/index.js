"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildSelectionPlain = exports.buildSelectionMarkdown = exports.titleOf = exports.cmdInput = exports.supportsMarkdown = exports.detailUrl = exports.searchUrl = exports.normalizeBaseUrl = exports.MD5_KEY = exports.usage = exports.Config = exports.inject = exports.name = void 0;
exports.queryEntries = queryEntries;
exports.apply = apply;
const koishi_1 = require("koishi");
exports.name = 'folia';
/**
 * 依赖声明：
 * - `http` 用来查 sync-server 的检索接口；`logger` 记查询失败。
 * - `puppeteer` 是**可选**的：截图这件事插件自己不做，是转发给 `screenshot` 插件的
 *   `shot` 指令（那个插件 `inject = ['puppeteer']`）。这里之所以还要声明成 optional，
 *   是为了拿它当「shot 到底在不在」的探测点 —— 声明了但不 required，
 *   没装截图插件时本插件照样能加载、照样能查，只是最后一步截不了图。
 */
exports.inject = {
    required: ['http', 'logger'],
    optional: ['puppeteer'],
};
exports.Config = koishi_1.Schema.object({
    /*
     * 这里**故意不用 `.required()`**：标了 required 又没填时 Koishi 在加载阶段就校验失败，
     * 插件根本起不来 —— 用户连设置页都摸不到，只能去改 yml。
     * 给个空串默认值，让插件先起来，等指令真正触发时再给一句人话提示（见 apply 里 `if (!base)`）。
     */
    baseUrl: koishi_1.Schema.string()
        .default('')
        .description('Folia sync-server 的地址（结尾不要带斜杠）。例如 https://folia-sync.xxx.workers.dev 或 http://127.0.0.1:3000。**必填**，不填指令用不了'),
    limit: koishi_1.Schema.number()
        .min(1)
        .max(50)
        .default(10)
        .description('一次最多列出多少条结果（实际向 sync-server 请求的条数）'),
    timeout: koishi_1.Schema.number()
        .default(15000)
        .description('查询 sync-server 的超时时间（毫秒）'),
    shotCommand: koishi_1.Schema.string()
        .default('shot')
        .description('截图用的指令名。screenshot 插件提供 `shot`（别名 `screenshot`），一般不用改'),
    fullPage: koishi_1.Schema.boolean()
        .default(true)
        .description('截图时截整页（相当于给 shot 加 -f 参数）。详情页可能比一屏长，默认开'),
    noticeBeforeShot: koishi_1.Schema.boolean()
        .default(true)
        .description('截图前先回一句「正在截图」。开图慢的时候不让用户以为卡住了'),
    shotMention: koishi_1.Schema.string()
        .default('')
        .description('截图提示语前额外 @ 的文字；留空会自动 @ 发起选择的人'),
    selectTTL: koishi_1.Schema.number()
        .default(600000)
        .description('「folia 序号」这种回选方式的有效期（毫秒）。按钮本身不依赖这个缓存'),
}).description('Folia 查询设置');
exports.usage = `
---

按歌名查 Folia 云缓存里的**歌词舞台**（就是“这段歌词配了什么动画、什么配色”那一份），
选中一条后调用 \`shot\` 把详情页截出来。

**指令**

- \`folia 歌名\` —— 按歌名搜。搜到一条直接截图；搜到多条先给一张带按钮的选择卡
- \`folia 序号\` —— 刚搜过之后，用序号回选（比如 \`folia 2\`）
- \`folia <32位md5>\` —— 直接打开某一条的详情页（选择卡上的按钮走的就是这条路）

**按钮**

多条结果时发的是 QQ 的 **markdown 消息**，每条结果下面挂一个 \`<qqbot-cmd-input>\`
点击填指令按钮：点一下把 \`folia <md5>\` 填进输入框，再按发送就出图。

- 这个标签是**腾讯官方 markdown 的私货**：只有 \`qq\` / \`qqguild\` 这类适配器认，
  OneBot 系（NapCat / Lagrange / go-cqhttp）收过去会是一串裸标签。
  所以非 QQ 平台插件自动改发**纯文本列表**，靠 \`folia 序号\` 回选。
- 群聊里只能用 \`cmd-input\`（填进输入框，要自己按发送）；
  \`cmd-enter\`（点了直接发）腾讯那边**群聊不支持**，所以这里没用它。

**前置条件**

1. 需要一个能访问的 **Folia sync-server**（\`sync-server/\` 目录那份，Cloudflare / Docker / Node 三选一）。
   检索接口 \`/api/stage-gallery/search\` 和详情页 \`/stage/entry/<md5>\` 都是**免鉴权**的，
   所以这里不用填 SYNC_TOKEN。
2. 截图要装并启用 **screenshot 插件**（提供 \`shot\` 指令）+ **puppeteer 插件**。
   没启用时插件照样能查、能列表，只是最后一步会提示你去开截图插件。
`;
/* ------------------------------------------------------------------ 小工具 */
/** 详情页的键是 32 位 MD5。用它把「按钮回传的 md5」和「用户真的在搜歌名」区分开。 */
exports.MD5_KEY = /^[a-f0-9]{32}$/i;
/** 结尾多余的斜杠会让拼出来的地址变成 `//api/...`，一律剥掉。 */
const normalizeBaseUrl = (raw) => String(raw ?? '').trim().replace(/\/+$/, '');
exports.normalizeBaseUrl = normalizeBaseUrl;
const searchUrl = (base, q, limit) => `${base}/api/stage-gallery/search?q=${encodeURIComponent(q)}&limit=${limit}`;
exports.searchUrl = searchUrl;
const detailUrl = (base, key) => `${base}/stage/entry/${key}`;
exports.detailUrl = detailUrl;
/**
 * 能不能发 markdown。
 *
 * 白名单而不是黑名单：markdown 是腾讯那两个 adapter 的私货，
 * 认不出来的平台（OneBot 系、telegram、discord…）发出去就是一串裸标签。
 * 这里按 `/^qq/i` 收口，和 kkk 那边 `supportsMarkdown` 的口径一致（含 qqguild）。
 */
const supportsMarkdown = (platform) => /^qq/i.test(String(platform ?? ''));
exports.supportsMarkdown = supportsMarkdown;
/** 歌名里可能有换行 / 反引号，会把 markdown 排版冲掉。只做最小必要的清理，不动画面文字。 */
const oneLine = (value, limit = 60) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, limit);
/**
 * 生成一个 `<qqbot-cmd-input>` —— QQ 官方 markdown 里的「点击填指令」按钮（蓝字那种）。
 *
 * `text` 是点下去**填进输入框**的指令，`show` 是用户看到的文字，两边都要 urlencode。
 * `reference="false"` 是不引用原消息（群聊里引用会让输入框多一串引用文本）。
 */
const cmdInput = (command, show) => {
    const text = encodeURIComponent(command).replace(/'/g, '%27');
    const label = encodeURIComponent(show ?? command).replace(/'/g, '%27');
    return `<qqbot-cmd-input text="${text}" show="${label}" reference="false" />`;
};
exports.cmdInput = cmdInput;
/** ISO 时间只要日期那一段；拿不到就给空串，调用方判空。 */
const dayOf = (iso) => {
    const text = String(iso ?? '');
    return text.length >= 10 ? text.slice(0, 10) : '';
};
/** 「渐变 · openai · 命中 12 次 · 2026-10-17」这种一行摘要，空字段自动跳过。 */
const metaLine = (entry) => {
    const parts = [];
    const mode = oneLine(entry.stage?.modeName || entry.stage?.mode, 24);
    if (mode)
        parts.push(mode);
    if (oneLine(entry.provider, 24))
        parts.push(oneLine(entry.provider, 24));
    const hits = Number(entry.hits ?? 0);
    if (hits > 0)
        parts.push(`命中 ${hits} 次`);
    const day = dayOf(entry.updatedAt);
    if (day)
        parts.push(day);
    return parts.join(' · ');
};
const titleOf = (entry) => oneLine(entry.songTitle, 60) || '(未记歌名)';
exports.titleOf = titleOf;
/* ------------------------------------------------------------ 查询 / 渲染 */
/**
 * 查 sync-server 的检索接口。
 *
 * 抽成独立函数是为了能脱离 Koishi 单独验（`scripts/probe-folia.cjs` 里塞一个假 http 就能跑），
 * 也顺手把「返回体长什么样」的判断收在一处：
 * - `entries` 不是数组（接口报错 / 返回了 HTML）→ 当成 0 条，不抛；
 * - 没有 `key` 的条目没法拼详情页地址 → 直接丢掉。
 *
 * 网络异常一律返回 `null`，和「查到了 0 条」区分开，调用方才能给出不同的话术。
 * @param http 只要有个 `get(url, config)` 就行（Koishi 的 `ctx.http` 满足）
 */
async function queryEntries(http, base, q, limit, timeout) {
    try {
        const data = await http.get((0, exports.searchUrl)(base, q, limit), {
            timeout,
            headers: { accept: 'application/json' },
        });
        const list = Array.isArray(data?.entries) ? data.entries : [];
        return list
            .filter((item) => !!item && typeof item.key === 'string' && !!item.key)
            .slice(0, limit);
    }
    catch {
        return null;
    }
}
/**
 * QQ markdown 版选择卡：每条结果两行（标题 + 摘要），下面挂一个点击填指令的按钮。
 *
 * 按钮的 `text` 是 `folia <md5>` 而不是序号 —— 走 md5 是**无状态**的，
 * 不依赖「这个人上一次搜了什么」，消息隔很久再点也对得上。
 */
const buildSelectionMarkdown = (query, entries) => {
    const shown = entries.slice(0, 10);
    const cell = (entry, index) => {
        if (!entry)
            return '';
        // 名称本身就是 QQ markdown 的点击按钮：点一下把 folia <md5> 填进输入框。
        return (0, exports.cmdInput)(`folia ${entry.key}`, `${index}. ${(0, exports.titleOf)(entry)}`);
    };
    const hit = (entry) => {
        if (!entry)
            return '';
        return String(Math.max(0, Number(entry.hits ?? 0)));
    };
    const lines = [
        `### Folia 云缓存 · ${entries.length} 条`,
        `> 关键词：${oneLine(query, 40)}`,
        '',
        '| 名称 | 命中 | 名称 | 命中 |',
        '| --- | ---: | --- | ---: |',
    ];
    for (let row = 0; row < 5; row += 1) {
        const left = shown[row];
        const right = shown[row + 5];
        if (!left && !right)
            break;
        lines.push(`| ${cell(left, row + 1)} | ${hit(left)} | ${cell(right, row + 6)} | ${hit(right)} |`);
    }
    lines.push('', `发「folia 1」~「folia ${shown.length}」选择并截图。`);
    return lines.join('\n');
};
exports.buildSelectionMarkdown = buildSelectionMarkdown;
/** 纯文本版选择卡（不认 markdown 的平台走这条），靠 `folia 序号` 回选。 */
const buildSelectionPlain = (query, entries) => {
    const lines = [`Folia 云缓存里找到 ${entries.length} 条（关键词：${oneLine(query, 40)}）：`, ''];
    entries.forEach((entry, index) => {
        const meta = metaLine(entry);
        lines.push(`${index + 1}. ${(0, exports.titleOf)(entry)}${meta ? `  ${meta}` : ''}`);
    });
    lines.push('', `发「folia 1」~「folia ${entries.length}」选一条截图。`);
    return lines.join('\n');
};
exports.buildSelectionPlain = buildSelectionPlain;
/* ------------------------------------------------------------------ 主逻辑 */
function apply(ctx, config) {
    const logger = ctx.logger('folia');
    const base = (0, exports.normalizeBaseUrl)(config.baseUrl);
    /** 搜完的结果按「频道 + 人」暂存一份，供 `folia 序号` 回选。 */
    const pending = new Map();
    const pendingKeyOf = (session) => `${session.platform}:${session.channelId ?? session.guildId ?? ''}:${session.userId ?? ''}`;
    const remember = (session, entries) => {
        prune();
        pending.set(pendingKeyOf(session), { at: Date.now(), entries });
    };
    const recall = (session) => {
        const hit = pending.get(pendingKeyOf(session));
        if (!hit)
            return [];
        if (Date.now() - hit.at > config.selectTTL) {
            pending.delete(pendingKeyOf(session));
            return [];
        }
        return hit.entries;
    };
    /** 过期的暂存顺手清掉，避免长时间跑下来攒一堆。每次存取都过一遍，不另开定时器。 */
    function prune() {
        const now = Date.now();
        for (const [key, value] of pending) {
            if (now - value.at > config.selectTTL)
                pending.delete(key);
        }
    }
    /**
     * `shot` 指令在不在。
     *
     * 没有公开 API 能查「某条指令注册了没」，这里用截图插件 `inject = ['puppeteer']`
     * 这条关系做间接探测：puppeteer 服务在，shot 基本就在。探不到也不拦着 ——
     * 后面的 `session.execute` 自己会什么都不做，插件再补一句提示。
     */
    const hasShot = () => !!ctx.puppeteer;
    const deleteMessage = async (session, messageId) => {
        if (!messageId)
            return;
        try {
            await session.bot?.deleteMessage?.(session.channelId ?? session.guildId, messageId);
        }
        catch (error) {
            logger.debug(`撤回消息失败: ${String(error?.message ?? error).slice(0, 120)}`);
        }
    };
    /** 选中后把上一张选择卡撤回；同一张卡只撤一次。 */
    const recallSelection = async (session) => {
        const key = pendingKeyOf(session);
        const hit = pending.get(key);
        if (!hit)
            return;
        pending.delete(key);
        await deleteMessage(session, hit.messageId);
    };
    /** 查 sync-server。网络异常返回 null，和「查到 0 条」区分开。 */
    async function search(q) {
        const result = await queryEntries(ctx.http, base, q, config.limit, config.timeout);
        if (result === null)
            logger.warn(`查询 sync-server 失败: ${(0, exports.searchUrl)(base, q, config.limit)}`);
        return result;
    }
    /** 调 `shot` 把详情页截出来。 */
    async function shotDetail(session, key, title) {
        const url = (0, exports.detailUrl)(base, key);
        await recallSelection(session);
        if (!hasShot()) {
            await session.send(`没检测到截图插件（shot 指令），先把详情页地址给你：\n${url}\n` +
                `启用 screenshot + puppeteer 插件后，再发一次就能直接出图。`);
            return;
        }
        let noticeId;
        if (config.noticeBeforeShot) {
            const custom = String(config.shotMention ?? '').trim();
            const prefix = custom || koishi_1.h.at(session.userId);
            const sent = await session.send((0, koishi_1.h)('message', {}, prefix, ` 正在截图「${title || key}」的详情页，稍等一下~`));
            noticeId = Array.isArray(sent) ? sent[0] : typeof sent === 'string' ? sent : undefined;
        }
        const command = `${config.shotCommand} ${url}${config.fullPage ? ' -f' : ''}`;
        try {
            await session.execute(command);
        }
        catch (error) {
            logger.warn(`调用 ${config.shotCommand} 失败: ${String(error?.message ?? error)}`);
            await session.send(`截图失败了，详情页地址先给你：\n${url}`);
        }
        finally {
            // 截图完成后把“正在截图”也撤掉，不留一条过时的提示。
            await deleteMessage(session, noticeId);
        }
    }
    /* -------------------------------------------------------------- 消息渲染 */
    /**
     * 选择卡：QQ 发 markdown（带点击填指令的按钮），别的平台发纯文本列表。
     *
     * 两条路都留了「发 folia 序号」的退路 —— 按钮这条路依赖腾讯那套 markdown，
     * 万一哪天不渲染了，用户不至于彻底卡住。
     */
    async function sendSelection(session, query, entries) {
        const plain = (0, exports.buildSelectionPlain)(query, entries);
        const messageIdOf = (sent) => {
            if (Array.isArray(sent))
                return typeof sent[0] === 'string' ? sent[0] : undefined;
            return typeof sent === 'string' ? sent : undefined;
        };
        if (!(0, exports.supportsMarkdown)(session.platform)) {
            return messageIdOf(await session.send(plain));
        }
        const content = (0, exports.buildSelectionMarkdown)(query, entries);
        /*
         * 先试标准的 markdown 元素（adapter-qq-crack 认，其它实现了 markdown 的 QQ 适配器也认）；
         * 再退到 crack 专属的 `qq:rawmarkdown`（那个是明确按 msg_type=2 原生 markdown 发的）。
         * 两条都不行就发纯文本 —— 宁可难看，也不能让用户对着一串裸标签。
         */
        const attempts = [(0, koishi_1.h)('markdown', {}, content), (0, koishi_1.h)('qq:rawmarkdown', { content })];
        for (const element of attempts) {
            try {
                return messageIdOf(await session.send(element));
            }
            catch (error) {
                logger.debug(`markdown 发送失败，换下一种: ${String(error?.message ?? error).slice(0, 120)}`);
            }
        }
        return messageIdOf(await session.send(plain));
    }
    /* ------------------------------------------------------------------ 指令 */
    ctx.command('folia <keyword:text>', '搜索 Folia 云缓存里的歌词舞台')
        .alias('folia查询')
        .alias('folia舞台')
        .action(async ({ session }, keyword) => {
        if (!base)
            return '还没配置 Folia sync-server 的地址，先去插件设置里填一下。';
        const raw = String(keyword ?? '').trim();
        if (!raw)
            return '用法：folia 歌名';
        /* ① 按钮回传的就是 32 位 md5 —— 直接进详情页，不用再搜一遍。 */
        if (exports.MD5_KEY.test(raw)) {
            await shotDetail(session, raw.toLowerCase());
            return;
        }
        /* ② 纯数字走「上一次搜过的结果」回选：folia 1 / folia 2 */
        if (/^\d+$/.test(raw)) {
            const cached = recall(session);
            const index = Number.parseInt(raw, 10);
            if (!cached.length) {
                return '现在没有待选择的搜索结果，先发一次「folia 歌名」。';
            }
            if (index < 1 || index > cached.length) {
                return `序号要在 1 ~ ${cached.length} 之间。`;
            }
            const entry = cached[index - 1];
            await shotDetail(session, entry.key, (0, exports.titleOf)(entry));
            return;
        }
        /* ③ 正常搜索 */
        const entries = await search(raw);
        if (entries === null) {
            return `没能连上 Folia sync-server（${base}），等会儿再试试，或者让管理看下服务是不是挂了。`;
        }
        if (!entries.length) {
            return `云缓存里没有和「${raw}」相关的歌词舞台。`;
        }
        if (entries.length === 1) {
            const entry = entries[0];
            await shotDetail(session, entry.key, (0, exports.titleOf)(entry));
            return;
        }
        remember(session, entries);
        const messageId = await sendSelection(session, raw, entries);
        const pendingHit = pending.get(pendingKeyOf(session));
        if (pendingHit && messageId)
            pendingHit.messageId = messageId;
    });
}
