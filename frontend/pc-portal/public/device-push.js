// Push messages only signal a change. No account, title or body is displayed.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('法智通', {
    body: '你有新消息，请登录消息中心查看。', tag: 'fzt-new', icon: '/favicon.svg',
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow('/notifications'))
})
