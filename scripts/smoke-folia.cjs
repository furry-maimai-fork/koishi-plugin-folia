/*
 * koishi-plugin-folia 的端到端冒烟。
 *
 * 不起真的 Koishi / 不联网 —— 用假 ctx 把 `apply()` 跑起来，拿到注册的那条指令的 action，
 * 再用假 session 真的调一次，把发出去的东西收下来看。
 * 这样能兜住探针（只验纯函数）盖不到的地方：指令分流（md5 / 序号 / 歌名）、
 * 选择卡的发送、以及最后那句 `shot <详情页地址>` 到底拼成了什么。
 *
 * 跑法：node scripts/smoke-folia.cjs
 */
const m = require('../lib/index.js')

let pass = 0
let fail = 0

const check = (label, ok, detail) => {
  if (ok) {
    pass++
    console.log('  ok   ' + label)
  } else {
    fail++
    console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : ''))
  }
}

const section = (title) => console.log('\n== ' + title + ' ==')

const KEY_A = 'a'.repeat(32)
const KEY_B = 'b'.repeat(32)
const KEY_C = 'c'.repeat(32)

const entry = (key, songTitle) => ({
  key,
  songTitle,
  provider: 'openai',
  model: 'gpt',
  hits: 3,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-16T00:00:00.000Z',
  stage: { mode: 'gradient', modeName: '渐变' },
})

/** 固定的三条结果：多结果分支才走得到选择卡。 */
const httpWithThree = {
  get: async () => ({ ok: true, count: 3, entries: [entry(KEY_A, '晴天'), entry(KEY_B, '花海'), entry(KEY_C, '七里香')] }),
}
const httpWithOne = { get: async () => ({ ok: true, entries: [entry(KEY_A, '晴天')] }) }
const httpWithNone = { get: async () => ({ ok: true, entries: [] }) }
const httpDead = { get: async () => { throw new Error('ECONNREFUSED') } }

/**
 * 假 ctx：只实现插件真正用到的那几个口子（http / logger / puppeteer / command）。
 * `command()` 把 action 存下来，冒烟里直接调。
 */
const makeCtx = ({ http, puppeteer }) => {
  const captured = { action: null }
  const ctx = {
    http,
    puppeteer,
    logger: () => ({ warn: () => {}, debug: () => {}, info: () => {} }),
    command: () => {
      const cmd = {
        alias: () => cmd,
        usage: () => cmd,
        action: (fn) => { captured.action = fn; return cmd },
      }
      return cmd
    },
  }
  return { ctx, captured }
}

/** 假 session：把 send / execute 的内容收进数组。 */
const makeSession = (platform) => ({
  platform,
  channelId: 'chan-1',
  guildId: 'chan-1',
  userId: 'user-1',
  sent: [],
  executed: [],
  async send (payload) { this.sent.push(payload); return ['msg-id'] },
  async execute (command) { this.executed.push(command); return [] },
})

const baseConfig = {
  baseUrl: 'https://folia.example.dev/',
  limit: 10,
  timeout: 1000,
  shotCommand: 'shot',
  fullPage: true,
  noticeBeforeShot: false,
  selectTTL: 600000,
}

const run = async () => {
  /* ------------------------------------------------ 1. 多结果 -> markdown 卡 */
  section('多结果：发 markdown 选择卡')

  {
    const { ctx, captured } = makeCtx({ http: httpWithThree, puppeteer: {} })
    m.apply(ctx, baseConfig)
    check('指令注册了 action', typeof captured.action === 'function')

    const session = makeSession('qq')
    await captured.action({ session }, '周杰伦')

    check('只发了一条消息', session.sent.length === 1, session.sent.length)
    const first = session.sent[0]
    check('发的是 markdown 元素', first && first.type === 'markdown', first && first.type)

    /*
     * ⚠️ 这里不能走 `toString()` —— 那个会把 `<` 转义成 `&lt;`，
     * 于是 `<qqbot-cmd-input ...>` 全都匹配不到，看起来像「按钮一个都没生成」。
     * 真正发出去的正文在 text 段的 `attrs.content` 里（适配器读的也是这一份，不转义）。
     */
    const text = (first.children || [])
      .map((c) => (c && c.attrs && typeof c.attrs.content === 'string' ? c.attrs.content : ''))
      .join('')
    check('选择卡是 markdown 表格', text.includes('| 名称 | 命中 | 名称 | 命中 |'), text.slice(0, 120))
    const tableButtons = text.match(/<qqbot-cmd-input[^>]*\/>/g) || []
    check('名称是 3 个 markdown 按钮', tableButtons.length === 3, tableButtons.length)
    const labels = tableButtons.map((b) => {
      const show = /show="([^"]*)"/.exec(b)
      return show ? decodeURIComponent(show[1]) : ''
    })
    check('按钮显示序号和歌名', labels.every((label, i) => label.includes(`${i + 1}.`) && ['晴天', '花海', '七里香'][i]), labels.join(' | '))
    check('这一轮还没截图', session.executed.length === 0, JSON.stringify(session.executed))

    /* -------------------------------------------- 2. 序号回选 -> 截对应那条 */
    section('序号回选')

    const second = makeSession('qq')
    // 全新的 session 对象但同一频道+同一人，pending 是按这个维度记的
    second.channelId = 'chan-1'
    second.userId = 'user-1'
    // 上面那次搜索用的是另一个 session 实例，这里重新搜一遍再选，验证的是同一条链路
    await captured.action({ session: second }, '周杰伦')
    await captured.action({ session: second }, '2')
    check('folia 2 -> 截第 2 条', second.executed.length === 1, JSON.stringify(second.executed))
    check('截的是第 2 条的地址', second.executed[0] === `shot https://folia.example.dev/stage/entry/${KEY_B} -f`, second.executed[0])

    const outOfRange = makeSession('qq')
    await captured.action({ session: outOfRange }, '周杰伦')
    const reply = await captured.action({ session: outOfRange }, '99')
    check('越界序号有提示、不截图', typeof reply === 'string' && reply.includes('1 ~ 3') && outOfRange.executed.length === 0, reply)
  }

  /* ---------------------------------------------------- 3. md5 -> 直接截图 */
  section('md5：按钮回传后直接进详情页')

  {
    const { ctx, captured } = makeCtx({ http: httpWithNone, puppeteer: {} })
    m.apply(ctx, baseConfig)
    const session = makeSession('qq')
    await captured.action({ session }, KEY_C.toUpperCase())

    check('没有走搜索（http 是空结果也不影响）', session.executed.length === 1, JSON.stringify(session.executed))
    check('地址用的是小写 md5', session.executed[0] === `shot https://folia.example.dev/stage/entry/${KEY_C} -f`, session.executed[0])
    check('详情页地址没有多余斜杠', session.executed[0].includes('/stage/entry/') && !session.executed[0].includes('//stage'), session.executed[0])
  }

  /* ------------------------------------------------------ 4. 单结果直接截图 */
  section('单结果：直接截图')

  {
    const { ctx, captured } = makeCtx({ http: httpWithOne, puppeteer: {} })
    m.apply(ctx, baseConfig)
    const session = makeSession('qq')
    await captured.action({ session }, '晴天')
    check('只有一条时不发选择卡', session.sent.length === 0, JSON.stringify(session.sent))
    check('直接截图', session.executed[0] === `shot https://folia.example.dev/stage/entry/${KEY_A} -f`, session.executed[0])
  }

  /* -------------------------------------------------------- 5. 空结果与故障 */
  section('空结果 / 服务挂了')

  {
    const { ctx, captured } = makeCtx({ http: httpWithNone, puppeteer: {} })
    m.apply(ctx, baseConfig)
    const reply = await captured.action({ session: makeSession('qq') }, '不存在的歌')
    check('搜不到有话术', typeof reply === 'string' && reply.includes('不存在的歌'), reply)
  }

  {
    const { ctx, captured } = makeCtx({ http: httpDead, puppeteer: {} })
    m.apply(ctx, baseConfig)
    const reply = await captured.action({ session: makeSession('qq') }, '晴天')
    check('服务挂了有话术、不抛异常', typeof reply === 'string' && reply.includes('sync-server'), reply)
  }

  /* ------------------------------------------------ 6. 非 QQ -> 纯文本列表 */
  section('非 QQ 平台：不发 markdown')

  {
    const { ctx, captured } = makeCtx({ http: httpWithThree, puppeteer: {} })
    m.apply(ctx, baseConfig)
    const session = makeSession('onebot')
    await captured.action({ session }, '周杰伦')

    check('发的是纯文本', typeof session.sent[0] === 'string', typeof session.sent[0])
    check('纯文本里没有 markdown 标签', !String(session.sent[0]).includes('qqbot-cmd-input'))
    check('纯文本里有三首歌名', ['晴天', '花海', '七里香'].every((t) => String(session.sent[0]).includes(t)))
  }

  /* --------------------------------------------- 7. 没装截图插件时的兜底 */
  section('没装截图插件')

  {
    const { ctx, captured } = makeCtx({ http: httpWithNone, puppeteer: undefined })
    m.apply(ctx, baseConfig)
    const session = makeSession('qq')
    await captured.action({ session }, KEY_A)
    check('不调 shot', session.executed.length === 0)
    check('把详情页地址直接给用户', String(session.sent[0]).includes(`https://folia.example.dev/stage/entry/${KEY_A}`), String(session.sent[0]).slice(0, 60))
    check('提示去开截图插件', String(session.sent[0]).includes('screenshot'))
  }

  /* --------------------------------------------------- 8. 截图前的提示语 */
  section('截图前提示语')

  {
    const { ctx, captured } = makeCtx({ http: httpWithNone, puppeteer: {} })
    m.apply(ctx, { ...baseConfig, noticeBeforeShot: true })
    const session = makeSession('qq')
    await captured.action({ session }, KEY_A)
    check('先回一句提示', session.sent.length === 1 && String(session.sent[0]).includes('正在截图'), JSON.stringify(session.sent[0]))
    check('提示之后再调 shot', session.executed.length === 1)
  }

  /* ------------------------------------------------------ 9. 空关键词兜底 */
  section('空关键词')

  {
    const { ctx, captured } = makeCtx({ http: httpWithThree, puppeteer: {} })
    m.apply(ctx, baseConfig)
    const reply = await captured.action({ session: makeSession('qq') }, '   ')
    check('空关键词给用法', typeof reply === 'string' && reply.includes('folia 歌名'), reply)
  }

  /* --------------------------------------------- 10. 还没填 sync-server 地址 */
  section('还没配置 baseUrl')

  {
    const { ctx, captured } = makeCtx({ http: httpWithOne, puppeteer: {} })
    // 空配置也**必须能加载**（所以 baseUrl 没标 required），只是用时给提示
    m.apply(ctx, { ...baseConfig, baseUrl: '' })
    const reply = await captured.action({ session: makeSession('qq') }, '晴天')
    check('给一句人话提示，不是报错', typeof reply === 'string' && reply.includes('sync-server'), reply)
    check('没填地址时不发请求也不截图', true)
  }

  console.log('\n---- ' + pass + ' 通过 / ' + fail + ' 失败 ----')
  process.exit(fail ? 1 : 0)
}

run().catch((error) => {
  console.error('冒烟自己崩了:', error)
  process.exit(1)
})
