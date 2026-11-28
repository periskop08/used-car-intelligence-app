"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { formatImageUrl } from "../utils/media";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "https://used-car-api-hzmu.onrender.com";

export default function Header() {
  const pathname = usePathname();
  const [user, setUser] = useState<{ email: string; subscriptionTier: string; role?: string } | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileAccordion, setMobileAccordion] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifUnreadCount, setNotifUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState<any[]>([]);
  useEffect(() => {
    document.documentElement.classList.remove("light");
    document.documentElement.classList.add("dark");
  }, []);

  const fetchUnreadCount = () => {
    const token = localStorage.getItem("accessToken");
    if (!token) return;
    fetch(`${API_URL}/conversations/unread-count`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (data && typeof data.unreadCount === "number") {
          setUnreadCount(data.unreadCount);
        }
      })
      .catch(() => {});

    fetch(`${API_URL}/me/notifications?limit=8`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          if (typeof data.unreadCount === "number") setNotifUnreadCount(data.unreadCount);
          if (Array.isArray(data.items)) setRecentNotifs(data.items);
        }
      })
      .catch(() => {});
  };

  const mapNotifWebUrl = (actionUrl?: string | null): string => {
    if (!actionUrl) return "/dashboard/notifications";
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

  const handleWebNotifClick = async (n: any) => {
    setNotifOpen(false);
    if (!n.isRead) {
      setNotifUnreadCount((c) => Math.max(0, c - 1));
      setRecentNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      const token = localStorage.getItem("accessToken");
      if (token) {
        fetch(`${API_URL}/me/notifications/${n.id}/read`, {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    }
    window.location.href = mapNotifWebUrl(n.actionUrl);
  };

  const handleWebMarkAllRead = async () => {
    const token = localStorage.getItem("accessToken");
    if (!token) return;
    setNotifUnreadCount(0);
    setRecentNotifs((prev) => prev.map((x) => ({ ...x, isRead: true })));
    fetch(`${API_URL}/me/notifications/read-all`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  };

  useEffect(() => {
    const savedUser = localStorage.getItem("user");
    if (savedUser) {
      try {
        setUser(JSON.parse(savedUser));
      } catch (e) {
        // Ignore corrupt storage
      }
    }

    const token = localStorage.getItem("accessToken");
    if (token) {
      fetch(`${API_URL}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(res => {
          if (res.status === 401) {
            localStorage.removeItem("accessToken");
            localStorage.removeItem("user");
            setUser(null);
            return null;
          }
          return res.ok ? res.json() : null;
        })
        .then(freshUser => {
          if (freshUser) {
            setUser(prev => {
              const updated = { ...prev, ...freshUser };
              localStorage.setItem("user", JSON.stringify(updated));
              return updated;
            });
          }
        })
        .catch(() => null);
    }

    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 10000);

    const handleUpdate = () => fetchUnreadCount();
    window.addEventListener("unread_messages_updated", handleUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener("unread_messages_updated", handleUpdate);
    };
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("user");
    localStorage.removeItem("accessToken");
    setUser(null);
    window.location.href = "/";
  };

  const toggleAccordion = (name: string) => {
    setMobileAccordion(mobileAccordion === name ? null : name);
  };

  // Active status helpers
  const isSorgulamaActive = pathname === "/" || pathname === "/comparison";
  const isKesfetActive = pathname === "/vehicle-guide" || pathname === "/aracini-bul" || pathname.startsWith("/kesfet/");
  const isIlanlarActive = pathname === "/listings" || pathname === "/listings/create" || pathname.startsWith("/listings/");
  const isPaketlerActive = pathname === "/pricing" || pathname === "/#packages";
  const isIsiCepteActive = pathname.startsWith("/isicepte-oneriyor");

  return (
    <header className="sticky top-0 z-50 glass border-b border-white/5 bg-[#020617]/85 backdrop-blur-xl px-4 md:px-8 py-2 flex items-center justify-between">
      
      {/* Left: Logo */}
      <a href="/" className="flex items-center gap-2 group/logo">
        <img 
          src="/logo.png" 
          alt="TorkScout" 
          className="h-9 w-auto object-contain transition-transform duration-300 group-hover/logo:scale-105" 
        />
      </a>

      {/* Middle: Desktop Navigation */}
      <nav className="hidden md:flex items-center gap-6">
        
        {/* 1. Araç Sorgulama Dropdown */}
        <div className="relative group">
          <button className={`text-xs font-medium transition flex items-center gap-1 cursor-pointer py-1 ${
            isSorgulamaActive ? "text-orange-500 font-bold" : "text-slate-300 hover:text-orange-500"
          }`}>
            <span>Araç Sorgulama</span>
            <span className="text-[7px] opacity-70">▼</span>
          </button>
          <div className="absolute left-0 top-full pt-3 w-52 hidden group-hover:block z-50 animate-in fade-in slide-in-from-top-1 duration-150">
            <div className="bg-[#0b0f19]/95 backdrop-blur-md border border-white/10 rounded-2xl shadow-2xl p-2 flex flex-col gap-1 relative">
              <div className="absolute top-0 left-6 -mt-1 w-2.5 h-2.5 bg-[#0b0f19] border-t border-l border-white/10 rotate-45" />
              <a href="/" className="px-4 py-3 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-2">
                <span>🔍</span> Araç Sorgulama
              </a>
              <a href="/comparison" className="px-4 py-3 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-2">
                <span>⚖️</span> Araç Karşılaştırma
              </a>
            </div>
          </div>
        </div>

        {/* 2. Keşfet Dropdown */}
        <div className="relative group">
          <button className={`text-sm font-semibold transition flex items-center gap-1 cursor-pointer py-1 ${
            isKesfetActive ? "text-orange-500 font-bold" : "text-slate-300 hover:text-orange-500"
          }`}>
            <span>Keşfet</span>
            <span className="text-[8px] opacity-70">▼</span>
          </button>
          <div className="absolute left-0 top-full pt-3 w-56 hidden group-hover:block z-50 animate-in fade-in slide-in-from-top-1 duration-150">
            <div className="bg-[#0b0f19]/95 backdrop-blur-md border border-white/10 rounded-2xl shadow-2xl p-2 flex flex-col gap-1 relative">
              <div className="absolute top-0 left-6 -mt-1 w-2.5 h-2.5 bg-[#0b0f19] border-t border-l border-white/10 rotate-45" />
              <a href="/vehicle-guide" className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-3">
                <img src="/icons/arac-rehberi-icon.png" alt="Araç Rehberi" className="w-6 h-6 rounded-md object-contain shrink-0" />
                <span>Araç Rehberi</span>
              </a>
              <a href="/aracini-bul" className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-3">
                <img src="/icons/aracini-bul-icon.png" alt="Aracını Bul" className="w-6 h-6 rounded-md object-contain shrink-0" />
                <span>Aracını Bul</span>
              </a>
              <a href="/kesfet/ilan-akisi" className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-3">
                <img src="/icons/akis-icon.png" alt="Akış" className="w-6 h-6 rounded-md object-contain shrink-0" />
                <span>Akış</span>
              </a>
            </div>
          </div>
        </div>

        {/* 3. İlanlar Dropdown */}
        <div className="relative group">
          <button className={`text-sm font-semibold transition flex items-center gap-1 cursor-pointer py-1 ${
            isIlanlarActive ? "text-orange-500 font-bold" : "text-slate-300 hover:text-orange-500"
          }`}>
            <span>İlanlar</span>
            <span className="text-[8px] opacity-70">▼</span>
          </button>
          <div className="absolute left-0 top-full pt-3 w-52 hidden group-hover:block z-50 animate-in fade-in slide-in-from-top-1 duration-150">
            <div className="bg-[#0b0f19]/95 backdrop-blur-md border border-white/10 rounded-2xl shadow-2xl p-2 flex flex-col gap-1 relative">
              <div className="absolute top-0 left-6 -mt-1 w-2.5 h-2.5 bg-[#0b0f19] border-t border-l border-white/10 rotate-45" />
              <a href="/listings" className="px-4 py-3 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-2">
                <span>🚗</span> Tüm İlanlar
              </a>
              <a href="/listings/urgent" className="px-4 py-3 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-2">
                <span>🚨</span> Acil İlanlar
              </a>
              <a href="/listings/showcase" className="px-4 py-3 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-2">
                <span>⭐</span> Vitrin İlanlar
              </a>
              <a href="/listings/create" className="px-4 py-3 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition flex items-center gap-2">
                <span>➕</span> İlan Ver
              </a>
            </div>
          </div>
        </div>

        {/* 4. Paketler */}
        <a href="/pricing" className={`text-sm font-semibold transition ${
          isPaketlerActive ? "text-orange-500 font-bold" : "text-slate-300 hover:text-orange-500"
        }`}>
          Paketler
        </a>

        {/* 5. İşi Cepte Öneriyor */}
        <a href="/isicepte-oneriyor" className={`text-sm font-semibold transition flex items-center gap-1 ${
          isIsiCepteActive ? "text-orange-500 font-bold border-b-2 border-orange-500 pb-0.5" : "text-slate-300 hover:text-orange-500"
        }`}>
          <span>İşi Cepte Öneriyor</span>
        </a>

        {/* 6. Tork Scout Club */}
        <a href="/club" className={`text-sm font-semibold transition flex items-center gap-1 ${
          pathname.startsWith("/club") ? "text-orange-500 font-bold border-b-2 border-orange-500 pb-0.5" : "text-slate-300 hover:text-orange-500"
        }`}>
          <span>Tork Scout Club</span>
        </a>

      </nav>

      {/* Right side area: profile or login */}
      <div className="flex items-center gap-4">
        
        {/* User profile dropdown or Sign In */}
        {user ? (
          <div className="flex items-center gap-3">
            {/* Notification Bell Dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setDropdownOpen(false);
                }}
                aria-label="Bildirimler"
                className="w-10 h-10 rounded-2xl bg-slate-900/60 border border-white/10 hover:border-orange-500/50 flex items-center justify-center text-slate-200 transition cursor-pointer relative"
              >
                <span className="text-base">🔔</span>
                {notifUnreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-black text-[10px] min-w-[20px] h-[20px] px-1 rounded-full flex items-center justify-center border-2 border-[#020617] shadow-lg shadow-red-500/30">
                    {notifUnreadCount > 99 ? "99+" : notifUnreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-3 w-80 sm:w-96 bg-[#0b0f19]/95 backdrop-blur-md border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">Bildirimler</span>
                        {notifUnreadCount > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-400">
                            {notifUnreadCount} yeni
                          </span>
                        )}
                      </div>
                      {notifUnreadCount > 0 && (
                        <button
                          onClick={handleWebMarkAllRead}
                          className="text-[11px] font-semibold text-orange-400 hover:text-orange-300 cursor-pointer"
                        >
                          Tümünü Oku
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-white/5">
                      {recentNotifs.length === 0 ? (
                        <div className="px-4 py-8 text-center text-xs text-slate-400">
                          Henüz bildiriminiz bulunmuyor.
                        </div>
                      ) : (
                        recentNotifs.map((n) => (
                          <button
                            key={n.id}
                            onClick={() => handleWebNotifClick(n)}
                            className={`w-full text-left px-4 py-3 hover:bg-white/5 transition cursor-pointer flex items-start gap-2.5 ${
                              !n.isRead ? "bg-orange-500/5" : ""
                            }`}
                          >
                            <span
                              className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                                !n.isRead ? "bg-orange-500" : "bg-transparent"
                              }`}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-slate-100 line-clamp-1">{n.title}</p>
                              <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">{n.body}</p>
                              <p className="text-[10px] text-slate-500 mt-1">
                                {new Date(n.createdAt).toLocaleString("tr-TR", {
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                    <a
                      href="/dashboard/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="block text-center py-2.5 text-xs font-bold text-orange-400 hover:bg-white/5 border-t border-white/10 transition"
                    >
                      Tüm Bildirimleri Gör →
                    </a>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
            <button
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="flex items-center gap-3 bg-slate-900/60 border border-white/10 px-4 py-2 rounded-2xl hover:border-orange-500/50 transition cursor-pointer select-none relative"
            >
              <div className="w-8 h-8 rounded-xl overflow-hidden bg-orange-600/25 border border-orange-500/30 flex items-center justify-center font-black text-orange-400 text-sm relative">
                {(user as any).profilePhotoUrl ? (
                  <img src={formatImageUrl((user as any).profilePhotoUrl)} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  ((user as any).firstName || user.email).slice(0, 2).toUpperCase()
                )}
              </div>

              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-black text-[10px] min-w-[20px] h-[20px] px-1 rounded-full flex items-center justify-center border-2 border-[#020617] shadow-lg shadow-red-500/30 animate-pulse">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}

              <div className="flex flex-col items-start hidden sm:flex">
                <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Hoş Geldiniz</span>
                <span className="text-xs font-bold text-slate-200">
                  {(() => {
                    const u = user as any;
                    if (u.displayNamePreference === "USERNAME" && u.username) return u.username;
                    if (u.displayNamePreference === "SHORT_NAME" && u.firstName) {
                      return `${u.firstName} ${u.lastName ? u.lastName[0] + '.' : ''}`.trim();
                    }
                    if (u.firstName || u.lastName) {
                      return `${u.firstName || ''} ${u.lastName || ''}`.trim();
                    }
                    return u.email.split('@')[0];
                  })()}
                </span>
              </div>
              <span className="text-[10px] text-slate-500">▼</span>
            </button>

            {dropdownOpen && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setDropdownOpen(false)} 
                />
                <div className="absolute right-0 mt-3 w-56 bg-[#0b0f19]/95 backdrop-blur-md border border-white/10 rounded-2xl shadow-2xl p-2 flex flex-col gap-1 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="absolute top-0 right-6 -mt-1 w-2.5 h-2.5 bg-[#0b0f19] border-t border-l border-white/10 rotate-45" />
                  
                  <div className="px-3 py-2.5 border-b border-white/5 mb-1 flex flex-col">
                    <span className="text-xs text-slate-400 truncate font-semibold">{user.email}</span>
                    <div className="flex items-center justify-between mt-1.5 gap-2">
                      <span className={`text-[9px] w-fit px-1.5 py-0.5 rounded font-mono font-bold ${
                        user.subscriptionTier === 'PROFESYONEL' || user.subscriptionTier === 'PREMIUM'
                          ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' 
                          : user.subscriptionTier === 'YETKIN' || user.subscriptionTier === 'STANDARD'
                          ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                          : 'bg-slate-800 text-slate-300 border border-white/10'
                      }`}>
                        {user.subscriptionTier === 'TANISMA' ? 'TANIŞMA' : user.subscriptionTier === 'YETKIN' ? 'YETKİN' : user.subscriptionTier === 'PROFESYONEL' ? 'PROFESYONEL' : user.subscriptionTier}
                      </span>
                    </div>
                  </div>

                  {user.role === 'ADMIN' && (
                    <a
                      href="/admin"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-red-400 bg-red-550/5 hover:bg-red-500/10 transition mb-1"
                    >
                      <span>🛠️ Admin Paneli</span>
                      <span>→</span>
                    </a>
                  )}

                  <a
                    href="/dashboard/listings"
                    onClick={() => setDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    <span>Dashboard</span>
                    <span className="text-slate-500">→</span>
                  </a>

                  <a
                    href="/dashboard/listings"
                    onClick={() => setDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    <span>İlanlarım</span>
                    <span className="text-slate-500">→</span>
                  </a>

                  <a
                    href="/dashboard/favorites"
                    onClick={() => setDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    <span>Favori İlanlarım</span>
                    <span className="text-slate-500">→</span>
                  </a>

                  <a
                    href="/dashboard/favorites/reports"
                    onClick={() => setDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    <span>Favori Raporlarım</span>
                    <span className="text-slate-500">→</span>
                  </a>

                  <a
                    href="/dashboard/messages"
                    onClick={() => setDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    <div className="flex items-center gap-2">
                      <span>Mesajlarım</span>
                      {unreadCount > 0 && (
                        <span className="bg-red-500/20 border border-red-500/30 text-red-400 font-bold px-2 py-0.5 rounded-full text-[10px]">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                    <span className="text-slate-500">→</span>
                  </a>

                  <a
                    href="/dashboard/subscription"
                    onClick={() => setDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    <span>Paketim</span>
                    <span className="text-slate-500">→</span>
                  </a>

                  <a
                    href="/dashboard/account/personal-info"
                    onClick={() => setDropdownOpen(false)}
                    className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    <span>Kişisel Bilgilerim</span>
                    <span className="text-slate-500">→</span>
                  </a>

                  <div className="border-t border-white/5 my-1" />

                  <button
                    onClick={() => {
                      setDropdownOpen(false);
                      handleLogout();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-red-400 hover:bg-red-500/10 transition"
                  >
                    Çıkış Yap
                  </button>
                </div>
              </>
            )}
            </div>
          </div>
        ) : (
          <div className="hidden md:flex items-center gap-2.5">
            <a
              href="/register?redirect=/listings/create"
              className="text-xs font-bold px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white shadow-lg shadow-orange-500/20 transition flex items-center gap-1 cursor-pointer"
            >
              <span>📢 Ücretsiz İlan Ver</span>
            </a>
            <a
              href="/login"
              className="text-xs font-semibold text-slate-300 hover:text-white px-3 py-1.5 border border-white/10 hover:bg-white/5 rounded-xl transition cursor-pointer"
            >
              Giriş Yap
            </a>
            <a
              href="/register"
              className="text-xs font-semibold text-slate-300 hover:text-white px-3 py-1.5 border border-white/10 hover:bg-white/5 rounded-xl transition cursor-pointer"
            >
              Kayıt Ol
            </a>
          </div>
        )}


        {/* Mobile Hamburger Toggle Button */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="md:hidden flex items-center justify-center p-2 rounded-xl border border-white/10 hover:border-orange-500/40 text-slate-300 hover:text-white transition cursor-pointer"
        >
          {mobileMenuOpen ? (
            <span className="text-lg">✕</span>
          ) : (
            <span className="text-lg">☰</span>
          )}
        </button>

      </div>

      {/* Mobile Drawer (Menu Overlay) */}
      {mobileMenuOpen && (
        <>
          <div 
            className="fixed inset-0 top-[77px] bg-black/60 backdrop-blur-sm z-40 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed top-[77px] right-0 bottom-0 w-80 bg-[#070b14]/95 backdrop-blur-xl border-l border-white/5 shadow-2xl p-6 flex flex-col gap-6 overflow-y-auto z-40 md:hidden animate-in slide-in-from-right duration-300">
            
            {/* Mobile Accordion Menu */}
            <div className="flex flex-col gap-4">
              
              {/* 1. Araç Sorgulama Accordion */}
              <div className="flex flex-col border-b border-white/5 pb-3">
                <button
                  onClick={() => toggleAccordion("sorgulama")}
                  className={`w-full flex items-center justify-between text-left text-sm font-bold transition py-2 ${
                    isSorgulamaActive ? "text-orange-400" : "text-slate-200"
                  }`}
                >
                  <span>Araç Sorgulama</span>
                  <span className="text-xs">{mobileAccordion === "sorgulama" ? "▲" : "▼"}</span>
                </button>
                {mobileAccordion === "sorgulama" && (
                  <div className="flex flex-col gap-3 pl-4 mt-2 animate-in fade-in duration-200">
                    <a href="/" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                      🔍 Araç Sorgulama
                    </a>
                    <a href="/comparison" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                      ⚖️ Araç Karşılaştırma
                    </a>
                  </div>
                )}
              </div>

              {/* 2. Keşfet Accordion */}
              <div className="flex flex-col border-b border-white/5 pb-3">
                <button
                  onClick={() => toggleAccordion("kesfet")}
                  className={`w-full flex items-center justify-between text-left text-sm font-bold transition py-2 ${
                    isKesfetActive ? "text-orange-400" : "text-slate-200"
                  }`}
                >
                  <span>Keşfet</span>
                  <span className="text-xs">{mobileAccordion === "kesfet" ? "▲" : "▼"}</span>
                </button>
                {mobileAccordion === "kesfet" && (
                  <div className="flex flex-col gap-3 pl-4 mt-2 animate-in fade-in duration-200">
                    <a href="/vehicle-guide" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition flex items-center gap-2.5">
                      <img src="/icons/arac-rehberi-icon.png" alt="Araç Rehberi" className="w-5 h-5 rounded object-contain shrink-0" />
                      <span>Araç Rehberi</span>
                    </a>
                    <a href="/aracini-bul" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition flex items-center gap-2.5">
                      <img src="/icons/aracini-bul-icon.png" alt="Aracını Bul" className="w-5 h-5 rounded object-contain shrink-0" />
                      <span>Aracını Bul</span>
                    </a>
                    <a href="/kesfet/ilan-akisi" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition flex items-center gap-2.5">
                      <img src="/icons/akis-icon.png" alt="Akış" className="w-5 h-5 rounded object-contain shrink-0" />
                      <span>Akış</span>
                    </a>
                  </div>
                )}
              </div>

              {/* 3. İlanlar Accordion */}
              <div className="flex flex-col border-b border-white/5 pb-3">
                <button
                  onClick={() => toggleAccordion("ilanlar")}
                  className={`w-full flex items-center justify-between text-left text-sm font-bold transition py-2 ${
                    isIlanlarActive ? "text-orange-400" : "text-slate-200"
                  }`}
                >
                  <span>İlanlar</span>
                  <span className="text-xs">{mobileAccordion === "ilanlar" ? "▲" : "▼"}</span>
                </button>
                {mobileAccordion === "ilanlar" && (
                  <div className="flex flex-col gap-3 pl-4 mt-2 animate-in fade-in duration-200">
                    <a href="/listings" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                      🚗 Tüm İlanlar
                    </a>
                    <a href="/listings/urgent" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                      🚨 Acil İlanlar
                    </a>
                    <a href="/listings/showcase" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                      ⭐ Vitrin İlanlar
                    </a>
                    <a href="/listings/create" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                      ➕ İlan Ver
                    </a>
                  </div>
                )}
              </div>

              {/* 4. Paketler */}
              <div className="border-b border-white/5 pb-3 py-2">
                <a
                  href="/pricing"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`text-sm font-bold transition block ${
                    isPaketlerActive ? "text-orange-400" : "text-slate-200 hover:text-orange-400"
                  }`}
                >
                  Paketler
                </a>
              </div>

              {/* 5. İşi Cepte Öneriyor */}
              <div className="border-b border-white/5 pb-3 py-2">
                <a
                  href="/isicepte-oneriyor"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`text-sm font-bold transition block ${
                    isIsiCepteActive ? "text-orange-400" : "text-slate-200 hover:text-orange-400"
                  }`}
                >
                  İşi Cepte Öneriyor
                </a>
              </div>

              {/* 5. Hesabım Accordion (Only visible when logged in) */}
              {user ? (
                <div className="flex flex-col border-b border-white/5 pb-3">
                  <button
                    onClick={() => toggleAccordion("hesap")}
                    className="w-full flex items-center justify-between text-left text-sm font-bold text-slate-200 transition py-2"
                  >
                    <span>Hesabım</span>
                    <span className="text-xs">{mobileAccordion === "hesap" ? "▲" : "▼"}</span>
                  </button>
                  {mobileAccordion === "hesap" && (
                    <div className="flex flex-col gap-3 pl-4 mt-2 animate-in fade-in duration-200">
                      <a href="/dashboard" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                        Dashboard
                      </a>
                      <a href="/dashboard/listings" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                        İlanlarım
                      </a>
                      <a href="/dashboard/favorites" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                        Favori İlanlarım
                      </a>
                      <a href="/dashboard/favorites/reports" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                        Favori Raporlarım
                      </a>
                      <a href="/dashboard/messages" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                        Mesajlarım
                      </a>
                      <a href="/dashboard/subscription" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                        Paketim
                      </a>
                      <a href="/dashboard/account/personal-info" onClick={() => setMobileMenuOpen(false)} className="text-xs font-semibold text-slate-400 hover:text-white transition">
                        Kişisel Bilgilerim
                      </a>
                      <button
                        onClick={() => {
                          setMobileMenuOpen(false);
                          handleLogout();
                        }}
                        className="text-left text-xs font-bold text-red-400 hover:text-red-300 transition mt-1"
                      >
                        Çıkış Yap
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 pt-2">
                  <a
                    href="/register?redirect=/listings/create"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-xs font-bold text-white transition shadow-lg shadow-orange-500/20 flex items-center justify-center gap-1.5"
                  >
                    <span>📢 Ücretsiz İlan Ver</span>
                  </a>
                  <a
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2.5 rounded-xl border border-white/10 text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    Giriş Yap
                  </a>
                  <a
                    href="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2.5 rounded-xl border border-white/10 text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white transition"
                  >
                    Kayıt Ol
                  </a>
                </div>
              )}

            </div>

          </div>
        </>
      )}

    </header>
  );
}
