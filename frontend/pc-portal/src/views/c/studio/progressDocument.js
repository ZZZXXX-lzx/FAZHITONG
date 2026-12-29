import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  HeadingLevel,
  AlignmentType,
  Footer,
  PageNumber,
  TableLayoutType,
  VerticalAlign,
} from 'docx'
import { redact } from './core'
import { caseProgress, stages, taskDue } from './board'

const font = { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: '宋体', cs: 'Times New Roman' }
const line = { style: BorderStyle.SINGLE, color: 'D9D9D9', size: 5 }
const text = (value, options = {}) => new TextRun({ text: String(value), font, ...options })
const paragraph = (value, options = {}) => new Paragraph({ children: [text(value)], ...options })
const heading = (label) => paragraph(label, { heading: HeadingLevel.HEADING_1, keepNext: true })
const clean = (value) =>
  redact(String(value))
    .replace(/[\u0000-\u001f\u007f\ufffe\uffff]+/gu, ' ')
    .trim()

function grid(widths, alignRight, header, body) {
  const rows = [header, ...body].map(
    (values, index) =>
      new TableRow({
        tableHeader: index === 0,
        cantSplit: true,
        children: values.map(
          (value, column) =>
            new TableCell({
              width: { size: widths[column], type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              shading: { fill: index === 0 ? 'E6ECF0' : 'FFFFFF' },
              children: [
                new Paragraph({
                  keepNext: index === 0,
                  spacing: { before: 0, after: 0, line: 264 },
                  alignment: alignRight.includes(column) ? AlignmentType.RIGHT : AlignmentType.LEFT,
                  children: (Array.isArray(value) ? value : [value]).map((part, n) =>
                    text(part, {
                      size: 21,
                      break: n,
                      bold: index === 0,
                      color: index === 0 ? '162E40' : '1B2025',
                    }),
                  ),
                }),
              ],
            }),
        ),
      }),
  )
  return new Table({
    rows,
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    width: { size: 9360, type: WidthType.DXA },
    margins: { top: 80, bottom: 80, left: 100, right: 100 },
    borders: {
      top: line,
      left: line,
      bottom: line,
      right: line,
      insideHorizontal: line,
      insideVertical: line,
    },
  })
}

// Generate from the report projection only. No task descriptions, material bodies or opinions.
export function progressDocument(snapshot, projectName = null) {
  const { caseId, items, asOf, today } = snapshot
  const r = caseProgress(snapshot)
  const include = projectName !== null
  const stamp = asOf.replace('T', ' ').slice(0, 16)
  const intro = include
    ? '案件 #' + caseId + '　' + clean(projectName)
    : '案件 #' + caseId + '　已隐藏案名和任务标题'
  const dateText = (t) => {
    const due = taskDue(t, today)
    if (!t.due) return '未定'
    return due === '已逾期' || due === '今日到期' ? [t.due, due] : t.due
  }
  const children = [
    paragraph('团队办案进度表', { heading: HeadingLevel.TITLE, keepNext: true }),
    paragraph(intro),
    paragraph('统计时间为 ' + stamp + '（北京时间），共 ' + r.total + ' 项任务。'),
    paragraph(
      '待处理 ' +
        r.pending +
        ' 项，其中逾期 ' +
        r.late +
        ' 项，今日到期 ' +
        r.today +
        ' 项，期限未定 ' +
        r.undated +
        ' 项。',
    ),
    paragraph(
      '已办结 ' +
        r.done +
        ' 项，已撤回或拒收 ' +
        r.closed +
        ' 项。' +
        (r.total > r.closed ? '扣除撤回和拒收后，办结率为 ' + r.percent + '。' : '暂无有效任务。'),
    ),
  ]
  if (r.workloads.length) {
    children.push(
      heading('当前分工'),
      paragraph('待经办包括待接收、办理中和已退回的任务。提交后只计入待复核。', {
        keepNext: true,
      }),
      grid(
        [1940, 1580, 1580, 1580, 2680],
        [1, 2, 3],
        ['账号编号', '待经办', '待复核', '已逾期', '最早期限'],
        r.workloads.map((p) => ['#' + p.id, p.handle, p.review, p.overdue, p.earliest || '未定']),
      ),
    )
  }
  children.push(
    heading('任务明细'),
    grid(
      [3210, 1950, 1640, 1280, 1280],
      [],
      [include ? '任务编号与标题' : '任务编号', '办理期限', '当前状态', '经办人', '复核人'],
      items.map((t) => [
        '#' + t.id + (include ? '　' + clean(t.title) : ''),
        dateText(t),
        stages[t.stage],
        '#' + t.handlerId,
        t.reviewerId ? '#' + t.reviewerId : '无需复核',
      ]),
    ),
  )
  const style = (size, bold = false, before = 0) => ({
    run: { font, size, bold, color: '000000' },
    paragraph: { spacing: { before, after: 120, line: 264 } },
  })
  return Packer.toBlob(
    new Document({
      creator: '法智通',
      title: '团队办案进度表',
      styles: { default: { document: style(24), title: style(36, true), heading1: style(30, true, 240) } },
      sections: [
        {
          properties: {
            page: {
              size: { width: 12240, height: 15840 },
              margin: { left: 1440, right: 1440, top: 1440, bottom: 1440 },
            },
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      children: ['第 ', PageNumber.CURRENT, ' 页，共 ', PageNumber.TOTAL_PAGES, ' 页'],
                      font,
                      size: 20,
                      color: '445059',
                    }),
                  ],
                }),
              ],
            }),
          },
          children,
        },
      ],
    }),
  )
}
