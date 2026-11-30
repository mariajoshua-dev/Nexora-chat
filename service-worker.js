self.addEventListener("install", (event) => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
    event.respondWith(fetch(event.request));
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const data = event.notification.data || {};
    const targetUrl = new URL(data.url || "./index.html", self.location.origin);
    event.waitUntil(
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
            const existingClient = clients.find((client) => {
                const clientUrl = new URL(client.url);
                return clientUrl.origin === targetUrl.origin && clientUrl.pathname === targetUrl.pathname;
            });
            if (existingClient) {
                if (data.view === "notifications") existingClient.postMessage({ type: "NEXORA_OPEN_NOTIFICATIONS" });
                return existingClient.focus();
            }
            if (data.view === "notifications") targetUrl.searchParams.set("view", "notifications");
            return self.clients.openWindow(targetUrl.href);
        })
    );
});
