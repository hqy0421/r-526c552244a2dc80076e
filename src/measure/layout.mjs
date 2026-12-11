function round(value) {
  return Math.round(value * 10) / 10
}

function relRect(rect, origin) {
  return {
    top: round(rect.top - origin.top),
    left: round(rect.left - origin.left),
    width: round(rect.width),
    height: round(rect.height)
  }
}

function visibleIn(rect, frame) {
  return rect.height > 0 && rect.bottom > frame.top && rect.top < frame.bottom
}

export function readLayout(board) {
  const reference = board.frame.getBoundingClientRect()
  const lanes = new Map()
  const cards = []
  const clipped = []
  for (const card of board.cardNodes()) {
    if (card.hidden) continue
    const rect = card.getBoundingClientRect()
    if (rect.height === 0) continue
    const lane = card.closest('[data-lane]').dataset.lane
    const id = card.dataset.card
    const cardWidth = card.clientWidth
    const item = {
      id,
      lane,
      ...relRect(rect, reference),
      onScreen: visibleIn(rect, reference),
      overflow: Math.max(0, card.scrollWidth - cardWidth)
    }
    if (item.overflow > 1) clipped.push({ id, lane, pixels: item.overflow })
    cards.push(item)
    lanes.set(lane, (lanes.get(lane) ?? 0) + 1)
  }
  return {
    at: round(performance.now()),
    width: board.frame.clientWidth,
    height: board.frame.clientHeight,
    extent: board.frame.scrollHeight,
    scrollTop: round(board.frame.scrollTop),
    visible: cards.filter(card => card.onScreen).map(card => card.id),
    cards,
    lanes: Array.from(lanes, ([id, count]) => ({ id, count })),
    clipped
  }
}

export function readMovement(before, after) {
  const previous = new Map(before.cards.map(card => [card.id, card]))
  const moved = []
  const resized = []
  let largestShift = 0
  for (const card of after.cards) {
    const start = previous.get(card.id)
    if (!start) continue
    const displacement = round(card.top + after.scrollTop - start.top - before.scrollTop)
    if (Math.abs(displacement) >= 1) {
      largestShift = Math.max(largestShift, Math.abs(displacement))
      moved.push({ id: card.id, lane: card.lane, vertical: displacement })
    }
    const height = round(card.height - start.height)
    const width = round(card.width - start.width)
    if (Math.abs(width) >= 1 || Math.abs(height) >= 1) {
      resized.push({ id: card.id, lane: card.lane, width, height })
    }
  }
  return {
    largestShift,
    extentDelta: after.extent - before.extent,
    moved,
    resized,
    visibleBefore: before.visible,
    visibleAfter: after.visible
  }
}

export function nextFrame(window) {
  return new Promise(resolve => window.requestAnimationFrame(resolve))
}

export function runningAnimations(board) {
  return board.surface.getAnimations({ subtree: true })
    .filter(item => item.playState === 'running')
}

function geometryFingerprint(layout) {
  return layout.extent + '|' + layout.scrollTop + '|' +
    layout.cards.map(card => [card.id, card.top, card.left, card.width, card.height].join(':')).join('|')
}

export function sameGeometry(left, right) {
  return geometryFingerprint(left) === geometryFingerprint(right)
}

// 最多观察 10 秒（约 600 帧），避免异常动画把记录流程无限挂起。
const settleFrameLimit = 600

/**
 * 逐帧采样，直到没有运行中的动画且连续两帧几何一致。
 * 保留每一次早期采样，使动画中的卡位、高度与等候状态可与稳定帧核对。
 */
export async function sampleUntilSettled(board) {
  const marks = []
  const layouts = []
  let previous = readLayout(board)
  marks.push(collectPulse(board, previous, true))
  layouts.push(previous)
  for (let frame = 1; frame <= settleFrameLimit; frame++) {
    await nextFrame(board.document.defaultView)
    const current = readLayout(board)
    const settled = runningAnimations(board).length === 0 &&
      frame >= 2 && sameGeometry(previous, current)
    marks.push(collectPulse(board, current, settled))
    layouts.push(current)
    if (settled) {
      return {
        marks,
        layouts,
        settled: true,
        waitedFrames: frame,
        frameLimit: settleFrameLimit
      }
    }
    previous = current
  }
  return {
    marks,
    layouts,
    settled: false,
    waitedFrames: settleFrameLimit,
    frameLimit: settleFrameLimit
  }
}

export function collectPulse(board, layout, settled = true) {
  return {
    t: layout.at,
    scroll: layout.scrollTop,
    visible: layout.visible.length,
    extent: layout.extent,
    activeAnimations: runningAnimations(board).length,
    settled
  }
}
