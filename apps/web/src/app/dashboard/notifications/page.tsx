"use client";

import React, { useEffect, useState } from "react";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "https://used-car-api-hzmu.onrender.com";

interface NotificationItem {
  id: string;
  category: string;
  type: string;
  title: string;
  body: string;
  actionUrl?: string | null;
  isRead: boolean;
  createdAt: string;
}

const mapWebActionUrl = (actionUrl?: string | null): string => {
  if (!actionUrl) return "/dashboard/listings";
  if (actionUrl.startsWith("/profile/my-listings")) {
    const tab = actionUrl.split("tab=")[1];
    if (tab === "CORRECTION") return "/dashboard/listings?tab=correction";
    if (tab === "PASSIVE") return "/dashboard/listings?tab=past";
    return "/dashboard/listings";
  }
  if (actionUrl === "/profile/admin") return "/admin/listings";
  if (actionUrl === "/(tabs)/club") return "/club";
  if (actionUrl === "/(tabs)") return "/";
  return actionUrl;
};

export default function DashboardNotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"ALL" | "LISTING" | "MESSAGE" | "CLUB" | "ANNOUNCEMENT">("ALL");

  const fetchNotifications = async () => {
    const token = localStorage.getItem("accessToken");
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`${API_URL}/me/notifications?limit=100`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data?.items) ? data.items : []);
        setUnreadCount(Number(data?.unreadCount || 0));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const handleMarkAllRead = async () => {
    const token = localStorage.getItem("accessToken");
    if (!token) return;
    setUnreadCount(0);
    setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
    await fetch(`${API_URL}/me/notifications/read-all`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  };

  const handleClick = async (item: NotificationItem) => {
    const token = localStorage.getItem("accessToken");
    if (!item.isRead && token) {
      setUnreadCount((c) => Math.max(0, c - 1));
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)));
      await fetch(`${API_URL}/me/notifications/${item.id}/read`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    if (item.actionUrl) {
      window.location.href = mapWebActionUrl(item.actionUrl);
    }
  };

  const handleDelete = async (id: string) => {
    const token = localStorage.getItem("accessToken");
    setItems((prev) => prev.filter((x) => x.id !== id));
    if (token) {
      await fetch(`${API_URL}/me/notifications/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const filtered = items.filter((item) => {
    if (filter === "ALL") return true;
    if (filter === "LISTING") {
      return (
        item.category === "LISTING_MODERATION" ||
        item.category === "LISTING_EXPIRY" ||
        item.category === "LISTING_PROMOTION" ||
        item.type === "PRICE_DROP"
      );
    }
    if (filter === "MESSAGE") return item.type === "NEW_MESSAGE";
    if (filter === "CLUB") return item.category === "CLUB";
    return item.category === "ADMIN_ANNOUNCEMENT" || item.category === "ACCOUNT";
  });

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 px-4 py-8">
      <div className="max-w-3xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-black text-white flex items-center gap-2">
              <span>🔔 Bildirimler</span>
              {unreadCount > 0 && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30">
                  {unreadCount} okunmamış
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              İlan onayları, süre hatırlatmaları, mesajlar ve duyurular.
            </p>
          </div>
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllRead}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-orange-500/15 text-orange-400 border border-orange-500/30 hover:bg-orange-500/25 transition cursor-pointer"
            >
              ✓ Tümünü Okundu İşaretle
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {[
            { key: "ALL", label: "Tümü" },
            { key: "LISTING", label: "İlanlar" },
            { key: "MESSAGE", label: "Mesajlar" },
            { key: "CLUB", label: "Club" },
            { key: "ANNOUNCEMENT", label: "Duyurular" },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFilter(tab.key as any)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                filter === tab.key
                  ? "bg-orange-500 text-white"
                  : "bg-slate-900 text-slate-400 border border-white/10 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-400">
            Bildirimler hazırlanıyor...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-12 text-center">
            <p className="text-base font-bold text-slate-200">Henüz bildiriminiz yok</p>
            <p className="text-xs text-slate-400 mt-1">
              İlan onayları, süre bildirimleri ve mesajlarınız burada listelenir.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl border p-4 flex items-start justify-between gap-4 transition ${
                  !item.isRead
                    ? "bg-orange-500/5 border-orange-500/30"
                    : "bg-slate-900/60 border-white/10"
                }`}
              >
                <button
                  onClick={() => handleClick(item)}
                  className="flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {!item.isRead && (
                      <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                    )}
                    <h3 className="text-sm font-bold text-white">{item.title}</h3>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{item.body}</p>
                  <p className="text-[11px] text-slate-500 mt-2">
                    {new Date(item.createdAt).toLocaleString("tr-TR")}
                  </p>
                </button>
                <button
                  onClick={() => handleDelete(item.id)}
                  className="text-xs text-slate-500 hover:text-rose-400 transition px-2 py-1 cursor-pointer"
                  title="Sil"
                >
                  Sil
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
