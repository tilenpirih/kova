/** Where the character at `index` is in a textarea, in pixels from its top left corner, and how high its line is. */
export function caretPosition(el: HTMLTextAreaElement, index: number) {
  // A textarea doesn't tell: the same text in a box that wraps alike does.
  const box = document.createElement('div')
  const style = getComputedStyle(el)
  for (const name of ['font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'line-height', 'padding', 'tab-size', 'text-indent', 'word-spacing'])
    box.style.setProperty(name, style.getPropertyValue(name))
  Object.assign(box.style, { position: 'absolute', top: '0', left: '0', visibility: 'hidden', boxSizing: 'border-box', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', width: `${el.clientWidth}px` })
  box.textContent = el.value.slice(0, index)
  const mark = document.createElement('span')
  mark.textContent = '\u200B'
  box.append(mark)
  document.body.append(box)
  const at = { left: mark.offsetLeft, top: mark.offsetTop - el.scrollTop, height: mark.offsetHeight }
  box.remove()
  return at
}
