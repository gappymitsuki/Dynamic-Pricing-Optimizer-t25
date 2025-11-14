/**
 * Dynamic Pricing Optimizer v1 - Core Module
 *
 * Gappy Platform - Commission rate analysis and optimization
 * 手数料率の分析と最適化ツール
 *
 * This module provides:
 * - Commission band classification (手数料率の分類)
 * - Price level bucketing (価格帯の分類)
 * - Segment-based metrics computation (セグメント別の指標計算)
 * - Pricing recommendations based on revenue and supplier health (収益とサプライヤー健全性に基づく推奨)
 */

// ============================================================
// Type Definitions
// ============================================================

/**
 * Commission band identifiers
 * 手数料率バンドの識別子
 */
export type CommissionBandId =
  | "LT_10"      // < 10%
  | "P10_14_9"   // 10-14.9%
  | "P15_19_9"   // 15-19.9%
  | "P20_24_9"   // 20-24.9%
  | "GTE_25";    // >= 25%

/**
 * Commission band definition with rate ranges
 * 手数料率バンドの定義（範囲付き）
 */
export interface CommissionBand {
  id: CommissionBandId;
  minRate: number; // inclusive, 0.00–1.00
  maxRate: number; // exclusive, 0.00–1.01 (1.01 to include 100%)
  label: string;   // display label e.g. "<10%", "10–14.9%"
}

/**
 * Price level buckets for activity segmentation
 * アクティビティ分類用の価格帯バケット
 */
export type PriceLevelBucket =
  | "UNDER_3000"    // < ¥3,000
  | "P3000_5999"    // ¥3,000 - ¥5,999
  | "P6000_9999"    // ¥6,000 - ¥9,999
  | "P10000_PLUS"   // >= ¥10,000
  | "UNKNOWN";      // null/undefined price

/**
 * Segment key for grouping pricing analysis
 * 価格分析のグループ化キー
 */
export interface PricingSegmentKey {
  activityCategory: string;       // Activity.category (e.g., "FOOD", "WALK")
  priceBucket: PriceLevelBucket;  // Price range bucket
  partnerId?: string | null;      // Optional channel/partner filter
}

/**
 * Raw statistics for a commission band within a segment
 * セグメント内の手数料率バンドごとの生統計
 */
export interface CommissionBandStats {
  band: CommissionBandId;
  impressions: number;           // ACTIVITY_VIEW events
  bookingIntents: number;        // BOOKING_INTENT_CREATED events
  bookings: number;              // Confirmed reservations
  gmvJpy: number;                // Total gross merchandise value
  commissionJpy: number;         // Total commission revenue
  uniqueSuppliers: number;       // Distinct suppliers in this band
  churnedSuppliers: number;      // Suppliers that became inactive
}

/**
 * Derived metrics for decision-making
 * 意思決定用の派生指標
 */
export interface CommissionBandDerivedMetrics {
  band: CommissionBandId;
  impressions: number;
  bookingIntentRate: number;     // bookingIntents / impressions (予約意図率)
  bookingRate: number;           // bookings / impressions (予約率)
  revenuePer1kViews: number;     // commissionJpy / impressions * 1000 (1000ビューあたりの収益)
  supplierChurnRate: number;     // churnedSuppliers / uniqueSuppliers (サプライヤー離脱率)
}

/**
 * Complete pricing analysis for a segment
 * セグメントの完全な価格分析
 */
export interface SegmentPricingAnalysis {
  segment: PricingSegmentKey;
  bands: CommissionBandDerivedMetrics[];
}

/**
 * Pricing recommendation for a segment
 * セグメントに対する価格推奨
 */
export interface PricingRecommendation {
  segment: PricingSegmentKey;
  recommendedBand: CommissionBandId | null;
  rationale: string;             // Human-readable explanation
  riskFlags: string[];           // Warning messages (e.g., "HIGH_CHURN_AT_HIGH_BANDS")
}

/**
 * Parameters for recommendation algorithm
 * 推奨アルゴリズムのパラメータ
 */
export interface RecommendationParams {
  minImpressionsThreshold: number;   // Minimum impressions per band to consider (e.g., 500)
  maxAllowedChurnDelta: number;      // Maximum acceptable churn increase vs baseline (e.g., 0.1 = 10%)
}

// ============================================================
// Constants - Commission Bands
// ============================================================

/**
 * Standard commission band definitions
 * 標準手数料率バンド定義
 */
export const COMMISSION_BANDS: CommissionBand[] = [
  { id: "LT_10",      minRate: 0,    maxRate: 0.10, label: "<10%" },
  { id: "P10_14_9",   minRate: 0.10, maxRate: 0.15, label: "10–14.9%" },
  { id: "P15_19_9",   minRate: 0.15, maxRate: 0.20, label: "15–19.9%" },
  { id: "P20_24_9",   minRate: 0.20, maxRate: 0.25, label: "20–24.9%" },
  { id: "GTE_25",     minRate: 0.25, maxRate: 1.01, label: "25%+" },
];

// ============================================================
// Helper Functions - Classification
// ============================================================

/**
 * Classify a commission rate into a band
 * 手数料率をバンドに分類
 *
 * @param rate - Commission rate as decimal (0.15 = 15%)
 * @returns Commission band ID
 *
 * @example
 * getCommissionBandId(0.15) // "P15_19_9"
 * getCommissionBandId(0.08) // "LT_10"
 */
export function getCommissionBandId(rate: number): CommissionBandId {
  // Normalize rate to handle edge cases
  const normalizedRate = Math.max(0, Math.min(1, rate));

  for (const band of COMMISSION_BANDS) {
    if (normalizedRate >= band.minRate && normalizedRate < band.maxRate) {
      return band.id;
    }
  }

  // Fallback: if rate is exactly 1.0 or higher, put in highest band
  return "GTE_25";
}

/**
 * Get commission band details by ID
 * バンドIDから手数料率バンド詳細を取得
 */
export function getCommissionBand(bandId: CommissionBandId): CommissionBand {
  const band = COMMISSION_BANDS.find((b) => b.id === bandId);
  if (!band) {
    throw new Error(`Invalid commission band ID: ${bandId}`);
  }
  return band;
}

/**
 * Classify a price into a bucket for segmentation
 * 価格をセグメント用のバケットに分類
 *
 * @param priceJpy - Price in Japanese Yen (null/undefined = UNKNOWN)
 * @returns Price level bucket
 *
 * @example
 * getPriceBucket(2500) // "UNDER_3000"
 * getPriceBucket(5000) // "P3000_5999"
 * getPriceBucket(null) // "UNKNOWN"
 */
export function getPriceBucket(priceJpy: number | null | undefined): PriceLevelBucket {
  if (priceJpy === null || priceJpy === undefined || priceJpy < 0) {
    return "UNKNOWN";
  }

  if (priceJpy < 3000) {
    return "UNDER_3000";
  } else if (priceJpy < 6000) {
    return "P3000_5999";
  } else if (priceJpy < 10000) {
    return "P6000_9999";
  } else {
    return "P10000_PLUS";
  }
}

/**
 * Get human-readable label for price bucket
 * 価格バケットの表示用ラベルを取得
 */
export function getPriceBucketLabel(bucket: PriceLevelBucket): string {
  switch (bucket) {
    case "UNDER_3000":
      return "Under ¥3,000";
    case "P3000_5999":
      return "¥3,000–¥5,999";
    case "P6000_9999":
      return "¥6,000–¥9,999";
    case "P10000_PLUS":
      return "¥10,000+";
    case "UNKNOWN":
      return "Unknown Price";
  }
}

// ============================================================
// Metrics Computation
// ============================================================

/**
 * Derive performance metrics from raw band statistics
 * 生統計からパフォーマンス指標を算出
 *
 * Computes conversion rates, revenue efficiency, and churn rates
 * コンバージョン率、収益効率、離脱率を計算
 */
export function deriveBandMetrics(
  stats: CommissionBandStats[]
): CommissionBandDerivedMetrics[] {
  return stats.map((stat) => {
    // Handle division by zero - if no impressions, all rates are 0
    // ゼロ除算の処理 - インプレッションがない場合は全て0
    const impressions = stat.impressions || 0;
    const uniqueSuppliers = stat.uniqueSuppliers || 0;

    const bookingIntentRate = impressions > 0
      ? stat.bookingIntents / impressions
      : 0;

    const bookingRate = impressions > 0
      ? stat.bookings / impressions
      : 0;

    const revenuePer1kViews = impressions > 0
      ? (stat.commissionJpy / impressions) * 1000
      : 0;

    const supplierChurnRate = uniqueSuppliers > 0
      ? stat.churnedSuppliers / uniqueSuppliers
      : 0;

    return {
      band: stat.band,
      impressions,
      bookingIntentRate,
      bookingRate,
      revenuePer1kViews,
      supplierChurnRate,
    };
  });
}

// ============================================================
// Recommendation Logic
// ============================================================

/**
 * Recommend optimal pricing band for a segment
 * セグメントの最適な価格バンドを推奨
 *
 * Algorithm:
 * 1. Filter bands with sufficient data volume (>= minImpressionsThreshold)
 * 2. Identify baseline churn rate (minimum across bands)
 * 3. Score each band based on:
 *    - Revenue per 1k views (normalized to 0-1)
 *    - Churn penalty (if churn > baseline + maxAllowedChurnDelta)
 * 4. Select band with highest score
 *
 * アルゴリズム:
 * 1. 十分なデータ量を持つバンドをフィルタ
 * 2. ベースライン離脱率を特定（バンド間の最小値）
 * 3. 各バンドをスコアリング:
 *    - 1000ビューあたりの収益（0-1に正規化）
 *    - 離脱ペナルティ（離脱率がベースライン+許容値を超える場合）
 * 4. 最高スコアのバンドを選択
 */
export function recommendPricingForSegment(
  segment: PricingSegmentKey,
  bandMetrics: CommissionBandDerivedMetrics[],
  params: RecommendationParams
): PricingRecommendation {
  const riskFlags: string[] = [];

  // Filter bands with sufficient data
  // 十分なデータを持つバンドをフィルタ
  const viableBands = bandMetrics.filter(
    (b) => b.impressions >= params.minImpressionsThreshold
  );

  // Check if we have enough data overall
  // 全体的に十分なデータがあるかチェック
  if (viableBands.length === 0) {
    return {
      segment,
      recommendedBand: null,
      rationale: "Insufficient data volume across all commission bands. Need more impressions to make a recommendation.",
      riskFlags: ["LOW_DATA_VOLUME"],
    };
  }

  // Find baseline churn rate (minimum across viable bands)
  // ベースライン離脱率を見つける（有効なバンド間の最小値）
  const baseChurnRate = Math.min(...viableBands.map((b) => b.supplierChurnRate));

  // Find maximum revenue per 1k views for normalization
  // 正規化用の最大1000ビューあたり収益を見つける
  const maxRevenuePer1k = Math.max(...viableBands.map((b) => b.revenuePer1kViews));

  // Avoid division by zero
  // ゼロ除算を回避
  if (maxRevenuePer1k === 0) {
    return {
      segment,
      recommendedBand: null,
      rationale: "No commission revenue recorded in this segment. Cannot determine optimal band.",
      riskFlags: ["NO_REVENUE_DATA"],
    };
  }

  // Score each viable band
  // 各有効バンドをスコアリング
  interface ScoredBand {
    band: CommissionBandId;
    score: number;
    normalizedRevenue: number;
    churnPenalty: number;
    metrics: CommissionBandDerivedMetrics;
  }

  const scoredBands: ScoredBand[] = viableBands.map((bandMetric) => {
    // Normalize revenue to 0-1 scale
    // 収益を0-1スケールに正規化
    const normalizedRevenue = bandMetric.revenuePer1kViews / maxRevenuePer1k;

    // Calculate churn penalty
    // 離脱ペナルティを計算
    const churnDelta = bandMetric.supplierChurnRate - baseChurnRate;
    const hasHighChurn = churnDelta > params.maxAllowedChurnDelta;
    const churnPenalty = hasHighChurn ? 0.5 : 0; // Penalty reduces score by 50%

    // Simple scoring: revenue benefit minus churn penalty
    // シンプルなスコアリング: 収益メリット - 離脱ペナルティ
    const score = normalizedRevenue - churnPenalty;

    return {
      band: bandMetric.band,
      score,
      normalizedRevenue,
      churnPenalty,
      metrics: bandMetric,
    };
  });

  // Sort by score descending
  // スコアの降順でソート
  scoredBands.sort((a, b) => b.score - a.score);

  // Check if high bands show elevated churn
  // 高率バンドで離脱率が上昇しているかチェック
  const highBands = viableBands.filter((b) =>
    b.band === "P20_24_9" || b.band === "GTE_25"
  );
  const highBandChurns = highBands.map((b) => b.supplierChurnRate);
  const avgHighBandChurn = highBandChurns.length > 0
    ? highBandChurns.reduce((a, b) => a + b, 0) / highBandChurns.length
    : 0;

  if (highBandChurns.length > 0 && avgHighBandChurn > baseChurnRate + params.maxAllowedChurnDelta) {
    riskFlags.push("HIGH_CHURN_AT_HIGH_BANDS");
  }

  // Low data flag if only 1-2 viable bands
  // 有効バンドが1-2個のみの場合は低データフラグ
  if (viableBands.length <= 2) {
    riskFlags.push("LOW_DATA_VOLUME");
  }

  // Select top-scored band
  // 最高スコアのバンドを選択
  const topBand = scoredBands[0];

  // Build rationale
  // 根拠を構築
  const bandLabel = getCommissionBand(topBand.band).label;
  const revenuePer1k = topBand.metrics.revenuePer1kViews.toFixed(0);
  const bookingRatePct = (topBand.metrics.bookingRate * 100).toFixed(2);
  const churnRatePct = (topBand.metrics.supplierChurnRate * 100).toFixed(1);

  let rationale = `Commission band ${bandLabel} appears optimal for this segment. `;
  rationale += `It achieves ¥${revenuePer1k} revenue per 1,000 views `;
  rationale += `with a ${bookingRatePct}% booking rate. `;

  if (topBand.churnPenalty > 0) {
    rationale += `Note: This band shows elevated supplier churn (${churnRatePct}%), `;
    rationale += `which may require closer supplier relationship management. `;
  } else {
    rationale += `Supplier churn rate (${churnRatePct}%) is within acceptable range. `;
  }

  return {
    segment,
    recommendedBand: topBand.band,
    rationale,
    riskFlags,
  };
}

/**
 * Format segment key as human-readable string
 * セグメントキーを人間が読める文字列にフォーマット
 */
export function formatSegmentKey(segment: PricingSegmentKey): string {
  const category = segment.activityCategory || "All Categories";
  const price = getPriceBucketLabel(segment.priceBucket);
  const partner = segment.partnerId
    ? ` / Partner: ${segment.partnerId}`
    : " / All Partners";

  return `${category} / ${price}${partner}`;
}

/**
 * Get display color for commission band (for UI)
 * 手数料バンドの表示色を取得（UI用）
 */
export function getCommissionBandColor(bandId: CommissionBandId): string {
  switch (bandId) {
    case "LT_10":
      return "bg-green-100 text-green-800 border-green-300";
    case "P10_14_9":
      return "bg-blue-100 text-blue-800 border-blue-300";
    case "P15_19_9":
      return "bg-purple-100 text-purple-800 border-purple-300";
    case "P20_24_9":
      return "bg-orange-100 text-orange-800 border-orange-300";
    case "GTE_25":
      return "bg-red-100 text-red-800 border-red-300";
  }
}
