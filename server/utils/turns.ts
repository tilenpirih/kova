import { performance } from 'node:perf_hooks'

/**
 * Work that runs on this one thread, `atOnce` of it at a time, the rest in line: started all together it would only wait
 * for itself, with everything it holds in memory. While what runs waits for others instead (git reading a large
 * repository) and the thread has nothing to do, one more goes in every fifth of a second, so slow ones don't hold up
 * the rest. `busy` says how busy the thread was since it was last asked, 0 to 1.
 */
export function takeTurns(atOnce: number, busy = threadBusy()) {
  let running = 0
  const line: (() => void)[] = []
  let look: NodeJS.Timeout | undefined
  function letIn() {
    if (!line.length) {
      clearInterval(look)
      look = undefined
    }
    else if (busy() < 0.5) {
      running++
      line.shift()!()
    }
  }
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running < atOnce) {
      running++
    }
    else {
      if (!look) {
        busy()
        look = setInterval(letIn, 200)
        look.unref()
      }
      await new Promise<void>(go => line.push(go))
    }
    try {
      return await work()
    }
    finally {
      // Its place goes to the next in line, unless it was one more than there are.
      if (running <= atOnce && line.length)
        line.shift()!()
      else
        running--
    }
  }
}

function threadBusy() {
  let last = performance.eventLoopUtilization()
  return () => {
    const now = performance.eventLoopUtilization()
    const { utilization } = performance.eventLoopUtilization(now, last)
    last = now
    return utilization
  }
}
