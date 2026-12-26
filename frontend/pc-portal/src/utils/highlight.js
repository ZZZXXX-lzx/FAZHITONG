function escapeText(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

// Match the original text once so a later keyword cannot match an earlier tag or entity.
export function highlight(text, terms = []) {
  const value = String(text ?? '')
  const words = [...new Set(terms.filter(term => typeof term === 'string' && term.length))]
    .sort((a, b) => b.length - a.length)
  if (!words.length || words.join(' ').length > 1024) return escapeText(value)
  const literals = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const parts = value.split(new RegExp('(' + literals.join('|') + ')', 'gi'))
  return parts.map((part, index) => index % 2
    ? '<mark class="kw">' + escapeText(part) + '</mark>'
    : escapeText(part)).join('')
}
