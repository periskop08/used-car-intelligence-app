import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Image,
  Modal,
  FlatList,
  TextInput,
  Dimensions,
  StatusBar,
  PanResponder,
  BackHandler,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBackFromTab } from '../../utils/tabNavigation';
import Svg, { Defs, LinearGradient, Stop, Rect, Path, Circle, Line, G } from 'react-native-svg';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as ExpoImage } from 'expo-image';
import { CLOUDFLARE_VEHICLE_IMAGES } from '../../constants/vehicleImages';
import UrgentBadge from '../../components/UrgentBadge';
import ShowcaseBadge from '../../components/ShowcaseBadge';
import TorkScoutLoader from '../../components/TorkScoutLoader';
import { getCanonicalBrandLogoUrl, getBrandMonogram } from '@used-car-intelligence/shared';
import {
  fetchUnreadNotificationCount,
  registerDevicePushToken,
} from '../../utils/pushNotifications';

const { width: windowWidth } = Dimensions.get('window');
const API_URL = 'https://used-car-api-hzmu.onrender.com';

const formatCloudflareImageUrl = (url?: string | null): string => {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  if (url.includes('/listings/media-proxy/') || url.includes('/vehicle-guide/media-proxy/')) {
    return url.startsWith('http') ? url : `${API_URL}${url}`;
  }
  if (url.startsWith('/profile-photos/') || url.startsWith('profile-photos/')) {
    return `${API_URL}/listings/media-proxy/${url.replace(/^\//, '')}`;
  }

  if (url.includes('r2.dev') || url.includes('cloudflarestorage.com')) {
    let storageKey = '';
    if (url.includes('.r2.dev/')) {
      const parts = url.split('.r2.dev/');
      if (parts.length > 1) storageKey = parts[1].split('?')[0];
    } else {
      const parts = url.split('cloudflarestorage.com/');
      if (parts.length > 1) {
        const path = parts[1].split('?')[0].replace(/^\//, '');
        const pathParts = path.split('/');
        if (pathParts[0] === 'torquescout-listings') {
          storageKey = pathParts.slice(1).join('/');
        } else {
          storageKey = path;
        }
      }
    }

    if (storageKey) {
      if (storageKey.startsWith('guide-cards/')) {
        return `${API_URL}/vehicle-guide/media-proxy/${storageKey}`;
      }
      return `${API_URL}/listings/media-proxy/${storageKey}`;
    }
  }

  if (url.startsWith('/')) {
    return `${API_URL}${url}`;
  }

  return url;
};

const resolveVehicleImageUrl = (
  url?: string | null,
  brand?: string,
  modelFamily?: string
): string => {
  if (url && !url.includes('test-similar')) {
    const formatted = formatCloudflareImageUrl(url);
    if (formatted) return formatted;
  }

  if (brand || modelFamily) {
    const b = (brand || '').toLowerCase().trim();
    const m = (modelFamily || '').toLowerCase().trim();
    const fullKey = `${b} ${m}`.trim();
    if (fullKey && CLOUDFLARE_VEHICLE_IMAGES[fullKey]) {
      return formatCloudflareImageUrl(CLOUDFLARE_VEHICLE_IMAGES[fullKey]);
    }
    if (m && CLOUDFLARE_VEHICLE_IMAGES[m]) {
      return formatCloudflareImageUrl(CLOUDFLARE_VEHICLE_IMAGES[m]);
    }
    if (b && CLOUDFLARE_VEHICLE_IMAGES[b]) {
      return formatCloudflareImageUrl(CLOUDFLARE_VEHICLE_IMAGES[b]);
    }
  }
  return 'https://images.unsplash.com/photo-1542282088-72c9c27ed0cd?w=800&auto=format&fit=crop&q=80';
};

interface Brand {
  id: string;
  name: string;
  logoUrl?: string | null;
}

interface Model {
  id: string;
  name: string;
}

interface ShowcaseItem {
  id: string;
  title: string;
  price: number;
  year: number;
  mileage: number;
  city: string;
  isUrgent?: boolean;
  isShowcaseFeedActive?: boolean;
  isAiReady?: boolean;
  imageUrl: string;
  brandName: string;
  modelName: string;
}

const DEFAULT_VITRIN_ITEMS: ShowcaseItem[] = [
  {
    id: 'mock-1',
    title: 'BMW 3 Serisi 320i M Sport',
    price: 1295000,
    year: 2020,
    mileage: 68000,
    city: 'İstanbul',
    isUrgent: true,
    imageUrl: 'https://images.unsplash.com/photo-1555215695-3004980adade?q=80&w=800&auto=format&fit=crop',
    brandName: 'BMW',
    modelName: '3 Serisi',
  },
  {
    id: 'mock-2',
    title: 'Volkswagen Golf 1.5 TSI Highline',
    price: 875000,
    year: 2019,
    mileage: 84000,
    city: 'Ankara',
    isUrgent: false,
    imageUrl: 'https://images.unsplash.com/photo-1541899481282-d53bffe3c35d?q=80&w=800&auto=format&fit=crop',
    brandName: 'Volkswagen',
    modelName: 'Golf',
  },
  {
    id: 'mock-3',
    title: 'Renault Megane 1.3 TCe Icon',
    price: 925000,
    year: 2021,
    mileage: 45000,
    city: 'İzmir',
    isUrgent: false,
    imageUrl: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=800&auto=format&fit=crop',
    brandName: 'Renault',
    modelName: 'Megane',
  },
  {
    id: 'mock-4',
    title: 'Peugeot 3008 1.5 BlueHDi Allure',
    price: 1075000,
    year: 2020,
    mileage: 72000,
    city: 'Bursa',
    isUrgent: false,
    imageUrl: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?q=80&w=800&auto=format&fit=crop',
    brandName: 'Peugeot',
    modelName: '3008',
  },
  {
    id: 'mock-5',
    title: 'Toyota Corolla 1.6 Vision',
    price: 795000,
    year: 2018,
    mileage: 91000,
    city: 'Antalya',
    isUrgent: false,
    imageUrl: 'https://images.unsplash.com/photo-1621007947382-bb3c3994e3fb?q=80&w=800&auto=format&fit=crop',
    brandName: 'Toyota',
    modelName: 'Corolla',
  },
  {
    id: 'mock-6',
    title: 'Audi A4 35 TDI Design',
    price: 1325000,
    year: 2020,
    mileage: 63000,
    city: 'İstanbul',
    isUrgent: false,
    imageUrl: 'https://images.unsplash.com/photo-1603584173870-7f23fdae1b7a?q=80&w=800&auto=format&fit=crop',
    brandName: 'Audi',
    modelName: 'A4',
  },
];

import { getBrandLogoUrl } from '../../constants/brandLogos';

const getHomeBrandLogo = (brandName?: string, category?: string | null): string => {
  if (!brandName) return '';
  const vehicleType = category === 'MOTORCYCLE' ? 'MOTORCYCLE' : 'CAR';
  return getBrandLogoUrl(brandName, vehicleType) || getCanonicalBrandLogoUrl(brandName, vehicleType) || '';
};

const POPULAR_BRAND_NAMES = ['Volkswagen', 'BMW', 'Mercedes-Benz', 'Renault', 'Audi'];
const ALPHABET_INDEX = ['#', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'V', 'Y', 'Z'];

// ULTRA HIGH QUALITY AUTOMOTIVE BODY TYPE ILLUSTRATION ASSETS
const BODY_TYPE_IMAGES: Record<string, any> = {
  sedan: require('../../../assets/images/body-types/sedan.jpg'),
  hatchback: require('../../../assets/images/body-types/hatchback.jpg'),
  'station wagon': require('../../../assets/images/body-types/station_wagon.jpg'),
  wagon: require('../../../assets/images/body-types/station_wagon.jpg'),
  coupe: require('../../../assets/images/body-types/coupe.jpg'),
  suv: require('../../../assets/images/body-types/suv.jpg'),
  cabrio: require('../../../assets/images/body-types/cabrio.jpg'),
  convertible: require('../../../assets/images/body-types/cabrio.jpg'),
};

const renderBodyTypeImage = (type: string) => {
  const t = type.toLowerCase();
  let imgSource = BODY_TYPE_IMAGES.sedan;

  if (t.includes('hatchback')) imgSource = BODY_TYPE_IMAGES.hatchback;
  else if (t.includes('wagon') || t.includes('station')) imgSource = BODY_TYPE_IMAGES['station wagon'];
  else if (t.includes('coupe')) imgSource = BODY_TYPE_IMAGES.coupe;
  else if (t.includes('suv')) imgSource = BODY_TYPE_IMAGES.suv;
  else if (t.includes('cabrio') || t.includes('convertible')) imgSource = BODY_TYPE_IMAGES.cabrio;

  return (
    <Image
      source={imgSource}
      style={styles.bodyTypeCardImage}
      resizeMode="contain"
    />
  );
};

// CUSTOM SVG GEAR SHIFT ICONS FOR STEP 7 (ŞANZIMAN)
function AutomaticGearIcon({ color = '#ea580c' }: { color?: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3C9.79086 3 8 4.79086 8 7C8 8.85526 9.26737 10.4144 10.9856 10.8671V17.5C10.9856 18.3284 10.314 19 9.4856 19H8V21H16V19H14.5144C13.686 19 13.0144 18.3284 13.0144 17.5V10.8671C14.7326 10.4144 16 8.85526 16 7C16 4.79086 14.2091 3 12 3Z"
        fill={color}
      />
      <Rect x="10.5" y="6" width="3" height="2" rx="1" fill="#ffffff" />
    </Svg>
  );
}

function ManualGearIcon({ color = '#0f172a' }: { color?: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M7 5V19" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Path d="M12 5V19" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Path d="M17 5V19" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Path d="M7 12H17" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </Svg>
  );
}

const renderTransmissionIcon = (transName: string, isSelected: boolean) => {
  const t = transName.toLowerCase();
  const isAuto = t.includes('otomatik') && !t.includes('yarı');

  return (
    <View style={[styles.fuelIconCircle, { backgroundColor: isAuto ? '#fff7ed' : '#f1f5f9' }]}>
      {isAuto ? (
        <AutomaticGearIcon color="#ea580c" />
      ) : (
        <ManualGearIcon color="#0f172a" />
      )}
    </View>
  );
};

// CUSTOM SVG LOGOS FOR STEP 8 (DONANIM PAKETİ) MATCHING REFERENCE SCREENSHOT
function MSportBadgeLogo() {
  return (
    <Svg width={42} height={20} viewBox="0 0 44 20" fill="none">
      <Path d="M2 18L7 2H11L6 18H2Z" fill="#00a3e0" />
      <Path d="M9 18L14 2H18L13 18H9Z" fill="#00205b" />
      <Path d="M16 18L21 2H25L20 18H16Z" fill="#e30613" />
      <Path d="M25 18V2H29.5L32.5 11L35.5 2H40V18H36.5V7.5L33.5 16H32.5L29.5 7.5V18H25Z" fill="#475569" />
    </Svg>
  );
}

function TrimWingLogo({ color = '#475569' }: { color?: string }) {
  return (
    <Svg width={36} height={18} viewBox="0 0 36 18" fill="none">
      <Path
        d="M2 9C7 5 13 4 18 8C23 4 29 5 34 9C29 13 23 14 18 10C13 14 7 13 2 9Z"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="18" cy="9" r="2" fill={color} />
    </Svg>
  );
}

const renderTrimBadge = (trimName: string) => {
  return (
    <View style={[styles.fuelIconCircle, { backgroundColor: '#fff7ed' }]}>
      <Ionicons name="sparkles" size={18} color="#ea580c" />
    </View>
  );
};

const getTrimSubtitle = (trimName: string) => {
  const t = trimName.toLowerCase();
  if (t.includes('m sport')) return 'Dinamik sürüş odaklı sportif donanım paketi.';
  if (t.includes('sport line') || t.includes('sport')) return 'Sportif tasarım ve konforu bir arada sunar.';
  if (t.includes('luxury')) return 'Üst düzey konfor ve şık tasarım.';
  if (t.includes('edition') || t.includes('executive')) return 'Özel tasarım ve kapsamlı teknoloji paketi.';
  return 'Aracınızın konfor, tasarım ve performans paket seçeneği.';
};

// FUEL TYPE ICON HELPER WITH DISTINCT COLORS MATCHING REFERENCE SCREENSHOT
const renderFuelTypeIcon = (fuelName: string) => {
  const f = fuelName.toLowerCase();
  let iconName: keyof typeof Ionicons.glyphMap = 'color-fill';
  let iconColor = '#ea580c';
  let bgColor = '#fff7ed';

  if (f.includes('dizel') || f.includes('diesel')) {
    iconName = 'water';
    iconColor = '#1d4ed8';
    bgColor = '#eff6ff';
  } else if (f.includes('plug-in')) {
    iconName = 'hardware-chip-outline';
    iconColor = '#0d9488';
    bgColor = '#f0fdfa';
  } else if (f.includes('hibrit') || f.includes('hybrid')) {
    iconName = 'leaf';
    iconColor = '#16a34a';
    bgColor = '#f0fdf4';
  } else if (f.includes('elektrik') || f.includes('electric')) {
    iconName = 'flash';
    iconColor = '#7c3aed';
    bgColor = '#f5f3ff';
  } else if (f.includes('lpg')) {
    iconName = 'flame';
    iconColor = '#d97706';
    bgColor = '#fff7ed';
  } else {
    // Benzin
    iconName = 'color-fill';
    iconColor = '#ea580c';
    bgColor = '#fff7ed';
  }

  return (
    <View style={[styles.fuelIconCircle, { backgroundColor: bgColor }]}>
      <Ionicons name={iconName} size={20} color={iconColor} />
    </View>
  );
};

// EXACT VECTOR SVG TORK SCOUT SPEED LOGO FROM WEB SITE WITH SMOOTH 60 FPS SINE WAVE NEEDLE
function TorkScoutWebExactAnimatedLogo() {
  const [needleAngle, setNeedleAngle] = useState(-30);

  useEffect(() => {
    let startTime = Date.now();
    let animFrameId: number;

    const animateNeedle = () => {
      const elapsedSec = (Date.now() - startTime) / 1000;
      const progress = (Math.sin((elapsedSec * Math.PI) / 1.6) + 1) / 2;
      const angle = -30 + progress * 90;
      setNeedleAngle(angle);
      animFrameId = requestAnimationFrame(animateNeedle);
    };

    animFrameId = requestAnimationFrame(animateNeedle);
    return () => cancelAnimationFrame(animFrameId);
  }, []);

  return (
    <View style={webLogoStyles.container}>
      <Svg width={176} height={145} viewBox="-50 0 250 200">
        <Defs>
          <LinearGradient id="t-gradient-large" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#00f2fe" />
            <Stop offset="100%" stopColor="#0062ff" />
          </LinearGradient>

          <LinearGradient id="lines-gradient-large" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#0062ff" stopOpacity="0.1" />
            <Stop offset="100%" stopColor="#00f2fe" />
          </LinearGradient>

          <LinearGradient id="arc-gradient-large" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0%" stopColor="#0062ff" stopOpacity="0.6" />
            <Stop offset="100%" stopColor="#00f2fe" stopOpacity="1" />
          </LinearGradient>
        </Defs>

        {/* Speed Lines */}
        <Rect x="-25" y="75" width="75" height="7" rx="3.5" fill="url(#lines-gradient-large)" />
        <Rect x="-45" y="95" width="100" height="7" rx="3.5" fill="url(#lines-gradient-large)" />
        <Rect x="-20" y="115" width="65" height="7" rx="3.5" fill="url(#lines-gradient-large)" />

        {/* Exact Bright Dashed Speedometer Arc */}
        <Path
          d="M 110 155 A 60 60 0 0 0 160 75"
          fill="none"
          stroke="url(#arc-gradient-large)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="2 6"
        />

        {/* Outer Solid Speedometer Arc */}
        <Path
          d="M 100 165 A 72 72 0 0 0 167 68"
          fill="none"
          stroke="url(#t-gradient-large)"
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.9"
        />

        {/* Slanted "T" Lettermark */}
        <Path
          d="M 53 55 L 142 55 L 130 71 L 106 71 L 83 165 L 66 165 L 89 71 L 65 71 Z"
          fill="url(#t-gradient-large)"
        />

        {/* Smooth 60 FPS Animated Speedometer Needle */}
        <G origin="130, 115" rotation={needleAngle}>
          <Line
            x1="130"
            y1="115"
            x2="165"
            y2="115"
            stroke="#00f2fe"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        </G>

        {/* Speedometer Hub Center Circle */}
        <Circle cx="130" cy="115" r="6" fill="#00f2fe" />
      </Svg>
    </View>
  );
}

export const CATEGORY_ITEMS: {
  id: 'AUTOMOBILE' | 'SUV_PICKUP' | 'MINIVAN_PANELVAN' | 'MOTORCYCLE';
  name: string;
  desc: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
}[] = [
    {
      id: 'AUTOMOBILE',
      name: 'Otomobil',
      desc: 'Sedan, Hatchback, Station Wagon ve binek araçlar',
      icon: 'car-sports',
    },
    {
      id: 'SUV_PICKUP',
      name: 'Arazi, SUV & Pickup',
      desc: 'SUV, Crossover, Pickup ve 4x4 arazi araçları',
      icon: 'car-lifted-pickup',
    },
    {
      id: 'MINIVAN_PANELVAN',
      name: 'Minivan & Panelvan',
      desc: 'Hafif ticari, kamyonet, minibüs ve panelvan araçlar',
      icon: 'van-utility',
    },
    {
      id: 'MOTORCYCLE',
      name: 'Motosiklet',
      desc: 'Scooter, touring, supersport ve tüm motosikletler',
      icon: 'motorbike',
    },
  ];

export const getCategoryLabel = (
  cat: 'AUTOMOBILE' | 'SUV_PICKUP' | 'MINIVAN_PANELVAN' | 'MOTORCYCLE' | null | undefined
) => {
  if (!cat) return 'Seçiniz...';
  switch (cat) {
    case 'AUTOMOBILE':
      return 'Otomobil';
    case 'SUV_PICKUP':
      return 'Arazi, SUV & Pickup';
    case 'MINIVAN_PANELVAN':
      return 'Minivan & Panelvan';
    case 'MOTORCYCLE':
      return 'Motosiklet';
    default:
      return 'Seçiniz...';
  }
};

export default function MobileDashboard({
  standaloneQueryScreen = false,
}: {
  standaloneQueryScreen?: boolean;
} = {}) {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const modalTopInset =
    Platform.OS === 'ios'
      ? Math.max(insets.top, 54)
      : standaloneQueryScreen
        ? Math.max(insets.top, StatusBar.currentHeight || 24)
        : 0;
  const modalBottomInset = Math.max(insets.bottom, 16);
  const [user, setUser] = useState<{
    id?: string;
    email: string;
    firstName?: string;
    lastName?: string;
    username?: string;
    profilePhotoUrl?: string;
    role?: string;
  } | null>(null);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [unreadNotifCount, setUnreadNotifCount] = useState<number>(0);
  const [vitrinListings, setVitrinListings] = useState<ShowcaseItem[]>([]);
  const [recentListings, setRecentListings] = useState<ShowcaseItem[]>([]);
  const [promoTab, setPromoTab] = useState<'vitrin' | 'acil'>('vitrin');
  const [loadingListings, setLoadingListings] = useState(false);

  // Dynamic chunking: 1 row of up to 10 items (1*10), 2 rows when >10 (2*10), 3 rows when >20 (3*10)
  const vitrinRows = useMemo(() => {
    const rows: ShowcaseItem[][] = [];
    const chunkSize = 10;
    for (let i = 0; i < vitrinListings.length; i += chunkSize) {
      rows.push(vitrinListings.slice(i, i + chunkSize));
    }
    return rows;
  }, [vitrinListings]);

  // Auto-scroll loop for mobile Showcase / Vitrin horizontal slider rows
  const vitrinScrollRefs = useRef<(ScrollView | null)[]>([]);
  const vitrinScrollOffsets = useRef<number[]>([]);

  useEffect(() => {
    if (vitrinRows.length === 0) return;

    const cardWidthWithGap = 165 + 12; // 165px card width + 12px gap
    const interval = setInterval(() => {
      vitrinRows.forEach((rowItems, rowIndex) => {
        const scrollRef = vitrinScrollRefs.current[rowIndex];
        if (!scrollRef || rowItems.length <= 1) return;

        const currentOffset = vitrinScrollOffsets.current[rowIndex] || 0;
        const maxOffset = (rowItems.length - 1) * cardWidthWithGap;
        let nextOffset = currentOffset + cardWidthWithGap;

        if (nextOffset > maxOffset) {
          nextOffset = 0;
        }

        scrollRef.scrollTo({ x: nextOffset, animated: true });
        vitrinScrollOffsets.current[rowIndex] = nextOffset;
      });
    }, 3500);

    return () => clearInterval(interval);
  }, [vitrinRows]);

  // FULL 8-FILTER CASCADING VEHICLE QUERY STATE:
  // 1. Marka | 2. Model Ailesi | 3. Yıl | 4. Kasa Tipi | 5. Motor / Versiyon | 6. Yakıt | 7. Şanzıman | 8. Donanım
  const [brands, setBrands] = useState<Brand[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [years, setYears] = useState<string[]>([]);
  const [bodyTypes, setBodyTypes] = useState<string[]>([]);
  const [engines, setEngines] = useState<string[]>([]);
  const [fuelTypes, setFuelTypes] = useState<string[]>([]);
  const [transmissions, setTransmissions] = useState<string[]>([]);
  const [trims, setTrims] = useState<string[]>([]);

  const [selectedBrand, setSelectedBrand] = useState<Brand | null>(null);
  const [selectedModel, setSelectedModel] = useState<Model | null>(null);
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [selectedBodyType, setSelectedBodyType] = useState<string>('');
  const [selectedEngine, setSelectedEngine] = useState<string>('');
  const [selectedFuelType, setSelectedFuelType] = useState<string>('');
  const [selectedTransmission, setSelectedTransmission] = useState<string>('');
  const [selectedTrim, setSelectedTrim] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<'AUTOMOBILE' | 'SUV_PICKUP' | 'MINIVAN_PANELVAN' | 'MOTORCYCLE' | null>(null);
  const [isCategoryCycling, setIsCategoryCycling] = useState<boolean>(false);
  const [cyclingCategoryText, setCyclingCategoryText] = useState<string>('Otomobil');
  const cycleTimeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const stopCategoryCycle = useCallback(() => {
    cycleTimeoutsRef.current.forEach((t) => clearTimeout(t));
    cycleTimeoutsRef.current = [];
    setIsCategoryCycling(false);
  }, []);

  const startCategoryCycle = useCallback(() => {
    stopCategoryCycle();
    // 1. Reset all vehicle choices
    setSelectedCategory(null);
    setSelectedBrand(null);
    setSelectedModel(null);
    setSelectedYear('');
    setSelectedBodyType('');
    setSelectedEngine('');
    setSelectedFuelType('');
    setSelectedTransmission('');
    setSelectedTrim('');
    setBrands([]);
    setModels([]);
    setYears([]);
    setBodyTypes([]);
    setEngines([]);
    setFuelTypes([]);
    setTransmissions([]);
    setTrims([]);

    // 2. Start cycling sequence
    setIsCategoryCycling(true);
    setCyclingCategoryText('Otomobil');

    // 1s -> Arazi, SUV & Pickup | 2s -> Minivan & Panelvan | 3s -> Motosiklet | 4s -> Seçiniz...
    const t1 = setTimeout(() => {
      setCyclingCategoryText('Arazi, SUV & Pickup');
    }, 1000);

    const t2 = setTimeout(() => {
      setCyclingCategoryText('Minivan & Panelvan');
    }, 2000);

    const t3 = setTimeout(() => {
      setCyclingCategoryText('Motosiklet');
    }, 3000);

    const t4 = setTimeout(() => {
      setCyclingCategoryText('Seçiniz...');
      setIsCategoryCycling(false);
    }, 4000);

    cycleTimeoutsRef.current = [t1, t2, t3, t4];
  }, [stopCategoryCycle]);

  // Loading States for Cascading Options
  const [loadingOptions, setLoadingOptions] = useState(false);

  // Auth Gate State for Araç Sorgula
  const [hasAuthToken, setHasAuthToken] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  // Modal Control
  const [queryModalVisible, setQueryModalVisible] = useState(standaloneQueryScreen);
  const [modalView, setModalView] = useState<'form' | 'step'>('form');
  const [activeStep, setActiveStep] = useState<
    'category' | 'brand' | 'model' | 'year' | 'bodyType' | 'engine' | 'fuelType' | 'transmission' | 'trim'
  >('brand');
  const [searchText, setSearchText] = useState('');

  // Start category cycle immediately when mounted as standalone /vehicle-query screen
  useEffect(() => {
    if (standaloneQueryScreen) {
      setModalView('form');
      startCategoryCycle();
    }
  }, [standaloneQueryScreen, startCategoryCycle]);

  // Open Araç Sorgula modal directly when navigated with openQueryModal param (e.g. from Dashboard / Favorites)
  const lastHandledQueryModalRef = useRef<string | null>(null);
  const openedFromExternalParamRef = useRef<boolean>(false);
  useEffect(() => {
    const paramVal = Array.isArray(params.openQueryModal) ? params.openQueryModal[0] : params.openQueryModal;
    if (paramVal && paramVal !== lastHandledQueryModalRef.current) {
      lastHandledQueryModalRef.current = paramVal;
      openedFromExternalParamRef.current = true;
      setModalView('form');
      startCategoryCycle();
      setQueryModalVisible(true);
    }
  }, [params.openQueryModal, startCategoryCycle]);

  // Favorites Map
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});

  // Auto-scroll state for Keşfet discovery cards
  const kesfetScrollRef = useRef<ScrollView>(null);
  const kesfetContentWidthRef = useRef<number>(0);
  const kesfetLayoutWidthRef = useRef<number>(0);
  const kesfetDirectionRef = useRef<'right' | 'left'>('right');
  const kesfetUserInteractingRef = useRef<boolean>(false);
  const kesfetInteractionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const autoScrollInterval = setInterval(() => {
      if (kesfetUserInteractingRef.current) return;
      const maxOffset = kesfetContentWidthRef.current - kesfetLayoutWidthRef.current;
      if (maxOffset <= 10) return;

      if (kesfetDirectionRef.current === 'right') {
        kesfetScrollRef.current?.scrollTo({ x: maxOffset, animated: true });
        kesfetDirectionRef.current = 'left';
      } else {
        kesfetScrollRef.current?.scrollTo({ x: 0, animated: true });
        kesfetDirectionRef.current = 'right';
      }
    }, 3200);

    return () => {
      clearInterval(autoScrollInterval);
      if (kesfetInteractionTimerRef.current) {
        clearTimeout(kesfetInteractionTimerRef.current);
      }
    };
  }, []);

  const handleKesfetUserTouch = useCallback(() => {
    kesfetUserInteractingRef.current = true;
    if (kesfetInteractionTimerRef.current) {
      clearTimeout(kesfetInteractionTimerRef.current);
    }
    kesfetInteractionTimerRef.current = setTimeout(() => {
      kesfetUserInteractingRef.current = false;
    }, 5000);
  }, []);

  useEffect(() => {
    checkUserSession();
    if (!standaloneQueryScreen) {
      fetchFeaturedListings();
    }
    if (selectedCategory) {
      fetchBrands(selectedCategory);
    }
    return () => {
      stopCategoryCycle();
    };
  }, [selectedCategory, stopCategoryCycle, standaloneQueryScreen]);

  // 1. Brand Changes -> Fetch Models
  useEffect(() => {
    if (selectedBrand) {
      fetchModelsForBrand(selectedBrand.id);
    } else {
      setModels([]);
      setSelectedModel(null);
    }
  }, [selectedBrand]);

  // 2. Model Changes -> Fetch Years
  useEffect(() => {
    if (selectedBrand && selectedModel) {
      fetchYearsForModel(selectedBrand.name, selectedModel.name);
    } else {
      setYears([]);
      setSelectedYear('');
    }
  }, [selectedBrand, selectedModel]);

  // 3. Year Changes -> Fetch Body Types
  useEffect(() => {
    if (selectedBrand && selectedModel && selectedYear) {
      fetchBodyTypes(selectedBrand.name, selectedModel.name, selectedYear);
    } else {
      setBodyTypes([]);
      setSelectedBodyType('');
    }
  }, [selectedBrand, selectedModel, selectedYear]);

  // 4. Body Type Changes -> Fetch Engines
  useEffect(() => {
    if (selectedBrand && selectedModel && selectedYear) {
      fetchEngines(selectedBrand.name, selectedModel.name, selectedYear, selectedBodyType);
    } else {
      setEngines([]);
      setSelectedEngine('');
    }
  }, [selectedBrand, selectedModel, selectedYear, selectedBodyType]);

  // 5. Engine Changes -> Fetch Fuel Types
  useEffect(() => {
    if (selectedBrand && selectedModel) {
      fetchFuelTypes(selectedBrand.name, selectedModel.name, selectedYear, selectedBodyType, selectedEngine);
    } else {
      setFuelTypes([]);
      setSelectedFuelType('');
    }
  }, [selectedBrand, selectedModel, selectedYear, selectedBodyType, selectedEngine]);

  // 6. Fuel Type Changes -> Fetch Transmissions
  useEffect(() => {
    if (selectedBrand && selectedModel) {
      fetchTransmissions(
        selectedBrand.name,
        selectedModel.name,
        selectedYear,
        selectedBodyType,
        selectedEngine,
        selectedFuelType
      );
    } else {
      setTransmissions([]);
      setSelectedTransmission('');
    }
  }, [selectedBrand, selectedModel, selectedYear, selectedBodyType, selectedEngine, selectedFuelType]);

  // 7. Transmission Changes -> Fetch Trims (Donanım)
  useEffect(() => {
    if (selectedBrand && selectedModel) {
      fetchTrims(
        selectedBrand.name,
        selectedModel.name,
        selectedYear,
        selectedBodyType,
        selectedEngine,
        selectedFuelType,
        selectedTransmission
      );
    } else {
      setTrims([]);
      setSelectedTrim('');
    }
  }, [selectedBrand, selectedModel, selectedYear, selectedBodyType, selectedEngine, selectedFuelType, selectedTransmission]);

  const checkUserSession = async () => {
    try {
      const token = (await AsyncStorage.getItem('accessToken')) || (await AsyncStorage.getItem('token'));
      if (token) {
        setHasAuthToken(true);
        const res = await fetch(`${API_URL}/users/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const profile = await res.json();
          setUser(profile);
        } else if (res.status === 401) {
          await AsyncStorage.removeItem('accessToken');
          await AsyncStorage.removeItem('token');
          setHasAuthToken(false);
          setUser(null);
        }
      } else {
        setHasAuthToken(false);
        setUser(null);
      }
    } catch (err) {
      console.error('Session check error:', err);
    } finally {
      setAuthChecked(true);
    }
  };

  const fetchUnreadCount = async () => {
    try {
      const token = await AsyncStorage.getItem('accessToken') || await AsyncStorage.getItem('token');
      if (!token) {
        setUnreadCount(0);
        return;
      }
      const res = await fetch(`${API_URL}/conversations/unread-count`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(Number(data?.unreadCount || data?.count || 0));
      }
      fetchUnreadNotificationCount().then(setUnreadNotifCount).catch(() => {});
      registerDevicePushToken().catch(() => {});
    } catch (e) {
      // silent
    }
  };

  useFocusEffect(
    useCallback(() => {
      checkUserSession();
      if (!standaloneQueryScreen) {
        fetchUnreadCount();
      }
    }, [standaloneQueryScreen])
  );

  const mapApiListingItems = (apiItems: any[]): ShowcaseItem[] => {
    return apiItems.map((item: any, idx: number) => {
      const brandStr = item.vehicleVariant?.brand?.name || item.customBrand || '';
      const modelStr = item.vehicleVariant?.model?.name || item.customModel || '';
      const computedTitle = item.title || `${brandStr} ${modelStr}`.trim() || 'Araç İlanı';

      const priceVal = Number(item.priceAmount || item.price || 0);
      const yearVal = Number(item.modelYear || item.year || item.vehicleVariant?.year || 2020);
      const kmVal = Number(item.kilometers || item.mileage || 0);

      const firstImage =
        item.media?.[0]?.url ||
        item.media?.[0]?.mediaUrl ||
        item.photos?.[0]?.url ||
        item.images?.[0] ||
        null;

      const imgUrl = resolveVehicleImageUrl(firstImage, brandStr, modelStr);

      return {
        id: item.id || `api-${idx}`,
        title: computedTitle,
        price: priceVal,
        year: yearVal,
        mileage: kmVal,
        city: item.city ? item.city.trim() : 'İstanbul',
        isUrgent: !!item.isUrgent,
        isShowcaseFeedActive: !!item.isShowcaseFeedActive,
        isAiReady: !!item.isAiReady,
        imageUrl: imgUrl,
        brandName: brandStr || 'Marka',
        modelName: modelStr || 'Model',
      };
    });
  };

  const fetchFeaturedListings = async (tab: 'vitrin' | 'acil' = promoTab) => {
    setLoadingListings(true);
    try {
      const queryParam = tab === 'vitrin' ? 'showcaseOnly=true' : 'urgentOnly=true';
      const res = await fetch(`${API_URL}/listings?${queryParam}&limit=30`);
      if (res.ok) {
        const data = await res.json();
        const apiItems = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data?.data)
              ? data.data
              : Array.isArray(data?.data?.items)
                ? data.data.items
                : Array.isArray(data?.listings)
                  ? data.listings
                  : [];

        if (apiItems.length > 0) {
          setVitrinListings(mapApiListingItems(apiItems));
        } else {
          setVitrinListings([]);
          // Fetch recent active listings when vitrin/acil is empty
          const fallbackRes = await fetch(`${API_URL}/listings?limit=12`);
          if (fallbackRes.ok) {
            const fbData = await fallbackRes.json();
            const fbItems = Array.isArray(fbData)
              ? fbData
              : Array.isArray(fbData?.items)
                ? fbData.items
                : Array.isArray(fbData?.data)
                  ? fbData.data
                  : Array.isArray(fbData?.data?.items)
                    ? fbData.data.items
                    : Array.isArray(fbData?.listings)
                      ? fbData.listings
                      : [];
            setRecentListings(mapApiListingItems(fbItems));
          }
        }
      } else {
        setVitrinListings([]);
      }
    } catch (err) {
      console.error('Fetch listings error:', err);
      setVitrinListings([]);
    } finally {
      setLoadingListings(false);
    }
  };

  // 1. Fetch All Brands
  const handleCategoryChange = (newCat: 'AUTOMOBILE' | 'SUV_PICKUP' | 'MINIVAN_PANELVAN' | 'MOTORCYCLE') => {
    if (newCat === selectedCategory) return;
    setSelectedCategory(newCat);
    setSelectedBrand(null);
    setSelectedModel(null);
    setSelectedYear('');
    setSelectedBodyType('');
    setSelectedEngine('');
    setSelectedFuelType('');
    setSelectedTransmission('');
    setSelectedTrim('');
    setBrands([]);
    setModels([]);
    setYears([]);
    setBodyTypes([]);
    setEngines([]);
    setFuelTypes([]);
    setTransmissions([]);
    setTrims([]);
    fetchBrands(newCat);
  };

  // 1. Fetch All Brands (Scoped by Category)
  const fetchBrands = async (
    cat: 'AUTOMOBILE' | 'SUV_PICKUP' | 'MINIVAN_PANELVAN' | 'MOTORCYCLE' | null = selectedCategory
  ) => {
    if (!cat) return;
    setLoadingOptions(true);
    try {
      const res = await fetch(`${API_URL}/vehicle-filters/brands?category=${cat}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          const sorted = json.data
            .map((b: any) => ({ id: b.value || b.label || b.id, name: b.label || b.name || b.value }))
            .sort((a: any, b: any) => a.name.localeCompare(b.name, 'tr'));
          setBrands(sorted);
        }
      }
    } catch (err) {
      console.error('Fetch brands error:', err);
    } finally {
      setLoadingOptions(false);
    }
  };

  // 2. Fetch Models for Brand (Scoped by Brand & Category)
  const fetchModelsForBrand = async (brandId: string, brandName?: string, cat = selectedCategory) => {
    setLoadingOptions(true);
    try {
      const bName = brandName || selectedBrand?.name || '';
      const res = await fetch(`${API_URL}/vehicle-filters/models?brand=${encodeURIComponent(bName)}&category=${cat}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          const sorted = json.data
            .map((m: any) => ({ id: m.value || m.label || m.id, name: m.label || m.name || m.value }))
            .sort((a: any, b: any) => a.name.localeCompare(b.name, 'tr'));
          setModels(sorted);
        }
      }
    } catch (err) {
      console.error('Fetch models error:', err);
    } finally {
      setLoadingOptions(false);
    }
  };

  // 3. Fetch Years for Model
  const fetchYearsForModel = async (brandName: string, modelName: string, cat = selectedCategory) => {
    setLoadingOptions(true);
    try {
      const res = await fetch(
        `${API_URL}/vehicle-filters/years?brand=${encodeURIComponent(brandName)}&modelFamily=${encodeURIComponent(modelName)}&category=${cat}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          const list = json.data.map((item: any) =>
            typeof item === 'string' ? item : item.value || item.label || String(item)
          );
          setYears(list);
          if (list.length === 1 && cat !== 'MOTORCYCLE') {
            setSelectedYear(list[0]);
            fetchBodyTypes(brandName, modelName, list[0], cat);
          }
        }
      }
    } catch (err) {
      console.error('Fetch years error:', err);
    } finally {
      setLoadingOptions(false);
    }
  };

  // 4. Fetch Body Types (Kasa Tipi)
  const fetchBodyTypes = async (brandName: string, modelName: string, year: string, cat = selectedCategory) => {
    setLoadingOptions(true);
    try {
      const res = await fetch(
        `${API_URL}/vehicle-filters/body-types?brand=${encodeURIComponent(brandName)}&modelFamily=${encodeURIComponent(modelName)}&year=${year}&category=${cat}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          const list = json.data.map((item: any) =>
            typeof item === 'string' ? item : item.value || item.label || item.name || String(item)
          );
          setBodyTypes(list);
          if (list.length === 1 && cat !== 'MOTORCYCLE') {
            setSelectedBodyType(list[0]);
            fetchEngines(brandName, modelName, year, list[0], cat);
          }
        }
      }
    } catch (err) {
      console.error('Fetch body types error:', err);
    } finally {
      setLoadingOptions(false);
    }
  };

  // 5. Fetch Engines (Motor / Versiyon)
  const fetchEngines = async (brandName: string, modelName: string, year?: string, bodyType?: string, cat = selectedCategory) => {
    setLoadingOptions(true);
    try {
      let url = `${API_URL}/vehicle-filters/engines?brand=${encodeURIComponent(brandName)}&modelFamily=${encodeURIComponent(modelName)}&category=${cat}`;
      if (year) url += `&year=${year}`;
      if (bodyType) url += `&bodyType=${encodeURIComponent(bodyType)}`;

      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          const list = json.data.map((item: any) =>
            typeof item === 'string' ? item : item.value || item.label || item.name || String(item)
          );
          setEngines(list);
          if (list.length === 1 && cat !== 'MOTORCYCLE') {
            setSelectedEngine(list[0]);
            fetchFuelTypes(brandName, modelName, year, bodyType, list[0], cat);
          }
        }
      }
    } catch (err) {
      console.error('Fetch engines error:', err);
    } finally {
      setLoadingOptions(false);
    }
  };

  // 6. Fetch Fuel Types (Yakıt)
  const fetchFuelTypes = async (brandName: string, modelName: string, year?: string, bodyType?: string, engine?: string, cat = selectedCategory) => {
    setLoadingOptions(true);
    try {
      let url = `${API_URL}/vehicle-filters/fuel-types?brand=${encodeURIComponent(brandName)}&modelFamily=${encodeURIComponent(modelName)}&category=${cat}`;
      if (year) url += `&year=${year}`;
      if (bodyType) url += `&bodyType=${encodeURIComponent(bodyType)}`;
      if (engine) url += `&engine=${encodeURIComponent(engine)}`;

      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
          const list = json.data.map((item: any) =>
            typeof item === 'string' ? item : item.value || item.label || item.name || String(item)
          );
          setFuelTypes(list);
          if (list.length === 1 && cat !== 'MOTORCYCLE') {
            setSelectedFuelType(list[0]);
            fetchTransmissions(brandName, modelName, year, bodyType, engine, list[0], cat);
          }
          return;
        }
      }

      setFuelTypes(['Benzin', 'Dizel', 'Hibrit', 'Elektrik', 'LPG']);
    } catch (err) {
      console.error('Fetch fuel types error:', err);
      setFuelTypes(['Benzin', 'Dizel', 'Hibrit', 'Elektrik', 'LPG']);
    } finally {
      setLoadingOptions(false);
    }
  };

  // 7. Fetch Transmissions (Şanzıman)
  const fetchTransmissions = async (
    brandName: string,
    modelName: string,
    year?: string,
    bodyType?: string,
    engine?: string,
    fuelType?: string,
    cat = selectedCategory
  ) => {
    setLoadingOptions(true);
    try {
      let url = `${API_URL}/vehicle-filters/transmissions?brand=${encodeURIComponent(brandName)}&modelFamily=${encodeURIComponent(modelName)}&category=${cat}`;
      if (year) url += `&year=${year}`;
      if (bodyType) url += `&bodyType=${encodeURIComponent(bodyType)}`;
      if (engine) url += `&engine=${encodeURIComponent(engine)}`;
      if (fuelType) url += `&fuelType=${encodeURIComponent(fuelType)}`;

      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          const list = json.data.map((item: any) =>
            typeof item === 'string' ? item : item.value || item.label || item.name || String(item)
          );
          setTransmissions(list);
          if (list.length === 1 && cat !== 'MOTORCYCLE') {
            setSelectedTransmission(list[0]);
            fetchTrims(brandName, modelName, year, bodyType, engine, fuelType, list[0], cat);
          }
        }
      }
    } catch (err) {
      console.error('Fetch transmissions error:', err);
    } finally {
      setLoadingOptions(false);
    }
  };

  // 8. Fetch Trims (Donanım)
  const fetchTrims = async (
    brandName: string,
    modelName: string,
    year?: string,
    bodyType?: string,
    engine?: string,
    fuelType?: string,
    transmission?: string,
    cat = selectedCategory
  ) => {
    setLoadingOptions(true);
    try {
      let url = `${API_URL}/vehicle-filters/trims?brand=${encodeURIComponent(brandName)}&modelFamily=${encodeURIComponent(modelName)}&category=${cat}`;
      if (year) url += `&year=${year}`;
      if (bodyType) url += `&bodyType=${encodeURIComponent(bodyType)}`;
      if (engine) url += `&engine=${encodeURIComponent(engine)}`;
      if (fuelType) url += `&fuelType=${encodeURIComponent(fuelType)}`;
      if (transmission) url += `&transmission=${encodeURIComponent(transmission)}`;

      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          const list = json.data.map((item: any) =>
            typeof item === 'string' ? item : item.value || item.label || item.name || String(item)
          );
          setTrims(list);
          if (list.length === 1 && cat !== 'MOTORCYCLE') {
            setSelectedTrim(list[0]);
          }
        }
      }
    } catch (err) {
      console.error('Fetch trims error:', err);
    } finally {
      setLoadingOptions(false);
    }
  };

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleStartReport = () => {
    if (selectedBrand && selectedModel) {
      const isMotoBrand = /hyosung|yamaha|kawasaki|ducati|harley|ktm|sym|kymco|vespa|piaggio|bajaj|cfmoto|mondial|rks|arora|yuki|motoguzzi|triumph|aprilia/i.test(selectedBrand.name);
      const isMoto = selectedCategory === 'MOTORCYCLE' || isMotoBrand;
      const effectiveCategory = isMoto ? 'MOTORCYCLE' : (selectedCategory || 'AUTOMOBILE');

      const wasExternal = openedFromExternalParamRef.current;
      openedFromExternalParamRef.current = false;
      setQueryModalVisible(false);

      const reportRoute = {
        pathname: '/vehicle-report' as const,
        params: {
          brand: selectedBrand.name,
          model: selectedModel.name,
          year: selectedYear && !selectedYear.startsWith('Tüm') ? selectedYear : undefined,
          bodyType: selectedBodyType && !selectedBodyType.startsWith('Tüm') ? selectedBodyType : undefined,
          engine: selectedEngine && !selectedEngine.startsWith('Tüm') ? selectedEngine : undefined,
          fuel: selectedFuelType && selectedFuelType !== 'Tümü' ? selectedFuelType : undefined,
          transmission: selectedTransmission && !selectedTransmission.startsWith('Tüm') ? selectedTransmission : undefined,
          trim: selectedTrim && !selectedTrim.startsWith('Tüm') ? selectedTrim : undefined,
          category: effectiveCategory,
        },
      };

      if (wasExternal) {
        router.replace(reportRoute as any);
      } else {
        router.push(reportRoute as any);
      }
    } else {
      openStepView('brand');
    }
  };

  const openStepView = (
    step: 'category' | 'brand' | 'model' | 'year' | 'bodyType' | 'engine' | 'fuelType' | 'transmission' | 'trim',
    overrideBrand?: Brand | null,
    overrideModel?: Model | null,
    overrideYear?: string,
    overrideBody?: string,
    overrideEngine?: string,
    overrideFuel?: string,
    overrideTrans?: string
  ) => {
    setActiveStep(step);
    setSearchText('');
    setModalView('step');

    if (step === 'category') {
      return;
    }

    const curBrand = overrideBrand !== undefined ? overrideBrand : selectedBrand;
    const curModel = overrideModel !== undefined ? overrideModel : selectedModel;
    const curYear = overrideYear !== undefined ? overrideYear : selectedYear;
    const curBody = overrideBody !== undefined ? overrideBody : selectedBodyType;
    const curEngine = overrideEngine !== undefined ? overrideEngine : selectedEngine;
    const curFuel = overrideFuel !== undefined ? overrideFuel : selectedFuelType;
    const curTrans = overrideTrans !== undefined ? overrideTrans : selectedTransmission;

    if (step === 'brand' && brands.length === 0) {
      fetchBrands();
    } else if (step === 'model' && curBrand) {
      fetchModelsForBrand(curBrand.id, curBrand.name);
    } else if (step === 'year' && curBrand && curModel) {
      fetchYearsForModel(curBrand.name, curModel.name);
    } else if (step === 'bodyType' && curBrand && curModel) {
      fetchBodyTypes(curBrand.name, curModel.name, curYear || '2020');
    } else if (step === 'engine' && curBrand && curModel) {
      fetchEngines(curBrand.name, curModel.name, curYear, curBody);
    } else if (step === 'fuelType' && curBrand && curModel) {
      fetchFuelTypes(curBrand.name, curModel.name, curYear, curBody, curEngine);
    } else if (step === 'transmission' && curBrand && curModel) {
      fetchTransmissions(curBrand.name, curModel.name, curYear, curBody, curEngine, curFuel);
    } else if (step === 'trim' && curBrand && curModel) {
      fetchTrims(curBrand.name, curModel.name, curYear, curBody, curEngine, curFuel, curTrans);
    }
  };

  const handleStepBack = () => {
    switch (activeStep) {
      case 'category':
        setModalView('form');
        break;
      case 'model':
        openStepView('brand');
        break;
      case 'year':
        openStepView('model');
        break;
      case 'bodyType':
        openStepView('year');
        break;
      case 'engine':
        openStepView('bodyType');
        break;
      case 'fuelType':
        openStepView('engine');
        break;
      case 'transmission':
        openStepView('fuelType');
        break;
      case 'trim':
        openStepView('transmission');
        break;
      case 'brand':
      default:
        setModalView('form');
        break;
    }
  };

  const isClosingQueryRef = useRef(false);

  const closeQueryModal = useCallback(() => {
    stopCategoryCycle();
    if (standaloneQueryScreen) {
      if (isClosingQueryRef.current) return;
      isClosingQueryRef.current = true;
      setTimeout(() => {
        isClosingQueryRef.current = false;
      }, 600);
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)' as any);
      }
      return;
    }
    setQueryModalVisible(false);
    const shouldReturnToPreviousScreen = openedFromExternalParamRef.current;
    openedFromExternalParamRef.current = false;
    if (params.openQueryModal) {
      try {
        router.setParams({ openQueryModal: '' });
      } catch {
        // ignore if router is transitioning
      }
    }
    if (shouldReturnToPreviousScreen) {
      goBackFromTab(router);
    }
  }, [stopCategoryCycle, standaloneQueryScreen, params.openQueryModal, router]);

  const handleModalBackGesture = () => {
    if (modalView === 'step') {
      handleStepBack();
    } else {
      closeQueryModal();
    }
  };

  const modalBackActionRef = useRef<() => void>(() => { });
  modalBackActionRef.current = handleModalBackGesture;

  const modalStateRef = useRef({ modalView, activeStep });
  modalStateRef.current = { modalView, activeStep };

  const touchSwipeStartRef = useRef<{ x: number; y: number; time: number; handled: boolean } | null>(null);

  useEffect(() => {
    if (!queryModalVisible && !standaloneQueryScreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      modalBackActionRef.current();
      return true;
    });
    return () => sub.remove();
  }, [queryModalVisible, standaloneQueryScreen]);

  const modalPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponderCapture: (_, gestureState) => {
          const { dx, dy, x0 } = gestureState;
          const absDx = Math.abs(dx);
          const absDy = Math.abs(dy);
          if (absDx < 18 || absDx < absDy * 1.35) return false;

          const isLeftEdge = x0 <= 55 && dx > 18;
          const isRightEdge =
            x0 >= windowWidth - 55 &&
            dx < -18 &&
            !(modalStateRef.current.modalView === 'step' && modalStateRef.current.activeStep === 'brand');
          const isFormHorizontalSwipe = modalStateRef.current.modalView === 'form' && dx > 28 && absDx > absDy * 1.7;

          return isLeftEdge || isRightEdge || isFormHorizontalSwipe;
        },
        onPanResponderMove: (_, gestureState) => {
          if (touchSwipeStartRef.current?.handled) return;
          const { dx, dy, x0 } = gestureState;
          const absDx = Math.abs(dx);
          const absDy = Math.abs(dy);
          const isLeftSwipeBack = (x0 <= 60 || modalStateRef.current.modalView === 'form') && dx > 52 && absDx > absDy * 1.35;
          const isRightSwipeBack =
            x0 >= windowWidth - 60 &&
            dx < -52 &&
            absDx > absDy * 1.35 &&
            !(modalStateRef.current.modalView === 'step' && modalStateRef.current.activeStep === 'brand');

          if (isLeftSwipeBack || isRightSwipeBack) {
            if (touchSwipeStartRef.current) {
              touchSwipeStartRef.current.handled = true;
            }
            modalBackActionRef.current();
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (touchSwipeStartRef.current?.handled) return;
          const { dx, dy, vx, x0 } = gestureState;
          const absDx = Math.abs(dx);
          const absDy = Math.abs(dy);
          const isLeftSwipeBack =
            (x0 <= 60 || modalStateRef.current.modalView === 'form') &&
            (dx > 42 || (dx > 24 && vx > 0.35)) &&
            absDx > absDy * 1.3;
          const isRightSwipeBack =
            x0 >= windowWidth - 60 &&
            (dx < -42 || (dx < -24 && vx < -0.35)) &&
            absDx > absDy * 1.3 &&
            !(modalStateRef.current.modalView === 'step' && modalStateRef.current.activeStep === 'brand');

          if (isLeftSwipeBack || isRightSwipeBack) {
            if (touchSwipeStartRef.current) {
              touchSwipeStartRef.current.handled = true;
            }
            modalBackActionRef.current();
          }
        },
      }),
    []
  );

  const leftEdgePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_, g) => {
          if (touchSwipeStartRef.current?.handled) return;
          if (g.dx > 42 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2) {
            if (touchSwipeStartRef.current) touchSwipeStartRef.current.handled = true;
            modalBackActionRef.current();
          }
        },
        onPanResponderRelease: (_, g) => {
          if (touchSwipeStartRef.current?.handled) return;
          if ((g.dx > 32 || (g.dx > 18 && g.vx > 0.3)) && Math.abs(g.dx) > Math.abs(g.dy) * 1.2) {
            if (touchSwipeStartRef.current) touchSwipeStartRef.current.handled = true;
            modalBackActionRef.current();
          }
        },
      }),
    []
  );

  const rightEdgePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_, g) => {
          if (touchSwipeStartRef.current?.handled) return;
          if (g.dx < -42 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2) {
            if (touchSwipeStartRef.current) touchSwipeStartRef.current.handled = true;
            modalBackActionRef.current();
          }
        },
        onPanResponderRelease: (_, g) => {
          if (touchSwipeStartRef.current?.handled) return;
          if ((g.dx < -32 || (g.dx < -18 && g.vx < -0.3)) && Math.abs(g.dx) > Math.abs(g.dy) * 1.2) {
            if (touchSwipeStartRef.current) touchSwipeStartRef.current.handled = true;
            modalBackActionRef.current();
          }
        },
      }),
    []
  );

  const selectOption = (rawItem: any) => {
    const itemString = typeof rawItem === 'string' ? rawItem : rawItem.name || rawItem.value || rawItem.label || String(rawItem);
    const itemObj = typeof rawItem === 'object' && rawItem.id ? rawItem : { id: itemString, name: itemString };

    if (activeStep === 'category') {
      const catId = (itemObj.id || itemObj.value || itemString) as 'AUTOMOBILE' | 'SUV_PICKUP' | 'MINIVAN_PANELVAN' | 'MOTORCYCLE';
      handleCategoryChange(catId);
      setModalView('form');
      return;
    }

    if (activeStep === 'brand') {
      const nextBrand = itemObj;
      setSelectedBrand(nextBrand);
      setSelectedModel(null);
      setSelectedYear('');
      setSelectedBodyType('');
      setSelectedEngine('');
      setSelectedFuelType('');
      setSelectedTransmission('');
      setSelectedTrim('');
      openStepView('model', nextBrand, null);
    } else if (activeStep === 'model') {
      const nextModel = itemObj;
      setSelectedModel(nextModel);
      if (selectedCategory === 'MOTORCYCLE') {
        setSelectedYear('Tüm Üretim Yılları');
        setSelectedBodyType('Tüm Tipler');
        setSelectedEngine('Tüm Motor / Versiyonlar');
        setSelectedFuelType('Tümü');
        setSelectedTransmission('Tüm Motor Hacimleri');
        setSelectedTrim('Tüm Vites Tipleri');
        setModalView('form');
        return;
      }
      setSelectedYear('');
      setSelectedBodyType('');
      setSelectedEngine('');
      setSelectedFuelType('');
      setSelectedTransmission('');
      setSelectedTrim('');
      openStepView('year', selectedBrand, nextModel);
    } else if (activeStep === 'year') {
      const nextYear = itemString;
      setSelectedYear(nextYear);
      setSelectedBodyType('');
      setSelectedEngine('');
      setSelectedFuelType('');
      setSelectedTransmission('');
      setSelectedTrim('');
      openStepView('bodyType', selectedBrand, selectedModel, nextYear);
    } else if (activeStep === 'bodyType') {
      const nextBody = itemString;
      setSelectedBodyType(nextBody);
      setSelectedEngine('');
      setSelectedFuelType('');
      setSelectedTransmission('');
      setSelectedTrim('');
      openStepView('engine', selectedBrand, selectedModel, selectedYear, nextBody);
    } else if (activeStep === 'engine') {
      const nextEngine = itemString;
      setSelectedEngine(nextEngine);
      setSelectedFuelType('');
      setSelectedTransmission('');
      setSelectedTrim('');
      openStepView('fuelType', selectedBrand, selectedModel, selectedYear, selectedBodyType, nextEngine);
    } else if (activeStep === 'fuelType') {
      const nextFuel = itemString;
      setSelectedFuelType(nextFuel);
      setSelectedTransmission('');
      setSelectedTrim('');
      openStepView('transmission', selectedBrand, selectedModel, selectedYear, selectedBodyType, selectedEngine, nextFuel);
    } else if (activeStep === 'transmission') {
      const nextTrans = itemString;
      setSelectedTransmission(nextTrans);
      setSelectedTrim('');
      openStepView('trim', selectedBrand, selectedModel, selectedYear, selectedBodyType, selectedEngine, selectedFuelType, nextTrans);
    } else if (activeStep === 'trim') {
      setSelectedTrim(itemString);
      setModalView('form');
    }
  };

  const getStepNumber = () => {
    switch (activeStep) {
      case 'category': return 0;
      case 'brand': return 1;
      case 'model': return 2;
      case 'year': return 3;
      case 'bodyType': return 4;
      case 'engine': return 5;
      case 'fuelType': return 6;
      case 'transmission': return 7;
      case 'trim': return 8;
      default: return 1;
    }
  };

  const getStepTitle = () => {
    switch (activeStep) {
      case 'category': return 'Vasıta Türü Seç';
      case 'brand': return selectedCategory === 'MOTORCYCLE' ? 'Motosiklet Markası Seç' : 'Marka Seç';
      case 'model': return 'Model Ailesi Seç';
      case 'year': return 'Yıl Seç';
      case 'bodyType': return 'Kasa Tipi Seç';
      case 'engine': return 'Motor / Versiyon Seç';
      case 'fuelType': return 'Yakıt Türü Seç';
      case 'transmission': return 'Şanzıman Tipi Seç';
      case 'trim': return 'Donanım Paketi Seç';
      default: return 'Marka Seç';
    }
  };

  const getStepSubtitle = () => {
    switch (activeStep) {
      case 'category': return 'Sorgulamak istediğiniz vasıta türünü seçerek devam edin.';
      case 'brand': return selectedCategory === 'MOTORCYCLE' ? 'Motosikletinizin markasını seçerek devam edin.' : 'Aracınızın markasını seçerek devam edin.';
      case 'model': return 'Seçtiğiniz marka için model ailesini belirleyin.';
      case 'year': return 'Seçtiğiniz model için yılı belirleyin.';
      case 'bodyType': return 'Seçtiğiniz model için kasa tipini belirleyin.';
      case 'engine': return 'Aracın için uygun motor / versiyon seçimini yap.';
      case 'fuelType': return 'Aracınızı çalıştıran yakıt türünü seçin.';
      case 'transmission': return 'Aracınızın şanzıman tipini seçin.';
      case 'trim': return 'Aracınız için donanım paketini seçin.';
      default: return 'Aracınızın markasını seçerek devam edin.';
    }
  };

  const getSearchPlaceholder = () => {
    switch (activeStep) {
      case 'category': return 'Vasıta türü ara...';
      case 'brand': return selectedCategory === 'MOTORCYCLE' ? 'Motosiklet markası ara...' : 'Marka ara...';
      case 'model': return 'Model ara...';
      case 'year': return 'Model yılı ara...';
      case 'bodyType': return 'Kasa tipi ara...';
      case 'engine': return 'Motor / versiyon ara...';
      case 'fuelType': return 'Yakıt türü ara...';
      case 'transmission': return 'Şanzıman ara...';
      case 'trim': return 'Donanım paketi ara...';
      default: return 'Ara...';
    }
  };

  // Helper to get normalized options list for step view
  const getStepData = () => {
    let list: any[] = [];
    if (activeStep === 'brand') list = brands;
    else if (activeStep === 'model') list = models;
    else if (activeStep === 'year') list = years;
    else if (activeStep === 'bodyType') list = bodyTypes;
    else if (activeStep === 'engine') list = engines;
    else if (activeStep === 'fuelType') list = fuelTypes;
    else if (activeStep === 'transmission') list = transmissions;
    else if (activeStep === 'trim') list = trims;

    const normalized = list.map((item) => {
      if (typeof item === 'object' && item !== null && !item.name) {
        return item.value || item.label || String(item);
      }
      return item;
    });

    if (!searchText) return normalized;
    return normalized.filter((item) => {
      const val = typeof item === 'string' ? item : item.name || item.label || item.value || '';
      return val.toLowerCase().includes(searchText.toLowerCase());
    });
  };

  // Group brands alphabetically
  const getGroupedBrands = () => {
    let filtered = brands;
    if (searchText) {
      filtered = brands.filter((b) => b.name.toLowerCase().includes(searchText.toLowerCase()));
    }

    const groups: Record<string, Brand[]> = {};
    filtered.forEach((brand) => {
      const firstChar = brand.name.charAt(0).toUpperCase();
      const key = /[A-Z]/.test(firstChar) ? firstChar : '#';
      if (!groups[key]) groups[key] = [];
      groups[key].push(brand);
    });

    return Object.keys(groups)
      .sort()
      .map((key) => ({ key, data: groups[key] }));
  };

  // Get Popular Brand list
  const getPopularBrands = () => {
    return brands.filter((b) => POPULAR_BRAND_NAMES.includes(b.name));
  };

  return (
    <SafeAreaView style={styles.container} edges={standaloneQueryScreen ? [] : ['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {!standaloneQueryScreen && (
        <>
          {/* TOP HEADER - White Clean Navbar */}
          <View style={styles.topNavbar}>
            <View style={styles.logoRow}>
              <Image
                source={require('../../../assets/images/torkscout-header-logo.png')}
                style={{ width: 156, height: 26 }}
                resizeMode="contain"
              />
            </View>

            <View style={[styles.topRightActions, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
              <TouchableOpacity
                style={styles.headerProfileButton}
                onPress={() => router.push('/notifications' as any)}
                activeOpacity={0.8}
              >
                <View style={styles.headerProfileIconBox}>
                  <Ionicons name="notifications-outline" size={20} color="#0f172a" />
                </View>
                {unreadNotifCount > 0 && (
                  <View style={styles.headerBadge}>
                    <Text style={styles.headerBadgeText}>
                      {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.headerProfileButton}
                onPress={() => router.navigate('/(tabs)/profile' as any)}
                activeOpacity={0.8}
              >
                {user?.profilePhotoUrl ? (
                  <ExpoImage
                    source={{ uri: formatCloudflareImageUrl(user.profilePhotoUrl) }}
                    style={styles.headerProfileImg}
                    contentFit="cover"
                  />
                ) : user?.firstName || user?.username ? (
                  <View style={styles.headerProfileInitialBox}>
                    <Text style={styles.headerProfileInitialText}>
                      {(user?.firstName?.[0] || user?.username?.[0] || 'U').toUpperCase()}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.headerProfileIconBox}>
                    <Ionicons name="person-outline" size={18} color="#0f172a" />
                  </View>
                )}

                {/* Notification Count Badge */}
                {unreadCount > 0 && (
                  <View style={styles.headerBadge}>
                    <Text style={styles.headerBadgeText}>
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {/* HERO BANNER CARD - Deep Navy Blue with EXACT VECTOR SPEED LOGO FROM WEB SITE */}
            <View style={styles.heroCardContainer}>
              <View style={styles.heroContentLeft}>
                <Text style={styles.heroTitle}>İlanı gör, aracı anla, doğru kararı ver</Text>
                <Text style={styles.heroSubtitle}>
                  Araçları karşılaştırın, size en uygun aracı keşfedin.
                </Text>

                <View style={styles.heroActionsRow}>
                  <TouchableOpacity
                    style={styles.heroOrangeButton}
                    activeOpacity={0.85}
                    onPress={() => {
                      router.push('/vehicle-query' as any);
                    }}
                  >
                    <Text style={styles.heroOrangeButtonText}>Araç Sorgula</Text>
                    <Ionicons name="arrow-forward" size={16} color="#ffffff" style={{ marginLeft: 6 }} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.heroOutlineButton}
                    activeOpacity={0.85}
                    onPress={() => router.push('/comparison')}
                  >
                    <Text style={styles.heroOutlineButtonText}>Araç Karşılaştır</Text>
                    <Ionicons name="scale-outline" size={16} color="#ea580c" style={{ marginLeft: 6 }} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Exact Web Vector SVG Speed Logo */}
              <View style={styles.heroLogoWrapper}>
                <TorkScoutWebExactAnimatedLogo />
              </View>
            </View>

            {/* KEŞFET SECTION */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Keşfet</Text>
              <TouchableOpacity onPress={() => router.navigate('/(tabs)/kesfet' as any)}>
                <Text style={styles.sectionLinkText}>Keşfete Git</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              ref={kesfetScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.kesfetScrollRow}
              onContentSizeChange={(w) => {
                kesfetContentWidthRef.current = w;
              }}
              onLayout={(e) => {
                kesfetLayoutWidthRef.current = e.nativeEvent.layout.width;
              }}
              onTouchStart={handleKesfetUserTouch}
              onScrollBeginDrag={handleKesfetUserTouch}
            >
              {/* 1. Araç Rehberi */}
              <TouchableOpacity
                style={styles.kesfetCard}
                activeOpacity={0.85}
                onPress={() => router.push('/vehicle-guide' as any)}
              >
                <Image
                  source={require('../../../assets/images/arac-rehberi-icon.png')}
                  style={{ width: 42, height: 42, borderRadius: 12 }}
                  resizeMode="contain"
                />
                <View style={styles.kesfetCardContent}>
                  <Text style={styles.kesfetCardText}>Araç Rehberi</Text>
                  <Text style={styles.kesfetCardSubText}>Kronik &amp; Teknik</Text>
                </View>
                <Ionicons name="chevron-forward" size={13} color="#cbd5e1" />
              </TouchableOpacity>

              {/* 2. Aracını Bul */}
              <TouchableOpacity
                style={styles.kesfetCard}
                activeOpacity={0.85}
                onPress={() => router.push('/aracini-bul' as any)}
              >
                <Image
                  source={require('../../../assets/images/aracini-bul-icon.png')}
                  style={{ width: 42, height: 42, borderRadius: 12 }}
                  resizeMode="contain"
                />
                <View style={styles.kesfetCardContent}>
                  <Text style={styles.kesfetCardText}>Aracını Bul</Text>
                  <Text style={styles.kesfetCardSubText}>Kaydır &amp; Keşfet</Text>
                </View>
                <Ionicons name="chevron-forward" size={13} color="#cbd5e1" />
              </TouchableOpacity>

              {/* 3. Akış */}
              <TouchableOpacity
                style={styles.kesfetCard}
                activeOpacity={0.85}
                onPress={() => router.push('/ilan-akisi')}
              >
                <Image
                  source={require('../../../assets/images/akis-icon.png')}
                  style={{ width: 42, height: 42, borderRadius: 12 }}
                  resizeMode="contain"
                />
                <View style={styles.kesfetCardContent}>
                  <Text style={styles.kesfetCardText}>Akış</Text>
                  <Text style={styles.kesfetCardSubText}>Canlı Paylaşımlar</Text>
                </View>
                <Ionicons name="chevron-forward" size={13} color="#cbd5e1" />
              </TouchableOpacity>

              {/* 4. İşi Cepte Öneriyor */}
              <TouchableOpacity
                style={styles.kesfetCard}
                activeOpacity={0.85}
                onPressIn={handleKesfetUserTouch}
                onPress={() => router.push('/isicepte' as any)}
              >
                <Image
                  source={require('../../../assets/images/isicepte-logo.png')}
                  style={{ width: 42, height: 42, borderRadius: 12 }}
                  resizeMode="contain"
                />
                <View style={styles.kesfetCardContent}>
                  <Text style={styles.kesfetCardText}>İşi Cepte Öneriyor</Text>
                  <Text style={styles.kesfetCardSubText}>Onaylı Ustalar</Text>
                </View>
                <Ionicons name="chevron-forward" size={13} color="#cbd5e1" />
              </TouchableOpacity>
            </ScrollView>

            {/* VİTRİN / ACİL PROMOTIONAL SECTION */}
            <View style={styles.promoSectionContainer}>
              <View style={styles.promoHeaderRow}>
                {/* Direct 2-State Segmented Navigation Header */}
                <View style={styles.promoSegmentWrap}>
                  <TouchableOpacity
                    style={[
                      styles.promoSegmentBtn,
                      promoTab === 'vitrin' && styles.promoSegmentBtnVitrinActive,
                    ]}
                    activeOpacity={0.8}
                    onPress={() => {
                      setPromoTab('vitrin');
                      fetchFeaturedListings('vitrin');
                    }}
                  >
                    <Ionicons
                      name="star"
                      size={13}
                      color={promoTab === 'vitrin' ? '#0f172a' : '#64748b'}
                    />
                    <Text
                      style={[
                        styles.promoSegmentText,
                        promoTab === 'vitrin' && styles.promoSegmentTextVitrinActive,
                      ]}
                    >
                      Vitrin
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.promoSegmentBtn,
                      promoTab === 'acil' && styles.promoSegmentBtnAcilActive,
                    ]}
                    activeOpacity={0.8}
                    onPress={() => {
                      setPromoTab('acil');
                      fetchFeaturedListings('acil');
                    }}
                  >
                    <Ionicons
                      name="flame"
                      size={13}
                      color={promoTab === 'acil' ? '#ffffff' : '#64748b'}
                    />
                    <Text
                      style={[
                        styles.promoSegmentText,
                        promoTab === 'acil' && styles.promoSegmentTextAcilActive,
                      ]}
                    >
                      Acil İlanlar
                    </Text>
                  </TouchableOpacity>
                </View>

                {vitrinListings.length > 0 && (
                  <TouchableOpacity
                    onPress={() =>
                      router.push({
                        pathname: '/listings',
                        params: promoTab === 'vitrin' ? { showcaseOnly: 'true' } : { urgentOnly: 'true' },
                      })
                    }
                    style={styles.promoAllLink}
                  >
                    <Text style={styles.promoAllLinkText}>
                      {promoTab === 'vitrin' ? 'Tüm Vitrin İlanları' : 'Tüm Acil İlanlar'}
                    </Text>
                    <Ionicons name="chevron-forward" size={13} color="#ea580c" />
                  </TouchableOpacity>
                )}
              </View>

              <Text style={styles.promoSubDesc}>
                {promoTab === 'vitrin'
                  ? 'Vitrin görünürlük hakkı aktif olan öne çıkan araç ilanları.'
                  : 'Acil satılık rozeti aktif olan fırsat araç ilanları.'}
              </Text>

              {loadingListings ? (
                <TorkScoutLoader style={{ marginVertical: 32 }} />
              ) : vitrinListings.length > 0 ? (
                <View style={styles.vitrinRowsWrapper}>
                  {vitrinRows.map((rowItems, rowIndex) => (
                    <ScrollView
                      key={`vitrin-row-${rowIndex}`}
                      ref={(el) => {
                        vitrinScrollRefs.current[rowIndex] = el;
                      }}
                      onScroll={(e) => {
                        vitrinScrollOffsets.current[rowIndex] = e.nativeEvent.contentOffset.x;
                      }}
                      scrollEventThrottle={16}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.vitrinHorizontalScrollContent}
                      style={styles.vitrinRowScrollView}
                    >
                      {rowItems.map((item) => {
                        const isFav = !!favorites[item.id];
                        return (
                          <TouchableOpacity
                            key={item.id}
                            style={styles.vitrinCard}
                            activeOpacity={0.9}
                            onPress={() => router.push({ pathname: '/listings/[id]', params: { id: item.id } })}
                          >
                            <View style={styles.vitrinImageContainer}>
                              <ExpoImage
                                source={{ uri: item.imageUrl }}
                                style={styles.vitrinCarImage}
                                contentFit="cover"
                                cachePolicy="memory-disk"
                              />

                              {/* Floating Badges Overlay (Vitrin & Acil) */}
                              <View style={styles.vitrinBadgesOverlay}>
                                {item.isUrgent && <UrgentBadge size="small" />}
                                {item.isShowcaseFeedActive && <ShowcaseBadge size="small" />}
                              </View>

                              <TouchableOpacity
                                style={styles.favCircleButton}
                                onPress={() => toggleFavorite(item.id)}
                              >
                                <Ionicons
                                  name={isFav ? 'heart' : 'heart-outline'}
                                  size={17}
                                  color={isFav ? '#ef4444' : '#ffffff'}
                                />
                              </TouchableOpacity>
                            </View>

                            <View style={styles.vitrinCardBody}>
                              <Text style={styles.vitrinTitle} numberOfLines={2}>
                                {item.title}
                              </Text>

                              <Text style={styles.vitrinSpecs}>
                                {item.year} • {(item.mileage ?? 0).toLocaleString('tr-TR')} km
                              </Text>

                              <View style={styles.vitrinPriceRow}>
                                <Text style={styles.vitrinPrice}>
                                  {(item.price ?? 0).toLocaleString('tr-TR')} ₺
                                </Text>
                                <Text style={styles.vitrinCityBadge}>{item.city}</Text>
                              </View>
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  ))}
                </View>
              ) : recentListings.length > 0 ? (
                <View style={{ marginTop: 6 }}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionTitle}>Son Eklenen İlanlar</Text>
                    <TouchableOpacity onPress={() => router.push('/listings')}>
                      <Text style={styles.sectionLinkText}>Tümünü Gör</Text>
                    </TouchableOpacity>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.vitrinHorizontalScrollContent}
                    style={styles.vitrinRowScrollView}
                  >
                    {recentListings.map((item) => {
                      const isFav = !!favorites[item.id];
                      return (
                        <TouchableOpacity
                          key={`recent-${item.id}`}
                          style={styles.vitrinCard}
                          activeOpacity={0.9}
                          onPress={() => router.push({ pathname: '/listings/[id]', params: { id: item.id } })}
                        >
                          <View style={styles.vitrinImageContainer}>
                            <ExpoImage
                              source={{ uri: item.imageUrl }}
                              style={styles.vitrinCarImage}
                              contentFit="cover"
                              cachePolicy="memory-disk"
                            />
                            <View style={styles.vitrinBadgesOverlay}>
                              {item.isUrgent && <UrgentBadge size="small" />}
                              {item.isShowcaseFeedActive && <ShowcaseBadge size="small" />}
                            </View>
                            <TouchableOpacity
                              style={styles.favCircleButton}
                              onPress={() => toggleFavorite(item.id)}
                            >
                              <Ionicons
                                name={isFav ? 'heart' : 'heart-outline'}
                                size={17}
                                color={isFav ? '#ef4444' : '#ffffff'}
                              />
                            </TouchableOpacity>
                          </View>
                          <View style={styles.vitrinCardBody}>
                            <Text style={styles.vitrinTitle} numberOfLines={2}>
                              {item.title}
                            </Text>
                            <Text style={styles.vitrinSpecs}>
                              {item.year} • {(item.mileage ?? 0).toLocaleString('tr-TR')} km
                            </Text>
                            <View style={styles.vitrinPriceRow}>
                              <Text style={styles.vitrinPrice}>
                                {(item.price ?? 0).toLocaleString('tr-TR')} ₺
                              </Text>
                              <Text style={styles.vitrinCityBadge}>{item.city}</Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : (
                <View style={styles.emptyPromoBox}>
                  <View style={styles.emptyPromoCompactLeft}>
                    <View style={styles.emptyPromoIconWrap}>
                      <Ionicons
                        name={promoTab === 'vitrin' ? 'star-outline' : 'flame-outline'}
                        size={18}
                        color="#64748b"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.emptyPromoTitle}>
                        {promoTab === 'vitrin'
                          ? 'Şu anda vitrinde aktif ilan bulunmuyor.'
                          : 'Şu anda acil satılık aktif ilan bulunmuyor.'}
                      </Text>
                      <Text style={styles.emptyPromoSub}>
                        Tüm satılık araçları incelemek için Akış'a göz atabilirsiniz.
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.emptyPromoBtn}
                    onPress={() => router.push('/ilan-akisi')}
                  >
                    <Text style={styles.emptyPromoBtnText}>Akışa Git ➔</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </ScrollView>
        </>
      )}

      {/* SINGLE UNIFIED MODAL / STANDALONE SCREEN MATCHING REFERENCE UI */}
      {standaloneQueryScreen || queryModalVisible ? (
        <View
          style={[
            styles.fullModalContainer,
            {
              paddingTop: modalTopInset,
              paddingBottom: modalBottomInset,
            },
          ]}
          {...modalPanResponder.panHandlers}
          onTouchStart={(e) => {
            const touch = e.nativeEvent;
            touchSwipeStartRef.current = {
              x: touch.pageX,
              y: touch.pageY,
              time: Date.now(),
              handled: false,
            };
          }}
          onTouchMove={(e) => {
            const start = touchSwipeStartRef.current;
            if (!start || start.handled) return;
            const touch = e.nativeEvent;
            const dx = touch.pageX - start.x;
            const dy = touch.pageY - start.y;
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);

            const isLeftEdgeSwipe = (start.x <= 60 || modalStateRef.current.modalView === 'form') && dx > 55 && absDx > absDy * 1.4;
            const isRightEdgeSwipe =
              start.x >= windowWidth - 60 &&
              dx < -55 &&
              absDx > absDy * 1.4 &&
              !(modalStateRef.current.modalView === 'step' && modalStateRef.current.activeStep === 'brand');

            if (isLeftEdgeSwipe || isRightEdgeSwipe) {
              start.handled = true;
              modalBackActionRef.current();
            }
          }}
          onTouchEnd={(e) => {
            const start = touchSwipeStartRef.current;
            if (!start || start.handled) return;
            const touch = e.nativeEvent;
            const dx = touch.pageX - start.x;
            const dy = touch.pageY - start.y;
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);

            const isLeftEdgeSwipe = (start.x <= 60 || modalStateRef.current.modalView === 'form') && dx > 42 && absDx > absDy * 1.35;
            const isRightEdgeSwipe =
              start.x >= windowWidth - 60 &&
              dx < -42 &&
              absDx > absDy * 1.35 &&
              !(modalStateRef.current.modalView === 'step' && modalStateRef.current.activeStep === 'brand');

            if (isLeftEdgeSwipe || isRightEdgeSwipe) {
              start.handled = true;
              modalBackActionRef.current();
            }
            touchSwipeStartRef.current = null;
          }}
        >
          {/* iOS & Android Left-Edge Native-Feel Swipe Zone */}
          <View
            style={{
              position: 'absolute',
              left: 0,
              top: modalTopInset + 56,
              bottom: 0,
              width: 20,
              zIndex: 999,
            }}
            {...leftEdgePanResponder.panHandlers}
          />
          {!(modalView === 'step' && activeStep === 'brand') && (
            <View
              style={{
                position: 'absolute',
                right: 0,
                top: modalTopInset + 56,
                bottom: 0,
                width: 20,
                zIndex: 999,
              }}
              {...rightEdgePanResponder.panHandlers}
            />
          )}
          {!authChecked ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
              <ActivityIndicator size="large" color="#ea580c" />
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#64748b' }}>
                Yükleniyor...
              </Text>
            </View>
          ) : !hasAuthToken ? (
            <ScrollView
              contentContainerStyle={[styles.refFormPadding, { gap: 14, paddingBottom: 40 }]}
              showsVerticalScrollIndicator={false}
            >
              {/* Header with Back Arrow & Centered Title */}
              <View style={styles.refHeaderRow}>
                <TouchableOpacity
                  style={styles.refBackButton}
                  onPress={closeQueryModal}
                >
                  <Ionicons name="chevron-back" size={24} color="#0f172a" />
                </TouchableOpacity>
                <Text style={styles.refHeaderTitle}>Araç Sorgula</Text>
                <View style={{ width: 24 }} />
              </View>

              {/* 1. Üst Başlık (Hero Alanı) */}
              <View
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 20,
                  padding: 20,
                  borderWidth: 1,
                  borderColor: '#fed7aa',
                  alignItems: 'center',
                  shadowColor: '#0f172a',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.05,
                  shadowRadius: 10,
                  elevation: 2,
                }}
              >
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 28,
                    backgroundColor: '#fff7ed',
                    borderWidth: 1,
                    borderColor: '#fdba74',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 12,
                  }}
                >
                  <Ionicons name="search" size={26} color="#ea580c" />
                </View>
                <Text
                  style={{
                    fontSize: 20,
                    fontWeight: '900',
                    color: '#0f172a',
                    textAlign: 'center',
                    letterSpacing: -0.4,
                  }}
                >
                  Tork Scout AI Araç Sorgulama & Risk Raporu
                </Text>
                <Text
                  style={{
                    fontSize: 13,
                    color: '#475569',
                    textAlign: 'center',
                    lineHeight: 20,
                    marginTop: 8,
                    fontWeight: '500',
                  }}
                >
                  Almayı düşündüğünüz otomobil, SUV, ticari araç veya motosikletin kronik arızalarını, gerçek piyasa risklerini ve ekspertizde bakılması gereken kritik noktaları yapay zeka destekli mühendislik raporuyla saniyeler içinde öğrenin.
                </Text>
              </View>

              {/* 2. Araç Sorgula'da Sizi Neler Bekliyor? (4 Ana Fayda Kartı) */}
              <View style={{ gap: 12 }}>
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: '900',
                    color: '#0f172a',
                    paddingHorizontal: 4,
                  }}
                >
                  Araç Sorgula’da Sizi Neler Bekliyor?
                </Text>

                {[
                  {
                    emoji: '🔍',
                    title: 'Kronik Arıza & FMEA Risk Analizi',
                    desc: 'Seçtiğiniz marka, model, yıl, motor ve şanzıman kombinasyonuna özel bilinen fabrika kroniklerini, arıza olasılıklarını ve ciddiyet derecelerini görün.',
                    bg: '#fff7ed',
                    border: '#fed7aa',
                  },
                  {
                    emoji: '📋',
                    title: 'Ekspertiz Öncesi Kontrol & Satıcıya Sorulacaklar Listesi',
                    desc: 'Aracı görmeye gittiğinizde ustaya veya satıcıya sormanız gereken nokta atışı soruları ve masraftan kurtaran "Aracı Bırakıp Uzaklaşma (Walk-Away)" kriterlerini inceleyin.',
                    bg: '#eff6ff',
                    border: '#bfdbfe',
                  },
                  {
                    emoji: '⚙️',
                    title: 'Fabrika Katalog Verileri, MTV & Donanım Değerlendirmesi',
                    desc: 'Motor gücü, tork, 0-100 hızlanma, yakıt tüketimi, bagaj hacmi, güncel yıllık MTV tutarı ve seçilen donanım paketinin artı/eksilerini tek ekranda görüntüleyin.',
                    bg: '#f0fdf4',
                    border: '#bbf7d0',
                  },
                  {
                    emoji: '🤖',
                    title: '100 Üzerinden Satın Alma Puanı & AI Araç Danışmanı (Chatbot)',
                    desc: 'Aracın genel alınabilirlik skorunu görün ve rapor sonrasında Tork Scout AI Danışmanı ile yazışarak aklınıza takılan tüm teknik soruları sorun.',
                    bg: '#faf5ff',
                    border: '#e9d5ff',
                  },
                ].map((item, idx) => (
                  <View
                    key={idx}
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: 16,
                      padding: 15,
                      borderWidth: 1,
                      borderColor: '#e2e8f0',
                      flexDirection: 'row',
                      alignItems: 'flex-start',
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 12,
                        backgroundColor: item.bg,
                        borderWidth: 1,
                        borderColor: item.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 20 }}>{item.emoji}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: '800',
                          color: '#0f172a',
                          marginBottom: 4,
                        }}
                      >
                        {item.title}
                      </Text>
                      <Text
                        style={{
                          fontSize: 12,
                          color: '#64748b',
                          lineHeight: 18,
                        }}
                      >
                        {item.desc}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>

              {/* 3. Alt Aksiyon Alanı (CTA Butonları) */}
              <View
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 18,
                  padding: 16,
                  borderWidth: 1,
                  borderColor: '#e2e8f0',
                  gap: 10,
                  marginTop: 4,
                }}
              >
                <TouchableOpacity
                  style={{
                    backgroundColor: '#ea580c',
                    borderRadius: 14,
                    paddingVertical: 14,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    shadowColor: '#ea580c',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.25,
                    shadowRadius: 8,
                    elevation: 4,
                  }}
                  activeOpacity={0.85}
                  onPress={() => {
                    if (!standaloneQueryScreen) setQueryModalVisible(false);
                    router.push('/login' as any);
                  }}
                >
                  <Text style={{ color: '#ffffff', fontSize: 14, fontWeight: '900' }}>
                    Giriş Yap ve Araç Sorgula
                  </Text>
                  <Ionicons name="arrow-forward" size={17} color="#ffffff" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={{
                    backgroundColor: '#fff7ed',
                    borderRadius: 14,
                    paddingVertical: 13,
                    borderWidth: 1,
                    borderColor: '#fdba74',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  activeOpacity={0.85}
                  onPress={() => {
                    if (!standaloneQueryScreen) setQueryModalVisible(false);
                    router.push('/register' as any);
                  }}
                >
                  <Text style={{ color: '#ea580c', fontSize: 13.5, fontWeight: '800' }}>
                    Ücretsiz Hesap Oluştur
                  </Text>
                </TouchableOpacity>

                <Text
                  style={{
                    fontSize: 11,
                    color: '#64748b',
                    textAlign: 'center',
                    lineHeight: 16,
                    marginTop: 4,
                  }}
                >
                  Hesabınızla giriş yaparak veya ücretsiz üye olarak Tork Scout AI Araç Sorgulama özelliğine hemen erişebilirsiniz.
                </Text>
              </View>
            </ScrollView>
          ) : modalView === 'form' ? (
            /* FORM VIEW MATCHING REFERENCE IMAGE 2 */
            <ScrollView contentContainerStyle={styles.refFormPadding} showsVerticalScrollIndicator={false}>
              {/* Header with Back Arrow & Centered Title */}
              <View style={styles.refHeaderRow}>
                <TouchableOpacity
                  style={styles.refBackButton}
                  onPress={closeQueryModal}
                >
                  <Ionicons name="chevron-back" size={24} color="#0f172a" />
                </TouchableOpacity>
                <Text style={styles.refHeaderTitle}>Araç Sorgula</Text>
                <View style={{ width: 24 }} />
              </View>

              {/* TorkScout Brand Header */}
              <View style={styles.brandHeroSection}>
                <View style={styles.brandHeroLogoRow}>
                  <Image
                    source={require('../../../assets/images/torkscout-header-logo.png')}
                    style={{ width: 165, height: 28 }}
                    resizeMode="contain"
                  />
                </View>
                <Text style={styles.brandHeroSubtitle}>
                  Aracını seç, teknik özelliklerini, yaygın sorunlarını ve satın alma öncesi kritik detaylarını öğren.
                </Text>
              </View>

              {/* Araç Bilgileri Card */}
              <View style={styles.vehicleInfoCard}>
                <View style={styles.vehicleInfoCardHeader}>
                  <View style={styles.vehicleInfoIconCircle}>
                    <Ionicons name="search" size={18} color="#0284c7" />
                  </View>
                  <Text style={styles.vehicleInfoCardTitle}>Araç Bilgileri</Text>
                </View>

                {/* 0. Vasıta Türü */}
                <TouchableOpacity
                  style={[
                    styles.filterRowItem,
                    isCategoryCycling && { backgroundColor: '#fff7ed' },
                  ]}
                  onPress={() => !isCategoryCycling && openStepView('category')}
                  activeOpacity={0.7}
                  disabled={isCategoryCycling}
                >
                  <Text style={styles.filterRowLabel}>Vasıta Türü</Text>
                  <View style={styles.filterRowRight}>
                    {isCategoryCycling ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <ActivityIndicator size="small" color="#ea580c" />
                        <Text style={{ fontSize: 13, fontWeight: '700', color: '#ea580c' }}>
                          {cyclingCategoryText}
                        </Text>
                      </View>
                    ) : (
                      <Text style={selectedCategory ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                        {getCategoryLabel(selectedCategory)}
                      </Text>
                    )}
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={isCategoryCycling ? '#ea580c' : '#cbd5e1'}
                    />
                  </View>
                </TouchableOpacity>

                {/* 1. Marka */}
                <TouchableOpacity
                  style={[
                    styles.filterRowItem,
                    (!selectedCategory || isCategoryCycling) && styles.filterRowItemDisabled,
                  ]}
                  onPress={() => selectedCategory && !isCategoryCycling && openStepView('brand')}
                  disabled={!selectedCategory || isCategoryCycling}
                >
                  <Text style={styles.filterRowLabel}>
                    {selectedCategory === 'MOTORCYCLE' ? 'Motosiklet Markası' : 'Marka'}
                  </Text>
                  <View style={styles.filterRowRight}>
                    <Text style={selectedBrand ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                      {selectedBrand ? selectedBrand.name : 'Seçilmedi'}
                    </Text>
                    <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                  </View>
                </TouchableOpacity>

                {/* 2. Model Ailesi */}
                <TouchableOpacity
                  style={[
                    styles.filterRowItem,
                    selectedCategory === 'MOTORCYCLE' && { borderBottomWidth: 0 },
                    !selectedBrand && styles.filterRowItemDisabled,
                  ]}
                  onPress={() => selectedBrand && openStepView('model')}
                  disabled={!selectedBrand}
                >
                  <Text style={styles.filterRowLabel}>Model Ailesi</Text>
                  <View style={styles.filterRowRight}>
                    <Text style={selectedModel ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                      {selectedModel ? selectedModel.name : 'Seçilmedi'}
                    </Text>
                    <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                  </View>
                </TouchableOpacity>

                {/* Otomobil, Arazi/SUV & Minivan için Kalan 6 Varyant Alanı */}
                {selectedCategory !== 'MOTORCYCLE' && (
                  <>
                    {/* 3. Yıl */}
                    <TouchableOpacity
                      style={[
                        styles.filterRowItem,
                        !selectedModel && styles.filterRowItemDisabled,
                      ]}
                      onPress={() => selectedModel && openStepView('year')}
                      disabled={!selectedModel}
                    >
                      <Text style={styles.filterRowLabel}>Yıl</Text>
                      <View style={styles.filterRowRight}>
                        <Text style={selectedYear ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                          {selectedYear ? selectedYear : 'Seçilmedi'}
                        </Text>
                        <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                      </View>
                    </TouchableOpacity>

                    {/* 4. Kasa Tipi */}
                    <TouchableOpacity
                      style={[
                        styles.filterRowItem,
                        !selectedYear && styles.filterRowItemDisabled,
                      ]}
                      onPress={() => selectedYear && openStepView('bodyType')}
                      disabled={!selectedYear}
                    >
                      <Text style={styles.filterRowLabel}>Kasa Tipi</Text>
                      <View style={styles.filterRowRight}>
                        <Text style={selectedBodyType ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                          {selectedBodyType ? selectedBodyType : 'Seçilmedi'}
                        </Text>
                        <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                      </View>
                    </TouchableOpacity>

                    {/* 5. Motor / Versiyon */}
                    <TouchableOpacity
                      style={[
                        styles.filterRowItem,
                        !selectedBodyType && styles.filterRowItemDisabled,
                      ]}
                      onPress={() => selectedBodyType && openStepView('engine')}
                      disabled={!selectedBodyType}
                    >
                      <Text style={styles.filterRowLabel}>Motor / Versiyon</Text>
                      <View style={styles.filterRowRight}>
                        <Text style={selectedEngine ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                          {selectedEngine ? selectedEngine : 'Seçilmedi'}
                        </Text>
                        <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                      </View>
                    </TouchableOpacity>

                    {/* 6. Yakıt */}
                    <TouchableOpacity
                      style={[
                        styles.filterRowItem,
                        !selectedEngine && styles.filterRowItemDisabled,
                      ]}
                      onPress={() => selectedEngine && openStepView('fuelType')}
                      disabled={!selectedEngine}
                    >
                      <Text style={styles.filterRowLabel}>Yakıt Türü</Text>
                      <View style={styles.filterRowRight}>
                        <Text style={selectedFuelType ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                          {selectedFuelType ? selectedFuelType : 'Seçilmedi'}
                        </Text>
                        <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                      </View>
                    </TouchableOpacity>

                    {/* 7. Şanzıman */}
                    <TouchableOpacity
                      style={[
                        styles.filterRowItem,
                        !selectedFuelType && styles.filterRowItemDisabled,
                      ]}
                      onPress={() => selectedFuelType && openStepView('transmission')}
                      disabled={!selectedFuelType}
                    >
                      <Text style={styles.filterRowLabel}>Şanzıman Tipi</Text>
                      <View style={styles.filterRowRight}>
                        <Text style={selectedTransmission ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                          {selectedTransmission ? selectedTransmission : 'Seçilmedi'}
                        </Text>
                        <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                      </View>
                    </TouchableOpacity>

                    {/* 8. Donanım */}
                    <TouchableOpacity
                      style={[
                        styles.filterRowItem,
                        { borderBottomWidth: 0 },
                        !selectedTransmission && styles.filterRowItemDisabled,
                      ]}
                      onPress={() => selectedTransmission && openStepView('trim')}
                      disabled={!selectedTransmission}
                    >
                      <Text style={styles.filterRowLabel}>Donanım Paketi</Text>
                      <View style={styles.filterRowRight}>
                        <Text style={selectedTrim ? styles.filterRowValSelected : styles.filterRowValPlaceholder}>
                          {selectedTrim ? selectedTrim : 'Seçilmedi'}
                        </Text>
                        <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                      </View>
                    </TouchableOpacity>
                  </>
                )}
              </View>

              {/* Bottom Orange Action Button */}
              <TouchableOpacity
                style={[
                  styles.refOrangeSubmitButton,
                  (!selectedCategory || !selectedBrand || !selectedModel || isCategoryCycling) && styles.refOrangeSubmitButtonDisabled,
                ]}
                onPress={handleStartReport}
                disabled={!selectedCategory || !selectedBrand || !selectedModel || isCategoryCycling}
              >
                <Text style={styles.refOrangeSubmitButtonText}>Sorgulamaya Başla</Text>
                <Ionicons name="arrow-forward" size={18} color="#ffffff" style={{ marginLeft: 8 }} />
              </TouchableOpacity>
            </ScrollView>
          ) : (
            /* STEP SELECTION VIEW MATCHING REFERENCE UI */
            <View style={styles.refModalContent}>
              {/* Header with Back Arrow & Centered Title */}
              <View style={styles.refHeaderRow}>
                <TouchableOpacity style={styles.refBackButton} onPress={handleStepBack}>
                  <Ionicons name="chevron-back" size={24} color="#0f172a" />
                </TouchableOpacity>

                <Text style={styles.refHeaderTitle}>{getStepTitle()}</Text>
                <View style={{ width: 24 }} />
              </View>

              {/* Progress Indicator: Step Badge (e.g. 2/2 or 8/8) & Segmented Bar */}
              {activeStep !== 'category' && (
                <View style={styles.progressRow}>
                  <Text style={styles.progressText}>
                    {getStepNumber()} / {selectedCategory === 'MOTORCYCLE' ? 2 : 8}
                  </Text>
                  <View style={styles.progressBarTrack}>
                    {Array.from({ length: selectedCategory === 'MOTORCYCLE' ? 2 : 8 }, (_, i) => (
                      <View
                        key={i}
                        style={[
                          styles.progressBarSegment,
                          i < getStepNumber() && styles.progressBarSegmentActive,
                        ]}
                      />
                    ))}
                  </View>
                </View>
              )}

              <Text style={styles.refSubtitle}>{getStepSubtitle()}</Text>

              {/* Selected Brand Summary Card for Step 2 (Model Selection) */}
              {selectedBrand && activeStep === 'model' && (
                <View style={styles.selectedBrandBadgeCard}>
                  <View style={styles.selectedBrandBadgeLeft}>
                    {getHomeBrandLogo(selectedBrand.name, selectedCategory) ? (
                      <Image source={{ uri: getHomeBrandLogo(selectedBrand.name, selectedCategory) }} style={styles.selectedBrandBadgeLogo} resizeMode="contain" />
                    ) : (
                      <Ionicons name="car-sport" size={24} color="#0f172a" />
                    )}
                    <Text style={styles.selectedBrandBadgeName} numberOfLines={1} ellipsizeMode="tail">{selectedBrand.name}</Text>
                  </View>
                  <Ionicons name="checkmark" size={20} color="#ea580c" />
                </View>
              )}

              {/* Selected Summary Card for Step 3 (Year Selection) */}
              {selectedBrand && selectedModel && activeStep === 'year' && (
                <View style={styles.selectedSummaryBadgeCard}>
                  <View style={styles.selectedSummaryBadgeItem}>
                    {getHomeBrandLogo(selectedBrand.name, selectedCategory) ? (
                      <Image source={{ uri: getHomeBrandLogo(selectedBrand.name, selectedCategory) }} style={styles.selectedSummaryLogo} resizeMode="contain" />
                    ) : (
                      <Ionicons name="car-sport" size={22} color="#0f172a" />
                    )}
                    <Text style={styles.selectedSummaryText} numberOfLines={1} ellipsizeMode="tail">{selectedBrand.name}</Text>
                    <Ionicons name="checkmark" size={16} color="#ea580c" />
                  </View>

                  <View style={styles.selectedSummaryDivider} />

                  <View style={styles.selectedSummaryBadgeItem}>
                    <Text style={styles.selectedSummaryText} numberOfLines={1} ellipsizeMode="tail">{selectedModel.name}</Text>
                    <Ionicons name="checkmark" size={16} color="#ea580c" />
                  </View>
                </View>
              )}

              {/* Selected Summary Card for Step 4 (Body Type Selection) */}
              {selectedBrand && selectedModel && selectedYear && activeStep === 'bodyType' && (
                <View style={styles.selectedSummaryBadgeCard}>
                  <View style={styles.selectedSummaryBadgeItem}>
                    {getHomeBrandLogo(selectedBrand.name, selectedCategory) ? (
                      <Image source={{ uri: getHomeBrandLogo(selectedBrand.name, selectedCategory) }} style={styles.selectedSummaryLogo} resizeMode="contain" />
                    ) : (
                      <Ionicons name="car-sport" size={20} color="#0f172a" />
                    )}
                    <Text style={styles.selectedSummaryText} numberOfLines={1} ellipsizeMode="tail">{selectedBrand.name}</Text>
                    <Ionicons name="checkmark" size={15} color="#ea580c" />
                  </View>

                  <View style={styles.selectedSummaryDivider} />

                  <View style={styles.selectedSummaryBadgeItem}>
                    <Text style={styles.selectedSummaryText} numberOfLines={1} ellipsizeMode="tail">{selectedModel.name}</Text>
                    <Ionicons name="checkmark" size={15} color="#ea580c" />
                  </View>

                  <View style={styles.selectedSummaryDivider} />

                  <View style={styles.selectedSummaryBadgeItem}>
                    <Text style={styles.selectedSummaryText} numberOfLines={1} ellipsizeMode="tail">{selectedYear}</Text>
                    <Ionicons name="checkmark" size={15} color="#ea580c" />
                  </View>
                </View>
              )}

              {/* MULTI-SPEC BREADCRUMB SUMMARY CARD FOR STEP 5 (Motor / Versiyon Seç) MATCHING REFERENCE IMAGE */}
              {selectedBrand && selectedModel && selectedYear && activeStep === 'engine' && (
                <View style={styles.breadCrumbSummaryCard}>
                  <View style={styles.breadCrumbItem}>
                    {getHomeBrandLogo(selectedBrand.name, selectedCategory) ? (
                      <Image source={{ uri: getHomeBrandLogo(selectedBrand.name, selectedCategory) }} style={styles.breadCrumbLogo} resizeMode="contain" />
                    ) : (
                      <Ionicons name="car-sport" size={20} color="#0f172a" />
                    )}
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbSubText} numberOfLines={1} ellipsizeMode="tail">{selectedBrand.name}</Text>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedModel.name}</Text>
                      <Text style={styles.breadCrumbSubText} numberOfLines={1} ellipsizeMode="tail">{selectedYear}</Text>
                    </View>
                  </View>

                  <Ionicons name="chevron-forward" size={16} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <Ionicons name="car-outline" size={22} color="#0f172a" />
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedBodyType || 'Sedan'}</Text>
                      <Text style={styles.breadCrumbSubText}>Kasa Tipi</Text>
                    </View>
                  </View>

                  <Ionicons name="chevron-forward" size={16} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <Ionicons name="color-fill-outline" size={20} color="#0f172a" />
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedFuelType || 'Benzin'}</Text>
                      <Text style={styles.breadCrumbSubText}>Yakıt</Text>
                    </View>
                  </View>
                </View>
              )}

              {/* MULTI-SPEC BREADCRUMB SUMMARY CARD FOR STEP 6 (Yakıt Türü Seç) MATCHING REFERENCE SCREENSHOT */}
              {selectedBrand && selectedModel && selectedYear && activeStep === 'fuelType' && (
                <View style={styles.breadCrumbSummaryCard}>
                  <View style={styles.breadCrumbItem}>
                    {getHomeBrandLogo(selectedBrand.name, selectedCategory) ? (
                      <Image source={{ uri: getHomeBrandLogo(selectedBrand.name, selectedCategory) }} style={styles.breadCrumbLogo} resizeMode="contain" />
                    ) : (
                      <Ionicons name="car-sport" size={20} color="#0f172a" />
                    )}
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbSubText} numberOfLines={1} ellipsizeMode="tail">{selectedBrand.name}</Text>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedModel.name}</Text>
                      <Text style={styles.breadCrumbSubText} numberOfLines={1} ellipsizeMode="tail">{selectedYear}</Text>
                    </View>
                  </View>

                  <Ionicons name="chevron-forward" size={16} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedEngine || '—'}</Text>
                      <Text style={styles.breadCrumbSubText}>Motor</Text>
                    </View>
                  </View>

                  <Ionicons name="chevron-forward" size={16} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <Ionicons name="car-outline" size={22} color="#0f172a" />
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedBodyType || '—'}</Text>
                      <Text style={styles.breadCrumbSubText}>Kasa Tipi</Text>
                    </View>
                  </View>
                </View>
              )}

              {/* MULTI-SPEC BREADCRUMB SUMMARY CARD FOR STEP 7 (Şanzıman Tipi Seç) MATCHING REFERENCE SCREENSHOT */}
              {selectedBrand && selectedModel && selectedYear && activeStep === 'transmission' && (
                <View style={styles.breadCrumbSummaryCard}>
                  <View style={styles.breadCrumbItem}>
                    {getHomeBrandLogo(selectedBrand.name, selectedCategory) ? (
                      <Image source={{ uri: getHomeBrandLogo(selectedBrand.name, selectedCategory) }} style={styles.breadCrumbLogo} resizeMode="contain" />
                    ) : (
                      <Ionicons name="car-sport" size={20} color="#0f172a" />
                    )}
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbSubText} numberOfLines={1} ellipsizeMode="tail">{selectedBrand.name}</Text>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedModel.name}</Text>
                      <Text style={styles.breadCrumbSubText} numberOfLines={1} ellipsizeMode="tail">{selectedYear}</Text>
                    </View>
                  </View>

                  <Ionicons name="chevron-forward" size={15} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedEngine || '—'}</Text>
                    </View>
                  </View>

                  <Ionicons name="chevron-forward" size={15} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <Ionicons name="color-fill-outline" size={16} color="#0f172a" />
                    <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedFuelType || '—'}</Text>
                  </View>

                  <Ionicons name="chevron-forward" size={15} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <Ionicons name="car-outline" size={16} color="#0f172a" />
                    <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedBodyType || '—'}</Text>
                  </View>
                </View>
              )}

              {/* MULTI-SPEC BREADCRUMB SUMMARY CARD FOR STEP 8 (Donanım Paketi Seç) MATCHING REFERENCE SCREENSHOT */}
              {selectedBrand && selectedModel && selectedYear && activeStep === 'trim' && (
                <View style={styles.breadCrumbSummaryCard}>
                  <View style={styles.breadCrumbItem}>
                    {getHomeBrandLogo(selectedBrand.name, selectedCategory) ? (
                      <Image source={{ uri: getHomeBrandLogo(selectedBrand.name, selectedCategory) }} style={styles.breadCrumbLogo} resizeMode="contain" />
                    ) : (
                      <Ionicons name="car-sport" size={20} color="#0f172a" />
                    )}
                    <View style={{ gap: 1 }}>
                      <Text style={styles.breadCrumbSubText} numberOfLines={1} ellipsizeMode="tail">{selectedBrand.name}</Text>
                      <Text style={styles.breadCrumbMainText} numberOfLines={1} ellipsizeMode="tail">{selectedModel.name}</Text>
                      <Text style={styles.breadCrumbSubText} numberOfLines={1} ellipsizeMode="tail">{selectedYear}</Text>
                    </View>
                  </View>

                  <Ionicons name="chevron-forward" size={13} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <Text style={styles.breadCrumbMainText}>{selectedEngine || '—'}</Text>
                  </View>

                  <Ionicons name="chevron-forward" size={13} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <Ionicons name="color-fill-outline" size={14} color="#0f172a" />
                    <Text style={styles.breadCrumbMainText}>{selectedFuelType || '—'}</Text>
                  </View>

                  <Ionicons name="chevron-forward" size={13} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <AutomaticGearIcon color="#0f172a" />
                    <Text style={styles.breadCrumbMainText}>{selectedTransmission || '—'}</Text>
                  </View>

                  <Ionicons name="chevron-forward" size={13} color="#cbd5e1" />

                  <View style={styles.breadCrumbItem}>
                    <Ionicons name="car-outline" size={14} color="#0f172a" />
                    <Text style={styles.breadCrumbMainText}>{selectedBodyType || '—'}</Text>
                  </View>
                </View>
              )}

              {/* Search Bar matching reference UI (Hidden for Category, Year, Body Type, Engine, Fuel Type, Transmission, and Trim selections) */}
              {activeStep !== 'category' && activeStep !== 'year' && activeStep !== 'bodyType' && activeStep !== 'engine' && activeStep !== 'fuelType' && activeStep !== 'transmission' && activeStep !== 'trim' && (
                <View style={styles.refSearchBox}>
                  <Ionicons name="search-outline" size={18} color="#94a3b8" style={{ marginRight: 8 }} />
                  <TextInput
                    style={styles.refSearchInput}
                    placeholder={getSearchPlaceholder()}
                    placeholderTextColor="#94a3b8"
                    value={searchText}
                    onChangeText={setSearchText}
                  />
                </View>
              )}

              {/* Scrollable Content Container */}
              <View style={styles.stepBodyWithJumper}>
                <ScrollView
                  contentContainerStyle={styles.stepScrollInner}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {activeStep === 'brand' && !searchText && (
                    <>
                      {/* Popüler Markalar Horizontal Row */}
                      <Text style={styles.sectionHeaderLabel}>Popüler Markalar</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.popularRowContent}
                      >
                        {(getPopularBrands().length > 0
                          ? getPopularBrands()
                          : [
                            { id: 'pop-1', name: 'Volkswagen' },
                            { id: 'pop-2', name: 'BMW' },
                            { id: 'pop-3', name: 'Mercedes-Benz' },
                            { id: 'pop-4', name: 'Renault' },
                            { id: 'pop-5', name: 'Audi' },
                          ]
                        ).map((pBrand) => {
                          const logoUri = getHomeBrandLogo(pBrand.name, selectedCategory);
                          return (
                            <TouchableOpacity
                              key={pBrand.id || pBrand.name}
                              style={styles.popularBrandCard}
                              activeOpacity={0.8}
                              onPress={() => selectOption(pBrand)}
                            >
                              <View style={styles.popularLogoContainer}>
                                {logoUri ? (
                                  <Image source={{ uri: logoUri }} style={styles.popularLogoImage} resizeMode="contain" />
                                ) : (
                                  <Ionicons name="car-sport" size={26} color="#0f172a" />
                                )}
                              </View>
                              <Text style={styles.popularBrandTitle} numberOfLines={1} ellipsizeMode="tail">
                                {pBrand.name}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </>
                  )}

                  {/* Options Section Header */}
                  {activeStep !== 'category' && activeStep !== 'engine' && activeStep !== 'fuelType' && activeStep !== 'trim' && (
                    <Text style={styles.sectionHeaderLabel}>
                      {activeStep === 'brand'
                        ? (selectedCategory === 'MOTORCYCLE' ? 'Motosiklet Markaları' : 'Tüm Markalar')
                        : activeStep === 'model'
                          ? 'Model Aileleri'
                          : activeStep === 'year'
                            ? 'Yıl Seçenekleri'
                            : activeStep === 'bodyType'
                              ? 'Kasa Tipi Seçenekleri'
                              : activeStep === 'transmission'
                                ? 'Şanzıman tipini seçin.'
                                : 'Seçenekler'}
                    </Text>
                  )}

                  {loadingOptions ? (
                    <TorkScoutLoader style={{ marginVertical: 40 }} />
                  ) : activeStep === 'category' ? (
                    /* CATEGORY SELECTION LIST */
                    <View style={styles.categoryStepContainer}>
                      {CATEGORY_ITEMS.map((cat) => {
                        const isSelected = selectedCategory === cat.id;
                        return (
                          <TouchableOpacity
                            key={cat.id}
                            style={[styles.categoryStepCard, isSelected && styles.categoryStepCardSelected]}
                            activeOpacity={0.8}
                            onPress={() => {
                              handleCategoryChange(cat.id);
                              setModalView('form');
                            }}
                          >
                            <View style={styles.categoryStepCardLeft}>
                              <View style={[styles.categoryStepIconCircle, isSelected && styles.categoryStepIconCircleSelected]}>
                                <MaterialCommunityIcons
                                  name={cat.icon}
                                  size={24}
                                  color={isSelected ? '#ea580c' : '#0f172a'}
                                />
                              </View>
                              <Text style={[styles.categoryStepTitle, isSelected && styles.categoryStepTitleSelected]}>
                                {cat.name}
                              </Text>
                            </View>

                            <View style={styles.categoryStepCardRight}>
                              {isSelected ? (
                                <Ionicons name="checkmark-circle" size={24} color="#ea580c" />
                              ) : (
                                <View style={styles.categoryStepUncheckedCircle} />
                              )}
                            </View>
                          </TouchableOpacity>
                        );
                      })}

                      <View style={styles.engineInfoBanner}>
                        <Ionicons name="information-circle-outline" size={18} color="#ea580c" />
                        <Text style={styles.engineInfoBannerText}>
                          Seçtiğiniz vasıta türüne göre ilgili marka, model ve teknik varyant kriterleri listelenecektir.
                        </Text>
                      </View>
                    </View>
                  ) : activeStep === 'brand' ? (
                    getGroupedBrands().map((group) => (
                      <View key={group.key} style={styles.brandGroupBlock}>
                        <Text style={styles.brandGroupLetter}>{group.key}</Text>
                        <View style={styles.brandGroupCard}>
                          {group.data.map((item, idx) => {
                            const logoUri = getHomeBrandLogo(item.name, selectedCategory);
                            return (
                              <TouchableOpacity
                                key={item.id || item.name}
                                style={[
                                  styles.brandRowItem,
                                  idx < group.data.length - 1 && styles.brandRowBorderBottom,
                                ]}
                                activeOpacity={0.7}
                                onPress={() => selectOption(item)}
                              >
                                <View style={styles.brandRowLeft}>
                                  <View style={styles.brandLogoBox}>
                                    {logoUri ? (
                                      <Image source={{ uri: logoUri }} style={styles.brandRowLogoImage} resizeMode="contain" />
                                    ) : (
                                      <Ionicons name="car-outline" size={20} color="#0f172a" />
                                    )}
                                  </View>
                                  <Text style={styles.brandRowName} numberOfLines={1} ellipsizeMode="tail">{item.name}</Text>
                                </View>

                                <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>
                    ))
                  ) : activeStep === 'year' ? (
                    /* 3-COLUMN GRID FOR YEAR SELECTION */
                    <View style={styles.yearGridContainer}>
                      {getStepData().map((yearVal, idx) => {
                        const isSelected = selectedYear === String(yearVal);
                        return (
                          <TouchableOpacity
                            key={String(yearVal) || idx}
                            style={[styles.yearGridCard, isSelected && styles.yearGridCardSelected]}
                            activeOpacity={0.8}
                            onPress={() => selectOption(yearVal)}
                          >
                            <Text style={[styles.yearGridCardText, isSelected && styles.yearGridCardTextSelected]}>
                              {String(yearVal)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : activeStep === 'bodyType' ? (
                    /* 2-COLUMN GRID FOR BODY TYPE SELECTION WITH HIGH-END AUTOMOTIVE ILLUSTRATIONS */
                    <View style={styles.bodyTypeGridContainer}>
                      {getStepData().map((bodyTypeVal, idx) => {
                        const isSelected = selectedBodyType === String(bodyTypeVal);
                        return (
                          <TouchableOpacity
                            key={String(bodyTypeVal) || idx}
                            style={[styles.bodyTypeGridCard, isSelected && styles.bodyTypeGridCardSelected]}
                            activeOpacity={0.8}
                            onPress={() => selectOption(bodyTypeVal)}
                          >
                            <View style={styles.bodyTypeIconBox}>
                              {renderBodyTypeImage(String(bodyTypeVal))}
                            </View>
                            <Text style={[styles.bodyTypeGridCardText, isSelected && styles.bodyTypeGridCardTextSelected]}>
                              {String(bodyTypeVal)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : activeStep === 'engine' ? (
                    /* CLEAN MOTOR / VERSION SELECTION LIST SHOWING MOTOR CODES ONLY */
                    <View style={styles.engineListContainer}>
                      {getStepData().map((engineItem, idx) => {
                        const engineLabel = typeof engineItem === 'string' ? engineItem : engineItem.name || engineItem.label || String(engineItem);
                        const isSelected = selectedEngine === engineLabel;

                        return (
                          <TouchableOpacity
                            key={engineLabel || idx}
                            style={[styles.engineOptionCard, isSelected && styles.engineOptionCardSelected]}
                            activeOpacity={0.8}
                            onPress={() => selectOption(engineItem)}
                          >
                            <View style={styles.engineOptionCardLeft}>
                              <Text style={styles.engineOptionTitle}>{engineLabel}</Text>
                            </View>

                            <View style={styles.engineOptionCardRight}>
                              {isSelected ? (
                                <View style={styles.engineOptionCheckedBox}>
                                  <Ionicons name="checkmark-circle" size={22} color="#ea580c" />
                                  <Ionicons name="chevron-forward" size={18} color="#ea580c" />
                                </View>
                              ) : (
                                <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                              )}
                            </View>
                          </TouchableOpacity>
                        );
                      })}

                      {/* Bottom Info Banner */}
                      <View style={styles.engineInfoBanner}>
                        <Ionicons name="information-circle-outline" size={18} color="#ea580c" />
                        <Text style={styles.engineInfoBannerText}>
                          Listelenen motor / versiyonlar seçilen araç kombinasyonuna uygundur.
                        </Text>
                      </View>
                    </View>
                  ) : activeStep === 'fuelType' ? (
                    /* DYNAMIC FUEL TYPE SELECTION LIST MATCHING REFERENCE SCREENSHOT */
                    <View style={styles.fuelListContainer}>
                      {getStepData().map((fuelVal, idx) => {
                        const fuelLabel = typeof fuelVal === 'string' ? fuelVal : fuelVal.name || fuelVal.label || String(fuelVal);
                        const isSelected = selectedFuelType === fuelLabel;

                        return (
                          <TouchableOpacity
                            key={fuelLabel || idx}
                            style={[styles.fuelOptionCard, isSelected && styles.fuelOptionCardSelected]}
                            activeOpacity={0.8}
                            onPress={() => selectOption(fuelVal)}
                          >
                            <View style={styles.fuelOptionCardLeft}>
                              {renderFuelTypeIcon(fuelLabel)}
                              <Text style={styles.fuelOptionTitle}>{fuelLabel}</Text>
                            </View>

                            <View style={styles.fuelOptionCardRight}>
                              {isSelected ? (
                                <Ionicons name="checkmark-circle" size={24} color="#ea580c" />
                              ) : (
                                <View style={styles.fuelOptionUncheckedCircle} />
                              )}
                            </View>
                          </TouchableOpacity>
                        );
                      })}

                      {/* Bottom Info Banner */}
                      <View style={styles.engineInfoBanner}>
                        <Ionicons name="information-circle-outline" size={18} color="#ea580c" />
                        <Text style={styles.engineInfoBannerText}>
                          Seçtiğiniz yakıt türüne göre ilgili donanımlar ve teknik veriler gösterilecektir.
                        </Text>
                      </View>
                    </View>
                  ) : activeStep === 'transmission' ? (
                    /* TRANSMISSION TYPE SELECTION LIST MATCHING REFERENCE SCREENSHOT */
                    <View style={styles.fuelListContainer}>
                      {getStepData().map((transVal, idx) => {
                        const transLabel = typeof transVal === 'string' ? transVal : transVal.name || transVal.label || String(transVal);
                        const isSelected = selectedTransmission === transLabel;

                        return (
                          <TouchableOpacity
                            key={transLabel || idx}
                            style={[styles.fuelOptionCard, isSelected && styles.fuelOptionCardSelected]}
                            activeOpacity={0.8}
                            onPress={() => selectOption(transVal)}
                          >
                            <View style={styles.fuelOptionCardLeft}>
                              {renderTransmissionIcon(transLabel, isSelected)}
                              <Text style={styles.fuelOptionTitle}>{transLabel}</Text>
                            </View>

                            <View style={styles.fuelOptionCardRight}>
                              {isSelected ? (
                                <Ionicons name="checkmark-circle" size={24} color="#ea580c" />
                              ) : (
                                <View style={styles.fuelOptionUncheckedCircle} />
                              )}
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : activeStep === 'trim' ? (
                    /* TRIM PACKAGE SELECTION LIST MATCHING USER DIRECTIVE (STEP 8) */
                    <View style={styles.fuelListContainer}>
                      {getStepData().map((trimVal, idx) => {
                        const trimLabel = typeof trimVal === 'string' ? trimVal : trimVal.name || trimVal.label || String(trimVal);
                        const isSelected = selectedTrim === trimLabel;

                        return (
                          <TouchableOpacity
                            key={trimLabel || idx}
                            style={[styles.fuelOptionCard, isSelected && styles.fuelOptionCardSelected]}
                            activeOpacity={0.8}
                            onPress={() => selectOption(trimVal)}
                          >
                            <View style={styles.fuelOptionCardLeft}>
                              {renderTrimBadge(trimLabel)}
                              <Text style={styles.fuelOptionTitle}>{trimLabel}</Text>
                            </View>

                            <View style={styles.fuelOptionCardRight}>
                              {isSelected ? (
                                <Ionicons name="checkmark-circle" size={24} color="#ea580c" />
                              ) : (
                                <View style={styles.fuelOptionUncheckedCircle} />
                              )}
                            </View>
                          </TouchableOpacity>
                        );
                      })}

                      {/* Bottom Info Banner */}
                      <View style={styles.engineInfoBanner}>
                        <Ionicons name="information-circle-outline" size={18} color="#ea580c" />
                        <Text style={styles.engineInfoBannerText}>
                          Donanım paketleri, aracınızın konfor, tasarım ve teknoloji özelliklerini belirler.
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.brandGroupCard}>
                      {getStepData().map((item, idx, arr) => {
                        const label = typeof item === 'string' ? item : item.name || item.label || item.value || String(item);
                        const itemKey = typeof item === 'string' ? item : item.id || item.value || `${label}-${idx}`;
                        return (
                          <TouchableOpacity
                            key={itemKey}
                            style={[
                              styles.brandRowItem,
                              idx < arr.length - 1 && styles.brandRowBorderBottom,
                            ]}
                            activeOpacity={0.7}
                            onPress={() => selectOption(item)}
                          >
                            <Text style={styles.brandRowName}>{label}</Text>
                            <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </ScrollView>

                {/* Right Alphabet Quick Jumper Bar */}
                {activeStep === 'brand' && (
                  <View style={styles.alphabetJumperColumn}>
                    {ALPHABET_INDEX.map((char) => (
                      <TouchableOpacity key={char} style={styles.alphabetJumperTouch}>
                        <Text style={[styles.alphabetJumperChar, char === 'A' && styles.alphabetJumperCharActive]}>
                          {char}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            </View>
          )}
        </View>
      ) : null}
    </SafeAreaView >
  );
}

const webLogoStyles = StyleSheet.create({
  container: {
    width: 176,
    height: 145,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  topNavbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoIconLines: {
    marginRight: 8,
    gap: 3,
  },
  logoLine: {
    height: 3,
    borderRadius: 2,
  },
  logoTextMain: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0284c7',
    letterSpacing: -0.5,
  },
  logoTextSub: {
    color: '#0f172a',
    fontWeight: '900',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  regionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 4,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  regionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  headerProfileButton: {
    position: 'relative',
    marginLeft: 6,
  },
  headerProfileImg: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#ea580c',
  },
  headerProfileInitialBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ea580c',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fed7aa',
  },
  headerProfileInitialText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '900',
  },
  headerProfileIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  headerBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#ef4444',
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  headerBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '900',
  },
  searchIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  heroCardContainer: {
    backgroundColor: '#0b192c',
    borderRadius: 20,
    padding: 20,
    marginTop: 16,
    marginBottom: 20,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#0b192c',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
  },
  heroContentLeft: {
    width: '60%',
    zIndex: 2,
  },
  heroTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: '#ffffff',
    lineHeight: 27,
    marginBottom: 8,
  },
  heroSubtitle: {
    fontSize: 12.5,
    color: '#cbd5e1',
    lineHeight: 18,
    marginBottom: 18,
  },
  heroActionsRow: {
    flexDirection: 'column',
    gap: 10,
  },
  heroOrangeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ea580c',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  heroOrangeButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  heroOutlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#ea580c',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  heroOutlineButtonText: {
    color: '#ea580c',
    fontWeight: '700',
    fontSize: 13,
  },
  heroLogoWrapper: {
    position: 'absolute',
    right: 2,
    top: -24,
    zIndex: 1,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0f172a',
  },
  sectionLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ea580c',
  },
  kesfetScrollRow: {
    gap: 12,
    paddingBottom: 16,
  },
  kesfetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
  },
  kesfetIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  kesfetIconBoxIndigo: {
    backgroundColor: '#eef2ff',
    borderColor: '#c7d2fe',
  },
  kesfetIconBoxOrange: {
    backgroundColor: '#fff7ed',
    borderColor: '#fed7aa',
  },
  kesfetIconBoxCyan: {
    backgroundColor: '#f0f9ff',
    borderColor: '#bae6fd',
  },
  kesfetIconBoxEmerald: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  kesfetCardContent: {
    gap: 1.5,
  },
  kesfetCardText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0f172a',
    letterSpacing: -0.2,
  },
  kesfetCardSubText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748b',
  },
  promoSectionContainer: {
    marginTop: 10,
    marginBottom: 24,
  },
  promoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    flexWrap: 'wrap',
    gap: 8,
  },
  promoSegmentWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f1f5f9',
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  promoSegmentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6.5,
    borderRadius: 9,
  },
  promoSegmentBtnVitrinActive: {
    backgroundColor: '#f59e0b',
    shadowColor: '#f59e0b',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 2,
  },
  promoSegmentBtnAcilActive: {
    backgroundColor: '#dc2626',
    shadowColor: '#dc2626',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 2,
  },
  promoSegmentText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748b',
  },
  promoSegmentTextVitrinActive: {
    color: '#0f172a',
  },
  promoSegmentTextAcilActive: {
    color: '#ffffff',
  },
  promoAllLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  promoAllLinkText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#ea580c',
  },
  promoSubDesc: {
    fontSize: 11.5,
    color: '#64748b',
    marginBottom: 12,
  },
  vitrinBadgesOverlay: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
    zIndex: 10,
  },
  vitrinRowsWrapper: {
    flexDirection: 'column',
    gap: 12,
  },
  vitrinRowScrollView: {
    marginHorizontal: -16,
  },
  vitrinHorizontalScrollContent: {
    paddingHorizontal: 16,
    gap: 12,
  },
  vitrinCard: {
    width: 165,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  vitrinImageContainer: {
    width: '100%',
    height: 110,
    backgroundColor: '#f1f5f9',
    position: 'relative',
  },
  vitrinCarImage: {
    width: '100%',
    height: '100%',
  },
  favCircleButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 11,
  },
  vitrinCardBody: {
    padding: 10,
  },
  vitrinTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
    lineHeight: 18,
    height: 36,
    marginBottom: 4,
  },
  vitrinSpecs: {
    fontSize: 11,
    color: '#64748b',
    marginBottom: 6,
  },
  vitrinPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  vitrinPrice: {
    fontSize: 14,
    fontWeight: '900',
    color: '#ea580c',
  },
  vitrinCityBadge: {
    fontSize: 10,
    fontWeight: '600',
    color: '#94a3b8',
  },
  emptyPromoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginTop: 4,
    gap: 10,
  },
  emptyPromoCompactLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  emptyPromoIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyPromoTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1e293b',
  },
  emptyPromoSub: {
    fontSize: 11,
    color: '#64748b',
    lineHeight: 15,
    marginTop: 2,
  },
  emptyPromoBtn: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
  },
  emptyPromoBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#ffffff',
  },
  fullModalContainer: {
    flex: 1,
    backgroundColor: '#fafcff',
  },
  refFormPadding: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 40,
  },

  /* BRAND HERO SECTION MATCHING REFERENCE IMAGE 2 */
  brandHeroSection: {
    marginTop: 8,
    marginBottom: 20,
  },
  brandHeroLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  brandHeroLogoMain: {
    fontSize: 26,
    fontWeight: '900',
    color: '#0284c7',
    letterSpacing: -0.5,
  },
  brandHeroLogoSub: {
    color: '#0f172a',
    fontWeight: '900',
  },
  brandHeroSubtitle: {
    fontSize: 13,
    color: '#64748b',
    lineHeight: 20,
  },

  /* VEHICLE INFO CARD MATCHING REFERENCE IMAGE 2 */
  vehicleInfoCard: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 18,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  vehicleInfoCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  vehicleInfoIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#f0f9ff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  vehicleInfoCardTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0b192c',
  },
  filterRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  filterRowItemDisabled: {
    opacity: 0.5,
  },
  filterRowLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0b192c',
  },
  filterRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterRowValSelected: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0284c7',
  },
  filterRowValPlaceholder: {
    fontSize: 14,
    color: '#94a3b8',
  },
  refOrangeSubmitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ea580c',
    paddingVertical: 16,
    borderRadius: 16,
    shadowColor: '#ea580c',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  refOrangeSubmitButtonDisabled: {
    backgroundColor: '#94a3b8',
    shadowOpacity: 0,
    elevation: 0,
  },
  refOrangeSubmitButtonText: {
    color: '#ffffff',
    fontWeight: '900',
    fontSize: 16,
  },

  /* REFERENCE UI EXACT STYLES */
  refModalContent: {
    flex: 1,
    backgroundColor: '#fafcff',
    paddingTop: 10,
  },
  refHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  refBackButton: {
    padding: 4,
  },
  refHeaderTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0b192c',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 4,
    marginBottom: 6,
    gap: 12,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#0b192c',
  },
  progressBarTrack: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
  },
  progressBarSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#e2e8f0',
  },
  progressBarSegmentActive: {
    backgroundColor: '#ea580c',
  },
  refSubtitle: {
    fontSize: 13,
    color: '#64748b',
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  selectedBrandBadgeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    marginHorizontal: 20,
    marginTop: 2,
    marginBottom: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  selectedBrandBadgeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  selectedBrandBadgeLogo: {
    width: 32,
    height: 32,
  },
  selectedBrandBadgeName: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0b192c',
  },
  selectedSummaryBadgeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#ffffff',
    marginHorizontal: 20,
    marginTop: 2,
    marginBottom: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  selectedSummaryBadgeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectedSummaryLogo: {
    width: 26,
    height: 26,
  },
  selectedSummaryText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0b192c',
  },
  selectedSummaryDivider: {
    width: 1,
    height: 20,
    backgroundColor: '#e2e8f0',
  },
  breadCrumbSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    marginHorizontal: 20,
    marginTop: 2,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  breadCrumbItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  breadCrumbLogo: {
    width: 24,
    height: 24,
  },
  breadCrumbMainText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0b192c',
  },
  breadCrumbSubText: {
    fontSize: 10,
    color: '#64748b',
    fontWeight: '600',
  },
  refSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    marginHorizontal: 20,
    marginBottom: 16,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  refSearchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14,
    color: '#0f172a',
  },
  stepBodyWithJumper: {
    flex: 1,
    flexDirection: 'row',
  },
  stepScrollInner: {
    paddingHorizontal: 20,
    paddingBottom: 40,
    flexGrow: 1,
  },
  sectionHeaderLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0b192c',
    marginBottom: 12,
    marginTop: 4,
  },
  popularRowContent: {
    gap: 12,
    paddingBottom: 16,
  },
  popularBrandCard: {
    width: 90,
    height: 95,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  popularLogoContainer: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  popularLogoImage: {
    width: 38,
    height: 38,
  },
  popularBrandTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0f172a',
    textAlign: 'center',
  },
  brandGroupBlock: {
    marginBottom: 14,
  },
  brandGroupLetter: {
    fontSize: 13,
    fontWeight: '700',
    color: '#94a3b8',
    marginBottom: 6,
    marginLeft: 4,
  },
  brandGroupCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  brandRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  brandRowBorderBottom: {
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  brandRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  brandLogoBox: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandRowLogoImage: {
    width: 28,
    height: 28,
  },
  brandRowName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0b192c',
  },
  yearGridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginTop: 4,
  },
  yearGridCard: {
    width: (windowWidth - 64) / 3,
    height: 64,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 3,
    elevation: 1,
  },
  yearGridCardSelected: {
    borderColor: '#0b192c',
    borderWidth: 1.5,
    backgroundColor: '#ffffff',
  },
  yearGridCardText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0b192c',
  },
  yearGridCardTextSelected: {
    color: '#ea580c',
    fontWeight: '900',
  },
  bodyTypeGridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 14,
    marginTop: 4,
  },
  bodyTypeGridCard: {
    width: (windowWidth - 54) / 2,
    height: 145,
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 4,
    elevation: 1,
  },
  bodyTypeGridCardSelected: {
    borderColor: '#0b192c',
    borderWidth: 1.5,
    backgroundColor: '#ffffff',
  },
  bodyTypeCardImage: {
    width: (windowWidth - 78) / 2,
    height: 75,
  },
  bodyTypeIconBox: {
    width: '100%',
    height: 75,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  bodyTypeGridCardText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0b192c',
    textAlign: 'center',
  },
  bodyTypeGridCardTextSelected: {
    color: '#ea580c',
    fontWeight: '900',
  },
  engineListContainer: {
    gap: 12,
    marginTop: 4,
  },
  engineOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 18,
    paddingVertical: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 4,
    elevation: 1,
  },
  engineOptionCardSelected: {
    borderColor: '#ea580c',
    borderWidth: 1.5,
    backgroundColor: '#ffffff',
  },
  engineOptionCardLeft: {
    flex: 1,
    gap: 3,
  },
  engineOptionTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0b192c',
  },
  engineOptionCardRight: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  engineOptionCheckedBox: {
    alignItems: 'center',
    gap: 4,
  },
  engineInfoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff7ed',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#ffedd5',
  },
  engineInfoBannerText: {
    flex: 1,
    fontSize: 12,
    color: '#c2410c',
    fontWeight: '600',
    lineHeight: 16,
  },
  fuelListContainer: {
    gap: 12,
    marginTop: 4,
  },
  fuelOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 16,
    paddingVertical: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 4,
    elevation: 1,
  },
  fuelOptionCardSelected: {
    borderColor: '#ea580c',
    borderWidth: 1.5,
    backgroundColor: '#ffffff',
  },
  fuelOptionCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  fuelIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  trimBadgeBox: {
    width: 44,
    height: 38,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fuelOptionTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0b192c',
  },
  trimOptionSubtitle: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '600',
  },
  fuelOptionCardRight: {
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  fuelOptionUncheckedCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
  },
  alphabetJumperColumn: {
    width: 24,
    justifyContent: 'center',
    alignItems: 'center',
    paddingRight: 6,
  },
  alphabetJumperTouch: {
    paddingVertical: 1,
  },
  alphabetJumperChar: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94a3b8',
  },
  alphabetJumperCharActive: {
    color: '#ea580c',
    fontWeight: '900',
  },
  categoryPillsScrollWrapper: {
    marginBottom: 16,
  },
  categoryPillsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
  },
  categoryPill: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  categoryPillActive: {
    backgroundColor: '#ea580c',
    borderColor: '#c2410c',
    shadowColor: '#ea580c',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  categoryPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
    textAlign: 'center',
  },
  categoryPillTextActive: {
    color: '#ffffff',
    fontWeight: '800',
  },
  categoryStepContainer: {
    paddingVertical: 12,
    gap: 12,
  },
  categoryStepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  categoryStepCardSelected: {
    borderColor: '#ea580c',
    backgroundColor: '#fff7ed',
  },
  categoryStepCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  categoryStepIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryStepIconCircleSelected: {
    backgroundColor: '#ffedd5',
  },
  categoryStepTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
  },
  categoryStepTitleSelected: {
    color: '#c2410c',
  },
  categoryStepCardRight: {
    marginLeft: 8,
  },
  categoryStepUncheckedCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#cbd5e1',
  },
});
