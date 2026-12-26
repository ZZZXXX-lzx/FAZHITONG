import { ElMessage } from 'element-plus'
import { buildDocx, downloadBlob } from '@/utils/docx'

export function canSave(content) {
  if (!content?.trim()) {
    ElMessage.warning('请填写文书正文')
    return false
  }
  if (new TextEncoder().encode(content).length > 65535) {
    ElMessage.warning('文书正文超过 65,535 字节，请精简后再保存')
    return false
  }
  return true
}

export async function downloadWord(name, content) {
  if (!content?.trim()) return ElMessage.warning('当前文书缺少正文，无法下载')
  try {
    const title = name?.trim() || '法律文书'
    const blob = await buildDocx(title, content)
    const fileName = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 70)
    downloadBlob(blob, `${fileName}.docx`)
    ElMessage.success('已开始下载 Word 文档')
  } catch {
    ElMessage.error('Word 下载失败，请稍后重试')
  }
}
