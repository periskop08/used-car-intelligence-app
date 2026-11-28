import { Injectable, Logger } from '@nestjs/common';
import { IsiCepteProviderPostFeedItem } from '@used-car-intelligence/shared';
import { PrismaService } from '../../prisma.service';
import {
  IsiCepteFeedProvider,
  GetEligiblePostsParams,
} from './isicepte-feed-provider.interface';

/**
 * Real production feed provider that injects active İşiCepte Vitrin (Showcase)
 * automotive masters randomly into the İlan Akışı stream every PROVIDER_POST_INTERVAL (3) listings.
 */
@Injectable()
export class VitrinIsiCepteFeedProvider implements IsiCepteFeedProvider {
  private readonly logger = new Logger(VitrinIsiCepteFeedProvider.name);

  constructor(private readonly prisma: PrismaService) {}

  async getEligiblePosts(
    params: GetEligiblePostsParams,
  ): Promise<IsiCepteProviderPostFeedItem[]> {
    const limit = Math.max(1, params.limit || 5);
    const now = new Date();

    try {
      const baseWhere: any = {
        isAutomotive: true,
        membershipStatus: 'ACTIVE',
        torqueScoutOptIn: true,
        isShowcaseActive: true,
        OR: [{ showcaseExpiresAt: null }, { showcaseExpiresAt: { gt: now } }],
      };

      let providers: any[] = [];

      // Prefer city-matched showcase masters first if a city filter is active
      if (params.cityId && params.cityId !== 'ALL' && params.cityId.trim() !== '') {
        providers = await this.prisma.isiCepteProvider.findMany({
          where: {
            ...baseWhere,
            city: { equals: params.cityId.trim(), mode: 'insensitive' },
          },
          take: 50,
        });
      }

      // Fallback / supplement with nationwide active Vitrin masters
      if (providers.length === 0) {
        providers = await this.prisma.isiCepteProvider.findMany({
          where: baseWhere,
          take: 50,
        });
      }

      if (providers.length === 0) {
        return [];
      }

      // Randomize Vitrin masters fairly via Fisher-Yates shuffle
      const shuffled = [...providers];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      // Build requested number of feed cards (cycling cleanly if limit > pool size)
      const results: IsiCepteProviderPostFeedItem[] = [];
      for (let idx = 0; idx < limit; idx++) {
        const p = shuffled[idx % shuffled.length];
        const categories: string[] = Array.isArray(p.serviceCategories)
          ? p.serviceCategories
          : [];
        const brands: string[] = Array.isArray(p.supportedBrands)
          ? p.supportedBrands
          : [];

        const titleText =
          categories.length > 0
            ? `${categories.slice(0, 2).join(' & ')} Uzmanı`
            : 'İşiCepte Önerilen Vitrin Ustası';

        const brandSummary =
          brands.length > 0
            ? `Hizmet Verilen Markalar: ${brands.slice(0, 4).join(', ')}${brands.length > 4 ? ` +${brands.length - 4}` : ''}`
            : 'Tüm araç markaları için güvenilir profesyonel oto servis hizmeti.';

        const descriptionText = [
          categories.length > 0 ? `Uzmanlık Alanları: ${categories.join(', ')}.` : '',
          brandSummary,
          p.address ? `Adres: ${p.address}` : '',
        ]
          .filter(Boolean)
          .join(' ');

        results.push({
          sourcePostId: `vitrin-usta-${p.id}-${idx}-${Date.now().toString(36)}`,
          providerId: p.id,
          businessName: p.businessName,
          profileImageUrl: p.avatarUrl || null,
          cityId: p.city || '',
          cityName: p.city || '',
          districtName: p.district || null,
          postImageUrl: p.coverImageUrl || p.avatarUrl || null,
          postTitle: titleText,
          postDescription: descriptionText,
          rating: Number(p.rating || 0),
          reviewCount: Number(p.reviewCount || 0),
          isShowcaseActive: true,
          supportedBrands: brands,
          serviceCategories: categories,
          address: p.address || null,
          phone: p.phone || null,
          profileUrl: p.isicepteProfileUrl || null,
        });
      }

      return results;
    } catch (err: any) {
      this.logger.warn(`VitrinIsiCepteFeedProvider error: ${err?.message || err}`);
      return [];
    }
  }
}
