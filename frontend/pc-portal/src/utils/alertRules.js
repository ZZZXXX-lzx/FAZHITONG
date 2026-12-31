export function shouldAlert(rules, before, next, date = new Date()) {
  const hour = date.getHours()
  const quiet = rules.quiet && (rules.start < rules.end
    ? hour >= rules.start && hour < rules.end
    : hour >= rules.start || hour < rules.end)
  return !quiet && ((rules.messages !== false && next.unread > before.unread)
    || (rules.deadlines !== false && next.due > before.due))
}

export function alertRules() {
  const defaults = {messages:true, deadlines:true, quiet:false, start:22, end:8}
  try {
    const saved = JSON.parse(localStorage.getItem('nativeAlertRules'))
    return {...defaults, ...saved}
  } catch { return defaults }
}
