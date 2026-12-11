import { captureReader, readerDifferences } from '../reader/controls.mjs'
import { readLayout, readMovement, sampleUntilSettled } from './layout.mjs'
import { MutationSample } from './mutations.mjs'
import { browserConditions } from './environment.mjs'

export class PressRecorder {
  constructor(board) {
    this.board = board
    this.observer = new MutationSample(board.surface)
    this.active = false
  }

  async record(target, mode) {
    if (this.active) throw new Error('一次只能观察一个版面更新')
    this.active = true
    try {
      return await this.capture(target, mode)
    } finally {
      this.active = false
      if (this.observer.open) this.observer.close()
    }
  }

  async capture(target, mode) {
    const beforeEdition = this.board.edition
    const beforeReader = captureReader(this.board)
    const beforeLayout = readLayout(this.board)
    const beforeConditions = browserConditions(this.board)
    this.observer.start()
    const begun = performance.now()
    this.board.update(target, mode)
    const afterWrite = performance.now()
    const observation = await sampleUntilSettled(this.board)
    const marks = observation.marks
    const first = observation.layouts[1] ?? observation.layouts[0]
    const afterLayout = observation.layouts[observation.layouts.length - 1]
    const afterReader = captureReader(this.board)
    const afterConditions = browserConditions(this.board)
    const mutations = this.observer.close()
    return {
      mode,
      from: beforeEdition.revision,
      to: target.revision,
      beforeEdition,
      afterEdition: target,
      conditions: { before: beforeConditions, after: afterConditions },
      measurements: {
        mutations,
        marks,
        writeMs: Math.round((afterWrite - begun) * 100) / 100,
        firstMs: Math.round((first.at - begun) * 100) / 100,
        observedMs: Math.round((afterLayout.at - begun) * 100) / 100,
        beforeLayout,
        firstLayout: first,
        afterLayout,
        settle: {
          settled: observation.settled,
          waitedFrames: observation.waitedFrames,
          frameLimit: observation.frameLimit
        },
        movement: readMovement(beforeLayout, afterLayout)
      },
      continuity: {
        before: beforeReader,
        after: afterReader,
        changes: readerDifferences(beforeReader, afterReader)
      }
    }
  }
}
