self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('TeamOur', {
      body: 'Ada pembaruan di ruang kerja Anda.',
      tag: 'teamour-inbox',
      icon: './mark.svg',
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow('./#/app/notifications'))
})
