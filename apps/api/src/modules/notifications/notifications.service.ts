import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { ListingStatus, PromotionLifecycleStatus } from '@prisma/client';

export type NotificationCategory =
  | 'LISTING_MODERATION'
  | 'LISTING_EXPIRY'
  | 'LISTING_PROMOTION'
  | 'LISTING_INTERACTION'
  | 'CLUB'
  | 'ACCOUNT'
  | 'ADMIN_ANNOUNCEMENT';

export interface NotifyUserPayload {
  userId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
  actionUrl?: string;
  metadata?: Record<string, any>;
  dedupeKey?: string;
  sendPush?: boolean;
}

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private expiryTimer: NodeJS.Timeout | null = null;
  private initialBootTimer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    // Run expiry notification sweep 90s after boot, then every 60 minutes
    this.initialBootTimer = setTimeout(() => {
      this.runScheduledExpiryChecks().catch((err) =>
        this.logger.warn(`Initial expiry notification sweep failed: ${err?.message || err}`),
      );
    }, 90_000);

    this.expiryTimer = setInterval(() => {
      this.runScheduledExpiryChecks().catch((err) =>
        this.logger.warn(`Scheduled expiry notification sweep failed: ${err?.message || err}`),
      );
    }, 60 * 60 * 1000);
  }

  onModuleDestroy() {
    if (this.initialBootTimer) clearTimeout(this.initialBootTimer);
    if (this.expiryTimer) clearInterval(this.expiryTimer);
  }

  /**
   * Creates an in-app UserNotification (deduplicated if dedupeKey provided)
   * and dispatches Expo Push Notifications to all active device tokens.
   */
  async notifyUser(payload: NotifyUserPayload) {
    if (!payload.userId) return null;

    try {
      // Deduplication check
      if (payload.dedupeKey) {
        const existing = await this.prisma.userNotification.findUnique({
          where: { dedupeKey: payload.dedupeKey },
          select: { id: true },
        });
        if (existing) {
          return null;
        }
      }

      const created = await this.prisma.userNotification.create({
        data: {
          userId: payload.userId,
          category: payload.category,
          type: payload.type,
          title: payload.title,
          body: payload.body,
          entityType: payload.entityType || null,
          entityId: payload.entityId || null,
          actionUrl: payload.actionUrl || null,
          metadata: payload.metadata ?? undefined,
          dedupeKey: payload.dedupeKey || null,
        },
      });

      if (payload.sendPush !== false) {
        this.dispatchExpoPush([payload.userId], {
          title: payload.title,
          body: payload.body,
          data: {
            notificationId: created.id,
            category: payload.category,
            type: payload.type,
            entityType: payload.entityType,
            entityId: payload.entityId,
            actionUrl: payload.actionUrl,
          },
        }).catch((e) => this.logger.warn(`Expo push dispatch warning: ${e?.message || e}`));
      }

      return created;
    } catch (err: any) {
      // Unique constraint violation on dedupeKey under race condition — safely ignore
      if (err?.code === 'P2002') return null;
      this.logger.warn(`notifyUser failed for ${payload.userId}: ${err?.message || err}`);
      return null;
    }
  }

  async notifyManyUsers(
    userIds: string[],
    payload: Omit<NotifyUserPayload, 'userId' | 'dedupeKey'>,
  ) {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    if (uniqueIds.length === 0) return { count: 0 };

    try {
      const result = await this.prisma.userNotification.createMany({
        data: uniqueIds.map((userId) => ({
          userId,
          category: payload.category,
          type: payload.type,
          title: payload.title,
          body: payload.body,
          entityType: payload.entityType || null,
          entityId: payload.entityId || null,
          actionUrl: payload.actionUrl || null,
          metadata: payload.metadata ?? undefined,
        })),
      });

      if (payload.sendPush !== false) {
        this.dispatchExpoPush(uniqueIds, {
          title: payload.title,
          body: payload.body,
          data: {
            category: payload.category,
            type: payload.type,
            entityType: payload.entityType,
            entityId: payload.entityId,
            actionUrl: payload.actionUrl,
          },
        }).catch((e) => this.logger.warn(`Batch Expo push warning: ${e?.message || e}`));
      }

      return { count: result.count };
    } catch (err: any) {
      this.logger.warn(`notifyManyUsers failed: ${err?.message || err}`);
      return { count: 0 };
    }
  }

  async getUserNotifications(userId: string, page = 1, limit = 30) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));
    const skip = (safePage - 1) * safeLimit;

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.userNotification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: safeLimit,
      }),
      this.prisma.userNotification.count({ where: { userId } }),
      this.prisma.userNotification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      items,
      total,
      unreadCount,
      page: safePage,
      limit: safeLimit,
    };
  }

  async getUnreadCount(userId: string) {
    const unreadCount = await this.prisma.userNotification.count({
      where: { userId, isRead: false },
    });
    return { unreadCount };
  }

  async markAsRead(userId: string, notificationId: string) {
    await this.prisma.userNotification.updateMany({
      where: { id: notificationId, userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { success: true };
  }

  async markAllAsRead(userId: string) {
    const res = await this.prisma.userNotification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { success: true, updatedCount: res.count };
  }

  async deleteNotification(userId: string, notificationId: string) {
    await this.prisma.userNotification.deleteMany({
      where: { id: notificationId, userId },
    });
    return { success: true };
  }

  async registerPushToken(userId: string, token: string, platform = 'ios') {
    const cleanToken = (token || '').trim();
    if (!cleanToken) return { success: false };

    await this.prisma.userPushToken.upsert({
      where: { token: cleanToken },
      update: {
        userId,
        platform: platform || 'ios',
        isActive: true,
      },
      create: {
        userId,
        token: cleanToken,
        platform: platform || 'ios',
        isActive: true,
      },
    });
    return { success: true };
  }

  async unregisterPushToken(userId: string, token: string) {
    const cleanToken = (token || '').trim();
    if (!cleanToken) return { success: false };
    await this.prisma.userPushToken.updateMany({
      where: { userId, token: cleanToken },
      data: { isActive: false },
    });
    return { success: true };
  }

  /**
   * Notifies all active ADMIN / SUPER_ADMIN accounts (in-app + Expo Push).
   */
  async notifyAdmins(payload: Omit<NotifyUserPayload, 'userId' | 'dedupeKey'>) {
    try {
      const admins = await this.prisma.user.findMany({
        where: {
          isActive: true,
          role: { in: ['ADMIN', 'SUPER_ADMIN'] as any },
        },
        select: { id: true },
        take: 100,
      });
      const adminIds = admins.map((a) => a.id);
      if (adminIds.length === 0) return { count: 0 };
      return this.notifyManyUsers(adminIds, payload);
    } catch (err: any) {
      this.logger.warn(`notifyAdmins failed: ${err?.message || err}`);
      return { count: 0 };
    }
  }

  /**
   * Lightweight count-only summary for Admin Panel Smart Polling (every 25s).
   */
  async getAdminPendingSummary() {
    const [pendingListings, pendingClubPosts, pendingClubReports] = await Promise.all([
      this.prisma.vehicleListing.count({
        where: {
          status: { in: ['PENDING_REVIEW', 'PENDING_APPROVAL', 'DETAILED_REVIEW'] as any },
        },
      }),
      this.prisma.clubPost
        .count({ where: { status: 'PENDING_REVIEW' as any } })
        .catch(() => 0),
      (this.prisma as any).clubReport
        ? (this.prisma as any).clubReport
            .count({ where: { status: 'OPEN' } })
            .catch(() => 0)
        : Promise.resolve(0),
    ]);

    return {
      pendingListings,
      pendingClubPosts,
      pendingClubReports,
      totalPending: pendingListings + pendingClubPosts + pendingClubReports,
      checkedAt: new Date().toISOString(),
    };
  }

  /**
   * Sends push notifications via Expo Push API in chunks of 100.
   * Automatically deactivates invalid / unregistered device tokens.
   */
  private async dispatchExpoPush(
    userIds: string[],
    message: { title: string; body: string; data?: Record<string, any> },
  ) {
    if (userIds.length === 0) return;

    const tokens = await this.prisma.userPushToken.findMany({
      where: {
        userId: { in: userIds },
        isActive: true,
      },
      select: { id: true, token: true },
    });

    const validTokens = tokens.filter(
      (t) => t.token.startsWith('ExponentPushToken[') || t.token.startsWith('ExpoPushToken['),
    );
    if (validTokens.length === 0) return;

    const chunkSize = 100;
    for (let i = 0; i < validTokens.length; i += chunkSize) {
      const chunk = validTokens.slice(i, i + chunkSize);
      const bodyPayload = chunk.map((t) => ({
        to: t.token,
        sound: 'default',
        title: message.title,
        body: message.body,
        data: message.data || {},
        priority: 'high',
      }));

      try {
        const res = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Accept-encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(bodyPayload),
        });

        if (res.ok) {
          const json: any = await res.json().catch(() => null);
          const tickets = Array.isArray(json?.data) ? json.data : [];
          const deadTokenIds: string[] = [];
          tickets.forEach((ticket: any, idx: number) => {
            if (
              ticket?.status === 'error' &&
              ticket?.details?.error === 'DeviceNotRegistered' &&
              chunk[idx]
            ) {
              deadTokenIds.push(chunk[idx].id);
            }
          });
          if (deadTokenIds.length > 0) {
            await this.prisma.userPushToken.updateMany({
              where: { id: { in: deadTokenIds } },
              data: { isActive: false },
            });
          }
        }
      } catch (err: any) {
        this.logger.warn(`Expo Push API network error: ${err?.message || err}`);
      }
    }
  }

  /**
   * Periodic sweep for listing expiration reminders (7d, 3d, 24h, expired)
   * and promotional package expiration reminders (24h).
   */
  async runScheduledExpiryChecks() {
    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    // 1. Active listings expiring within 7 days
    const expiringListings = await this.prisma.vehicleListing.findMany({
      where: {
        status: ListingStatus.ACTIVE,
        expiresAt: {
          gt: now,
          lte: in7Days,
        },
      },
      select: {
        id: true,
        title: true,
        sellerId: true,
        expiresAt: true,
      },
      take: 200,
    });

    for (const l of expiringListings) {
      if (!l.expiresAt) continue;
      const hoursLeft = (l.expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60);
      const expiryTag = l.expiresAt.toISOString().slice(0, 10);

      if (hoursLeft <= 24) {
        await this.notifyUser({
          userId: l.sellerId,
          category: 'LISTING_EXPIRY',
          type: 'LISTING_EXPIRING_1D',
          title: 'İlan Süreniz Yarın Doluyor',
          body: `"${l.title}" ilanınızın yayın süresi 24 saat içinde sona erecek.`,
          entityType: 'LISTING',
          entityId: l.id,
          actionUrl: '/profile/my-listings?tab=ACTIVE',
          dedupeKey: `listing_expiry_1d_${l.id}_${expiryTag}`,
        });
      } else if (hoursLeft <= 72) {
        await this.notifyUser({
          userId: l.sellerId,
          category: 'LISTING_EXPIRY',
          type: 'LISTING_EXPIRING_3D',
          title: 'İlan Süresine Son 3 Gün',
          body: `"${l.title}" ilanınızın yayın süresinin dolmasına 3 gün kaldı.`,
          entityType: 'LISTING',
          entityId: l.id,
          actionUrl: '/profile/my-listings?tab=ACTIVE',
          dedupeKey: `listing_expiry_3d_${l.id}_${expiryTag}`,
        });
      } else {
        await this.notifyUser({
          userId: l.sellerId,
          category: 'LISTING_EXPIRY',
          type: 'LISTING_EXPIRING_7D',
          title: 'İlan Süresi Hatırlatması (7 Gün)',
          body: `"${l.title}" ilanınızın yayın süresinin dolmasına 7 gün kaldı.`,
          entityType: 'LISTING',
          entityId: l.id,
          actionUrl: '/profile/my-listings?tab=ACTIVE',
          dedupeKey: `listing_expiry_7d_${l.id}_${expiryTag}`,
        });
      }
    }

    // 2. Expired active listings -> transition to EXPIRED and notify seller
    const expiredListings = await this.prisma.vehicleListing.findMany({
      where: {
        status: ListingStatus.ACTIVE,
        expiresAt: { lte: now },
      },
      select: {
        id: true,
        title: true,
        sellerId: true,
        expiresAt: true,
      },
      take: 100,
    });

    for (const l of expiredListings) {
      await this.prisma.vehicleListing.update({
        where: { id: l.id },
        data: { status: ListingStatus.EXPIRED },
      });
      const expiryTag = (l.expiresAt || now).toISOString().slice(0, 10);
      await this.notifyUser({
        userId: l.sellerId,
        category: 'LISTING_EXPIRY',
        type: 'LISTING_EXPIRED',
        title: 'İlan Yayın Süresi Doldu',
        body: `"${l.title}" ilanınızın yayın süresi doldu ve geçmiş ilanlara taşındı.`,
        entityType: 'LISTING',
        entityId: l.id,
        actionUrl: '/profile/my-listings?tab=PASSIVE',
        dedupeKey: `listing_expired_${l.id}_${expiryTag}`,
      });
    }

    // 3. Promotions expiring within 24 hours
    const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const expiringPromos = await this.prisma.listingPromotionEntitlement.findMany({
      where: {
        lifecycleStatus: PromotionLifecycleStatus.ACTIVE,
        expiresAt: {
          gt: now,
          lte: in24Hours,
        },
      },
      include: {
        listing: { select: { id: true, title: true, sellerId: true } },
      },
      take: 100,
    });

    for (const promo of expiringPromos) {
      if (!promo.listing || !promo.expiresAt) continue;
      const promoLabel =
        promo.promotionType === 'URGENT_LISTING' ? 'Acil İlan' : 'Vitrin + Akış';
      await this.notifyUser({
        userId: promo.listing.sellerId,
        category: 'LISTING_PROMOTION',
        type: 'PROMOTION_EXPIRING_1D',
        title: `${promoLabel} Süresi Yarın Bitiyor`,
        body: `"${promo.listing.title}" ilanınızdaki ${promoLabel} promosyonunun süresi 24 saat içinde sona erecek.`,
        entityType: 'LISTING',
        entityId: promo.listing.id,
        actionUrl: '/profile/my-listings?tab=ACTIVE',
        dedupeKey: `promo_expiry_1d_${promo.id}`,
      });
    }
  }
}
