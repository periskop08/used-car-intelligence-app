import { Injectable, BadRequestException, NotFoundException, ForbiddenException, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma.service';
import { CreateListingDto, UpdateListingDto, CreateLeadDto } from './listing.dto';
import { ListingStatus, MediaModerationStatus, ListingPackageType, SubscriptionTier, PromotionLifecycleStatus, ListingPromotionType } from '@prisma/client';
import { R2Service } from './r2.service';
import { isValidCityAndDistrict, isApprovedVehicleColor, normalizeVehicleColor, sanitizeBodyPartArrays, VEHICLE_COLORS } from '@used-car-intelligence/shared';
import { decodeFeedCursor } from './feed-cursor.util';
import OpenAI from 'openai';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class ListingService {
  constructor(
    private prisma: PrismaService,
    private r2Service: R2Service,
    @Optional() private notificationsService?: NotificationsService,
  ) {}

  getQuotaForTier(tier: SubscriptionTier): number {
    switch (tier) {
      case SubscriptionTier.TANISMA:
      case SubscriptionTier.FREE:
        const rawQuota = process.env.FREE_LISTING_QUOTA;
        return rawQuota ? parseInt(rawQuota, 10) : 1;
      case SubscriptionTier.YETKIN:
      case SubscriptionTier.STANDARD:
        return 10;
      case SubscriptionTier.PROFESYONEL:
      case SubscriptionTier.PRO:
      case SubscriptionTier.PREMIUM:
        return 50;
      default:
        return 1;
    }
  }

  getDurationDaysForPackage(pkg: ListingPackageType): number {
    switch (pkg) {
      case ListingPackageType.FREE:
      case ListingPackageType.STANDARD:
        return 30;
      case ListingPackageType.PREMIUM:
        return 45;
      default:
        return 30;
    }
  }

  // Quota validation checker
  async checkQuota(sellerId: string, additionCount = 1) {
    const seller = await this.prisma.user.findUnique({ where: { id: sellerId } });
    if (!seller) throw new NotFoundException('Seller not found.');

    const limit = this.getQuotaForTier(seller.subscriptionTier);
    const activeCount = await this.prisma.vehicleListing.count({
      where: {
        sellerId,
        status: { in: [ListingStatus.ACTIVE, ListingStatus.PENDING_REVIEW] },
      },
    });

    if (activeCount + additionCount > limit) {
      throw new BadRequestException(
        'İlan yayınlama kotanızı doldurdunuz. Daha fazla ilan yayınlamak için paketinizi yükseltebilirsiniz.',
      );
    }
  }

  // Common ACTIVE status validation
  async validateListingCanBecomeActive(listingId: string): Promise<boolean> {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id: listingId },
      include: {
        seller: true,
        media: true,
      },
    });

    if (!listing) throw new NotFoundException('Listing not found.');

    // 1. Owner Check
    if (!listing.seller) {
      throw new BadRequestException('İlan sahibi aktif ve geçerli bir kullanıcı olmalı.');
    }

    // 2. Quota check
    const limit = this.getQuotaForTier(listing.seller.subscriptionTier);
    const activeCount = await this.prisma.vehicleListing.count({
      where: {
        sellerId: listing.sellerId,
        id: { not: listingId },
        status: { in: [ListingStatus.ACTIVE, ListingStatus.PENDING_REVIEW] },
      },
    });
    if (activeCount >= limit) {
      throw new BadRequestException(
        'İlan yayınlama kotanızı doldurdunuz. Daha fazla ilan yayınlamak için paketinizi yükseltebilirsiniz.',
      );
    }

    // 3. Variant Check
    if (!listing.vehicleVariantId) {
      throw new BadRequestException('İlanda geçerli vehicleVariantId olmalı.');
    }
    const variant = await this.prisma.vehicleVariant.findUnique({
      where: { id: listing.vehicleVariantId },
      include: {
        brand: true,
        model: true,
        engine: true,
        transmission: true,
        trim: true,
      },
    });
    if (!variant || variant.status !== 'APPROVED') {
      throw new BadRequestException('Bu kombinasyon için net varyant verisi bulunamadı. Lütfen seçimleri kontrol edin.');
    }

    // Verify all critical fields are populated
    if (
      !variant.brand?.name ||
      !variant.model?.name ||
      !variant.year ||
      !variant.bodyType ||
      !variant.engine?.code ||
      !variant.fuelType ||
      !variant.transmission?.name ||
      !variant.trim?.name
    ) {
      throw new BadRequestException('Bu kombinasyon için net varyant verisi bulunamadı. Lütfen seçimleri kontrol edin.');
    }

    // 4. Approved Media Check
    const approvedMedia = listing.media.filter(
      (m) => m.moderationStatus === MediaModerationStatus.APPROVED,
    );
    if (approvedMedia.length === 0) {
      throw new BadRequestException('İlanda minimum 1 adet APPROVED media kaydı bulunmalı.');
    }

    // 5. Required fields
    if (!listing.modelYear || !listing.kilometers) {
      throw new BadRequestException('modelYear ve kilometers alanları dolu olmalı.');
    }
    if (!listing.priceAmount || !listing.city || !listing.countryCode) {
      throw new BadRequestException('priceAmount, city, countryCode gibi zorunlu ilan alanları dolu olmalı.');
    }
    if (!listing.color || !isApprovedVehicleColor(listing.color)) {
      throw new BadRequestException('İlanın yayına alınabilmesi için onaylı bir araç rengi seçimi zorunludur.');
    }

    // Stamp duration fields
    const pkgType =
      listing.seller.subscriptionTier === SubscriptionTier.PREMIUM
        ? ListingPackageType.PREMIUM
        : listing.seller.subscriptionTier === SubscriptionTier.STANDARD
        ? ListingPackageType.STANDARD
        : ListingPackageType.FREE;

    const durationDays = this.getDurationDaysForPackage(pkgType);
    const now = new Date();
    const publishedAt = listing.publishedAt || now;
    const expiresAt = listing.expiresAt || new Date(publishedAt.getTime() + durationDays * 24 * 60 * 60 * 1000);

    await this.prisma.vehicleListing.update({
      where: { id: listingId },
      data: {
        publishedAt,
        expiresAt,
        packageAtPublish: pkgType,
        listingDurationDays: durationDays,
        passiveUntil: null,
      },
    });

    return true;
  }

  // Re-order media sequentially
  async reorderMedia(listingId: string) {
    const mediaList = await this.prisma.listingMedia.findMany({
      where: { listingId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });

    for (let i = 0; i < mediaList.length; i++) {
      await this.prisma.listingMedia.update({
        where: { id: mediaList[i].id },
        data: { sortOrder: i },
      });
    }

    // Gating check: if listing is ACTIVE but approved image count is now 0, automatically downgrade to PENDING_REVIEW
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id: listingId },
      include: { media: true },
    });

    if (listing && listing.status === ListingStatus.ACTIVE) {
      const approvedCount = listing.media.filter(
        (m) => m.moderationStatus === MediaModerationStatus.APPROVED,
      ).length;

      if (approvedCount === 0) {
        await this.prisma.vehicleListing.update({
          where: { id: listingId },
          data: { status: ListingStatus.PENDING_REVIEW },
        });
      }
    }
  }

  async generateListingNo(createdAt: Date = new Date()): Promise<string> {
    const yy = String(createdAt.getFullYear()).slice(-2);
    const mm = String(createdAt.getMonth() + 1).padStart(2, '0');
    const period = `${yy}${mm}`;

    const updatedCounter = await this.prisma.listingNoCounter.upsert({
      where: { period },
      update: { counter: { increment: 1 } },
      create: { period, counter: 1 },
    });

    const seqStr = String(updatedCounter.counter).padStart(6, '0');
    return `TSIN-${period}-${seqStr}`;
  }

  // Create Listing DRAFT
  async createListing(userId: string, dto: CreateListingDto) {
    // If creating directly with ACTIVE/PENDING_REVIEW status, check quota first
    await this.checkQuota(userId);

    if (dto.city && dto.district) {
      if (!isValidCityAndDistrict(dto.city, dto.district)) {
        throw new BadRequestException(`Geçersiz Şehir/İlçe eşleşmesi: ${dto.city} - ${dto.district}`);
      }
    }

    const isAiReady = false; // Will set to true if connected to approved variant

    let validatedColor: string | undefined = undefined;
    if (dto.color !== undefined && dto.color !== null && dto.color.trim() !== '') {
      if (!isApprovedVehicleColor(dto.color)) {
        throw new BadRequestException(`Geçersiz araç rengi: "${dto.color}". Onaylı renkler: ${VEHICLE_COLORS.join(', ')}`);
      }
      validatedColor = normalizeVehicleColor(dto.color);
    }

    const sanitizedParts = sanitizeBodyPartArrays({
      localPaintedParts: dto.localPaintedParts,
      paintedParts: dto.paintedParts,
      changedParts: dto.changedParts,
    });

    const listingNo = await this.generateListingNo(new Date());

    return this.prisma.vehicleListing.create({
      data: {
        listingNo,
        sellerId: userId,
        vehicleVariantId: dto.vehicleVariantId || null,
        title: dto.title,
        description: dto.description,
        priceAmount: dto.priceAmount,
        currency: dto.currency || 'TRY',
        countryCode: dto.countryCode || 'TR',
        region: dto.region,
        city: dto.city,
        district: dto.district,
        modelYear: dto.modelYear,
        kilometers: dto.kilometers,
        fuelType: dto.fuelType,
        transmission: dto.transmission,
        bodyType: dto.bodyType,
        color: validatedColor !== undefined ? validatedColor : dto.color,
        vehicleStatus: dto.vehicleStatus,
        hasWarranty: dto.hasWarranty ?? false,
        heavyDamage: dto.heavyDamage ?? false,
        plateType: dto.plateType,
        sellerType: dto.sellerType,
        exchangeable: dto.exchangeable ?? false,
        engineDisplacement: dto.engineDisplacement,
        enginePower: dto.enginePower,
        drivetrain: dto.drivetrain,
        damageRecord: dto.damageRecord,
        tramerAmount: dto.tramerAmount || 0,
        paintedParts: sanitizedParts.paintedParts,
        changedParts: sanitizedParts.changedParts,
        localPaintedParts: sanitizedParts.localPaintedParts,
        maintenanceHistory: dto.maintenanceHistory,
        expertiseReportUrl: dto.expertiseReportUrl,
        plateHidden: dto.plateHidden ?? true,
        vinHidden: dto.vinHidden ?? true,
        status: ListingStatus.DRAFT,
        urgentRequested: dto.urgentRequested ?? dto.isUrgent ?? false,
        showcaseRequested: dto.showcaseRequested ?? false,
        isUrgent: dto.isUrgent ?? false,
        isAiReady,
      },
    });
  }

  async updateListing(id: string, userId: string, dto: UpdateListingDto) {
    const listing = await this.prisma.vehicleListing.findUnique({ where: { id } });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Not authorized.');

    if (dto.city || dto.district) {
      const targetCity = dto.city !== undefined ? dto.city : listing.city;
      const targetDistrict = dto.district !== undefined ? dto.district : listing.district;
      if (targetCity && targetDistrict) {
        if (!isValidCityAndDistrict(targetCity, targetDistrict)) {
          throw new BadRequestException(`Geçersiz Şehir/İlçe eşleşmesi: ${targetCity} - ${targetDistrict}`);
        }
      }
    }

    const dataToUpdate: any = { ...dto };

    // Validate color if updated
    if (dto.color !== undefined && dto.color !== null && dto.color.trim() !== '') {
      if (!isApprovedVehicleColor(dto.color)) {
        // If unchanged legacy color, keep it; if newly modified, reject
        if (dto.color !== listing.color) {
          throw new BadRequestException(`Geçersiz araç rengi: "${dto.color}". Onaylı renkler: ${VEHICLE_COLORS.join(', ')}`);
        }
      } else {
        dataToUpdate.color = normalizeVehicleColor(dto.color);
      }
    }

    // Sanitize body part arrays to enforce single-status invariant
    if (dto.localPaintedParts !== undefined || dto.paintedParts !== undefined || dto.changedParts !== undefined) {
      const sanitizedParts = sanitizeBodyPartArrays({
        localPaintedParts: dto.localPaintedParts !== undefined ? dto.localPaintedParts : (listing.localPaintedParts as any),
        paintedParts: dto.paintedParts !== undefined ? dto.paintedParts : (listing.paintedParts as any),
        changedParts: dto.changedParts !== undefined ? dto.changedParts : (listing.changedParts as any),
      });
      dataToUpdate.localPaintedParts = sanitizedParts.localPaintedParts;
      dataToUpdate.paintedParts = sanitizedParts.paintedParts;
      dataToUpdate.changedParts = sanitizedParts.changedParts;
    }

    // Preserve seller intent: if seller originally requested urgent or requested now, keep true
    if (dto.urgentRequested !== undefined) {
      dataToUpdate.urgentRequested = dto.urgentRequested;
    } else if (dto.isUrgent) {
      dataToUpdate.urgentRequested = true;
    }

    if (dto.showcaseRequested !== undefined) {
      dataToUpdate.showcaseRequested = dto.showcaseRequested;
    }

    if (listing.status === ListingStatus.REJECTED) {
      dataToUpdate.status = ListingStatus.PENDING_REVIEW;
      dataToUpdate.rejectionReason = null;
    }

    const updated = await this.prisma.vehicleListing.update({
      where: { id },
      data: dataToUpdate,
    });

    // Notify favorited users if price dropped on an ACTIVE listing
    const oldPrice = Number(listing.priceAmount || 0);
    const newPrice = Number(updated.priceAmount || 0);
    if (
      this.notificationsService &&
      listing.status === ListingStatus.ACTIVE &&
      oldPrice > 0 &&
      newPrice > 0 &&
      newPrice < oldPrice
    ) {
      this.prisma.favoriteListing
        .findMany({
          where: { listingId: id, userId: { not: userId } },
          select: { userId: true },
          take: 500,
        })
        .then((favs) => {
          const favUserIds = favs.map((f) => f.userId);
          if (favUserIds.length > 0) {
            const fmtOld = new Intl.NumberFormat('tr-TR').format(oldPrice);
            const fmtNew = new Intl.NumberFormat('tr-TR').format(newPrice);
            return this.notificationsService!.notifyManyUsers(favUserIds, {
              category: 'LISTING_INTERACTION',
              type: 'PRICE_DROP',
              title: 'Favori İlanınızda Fiyat Düştü! 📉',
              body: `"${updated.title}" ilanının fiyatı ${fmtOld} TL'den ${fmtNew} TL'ye düştü.`,
              entityType: 'LISTING',
              entityId: id,
              actionUrl: `/listings/${id}`,
            });
          }
        })
        .catch(() => {});
    }

    return updated;
  }

  // Seller status change endpoint handler
  async updateListingStatus(id: string, userId: string, status: ListingStatus) {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id },
      include: { media: true },
    });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Not authorized.');

    const now = new Date();
    let effectiveStatus = status;

    // Anti-abuse & moderation gate for SOLD listings:
    // A listing marked as SOLD cannot jump straight back to ACTIVE without admin re-approval,
    // and cannot be republished if its original publication window (expiresAt) has already expired.
    if (
      listing.status === ListingStatus.SOLD &&
      (status === ListingStatus.ACTIVE || status === ListingStatus.PENDING_REVIEW)
    ) {
      if (listing.expiresAt && new Date(listing.expiresAt) <= now) {
        throw new BadRequestException(
          'Bu ilanın orijinal yayın süresi dolmuştur. Tekrar yayınlamak için yeni ilan oluşturmalısınız.'
        );
      }
      effectiveStatus = ListingStatus.PENDING_REVIEW;
    }

    if (effectiveStatus === ListingStatus.PENDING_REVIEW) {
      const isRepublishFromPublished = !!listing.publishedAt;
      if (!isRepublishFromPublished && listing.media.length === 0) {
        throw new BadRequestException('PENDING_REVIEW durumuna geçmek için en az 1 görsel eklemelisiniz.');
      }
      if (!listing.vehicleVariantId && !listing.customBrand) {
        throw new BadRequestException('İlanı incelemeye göndermek için araç varyantı seçimi zorunludur.');
      }
      if (!listing.color || !isApprovedVehicleColor(listing.color)) {
        throw new BadRequestException('İlanı incelemeye göndermek için onaylı bir araç rengi seçimi zorunludur.');
      }
    }

    if (effectiveStatus === ListingStatus.ACTIVE) {
      if (listing.expiresAt && new Date(listing.expiresAt) <= now) {
        throw new BadRequestException(
          'Bu ilanın yayın süresi dolmuştur. Tekrar yayına almak için yeni ilan oluşturmalısınız.'
        );
      }
      // Validate everything using shared logic
      await this.validateListingCanBecomeActive(id);
    }

    const dataToUpdate: any = { status: effectiveStatus };
    if (effectiveStatus === ListingStatus.PENDING_REVIEW) {
      dataToUpdate.rejectionReason = null;
    }

    const updated = await this.prisma.vehicleListing.update({
      where: { id },
      data: dataToUpdate,
    });

    if (effectiveStatus === ListingStatus.PENDING_REVIEW && this.notificationsService) {
      this.notificationsService
        .notifyAdmins({
          category: 'LISTING_MODERATION',
          type: 'ADMIN_NEW_PENDING_LISTING',
          title: 'Yeni İlan Onay Bekliyor 📋',
          body: `"${listing.title}" ilanı moderasyon onay kuyruğuna gönderildi.`,
          entityType: 'LISTING',
          entityId: id,
          actionUrl: '/profile/admin',
        })
        .catch(() => {});
    }

    return updated;
  }

  // Seller listing soft-deletion handler (allowed for owner across all non-deleted statuses)
  async deleteDraftListing(id: string, userId: string) {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id },
    });

    if (!listing) throw new NotFoundException('İlan bulunamadı.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Bu ilanı silme yetkiniz yok.');
    if (listing.status === ListingStatus.DELETED) {
      return listing;
    }

    return this.prisma.vehicleListing.update({
      where: { id },
      data: {
        status: ListingStatus.DELETED,
      },
    });
  }

  // Seller resubmit correction listing for moderation review
  async resubmitListingForReview(id: string, userId: string) {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id },
    });

    if (!listing) throw new NotFoundException('İlan bulunamadı.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Bu işlem için yetkiniz yok.');
    if (!listing.color || !isApprovedVehicleColor(listing.color)) {
      throw new BadRequestException('İlanı incelemeye göndermek için onaylı bir araç rengi seçimi zorunludur.');
    }

    const updated = await this.prisma.vehicleListing.update({
      where: { id },
      data: {
        status: ListingStatus.PENDING_REVIEW,
      },
    });

    if (this.notificationsService) {
      this.notificationsService
        .notifyAdmins({
          category: 'LISTING_MODERATION',
          type: 'ADMIN_RESUBMITTED_LISTING',
          title: 'Düzeltilen İlan Tekrar Onayda 📋',
          body: `"${listing.title}" ilanı satıcı tarafından düzenlenip tekrar onaya gönderildi.`,
          entityType: 'LISTING',
          entityId: id,
          actionUrl: '/profile/admin',
        })
        .catch(() => {});
    }

    return updated;
  }

  // Add media and enforce rules
  async addMedia(id: string, userId: string, file: { buffer: Buffer; size: number; mimetype: string }) {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id },
      include: { media: true },
    });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Not authorized.');

    if (listing.media.length >= 10) {
      throw new BadRequestException('Bu ilan için en fazla 10 fotoğraf yükleyebilirsiniz.');
    }

    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException('Her fotoğraf maksimum 10MB olmalı.');
    }

    const normalizedMime = (file.mimetype || '').toLowerCase().trim();
    const allowedMimeTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
    ];
    if (!allowedMimeTypes.includes(normalizedMime)) {
      throw new BadRequestException('Desteklenen formatlar JPEG, PNG ve WebP olmalıdır.');
    }

    // Upload to Cloudflare R2 and optimize to WebP
    const uploadResult = await this.r2Service.uploadImage(file.buffer, `listings/${id}`);

    // sortOrder logic
    const sortOrder = listing.media.length; // sequential 0-indexed

    const media = await this.prisma.listingMedia.create({
      data: {
        listingId: id,
        url: uploadResult.url,
        thumbnailUrl: uploadResult.url, // thumbnail version
        mediumUrl: uploadResult.url, // medium version
        storageKey: uploadResult.storageKey,
        fileSize: uploadResult.fileSize,
        mimeType: uploadResult.mimeType,
        sortOrder,
        moderationStatus: MediaModerationStatus.APPROVED,
      },
    });

    return media;
  }

  // Delete media
  async deleteMedia(id: string, mediaId: string, userId: string) {
    const listing = await this.prisma.vehicleListing.findUnique({ where: { id } });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Not authorized.');

    const media = await this.prisma.listingMedia.findUnique({ where: { id: mediaId } });
    if (!media || media.listingId !== id) throw new NotFoundException('Media not found.');

    // Delete from Cloudflare R2
    if (media.storageKey) {
      await this.r2Service.deleteImage(media.storageKey);
    }

    await this.prisma.listingMedia.delete({ where: { id: mediaId } });

    // Trigger reorder
    await this.reorderMedia(id);
    return { success: true };
  }

  // Lead submissions
  async createLead(id: string, dto: CreateLeadDto, ipAddress: string) {
    const listing = await this.prisma.vehicleListing.findUnique({ where: { id } });
    if (!listing || listing.status !== ListingStatus.ACTIVE) {
      throw new NotFoundException('Active listing not found.');
    }

    if (!dto.communicationGranted) {
      throw new BadRequestException('KVKK/GDPR iletişim izni checkbox onayı zorunludur.');
    }

    // Rate-limiting check
    const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recentLeadsCount = await this.prisma.listingLead.count({
      where: {
        listingId: id,
        ipAddress,
        createdAt: { gte: tenMinsAgo },
      },
    });

    if (recentLeadsCount >= 3) {
      throw new BadRequestException('Çok fazla talep gönderdiniz. Lütfen birkaç dakika sonra tekrar deneyin.');
    }

    return this.prisma.listingLead.create({
      data: {
        listingId: id,
        buyerName: dto.buyerName,
        buyerPhone: dto.buyerPhone,
        buyerEmail: dto.buyerEmail,
        message: dto.message,
        ipAddress,
        communicationGranted: dto.communicationGranted,
      },
    });
  }

  // Renew passive listing
  async renewListing(id: string, userId: string) {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id },
      include: { seller: true, media: true },
    });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Not authorized.');

    if (listing.status !== ListingStatus.PASSIVE) {
      throw new BadRequestException('Yalnızca pasif durumdaki ilanlar yenilenebilir.');
    }

    const now = new Date();
    if (listing.passiveUntil && now > listing.passiveUntil) {
      // Transition to EXPIRED
      await this.prisma.vehicleListing.update({
        where: { id },
        data: { status: ListingStatus.EXPIRED },
      });
      throw new BadRequestException('Pasif süresi (15 gün) dolmuş. Lütfen ilanı yeniden yayınlayın.');
    }

    // Validate active quota andAPPROVED media using shared checks
    await this.validateListingCanBecomeActive(id);

    return this.prisma.vehicleListing.update({
      where: { id },
      data: {
        status: ListingStatus.ACTIVE,
        lastRenewedAt: now,
      },
    });
  }

  // AI Description Generator Helper
  async generateAiDescription(userId: string, listingId: string): Promise<{ description: string }> {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id: listingId },
      include: { vehicleVariant: { include: { brand: true, model: true } } },
    });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Not authorized.');

    const isProduction = process.env.NODE_ENV === 'production';
    const apiKey = process.env.OPENAI_API_KEY;

    if (!isProduction && !apiKey) {
      // Mock AI description helper
      return {
        description: `Satılık ${listing.modelYear} ${listing.vehicleVariant?.brand.name || ''} ${listing.vehicleVariant?.model.name || ''}. Araç ${listing.kilometers} km'dedir. ${listing.city} şehrinde görüntülenebilir. Alıcıların test sürüşü yapması tavsiye edilir.`,
      };
    }

    if (!apiKey) {
      throw new Error('OpenAI key missing.');
    }

    const openai = new OpenAI({ apiKey });

    // Gather checked status metadata
    const changedList = Array.isArray(listing.changedParts) ? (listing.changedParts as string[]).join(', ') : '';
    const paintedList = Array.isArray(listing.paintedParts) ? (listing.paintedParts as string[]).join(', ') : '';

    const systemPrompt = `You are a helpful automotive sales copywriter. Your task is to compile a clean, detailed, and marketing-friendly vehicle sales description in Turkish based ONLY on verified parameters provided by the seller.
CRITICAL SAFETY RULES:
- Never hallucinate features, condition statements or claims not explicitly provided.
- Do NOT write "hasarsız" or "kazasız" unless tramerAmount is 0 and there are no changed/painted parts.
- Do NOT write "bakımlı" or "servis bakımlı" unless maintenanceHistory is provided and explicitly details service records.
- Be honest, realistic, and clear.`;

    const userPrompt = `Araç Parametreleri:
- Marka/Model/Yıl: ${listing.vehicleVariant?.brand.name || ''} ${listing.vehicleVariant?.model.name || ''} ${listing.modelYear}
- Kilometre: ${listing.kilometers} km
- Konum: ${listing.city} ${listing.district || ''}
- Tramer Hasar Kaydı: ${listing.tramerAmount || 0} TL
- Değişen Parçalar: ${changedList || 'Belirtilmedi'}
- Boyalı Parçalar: ${paintedList || 'Belirtilmedi'}
- Bakım Bilgileri: ${listing.maintenanceHistory || 'Belirtilmedi'}`;

    try {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.5,
      });

      return {
        description: completion.choices[0].message.content || '',
      };
    } catch (err: any) {
      throw new BadRequestException(`AI description generator failed: ${err.message}`);
    }
  }

  // Automatic Background Cron checks (Active -> Passive -> Expired status checks)
  async cronCheckListingExpirations(): Promise<{ deactivatedCount: number; expiredCount: number }> {
    const now = new Date();

    // 1. ACTIVE -> PASSIVE
    const expiredActiveListings = await this.prisma.vehicleListing.findMany({
      where: {
        status: ListingStatus.ACTIVE,
        expiresAt: { lt: now },
      },
    });

    for (const listing of expiredActiveListings) {
      await this.prisma.vehicleListing.update({
        where: { id: listing.id },
        data: {
          status: ListingStatus.PASSIVE,
          passiveUntil: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000), // 15 days passive window
        },
      });
    }

    // 2. PASSIVE -> EXPIRED
    const expiredPassiveListings = await this.prisma.vehicleListing.findMany({
      where: {
        status: ListingStatus.PASSIVE,
        passiveUntil: { lt: now },
      },
    });

    for (const listing of expiredPassiveListings) {
      await this.prisma.vehicleListing.update({
        where: { id: listing.id },
        data: {
          status: ListingStatus.EXPIRED,
        },
      });
    }

    return {
      deactivatedCount: expiredActiveListings.length,
      expiredCount: expiredPassiveListings.length,
    };
  }

  async replyToLead(id: string, leadId: string, userId: string, replyMessage: string) {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id },
    });
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.sellerId !== userId) throw new ForbiddenException('Not authorized.');

    const lead = await this.prisma.listingLead.findUnique({
      where: { id: leadId },
    });
    if (!lead || lead.listingId !== id) {
      throw new NotFoundException('Lead not found for this listing.');
    }

    return this.prisma.listingLead.update({
      where: { id: leadId },
      data: {
        replyMessage,
        repliedAt: new Date(),
      },
    });
  }

  async toggleFavorite(userId: string, listingId: string): Promise<{ isFavorited: boolean; favoriteCount: number }> {
    const listing = await this.prisma.vehicleListing.findUnique({
      where: { id: listingId },
    });
    if (!listing) throw new NotFoundException('İlan bulunamadı.');

    const existing = await this.prisma.favoriteListing.findUnique({
      where: {
        userId_listingId: {
          userId,
          listingId,
        },
      },
    });

    let isFavorited = false;
    if (existing) {
      await this.prisma.favoriteListing.delete({
        where: { id: existing.id },
      });
      isFavorited = false;
    } else {
      await this.prisma.favoriteListing.create({
        data: {
          userId,
          listingId,
        },
      });
      isFavorited = true;
    }

    const favoriteCount = await this.prisma.favoriteListing.count({
      where: { listingId },
    });

    return { isFavorited, favoriteCount };
  }

  async getFavorites(userId: string): Promise<any[]> {
    const favorites = await this.prisma.favoriteListing.findMany({
      where: { userId },
      include: {
        listing: {
          include: {
            vehicleVariant: {
              include: {
                brand: true,
                model: true,
              },
            },
            media: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
    return favorites.map((f) => f.listing);
  }

  async getListingFeed(
    limit: number,
    excludeIds?: string[],
    seed?: string,
    cursorToken?: string | null,
    cityId?: string | null,
  ) {
    const cursor = decodeFeedCursor(cursorToken, cityId);
    const activeSeed = cursor?.seed || seed || Math.random().toString(36).substring(2, 15);
    const offset = cursor?.offset || 0;
    const initialGlobalVehicleCount = cursor?.globalVehicleCount || 0;
    const initialProviderPosition = cursor?.providerPosition || 0;
    
    // 1. Fetch Candidate Pool (Sadece Vitrin + Akış ve Hızlı Satış / Acil paketli ilanlar)
    const now = new Date();
    const candidates = await this.prisma.vehicleListing.findMany({
      where: {
        status: ListingStatus.ACTIVE,
        expiresAt: { gt: now },
        OR: [
          { isShowcaseFeedActive: true },
          { isUrgent: true },
          {
            promotionEntitlements: {
              some: {
                lifecycleStatus: PromotionLifecycleStatus.ACTIVE,
                expiresAt: { gt: now },
                promotionType: {
                  in: [ListingPromotionType.SHOWCASE_FEED, ListingPromotionType.URGENT_LISTING],
                },
              },
            },
          },
        ],
        media: {
          some: {
            moderationStatus: MediaModerationStatus.APPROVED,
          },
        },
        seller: {
          isActive: true,
        },
        id: excludeIds && excludeIds.length > 0 ? { notIn: excludeIds.slice(0, 100) } : undefined,
      },
      take: 100, // Candidate pool limit
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        media: {
          where: { moderationStatus: MediaModerationStatus.APPROVED },
          orderBy: { sortOrder: 'asc' },
        },
        seller: true,
        vehicleVariant: {
          include: {
            brand: true,
            model: true,
            engine: true,
            transmission: true,
            trim: true,
            specs: true,
          },
        },
        promotionEntitlements: {
          where: {
            lifecycleStatus: PromotionLifecycleStatus.ACTIVE,
            expiresAt: { gt: now },
          },
          select: {
            promotionType: true,
            expiresAt: true,
          },
        },
      },
    });

    // 2. Validate mandatory fields
    const validCandidates = candidates.filter((c) => {
      if (!c.media || c.media.length === 0) return false;
      const brand = c.vehicleVariant?.brand?.name || c.customBrand;
      const model = c.vehicleVariant?.model?.name || c.customModel;
      if (!brand || !model) return false;
      if (
        !c.id ||
        !c.title ||
        c.priceAmount === undefined ||
        c.priceAmount === null ||
        !c.modelYear ||
        !c.fuelType ||
        !c.transmission ||
        c.kilometers === undefined ||
        c.kilometers === null ||
        !c.bodyType ||
        !c.city
      ) {
        return false;
      }
      return true;
    });

    // 3. Seeded Random Generator
    let hash = 0;
    for (let i = 0; i < activeSeed.length; i++) {
      hash = activeSeed.charCodeAt(i) + ((hash << 5) - hash);
    }
    const prng = () => {
      const x = Math.sin(hash++) * 10000;
      return x - Math.floor(x);
    };

    // 4. Score each listing: score = randomWeight + featuredBoost + recentBoost + photoCountBoost
    const scoredCandidates = validCandidates.map((item) => {
      let score = prng(); // Random Weight [0, 1]
      
      if (item.isFeatured || item.isShowcaseFeedActive) {
        score += 1.5; // Featured Boost
      }

      // Recent Boost: Newer listings get a boost (up to 1.0)
      const ageInHours = (Date.now() - new Date(item.publishedAt || item.createdAt).getTime()) / (1000 * 60 * 60);
      const recentBoost = Math.max(0, 1 - ageInHours / 72); // Boost for the first 72 hours
      score += recentBoost;

      // Photo Count Boost (up to 0.5)
      const photoCount = item.media?.length || 0;
      score += Math.min(0.5, photoCount * 0.05);

      return { item, score };
    });

    // Sort by score descending
    scoredCandidates.sort((a, b) => b.score - a.score);
    let sortedItems = scoredCandidates.map((x) => x.item);

    // 5. Apply Diversity Guard
    const finalItems: any[] = [];
    const pool = [...sortedItems];

    while (pool.length > 0) {
      let foundIdx = -1;
      for (let i = 0; i < pool.length; i++) {
        const item = pool[i];
        const prev1 = finalItems[finalItems.length - 1];

        // Son 5 listingId tekrar etmesin
        const recentIds = finalItems.slice(-5).map((x) => x.id);
        if (recentIds.includes(item.id)) continue;

        // Son 5'te aynı sellerId en fazla 2 kez olsun
        const recentSellers = finalItems.slice(-5).filter((x) => x.sellerId === item.sellerId);
        if (recentSellers.length >= 2) continue;

        // Aynı marka üst üste gelmesin
        if (prev1) {
          const itemBrand = (item.vehicleVariant?.brand?.name || item.customBrand || '').toLowerCase();
          const prevBrand = (prev1.vehicleVariant?.brand?.name || prev1.customBrand || '').toLowerCase();
          if (itemBrand && prevBrand && itemBrand === prevBrand && pool.length > 1) {
            continue;
          }
        }

        foundIdx = i;
        break;
      }

      if (foundIdx === -1) {
        foundIdx = 0;
      }

      finalItems.push(pool.splice(foundIdx, 1)[0]);
    }

    // Slice based on offset and limit
    const totalCount = finalItems.length;
    const items = finalItems.slice(offset, offset + limit);
    const nextOffset = offset + items.length;
    const hasMore = nextOffset < totalCount;

    return {
      items,
      totalCount,
      hasMore,
      seed: activeSeed,
      nextSeed: activeSeed,
      offset,
      nextOffset,
      initialGlobalVehicleCount,
      initialProviderPosition,
    };
  }

  /**
   * Benzer araç ilanlarını hiyerarşik filtreleme ve ağırlıklı puanlama ile getirir.
   * Kriterler: İlan Fiyatı, Marka, Seri/Model, Yıl, Yakıt Tipi, Vites, KM, Kasa Tipi, Motor Gücü, Motor Hacmi
   */
  async getSimilarListings(id: string, limit = 50) {
    const target = await this.prisma.vehicleListing.findUnique({
      where: { id },
      include: {
        vehicleVariant: {
          include: {
            brand: true,
            model: true,
            engine: true,
            transmission: true,
          },
        },
      },
    });

    if (!target) {
      throw new NotFoundException('İlan bulunamadı.');
    }

    const targetPrice = Number(target.priceAmount) || 0;
    const targetBrand = (target.vehicleVariant?.brand?.name || target.customBrand || '').trim().toLowerCase();
    const targetModel = (target.vehicleVariant?.model?.name || target.customModel || '').trim().toLowerCase();
    const targetYear = target.modelYear;
    const targetFuel = target.fuelType;
    const targetTransmission = target.transmission;
    const targetKm = target.kilometers;
    const targetBodyType = target.bodyType;
    const targetHp = target.enginePower || target.vehicleVariant?.engine?.horsepower || null;
    const targetCc = target.engineDisplacement || target.vehicleVariant?.engine?.displacement || null;

    // Aktif ilanları çek (mevcut ilan hariç)
    const candidates = await this.prisma.vehicleListing.findMany({
      where: {
        id: { not: id },
        status: ListingStatus.ACTIVE,
      },
      include: {
        media: {
          orderBy: { sortOrder: 'asc' },
          take: 1,
        },
        vehicleVariant: {
          include: {
            brand: true,
            model: true,
            engine: true,
          },
        },
      },
      take: 200,
    });

    const scored = candidates.map((cand) => {
      let score = 0;
      const candPrice = Number(cand.priceAmount) || 0;
      const candBrand = (cand.vehicleVariant?.brand?.name || cand.customBrand || '').trim().toLowerCase();
      const candModel = (cand.vehicleVariant?.model?.name || cand.customModel || '').trim().toLowerCase();
      const candHp = cand.enginePower || cand.vehicleVariant?.engine?.horsepower || null;
      const candCc = cand.engineDisplacement || cand.vehicleVariant?.engine?.displacement || null;

      // 1. Marka (Brand) Eşleşmesi
      if (candBrand && targetBrand && candBrand === targetBrand) {
        score += 35;
      }

      // 2. Model / Seri Eşleşmesi
      if (candModel && targetModel && candModel === targetModel) {
        score += 30;
      }

      // 3. İlan Fiyatı (Price) Yakınlığı
      if (targetPrice > 0 && candPrice > 0) {
        const diffRatio = Math.abs(candPrice - targetPrice) / targetPrice;
        if (diffRatio <= 0.10) score += 25;
        else if (diffRatio <= 0.20) score += 18;
        else if (diffRatio <= 0.35) score += 10;
        else if (diffRatio <= 0.50) score += 5;
      }

      // 4. Yıl (Year) Yakınlığı
      const yearDiff = Math.abs(cand.modelYear - targetYear);
      if (yearDiff === 0) score += 15;
      else if (yearDiff === 1) score += 12;
      else if (yearDiff <= 3) score += 8;
      else if (yearDiff <= 5) score += 4;

      // 5. Kasa Tipi (Body Type) Eşleşmesi
      if (targetBodyType && cand.bodyType === targetBodyType) {
        score += 15;
      }

      // 6. Yakıt Tipi (Fuel Type) Eşleşmesi
      if (targetFuel && cand.fuelType === targetFuel) {
        score += 10;
      }

      // 7. Vites (Transmission) Eşleşmesi
      if (targetTransmission && cand.transmission === targetTransmission) {
        score += 10;
      }

      // 8. KM Yakınlığı
      if (targetKm !== null && cand.kilometers !== null) {
        const kmDiffRatio = Math.abs(cand.kilometers - targetKm) / Math.max(targetKm, 20000);
        if (kmDiffRatio <= 0.25) score += 10;
        else if (kmDiffRatio <= 0.50) score += 6;
        else if (kmDiffRatio <= 0.75) score += 3;
      }

      // 9. Motor Gücü (HP)
      if (targetHp && candHp) {
        const hpDiff = Math.abs(candHp - targetHp);
        if (hpDiff <= 15) score += 10;
        else if (hpDiff <= 35) score += 5;
      }

      // 10. Motor Hacmi (cc)
      if (targetCc && candCc) {
        const ccDiff = Math.abs(candCc - targetCc);
        if (ccDiff <= 200) score += 10;
        else if (ccDiff <= 400) score += 5;
      }

      return {
        listing: cand,
        score,
      };
    });

    scored.sort((a, b) => b.score - a.score);

    return scored.slice(0, limit);
  }
}

