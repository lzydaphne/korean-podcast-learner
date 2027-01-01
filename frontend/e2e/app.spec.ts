import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const META = {
  id: 'abcdefghijk',
  url: 'https://www.youtube.com/watch?v=abcdefghijk',
  title: '테스트 팟캐스트',
  channel: '테스트 방송',
  duration: 65,
  thumbnail: '',
  created_at: 1,
  status: 'ready',
  stage: 'done',
  progress: 1,
  error: '',
  transcript_source: 'youtube',
  counts: { segments: 2, vocabulary: 2, grammar: 1 },
  scenes: [
    { start: 0, scene: '吃飯點餐' },
    { start: 3, scene: '居家日常' },
  ],
}

const INBOX = {
  playlist: '',
  title: '',
  waiting: 0,
  error: '',
  checked_at: 0,
  videos: [] as object[],
}

const VIDEO = {
  ...META,
  segments: [
    {
      id: 0,
      start: 0,
      end: 3,
      ko: '고양이를 봐 버렸어요.',
      zh: '不小心看到貓了。',
      tokens: [
        { s: '고양이를', v: '고양이' },
        { s: ' ' },
        { s: '봐', v: '보다' },
        { s: ' ' },
        { s: '버렸어요' },
        { s: '.' },
      ],
      grammar: ['g1'],
    },
    {
      id: 1,
      start: 3,
      end: 6,
      ko: '고양이를 좋아해요.',
      zh: '我喜歡貓。',
      tokens: [
        { s: '고양이를', v: '고양이' },
        { s: ' ' },
        { s: '좋아해요' },
        { s: '.' },
      ],
      grammar: [],
    },
  ],
  vocabulary: [
    {
      id: '고양이',
      word: '고양이',
      reading: '[고양이]',
      hanja: '',
      pos: '名詞',
      level: '1級',
      meaning: '貓',
      usage: '指家貓，也可以泛指貓科動物。',
      example: { ko: '고양이를 키워요.', zh: '我有養貓。' },
      count: 2,
      segments: [0, 1],
    },
    {
      id: '보다',
      word: '보다',
      reading: '[보다]',
      hanja: '',
      pos: '動詞',
      level: '2級',
      meaning: '看',
      usage: '用眼睛看的最基本說法。',
      example: { ko: '영화를 봐요.', zh: '看電影。' },
      count: 1,
      segments: [0],
    },
  ],
  grammar: [
    {
      id: 'g1',
      pattern: '-아/어 버리다',
      level: '2級',
      meaning: '不小心做了某事',
      explanation: '表示動作完成，常帶有遺憾或後悔的語感。',
      usage: '動詞語幹＋아/어 버리다',
      examples: [{ ko: '지갑을 잊어버렸어요.', zh: '我忘了帶錢包。' }],
      occurrences: [{ segment: 0, text: '봐 버렸어요' }],
    },
  ],
}

async function mockBackend(page: Page) {
  await page.route('**/api/videos', (route) => route.fulfill({ json: [META] }))
  await page.route('**/api/inbox', (route) =>
    route.fulfill({ json: INBOX }),
  )
  await page.route('**/api/update', (route) =>
    route.fulfill({ json: { error: '' } }),
  )
  await page.route('**/api/videos/abcdefghijk', (route) =>
    route.fulfill({ json: VIDEO }),
  )
  // The tests must not depend on YouTube being reachable.
  await page.route('https://www.youtube.com/**', (route) => route.abort())
}

test.beforeEach(async ({ page }) => {
  await mockBackend(page)
})

test('every page links to Haru', async ({ page }) => {
  const haru = page.getByRole('link', { name: 'Haru 複習' })
  for (const path of ['/', `/v/${META.id}/study`, `/v/${META.id}/watch`]) {
    await page.goto(path)
    await expect(haru).toHaveAttribute(
      'href',
      'https://haruharukorean.netlify.app/',
    )
  }
})

test('the library opens a video in study mode', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('테스트 팟캐스트')).toBeVisible()

  await page.getByRole('link', { name: '先學習' }).click()

  await expect(page).toHaveURL(/\/v\/abcdefghijk\/study$/)
  await expect(page.getByText('指家貓，也可以泛指貓科動物。')).toBeVisible()
  await expect(page.getByText('用眼睛看的最基本說法。')).toBeVisible()
})

test('a known word leaves the list and can come back', async ({ page }) => {
  await page.goto('/v/abcdefghijk/study')
  const cat = page.getByText('指家貓，也可以泛指貓科動物。')
  const see = page.getByText('用眼睛看的最基本說法。')
  const known = page.getByRole('button', { name: /^(我會了|已會)$/ })

  await known.first().click()
  await expect(cat).toBeHidden()
  await page.getByRole('button', { name: '復原' }).click()
  await expect(cat).toBeVisible()

  await known.first().click()
  await page.reload()
  await expect(see).toBeVisible()
  await expect(cat).toBeHidden()

  await page.getByRole('switch', { name: '隱藏已會 1' }).click()
  await expect(cat).toBeVisible()
  await expect(known.first()).toHaveAttribute('aria-pressed', 'true')
  await known.first().click()
  await expect(page.getByRole('switch', { name: /隱藏已會/ })).toBeHidden()
})

test('common words lists what several videos share', async ({ page }) => {
  const second = { ...META, id: 'bbbbbbbbbbb', title: '여행 이야기' }
  await page.route('**/api/videos', (route) =>
    route.fulfill({ json: [META, second] }),
  )
  await page.route('**/api/videos/bbbbbbbbbbb', (route) =>
    route.fulfill({
      json: { ...VIDEO, ...second, vocabulary: [VIDEO.vocabulary[0]] },
    }),
  )
  await page.goto('/')
  await page.getByRole('link', { name: '常見單字' }).click()

  await expect(page.getByText('貓', { exact: true })).toBeVisible()
  await expect(page.getByText('보다', { exact: true })).toBeHidden()
  await page.getByText('出現在 2 部影片，共 4 次').click()
  await expect(page.getByRole('link', { name: /여행 이야기/ })).toHaveAttribute(
    'href',
    '/v/bbbbbbbbbbb/watch?t=0',
  )

  await page.getByRole('button', { name: '我會了' }).click()
  await expect(page.getByText('已會 1／1 個')).toBeVisible()
  await expect(page.getByText('貓', { exact: true })).toBeHidden()
})

test('starred cards are kept, with the videos that share them', async ({
  page,
}) => {
  const second = { ...META, id: 'bbbbbbbbbbb', title: '여행 이야기' }
  await page.route('**/api/videos', (route) =>
    route.fulfill({ json: [META, second] }),
  )
  await page.route('**/api/videos/bbbbbbbbbbb', (route) =>
    route.fulfill({
      json: {
        ...VIDEO,
        ...second,
        vocabulary: [VIDEO.vocabulary[0]],
        // Its own number, and other spaces.
        grammar: [
          {
            ...VIDEO.grammar[0],
            id: 'g7',
            pattern: '-아/어버리다',
            occurrences: [{ segment: 1, text: '' }],
          },
        ],
      },
    }),
  )
  await page.goto('/v/abcdefghijk/study')
  const cards = page.locator('li.rounded-2xl')
  const cat = cards.filter({ hasText: '指家貓' })
  const see = cards.filter({ hasText: '用眼睛看' })
  await expect(cat.getByText('其他 1 部影片也有出現')).toBeVisible()
  await expect(see.getByText('部影片也有出現')).toBeHidden()

  // A word of one video only can be starred too.
  await see.getByRole('button', { name: '加上星號' }).click()
  await page.getByRole('switch', { name: '只看星號 1' }).click()
  await expect(cat).toBeHidden()
  await expect(see).toBeVisible()

  await page.getByRole('button', { name: /^文法/ }).click()
  const rule = cards.filter({ hasText: '動詞語幹' })
  await rule.getByRole('button', { name: '加上星號' }).click()
  await rule.getByText('其他 1 部影片也有出現').click()
  await rule.getByRole('link', { name: /여행 이야기/ }).click()
  await expect(page).toHaveURL(/\/v\/bbbbbbbbbbb\/watch/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    '여행 이야기',
  )

  // The star belongs to the pattern, in every video.
  await page.getByRole('link', { name: '先學習' }).click()
  await page.getByRole('button', { name: /^文法/ }).click()
  await expect(
    page.getByRole('button', { name: '加上星號' }),
  ).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('link', { name: '我的影片' }).click()
  await page.getByRole('link', { name: '星號卡片' }).click()
  // Words and grammar have a list each. The first one with a star is open.
  const words = page.getByRole('button', { name: /^單字/ })
  const rules = page.getByRole('button', { name: /^文法/ })
  await expect(words).toHaveText('單字 1')
  await expect(words).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('出現在 1 部影片，共 1 次')).toBeVisible()

  // The first video is about food, so its word is too.
  const scenes = page.getByRole('group', { name: '場景' })
  await expect(scenes.getByRole('button')).toHaveText([
    '全部場景 1',
    '吃飯點餐 1',
  ])
  await scenes.getByRole('button', { name: '吃飯點餐' }).click()
  await expect(page).toHaveURL(/scene=/)
  await expect(page.getByText('出現在 1 部影片，共 1 次')).toBeVisible()
  await rules.click()
  await expect(scenes).toBeHidden()
  await words.click()
  await expect(page.getByText('出現在 2 部影片，共 2 次')).toBeHidden()

  // The word is only in the first video, the grammar is in both.
  const where = page.getByRole('combobox', { name: '影片或資料夾' })
  await expect(where.locator('option')).toHaveText([
    '全部影片',
    '（1）테스트 팟캐스트',
  ])
  await rules.click()
  await expect(page.getByText('出現在 2 部影片，共 2 次')).toBeVisible()
  await where.selectOption({ label: '（1）여행 이야기' })
  await words.click()
  await expect(words).toHaveText('單字 0')
  await expect(rules).toHaveText('文法 1')
  await expect(page.getByText('這裡沒有加星號的單字。')).toBeVisible()
  await rules.click()
  await page.reload()
  await expect(where).toHaveValue('video:bbbbbbbbbbb')
  await expect(rules).toHaveAttribute('aria-pressed', 'true')
  await where.selectOption({ label: '全部影片' })

  // Each list goes to Haru at once, with its full explanations.
  await page.evaluate(() => localStorage.setItem('haru-stars-token', 'key'))
  await page.route('**/.netlify/functions/podcast-stars**', (route) =>
    route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      },
      json: { saved: 2 },
    }),
  )
  const send = page.getByRole('button', { name: /加到 Haru/ })
  const sendAll = async () => {
    await expect(send).toHaveText('加到 Haru（1 張）')
    const request = page.waitForRequest(
      (each) => each.method() === 'POST' && each.url().endsWith('?mode=add'),
    )
    await send.click()
    const sent = (await request).postDataJSON().cards
    await expect(page.getByText('已收藏到 Haru。')).toBeVisible()
    return sent
  }
  const sentRules = await sendAll()
  expect(sentRules).toMatchObject([
    { kind: 'grammar', korean: '-아/어 버리다' },
  ])
  expect(sentRules[0].notes).toContain('지갑을 잊어버렸어요.')
  await words.click()
  expect(await sendAll()).toMatchObject([
    {
      kind: 'vocabulary',
      korean: '보다',
      vocabulary: { exampleKorean: '영화를 봐요.' },
    },
  ])
  await page.evaluate(() => localStorage.removeItem('haru-stars-token'))

  // The chosen order survives a reload.
  const order = page.getByRole('combobox', { name: '排序' })
  await expect(order).toHaveValue('newest')
  await order.selectOption({ label: '依難度' })
  await page.reload()
  await expect(order).toHaveValue('level')

  // A removed star can be put back until the page is left.
  const star = page.getByRole('button', { name: '加上星號' }).first()
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await expect(send).toBeHidden()
  await page.reload()
  await expect(words).toHaveText('單字 0')
  await expect(rules).toHaveText('文法 1')
})

test('a word that was forgotten again is counted, and syncs', async ({
  page,
}) => {
  const synced: Record<string, Record<string, number>>[] = []
  // Another device noted one more time.
  const elsewhere = { '보다|abc': 5 }
  await page.route('**/.netlify/functions/podcast-stars**', (route) => {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    }
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ headers })
    }
    synced.push(route.request().postDataJSON().lists)
    return route.fulfill({
      headers,
      json: { lists: { 'forgotten-words': elsewhere } },
    })
  })
  await page.goto('/v/abcdefghijk/watch')
  await page.evaluate(() => {
    localStorage.setItem('starred-words', '["보다","고양이"]')
  })
  await page.reload()

  await page.locator('aside [data-word="보다"]').first().click()
  const detail = page.getByTestId('detail')
  const again = detail.getByRole('button', { name: /^又忘了/ })
  await expect(again).toHaveText('又忘了')
  await again.click()
  await again.click()
  await expect(again).toHaveText('忘了 2 次')
  // One tap too many can be taken back for a moment, and the star stays.
  const undo = detail.getByRole('button', { name: '復原' })
  await expect(undo).toBeHidden({ timeout: 8000 })
  await again.click()
  await expect(detail.getByRole('status')).toContainText('第 3 次')
  await undo.click()
  await expect(again).toHaveText('忘了 2 次')
  await expect(
    detail.getByRole('button', { name: '加上星號' }),
  ).toHaveAttribute('aria-pressed', 'true')

  // Connected later, the times of both devices add up.
  await page.evaluate(() => localStorage.setItem('haru-stars-token', 'key'))
  await page.goto('/stars')
  const rows = page.locator('li')
  await expect(rows.filter({ hasText: '보다' })).toContainText('忘了 3 次')
  const sent = Object.values(synced[0]['forgotten-words'])
  expect(sent.filter((at) => at > 0)).toHaveLength(2)

  // The word that was forgotten most is on top.
  await expect(rows.first()).toContainText('고양이')
  const order = page.getByRole('combobox', { name: '排序' })
  await order.selectOption({ label: '依忘記次數' })
  await expect(rows.first()).toContainText('보다')
  await page.getByRole('button', { name: /^文法/ }).click()
  await expect(order.getByRole('option')).toHaveCount(5)
  await page.getByRole('button', { name: /^難句/ }).click()
  await expect(order.getByRole('option')).toHaveCount(2)
})

test('grammar that was forgotten again is counted apart from words', async ({
  page,
}) => {
  await page.goto('/v/abcdefghijk/study')
  await page.evaluate(() => {
    localStorage.setItem('starred-grammar', '["-아/어버리다"]')
  })
  await page.reload()
  await page.getByRole('button', { name: /^文法/ }).click()
  const again = page.getByRole('button', { name: /^又忘了/ })
  await again.click()
  await again.click()
  await expect(again).toHaveText('忘了 2 次')

  await page.goto('/stars')
  await expect(page.locator('li').first()).toContainText('忘了 2 次')
  const kept = await page.evaluate(() => [
    localStorage.getItem('forgotten-grammar'),
    localStorage.getItem('forgotten-words'),
  ])
  expect(kept[0]).toContain('-아/어버리다|')
  expect(kept[1]).toBeNull()
})

test('videos are sorted into folders', async ({ page }) => {
  const videos = [
    { ...META, folder: '' },
    { ...META, id: 'bbbbbbbbbbb', title: '여행 이야기', folder: '旅遊' },
  ]
  await page.route('**/api/videos', (route) => route.fulfill({ json: videos }))
  await page.route('**/api/videos/*/folder', (route) => {
    videos[0].folder = route.request().postDataJSON().folder
    return route.fulfill({ json: videos[0] })
  })
  await page.route('**/api/folders/rename', (route) => {
    const { folder, name } = route.request().postDataJSON()
    for (const video of videos) {
      video.folder = video.folder === folder ? name : video.folder
    }
    return route.fulfill({ json: { moved: 1 } })
  })
  await page.goto('/')
  const bar = page.getByRole('group', { name: '資料夾' })

  await bar.getByRole('button', { name: '旅遊 1' }).click()
  await expect(page.getByText('여행 이야기')).toBeVisible()
  await expect(page.getByText('테스트 팟캐스트')).toBeHidden()

  // The filter survives a visit to a video.
  await page.getByRole('link', { name: '先學習' }).click()
  await page.goBack()
  await expect(page.getByText('테스트 팟캐스트')).toBeHidden()

  await bar.getByRole('button', { name: /^全部/ }).click()
  page.once('dialog', (dialog) => dialog.accept('Vlog'))
  await page
    .getByRole('listitem')
    .filter({ hasText: '테스트 팟캐스트' })
    .getByLabel('資料夾')
    .selectOption({ label: '＋ 新資料夾…' })
  await bar.getByRole('button', { name: 'Vlog 1' }).click()

  page.once('dialog', (dialog) => dialog.accept('日常'))
  await page.getByRole('button', { name: '重新命名資料夾' }).click()
  await expect(bar.getByRole('button', { name: '日常 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: '移除資料夾' }).click()
  await expect(bar.getByRole('button', { name: '未分類 1' })).toBeVisible()
})

test('several videos go into a new folder at once', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const videos = ['a', 'b', 'c'].map((name) => ({
    ...META,
    id: name.repeat(11),
    title: `영상 ${name}`,
    folder: '',
  }))
  await page.route('**/api/videos', (route) => route.fulfill({ json: videos }))
  await page.route('**/api/videos/*/folder', (route) => {
    const id = route.request().url().split('/').at(-2)
    const video = videos.find((item) => item.id === id)!
    video.folder = route.request().postDataJSON().folder
    return route.fulfill({ json: video })
  })
  await page.goto('/')

  // The sidebar is there before the first folder, beside the videos.
  const nav = page.getByRole('group', { name: '資料夾' })
  const list = page.getByRole('heading', { name: '我的影片' })
  const navBox = (await nav.boundingBox())!
  expect(navBox.x + navBox.width).toBeLessThan((await list.boundingBox())!.x)

  await nav.getByRole('button', { name: '新資料夾' }).click()
  const dialog = page.getByRole('dialog')
  const save = dialog.getByRole('button', { name: /勾選影片|放入/ })
  await dialog.getByLabel('資料夾名稱').fill('  aespa ')
  await expect(save).toBeDisabled()
  await dialog.getByLabel('영상 a').check()
  await dialog.getByLabel('영상 c').check()
  await save.click()

  await expect(dialog).toBeHidden()
  await expect(nav.getByRole('button', { name: 'aespa 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('link', { name: '영상 b' })).toBeHidden()

  // An open folder offers only the videos that it does not have.
  await page.getByRole('button', { name: '加入影片' }).click()
  await expect(dialog.getByRole('checkbox')).toHaveCount(1)
  await dialog.getByLabel('영상 b').check()
  await save.click()
  await expect(nav.getByRole('button', { name: 'aespa 3' })).toBeVisible()
  await expect(nav.getByRole('button', { name: /未分類/ })).toBeHidden()
})

test('a video is dragged into a folder', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const videos = ['a', 'b'].map((name) => ({
    ...META,
    id: name.repeat(11),
    title: `영상 ${name}`,
    folder: name === 'b' ? 'aespa' : '',
  }))
  await page.route('**/api/videos', (route) => route.fulfill({ json: videos }))
  await page.route('**/api/videos/*/folder', (route) => {
    const id = route.request().url().split('/').at(-2)
    const video = videos.find((item) => item.id === id)!
    video.folder = route.request().postDataJSON().folder
    return route.fulfill({ json: video })
  })
  await page.goto('/')
  const nav = page.getByRole('group', { name: '資料夾' })
  const folder = (name: string) => nav.getByRole('button', { name })
  const card = (name: string) =>
    page.getByRole('listitem').filter({ hasText: name })

  // The title is a link, and must drag the card and not its address.
  await card('영상 a').getByRole('link', { name: '영상 a' }).dragTo(folder('aespa'))
  await expect(folder('aespa 2')).toBeVisible()
  await expect(page).toHaveURL('/')

  // Back out of a folder: 未分類 appears for the drag though it is empty.
  await expect(folder('未分類')).toBeHidden()
  await card('영상 a').hover({ position: { x: 5, y: 5 } })
  await page.mouse.down()
  await page.mouse.move(600, 500, { steps: 3 })
  await folder('未分類').hover()
  await folder('未分類').hover()
  await page.mouse.up()
  await expect(folder('aespa 1')).toBeVisible()
  await expect(folder('未分類 1')).toBeVisible()

  await card('영상 b').dragTo(folder('新資料夾'))
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('영상 b')).toBeChecked()
  await expect(dialog.getByLabel('영상 a')).not.toBeChecked()
  await dialog.getByLabel('資料夾名稱').fill('旅遊')
  await dialog.getByRole('button', { name: '放入 1 部影片' }).click()
  await expect(folder('旅遊 1')).toBeVisible()
})

test('a queued video can be cancelled', async ({ page }) => {
  const queued = { ...META, status: 'queued', stage: 'queued' }
  let videos = [queued]
  await page.route('**/api/videos', (route) => route.fulfill({ json: videos }))
  await page.route('**/api/videos/abcdefghijk', (route) => {
    if (route.request().method() === 'DELETE') {
      videos = []
      return route.fulfill({ status: 204 })
    }
    return route.fulfill({ json: queued })
  })
  const questions: string[] = []
  page.on('dialog', (dialog) => {
    questions.push(dialog.message())
    return questions.length === 1 ? dialog.dismiss() : dialog.accept()
  })

  await page.goto('/')
  const cancel = page.getByRole('button', { name: '取消分析' })
  await cancel.click()
  await expect(cancel).toBeVisible()
  expect(videos).toHaveLength(1)
  await cancel.click()
  await expect(page.getByText('還沒有影片')).toBeVisible()
  expect(questions[0]).toContain('不要分析')

  videos = [queued]
  await page.goto('/v/abcdefghijk')
  await cancel.click()
  await expect(page.getByText('還沒有影片')).toBeVisible()
  await expect(page).toHaveURL('/')
})

test('the library offers to go on with the last video', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('last-video', 'abcdefghijk')
    localStorage.setItem('position:abcdefghijk', '30')
  })
  await page.goto('/')
  await expect(page.getByText('接續上次')).toBeVisible()
  await page.getByRole('link', { name: /繼續看/ }).click()
  await expect(page).toHaveURL(/\/v\/abcdefghijk\/watch$/)
})

test('the sync button exchanges videos and reports what came', async ({
  page,
}) => {
  let synced = 0
  await page.route('**/api/sync', (route) => {
    synced += 1
    return route.fulfill({
      json: { pulled: 1, pushed: 0, added: 1, removed: 0 },
    })
  })
  await page.goto('/')

  await page.getByRole('button', { name: '⇅ 同步' }).click()

  await expect(page.getByRole('status')).toHaveText(
    '同步完成：新增 1 部影片。',
  )
  expect(synced).toBe(1)
})

test('a playlist brings videos from the phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  let inbox = { ...INBOX }
  let checks = 0
  await page.route('**/api/inbox', (route) => {
    const request = route.request()
    if (request.method() === 'PUT') {
      const { url } = request.postDataJSON() as { url: string }
      if (!url.includes('list=PL')) {
        return route.fulfill({
          status: 400,
          json: { detail: '請貼上播放清單的連結。', code: 'error' },
        })
      }
      inbox = { ...INBOX, playlist: 'PL1', title: '韓文', waiting: 2 }
    } else if (request.method() === 'DELETE') {
      inbox = { ...INBOX }
    }
    return route.fulfill({ json: inbox })
  })
  await page.route('**/api/inbox/check', (route) => {
    checks += 1
    inbox = {
      ...inbox,
      waiting: 0,
      checked_at: 1_766_600_000,
      videos: [
        {
          id: 'x',
          title: '막힌 영상',
          url: 'https://youtu.be/x',
          state: 'skipped',
          error: '不能嵌入',
        },
        {
          id: 'y',
          title: '실패한 영상',
          url: 'https://youtu.be/y',
          state: 'failed',
          error: '額度用完',
        },
        {
          id: 'z',
          title: '끝난 영상',
          url: 'https://youtu.be/z',
          state: 'ready',
          error: '',
        },
      ],
    }
    return route.fulfill({ json: inbox })
  })

  await page.goto('/')
  await page.getByText('從手機加影片').click()
  const field = page.getByLabel('播放清單連結')
  await field.fill('https://youtu.be/abcdefghijk')
  await page.getByRole('button', { name: '連接' }).click()
  await expect(page.getByRole('alert')).toHaveText('請貼上播放清單的連結。')

  await field.fill('https://youtube.com/playlist?list=PL1')
  await page.getByRole('button', { name: '連接' }).click()
  await expect(page.getByRole('status')).toContainText('還有 2 部')
  await page.getByRole('button', { name: '立即檢查' }).click()
  await expect(page.getByRole('link', { name: '막힌 영상' })).toBeVisible()
  expect(checks).toBe(1)
  await expect(page.getByText('清單裡有 3 部影片')).toBeVisible()

  await expect(page.getByRole('status')).toHaveText(
    '有 1 部分析失敗，不會自動重試。',
  )

  // The failed one says why, and can be asked for again.
  const submitted: string[] = []
  await page.route('**/api/videos', (route) => {
    if (route.request().method() !== 'POST') {
      return route.fallback()
    }
    submitted.push((route.request().postDataJSON() as { url: string }).url)
    inbox = { ...inbox, videos: [] }
    return route.fulfill({ json: { ...META, id: 'y', status: 'queued' } })
  })
  await page.screenshot({ path: 'test-results/inbox.png', fullPage: true })
  await page.getByRole('button', { name: '重新分析' }).click()
  await expect(page.getByRole('link', { name: '실패한 영상' })).toBeHidden()
  expect(submitted).toEqual(['https://youtu.be/y'])
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBe(375)

  await page.getByRole('button', { name: '停止使用這個清單' }).click()
  await expect(field).toBeVisible()
})

test('study mode filters vocabulary and lists grammar', async ({ page }) => {
  await page.goto('/v/abcdefghijk/study')

  await page.getByRole('switch', { name: /2級/ }).click()
  await expect(page.getByText('用眼睛看的最基本說法。')).toBeVisible()
  await expect(page.getByText('指家貓，也可以泛指貓科動物。')).toBeHidden()

  await page.getByRole('button', { name: /^文法/ }).click()
  await expect(page.getByText('動詞語幹＋아/어 버리다')).toBeVisible()
  await expect(page.locator('mark')).toHaveText('봐 버렸어요')
})

test('watch mode explains a word picked from a sentence', async ({ page }) => {
  await page.goto('/v/abcdefghijk/watch')

  await page.locator('aside [data-word="보다"]').first().click()

  const detail = page.getByTestId('detail')
  await expect(detail.getByText('[보다]')).toBeVisible()
  await expect(detail.getByText('영화를 봐요.')).toBeVisible()

  // Nothing of the card is under the close button.
  const close = (await detail
    .getByRole('button', { name: '關閉' })
    .boundingBox())!
  for (const button of await detail.getByRole('button').all()) {
    const box = (await button.boundingBox())!
    if (box.x !== close.x || box.y !== close.y) {
      expect(
        box.x + box.width <= close.x || box.y >= close.y + close.height,
      ).toBe(true)
    }
  }

  await page.getByRole('button', { name: /-아\/어 버리다/ }).click()
  await expect(detail.getByText('動詞語幹＋아/어 버리다')).toBeVisible()
})

test('a transcript sentence can be copied or asked about', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/v/abcdefghijk/study')
  await page.getByRole('button', { name: '逐字稿', exact: true }).click()

  const row = page.getByRole('listitem').filter({ hasText: '我喜歡貓。' })
  await row.getByRole('button', { name: '複製韓文句子' }).click()
  await expect(row.getByRole('status')).toHaveText('已複製')
  const copied = () => page.evaluate(() => navigator.clipboard.readText())
  expect(await copied()).toBe('고양이를 좋아해요.')

  // Plain http on the home network has no clipboard API.
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await page.evaluate(() =>
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      configurable: true,
      get: () => undefined,
    }),
  )
  const other = page.getByRole('listitem').filter({ hasText: '不小心看到貓了。' })
  await other.getByRole('button', { name: '複製韓文句子' }).click()
  await expect(other.getByRole('status')).toHaveText('已複製')
  await page.reload()
  expect(await copied()).toBe('고양이를 봐 버렸어요.')

  await page.goto('/v/abcdefghijk/watch')
  const ask = page.getByRole('link', { name: '用 ChatGPT 問這一句' })
  await expect(ask).toHaveAttribute('target', '_blank')
  const url = new URL((await ask.getAttribute('href'))!)
  expect(url.origin).toBe('https://chatgpt.com')
  expect(url.searchParams.get('prompt')).toContain('고양이를 봐 버렸어요.')
})

test('words and example sentences can be read aloud', async ({ page }) => {
  await page.addInitScript(() => {
    const spoken: { text: string; lang: string }[] = []
    Object.assign(window, { spoken })
    Object.defineProperty(window.speechSynthesis, 'speak', {
      value: (utterance: SpeechSynthesisUtterance) =>
        spoken.push({ text: utterance.text, lang: utterance.lang }),
    })
  })
  await page.goto('/v/abcdefghijk/study')

  const card = page.getByRole('listitem').filter({ hasText: '用眼睛看' })
  await card.getByRole('button', { name: '朗讀單字' }).click()
  await card.getByRole('button', { name: '朗讀例句' }).click()

  await page.getByRole('button', { name: /^文法/ }).click()
  await page.getByRole('button', { name: '朗讀例句' }).click()

  // Speaking waits for the voices to load, which can take a second.
  await expect.poll(() => page.evaluate('window.spoken')).toEqual([
    { text: '보다', lang: 'ko-KR' },
    { text: '영화를 봐요.', lang: 'ko-KR' },
    { text: '지갑을 잊어버렸어요.', lang: 'ko-KR' },
  ])
})

// A stand-in for the YouTube API that records where the app seeks.
const FAKE_YOUTUBE_API = `
  window.seeks = []
  class Player {
    constructor(element, options) {
      window.startAt = options.playerVars.start
      this.events = options.events
      setTimeout(() => {
        options.events.onReady()
        window.playerReady = true
      })
    }
    getCurrentTime() { return window.seeks.at(-1) ?? 0 }
    getPlayerState() { return 2 }
    seekTo(seconds) { window.seeks.push(seconds) }
    playVideo() { this.events.onStateChange({ data: 1 }) }
    pauseVideo() {}
    destroy() {}
  }
  window.YT = { Player }
  window.onYouTubeIframeAPIReady()
`

test('A, S and D move between sentences', async ({ page }) => {
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE_API }),
  )
  await page.goto('/v/abcdefghijk/watch')
  // Until the player is ready there is nothing to seek.
  await page.waitForFunction('window.playerReady')
  const sentence = page.locator('aside')
  await expect(sentence.getByText('不小心看到貓了。')).toBeVisible()

  await page.keyboard.press('d')
  await expect(sentence.getByText('我喜歡貓。')).toBeVisible()
  await page.keyboard.press('s')
  await page.keyboard.press('a')
  await expect(sentence.getByText('不小心看到貓了。')).toBeVisible()

  expect(await page.evaluate('window.seeks')).toEqual([3, 3, 0])
})

test('listen first hides each sentence until it is revealed', async ({
  page,
}) => {
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
        window.time = 0
        window.pauses = 0
        window.reads = 0
        class Player {
          constructor(element, options) {
            this.events = options.events
            this.state = 2
            setTimeout(() => {
              options.events.onReady()
              window.playerReady = true
            })
          }
          set(state) { this.state = state; this.events.onStateChange({ data: state }) }
          getCurrentTime() { window.reads += 1; return window.time }
          getPlayerState() { return this.state }
          seekTo(seconds) { window.time = seconds }
          playVideo() { this.set(1) }
          setPlaybackRate(rate) { window.rate = rate }
          pauseVideo() { window.pauses += 1; this.set(2) }
          destroy() {}
        }
        window.YT = { Player }
        window.onYouTubeIframeAPIReady()
      `,
    }),
  )
  await page.goto('/v/abcdefghijk/watch')
  await page.waitForFunction('window.playerReady')
  const panel = page.locator('aside')

  await page.getByLabel('播放速度').selectOption('0.75 倍速')
  expect(await page.evaluate('window.rate')).toBe(0.75)

  await page.getByRole('switch', { name: '先聽再看' }).click()
  // The Chinese stays while its switch is on. Only the Korean is hidden.
  await expect(panel.getByText('不小心看到貓了。')).toBeVisible()
  await expect(panel.locator('[data-word]')).toHaveCount(0)
  await page.evaluate('window.time = 1')
  await page.getByRole('button', { name: '播放', exact: true }).click()
  await expect(page.getByTestId('subtitle')).toHaveText('不小心看到貓了。')
  await page.getByRole('button', { name: '暫停', exact: true }).click()
  await page.evaluate('window.time = 0; window.pauses = 0')

  await page.getByRole('switch', { name: '中文字幕' }).click()
  await expect(panel.getByText('不小心看到貓了。')).toBeHidden()
  await expect(panel.locator('[data-word]')).toHaveCount(0)

  await page.getByRole('button', { name: '播放', exact: true }).click()
  await page.evaluate('window.time = 1; window.reads = 0')
  await page.waitForFunction('window.reads > 0')
  await expect(page.getByTestId('subtitle')).toBeHidden()
  // It stops at the end of the sentence, still hidden.
  await page.evaluate('window.time = 3.1')
  await expect.poll(() => page.evaluate('window.pauses')).toBe(1)
  await expect(panel.getByText('我喜歡貓。')).toBeHidden()

  await panel.getByRole('button', { name: '揭曉這一句' }).click()
  await expect(panel.getByText('不小心看到貓了。')).toBeVisible()
  await expect(panel.locator('[data-word]').first()).toBeVisible()
  await expect(page.getByTestId('subtitle')).toBeVisible()

  // The next sentence is hidden again, also after a reload.
  await page.keyboard.press('d')
  await expect(panel.getByRole('button', { name: '揭曉這一句' })).toBeVisible()
  await page.keyboard.press('w')
  await expect(panel.getByText('我喜歡貓。')).toBeVisible()
  await page.reload()
  await expect.poll(() => page.evaluate('window.rate')).toBe(0.75)
  await expect(panel.getByRole('button', { name: '揭曉這一句' })).toBeVisible()

  await page.getByRole('switch', { name: '先聽再看' }).click()
  await expect(panel.locator('[data-word]').first()).toBeVisible()
})

test('only the hard sentences play', async ({ page }) => {
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
        window.time = 0
        window.seeks = []
        class Player {
          constructor(element, options) {
            this.events = options.events
            this.state = 2
            setTimeout(() => {
              options.events.onReady()
              window.playerReady = true
            })
          }
          set(state) { this.state = state; this.events.onStateChange({ data: state }) }
          getCurrentTime() { return window.time }
          getPlayerState() { return this.state }
          // Like YouTube: it arrives later, and a little early.
          seekTo(seconds) {
            window.seeks.push(seconds)
            setTimeout(() => { window.time = seconds - 0.2 }, 300)
          }
          playVideo() { this.set(1) }
          pauseVideo() { this.set(2) }
          setPlaybackRate() {}
          destroy() {}
        }
        window.YT = { Player }
        window.onYouTubeIframeAPIReady()
      `,
    }),
  )
  await page.goto('/v/abcdefghijk/watch')
  await page.waitForFunction('window.playerReady')
  const panel = page.locator('aside')
  await expect(page.getByRole('switch', { name: /只聽難句/ })).toBeHidden()

  // Star the second sentence, then play from the first.
  await page.keyboard.press('d')
  await page.waitForFunction('window.time > 2')
  await page.evaluate('window.time = 3.5')
  await expect(panel.getByText('我喜歡貓。')).toBeVisible()
  await panel.getByRole('button', { name: '加入難句' }).click()
  await panel.getByRole('button', { name: '難句 1' }).click()
  await expect(panel.getByText('我喜歡貓。')).toBeVisible()
  await expect(panel.getByText('不小心看到貓了。')).toBeHidden()

  await page.evaluate('window.time = 1; window.seeks = []')
  await page.getByRole('switch', { name: '只聽難句 1' }).click()
  await expect.poll(() => page.evaluate('window.seeks')).toEqual([3])
  // It stays in the sentence, also when the player lands early.
  await page.waitForTimeout(700)
  expect(await page.evaluate('window.seeks')).toEqual([3])
  await page.evaluate('window.time = 4')
  await page.waitForTimeout(300)
  expect(await page.evaluate('window.seeks')).toEqual([3])
  // At its end the list starts over.
  await page.evaluate('window.time = 6.4')
  await expect.poll(() => page.evaluate('window.seeks')).toEqual([3, 3])

  // With a pause after each sentence it jumps only when playback resumes.
  await page.waitForFunction('window.time < 3')
  await page.keyboard.press('p')
  await page.evaluate('window.time = 4')
  await page.waitForTimeout(300)
  await page.evaluate('window.time = 6.4')
  const play = page.getByRole('button', { name: '播放', exact: true })
  await expect(play).toBeVisible()
  await page.waitForTimeout(300)
  expect(await page.evaluate('window.seeks')).toEqual([3, 3])
  await play.click()
  await expect.poll(() => page.evaluate('window.seeks')).toEqual([3, 3, 3])

  await page.reload()
  await expect(page.getByRole('switch', { name: '只聽難句 1' })).toBeVisible()
})

test('the hard sentences of all videos are on one page and sync', async ({
  page,
}) => {
  const second = { ...META, id: 'bbbbbbbbbbb', title: '여행 이야기' }
  await page.route('**/api/videos', (route) =>
    route.fulfill({ json: [META, second] }),
  )
  await page.route('**/api/videos/bbbbbbbbbbb', (route) =>
    route.fulfill({ json: { ...VIDEO, ...second } }),
  )
  // The account has the hard sentence of another device.
  const synced: Record<string, Record<string, number>>[] = []
  await page.route('**/.netlify/functions/podcast-stars**', (route) => {
    if (route.request().method() === 'POST') {
      synced.push(route.request().postDataJSON().lists)
    }
    return route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      },
      json: { lists: { 'starred-sentences': { 'bbbbbbbbbbb|0': 5 } } },
    })
  })
  // Stars of the version that kept them for each video, one without its text.
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.setItem('stars:abcdefghijk', '["3","99.5"]')
    localStorage.setItem('haru-stars-token', 'key')
  })

  await page.goto('/v/abcdefghijk/watch')
  const panel = page.locator('aside')
  await panel.getByRole('button', { name: '難句 1' }).click()
  await panel.getByRole('link', { name: '所有影片的難句' }).click()

  await expect(page.getByRole('button', { name: '難句 3' })).toBeVisible()
  const mine = page
    .locator('section.rounded-2xl')
    .filter({ hasText: '테스트 팟캐스트' })
  const other = page
    .locator('section.rounded-2xl')
    .filter({ hasText: '여행 이야기' })
  await expect(mine.getByText('我喜歡貓。')).toBeVisible()
  await expect(mine.getByText('對不到原本的句子')).toBeVisible()
  await expect(other.getByText('不小心看到貓了。')).toBeVisible()
  expect(Object.keys(synced[0]['starred-sentences']).sort()).toEqual([
    'abcdefghijk|3',
    'abcdefghijk|99.5',
  ])

  // A removed one can be put back until the page is left.
  const star = mine.getByRole('button', { name: '加入難句' }).first()
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await expect
    .poll(() => synced.at(-1)!['starred-sentences']['abcdefghijk|3'])
    .toBeLessThan(0)
  await page.reload()
  await expect(page.getByRole('button', { name: '難句 2' })).toBeVisible()
  await expect(page.getByText('我喜歡貓。')).toBeHidden()

  await other.getByRole('link', { name: '▶ 0:00' }).click()
  await expect(page).toHaveURL(/\/v\/bbbbbbbbbbb\/watch/)
})

test('a reload resumes the video where it stopped', async ({ page }) => {
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE_API }),
  )
  await page.goto('/v/abcdefghijk/watch')
  await page.waitForFunction('window.playerReady')
  expect(await page.evaluate('window.startAt')).toBe(0)

  await page.keyboard.press('d')
  const sentence = page.locator('aside')
  await expect(sentence.getByText('我喜歡貓。')).toBeVisible()
  await page.reload()
  await page.waitForFunction('window.playerReady')

  expect(await page.evaluate('window.startAt')).toBe(3)
  await expect(sentence.getByText('我喜歡貓。')).toBeVisible()
})

test('the video can be resized and keeps its size', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 })
  await page.goto('/v/abcdefghijk/watch')
  const video = page.getByTestId('video-column')
  const handle = page.getByRole('separator')
  const width = async () => (await video.boundingBox())!.width

  const handleBox = (await handle.boundingBox())!
  await page.mouse.move(handleBox.x + 4, handleBox.y + 50)
  await page.mouse.down()
  await page.mouse.move(600, handleBox.y + 50, { steps: 5 })
  await page.mouse.up()

  const resized = await width()
  expect(resized).toBeGreaterThan(550)
  expect(resized).toBeLessThan(620)

  await page.reload()
  expect(await width()).toBe(resized)

  await handle.dblclick()
  expect(await width()).toBeGreaterThan(resized + 100)
})

test('a study sentence links to that moment in watch mode', async ({
  page,
}) => {
  await page.goto('/v/abcdefghijk/study')

  await page.getByRole('button', { name: /我喜歡貓。/ }).click()

  await expect(page.locator('aside').getByText('我喜歡貓。')).toBeVisible()
  // The request is used once, so that a reload resumes and does not jump
  // back to this sentence.
  await expect(page).toHaveURL(/\/v\/abcdefghijk\/watch$/)
})

for (const [size, viewport] of [
  ['a computer', { width: 1280, height: 720 }],
  ['a phone', { width: 375, height: 667 }],
] as const) {
  test(`watch mode leads back to the place in the list on ${size}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    const other = { ...META, id: 'bbbbbbbbbbb', title: '여행 이야기' }
    const vocabulary = Array.from({ length: 150 }, (_, index) => ({
      ...VIDEO.vocabulary[index % 2],
      id: `단어${index}`,
      word: `단어${index}`,
      level: index % 10 ? '2級' : '1級',
    }))
    await page.route('**/api/videos', (route) =>
      route.fulfill({ json: [META, other] }),
    )
    for (const meta of [META, other]) {
      await page.route(`**/api/videos/${meta.id}`, (route) =>
        route.fulfill({ json: { ...VIDEO, ...meta, vocabulary } }),
      )
    }

    await page.goto('/v/abcdefghijk/study')
    await page.getByRole('searchbox', { name: '搜尋' }).fill('단어')
    await page.getByRole('switch', { name: /^2級/ }).click()
    await page.getByRole('button', { name: /^顯示更多/ }).click()
    const card = page
      .locator('li.rounded-2xl')
      .filter({ has: page.getByText('단어99', { exact: true }) })
    await expect(card.getByText('其他 1 部影片也有出現')).toBeVisible()
    await card.evaluate((element) => element.scrollIntoView())
    const top = () =>
      card.evaluate((element) => element.getBoundingClientRect().top)
    const back = page.getByRole('link', { name: '回到剛才的位置' })
    const expectSamePlace = async () => {
      await expect(page).toHaveURL(/\/v\/abcdefghijk\/study$/)
      await expect(card.getByText('其他 1 部影片也有出現')).toBeVisible()
      await expect.poll(async () => Math.abs(await top())).toBeLessThan(5)
      await expect(page.getByRole('searchbox')).toHaveValue('단어')
      await expect(
        page.getByRole('switch', { name: /^2級/ }),
      ).toHaveAttribute('aria-checked', 'true')
    }
    await expectSamePlace()

    await card.getByTitle('從這一句開始播放').first().click()
    await expect(page).toHaveURL(/\/v\/abcdefghijk\/watch$/)
    await expect(back).toBeInViewport()
    await page.reload()
    await back.click()
    await expectSamePlace()

    await card.getByTitle('從這一句開始播放').first().click()
    await expect(page).toHaveURL(/\/watch$/)
    await page.goBack()
    await expectSamePlace()

    await card.getByText('其他 1 部影片也有出現').click()
    await card.getByRole('link', { name: /여행 이야기/ }).click()
    await expect(page).toHaveURL(/\/v\/bbbbbbbbbbb\/watch$/)
    await back.click()
    await expectSamePlace()

    // Opened from the list of videos, study mode starts anew.
    await page.getByRole('link', { name: '我的影片' }).click()
    await page.getByRole('link', { name: '先學習' }).first().click()
    await expect(page.getByRole('searchbox')).toHaveValue('')
    await page.getByRole('link', { name: '邊看邊學' }).click()
    await expect(back).toBeHidden()
  })
}

test('a video that cannot be embedded can be downloaded instead', async ({
  page,
}) => {
  const requests: { url: string; download: boolean }[] = []
  await page.route('**/api/videos', (route) => {
    if (route.request().method() !== 'POST') {
      return route.fulfill({ json: [] })
    }
    const body = route.request().postDataJSON()
    requests.push(body)
    if (body.download) {
      return route.fulfill({ json: META })
    }
    return route.fulfill({
      status: 400,
      json: { detail: '這部影片不允許在其他網站播放。', code: 'not_embeddable' },
    })
  })
  await page.goto('/')

  await page.getByLabel('YouTube 影片連結').fill(META.url)
  await page.getByRole('button', { name: '開始分析' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    '這部影片不允許在其他網站播放。',
  )
  await page.getByRole('button', { name: '下載影片到本機' }).click()

  await expect(page).toHaveURL(/\/v\/abcdefghijk/)
  expect(requests).toEqual([
    { url: META.url, download: false },
    { url: META.url, download: true },
  ])
})

// Bundled Chromium has no H.264 decoder, so the stand-in file is WebM.
async function mockVideoFile(page: Page) {
  await page.route('**/api/videos/abcdefghijk/file', (route) =>
    route.fulfill({
      contentType: 'video/webm',
      path: fileURLToPath(new URL('fixtures/tiny.webm', import.meta.url)),
    }),
  )
}

test('a downloaded video plays from the local file', async ({ page }) => {
  await page.route('**/api/videos/abcdefghijk', (route) =>
    route.fulfill({ json: { ...VIDEO, local_video: true } }),
  )
  await mockVideoFile(page)
  await page.goto('/v/abcdefghijk/watch')
  const player = page.getByTestId('player').locator('video')
  await expect(player).toHaveAttribute('src', '/api/videos/abcdefghijk/file')
  await expect(page.getByTestId('player').locator('iframe')).toHaveCount(0)
  await expect
    .poll(() => player.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThan(0)

  await page.keyboard.press('d')

  // The shortcuts and the subtitles follow the file as they follow YouTube.
  await expect(page.locator('aside').getByText('我喜歡貓。')).toBeVisible()
  await expect(page.getByTestId('subtitle')).toContainText('我喜歡貓。')
  expect(
    await player.evaluate((v: HTMLVideoElement) => v.currentTime),
  ).toBeGreaterThanOrEqual(3)

  await page.getByRole('button', { name: '暫停', exact: true }).click()
  await expect(page.getByRole('button', { name: '播放', exact: true })).toBeVisible()
  expect(await player.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true)
  await page.getByRole('button', { name: '播放', exact: true }).click()
  await expect(page.getByRole('button', { name: '暫停', exact: true })).toBeVisible()
})

const BLOCKED_YOUTUBE_API = `
  class Player {
    constructor(element, options) {
      setTimeout(() => options.events.onError({ data: 150 }))
    }
    destroy() {}
  }
  window.YT = { Player }
  window.onYouTubeIframeAPIReady()
`

test('a blocked player offers the download and then plays the file', async ({
  page,
}) => {
  let downloaded = false
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: BLOCKED_YOUTUBE_API,
    }),
  )
  await page.route('**/api/videos/abcdefghijk', (route) =>
    route.fulfill({ json: { ...VIDEO, local_video: downloaded } }),
  )
  await page.route('**/api/videos/abcdefghijk/download', (route) => {
    downloaded = true
    return route.fulfill({
      json: { ...META, video_download: 'running', video_progress: 0 },
    })
  })
  await mockVideoFile(page)
  await page.goto('/v/abcdefghijk/watch')

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('不允許在 YouTube 以外的網站播放')
  await alert.getByRole('button', { name: '下載影片到本機' }).click()

  await expect(page.getByTestId('player').locator('video')).toBeVisible()
  await expect(alert).toBeHidden()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true })

  test('no page is wider than the screen', async ({ page }) => {
    // An e-mail address has no place to break a line.
    const address = 'averyveryverylongname@averyveryverylongdomain.example'
    const segments = [
      {
        ...VIDEO.segments[0],
        ko: `${address}까지`,
        zh: address,
        tokens: [{ s: address }, { s: '까지' }, VIDEO.segments[0].tokens[0]],
      },
      VIDEO.segments[1],
    ]
    await page.route('**/api/videos/abcdefghijk', (route) =>
      route.fulfill({ json: { ...VIDEO, segments } }),
    )
    const overflow = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      )

    await page.goto('/')
    await expect(page.getByRole('link', { name: '先學習' })).toBeVisible()
    expect(await overflow()).toBe(0)

    await page.goto('/v/abcdefghijk/study')
    for (const tab of [/^單字/, /^文法/, '逐字稿']) {
      await page.getByRole('button', { name: tab, exact: true }).click()
      expect(await overflow()).toBe(0)
    }

    await page.goto('/v/abcdefghijk/watch')
    await expect(page.getByTestId('player')).toBeVisible()
    expect(await overflow()).toBe(0)
    await page.getByRole('button', { name: '逐字稿', exact: true }).click()
    expect(await overflow()).toBe(0)
  })

  test('a word in the study transcript opens a sheet', async ({ page }) => {
    await page.goto('/v/abcdefghijk/study')
    await page.getByRole('button', { name: '逐字稿', exact: true }).click()

    const sheet = page.locator('aside')
    await expect(sheet).toBeHidden()

    await page.locator('[data-word="고양이"]').first().click()
    await expect(sheet.getByText('指家貓，也可以泛指貓科動物。')).toBeVisible()
    await expect(sheet).toBeInViewport()

    // Another word must not inherit how far the sheet was scrolled.
    const body = sheet.locator('div').first()
    await page.setViewportSize({ width: 390, height: 300 })
    await body.evaluate((element) => element.scrollTo(0, 500))
    expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    await page.locator('[data-word="보다"]').first().click()
    await expect(sheet.getByText('用眼睛看的最基本說法。')).toBeVisible()
    expect(
      await sheet.locator('div').first().evaluate((element) => element.scrollTop),
    ).toBe(0)

    await sheet.getByRole('button', { name: '關閉' }).click()
    await expect(sheet).toBeHidden()
  })

  test('the player controls stay under the thumb', async ({ page }) => {
    await page.goto('/v/abcdefghijk/watch')
    await page.mouse.wheel(0, 400)
    const controls = page.getByRole('group', { name: '播放控制' })
    for (const button of await controls.getByRole('button').all()) {
      const box = (await button.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.y + box.height).toBeLessThanOrEqual(664)
      expect(box.x + box.width).toBeLessThanOrEqual(390)
    }
  })

  test('the video stays in view while the page scrolls', async ({ page }) => {
    await page.goto('/v/abcdefghijk/watch')

    await page.locator('aside [data-word="보다"]').first().click()
    await page.getByTestId('detail').scrollIntoViewIfNeeded()
    await page.mouse.wheel(0, 400)

    await expect(page.getByTestId('player')).toBeInViewport({ ratio: 0.9 })
  })
})

test('keeps the stars the same on two devices through Haru', async ({
  browser,
}) => {
  // Haru confirms at once, and its storage keeps the latest change.
  const kept: Record<string, Record<string, number>> = {}
  let online = true
  const open = async () => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await mockBackend(page)
    await page.route('https://haruharukorean.netlify.app/', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<script>
          const { back, state } = JSON.parse(
            decodeURIComponent(location.hash.slice(9)))
          location.href = back + '#haru-stars=key.' + state
        </script>`,
      }),
    )
    await page.route('**/.netlify/functions/podcast-stars**', (route) => {
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      }
      if (!online) {
        return route.abort()
      }
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers })
      }
      const { lists } = route.request().postDataJSON() ?? { lists: {} }
      for (const [name, items] of Object.entries<Record<string, number>>(
        lists,
      )) {
        kept[name] ??= {}
        for (const [id, at] of Object.entries(items)) {
          if (Math.abs(at) > Math.abs(kept[name][id] ?? 0)) {
            kept[name][id] = at
          }
        }
      }
      return route.fulfill({ headers, json: { lists: kept } })
    })
    return page
  }
  const star = (page: Page) =>
    page.getByRole('button', { name: '加上星號' }).first()

  const phone = await open()
  await phone.goto('/v/abcdefghijk/study')
  await star(phone).click()
  await phone.goto('/stars')
  await phone.getByRole('button', { name: '連接 Haru' }).click()
  await expect(phone.getByText('星號和難句已同步')).toBeVisible()
  await expect(phone).toHaveURL(/\/stars$/)

  const computer = await open()
  await computer.goto('/stars')
  await expect(computer.getByText('還沒有星號卡片')).toBeVisible()
  await computer.getByRole('button', { name: '連接 Haru' }).click()
  await expect(star(computer)).toHaveAttribute('aria-pressed', 'true')
  await expect(
    computer.getByRole('button', { name: /加到 Haru/ }),
  ).toBeVisible()

  // Taken off without a connection: it goes out later, and stays off.
  online = false
  await star(computer).click()
  await expect(computer.getByText('暫時無法同步')).toBeVisible()
  online = true
  await expect(computer.getByText('星號和難句已同步')).toBeVisible()
  await phone.reload()
  await expect(star(phone)).toHaveAttribute('aria-pressed', 'false')
  await phone.reload()
  await expect(phone.getByText('還沒有星號卡片')).toBeVisible()

  // A key that this site did not ask for is refused.
  await phone.getByRole('button', { name: '停止同步' }).click()
  await phone.goto('about:blank')
  await phone.goto('/stars#haru-stars=other.code')
  await expect(phone.getByRole('button', { name: '連接 Haru' })).toBeVisible()
  await expect(phone).toHaveURL(/\/stars$/)
})

test('the home page says why the app did not update itself', async ({
  page,
}) => {
  await page.route('**/api/update', (route) =>
    route.fulfill({ json: { error: '新版本需要安裝套件。' } }),
  )
  await page.goto('/')
  await expect(page.getByText('自動更新：新版本需要安裝套件。')).toBeVisible()
})

test('the first card saved to Haru connects it, without an extension', async ({
  page,
}) => {
  const saved: { korean: string }[] = []
  await page.route('https://haruharukorean.netlify.app/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<script>
        const { back, state } = JSON.parse(
          decodeURIComponent(location.hash.slice('#podcast='.length)))
        location.href = back + '#haru-stars=key.' + state
      </script>`,
    }),
  )
  await page.route('**/podcast-stars?mode=sync', (route) =>
    route.fulfill({ json: { lists: {} } }),
  )
  await page.route('**/podcast-stars?mode=add', (route) => {
    saved.push(...route.request().postDataJSON().cards)
    return route.fulfill({ json: { saved: 1 } })
  })
  await page.goto('/v/abcdefghijk/watch')
  const button = page.getByRole('button', { name: /收藏.*到 Haru/ }).first()

  await button.click()
  await expect(page.getByText('已收藏到 Haru。之後')).toBeVisible()
  await expect(page).toHaveURL(/\/v\/abcdefghijk\/watch$/)
  expect(saved).toHaveLength(1)

  // Connected now: the next one is saved in place.
  await button.click()
  await expect(page.getByText('已收藏到 Haru', { exact: true })).toBeVisible()
  expect(saved).toHaveLength(2)
})
