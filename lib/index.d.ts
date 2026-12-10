import { Context, Schema } from 'koishi';
export declare const name = "folia";
/**
 * 依赖声明：
 * - `http` 用来查 sync-server 的检索接口；`logger` 记查询失败。
 * - `puppeteer` 是**可选**的：截图这件事插件自己不做，是转发给 `screenshot` 插件的
 *   `shot` 指令（那个插件 `inject = ['puppeteer']`）。这里之所以还要声明成 optional，
 *   是为了拿它当「shot 到底在不在」的探测点 —— 声明了但不 required，
 *   没装截图插件时本插件照样能加载、照样能查，只是最后一步截不了图。
 */
export declare const inject: {
    required: string[];
    optional: string[];
};
export interface Config {
    baseUrl: string;
    limit: number;
    timeout: number;
    shotCommand: string;
    fullPage: boolean;
    noticeBeforeShot: boolean;
    shotMention: string;
    selectTTL: number;
}
export declare const Config: Schema<Config>;
export declare const usage = "\n---\n\n\u6309\u6B4C\u540D\u67E5 Folia \u4E91\u7F13\u5B58\u91CC\u7684**\u6B4C\u8BCD\u821E\u53F0**\uFF08\u5C31\u662F\u201C\u8FD9\u6BB5\u6B4C\u8BCD\u914D\u4E86\u4EC0\u4E48\u52A8\u753B\u3001\u4EC0\u4E48\u914D\u8272\u201D\u90A3\u4E00\u4EFD\uFF09\uFF0C\n\u9009\u4E2D\u4E00\u6761\u540E\u8C03\u7528 `shot` \u628A\u8BE6\u60C5\u9875\u622A\u51FA\u6765\u3002\n\n**\u6307\u4EE4**\n\n- `folia \u6B4C\u540D` \u2014\u2014 \u6309\u6B4C\u540D\u641C\u3002\u641C\u5230\u4E00\u6761\u76F4\u63A5\u622A\u56FE\uFF1B\u641C\u5230\u591A\u6761\u5148\u7ED9\u4E00\u5F20\u5E26\u6309\u94AE\u7684\u9009\u62E9\u5361\n- `folia \u5E8F\u53F7` \u2014\u2014 \u521A\u641C\u8FC7\u4E4B\u540E\uFF0C\u7528\u5E8F\u53F7\u56DE\u9009\uFF08\u6BD4\u5982 `folia 2`\uFF09\n- `folia <32\u4F4Dmd5>` \u2014\u2014 \u76F4\u63A5\u6253\u5F00\u67D0\u4E00\u6761\u7684\u8BE6\u60C5\u9875\uFF08\u9009\u62E9\u5361\u4E0A\u7684\u6309\u94AE\u8D70\u7684\u5C31\u662F\u8FD9\u6761\u8DEF\uFF09\n\n**\u6309\u94AE**\n\n\u591A\u6761\u7ED3\u679C\u65F6\u53D1\u7684\u662F QQ \u7684 **markdown \u6D88\u606F**\uFF0C\u6BCF\u6761\u7ED3\u679C\u4E0B\u9762\u6302\u4E00\u4E2A `<qqbot-cmd-input>`\n\u70B9\u51FB\u586B\u6307\u4EE4\u6309\u94AE\uFF1A\u70B9\u4E00\u4E0B\u628A `folia <md5>` \u586B\u8FDB\u8F93\u5165\u6846\uFF0C\u518D\u6309\u53D1\u9001\u5C31\u51FA\u56FE\u3002\n\n- \u8FD9\u4E2A\u6807\u7B7E\u662F**\u817E\u8BAF\u5B98\u65B9 markdown \u7684\u79C1\u8D27**\uFF1A\u53EA\u6709 `qq` / `qqguild` \u8FD9\u7C7B\u9002\u914D\u5668\u8BA4\uFF0C\n  OneBot \u7CFB\uFF08NapCat / Lagrange / go-cqhttp\uFF09\u6536\u8FC7\u53BB\u4F1A\u662F\u4E00\u4E32\u88F8\u6807\u7B7E\u3002\n  \u6240\u4EE5\u975E QQ \u5E73\u53F0\u63D2\u4EF6\u81EA\u52A8\u6539\u53D1**\u7EAF\u6587\u672C\u5217\u8868**\uFF0C\u9760 `folia \u5E8F\u53F7` \u56DE\u9009\u3002\n- \u7FA4\u804A\u91CC\u53EA\u80FD\u7528 `cmd-input`\uFF08\u586B\u8FDB\u8F93\u5165\u6846\uFF0C\u8981\u81EA\u5DF1\u6309\u53D1\u9001\uFF09\uFF1B\n  `cmd-enter`\uFF08\u70B9\u4E86\u76F4\u63A5\u53D1\uFF09\u817E\u8BAF\u90A3\u8FB9**\u7FA4\u804A\u4E0D\u652F\u6301**\uFF0C\u6240\u4EE5\u8FD9\u91CC\u6CA1\u7528\u5B83\u3002\n\n**\u524D\u7F6E\u6761\u4EF6**\n\n1. \u9700\u8981\u4E00\u4E2A\u80FD\u8BBF\u95EE\u7684 **Folia sync-server**\uFF08`sync-server/` \u76EE\u5F55\u90A3\u4EFD\uFF0CCloudflare / Docker / Node \u4E09\u9009\u4E00\uFF09\u3002\n   \u68C0\u7D22\u63A5\u53E3 `/api/stage-gallery/search` \u548C\u8BE6\u60C5\u9875 `/stage/entry/<md5>` \u90FD\u662F**\u514D\u9274\u6743**\u7684\uFF0C\n   \u6240\u4EE5\u8FD9\u91CC\u4E0D\u7528\u586B SYNC_TOKEN\u3002\n2. \u622A\u56FE\u8981\u88C5\u5E76\u542F\u7528 **screenshot \u63D2\u4EF6**\uFF08\u63D0\u4F9B `shot` \u6307\u4EE4\uFF09+ **puppeteer \u63D2\u4EF6**\u3002\n   \u6CA1\u542F\u7528\u65F6\u63D2\u4EF6\u7167\u6837\u80FD\u67E5\u3001\u80FD\u5217\u8868\uFF0C\u53EA\u662F\u6700\u540E\u4E00\u6B65\u4F1A\u63D0\u793A\u4F60\u53BB\u5F00\u622A\u56FE\u63D2\u4EF6\u3002\n";
/** sync-server `/api/stage-gallery/search` 里 `entries[]` 的一条。字段与 `stageGalleryView.ts` 的 GalleryEntry 对齐。 */
interface GalleryEntry {
    key: string;
    songTitle: string;
    provider: string;
    model: string;
    hits: number;
    createdAt: string;
    updatedAt: string;
    stage?: {
        mode?: string;
        modeName?: string;
        modeHint?: string;
        reason?: string;
    };
}
/** 详情页的键是 32 位 MD5。用它把「按钮回传的 md5」和「用户真的在搜歌名」区分开。 */
export declare const MD5_KEY: RegExp;
/** 结尾多余的斜杠会让拼出来的地址变成 `//api/...`，一律剥掉。 */
export declare const normalizeBaseUrl: (raw: string) => string;
export declare const searchUrl: (base: string, q: string, limit: number) => string;
export declare const detailUrl: (base: string, key: string) => string;
/**
 * 能不能发 markdown。
 *
 * 白名单而不是黑名单：markdown 是腾讯那两个 adapter 的私货，
 * 认不出来的平台（OneBot 系、telegram、discord…）发出去就是一串裸标签。
 * 这里按 `/^qq/i` 收口，和 kkk 那边 `supportsMarkdown` 的口径一致（含 qqguild）。
 */
export declare const supportsMarkdown: (platform: string) => boolean;
/**
 * 生成一个 `<qqbot-cmd-input>` —— QQ 官方 markdown 里的「点击填指令」按钮（蓝字那种）。
 *
 * `text` 是点下去**填进输入框**的指令，`show` 是用户看到的文字，两边都要 urlencode。
 * `reference="false"` 是不引用原消息（群聊里引用会让输入框多一串引用文本）。
 */
export declare const cmdInput: (command: string, show?: string) => string;
export declare const titleOf: (entry: GalleryEntry) => string;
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
export declare function queryEntries(http: {
    get: (url: string, config?: any) => Promise<any>;
}, base: string, q: string, limit: number, timeout: number): Promise<GalleryEntry[] | null>;
/**
 * QQ markdown 版选择卡：每条结果两行（标题 + 摘要），下面挂一个点击填指令的按钮。
 *
 * 按钮的 `text` 是 `folia <md5>` 而不是序号 —— 走 md5 是**无状态**的，
 * 不依赖「这个人上一次搜了什么」，消息隔很久再点也对得上。
 */
export declare const buildSelectionMarkdown: (query: string, entries: GalleryEntry[]) => string;
/** 纯文本版选择卡（不认 markdown 的平台走这条），靠 `folia 序号` 回选。 */
export declare const buildSelectionPlain: (query: string, entries: GalleryEntry[]) => string;
export declare function apply(ctx: Context, config: Config): void;
export {};
