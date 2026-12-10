/*
 * koishi-plugin-folia 的离线探针。
 *
 * 不联网、不起 Koishi，只验「拼地址 / 解析返回体 / 生成选择卡」这三段纯逻辑 ——
 * 这几段是唯一能在真机之外兜住的部分：真机上出问题基本都是平台侧（markdown 认不认、
 * shot 在不在），那些只能靠日志看。
 *
 * 跑法：node scripts/probe-folia.cjs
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
    console.log('  FAIL ' + label + (detail ? '  -> ' + detail : ''))
  }
}

const section = (title) => console.log('\n== ' + title + ' ==')

/* ------------------------------------------------------------------ 1. 地址 */
section('地址拼装')

// 结尾斜杠是最容易踩的：配置里多敲一个 /，拼出来就是 //api/... ，sync-server 直接 404
check('剥掉结尾斜杠', m.normalizeBaseUrl('https://x.workers.dev/') === 'https://x.workers.dev')
check('剥掉多个结尾斜杠', m.normalizeBaseUrl('http://127.0.0.1:3000///') === 'http://127.0.0.1:3000')
check('没有斜杠时不动', m.normalizeBaseUrl('https://x.dev') === 'https://x.dev')

const search = m.searchUrl('https://x.dev', '晴天 周杰伦', 10)
check('检索地址带接口路径', search.startsWith('https://x.dev/api/stage-gallery/search?'), search)
check('歌名被 urlencode（空格 -> %20）', search.includes('q=%E6%99%B4%E5%A4%A9%20%E5%91%A8%E6%9D%B0%E4%BC%A6'), search)
check('带 limit', search.endsWith('&limit=10'), search)

check('详情页地址', m.detailUrl('https://x.dev', 'a1b2') === 'https://x.dev/stage/entry/a1b2')

/* ------------------------------------------------------- 2. md5 与平台判定 */
section('md5 / 平台判定')

// 按钮回传的是 md5；歌名不是。判错了就会「搜一个不存在的歌名」
check('32 位小写 md5 认得出来', m.MD5_KEY.test('0123456789abcdef0123456789abcdef'))
check('32 位大写 md5 也认', m.MD5_KEY.test('0123456789ABCDEF0123456789ABCDEF'))
check('31 位不算', !m.MD5_KEY.test('0123456789abcdef0123456789abcde'))
check('非 hex 不算', !m.MD5_KEY.test('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz'))
check('歌名不算', !m.MD5_KEY.test('晴天'))

// markdown 是腾讯的私货，只有 qq 系认；别的平台发过去是一串裸标签
const mdPlatforms = ['qq', 'qqguild', 'qqbot', 'QQ']
const textPlatforms = ['onebot', 'napcat', 'lagrange', 'telegram', 'discord', '']
check('QQ 系发 markdown', mdPlatforms.every((p) => m.supportsMarkdown(p)), JSON.stringify(mdPlatforms))
check('非 QQ 系发纯文本', textPlatforms.every((p) => !m.supportsMarkdown(p)), JSON.stringify(textPlatforms))

/* ------------------------------------------------------------------ 3. 查询 */
section('查询解析')

const fakeEntry = (key, songTitle) => ({
  key,
  songTitle,
  provider: 'openai',
  model: 'gpt',
  hits: 3,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-16T00:00:00.000Z',
  stage: { mode: 'gradient', modeName: '渐变' },
})

const httpReturning = (payload) => ({ get: async () => payload })
const httpThrowing = { get: async () => { throw new Error('ECONNREFUSED') } }

const run = async () => {
  const ok = await m.queryEntries(httpReturning({ ok: true, entries: [fakeEntry('aa', '晴天')] }), 'https://x.dev', '晴天', 10, 100)
  check('正常返回 -> 拿到条目', Array.isArray(ok) && ok.length === 1 && ok[0].key === 'aa')

  const noEntries = await m.queryEntries(httpReturning({ ok: true }), 'https://x.dev', 'x', 10, 100)
  check('entries 缺失 -> 0 条（不抛）', Array.isArray(noEntries) && noEntries.length === 0)

  const notArray = await m.queryEntries(httpReturning({ entries: 'oops' }), 'https://x.dev', 'x', 10, 100)
  check('entries 不是数组 -> 0 条', Array.isArray(notArray) && notArray.length === 0)

  const html = await m.queryEntries(httpReturning('<html>502</html>'), 'https://x.dev', 'x', 10, 100)
  check('返回了 HTML -> 0 条', Array.isArray(html) && html.length === 0)

  // 没有 key 的条目拼不出详情页地址，必须丢掉，否则按钮点下去是空指令
  const mixed = await m.queryEntries(
    httpReturning({ entries: [fakeEntry('aa', 'A'), { songTitle: '没 key' }, null, fakeEntry('bb', 'B')] }),
    'https://x.dev', 'x', 10, 100,
  )
  check('丢掉没有 key 的条目', mixed.length === 2 && mixed[0].key === 'aa' && mixed[1].key === 'bb', JSON.stringify(mixed && mixed.map((e) => e.key)))

  const many = await m.queryEntries(
    httpReturning({ entries: [fakeEntry('a', 'A'), fakeEntry('b', 'B'), fakeEntry('c', 'C')] }),
    'https://x.dev', 'x', 2, 100,
  )
  check('超出的按 limit 截断', many.length === 2, JSON.stringify(many && many.map((e) => e.key)))

  const err = await m.queryEntries(httpThrowing, 'https://x.dev', 'x', 10, 100)
  check('网络异常 -> null（和“0 条”区分开）', err === null, String(err))

  /* -------------------------------------------------------------- 4. 选择卡 */
  section('选择卡')

  const entries = [
    fakeEntry('a'.repeat(32), '晴天'),
    fakeEntry('b'.repeat(32), '花海'),
    fakeEntry('c'.repeat(32), ''),
  ]

  const md = m.buildSelectionMarkdown('晴天', entries)
  const buttons = md.match(/<qqbot-cmd-input[^>]*\/>/g) || []
  check('每条结果一个按钮', buttons.length === 3, '按钮数 ' + buttons.length)
  check('按钮 text 是 folia <md5>', buttons.every((b, i) => {
    const encoded = /text="([^"]*)"/.exec(b)
    return encoded && decodeURIComponent(encoded[1]) === 'folia ' + entries[i].key
  }), buttons[0])
  // 群聊里 cmd-enter 点了直接发，但腾讯那边群聊不支持；只能 cmd-input（填进输入框）
  check('用的是 cmd-input（群聊可用）', buttons.every((b) => b.includes('<qqbot-cmd-input')))
  check('按钮带 reference="false"', buttons.every((b) => b.includes('reference="false"')))
  check('卡片写了结果条数', md.includes('3 条'), md.split('\n')[0])
  check('没有歌名的条目有兜底', md.includes('(未记歌名)'), '')
  check('留了「发 folia 序号」的退路', md.includes('folia 1'), '')
  check('markdown 里没有裸换行破坏排版', !/\r/.test(md))

  const plain = m.buildSelectionPlain('晴天', entries)
  check('纯文本版不带 markdown 标签', !plain.includes('qqbot-cmd-input'), '')
  check('纯文本版列出三条', /^1\. /m.test(plain) && /^2\. /m.test(plain) && /^3\. /m.test(plain), plain)
  check('纯文本版提示序号范围', plain.includes('folia 1') && plain.includes('folia 3'), '')

  // 歌名里带换行会把 markdown 冲掉
  const nasty = [fakeEntry('d'.repeat(32), '坏\n歌名')]
  const nastyMd = m.buildSelectionMarkdown('x', nasty)
  check('歌名里的换行被压成一行', !nastyMd.includes('坏\n歌名') && nastyMd.includes('坏 歌名'), nastyMd)

  /* ------------------------------------------------------------- 5. cmdInput */
  section('cmd-input 编码')

  const btn = m.cmdInput('folia abc', '选第 1 首')
  // 只查属性值里有没有空格 —— 标签本身的属性之间当然有空格，查整串必然误报
  const values = /text="([^"]*)"/.exec(btn)[1] + /show="([^"]*)"/.exec(btn)[1]
  check('属性值里的空格被编码', !/\s/.test(values), values)
  check('单引号也被编码（QQ 的属性解析会截断）', !btn.includes("'"), btn)
  check('show 能解回来', /show="([^"]*)"/.exec(btn) && decodeURIComponent(/show="([^"]*)"/.exec(btn)[1]) === '选第 1 首')

  /* ------------------------------------------------------------------ 汇总 */
  console.log('\n---- ' + pass + ' 通过 / ' + fail + ' 失败 ----')
  process.exit(fail ? 1 : 0)
}

run().catch((error) => {
  console.error('探针自己崩了:', error)
  process.exit(1)
})
