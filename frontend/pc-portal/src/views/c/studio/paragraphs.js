// Material text is immutable. Count nonempty lines, ignoring display wrapping.
export function paragraphs(body) {
  return body.split(/\r\n?|\n/).filter(line => line.trim())
}

export function anchor(question) {
  const match = /^【材料 #([1-9]\d*) · 第([1-9]\d*)段】\s*\S/.exec(question)
  if (!match || !Number.isSafeInteger(+match[1]) || +match[2] > 50000) return null
  return { id: +match[1], number: +match[2] }
}

export function paragraphIssue(id, number, note) {
  if (!note.trim() || /[\r\n]/.test(note)) throw Error('请填写单行意见')
  return '【材料 #' + id + ' · 第' + number + '段】' + note.trim()
}
