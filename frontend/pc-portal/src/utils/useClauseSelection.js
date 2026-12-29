import { ref, watch } from 'vue'
import { quoteLines } from './contracts'

function selectedRange(root) {
  const selection = window.getSelection()
  if (selection?.rangeCount !== 1 || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  return root?.contains(range.commonAncestorContainer) ? range : null
}

export function useClauseSelection(body) {
  const quoteButton = ref(null)
  let pending = null
  function clearQuote() {
    pending = null
  }

  // WebKit can discard the selection as focus moves from the text to the
  // button. Keep a range only for that direct keyboard transfer.
  watch(body, (root, _, onCleanup) => {
    if (!root) return
    function capture() {
      if (document.activeElement === root) pending = selectedRange(root)?.cloneRange()
    }
    function leave(event) {
      if (event.relatedTarget !== quoteButton.value?.$el) clearQuote()
    }
    document.addEventListener('selectionchange', capture)
    root.addEventListener('blur', leave)
    onCleanup(() => {
      document.removeEventListener('selectionchange', capture)
      root.removeEventListener('blur', leave)
      clearQuote()
    })
  })

  function selectedQuote(event) {
    const keyboard = event?.detail === 0 && document.activeElement === quoteButton.value?.$el
    const range = selectedRange(body.value) || (keyboard && pending)
    clearQuote()
    if (!range || range.collapsed || !body.value?.contains(range.commonAncestorContainer)) return null
    // Selection.toString() can turn one CRLF into two line breaks in Firefox.
    // Range.toString() reads the DOM text, including intentional blank lines.
    return quoteLines(range.toString().trim())
  }

  return { quoteButton, selectedQuote, clearQuote }
}
