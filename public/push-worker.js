/* global self, clients */

self.addEventListener("activate", (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener("push", (event) => {
  // The first delivery type is a fixed manual test.
  event.waitUntil(self.registration.showNotification("Pingisligan Fantasy", {
    body: "Test notification from Pingisligan Fantasy.",
    icon: "/branding/pwa-icon-192.png",
    tag: "pingisligan-push-test",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow("/dashboard"));
});
