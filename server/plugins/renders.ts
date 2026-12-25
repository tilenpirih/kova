// Pages are drawn on one thread: of those asked for at once more than a few only wait for each other, each with its data
// and half its HTML in memory, and sixteen people on a big organization's board were more than the image's heap holds
// (the process died). Four keep the thread as busy as sixteen; the rest wait their turn.
export default defineNitroPlugin(nitro => {
  const inTurn = takeTurns(4)
  nitro.hooks.hook('render:before', context => {
    // The error page is drawn inside another page's request: held back, both would wait for good.
    if (context.event.path.startsWith('/__nuxt_error'))
      return
    const draw = context.render
    // Whoever asked may have left meanwhile.
    context.render = event => inTurn(async () => event.node.res.closed ? { body: '', statusCode: 499 } : draw(event))
  })
})
