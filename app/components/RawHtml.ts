// v-html for HTML the server renders (markdown). Vue 3.5 hydrates a template's v-html as a dynamic prop: it sets the
// same HTML again, the server's nodes are replaced, and the page's largest text paints a second time after the
// scripts (Lighthouse's LCP: 3.4 s instead of 1.2 s on a phone). A render function's props aren't dynamic, so the
// server's nodes stay; an update still sets the new HTML. Class, directives and listeners go on the element.
// ponytail: back to v-html once Vue's hydration leaves an unchanged innerHTML alone.
export default defineComponent({
  props: {
    html: { type: String, required: true },
    tag: { type: String, default: 'div' },
  },
  setup: props => () => h(props.tag, { innerHTML: props.html }),
})
