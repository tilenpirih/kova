/** A webhook's last 50 deliveries, newest first. */
export default defineEventHandler(async event => hookDeliveries(event, await repoHooks(event)))
