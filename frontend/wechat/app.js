App({
  onLaunch() {
    if (!wx.canIUse('getUpdateManager')) return
    const updates = wx.getUpdateManager()
    updates.onUpdateReady(() => wx.showModal({
      title: '新版本已就绪', content: '重启将清空未提交的内容，是否继续？',
      success: result => { if (result.confirm) updates.applyUpdate() },
    }))
  },
})
