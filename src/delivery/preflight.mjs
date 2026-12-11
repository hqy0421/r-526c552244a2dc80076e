import { indexCards } from '../manuscript/edition.mjs'
import { mutationCost } from '../measure/mutations.mjs'
import { pressLimit } from '../measure/compare.mjs'
import { readLayout } from '../measure/layout.mjs'

export function signoffList(desk, edition) {
  const known = indexCards(edition)
  return Array.from(desk.signoffs.values(), proof => ({
    ...proof,
    accepted: known.has(proof.id),
    current: known.get(proof.id)?.card.title ?? null
  }))
}

function pushedOffScreen(report, known) {
  if (!report) return []
  const before = new Set(report.measurements.beforeLayout.visible)
  const after = new Set(report.measurements.afterLayout.visible)
  return [...before].filter(id => !after.has(id) && known.has(id)).map(id => {
    const { card, lane } = known.get(id)
    return { id, title: card.title, lane: lane.title }
  })
}

export function pressCheck(desk, edition, report) {
  const causes = []
  const signoffs = signoffList(desk, edition)
  if (!report) {
    causes.push({ category: '计量', text: '先应用来稿并生成 DOM 实验记录。' })
  } else {
    const cost = mutationCost(report.measurements.mutations)
    const limit = pressLimit(report.mode)
    if (cost > limit) {
      causes.push({ category: '计量', text: '直接 DOM 改动 ' + cost + ' 超出限额 ' + limit + '。' })
    }
    if (!report.measurements.settle.settled) {
      causes.push({
        category: '视野',
        text: '更新实验记录未等到版面稳定（观察 ' +
          report.measurements.settle.frameLimit + ' 帧后仍有变化），请重新核样后再交印。'
      })
    }
  }
  const known = indexCards(edition)
  for (const item of signoffs) {
    if (!item.accepted) {
      causes.push({ category: '签核', text: item.title + ' 已移出印版，需撤回签核。' })
    }
  }
  const pushed = pushedOffScreen(report, known)
  for (const item of pushed) {
    causes.push({
      category: '视野',
      text: '更新前可见的「' + item.title + '」（' + item.lane +
        '）在版面稳定后被推离视野，受影响展签须重新核样。'
    })
  }
  return {
    causes,
    signoffs,
    pushed,
    passed: causes.length === 0,
    revision: edition.revision
  }
}

export function overflowList(board) {
  const view = readLayout(board)
  return {
    width: view.width,
    spots: view.clipped.map(item => ({
      ...item,
      title: board.card(item.id)?.querySelector('h3').textContent ?? item.id
    }))
  }
}
