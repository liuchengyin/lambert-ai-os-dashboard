// Real-network acceptance check for the book-cards feature.
// Requirements:
//   BOOK_ACCEPTANCE_URL=https://<acceptance-host>/?sharecode=...
//   BOOK_QA_ACCOUNTS=/absolute/path/to/accounts.json
// accounts.json must contain two accounts created in the real Supabase project:
//   [{"email":"...","password":"...","user_id":"..."}, {...}]
// This script never mocks /api/account-config or Supabase requests.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const SHARE = process.env.BOOK_ACCEPTANCE_URL;
const accountsFile = process.env.BOOK_QA_ACCOUNTS;
if (!SHARE || !accountsFile) {
  console.error('缺少 BOOK_ACCEPTANCE_URL 或 BOOK_QA_ACCOUNTS');
  process.exit(2);
}
const ORIGIN = new URL(SHARE).origin;
const accounts = JSON.parse(await readFile(accountsFile, 'utf8'));
if (!Array.isArray(accounts) || accounts.length < 2) throw Error('需要两个真实测试账号');
const DECK = '数据产品经理·工作笔记';
const DECK_ID = 'book-data-pm-notes';
const phoneAnswer = '真实手机端作答：先确认出库及时率的分子、分母与统计时点（真实 Supabase 同步验收）。';

const browser = await chromium.launch({channel: process.env.PW_CHANNEL || 'chrome', headless: true});
const failures = [];
async function step(name, fn) {
  try { await fn(); console.log('PASS', name); }
  catch (error) { failures.push({name, error}); console.error('FAIL', name, '\n ', error.stack || error.message); }
}
const must = (value, message) => assert.ok(value, message);
async function waitFor(check, label, timeout = 35000) {
  const start = Date.now(); let lastError;
  while (Date.now() - start < timeout) {
    try { const value = await check(); if (value) return value; }
    catch (error) { lastError = error; }
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  throw Error('等待超时：' + label + (lastError ? ' · ' + lastError.message : ''));
}
async function launch(context, label) {
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  page._label = label;
  page._memoryErrors = [];
  page.on('pageerror', error => {
    const stack = error.stack || error.message || '';
    if (/memory-cards|shared-sync|account-ui/i.test(stack)) page._memoryErrors.push(stack);
  });
  return page;
}
async function openCards(page) {
  await page.waitForFunction(() => window.LambertData && window.LambertAccount && document.getElementById('memory-cards'));
  const active = await page.evaluate(() => document.getElementById('memory-cards').classList.contains('activeView'));
  if (!active) {
    const nav = page.locator('#s1PrimaryNav button[data-v="memory-cards"]');
    if (await nav.isVisible().catch(() => false)) await nav.click();
    else await page.evaluate(() => window.openView('memory-cards'));
  }
  await page.waitForFunction(() => {
    const root = document.getElementById('memory-cards');
    return root && root.classList.contains('activeView') && root.children.length > 0;
  });
}
async function waitSynced(page) {
  await page.waitForFunction(() => {
    const node = document.querySelector('#memory-cards .mc-sync-text');
    return node && /已同步/.test(node.textContent);
  }, null, {timeout: 35000});
}
// The baseline sync UI asks the user to click "云端数据已更新，点击刷新" whenever a pull
// changes the workspace. If the other device writes again while the page reloads, a second
// prompt legitimately appears; keep following the prompts until the view converges.
async function applyCloudUpdates(page, account) {
  for (let round = 0; round < 4; round++) {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const refresh = page.locator('#lambertCloudRefresh');
    try { await refresh.waitFor({state: 'visible', timeout: 5000}); }
    catch { return; }
    await Promise.all([page.waitForNavigation({waitUntil: 'domcontentloaded'}), refresh.click()]);
    await openCards(page);
    await page.waitForFunction(id => {
      try {
        return window.LambertData.active === id && Array.isArray(window.LambertData.read('card_decks', []));
      } catch { return false; }
    }, account.user_id, {timeout: 30000});
    await page.waitForFunction(() => window.LambertAccount.statusDetail().phase === 'synced', null, {timeout: 35000});
    await page.waitForTimeout(1200);
  }
  throw Error('云端更新提示反复出现，刷新未收敛');
}
async function login(page, account) {
  // First visit sets the share-code cookie for this browser profile.
  await page.goto(SHARE, {waitUntil: 'domcontentloaded'});
  await page.goto(ORIGIN + '/account.html', {waitUntil: 'domcontentloaded'});
  await page.getByLabel('邮箱', {exact: true}).fill(account.email);
  await page.getByLabel('密码', {exact: true}).fill(account.password);
  await page.locator('.lambert-account button[type=submit]').click();
  await page.getByRole('button', {name: '使用云端工作台', exact: true}).waitFor({timeout: 30000});
  await Promise.all([
    page.waitForNavigation({waitUntil: 'domcontentloaded'}),
    page.getByRole('button', {name: '使用云端工作台', exact: true}).click(),
  ]);
  // account.html has no bootstrap.mjs (so no LambertData adapter); only verify the
  // active account is persisted and the account UI reaches a synced state there.
  await page.waitForFunction(id => window.LambertData && window.LambertAccount && window.LambertData.active === id, account.user_id);
  await page.waitForFunction(() => window.LambertAccount.statusDetail().phase === 'synced', null, {timeout: 35000});
  await page.goto(ORIGIN + '/', {waitUntil: 'domcontentloaded'});
  await openCards(page);
  await page.waitForFunction(id => {
    try {
      return window.LambertData.active === id && Array.isArray(window.LambertData.read('card_decks', []));
    } catch { return false; }
  }, account.user_id, {timeout: 30000});
  await waitSynced(page);
}
const localState = page => page.evaluate(() => ({
  decks: window.LambertData.read('card_decks', []),
  cards: window.LambertData.read('cards', []),
  events: window.LambertData.read('card_reviews', []),
}));
async function cloudState(page) {
  return page.evaluate(async () => {
    const {userId, accessToken} = await window.LambertAccount.accessContext();
    const cfg = await (await fetch('/api/account-config', {cache: 'no-store'})).json();
    const response = await fetch(cfg.url + '/rest/v1/lambert_items?select=kind,item_id,payload,version,deleted_at&order=kind,item_id', {
      headers: {apikey: cfg.publishableKey, Authorization: 'Bearer ' + accessToken},
    });
    const rows = await response.json();
    return {status: response.status, userId, rows};
  });
}
const liveRows = cloud => cloud.rows.filter(row => !row.deleted_at);
const liveCounts = cloud => {
  const rows = liveRows(cloud);
  return {
    decks: rows.filter(row => row.kind === 'card_decks').length,
    cards: rows.filter(row => row.kind === 'cards').length,
    reviews: rows.filter(row => row.kind === 'card_reviews').length,
  };
};
async function assertNoOverflow(page, label) {
  const result = await page.evaluate(() => {
    const root = document.getElementById('memory-cards');
    const box = root.getBoundingClientRect();
    const offenders = [];
    for (const el of root.querySelectorAll('*')) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || !el.getClientRects().length) continue;
      let clipped = false;
      for (let parent = el.parentElement; parent && parent !== root; parent = parent.parentElement) {
        if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(parent).overflowX)) { clipped = true; break; }
      }
      if (clipped) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > window.innerWidth + 1 || rect.left < -1) offenders.push({tag: el.tagName, cls: String(el.className || '').slice(0, 60), right: Math.round(rect.right)});
    }
    return {innerWidth: window.innerWidth, rootScroll: root.scrollWidth, rootClient: root.clientWidth, boxRight: Math.round(box.right), offenders: offenders.slice(0, 5)};
  });
  must(result.rootScroll <= result.rootClient + 1 && result.offenders.length === 0, `${label} 横向溢出：${JSON.stringify(result)}`);
  must(result.boxRight <= result.innerWidth + 1, `${label} 容器超出视口：${JSON.stringify(result)}`);
}

const desktopContext = await browser.newContext({viewport: {width: 1440, height: 900}, serviceWorkers: 'block'});
const desktop = await launch(desktopContext, 'real-desktop');
let ratedCardId = '';
let phoneCloudCounts = null;
let accountBId = '';
try {
  await step('真实登录（账号A/电脑浏览器）：连接真实 Supabase 与验收站账号配置', async () => {
    await login(desktop, accounts[0]);
    const cloud = await cloudState(desktop);
    assert.equal(cloud.status, 200, '云端读取状态');
    assert.equal(cloud.userId, accounts[0].user_id, '登录用户与账号A一致');
    const initial = await localState(desktop);
    assert.equal(initial.decks.length, 0);
    assert.equal(liveCounts(cloud).cards, 0, '新账号初始无卡片');
    const cfg = await desktop.evaluate(async () => (await fetch('/api/account-config', {cache: 'no-store'})).json());
    must(cfg.configured === true && cfg.url === 'https://igfnaixnglgoftxmfnhk.supabase.co', '验收站必须连接真实 Supabase 配置：' + JSON.stringify(cfg));
  });

  await step('一键导入示例卡册（真实网络）：第3章 15 张写入账号A并同步到云端', async () => {
    await desktop.locator('.mc-empty').getByRole('button', {name: '一键导入第3章示例卡册', exact: true}).click();
    await desktop.locator('.mc-chapters').waitFor();
    const notice = await desktop.locator('.mc-notice').innerText();
    must(notice.startsWith('第3章示例卡册导入完成：新增 15、更新 0、跳过 0、失败 0'), '一键导入提示：' + notice);
    await waitSynced(desktop);
    const state = await localState(desktop);
    assert.equal(state.decks.length, 1);
    assert.equal(state.decks[0].name, DECK);
    assert.equal(state.cards.length, 15);
    const cloud = await cloudState(desktop);
    assert.deepEqual(liveCounts(cloud), {decks: 1, cards: 15, reviews: 0});
    assert.equal(liveRows(cloud).find(row => row.kind === 'card_decks' && !row.deleted_at).payload.name, DECK);
    assert.ok(liveRows(cloud).find(row => row.kind === 'cards' && row.item_id === 'dpm-ch03-u01').payload.source.includes('3.1.1'));
  });

  await step('真实评分（电脑端）：理解卡“记得”进入云端复习事件', async () => {
    await desktop.getByRole('button', {name: '开始学习', exact: true}).click();
    await desktop.locator('.mc-study-layout').waitFor();
    await desktop.getByRole('button', {name: '查看答案', exact: true}).click();
    await desktop.locator('.mc-score').first().waitFor();
    await desktop.locator('.mc-score').filter({hasText: '记得'}).click();
    await waitSynced(desktop);
    await waitFor(async () => liveCounts(await cloudState(desktop)).reviews === 1, '云端出现真实评分事件');
    const state = await localState(desktop);
    assert.equal(state.events.length, 1);
    ratedCardId = state.events[0].cardId;
    const cloud = await cloudState(desktop);
    const reviewRow = liveRows(cloud).find(row => row.kind === 'card_reviews');
    assert.equal(reviewRow.payload.cardId, ratedCardId);
    assert.equal(reviewRow.payload.rating, 3, '记得对应 FSRS Rating.Good=3');
    await desktop.locator('.mc-study-back').click();
    await desktop.locator('.mc-chapters').waitFor();
  });

  const phoneContext = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
  const phone = await launch(phoneContext, 'real-phone');
  try {
    await step('真实跨端（手机浏览器 390px）：同账号看到电脑端卡册、进度与评分', async () => {
      await login(phone, accounts[0]);
      const book = phone.locator(`.mc-book[data-deck-id="${DECK_ID}"]`);
      await book.waitFor();
      const text = await book.innerText();
      must(text.includes(DECK) && text.includes('《写给数据产品经理新人的工作笔记》 · 陈文思'), '手机端卡架：' + text);
      must(/15 张卡片/.test(text), '手机端读取 15 张：' + text);
      must(/已学 1\/11/.test(text), '手机端读取电脑端已学进度：' + text);
      await assertNoOverflow(phone, '手机-卡架');
      await book.getByRole('button', {name: '打开卡册', exact: true}).click();
      await phone.locator('.mc-chapters').waitFor();
      await assertNoOverflow(phone, '手机-卡组');
    });

    await step('实践作答（手机浏览器）：自动保存并同步作答与完成状态，不写入评分', async () => {
      const row = phone.locator('.mc-practice-row[data-card-id="dpm-ch03-p01"]');
      await row.getByRole('button', {name: /开始练习|继续练习/}).click();
      await phone.locator('.mc-practice-card').waitFor();
      await phone.locator('#mcPracticeAnswer').fill(phoneAnswer);
      await phone.waitForFunction(() => document.getElementById('mcPracticeSaveState')?.textContent.includes('作答已保存到本机'));
      await waitSynced(phone);
      await waitFor(async () => {
        const cloud = await cloudState(phone);
        return liveRows(cloud).find(row => row.kind === 'cards' && row.item_id === 'dpm-ch03-p01')?.payload?.practice?.answer === phoneAnswer;
      }, '手机端作答写入云端');
      await phone.locator('.mc-practice-status-btn').click();
      await phone.waitForFunction(() => document.querySelector('.mc-practice-badge')?.textContent === '已完成');
      await waitSynced(phone);
      await waitFor(async () => {
        const cloud = await cloudState(phone);
        const card = liveRows(cloud).find(row => row.kind === 'cards' && row.item_id === 'dpm-ch03-p01');
        return card?.payload?.practice?.status === 'done' && card?.payload?.practice?.answer === phoneAnswer;
      }, '手机端完成状态写入云端');
      const cloud = await cloudState(phone);
      assert.equal(liveCounts(cloud).reviews, 1, '实践卡不得写入 card_reviews');
      await assertNoOverflow(phone, '手机-实践作答与参考做法');
      await phone.locator('.mc-study-back').click();
      await phone.locator('.mc-chapters').waitFor();
    });

    await step('真实跨端（电脑浏览器刷新）：读到手机端作答/完成状态、进度和相同复习记录', async () => {
      await applyCloudUpdates(desktop, accounts[0]);
      const state = await localState(desktop);
      assert.equal(state.events.length, 1);
      assert.equal(state.events[0].cardId, ratedCardId);
      const p01 = state.cards.find(card => card.id === 'dpm-ch03-p01');
      assert.equal(p01.practice.answer, phoneAnswer, '电脑端读取手机端作答');
      assert.equal(p01.practice.status, 'done', '电脑端读取手机端完成状态');
      const book = desktop.locator(`.mc-book[data-deck-id="${DECK_ID}"]`);
      await book.getByRole('button', {name: '打开卡册', exact: true}).click();
      await desktop.locator('.mc-chapters').waitFor();
      const summary = await desktop.locator('.mc-deck-summary').innerText();
      must(/已学 1\/11 张 · 实践已完成 1\/4 张/.test(summary), '电脑端进度读取手机端完成：' + summary);
      must(/学习进度 13%/.test(summary), '电脑端总进度 13%：' + summary);
      const row = desktop.locator('.mc-practice-row[data-card-id="dpm-ch03-p01"]');
      must((await row.innerText()).includes('已完成'), '电脑端实践卡列表显示已完成');
      await row.getByRole('button', {name: '查看', exact: true}).click();
      await desktop.locator('.mc-practice-card').waitFor();
      assert.equal(await desktop.locator('#mcPracticeAnswer').inputValue(), phoneAnswer, '电脑端实践页回显手机端作答');
      await desktop.locator('.mc-study-back').click();
      await desktop.locator('.mc-chapters').waitFor();
    });

    phoneCloudCounts = liveCounts(await cloudState(phone));
  } finally {
    await phoneContext.close();
  }

  const bContext = await browser.newContext({viewport: {width: 1280, height: 800}, serviceWorkers: 'block'});
  const bPage = await launch(bContext, 'real-account-b');
  try {
    await step('不同账户隔离（账号B/独立浏览器）：看不到账号A的卡册、评分与作答', async () => {
      await login(bPage, accounts[1]);
      accountBId = await bPage.evaluate(() => window.LambertData.active);
      assert.equal(accountBId, accounts[1].user_id);
      const state = await localState(bPage);
      assert.equal(state.decks.length, 0, '账号B本地不应出现账号A卡组');
      assert.equal(state.cards.length, 0);
      assert.equal(state.events.length, 0);
      must(await bPage.locator('.mc-empty').isVisible(), '账号B应显示空书架');
      const cloudB = await cloudState(bPage);
      assert.equal(liveCounts(cloudB).cards, 0, '账号B云端读取不到账号A卡片');
      assert.equal(liveCounts(cloudB).reviews, 0);
      const baselineRows = liveRows(cloudB);
      assert.ok(baselineRows.every(row => row.kind === 'documents'), '账号B真实REST读取仅允许工作区默认文档，不得含卡片数据：' + JSON.stringify(baselineRows.map(row => row.kind)));
      assert.ok(!JSON.stringify(baselineRows).includes(phoneAnswer), '账号B云端不得含账号A的作答内容');
      // 账号B导入自己的示例卡册，不与账号A的完成状态混在一起。
      await bPage.locator('.mc-empty').getByRole('button', {name: '一键导入第3章示例卡册', exact: true}).click();
      await bPage.locator('.mc-chapters').waitFor();
      await waitSynced(bPage);
      const bOwn = await localState(bPage);
      const bPractice = bOwn.cards.find(card => card.id === 'dpm-ch03-p01');
      assert.equal(bPractice.practice?.status || 'todo', 'todo', '账号B实践卡应为待练习');
      assert.equal(bPractice.practice?.answer || '', '', '账号B不应看到账号A作答');
      assert.equal(bOwn.events.length, 0, '账号B不应看到账号A评分');
      const cloudBAfter = liveCounts(await cloudState(bPage));
      assert.deepEqual(cloudBAfter, {decks: 1, cards: 15, reviews: 0});
      // 回到账号A视角确认数据未被账号B覆盖或删除。
      const cloudAAfter = liveCounts(await cloudState(desktop));
      assert.deepEqual(cloudAAfter, {decks: 1, cards: 15, reviews: 1});
      const aCard = (await localState(desktop)).cards.find(card => card.id === 'dpm-ch03-p01');
      assert.equal(aCard.practice.answer, phoneAnswer);
      assert.equal(aCard.practice.status, 'done');
    });
  } finally {
    await bContext.close();
  }

  await step('真实网络验收无卡片/账号模块运行时错误', async () => {
    assert.deepEqual(desktop._memoryErrors, [], '电脑端错误：' + desktop._memoryErrors.join('\n'));
    assert.deepEqual(phone._memoryErrors, [], '手机端错误：' + phone._memoryErrors.join('\n'));
    assert.deepEqual(bPage._memoryErrors, [], '账号B错误：' + bPage._memoryErrors.join('\n'));
  });
} finally {
  await desktopContext.close();
  await browser.close().catch(() => {});
}
if (failures.length) {
  console.error('\nFAILED ' + failures.length + ' step(s):');
  for (const {name} of failures) console.error(' - ' + name);
  process.exit(1);
}
console.log('\nPASS all real-network book-cards acceptance flows', JSON.stringify({accountA: accounts[0].user_id, accountB: accountBId, phoneCloudCounts}));
