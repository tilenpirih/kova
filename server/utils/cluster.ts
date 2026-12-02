import cluster from 'node:cluster'
import process from 'node:process'

// Several workers (server/cluster.mjs, KOVA_WORKERS): the first leads. It starts alone, so what happens once per
// start happens there, and only it runs the timers (CI, mirrors, git maintenance, repeating issues). A lone server
// leads itself.
export const isLead = !cluster.isWorker || process.env.KOVA_LEAD === '1'

/** A worker started in place of one that stopped: the others are mid-work, nothing is "left over from before". */
export const isRestart = process.env.KOVA_RESTART === '1'
