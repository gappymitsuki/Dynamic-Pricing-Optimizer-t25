/**
 * Dynamic Pricing Optimizer v1 - Database Access Layer
 *
 * Aggregates booking and funnel data for commission rate analysis
 * 手数料率分析のための予約とファネルデータの集計
 */

import { PrismaClient } from "./generated/client";
import {
  CommissionBandId,
  CommissionBandStats,
  PriceLevelBucket,
  PricingSegmentKey,
  SegmentPricingAnalysis,
  getCommissionBandId,
  getPriceBucket,
  deriveBandMetrics,
} from "@gappy/core/pricingOptimizer";

// Singleton Prisma client instance
// シングルトンPrismaクライアント
export const prisma = new PrismaClient();

// ============================================================
// Query Parameters
// ============================================================

/**
 * Parameters for pricing analysis query
 * 価格分析クエリのパラメータ
 */
export interface PricingAnalysisQuery {
  from: Date;                    // Start date for analysis period
  to: Date;                      // End date for analysis period
  activityCategory?: string;     // Optional filter by activity category
  partnerId?: string;            // Optional filter by partner/channel
}

// ============================================================
// Raw Data Types
// ============================================================

/**
 * Raw commission record from database aggregation
 * データベース集計からの生の手数料レコード
 */
export interface RawCommissionRecord {
  activityId: string;
  category: string;
  priceJpy: number | null;
  partnerId: string | null;
  supplierId: string | null;
  commissionRatePct: number;     // 0-1 decimal
  grossAmountJpy: number;
  commissionJpy: number;
  reservationCount: number;      // Number of reservations in this grouping
}

/**
 * Activity funnel metrics
 * アクティビティファネル指標
 */
interface ActivityFunnelMetrics {
  activityId: string;
  category: string;
  priceJpy: number | null;
  partnerId: string | null;
  impressions: number;           // ACTIVITY_VIEW events
  bookingIntents: number;        // BOOKING_INTENT_CREATED events
  bookings: number;              // Confirmed reservations
}

/**
 * Supplier churn data per activity/band
 * アクティビティ/バンドごとのサプライヤー離脱データ
 */
interface SupplierHealthMetrics {
  supplierId: string;
  category: string;
  priceJpy: number | null;
  partnerId: string | null;
  commissionRatePct: number;
  isActive: boolean;
  deactivatedInPeriod: boolean;  // Became inactive during analysis period
}

// ============================================================
// Data Fetching Functions
// ============================================================

/**
 * Fetch commission statistics aggregated by activity and band
 * アクティビティとバンドごとに集計された手数料統計を取得
 */
export async function fetchCommissionStatsBySegment(
  params: PricingAnalysisQuery
): Promise<RawCommissionRecord[]> {
  const { from, to, activityCategory, partnerId } = params;

  // Build where clause for filters
  // フィルタ用のwhere句を構築
  const whereClause: any = {
    createdAt: {
      gte: from,
      lte: to,
    },
    status: "CONFIRMED", // Only confirmed bookings
  };

  if (activityCategory) {
    whereClause.activity = {
      category: activityCategory,
    };
  }

  if (partnerId) {
    whereClause.partnerId = partnerId;
  }

  // Fetch all confirmed reservations with activity details
  // アクティビティ詳細を含む全確定予約を取得
  const reservations = await prisma.reservation.findMany({
    where: whereClause,
    include: {
      activity: {
        select: {
          id: true,
          category: true,
          basePriceJpy: true,
          minPriceJpy: true,
          supplierId: true,
        },
      },
    },
  });

  // Aggregate by activity-level grouping
  // アクティビティレベルのグループ化で集計
  const recordMap = new Map<string, RawCommissionRecord>();

  for (const res of reservations) {
    // Determine representative price for bucketing
    // バケット化用の代表価格を決定
    const priceJpy = res.activity.basePriceJpy ?? res.activity.minPriceJpy ?? null;

    // Create grouping key: activityId + partnerId + commissionRate
    // グループ化キー: activityId + partnerId + commissionRate
    const key = `${res.activityId}|${res.partnerId || "NULL"}|${res.commissionRatePct}`;

    if (!recordMap.has(key)) {
      recordMap.set(key, {
        activityId: res.activityId,
        category: res.activity.category,
        priceJpy,
        partnerId: res.partnerId,
        supplierId: res.activity.supplierId,
        commissionRatePct: res.commissionRatePct,
        grossAmountJpy: 0,
        commissionJpy: 0,
        reservationCount: 0,
      });
    }

    const record = recordMap.get(key)!;
    record.grossAmountJpy += res.grossAmountJpy;
    record.commissionJpy += res.commissionJpy;
    record.reservationCount += 1;
  }

  return Array.from(recordMap.values());
}

/**
 * Fetch funnel metrics (impressions, intents, bookings) per activity
 * アクティビティごとのファネル指標（インプレッション、意図、予約）を取得
 */
export async function fetchActivityFunnelMetrics(
  params: PricingAnalysisQuery
): Promise<ActivityFunnelMetrics[]> {
  const { from, to, activityCategory, partnerId } = params;

  // Build event log filter
  // イベントログフィルタを構築
  const eventWhereBase: any = {
    createdAt: {
      gte: from,
      lte: to,
    },
  };

  if (partnerId) {
    eventWhereBase.partnerId = partnerId;
  }

  // Fetch view events (impressions)
  // ビューイベント（インプレッション）を取得
  const viewEvents = await prisma.eventLog.findMany({
    where: {
      ...eventWhereBase,
      eventType: "ACTIVITY_VIEW",
      activityId: { not: null },
    },
    select: {
      activityId: true,
      partnerId: true,
    },
  });

  // Fetch booking intent events
  // 予約意図イベントを取得
  const intentEvents = await prisma.eventLog.findMany({
    where: {
      ...eventWhereBase,
      eventType: "BOOKING_INTENT_CREATED",
      activityId: { not: null },
    },
    select: {
      activityId: true,
      partnerId: true,
    },
  });

  // Fetch confirmed bookings count
  // 確定予約数を取得
  const bookingWhereClause: any = {
    createdAt: {
      gte: from,
      lte: to,
    },
    status: "CONFIRMED",
  };

  if (partnerId) {
    bookingWhereClause.partnerId = partnerId;
  }

  const bookings = await prisma.reservation.findMany({
    where: bookingWhereClause,
    select: {
      activityId: true,
      partnerId: true,
    },
  });

  // Aggregate counts by activityId + partnerId
  // activityId + partnerIdごとにカウントを集計
  const metricsMap = new Map<string, ActivityFunnelMetrics>();

  const processEvents = (
    events: Array<{ activityId: string | null; partnerId: string | null }>,
    metricKey: "impressions" | "bookingIntents" | "bookings"
  ) => {
    for (const event of events) {
      if (!event.activityId) continue;

      const key = `${event.activityId}|${event.partnerId || "NULL"}`;

      if (!metricsMap.has(key)) {
        metricsMap.set(key, {
          activityId: event.activityId,
          category: "", // Will be filled later
          priceJpy: null,
          partnerId: event.partnerId,
          impressions: 0,
          bookingIntents: 0,
          bookings: 0,
        });
      }

      metricsMap.get(key)![metricKey] += 1;
    }
  };

  processEvents(viewEvents, "impressions");
  processEvents(intentEvents, "bookingIntents");
  processEvents(bookings, "bookings");

  // Fetch activity details for all activities in metrics
  // メトリクス内の全アクティビティの詳細を取得
  const activityIds = Array.from(
    new Set(Array.from(metricsMap.values()).map((m) => m.activityId))
  );

  const activityWhereClause: any = {
    id: { in: activityIds },
  };

  if (activityCategory) {
    activityWhereClause.category = activityCategory;
  }

  const activities = await prisma.activity.findMany({
    where: activityWhereClause,
    select: {
      id: true,
      category: true,
      basePriceJpy: true,
      minPriceJpy: true,
    },
  });

  const activityMap = new Map(
    activities.map((a) => [
      a.id,
      {
        category: a.category,
        priceJpy: a.basePriceJpy ?? a.minPriceJpy ?? null,
      },
    ])
  );

  // Fill in activity details and filter by category if needed
  // アクティビティ詳細を埋め、必要に応じてカテゴリでフィルタ
  const result: ActivityFunnelMetrics[] = [];

  for (const metric of metricsMap.values()) {
    const activityData = activityMap.get(metric.activityId);

    if (!activityData) {
      // Activity not found or filtered out by category
      // アクティビティが見つからないかカテゴリでフィルタされた
      continue;
    }

    metric.category = activityData.category;
    metric.priceJpy = activityData.priceJpy;
    result.push(metric);
  }

  return result;
}

/**
 * Fetch supplier health/churn metrics
 * サプライヤー健全性/離脱指標を取得
 */
export async function fetchSupplierHealthMetrics(
  params: PricingAnalysisQuery
): Promise<SupplierHealthMetrics[]> {
  const { from, to, activityCategory, partnerId } = params;

  // Get all suppliers who had bookings in the period
  // 期間中に予約があった全サプライヤーを取得
  const whereClause: any = {
    createdAt: {
      gte: from,
      lte: to,
    },
    status: "CONFIRMED",
    supplierId: { not: null },
  };

  if (partnerId) {
    whereClause.partnerId = partnerId;
  }

  const reservations = await prisma.reservation.findMany({
    where: whereClause,
    include: {
      activity: {
        select: {
          category: true,
          basePriceJpy: true,
          minPriceJpy: true,
          supplierId: true,
        },
      },
      supplier: {
        select: {
          id: true,
          isActive: true,
          deactivatedAt: true,
        },
      },
    },
  });

  // Filter by activity category if specified
  // 指定された場合はアクティビティカテゴリでフィルタ
  const filtered = activityCategory
    ? reservations.filter((r) => r.activity.category === activityCategory)
    : reservations;

  // Build supplier health records
  // サプライヤー健全性レコードを構築
  const healthMap = new Map<string, SupplierHealthMetrics>();

  for (const res of filtered) {
    if (!res.supplier || !res.activity.supplierId) continue;

    const priceJpy = res.activity.basePriceJpy ?? res.activity.minPriceJpy ?? null;

    // Group by: supplierId + category + partnerId + commissionRate
    // グループ化: supplierId + category + partnerId + commissionRate
    const key = `${res.supplierId}|${res.activity.category}|${res.partnerId || "NULL"}|${res.commissionRatePct}`;

    if (!healthMap.has(key)) {
      // Check if supplier deactivated during or shortly after period
      // サプライヤーが期間中または直後に停止したかチェック
      const deactivatedInPeriod = res.supplier.deactivatedAt
        ? res.supplier.deactivatedAt >= from &&
          res.supplier.deactivatedAt <= new Date(to.getTime() + 30 * 24 * 60 * 60 * 1000) // +30 days buffer
        : false;

      healthMap.set(key, {
        supplierId: res.supplierId,
        category: res.activity.category,
        priceJpy,
        partnerId: res.partnerId,
        commissionRatePct: res.commissionRatePct,
        isActive: res.supplier.isActive,
        deactivatedInPeriod,
      });
    }
  }

  return Array.from(healthMap.values());
}

// ============================================================
// Segment Analysis Computation
// ============================================================

/**
 * Compute complete segment pricing analysis
 * セグメント別の完全な価格分析を計算
 *
 * Combines commission data, funnel metrics, and supplier health
 * into segment-level statistics with commission band breakdown
 *
 * 手数料データ、ファネル指標、サプライヤー健全性を
 * 手数料バンド別のセグメントレベル統計に統合
 */
export async function computeSegmentPricingAnalysis(
  params: PricingAnalysisQuery
): Promise<SegmentPricingAnalysis[]> {
  // Fetch all required data in parallel
  // 全必要データを並列取得
  const [commissionRecords, funnelMetrics, supplierHealth] = await Promise.all([
    fetchCommissionStatsBySegment(params),
    fetchActivityFunnelMetrics(params),
    fetchSupplierHealthMetrics(params),
  ]);

  // Create lookup maps for funnel and supplier data
  // ファネルとサプライヤーデータのルックアップマップを作成
  const funnelMap = new Map<string, ActivityFunnelMetrics>();
  for (const metric of funnelMetrics) {
    const key = `${metric.activityId}|${metric.partnerId || "NULL"}`;
    funnelMap.set(key, metric);
  }

  const supplierMap = new Map<string, SupplierHealthMetrics[]>();
  for (const health of supplierHealth) {
    const category = health.category;
    const priceBucket = getPriceBucket(health.priceJpy);
    const partnerId = health.partnerId || "NULL";
    const band = getCommissionBandId(health.commissionRatePct);

    const key = `${category}|${priceBucket}|${partnerId}|${band}`;

    if (!supplierMap.has(key)) {
      supplierMap.set(key, []);
    }
    supplierMap.get(key)!.push(health);
  }

  // Aggregate into segments and bands
  // セグメントとバンドに集計
  interface SegmentBandKey {
    category: string;
    priceBucket: PriceLevelBucket;
    partnerId: string | null;
    band: CommissionBandId;
  }

  const segmentBandMap = new Map<string, CommissionBandStats>();

  // Process commission records
  // 手数料レコードを処理
  for (const record of commissionRecords) {
    const priceBucket = getPriceBucket(record.priceJpy);
    const band = getCommissionBandId(record.commissionRatePct);
    const partnerId = record.partnerId || null;

    const segmentKey = `${record.category}|${priceBucket}|${partnerId || "NULL"}|${band}`;

    if (!segmentBandMap.has(segmentKey)) {
      segmentBandMap.set(segmentKey, {
        band,
        impressions: 0,
        bookingIntents: 0,
        bookings: 0,
        gmvJpy: 0,
        commissionJpy: 0,
        uniqueSuppliers: 0,
        churnedSuppliers: 0,
      });
    }

    const stats = segmentBandMap.get(segmentKey)!;

    // Add funnel metrics from activity
    // アクティビティからのファネル指標を追加
    const funnelKey = `${record.activityId}|${record.partnerId || "NULL"}`;
    const funnel = funnelMap.get(funnelKey);

    if (funnel) {
      stats.impressions += funnel.impressions;
      stats.bookingIntents += funnel.bookingIntents;
      stats.bookings += funnel.bookings;
    } else {
      // If no funnel data, at least count the bookings we have
      // ファネルデータがない場合、少なくとも予約をカウント
      stats.bookings += record.reservationCount;
    }

    stats.gmvJpy += record.grossAmountJpy;
    stats.commissionJpy += record.commissionJpy;
  }

  // Add supplier health data
  // サプライヤー健全性データを追加
  for (const [key, healthRecords] of supplierMap.entries()) {
    if (!segmentBandMap.has(key)) {
      // Create empty stats if only supplier data exists (no bookings)
      // サプライヤーデータのみの場合は空の統計を作成（予約なし）
      const [category, priceBucket, partnerId, band] = key.split("|");
      segmentBandMap.set(key, {
        band: band as CommissionBandId,
        impressions: 0,
        bookingIntents: 0,
        bookings: 0,
        gmvJpy: 0,
        commissionJpy: 0,
        uniqueSuppliers: 0,
        churnedSuppliers: 0,
      });
    }

    const stats = segmentBandMap.get(key)!;
    const uniqueSupplierIds = new Set(healthRecords.map((h) => h.supplierId));
    stats.uniqueSuppliers = uniqueSupplierIds.size;
    stats.churnedSuppliers = healthRecords.filter((h) => h.deactivatedInPeriod).length;
  }

  // Group by segment (without band) to create SegmentPricingAnalysis
  // バンドなしでセグメント別にグループ化してSegmentPricingAnalysisを作成
  const segmentMap = new Map<string, SegmentPricingAnalysis>();

  for (const [key, stats] of segmentBandMap.entries()) {
    const [category, priceBucket, partnerId] = key.split("|");
    const segmentOnlyKey = `${category}|${priceBucket}|${partnerId}`;

    if (!segmentMap.has(segmentOnlyKey)) {
      segmentMap.set(segmentOnlyKey, {
        segment: {
          activityCategory: category,
          priceBucket: priceBucket as PriceLevelBucket,
          partnerId: partnerId === "NULL" ? null : partnerId,
        },
        bands: [],
      });
    }

    const segment = segmentMap.get(segmentOnlyKey)!;
    const derivedMetrics = deriveBandMetrics([stats])[0];
    segment.bands.push(derivedMetrics);
  }

  // Convert to array and sort bands within each segment
  // 配列に変換し、各セグメント内でバンドをソート
  const result = Array.from(segmentMap.values());

  for (const segment of result) {
    segment.bands.sort((a, b) => {
      const order: CommissionBandId[] = ["LT_10", "P10_14_9", "P15_19_9", "P20_24_9", "GTE_25"];
      return order.indexOf(a.band) - order.indexOf(b.band);
    });
  }

  return result;
}

/**
 * Get summary statistics across all segments
 * 全セグメントのサマリー統計を取得
 */
export async function getPricingOptimizerSummary(params: PricingAnalysisQuery) {
  const analyses = await computeSegmentPricingAnalysis(params);

  const totalSegments = analyses.length;
  const totalImpressions = analyses.reduce(
    (sum, a) => sum + a.bands.reduce((s, b) => s + b.impressions, 0),
    0
  );
  const totalBookings = analyses.reduce(
    (sum, a) => sum + a.bands.reduce((s, b) => s + (b.bookings || 0), 0),
    0
  );

  return {
    totalSegments,
    totalImpressions,
    totalBookings,
    analyses,
  };
}
