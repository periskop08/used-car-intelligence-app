'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { UnifiedAdminSidebar } from './components/UnifiedAdminSidebar';
import { API_URL } from '@/utils/apiConfig';

interface PendingSummary {
  pendingListings: number;
  pendingClubPosts: number;
  pendingClubReports: number;
  totalPending: number;
  checkedAt?: string;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingSummary, setPendingSummary] = useState<PendingSummary | null>(null);
  const [newDeltaAlert, setNewDeltaAlert] = useState<string | null>(null);
  const prevSummaryRef = useRef<PendingSummary | null>(null);

  useEffect(() => {
    const savedToken = localStorage.getItem('accessToken');
    if (!savedToken) {
      router.push('/login?redirect=' + encodeURIComponent(pathname));
      return;
    }

    // Verify token validity against backend to prevent stale 401 states
    fetch(`${API_URL}/users/me`, {
      headers: { Authorization: `Bearer ${savedToken}` },
    })
      .then((res) => {
        if (res.status === 401) {
          // Token is expired or revoked
          localStorage.removeItem('accessToken');
          localStorage.removeItem('token');
          router.push('/login?redirect=' + encodeURIComponent(pathname) + '&expired=1');
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then((freshUser) => {
        if (!freshUser) {
          // Fallback to cached user if offline or network glitch
          const savedUser = localStorage.getItem('user');
          if (savedUser) {
            try {
              const parsed = JSON.parse(savedUser);
              if (parsed.role !== 'ADMIN' && parsed.role !== 'SUPER_ADMIN' && parsed.role !== 'MODERATOR') {
                setErrorMsg('Bu alana erişim yetkiniz bulunmamaktadır. Yalnızca yetkili yönetici hesapları girebilir.');
                setLoading(false);
              } else {
                setIsAdmin(true);
                setLoading(false);
              }
            } catch {
              setErrorMsg('Oturum bilgisi doğrulanamadı.');
              setLoading(false);
            }
          }
          return;
        }

        localStorage.setItem('user', JSON.stringify(freshUser));
        if (freshUser.role !== 'ADMIN' && freshUser.role !== 'SUPER_ADMIN' && freshUser.role !== 'MODERATOR') {
          setErrorMsg('Bu alana erişim yetkiniz bulunmamaktadır. Yalnızca yetkili yönetici hesapları girebilir.');
          setLoading(false);
        } else {
          setIsAdmin(true);
          setLoading(false);
        }
      })
      .catch(() => {
        // Network fallback
        const savedUser = localStorage.getItem('user');
        if (savedUser) {
          try {
            const parsed = JSON.parse(savedUser);
            if (parsed.role === 'ADMIN' || parsed.role === 'SUPER_ADMIN' || parsed.role === 'MODERATOR') {
              setIsAdmin(true);
            }
          } catch {}
        }
        setLoading(false);
      });
  }, [pathname, router]);

  useEffect(() => {
    if (!isAdmin) return;

    const pollPendingSummary = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const token = localStorage.getItem('accessToken');
      if (!token) return;
      try {
        const res = await fetch(`${API_URL}/admin/notifications/pending-summary`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data: PendingSummary = await res.json();
        const prev = prevSummaryRef.current;
        if (prev) {
          const listingDiff = data.pendingListings - prev.pendingListings;
          const clubDiff = data.pendingClubPosts - prev.pendingClubPosts;
          const reportDiff = data.pendingClubReports - prev.pendingClubReports;
          const parts: string[] = [];
          if (listingDiff > 0) parts.push(`+${listingDiff} yeni ilan onayı`);
          if (clubDiff > 0) parts.push(`+${clubDiff} yeni Club gönderisi`);
          if (reportDiff > 0) parts.push(`+${reportDiff} yeni şikayet`);
          if (parts.length > 0) {
            setNewDeltaAlert(`Yeni talep geldi: ${parts.join(', ')}`);
          }
        }
        prevSummaryRef.current = data;
        setPendingSummary(data);
      } catch {
        // silent background poll
      }
    };

    pollPendingSummary();
    const interval = setInterval(pollPendingSummary, 25_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pollPendingSummary();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isAdmin]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#020617] text-white flex items-center justify-center">
        <div className="p-8 bg-slate-900/60 border border-white/10 rounded-2xl text-center space-y-3">
          <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-300">Yönetici yetkileri kontrol ediliyor...</p>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="min-h-screen bg-[#020617] text-white flex flex-col">
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full p-8 bg-rose-500/10 border border-rose-500/20 rounded-3xl text-center space-y-4">
            <div className="w-12 h-12 bg-rose-500/20 text-rose-400 rounded-2xl flex items-center justify-center mx-auto text-xl font-bold">
              🚫
            </div>
            <h1 className="text-lg font-black text-white">Erişim Engellendi</h1>
            <p className="text-xs font-semibold text-rose-300 leading-relaxed">{errorMsg}</p>
            <a
              href="/"
              className="inline-block px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition"
            >
              Ana Sayfaya Dön
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 flex flex-col font-sans">
      <div className="flex-1 flex flex-col lg:flex-row w-full">
        <UnifiedAdminSidebar />
        <main className="flex-1 p-4 lg:p-8 min-w-0 bg-gradient-to-b from-[#03081b] to-[#020617]">
          {newDeltaAlert && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-orange-500/15 border border-orange-500/40 flex flex-wrap items-center justify-between gap-3 shadow-lg shadow-orange-500/10">
              <div className="flex items-center gap-2.5 text-xs font-bold text-orange-200">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-ping shrink-0" />
                <span>🔔 {newDeltaAlert}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.location.reload()}
                  className="px-3.5 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold transition cursor-pointer"
                >
                  ↻ Listeyi Güncelle
                </button>
                <button
                  onClick={() => setNewDeltaAlert(null)}
                  className="px-2 py-1 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
          {pendingSummary && pendingSummary.totalPending > 0 && !newDeltaAlert && (
            <div className="mb-4 px-4 py-2 rounded-xl bg-slate-900/70 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Canlı Kuyruk Takibi (25 sn)
                </span>
                {pendingSummary.pendingListings > 0 && (
                  <a href="/admin/listings" className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold hover:bg-amber-500/25 transition">
                    📋 {pendingSummary.pendingListings} Bekleyen İlan
                  </a>
                )}
                {pendingSummary.pendingClubPosts > 0 && (
                  <a href="/admin/club/posts" className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold hover:bg-sky-500/25 transition">
                    💬 {pendingSummary.pendingClubPosts} Club Gönderisi
                  </a>
                )}
                {pendingSummary.pendingClubReports > 0 && (
                  <a href="/admin/club/reports" className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 font-bold hover:bg-rose-500/25 transition">
                    🚨 {pendingSummary.pendingClubReports} Açık Şikayet
                  </a>
                )}
              </div>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
