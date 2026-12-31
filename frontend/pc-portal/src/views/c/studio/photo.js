// Redraw instead of retaining the original file, filename or camera metadata.
export async function photoRecord(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 15 * 1024 * 1024)
    throw Error('请选择 15 MiB 以内的 JPEG、PNG 或 WebP 图片')
  const url = URL.createObjectURL(file)
  try {
    const photo = new Image()
    photo.src = url
    await photo.decode()
    const scale = Math.min(1, 1600 / Math.max(photo.naturalWidth, photo.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height)
    const preview = canvas.toDataURL('image/jpeg', 0.8)
    if (!preview.startsWith('data:image/jpeg;base64,')) throw Error('图片压缩失败')
    return { name:'现场图片 ' + new Date().toLocaleString('zh-CN'), preview,
      text:'', pages:1, purpose:'', origin:'图片压缩副本', verified:false }
  } finally { URL.revokeObjectURL(url) }
}
