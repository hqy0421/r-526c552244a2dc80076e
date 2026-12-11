import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, eventually } from './chromium.mjs'

test('built workbench exercises native input, mutation observation, layout, and normal delivery', {
  timeout: 45000
}, async t => {
  const browser = await chromium({ output: true })
  t.after(() => browser.close())
  const page = await browser.open()
  const run = expression => page.evaluate(expression)
  t.diagnostic(browser.version.product)

  assert.deepEqual(await run(`[
    document.querySelectorAll('[data-lane]').length,
    document.querySelectorAll('[data-card]').length,
    new URL(location.href).hostname,
    typeof MutationObserver,
    document.querySelector('[data-frame]').clientHeight > 300
  ]`), [3, 12, '127.0.0.1', 'function', true])

  await run(`document.querySelector('[data-card="credits"] [data-note]').focus()`)
  await page.call('Input.insertText', { text: '核对材料出处' })
  await run(`document.querySelector('[data-revision="quote-copy"] [data-action="apply"]').click()`)
  await eventually(() => run(`document.querySelector('[data-current]').dataset.revisionId === 'quote-copy'
    && document.querySelector('[data-current]').dataset.busy === 'false'`))
  assert.equal(await run(`document.querySelector('[data-card="credits"] [data-note]').value`),
    '核对材料出处')
  assert.match(await run(`document.querySelector('[data-card="coordinates"] [data-copy]').textContent`),
    /四号标尺/)
  assert.equal(await run(`document.querySelector('[data-metric="records"] dd').textContent`), '1')

  await run(`document.querySelector('[data-action="verify-press"]').click()`)
  assert.match(await run(`document.querySelector('[data-result="approval"]').textContent`), /可交印/)
  await run(`document.querySelector('[data-action="reset"]').click()
    document.querySelector('[data-field="mode"]').value = 'rebuild'
    document.querySelector('[data-revision="quote-copy"] [data-action="apply"]').click()`)
  await eventually(() => run(`document.querySelector('[data-current]').dataset.revisionId === 'quote-copy'
    && document.querySelector('[data-current]').dataset.busy === 'false'`))
  assert.equal(await run(`document.querySelector('[data-metric="added"] dd').textContent`), '4')
  assert.match(await run(`document.querySelector('[data-pane="report"]').textContent`), /整页重建/)
  assert.equal(await run(`document.querySelector('[data-card="credits"] [data-note]').value`), '')

  // 动态展开：记录必须等到动画稳定，并复核更新前可见但被推离视野的展签。
  await run(`document.querySelector('[data-action="reset"]').click()
    document.querySelector('[data-card="equipment"]').scrollIntoView({ block: 'center' })`)
  const visibleBefore = await run(`(() => {
    const view = document.querySelector('[data-frame]').getBoundingClientRect()
    return Array.from(document.querySelectorAll('[data-card]'))
      .filter(node => { const rect = node.getBoundingClientRect()
        return rect.bottom > view.top && rect.top < view.bottom })
      .map(node => node.dataset.card)
  })()`)
  assert.ok(visibleBefore.includes('salinity'))
  await run(`document.querySelector('[data-revision="open-fold"] [data-action="apply"]').click()`)
  await eventually(() => run(`document.querySelector('[data-current]').dataset.busy === 'false'
    && document.querySelector('[data-pulse]:last-of-type').dataset.settled === 'true'`))
  assert.equal(await run(`document.querySelector('[data-settle-timeout]') ? 'timeout' : 'settled'`), 'settled')
  assert.match(await run(`document.querySelector('[data-metric="shift"] dd').textContent`), /4[0-9]{2}/)
  assert.match(await run(`document.querySelector('[data-pane="report"]').textContent`), /稳定等候帧数/)
  const anims = await run(`document.querySelector('[data-card="equipment"] .fold-window')
    .getAnimations().every(anim => anim.playState === 'finished')`)
  assert.equal(anims, true)
  await run(`document.querySelector('[data-action="verify-press"]').click()`)
  const approval = await run(`document.querySelector('[data-result="approval"]').textContent`)
  assert.match(approval, /须复核/)
  assert.match(approval, /低位盐度/)
  assert.match(approval, /重新核样/)
  assert.ok(await run(`!!document.querySelector('[data-pushed="salinity"] [data-action="locate-overflow"]')`))
})
