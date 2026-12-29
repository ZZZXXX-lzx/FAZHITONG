import { redact } from './core.js'
export async function graphImage(a, start) {
  const rows = a.evidence.slice(start, start + 6),
    issues = a.issues
  const canvas = document.createElement('canvas')
  canvas.width = 1500
  canvas.height = 1040
  const c = canvas.getContext('2d')
  const box = (x, y, w, h, color) => {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, 18)
    c.fill()
  }
  const text = (s, x, y, size, color, max, bold = false) => {
    c.font = (bold ? 'bold ' : '') + size + 'px sans-serif'
    c.fillStyle = color
    let t = redact(s)
    if (c.measureText(t).width > max) {
      t = t.slice(0, 90)
      while (t.length && c.measureText(t + '…').width > max) t = t.slice(0, -1)
      t += '…'
    }
    c.fillText(t, x, y)
  }
  c.fillStyle = '#f1f6f4'
  c.fillRect(0, 0, 1500, 1040)
  text('证据关系图谱 · ' + a.scene, 66, 84, 43, '#113e38', 1080, true)
  text(
    '第 ' + (1 + start / 6) + ' / ' + Math.ceil(a.evidence.length / 6) + ' 组',
    1250,
    82,
    27,
    '#226459',
    220,
  )
  text('材料与核对状态', 66, 158, 26, '#3c635e', 570, true)
  text('争议焦点', 1042, 158, 26, '#3c635e', 350, true)
  const y = (i, n) => 190 + ((i + 0.5) * 720) / n
  const edge = (manual, x0, y0, x1, y1) => {
    c.beginPath()
    c.strokeStyle = manual ? '#ad551c' : '#158478'
    c.lineWidth = 4
    c.setLineDash(manual ? [14, 9] : [])
    c.moveTo(x0, y0)
    c.bezierCurveTo(0.5 * (x0 + x1), y0, 0.5 * (x0 + x1), y1, x1, y1)
    c.stroke()
  }
  issues.forEach((issue, j) => {
    for (const link of issue.links) {
      const i = link.index - start
      if (i >= 0 && i < rows.length) edge(link.manual, 600, y(i, rows.length), 1040, y(j, issues.length))
    }
  })
  rows.forEach((e, i) => {
    const cy = y(i, rows.length)
    box(64, cy - 48, 536, 96, '#ffffff')
    text(e.name, 86, cy - 5, 24, '#163f38', 485, true)
    text(
      (e.verified ? '已核对' : '待核对') + ' · ' + e.links.length + ' 个关联争点',
      86,
      cy + 30,
      21,
      '#526b64',
      480,
    )
  })
  issues.forEach((issue, i) => {
    const cy = y(i, issues.length)
    box(1040, cy - 48, 395, 96, '#0b584e')
    text(issue.name, 1065, cy + 10, 30, 'white', 340, true)
  })
  edge(false, 68, 965, 150, 965)
  text('自动命中', 170, 975, 25, '#224a43', 180)
  edge(true, 350, 965, 432, 965)
  text('人工关联', 452, 975, 25, '#224a43', 180)
  text('仅供核查 · 请对照原件', 1000, 975, 24, '#526b64', 425)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error('PNG'))), 'image/png'),
  )
}
