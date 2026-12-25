/** A webhook's last 50 deliveries, newest first. */
export default defineEventHandler(event => hookDeliveries(event, orgHooks(event)))
